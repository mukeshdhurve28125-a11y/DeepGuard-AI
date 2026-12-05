import { checkAudioModelHealth } from '../engine/adapters/audioAdapter.ts';
import { checkAVSyncModelHealth } from '../engine/adapters/avSyncAdapter.ts';
import type { AdapterTransportOptions, HealthProbeOutcome } from '../engine/adapters/baseAdapter.ts';
import { checkVisualModelHealth } from '../engine/adapters/visualAdapter.ts';
import type {
  ModalityKey,
  ModelAvailabilityStatus,
  ModelConfigurationStatus,
} from '../engine/contracts.ts';

export type DetectionModalityKey = ModalityKey;

export type ModelConfigStatus = ModelConfigurationStatus;

export interface ModelHealthCheckDetails {
  checkedAt: string | null;
  latencyMs: number | null;
  httpStatus: number | null;
  healthUrlChecked: string | null;
  reportedProvider: string | null;
  reportedVersion: string | null;
  message: string;
}

export interface DetectionModelDescriptor {
  key: DetectionModalityKey;
  displayName: string;
  architecture: string;
  expectedInput: string;
  status: ModelConfigStatus;
  configurationStatus: ModelConfigurationStatus;
  availability: ModelAvailabilityStatus | 'UNVERIFIED';
  provider: string;
  version: string | null;
  configuredEndpoint: string | null;
  healthCheckUrl: string | null;
  timeoutMs: number;
  apiKeyConfigured: boolean;
  lastCheckedAt: string;
  healthCheck: ModelHealthCheckDetails;
  notes: string;
}

export interface ModelRegistrySnapshot {
  overallStatus: 'MODEL_NOT_CONFIGURED' | 'PARTIAL_MODEL_COVERAGE' | 'VALIDATED_MODEL_ACTIVE';
  geminiContextAvailable: boolean;
  geminiModelId: string;
  models: Record<DetectionModalityKey, DetectionModelDescriptor>;
}

export interface ModelEndpointOverrides {
  visualEndpointUrl?: string | null;
  audioEndpointUrl?: string | null;
  avSyncEndpointUrl?: string | null;
}

function sanitizeEnvEndpoint(raw: string | undefined | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString().replace(/\/+$/, '');
    }
  } catch {
    return null;
  }
  return null;
}

function parseTimeoutMs(raw: string | undefined, fallbackMs: number): number {
  if (!raw) return fallbackMs;
  const parsed = Number.parseInt(raw.trim(), 10);
  if (!Number.isFinite(parsed) || parsed < 1000 || parsed > 600_000) {
    return fallbackMs;
  }
  return parsed;
}

function cleanMetadataText(raw: string | undefined, fallback: string): string {
  if (!raw) return fallback;
  const trimmed = raw.trim();
  return trimmed ? trimmed.slice(0, 96) : fallback;
}

function cleanOptionalVersion(raw: string | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  return trimmed ? trimmed.slice(0, 64) : null;
}

export function getServerModelApiKey(modality: DetectionModalityKey): string | null {
  const raw =
    modality === 'visual'
      ? process.env.DEEPGUARD_VISUAL_MODEL_API_KEY
      : modality === 'audio'
        ? process.env.DEEPGUARD_AUDIO_MODEL_API_KEY
        : process.env.DEEPGUARD_AVSYNC_MODEL_API_KEY;
  if (!raw) return null;
  const trimmed = raw.trim();
  return trimmed || null;
}

