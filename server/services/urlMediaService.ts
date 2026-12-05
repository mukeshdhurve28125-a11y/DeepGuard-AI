import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import {
  assertSafePublicHttpUrl,
  classifySupportedMediaUrl,
  validateMediaBuffer,
  type SupportedUrlSource,
  type ValidatedMediaFile,
} from '../utils/security.ts';

const execFileAsync = promisify(execFile);

export const URL_MAX_FILE_SIZE = 100 * 1024 * 1024;
export const URL_MAX_DURATION_SEC = 300;
const MAX_REDIRECTS = 3;
const DIRECT_FETCH_TIMEOUT_MS = 30_000;
const PLATFORM_METADATA_TIMEOUT_MS = 25_000;
const PLATFORM_DOWNLOAD_TIMEOUT_MS = 180_000;
const YTDLP_RUNTIME_ARGS = [
  '--js-runtimes',
  'node',
  '--remote-components',
  'ejs:github',
];
const PLATFORM_DOWNLOAD_FORMAT =
  'bestvideo[height<=720][ext=mp4]+bestaudio[ext=m4a]/best[height<=720][ext=mp4]/bestvideo[height<=720]+bestaudio/best[height<=720]';

export interface ExtractedUrlMedia {
  buffer: Buffer;
  fileName: string;
  media: ValidatedMediaFile;
  sourceType: SupportedUrlSource;
  resolvedUrl: string;
}

function getYtDlpBinary(): string {
  const venvWin = path.resolve(process.cwd(), '.venv', 'Scripts', 'yt-dlp.exe');
  if (fs.existsSync(venvWin)) return venvWin;
  const venvPosix = path.resolve(process.cwd(), '.venv', 'bin', 'yt-dlp');
  if (fs.existsSync(venvPosix)) return venvPosix;
  return 'yt-dlp';
}

function inferExtensionFromContentType(contentType: string | null): string | null {
  if (!contentType) return null;
  const mime = contentType.split(';')[0].trim().toLowerCase();
  const map: Record<string, string> = {
    'video/mp4': 'mp4',
    'video/quicktime': 'mov',
    'video/x-msvideo': 'avi',
    'video/x-matroska': 'mkv',
    'video/webm': 'webm',
    'audio/mpeg': 'mp3',
    'audio/mp3': 'mp3',
    'audio/wav': 'wav',
    'audio/x-wav': 'wav',
    'audio/wave': 'wav',
    'image/jpeg': 'jpg',
    'image/png': 'png',
  };
  return map[mime] ?? null;
}

async function probeDurationSeconds(filePath: string): Promise<number | null> {
  try {
    const { stdout } = await execFileAsync(
      'ffprobe',
      [
        '-v',
        'error',
        '-show_entries',
        'format=duration',
        '-of',
        'default=noprint_wrappers=1:nokey=1',
        filePath,
      ],
      { timeout: 10_000 }
    );
    const val = Number.parseFloat(stdout.trim());
    return Number.isFinite(val) && val >= 0 ? val : null;
  } catch {
    return null;
  }
}

async function assertMediaDurationWithinLimit(
  buffer: Buffer,
  extension: string
): Promise<number | null> {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'deepguard_dur_'));
  try {
    const tmpFile = path.join(tempDir, `media.${extension}`);
    fs.writeFileSync(tmpFile, buffer);
    const duration = await probeDurationSeconds(tmpFile);
    if (duration !== null && duration > URL_MAX_DURATION_SEC) {
      throw new Error(
        `Media duration (${Math.round(duration)}s) exceeds the ${URL_MAX_DURATION_SEC}s limit for URL analysis.`
      );
    }
    return duration;
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
}

