import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import net from 'node:net';
import path from 'node:path';

export type MediaType = 'video' | 'audio' | 'image';

export const ALLOWED_MEDIA_EXTENSIONS = new Set([
  'mp4',
  'mov',
  'avi',
  'mkv',
  'webm',
  'mp3',
  'wav',
  'jpg',
  'jpeg',
  'png',
]);

export type SupportedUrlSource =
  | 'youtube'
  | 'instagram'
  | 'facebook'
  | 'tiktok'
  | 'vimeo'
  | 'twitter'
  | 'direct';

export function classifySupportedMediaUrl(parsed: URL): SupportedUrlSource {
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  const matchesDomain = (domain: string) => host === domain || host.endsWith(`.${domain}`);

  if (matchesDomain('youtube.com') || matchesDomain('youtu.be')) {
    return 'youtube';
  }
  if (matchesDomain('instagram.com')) {
    return 'instagram';
  }
  if (matchesDomain('facebook.com') || matchesDomain('fb.watch')) {
    return 'facebook';
  }
  if (matchesDomain('tiktok.com')) {
    return 'tiktok';
  }
  if (matchesDomain('vimeo.com')) {
    return 'vimeo';
  }
  if (matchesDomain('x.com') || matchesDomain('twitter.com')) {
    return 'twitter';
  }
  return 'direct';
}

export interface ValidatedMediaFile {
  mediaType: MediaType;
  extension: string;
  detectedFormat: string;
  mimeType: string;
  sizeBytes: number;
  sha256: string;
  structuralMetadata: Record<string, string | number | boolean>;
}

export function resolveSafeTempPath(baseDir: string, unsafeName: string): string {
  const safeBase = path.resolve(baseDir);
  const cleanName = path.basename(unsafeName).replace(/[^a-zA-Z0-9._-]/g, '_');
  const candidate = path.resolve(safeBase, `${Date.now()}-${crypto.randomUUID()}-${cleanName}`);
  if (!candidate.startsWith(safeBase + path.sep)) {
    throw new Error('Invalid file path resolution detected.');
  }
  return candidate;
}

function isPrivateOrReservedIpv4(ip: string): boolean {
  const parts = ip.split('.').map((n) => Number.parseInt(n, 10));
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local & cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 192 && b === 0 && parts[2] === 0) return true; // 192.0.0.0/24
  if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15 benchmarking
  if (a >= 224) return true; // multicast/reserved
  return false;
}

function isPrivateOrReservedIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    return isPrivateOrReservedIpv4(ip);
  }
  if (net.isIPv6(ip)) {
    const normalized = ip.toLowerCase();
    if (
      normalized === '::' ||
      normalized === '::1' ||
      normalized.startsWith('fc') ||
      normalized.startsWith('fd') ||
      normalized.startsWith('fe80') ||
      normalized.startsWith('ff') ||
      normalized.startsWith('64:ff9b:') ||
      normalized.startsWith('2002:')
    ) {
      return true;
    }
    if (normalized.startsWith('::ffff:')) {
      const mapped = normalized.slice('::ffff:'.length);
      if (net.isIPv4(mapped)) {
        return isPrivateOrReservedIpv4(mapped);
      }
      const hexPair = /^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(mapped);
      if (hexPair) {
        const hi = Number.parseInt(hexPair[1], 16);
        const lo = Number.parseInt(hexPair[2], 16);
        const ipv4 = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
        return isPrivateOrReservedIpv4(ipv4);
      }
      return true; // Fail closed on unrecognized ::ffff: syntax
    }
    return false;
  }
  return true;
}

/**
 * Strict SSRF protection for user-supplied public media URLs and model endpoints.
 */