export function getModelRegistrySnapshot(
  overrides?: ModelEndpointOverrides
): ModelRegistrySnapshot {
  const visualEndpoint =
    sanitizeEnvEndpoint(overrides?.visualEndpointUrl) ??
    sanitizeEnvEndpoint(process.env.DEEPGUARD_VISUAL_MODEL_ENDPOINT);

  const audioEndpoint =
    sanitizeEnvEndpoint(overrides?.audioEndpointUrl) ??
    sanitizeEnvEndpoint(process.env.DEEPGUARD_AUDIO_MODEL_ENDPOINT);

  const avSyncEndpoint =
    sanitizeEnvEndpoint(overrides?.avSyncEndpointUrl) ??
    sanitizeEnvEndpoint(process.env.DEEPGUARD_AVSYNC_MODEL_ENDPOINT);

  const visualHealthUrl = sanitizeEnvEndpoint(process.env.DEEPGUARD_VISUAL_MODEL_HEALTH_URL);
  const audioHealthUrl = sanitizeEnvEndpoint(process.env.DEEPGUARD_AUDIO_MODEL_HEALTH_URL);
  const avSyncHealthUrl = sanitizeEnvEndpoint(process.env.DEEPGUARD_AVSYNC_MODEL_HEALTH_URL);

  const now = new Date().toISOString();

  const models: Record<DetectionModalityKey, DetectionModelDescriptor> = {
    visual: {
      key: 'visual',
      displayName: 'Visual Deepfake Classifier',
      architecture: 'ResNet18 / Vision Forensic Backbone',
      expectedInput: 'RGB facial crops & sampled video keyframes',
      status: visualEndpoint ? 'CONFIGURED' : 'MODEL_NOT_CONFIGURED',
      configurationStatus: visualEndpoint ? 'CONFIGURED' : 'MODEL_NOT_CONFIGURED',
      availability: visualEndpoint ? 'UNVERIFIED' : 'UNCONFIGURED',
      provider: visualEndpoint
        ? cleanMetadataText(
            process.env.DEEPGUARD_VISUAL_MODEL_PROVIDER,
            'External PyTorch Inference Service'
          )
        : 'Unconfigured',
      version: visualEndpoint
        ? cleanOptionalVersion(process.env.DEEPGUARD_VISUAL_MODEL_VERSION)
        : null,
      configuredEndpoint: visualEndpoint,
      healthCheckUrl: visualHealthUrl,
      timeoutMs: parseTimeoutMs(process.env.DEEPGUARD_VISUAL_MODEL_TIMEOUT_MS, 300_000),
      apiKeyConfigured: Boolean(getServerModelApiKey('visual')),
      lastCheckedAt: now,
      healthCheck: {
        checkedAt: null,
        latencyMs: null,
        httpStatus: null,
        healthUrlChecked: visualHealthUrl,
        reportedProvider: null,
        reportedVersion: null,
        message: visualEndpoint
          ? 'Endpoint configured; run health probe or inference to verify live reachability.'
          : 'No visual deepfake inference endpoint configured.',
      },
      notes: visualEndpoint
        ? 'External visual inference endpoint registered; strict contract validation enforced.'
        : 'No trained visual deepfake weights or inference endpoint configured. Honest status reported.',
    },
    audio: {
      key: 'audio',
      displayName: 'Acoustic Spoofing Classifier',
      architecture: 'CNN + Mel Spectrogram / MFCC Extractor',
      expectedInput: '16kHz PCM / WAV / MP3 acoustic waveform',
      status: audioEndpoint ? 'CONFIGURED' : 'MODEL_NOT_CONFIGURED',
      configurationStatus: audioEndpoint ? 'CONFIGURED' : 'MODEL_NOT_CONFIGURED',
      availability: audioEndpoint ? 'UNVERIFIED' : 'UNCONFIGURED',
      provider: audioEndpoint
        ? cleanMetadataText(
            process.env.DEEPGUARD_AUDIO_MODEL_PROVIDER,
            'External PyTorch Inference Service'
          )
        : 'Unconfigured',
      version: audioEndpoint
        ? cleanOptionalVersion(process.env.DEEPGUARD_AUDIO_MODEL_VERSION)
        : null,
      configuredEndpoint: audioEndpoint,
      healthCheckUrl: audioHealthUrl,
      timeoutMs: parseTimeoutMs(process.env.DEEPGUARD_AUDIO_MODEL_TIMEOUT_MS, 300_000),
      apiKeyConfigured: Boolean(getServerModelApiKey('audio')),
      lastCheckedAt: now,
      healthCheck: {
        checkedAt: null,
        latencyMs: null,
        httpStatus: null,
        healthUrlChecked: audioHealthUrl,
        reportedProvider: null,
        reportedVersion: null,
        message: audioEndpoint
          ? 'Endpoint configured; run health probe or inference to verify live reachability.'
          : 'No acoustic deepfake inference endpoint configured.',
      },
      notes: audioEndpoint
        ? 'External acoustic inference endpoint registered; strict contract validation enforced.'
        : 'No trained audio deepfake weights or inference endpoint configured. Honest status reported.',
    },
    av_sync: {
      key: 'av_sync',
      displayName: 'Audio-Visual Synchronization Model',
      architecture: 'Cross-Modal Lip-Motion & Phoneme Correlator',
      expectedInput: 'Paired facial mouth-ROI track + extracted audio track',
      status: avSyncEndpoint ? 'CONFIGURED' : 'MODEL_NOT_CONFIGURED',
      configurationStatus: avSyncEndpoint ? 'CONFIGURED' : 'MODEL_NOT_CONFIGURED',
      availability: avSyncEndpoint ? 'UNVERIFIED' : 'UNCONFIGURED',
      provider: avSyncEndpoint
        ? cleanMetadataText(
            process.env.DEEPGUARD_AVSYNC_MODEL_PROVIDER,
            'External PyTorch Inference Service'
          )
        : 'Unconfigured',
      version: avSyncEndpoint
        ? cleanOptionalVersion(process.env.DEEPGUARD_AVSYNC_MODEL_VERSION)
        : null,
      configuredEndpoint: avSyncEndpoint,
      healthCheckUrl: avSyncHealthUrl,
      timeoutMs: parseTimeoutMs(process.env.DEEPGUARD_AVSYNC_MODEL_TIMEOUT_MS, 600_000),
      apiKeyConfigured: Boolean(getServerModelApiKey('av_sync')),
      lastCheckedAt: now,
      healthCheck: {
        checkedAt: null,
        latencyMs: null,
        httpStatus: null,
        healthUrlChecked: avSyncHealthUrl,
        reportedProvider: null,
        reportedVersion: null,
        message: avSyncEndpoint
          ? 'Endpoint configured; run health probe or inference to verify live reachability.'
          : 'No AV-Sync inference endpoint configured.',
      },
      notes: avSyncEndpoint
        ? 'External AV-Sync inference endpoint registered; strict contract validation enforced.'
        : 'No trained audio-visual synchronization model configured. Honest status reported.',
    },
  };

  const configuredCount = Object.values(models).filter(
    (m) => m.configurationStatus === 'CONFIGURED'
  ).length;
  const overallStatus =
    configuredCount === 0
      ? 'MODEL_NOT_CONFIGURED'
      : configuredCount === 3
        ? 'VALIDATED_MODEL_ACTIVE'
        : 'PARTIAL_MODEL_COVERAGE';

  return {
    overallStatus,
    geminiContextAvailable: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim()),
    geminiModelId: 'gemini-4-hydrogen',
    models,
  };
}

