import type {
  AnalysisResult,
  AVSyncPoint,
  BackendHealthStatus,
  DetectedFace,
  DetectionClassification,
  FramePrediction,
  MediaType,
  ModelOverallStatus,
  ModelRegistrySnapshot,
  SuspiciousTimestamp,
  UnavailableModalityDetail,
} from '../types/detection';

export function inferMediaType(fileName: string, mimeType?: string): MediaType {
  if (mimeType) {
    if (mimeType.startsWith('video/')) return 'video';
    if (mimeType.startsWith('audio/')) return 'audio';
    if (mimeType.startsWith('image/')) return 'image';
  }
  const ext = fileName.split('.').pop()?.toLowerCase() || '';
  if (['mp4', 'mov', 'avi', 'mkv', 'webm'].includes(ext)) return 'video';
  if (['mp3', 'wav', 'flac', 'ogg', 'm4a'].includes(ext)) return 'audio';
  return 'image';
}

export function extractApiErrorMessage(parsed: unknown, fallback: string): string {
  if (!parsed || typeof parsed !== 'object') return fallback;
  const obj = parsed as Record<string, unknown>;
  if (typeof obj.detail === 'string' && obj.detail.trim()) return obj.detail;
  if (typeof obj.error === 'string' && obj.error.trim()) return obj.error;
  return fallback;
}

function toNullableScore(val: unknown): number | null {
  if (typeof val !== 'number' || Number.isNaN(val)) return null;
  return Number(Math.max(0, Math.min(100, val)).toFixed(2));
}

function toNullableFiniteNumber(val: unknown): number | null {
  return typeof val === 'number' && Number.isFinite(val) ? val : null;
}

