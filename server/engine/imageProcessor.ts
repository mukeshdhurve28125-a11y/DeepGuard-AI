import {
  getServerModelApiKey,
  type DetectionModelDescriptor,
} from '../config/modelRegistry.ts';
import type { ValidatedMediaFile } from '../utils/security.ts';
import type { AdapterTransportOptions } from './adapters/baseAdapter.ts';
import { inferVisualDeepfake } from './adapters/visualAdapter.ts';
import type { ModalityInferenceResult } from './types.ts';

export async function runImageProcessing(
  buffer: Buffer,
  media: ValidatedMediaFile,
  modelDescriptor: DetectionModelDescriptor,
  transport?: AdapterTransportOptions
): Promise<ModalityInferenceResult> {
  if (media.mediaType !== 'image') {
    return {
      status: 'NOT_APPLICABLE',
      score: null,
      detail: 'Still image pipeline skipped for non-image upload.',
    };
  }

  if (
    modelDescriptor.configurationStatus !== 'CONFIGURED' ||
    !modelDescriptor.configuredEndpoint
  ) {
    return {
      status: 'MODEL_NOT_CONFIGURED',
      score: null,
      detail: `Image structural validation (${media.detectedFormat}, ${media.sizeBytes} bytes) succeeded, but ${modelDescriptor.displayName} (${modelDescriptor.architecture}) is MODEL_NOT_CONFIGURED.`,
    };
  }

  const outcome = await inferVisualDeepfake(buffer, media, {
    endpointUrl: modelDescriptor.configuredEndpoint,
    healthCheckUrl: modelDescriptor.healthCheckUrl,
    apiKey: getServerModelApiKey('visual'),
    timeoutMs: modelDescriptor.timeoutMs,
    expectedModel: 'ResNet18',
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
    score: outcome.data.visualScore,
    confidence: outcome.data.confidence,
    modelVersion: outcome.data.modelVersion ?? modelDescriptor.version,
    provider: outcome.data.provider ?? modelDescriptor.provider,
    latencyMs: outcome.latencyMs,
    detail: `Validated visual model scored manipulation likelihood at ${outcome.data.visualScore}%.`,
    facesDetected: outcome.data.facesDetected,
    framePredictions: outcome.data.framePredictions,
    suspiciousTimestamps: outcome.data.suspiciousTimestamps,
    heatmapUrl: outcome.data.heatmapUrl,
  };
}