export async function assertSafePublicHttpUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('Invalid URL format. Provide a valid http:// or https:// URL.');
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Only HTTP and HTTPS protocols are allowed.');
  }

  if (parsed.username || parsed.password) {
    throw new Error('Embedded credentials in URLs are not permitted.');
  }

  const host = parsed.hostname.toLowerCase();
  const unbracketedHost = host.replace(/^\[|\]$/g, '');
  if (
    unbracketedHost === 'localhost' ||
    unbracketedHost.endsWith('.local') ||
    unbracketedHost.endsWith('.internal') ||
    unbracketedHost === 'metadata.google.internal' ||
    unbracketedHost === 'metadata'
  ) {
    throw new Error('Access to internal, loopback, or metadata hostnames is blocked.');
  }

  if (net.isIP(unbracketedHost)) {
    if (isPrivateOrReservedIp(unbracketedHost)) {
      throw new Error('Access to private, loopback, or link-local IP addresses is blocked.');
    }
    return parsed;
  }

  const records = await dns.lookup(host, { all: true }).catch(() => []);
  if (!records || records.length === 0) {
    throw new Error(`Could not resolve public hostname "${host}".`);
  }

  for (const rec of records) {
    if (isPrivateOrReservedIp(rec.address)) {
      throw new Error(`Hostname "${host}" resolved to a restricted internal IP address.`);
    }
  }

  return parsed;
}

function parsePngDimensions(buf: Buffer): { width?: number; height?: number } {
  if (buf.length < 24) return {};
  if (buf.subarray(12, 16).toString('ascii') !== 'IHDR') return {};
  return {
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20),
  };
}

function parseJpegDimensions(buf: Buffer): { width?: number; height?: number } {
  let offset = 2;
  while (offset + 8 < buf.length) {
    if (buf[offset] !== 0xff) {
      offset += 1;
      continue;
    }
    const marker = buf[offset + 1];
    if (marker === 0xd8 || marker === 0xd9) {
      offset += 2;
      continue;
    }
    const segLen = buf.readUInt16BE(offset + 2);
    if (segLen < 2) break;
    if (
      marker === 0xc0 ||
      marker === 0xc1 ||
      marker === 0xc2 ||
      marker === 0xc3
    ) {
      if (offset + 9 < buf.length) {
        return {
          height: buf.readUInt16BE(offset + 5),
          width: buf.readUInt16BE(offset + 7),
        };
      }
      break;
    }
    offset += 2 + segLen;
  }
  return {};
}

function parseWavMetadata(buf: Buffer): Record<string, string | number | boolean> {
  const meta: Record<string, string | number | boolean> = { container: 'RIFF/WAVE' };
  if (buf.length >= 36 && buf.subarray(12, 16).toString('ascii') === 'fmt ') {
    const channels = buf.readUInt16LE(22);
    const sampleRate = buf.readUInt32LE(24);
    const byteRate = buf.readUInt32LE(28);
    const bitsPerSample = buf.readUInt16LE(34);
    meta.channels = channels;
    meta.sampleRateHz = sampleRate;
    meta.bitsPerSample = bitsPerSample;
    if (byteRate > 0) {
      meta.estimatedDurationSec = Number((buf.length / byteRate).toFixed(2));
    }
  }
  return meta;
}

/**
 * Validates file extension and inspects real magic bytes to prevent extension spoofing.
 */