export function normalizeServerDetectionResponse(
  rawInput: unknown,
  fallbackMeta: { fileName: string; mediaType: MediaType; fileSizeBytes?: number; sourceUrl?: string }
): AnalysisResult {
  const data = (rawInput && typeof rawInput === 'object' ? rawInput : {}) as Record<string, unknown>;

  const modelStatus: ModelOverallStatus =
    data.modelStatus === 'VALIDATED_MODEL_ACTIVE' ||
    data.modelStatus === 'PARTIAL_MODEL_COVERAGE'
      ? data.modelStatus
      : 'MODEL_NOT_CONFIGURED';

  const classification: DetectionClassification =
    data.classification === 'Likely Real' ||
    data.classification === 'Potentially Manipulated' ||
    data.classification === 'Inconclusive'
      ? data.classification
      : 'MODEL_NOT_CONFIGURED';

  const geminiObj =
    data.geminiContext && typeof data.geminiContext === 'object'
      ? (data.geminiContext as AnalysisResult['geminiContext'])
      : undefined;

  return {
    id:
      typeof data.id === 'string' && data.id.trim()
        ? data.id
        : `DG-${Date.now().toString(36).toUpperCase()}`,
    fileName: typeof data.fileName === 'string' ? data.fileName : fallbackMeta.fileName,
    mediaType: (typeof data.mediaType === 'string'
      ? data.mediaType
      : fallbackMeta.mediaType) as MediaType,
    modalityMode: (typeof data.modalityMode === 'string'
      ? data.modalityMode
      : 'multimodal') as AnalysisResult['modalityMode'],
    fileSizeBytes:
      typeof data.fileSizeBytes === 'number' ? data.fileSizeBytes : fallbackMeta.fileSizeBytes,
    sha256: typeof data.sha256 === 'string' ? data.sha256 : undefined,
    detectedFormat: typeof data.detectedFormat === 'string' ? data.detectedFormat : undefined,
    sourceUrl: typeof data.sourceUrl === 'string' ? data.sourceUrl : fallbackMeta.sourceUrl,
    modelStatus,
    classification,
    isManipulated: Boolean(data.isManipulated),
    realProbability: toNullableScore(data.realProbability),
    fakeProbability: toNullableScore(data.fakeProbability),
    confidence: toNullableScore(data.confidence),
    visualScore: toNullableScore(data.visualScore),
    audioScore: toNullableScore(data.audioScore),
    avSyncScore: toNullableScore(data.avSyncScore),
    avSyncOffsetMs: toNullableFiniteNumber(data.avSyncOffsetMs),
    avSyncOffsetFrames: toNullableFiniteNumber(data.avSyncOffsetFrames),
    avSyncConfidence: toNullableFiniteNumber(data.avSyncConfidence),
    avSyncDistance: toNullableFiniteNumber(data.avSyncDistance),
    avSyncHasFace: typeof data.avSyncHasFace === 'boolean' ? data.avSyncHasFace : undefined,
    avSyncTrackCount:
      typeof data.avSyncTrackCount === 'number' && Number.isFinite(data.avSyncTrackCount)
        ? data.avSyncTrackCount
        : undefined,
    avSyncAdvisoryOnly: data.avSyncAdvisoryOnly === true,
    avSyncStatus:
      data.avSyncStatus === 'available' ||
      data.avSyncStatus === 'no_track' ||
      data.avSyncStatus === 'unavailable'
        ? data.avSyncStatus
        : undefined,
    avSyncInterpretation:
      typeof data.avSyncInterpretation === 'string' ? data.avSyncInterpretation : null,
    avSyncModelVersion:
      typeof data.avSyncModelVersion === 'string' ? data.avSyncModelVersion : null,
    avSyncProvider: typeof data.avSyncProvider === 'string' ? data.avSyncProvider : null,
    processingTimeMs:
      typeof data.processingTimeMs === 'number' ? Math.round(data.processingTimeMs) : null,
    explanation:
      typeof data.explanation === 'string' && data.explanation.trim()
        ? data.explanation
        : 'Verification pipeline completed.',
    unavailableModalities: Array.isArray(data.unavailableModalities)
      ? (data.unavailableModalities as UnavailableModalityDetail[])
      : undefined,
    geminiContext: geminiObj,
    geminiContextSummary: geminiObj?.summary ?? null,
    status: 'active',
    structuralMetadata:
      data.structuralMetadata && typeof data.structuralMetadata === 'object'
        ? (data.structuralMetadata as Record<string, string | number | boolean>)
        : undefined,
    engineStages: Array.isArray(data.engineStages)
      ? (data.engineStages as AnalysisResult['engineStages'])
      : undefined,
    modelRegistry:
      data.modelRegistry && typeof data.modelRegistry === 'object'
        ? (data.modelRegistry as AnalysisResult['modelRegistry'])
        : undefined,
    timestamp:
      typeof data.timestamp === 'string' ? data.timestamp : new Date().toISOString(),
    detectedFaces: Array.isArray(data.detectedFaces)
      ? (data.detectedFaces as DetectedFace[])
      : undefined,
    suspiciousTimestamps: Array.isArray(data.suspiciousTimestamps)
      ? (data.suspiciousTimestamps as SuspiciousTimestamp[])
      : undefined,
    framePredictions: Array.isArray(data.framePredictions)
      ? (data.framePredictions as FramePrediction[])
      : undefined,
    avSyncSeries: Array.isArray(data.avSyncSeries)
      ? (data.avSyncSeries as AVSyncPoint[])
      : undefined,
    heatmapUrl: typeof data.heatmapUrl === 'string' ? data.heatmapUrl : undefined,
    rawResponse: data,
  };
}

export function buildServerPdfReportPayload(result: AnalysisResult): Record<string, unknown> {
  return {
    id: result.id,
    fileName: result.fileName,
    mediaType: result.mediaType,
    modalityMode: result.modalityMode,
    fileSizeBytes: result.fileSizeBytes ?? null,
    sha256: result.sha256 ?? null,
    sourceUrl: result.sourceUrl ?? null,
    modelStatus: result.modelStatus,
    classification: result.classification,
    realProbability: result.realProbability,
    fakeProbability: result.fakeProbability,
    confidence: result.confidence,
    visualScore: result.visualScore,
    audioScore: result.audioScore,
    avSyncScore: result.avSyncScore,
    avSyncOffsetMs: result.avSyncOffsetMs ?? null,
    avSyncOffsetFrames: result.avSyncOffsetFrames ?? null,
    avSyncConfidence: result.avSyncConfidence ?? null,
    avSyncDistance: result.avSyncDistance ?? null,
    avSyncHasFace: result.avSyncHasFace ?? null,
    avSyncTrackCount: result.avSyncTrackCount ?? null,
    avSyncAdvisoryOnly: result.avSyncAdvisoryOnly ?? false,
    avSyncStatus: result.avSyncStatus ?? null,
    avSyncInterpretation: result.avSyncInterpretation ?? null,
    avSyncModelVersion: result.avSyncModelVersion ?? null,
    avSyncProvider: result.avSyncProvider ?? null,
    processingTimeMs: result.processingTimeMs,
    explanation: result.explanation,
    geminiContextSummary: result.geminiContext?.summary ?? result.geminiContextSummary ?? null,
    timestamp: result.timestamp,
  };
}