function applyHealthOutcome(
  descriptor: DetectionModelDescriptor,
  outcome: HealthProbeOutcome
): DetectionModelDescriptor {
  return {
    ...descriptor,
    availability: outcome.availability,
    provider: outcome.reportedProvider || descriptor.provider,
    version: outcome.reportedVersion || descriptor.version,
    lastCheckedAt: outcome.checkedAt,
    healthCheck: {
      checkedAt: outcome.checkedAt,
      latencyMs: outcome.latencyMs,
      httpStatus: outcome.httpStatus,
      healthUrlChecked: outcome.healthUrlChecked,
      reportedProvider: outcome.reportedProvider,
      reportedVersion: outcome.reportedVersion,
      message: outcome.message,
    },
  };
}

export async function probeAllModelsHealth(
  overrides?: ModelEndpointOverrides,
  transport?: AdapterTransportOptions
): Promise<ModelRegistrySnapshot> {
  const base = getModelRegistrySnapshot(overrides);

  const [visualHealth, audioHealth, avSyncHealth] = await Promise.all([
    checkVisualModelHealth({
      endpointUrl: base.models.visual.configuredEndpoint,
      healthCheckUrl: base.models.visual.healthCheckUrl,
      apiKey: getServerModelApiKey('visual'),
      timeoutMs: base.models.visual.timeoutMs,
      transport,
    }),
    checkAudioModelHealth({
      endpointUrl: base.models.audio.configuredEndpoint,
      healthCheckUrl: base.models.audio.healthCheckUrl,
      apiKey: getServerModelApiKey('audio'),
      timeoutMs: base.models.audio.timeoutMs,
      transport,
    }),
    checkAVSyncModelHealth({
      endpointUrl: base.models.av_sync.configuredEndpoint,
      healthCheckUrl: base.models.av_sync.healthCheckUrl,
      apiKey: getServerModelApiKey('av_sync'),
      timeoutMs: base.models.av_sync.timeoutMs,
      transport,
    }),
  ]);

  const models: Record<DetectionModalityKey, DetectionModelDescriptor> = {
    visual: applyHealthOutcome(base.models.visual, visualHealth),
    audio: applyHealthOutcome(base.models.audio, audioHealth),
    av_sync: applyHealthOutcome(base.models.av_sync, avSyncHealth),
  };

  const healthyCount = Object.values(models).filter(
    (m) => m.availability === 'AVAILABLE' || m.availability === 'DEGRADED'
  ).length;

  const overallStatus =
    healthyCount === 0
      ? 'MODEL_NOT_CONFIGURED'
      : healthyCount === 3
        ? 'VALIDATED_MODEL_ACTIVE'
        : 'PARTIAL_MODEL_COVERAGE';

  return {
    ...base,
    overallStatus,
    models,
  };
}
