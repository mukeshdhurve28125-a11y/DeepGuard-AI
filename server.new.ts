import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import express, { type Request, type Response, type NextFunction } from 'express';
import multer from 'multer';
import { createServer as createViteServer } from 'vite';

import {
  assertSafePublicHttpUrl,
  validateMediaBuffer,
} from './server/utils/security.ts';

import {
  requireFirebaseAuth,
  getFirebaseProjectId,
} from './server/middleware/auth.ts';

import {
  getModelRegistrySnapshot,
  probeAllModelsHealth,
  getServerModelApiKey,
} from './server/config/modelRegistry.ts';

import {
  probeAdapterHealth,
  type AdapterTransportOptions,
} from './server/engine/adapters/baseAdapter.ts';

import { runMultimodalDetectionPipeline } from './server/engine/multimodalFusion.ts';
import { runGeminiContextualInspection } from './server/services/geminiService.ts';
import { generatePdfForensicReport } from './server/services/pdfReportService.ts';

const app = express();
const PORT = Number(process.env.PORT || 3000);
const MAX_FILE_SIZE = 100 * 1024 * 1024;

app.use(express.json({ limit: '2mb' }));

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_FILE_SIZE, files: 1 },
});

const PYTHON_INFERENCE_ORIGIN = 'http://127.0.0.1:8001';

const TRUSTED_PYTHON_PATHS = new Set([
  '/predict/visual',
  '/predict/audio',
  '/health',
]);

async function validateModelEndpointUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;

  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('Invalid model endpoint URL.');
  }

  if (
    parsed.origin === PYTHON_INFERENCE_ORIGIN &&
    TRUSTED_PYTHON_PATHS.has(parsed.pathname) &&
    !parsed.username &&
    !parsed.password &&
    !parsed.search &&
    !parsed.hash
  ) {
    return parsed;
  }

  return assertSafePublicHttpUrl(rawUrl);
}

const pythonModelTransport: AdapterTransportOptions = {
  urlValidator: validateModelEndpointUrl,
};

function getEndpointOverrides(body: any = {}) {
  return {
    visualEndpointUrl:
      typeof body.visualEndpointUrl === 'string'
        ? body.visualEndpointUrl.trim()
        : undefined,
    audioEndpointUrl:
      typeof body.audioEndpointUrl === 'string'
        ? body.audioEndpointUrl.trim()
        : undefined,
    avSyncEndpointUrl:
      typeof body.avSyncEndpointUrl === 'string'
        ? body.avSyncEndpointUrl.trim()
        : undefined,
  };
}

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Unexpected server error.';
}

function sendError(res: Response, error: unknown, status = 500) {
  console.error(error);
  res.status(status).json({
    error: getErrorMessage(error),
  });
}

function getModelStatus(snapshot: any): string {
  return (
    snapshot?.modelStatus ??
    snapshot?.status ??
    'MODEL_NOT_CONFIGURED'
  );
}

app.get('/api/health', async (req: Request, res: Response) => {
  try {
    const shouldProbe = req.query.probe === 'true';

    const registry: any = shouldProbe
      ? await probeAllModelsHealth(undefined, pythonModelTransport)
      : getModelRegistrySnapshot();

    res.json({
      service: 'DeepGuard AI Backend',
      status: 'ok',
      firebaseProjectId: getFirebaseProjectId(),
      geminiContextAvailable: Boolean(process.env.GEMINI_API_KEY),
      modelStatus: getModelStatus(registry),
      models: registry?.models ?? [],
      modelDetails: registry,
    });
  } catch (error) {
    sendError(res, error);
  }
});

app.post(
  '/api/models/health',
  requireFirebaseAuth,
  async (req: Request, res: Response) => {
    try {
      const overrides = getEndpointOverrides(req.body);
      const registry = await probeAllModelsHealth(
        overrides,
        pythonModelTransport,
      );
      res.json(registry);
    } catch (error) {
      sendError(res, error);
    }
  },
);

app.post(
  '/api/models/registry',
  requireFirebaseAuth,
  (req: Request, res: Response) => {
    try {
      res.json(getModelRegistrySnapshot(getEndpointOverrides(req.body)));
    } catch (error) {
      sendError(res, error);
    }
  },
);

app.post(
  '/api/models/validate-endpoint',
  requireFirebaseAuth,
  async (req: Request, res: Response) => {
    try {
      const { endpointUrl, modality } = req.body ?? {};

      if (
        typeof endpointUrl !== 'string' ||
        !['visual', 'audio', 'av_sync'].includes(modality)
      ) {
        res.status(400).json({ error: 'Invalid endpoint URL or modality.' });
        return;
      }

      const validatedUrl = await validateModelEndpointUrl(endpointUrl);

      const result = await probeAdapterHealth({
        modality,
        endpointUrl: validatedUrl.toString(),
        apiKey: getServerModelApiKey(modality),
        timeoutMs: 10000,
        transport: pythonModelTransport,
      });

      res.json({
        valid: true,
        reachable: Boolean((result as any)?.healthy ?? (result as any)?.ok),
        availability: result,
        provider: 'DeepGuard model endpoint',
        version: null,
        latencyMs: (result as any)?.latencyMs ?? null,
        detail: (result as any)?.message ?? null,
        sanitizedUrl: validatedUrl.origin + validatedUrl.pathname,
      });
    } catch (error) {
      res.status(400).json({
        valid: false,
        reachable: false,
        availability: null,
        detail: getErrorMessage(error),
      });
    }
  },
);