export async function checkBackendHealth(probe = false): Promise<BackendHealthStatus> {
  const start = performance.now();
  try {
    const res = await fetch(probe ? '/api/health?probe=true' : '/api/health', {
      method: 'GET',
      signal: AbortSignal.timeout(probe ? 10_000 : 5000),
    });
    const latencyMs = Math.round(performance.now() - start);
    if (!res.ok) {
      return {
        reachable: false,
        latencyMs,
        checkedAt: new Date().toISOString(),
        error: `Engine health check returned HTTP ${res.status}.`,
      };
    }
    const json = (await res.json()) as Record<string, unknown>;
    return {
      reachable: true,
      latencyMs,
      checkedAt: new Date().toISOString(),
      service: typeof json.service === 'string' ? json.service : 'DeepGuard AI Node.js Engine',
      firebaseProjectId:
        typeof json.firebaseProjectId === 'string' ? json.firebaseProjectId : null,
      geminiContextAvailable: Boolean(json.geminiContextAvailable),
      modelStatus:
        json.modelStatus === 'VALIDATED_MODEL_ACTIVE' ||
        json.modelStatus === 'PARTIAL_MODEL_COVERAGE'
          ? json.modelStatus
          : 'MODEL_NOT_CONFIGURED',
      models:
        json.models && typeof json.models === 'object'
          ? (json.models as BackendHealthStatus['models'])
          : undefined,
      modelDetails:
        json.modelDetails && typeof json.modelDetails === 'object'
          ? (json.modelDetails as BackendHealthStatus['modelDetails'])
          : undefined,
    };
  } catch (err) {
    return {
      reachable: false,
      checkedAt: new Date().toISOString(),
      error: err instanceof Error ? err.message : 'Unable to reach DeepGuard AI Node.js server.',
    };
  }
}

export async function probeModelRegistryHealth(
  idToken: string,
  overrides?: {
    visualEndpointUrl?: string;
    audioEndpointUrl?: string;
    avSyncEndpointUrl?: string;
  }
): Promise<ModelRegistrySnapshot> {
  const res = await fetch('/api/models/health', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({
      visualEndpointUrl: overrides?.visualEndpointUrl || undefined,
      audioEndpointUrl: overrides?.audioEndpointUrl || undefined,
      avSyncEndpointUrl: overrides?.avSyncEndpointUrl || undefined,
    }),
    signal: AbortSignal.timeout(12_000),
  });
  const body = (await res.json().catch(() => null)) as Record<string, unknown> | null;
  if (!res.ok || !body) {
    throw new Error(extractApiErrorMessage(body, `Model health probe failed (HTTP ${res.status})`));
  }
  return body as unknown as ModelRegistrySnapshot;
}

export async function validateModelEndpoint(
  endpointUrl: string,
  idToken: string,
  modality: 'visual' | 'audio' | 'av_sync' = 'visual'
): Promise<{
  valid: boolean;
  reachable: boolean;
  availability?: string;
  provider?: string | null;
  version?: string | null;
  latencyMs?: number | null;
  detail?: string;
  sanitizedUrl?: string;
}> {
  const res = await fetch('/api/models/validate-endpoint', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({ endpointUrl, modality }),
    signal: AbortSignal.timeout(8000),
  });
  const body = (await res.json().catch(() => null)) as Record<string, unknown> | null;
  if (!res.ok) {
    return {
      valid: false,
      reachable: false,
      detail: extractApiErrorMessage(body, `Validation failed (HTTP ${res.status})`),
    };
  }
  return {
    valid: Boolean(body?.valid),
    reachable: Boolean(body?.reachable),
    availability: typeof body?.availability === 'string' ? body.availability : undefined,
    provider: typeof body?.provider === 'string' ? body.provider : null,
    version: typeof body?.version === 'string' ? body.version : null,
    latencyMs: typeof body?.latencyMs === 'number' ? body.latencyMs : null,
    detail: typeof body?.detail === 'string' ? body.detail : undefined,
    sanitizedUrl: typeof body?.sanitizedUrl === 'string' ? body.sanitizedUrl : undefined,
  };
}
