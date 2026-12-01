import {
  getServerModelApiKey,
  type DetectionModelDescriptor,
} from '../config/modelRegistry.ts';
import type { ValidatedMediaFile } from '../utils/security.ts';
import type { AdapterTransportOptions } from './adapters/baseAdapter.ts';
import { inferAVSyncDeepfake } from './adapters/avSyncAdapter.ts';
import type { ModalityInferenceResult } from './types.ts';

export async function runAVSyncAnalysis(
  buffer: Buffer,
  media: ValidatedMediaFile,
  modelDescriptor: DetectionModelDescriptor,
  transport?: AdapterTransportOptions
): Promise<ModalityInferenceResult> {
  if (media.mediaType !== 'video') {
    return {
      status: 'NOT_APPLICABLE',
      score: null,
      detail: 'Audio-visual lip synchronization requires paired video and audio streams.',
    };
  }

  if (
    modelDescriptor.configurationStatus !== 'CONFIGURED' ||
    !modelDescriptor.configuredEndpoint
  ) {
    return {
      status: 'MODEL_NOT_CONFIGURED',
      score: null,
      detail: `${modelDescriptor.displayName} (${modelDescriptor.architecture}) is MODEL_NOT_CONFIGURED. Lip-movement to phoneme alignment cannot be scored without validated weights.`,
    };
  }

  const outcome = await inferAVSyncDeepfake(buffer, media, {
    endpointUrl: modelDescriptor.configuredEndpoint,
    healthCheckUrl: modelDescriptor.healthCheckUrl,
    apiKey: getServerModelApiKey('av_sync'),
    timeoutMs: modelDescriptor.timeoutMs,
    expectedModel: 'LipMotionPhonemeSyncNet',
    transport,
  });

  if (!outcome.ok) {
    return {
      status:
        outcome.errorCode === 'MODEL_NOT_CONFIGURED'
          ? 'MODEL_NOT_CONFIGURED'
          : outcome.errorCode === 'TIMEOUT'
            ? 'TIMEOUT'
            : outcome.errorCode === 'INVALID_RESPONSE'
              ? 'INVALID_RESPONSE'
              : outcome.errorCode === 'UNAVAILABLE' || outcome.errorCode === 'SSRF_BLOCKED'
                ? 'UNAVAILABLE'
                : 'ERROR',
      score: null,
      latencyMs: outcome.latencyMs,
      detail: outcome.message,
    };
  }

  return {
    status: 'AVAILABLE',
    score: outcome.data.avSyncScore,
    confidence: outcome.data.confidence,
    modelVersion: outcome.data.modelVersion ?? modelDescriptor.version,
    provider: outcome.data.provider ?? modelDescriptor.provider,
    latencyMs: outcome.latencyMs,
    detail:
      outcome.data.syncOffsetMs !== null
        ? `Cross-modal AV-Sync alignment scored ${outcome.data.avSyncScore}% (estimated offset ${outcome.data.syncOffsetMs} ms).`
        : `Cross-modal AV-Sync alignment scored ${outcome.data.avSyncScore}%.`,
    avSyncSeries: outcome.data.avSyncSeries,
    suspiciousTimestamps: outcome.data.suspiciousTimestamps,
  };
}
