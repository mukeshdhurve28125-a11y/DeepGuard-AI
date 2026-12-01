import crypto from 'node:crypto';
import type { ValidatedMediaFile } from '../../utils/security.ts';
import {
  validateVisualModelResponse,
  type ValidatedVisualOutput,
  type VisualModelRequestMeta,
} from '../contracts.ts';
import {
  invokeValidatedMultipartInference,
  probeAdapterHealth,
  type AdapterResult,
  type AdapterTransportOptions,
  type HealthProbeOutcome,
} from './baseAdapter.ts';

export interface VisualAdapterConfig {
  endpointUrl: string | null;
  healthCheckUrl?: string | null;
  apiKey?: string | null;
  timeoutMs?: number;
  expectedModel?: string;
  transport?: AdapterTransportOptions;
}

export function buildVisualInferenceForm(
  buffer: Buffer,
  media: ValidatedMediaFile,
  expectedModel = 'ResNet18'
): { form: FormData; meta: VisualModelRequestMeta } {
  const modality: 'image' | 'video' = media.mediaType === 'video' ? 'video' : 'image';
  const meta: VisualModelRequestMeta = {
    requestId: `vis-${crypto.randomUUID()}`,
    modality,
    mediaType: modality,
    extension: media.extension,
    sha256: media.sha256,
    sizeBytes: media.sizeBytes,
    expectedModel,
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
  form.append('expected_model', meta.expectedModel);

  return { form, meta };
}

export async function inferVisualDeepfake(
  buffer: Buffer,
  media: ValidatedMediaFile,
  config: VisualAdapterConfig
): Promise<AdapterResult<ValidatedVisualOutput>> {
  const defaultTimeout = media.mediaType === 'video' ? 45_000 : 20_000;
  const { form } = buildVisualInferenceForm(buffer, media, config.expectedModel || 'ResNet18');

  return invokeValidatedMultipartInference({
    ctx: {
      modality: 'visual',
      endpointUrl: config.endpointUrl,
      healthCheckUrl: config.healthCheckUrl,
      apiKey: config.apiKey,
      timeoutMs: config.timeoutMs ?? defaultTimeout,
      transport: config.transport,
    },
    form,
    validator: validateVisualModelResponse,
  });
}

export async function checkVisualModelHealth(
  config: VisualAdapterConfig
): Promise<HealthProbeOutcome> {
  return probeAdapterHealth({
    modality: 'visual',
    endpointUrl: config.endpointUrl,
    healthCheckUrl: config.healthCheckUrl,
    apiKey: config.apiKey,
    timeoutMs: config.timeoutMs ?? 6000,
    transport: config.transport,
  });
}
