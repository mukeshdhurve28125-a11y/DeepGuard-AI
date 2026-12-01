
import crypto from 'node:crypto';
import type { ValidatedMediaFile } from '../../utils/security.ts';
import {
  validateAudioModelResponse,
  type AudioModelRequestMeta,
  type ValidatedAudioOutput,
} from '../contracts.ts';
import {
  invokeValidatedMultipartInference,
  probeAdapterHealth,
  type AdapterResult,
  type AdapterTransportOptions,
  type HealthProbeOutcome,
} from './baseAdapter.ts';

export interface AudioAdapterConfig {
  endpointUrl: string | null;
  healthCheckUrl?: string | null;
  apiKey?: string | null;
  timeoutMs?: number;
  expectedFeatures?: string;
  transport?: AdapterTransportOptions;
}

export function buildAudioInferenceForm(
  buffer: Buffer,
  media: ValidatedMediaFile,
  expectedFeatures = 'log_mel_spectrogram_128'
): { form: FormData; meta: AudioModelRequestMeta } {
  const mediaType: 'audio' | 'video' =
    media.mediaType === 'video' ? 'video' : 'audio';

  const meta: AudioModelRequestMeta = {
    requestId: `aud-${crypto.randomUUID()}`,
    modality: 'audio',
    mediaType,
    extension: media.extension,
    sha256: media.sha256,
    sizeBytes: media.sizeBytes,
    expectedFeatures,
  };

  const form = new FormData();
  form.append(
    'file',
    new Blob([new Uint8Array(buffer)], { type: media.mimeType }),
    `upload.${media.extension}`
  );
  form.append('modality', meta.modality);
  form.append('media_type', meta.mediaType);
  form.append('request_id', meta.requestId);
  form.append('sha256', meta.sha256);
  form.append('expected_features', meta.expectedFeatures);

  return { form, meta };
}

export async function inferAudioDeepfake(
  buffer: Buffer,
  media: ValidatedMediaFile,
  config: AudioAdapterConfig
): Promise<AdapterResult<ValidatedAudioOutput>> {
  const { form } = buildAudioInferenceForm(
    buffer,
    media,
    config.expectedFeatures || 'log_mel_spectrogram_128'
  );

  return invokeValidatedMultipartInference({
    ctx: {
      modality: 'audio',
      endpointUrl: config.endpointUrl,
      healthCheckUrl: config.healthCheckUrl,
      apiKey: config.apiKey,
      timeoutMs: config.timeoutMs ?? 30_000,
      transport: config.transport,
    },
    form,
    validator: validateAudioModelResponse,
  });
}

export async function checkAudioModelHealth(
  config: AudioAdapterConfig
): Promise<HealthProbeOutcome> {
  return probeAdapterHealth({
    modality: 'audio',
    endpointUrl: config.endpointUrl,
    healthCheckUrl: config.healthCheckUrl,
    apiKey: config.apiKey,
    timeoutMs: config.timeoutMs ?? 6000,
    transport: config.transport,
  });
}