export function validateMediaBuffer(
  buffer: Buffer,
  fileName: string,
  declaredMime?: string
): ValidatedMediaFile {
  if (!buffer || buffer.length === 0) {
    throw new Error('Uploaded file is empty (0 bytes).');
  }

  const ext = path.extname(fileName).replace('.', '').toLowerCase();
  if (!ALLOWED_MEDIA_EXTENSIONS.has(ext)) {
    throw new Error(
      `Unsupported file extension ".${ext || 'unknown'}". Allowed: MP4, MOV, AVI, MKV, MP3, WAV, JPG, JPEG, PNG.`
    );
  }

  const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');
  const sizeBytes = buffer.length;

  // Image magic checks
  if (ext === 'png') {
    const isPng =
      buffer.length >= 8 &&
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47;
    if (!isPng) {
      throw new Error('File signature mismatch: invalid PNG binary header.');
    }
    const dims = parsePngDimensions(buffer);
    return {
      mediaType: 'image',
      extension: ext,
      detectedFormat: 'PNG',
      mimeType: 'image/png',
      sizeBytes,
      sha256,
      structuralMetadata: {
        container: 'PNG',
        ...(dims.width ? { widthPx: dims.width } : {}),
        ...(dims.height ? { heightPx: dims.height } : {}),
      },
    };
  }

  if (ext === 'jpg' || ext === 'jpeg') {
    const isJpeg =
      buffer.length >= 3 &&
      buffer[0] === 0xff &&
      buffer[1] === 0xd8 &&
      buffer[2] === 0xff;
    if (!isJpeg) {
      throw new Error('File signature mismatch: invalid JPEG binary header.');
    }
    const dims = parseJpegDimensions(buffer);
    return {
      mediaType: 'image',
      extension: ext,
      detectedFormat: 'JPEG',
      mimeType: 'image/jpeg',
      sizeBytes,
      sha256,
      structuralMetadata: {
        container: 'JPEG/JFIF',
        ...(dims.width ? { widthPx: dims.width } : {}),
        ...(dims.height ? { heightPx: dims.height } : {}),
      },
    };
  }

  // Audio magic checks
  if (ext === 'wav') {
    const isWav =
      buffer.length >= 12 &&
      buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buffer.subarray(8, 12).toString('ascii') === 'WAVE';
    if (!isWav) {
      throw new Error('File signature mismatch: invalid RIFF/WAVE header.');
    }
    return {
      mediaType: 'audio',
      extension: ext,
      detectedFormat: 'WAV',
      mimeType: 'audio/wav',
      sizeBytes,
      sha256,
      structuralMetadata: parseWavMetadata(buffer),
    };
  }

  if (ext === 'mp3') {
    const hasId3 = buffer.length >= 3 && buffer.subarray(0, 3).toString('ascii') === 'ID3';
    const hasMpegSync =
      buffer.length >= 2 && buffer[0] === 0xff && (buffer[1] & 0xe0) === 0xe0;
    if (!hasId3 && !hasMpegSync) {
      throw new Error('File signature mismatch: invalid MP3 ID3 or MPEG frame sync header.');
    }
    return {
      mediaType: 'audio',
      extension: ext,
      detectedFormat: 'MP3',
      mimeType: 'audio/mpeg',
      sizeBytes,
      sha256,
      structuralMetadata: {
        container: hasId3 ? 'MPEG Audio (ID3v2)' : 'MPEG Audio Frame',
        hasId3Tag: hasId3,
      },
    };
  }

  // Video magic checks
  if (ext === 'mp4' || ext === 'mov') {
    const ftypIndex = buffer.subarray(0, Math.min(64, buffer.length)).indexOf('ftyp');
    if (ftypIndex < 0) {
      throw new Error(`File signature mismatch: missing ISO Base Media 'ftyp' box for .${ext}.`);
    }
    const brand =
      ftypIndex + 8 <= buffer.length
        ? buffer.subarray(ftypIndex + 4, ftypIndex + 8).toString('ascii').replace(/[^\x20-\x7e]/g, '')
        : ext;
    return {
      mediaType: 'video',
      extension: ext,
      detectedFormat: ext.toUpperCase(),
      mimeType: declaredMime && declaredMime.startsWith('video/') ? declaredMime : `video/${ext === 'mov' ? 'quicktime' : 'mp4'}`,
      sizeBytes,
      sha256,
      structuralMetadata: {
        container: 'ISO-BMFF',
        majorBrand: brand || ext,
      },
    };
  }

  if (ext === 'avi') {
    const isAvi =
      buffer.length >= 12 &&
      buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buffer.subarray(8, 12).toString('ascii') === 'AVI ';
    if (!isAvi) {
      throw new Error('File signature mismatch: invalid RIFF/AVI binary header.');
    }
    return {
      mediaType: 'video',
      extension: ext,
      detectedFormat: 'AVI',
      mimeType: 'video/x-msvideo',
      sizeBytes,
      sha256,
      structuralMetadata: { container: 'RIFF/AVI' },
    };
  }

  if (ext === 'mkv' || ext === 'webm') {
    const isEbml =
      buffer.length >= 4 &&
      buffer[0] === 0x1a &&
      buffer[1] === 0x45 &&
      buffer[2] === 0xdf &&
      buffer[3] === 0xa3;
    if (!isEbml) {
      throw new Error(`File signature mismatch: invalid ${ext.toUpperCase()} EBML header.`);
    }
    return {
      mediaType: 'video',
      extension: ext,
      detectedFormat: ext.toUpperCase(),
      mimeType: ext === 'webm' ? 'video/webm' : 'video/x-matroska',
      sizeBytes,
      sha256,
      structuralMetadata: { container: ext === 'webm' ? 'WebM/EBML' : 'Matroska/EBML' },
    };
  }

  throw new Error('Unsupported media format.');
}
