import crypto from 'node:crypto';
import type { ValidatedMediaFile } from '../../utils/security.ts';
import {
  validateAVSyncModelResponse,
  type AVSyncModelRequestMeta,
  type ValidatedAVSyncOutput,
} from '../contracts.ts';
import {
  invokeValidatedMultipartInference,
  probeAdapterHealth,
  type AdapterResult,
  type AdapterTransportOptions,
  type HealthProbeOutcome,
} from './baseAdapter.ts';

export interface AVSyncAdapterConfig {
  endpointUrl: string | null;
  healthCheckUrl?: string | null;
  apiKey?: string | null;
  timeoutMs?: number;
  expectedModel?: string;
  transport?: AdapterTransportOptions;
}

export function buildAVSyncInferenceForm(
  buffer: Buffer,
  media: ValidatedMediaFile,
  expectedModel = 'LipMotionPhonemeSyncNet'
): { form: FormData; meta: AVSyncModelRequestMeta } {
  const meta: AVSyncModelRequestMeta = {
    requestId: `avs-${crypto.randomUUID()}`,
    modality: 'av_sync',
    mediaType: 'video',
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

export async function inferAVSyncDeepfake(
  buffer: Buffer,
  media: ValidatedMediaFile,
  config: AVSyncAdapterConfig
): Promise<AdapterResult<ValidatedAVSyncOutput>> {
  const { form } = buildAVSyncInferenceForm(
    buffer,
    media,
    config.expectedModel || 'LipMotionPhonemeSyncNet'
  );

  return invokeValidatedMultipartInference({
    ctx: {
      modality: 'av_sync',
      endpointUrl: config.endpointUrl,
      healthCheckUrl: config.healthCheckUrl,
      apiKey: config.apiKey,
      timeoutMs: config.timeoutMs ?? 45_000,
      transport: config.transport,
    },
    form,
    validator: validateAVSyncModelResponse,
  });
}

export async function checkAVSyncModelHealth(
  config: AVSyncAdapterConfig
): Promise<HealthProbeOutcome> {
  return probeAdapterHealth({
    modality: 'av_sync',
    endpointUrl: config.endpointUrl,
    healthCheckUrl: config.healthCheckUrl,
    apiKey: config.apiKey,
    timeoutMs: config.timeoutMs ?? 6000,
    transport: config.transport,
  });
}