function mapPlatformExtractionError(err: unknown, sourceType: SupportedUrlSource): Error {
  const raw =
    err instanceof Error
      ? `${err.message} ${String((err as { stderr?: string }).stderr || '')}`
      : String(err);
  const lower = raw.toLowerCase();

  if (lower.includes('enoent')) {
    return new Error(
      `Public ${sourceType} URL extraction requires yt-dlp on the server, which was not found.`
    );
  }
  if (lower.includes('private') || lower.includes('login') || lower.includes('sign in') || lower.includes('cookies')) {
    return new Error(
      `This ${sourceType} media requires login or is private. DeepGuard AI only analyzes publicly accessible media and does not bypass access restrictions.`
    );
  }
  if (lower.includes('drm') || lower.includes('protected')) {
    return new Error(
      `This ${sourceType} media is DRM-protected and cannot be analyzed.`
    );
  }
  if (lower.includes('confirm you’re not a bot') || lower.includes("confirm you're not a bot") || lower.includes('captcha')) {
    return new Error(
      `The remote platform (${sourceType}) presented an automated-access check. DeepGuard AI does not bypass platform security or anti-bot checks.`
    );
  }
  if (lower.includes('unavailable') || lower.includes('does not exist') || lower.includes('404')) {
    return new Error(`The requested public ${sourceType} media was not found or is unavailable.`);
  }
  if (lower.includes('etimedout') || lower.includes('timed out') || (err as { killed?: boolean })?.killed) {
    return new Error(`Fetching public ${sourceType} media timed out.`);
  }
  return new Error(`Unable to fetch public ${sourceType} media: ${raw.split('\n')[0].slice(0, 220)}`);
}

async function fetchDirectPublicMedia(initialUrl: URL): Promise<ExtractedUrlMedia> {
  let currentUrl = initialUrl;
  let response: globalThis.Response | null = null;

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), DIRECT_FETCH_TIMEOUT_MS);
    try {
      response = await fetch(currentUrl, {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'User-Agent': 'DeepGuardAI-MediaVerifier/1.0',
        },
      });
    } finally {
      clearTimeout(timeout);
    }

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      if (!location) {
        throw new Error('Remote server returned a redirect without a Location header.');
      }
      if (hop === MAX_REDIRECTS) {
        throw new Error(`Too many HTTP redirects (exceeded ${MAX_REDIRECTS} hops).`);
      }
      const nextRaw = new URL(location, currentUrl).toString();
      currentUrl = await assertSafePublicHttpUrl(nextRaw);
      continue;
    }
    break;
  }

  if (!response) {
    throw new Error('Unable to fetch remote media URL.');
  }

  if (!response.ok) {
    throw new Error(`Unable to fetch media URL (HTTP ${response.status}).`);
  }

  const contentType = response.headers.get('content-type');
  if (contentType && contentType.toLowerCase().includes('text/html')) {
    throw new Error(
      'The URL returned an HTML webpage instead of a supported direct media file (MP4, MOV, AVI, MKV, WEBM, MP3, WAV, JPG, PNG).'
    );
  }

  const declaredLength = Number(response.headers.get('content-length') || 0);
  if (declaredLength > URL_MAX_FILE_SIZE) {
    throw new Error('Remote media file exceeds the 100 MB limit.');
  }

  if (!response.body) {
    throw new Error('The URL returned an empty response.');
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    totalBytes += value.byteLength;
    if (totalBytes > URL_MAX_FILE_SIZE) {
      await reader.cancel();
      throw new Error('Remote media file exceeds the 100 MB limit.');
    }
    chunks.push(value);
  }

  const buffer = Buffer.concat(chunks);
  const rawBaseName = path.basename(currentUrl.pathname) || 'remote-media';
  const hasExt = rawBaseName.includes('.') && path.extname(rawBaseName).length > 1;
  const inferredExt = inferExtensionFromContentType(contentType);
  const fileName = hasExt
    ? rawBaseName
    : inferredExt
      ? `${rawBaseName}.${inferredExt}`
      : 'remote-media.bin';

  const media = validateMediaBuffer(buffer, fileName, contentType || undefined);
  if (media.mediaType === 'video' || media.mediaType === 'audio') {
    const duration = await assertMediaDurationWithinLimit(buffer, media.extension);
    if (duration !== null) {
      media.structuralMetadata.durationSec = Number(duration.toFixed(2));
    }
  }

  return {
    buffer,
    fileName,
    media,
    sourceType: 'direct',
    resolvedUrl: currentUrl.toString(),
  };
}

