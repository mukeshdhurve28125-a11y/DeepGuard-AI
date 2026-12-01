
import {
  getServerModelApiKey,
  type DetectionModelDescriptor,
} from '../config/modelRegistry.ts';
import type { ValidatedMediaFile } from '../utils/security.ts';
import { inferAudioDeepfake } from './adapters/audioAdapter.ts';
import type { AdapterTransportOptions } from './adapters/baseAdapter.ts';
import type { ModalityInferenceResult } from './types.ts';

export async function runAudioProcessing(
  buffer: Buffer,
  media: ValidatedMediaFile,
  modelDescriptor: DetectionModelDescriptor,
  transport?: AdapterTransportOptions
): Promise<ModalityInferenceResult> {
  if (media.mediaType === 'image') {
    return {
      status: 'NOT_APPLICABLE',
      score: null,
      detail: 'Acoustic analysis is not applicable to still image files.',
    };
  }

  if (
    modelDescriptor.configurationStatus !== 'CONFIGURED' ||
    !modelDescriptor.configuredEndpoint
  ) {
    return {
      status: 'MODEL_NOT_CONFIGURED',
      score: null,
      detail:
        media.mediaType === 'audio'
          ? `Audio waveform header verified (${media.detectedFormat}), but ${modelDescriptor.displayName} (${modelDescriptor.architecture}) is MODEL_NOT_CONFIGURED.`
          : `Video audio-track extraction requires FFmpeg + ${modelDescriptor.displayName}, currently MODEL_NOT_CONFIGURED.`,
    };
  }

  const outcome = await inferAudioDeepfake(buffer, media, {
    endpointUrl: modelDescriptor.configuredEndpoint,
    healthCheckUrl: modelDescriptor.healthCheckUrl,
    apiKey: getServerModelApiKey('audio'),
    timeoutMs: modelDescriptor.timeoutMs,
    expectedFeatures: 'log_mel_spectrogram_128',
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
              : outcome.errorCode === 'UNAVAILABLE' ||
                  outcome.errorCode === 'SSRF_BLOCKED'
                ? 'UNAVAILABLE'
                : 'ERROR',
      score: null,
      latencyMs: outcome.latencyMs,
      detail: outcome.message,
    };
  }

  return {
    status: 'AVAILABLE',
    score: outcome.data.audioScore,
    confidence: outcome.data.confidence,
    modelVersion: outcome.data.modelVersion ?? modelDescriptor.version,
    provider: outcome.data.provider ?? modelDescriptor.provider,
    latencyMs: outcome.latencyMs,
    detail: `Acoustic Mel-spectrogram CNN scored ${outcome.data.audioScore}%.`,
    suspiciousTimestamps: outcome.data.suspiciousTimestamps,
    heatmapUrl: outcome.data.heatmapUrl,
  };
}

