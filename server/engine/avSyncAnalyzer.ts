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
      avSyncStatus: 'unavailable',
      avSyncInterpretation: outcome.message,
      avSyncAdvisoryOnly: true,
    };
  }

  const derivedStatus =
    outcome.data.status ?? (outcome.data.trackCount > 0 ? 'available' : 'no_track');
  const derivedInterpretation =
    outcome.data.interpretation ||
    (typeof outcome.data.syncOffsetFrames === 'number'
      ? outcome.data.syncOffsetFrames < 0
        ? 'Audio delayed relative to video (25 FPS = 40 ms/frame).'
        : outcome.data.syncOffsetFrames > 0
          ? 'Audio advanced relative to video (25 FPS = 40 ms/frame).'
          : 'Estimated offset is near zero (25 FPS = 40 ms/frame).'
      : 'No reliable face track was available.');

  return {
    status: 'AVAILABLE',
    score: null,
    confidence: outcome.data.confidence,
    modelVersion: outcome.data.modelVersion ?? modelDescriptor.version,
    provider: outcome.data.provider ?? modelDescriptor.provider,
    latencyMs: outcome.latencyMs,
    detail:
      `SyncNet advisory only: offset ${outcome.data.syncOffsetMs ?? 'unavailable'} ms, ` +
      `${outcome.data.syncOffsetFrames ?? 'unavailable'} frames; confidence ${outcome.data.confidence ?? 'unavailable'}, ` +
      `distance ${outcome.data.distance ?? 'unavailable'}, face ${outcome.data.hasFace}, tracks ${outcome.data.trackCount}. ` +
      'Not used for fake/real classification.',
    avSyncSeries: outcome.data.avSyncSeries,
    avSyncOffsetMs: outcome.data.syncOffsetMs,
    avSyncOffsetFrames: outcome.data.syncOffsetFrames,
    avSyncConfidence: outcome.data.confidence,
    avSyncDistance: outcome.data.distance,
    avSyncHasFace: outcome.data.hasFace,
    avSyncTrackCount: outcome.data.trackCount,
    avSyncStatus: derivedStatus,
    avSyncInterpretation: derivedInterpretation,
    avSyncAdvisoryOnly: true,
    suspiciousTimestamps: outcome.data.suspiciousTimestamps,
  };
}