async function fetchPlatformPublicMedia(
  safeUrl: URL,
  sourceType: Exclude<SupportedUrlSource, 'direct'>
): Promise<ExtractedUrlMedia> {
  const ytdlp = getYtDlpBinary();

  let infoJsonRaw: string;
  try {
    const { stdout } = await execFileAsync(
      ytdlp,
      [
        ...YTDLP_RUNTIME_ARGS,
        '--dump-single-json',
        '--no-download',
        '--no-playlist',
        '--socket-timeout',
        '15',
        safeUrl.toString(),
      ],
      { timeout: PLATFORM_METADATA_TIMEOUT_MS, maxBuffer: 10 * 1024 * 1024 }
    );
    infoJsonRaw = stdout;
  } catch (err) {
    throw mapPlatformExtractionError(err, sourceType);
  }

  let metadata: Record<string, unknown>;
  try {
    metadata = JSON.parse(infoJsonRaw) as Record<string, unknown>;
  } catch {
    throw new Error(`Could not parse public ${sourceType} media metadata.`);
  }

  if (metadata.is_live === true || metadata.live_status === 'is_live') {
    throw new Error('Live streams are not supported for URL verification.');
  }

  const reportedDuration =
    typeof metadata.duration === 'number' && Number.isFinite(metadata.duration)
      ? metadata.duration
      : null;
  if (reportedDuration !== null && reportedDuration > URL_MAX_DURATION_SEC) {
    throw new Error(
      `Public ${sourceType} video duration (${Math.round(reportedDuration)}s) exceeds the ${URL_MAX_DURATION_SEC}s limit.`
    );
  }

  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'deepguard_url_'));
  try {
    const outputTemplate = path.join(tempDir, 'media.%(ext)s');
    try {
      await execFileAsync(
        ytdlp,
        [
          ...YTDLP_RUNTIME_ARGS,
          '-f',
          PLATFORM_DOWNLOAD_FORMAT,
          '--merge-output-format',
          'mp4',
          '--max-filesize',
          '100M',
          '--no-playlist',
          '--socket-timeout',
          '20',
          '-o',
          outputTemplate,
          safeUrl.toString(),
        ],
        { timeout: PLATFORM_DOWNLOAD_TIMEOUT_MS, maxBuffer: 10 * 1024 * 1024 }
      );
    } catch (err) {
      throw mapPlatformExtractionError(err, sourceType);
    }

    const files = fs
      .readdirSync(tempDir)
      .filter((name) => !name.endsWith('.part') && !name.endsWith('.ytdl'));
    if (files.length === 0) {
      throw new Error(`No downloadable public media file was produced for this ${sourceType} URL.`);
    }

    const chosenFile = path.join(tempDir, files[0]);
    const stats = fs.statSync(chosenFile);
    if (stats.size <= 0) {
      throw new Error('Downloaded media file is empty.');
    }
    if (stats.size > URL_MAX_FILE_SIZE) {
      throw new Error('Downloaded media file exceeds the 100 MB limit.');
    }

    const buffer = fs.readFileSync(chosenFile);
    const titleSlug =
      typeof metadata.title === 'string' && metadata.title.trim()
        ? metadata.title
            .trim()
            .replace(/[^a-zA-Z0-9._-]+/g, '_')
            .slice(0, 64)
        : sourceType;
    const ext = path.extname(files[0]).toLowerCase() || '.mp4';
    const fileName = `${titleSlug}${ext}`;

    const media = validateMediaBuffer(buffer, fileName);
    const actualDuration = reportedDuration ?? (await probeDurationSeconds(chosenFile));
    if (actualDuration !== null) {
      if (actualDuration > URL_MAX_DURATION_SEC) {
        throw new Error(
          `Downloaded media duration (${Math.round(actualDuration)}s) exceeds the ${URL_MAX_DURATION_SEC}s limit.`
        );
      }
      media.structuralMetadata.durationSec = Number(actualDuration.toFixed(2));
    }
    media.structuralMetadata.urlSourcePlatform = sourceType;

    return {
      buffer,
      fileName,
      media,
      sourceType,
      resolvedUrl: safeUrl.toString(),
    };
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
}

export async function extractPublicMediaFromUrl(rawUrl: string): Promise<ExtractedUrlMedia> {
  const safeUrl = await assertSafePublicHttpUrl(rawUrl);
  const sourceType = classifySupportedMediaUrl(safeUrl);

  if (sourceType === 'direct') {
    return fetchDirectPublicMedia(safeUrl);
  }
  return fetchPlatformPublicMedia(safeUrl, sourceType);
}