app.post(
  '/api/detection/analyze',
  requireFirebaseAuth,
  upload.single('file'),
  async (req: Request, res: Response) => {
    try {
      if (!req.file) {
        res.status(400).json({ error: 'Please upload a media file.' });
        return;
      }

      const fileName = path.basename(req.file.originalname || 'uploaded-file');
      const media = validateMediaBuffer(
        req.file.buffer,
        fileName,
        req.file.mimetype,
      );

      const modalityMode = req.body.modalityMode || media.mediaType;
      const includeGeminiContext =
        req.body.includeGeminiContext === 'true';

      const overrides = getEndpointOverrides(req.body);
      const registry = getModelRegistrySnapshot(overrides);

      let geminiContext;

      if (includeGeminiContext && process.env.GEMINI_API_KEY) {
        geminiContext = await runGeminiContextualInspection({
          buffer: req.file.buffer,
          mimeType: media.mimeType,
          mediaType: media.mediaType,
          fileName,
          structuralMetadata: media.structuralMetadata,
        });
      }

      const report = await runMultimodalDetectionPipeline({
        buffer: req.file.buffer,
        fileName,
        media,
        modalityMode,
        registry,
        geminiContext,
        transport: pythonModelTransport,
      });

      res.json(report);
    } catch (error) {
      sendError(res, error, 400);
    }
  },
);

app.post(
  '/api/detection/analyze-url',
  requireFirebaseAuth,
  async (req: Request, res: Response) => {
    try {
      const { url, includeGeminiContext } = req.body ?? {};

      if (typeof url !== 'string' || !url.trim()) {
        res.status(400).json({ error: 'A media URL is required.' });
        return;
      }

      const safeUrl = await assertSafePublicHttpUrl(url);

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 20000);

      let response: globalThis.Response;

      try {
        response = await fetch(safeUrl, {
          method: 'GET',
          redirect: 'manual',
          signal: controller.signal,
        });
      } finally {
        clearTimeout(timeout);
      }

      if (response.status >= 300 && response.status < 400) {
        res.status(400).json({
          error: 'Redirected media URLs are not supported for security reasons.',
        });
        return;
      }

      if (!response.ok) {
        res.status(400).json({
          error: `Unable to fetch media URL (HTTP ${response.status}).`,
        });
        return;
      }

      const declaredLength = Number(response.headers.get('content-length') || 0);

      if (declaredLength > MAX_FILE_SIZE) {
        res.status(413).json({ error: 'Remote media file is too large.' });
        return;
      }

      if (!response.body) {
        res.status(400).json({ error: 'The URL returned an empty response.' });
        return;
      }

      const reader = response.body.getReader();
      const chunks: Uint8Array[] = [];
      let totalBytes = 0;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        totalBytes += value.byteLength;

        if (totalBytes > MAX_FILE_SIZE) {
          await reader.cancel();
          res.status(413).json({ error: 'Remote media file is too large.' });
          return;
        }

        chunks.push(value);
      }

      const buffer = Buffer.concat(chunks);
      const urlFileName = path.basename(safeUrl.pathname) || 'remote-media';
      const fileName = urlFileName.includes('.')
        ? urlFileName
        : `remote-media.bin`;

      const media = validateMediaBuffer(
        buffer,
        fileName,
        response.headers.get('content-type') || undefined,
      );

      const overrides = getEndpointOverrides(req.body);
      const registry = getModelRegistrySnapshot(overrides);

      let geminiContext;

      if (includeGeminiContext === true && process.env.GEMINI_API_KEY) {
        geminiContext = await runGeminiContextualInspection({
          buffer,
          mimeType: media.mimeType,
          mediaType: media.mediaType,
          fileName,
          structuralMetadata: media.structuralMetadata,
        });
      }

      const report = await runMultimodalDetectionPipeline({
        buffer,
        fileName,
        media,
        modalityMode: media.mediaType,
        sourceUrl: safeUrl.toString(),
        registry,
        geminiContext,
        transport: pythonModelTransport,
      });

      res.json(report);
    } catch (error) {
      sendError(res, error, 400);
    }
  },
);

app.post(
  '/api/reports/pdf',
  requireFirebaseAuth,
  async (req: Request, res: Response) => {
    try {
      const body = req.body ?? {};

      if (
        typeof body.id !== 'string' ||
        typeof body.fileName !== 'string' ||
        typeof body.classification !== 'string'
      ) {
        res.status(400).json({ error: 'Invalid report information.' });
        return;
      }

      const pdfBuffer = await generatePdfForensicReport({
        ...body,
        timestamp: body.timestamp || new Date().toISOString(),
        generatedByEmail: (req as any).authUser?.email ?? null,
      });

      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader(
        'Content-Disposition',
        'attachment; filename="DeepGuard-Forensic-Report.pdf"',
      );
      res.send(pdfBuffer);
    } catch (error) {
      sendError(res, error);
    }
  },
);

async function startServer() {
  const isProduction = process.env.NODE_ENV === 'production';

  if (isProduction) {
    const distPath = path.resolve(process.cwd(), 'dist');

    app.use(express.static(distPath));

    app.use((req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      configFile: path.resolve(process.cwd(), 'vite.config.ts'),
      server: { middlewareMode: true },
      appType: 'custom',
    });

    app.use(vite.middlewares);

    app.use(async (req: Request, res: Response, next: NextFunction) => {
      try {
        const indexPath = path.resolve(process.cwd(), 'index.html');
        let html = fs.readFileSync(indexPath, 'utf-8');
        html = await vite.transformIndexHtml(req.originalUrl, html);

        res.status(200).set({ 'Content-Type': 'text/html' }).end(html);
      } catch (error) {
        next(error);
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`DeepGuard AI server running at http://localhost:${PORT}`);
    console.log(`Environment: ${isProduction ? 'production' : 'development'}`);
  });
}

startServer().catch((error) => {
  console.error('Failed to start DeepGuard AI server:', error);
  process.exit(1);
});