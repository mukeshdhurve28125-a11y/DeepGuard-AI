import crypto from 'node:crypto';
import type { DetectionModelDescriptor, ModelRegistrySnapshot } from '../config/modelRegistry.ts';
import type { GeminiContextResult } from '../services/geminiService.ts';
import type { ValidatedMediaFile } from '../utils/security.ts';
import type { AdapterTransportOptions } from './adapters/baseAdapter.ts';
import { runAudioProcessing } from './audioProcessor.ts';
import { runAVSyncAnalysis } from './avSyncAnalyzer.ts';
import { runFaceAnalysis } from './faceAnalyzer.ts';
import { runImageProcessing } from './imageProcessor.ts';
import type {
  EngineStageResult,
  EngineStageStatus,
  ModalityExecutionStatus,
  ModalityInferenceResult,
  ModalityMode,
  UnavailableModalityDetail,
  UnifiedDetectionReport,
} from './types.ts';
import { runVideoProcessing } from './videoProcessor.ts';

function toStageStatus(status: ModalityExecutionStatus): EngineStageStatus {
  switch (status) {
    case 'AVAILABLE':
      return 'COMPLETED';
    case 'MODEL_NOT_CONFIGURED':
      return 'MODEL_NOT_CONFIGURED';
    case 'NOT_APPLICABLE':
      return 'SKIPPED';
    case 'TIMEOUT':
    case 'UNAVAILABLE':
      return 'UNAVAILABLE';
    case 'INVALID_RESPONSE':
    case 'ERROR':
      return 'ERROR';
  }
}

function isVerifiedScore(res: ModalityInferenceResult): res is ModalityInferenceResult & { score: number } {
  return (
    res.status === 'AVAILABLE' &&
    typeof res.score === 'number' &&
    Number.isFinite(res.score) &&
    res.score >= 0 &&
    res.score <= 100
  );
}

function updateDescriptorFromExecution(
  descriptor: DetectionModelDescriptor,
  outcome: ModalityInferenceResult
): DetectionModelDescriptor {
  if (outcome.status === 'NOT_APPLICABLE') {
    return descriptor;
  }

  const now = new Date().toISOString();
  const mappedAvailability =
    outcome.status === 'AVAILABLE'
      ? 'AVAILABLE'
      : outcome.status === 'MODEL_NOT_CONFIGURED'
        ? 'UNCONFIGURED'
        : outcome.status === 'TIMEOUT'
          ? 'TIMEOUT'
          : outcome.status === 'INVALID_RESPONSE'
            ? 'INVALID_RESPONSE'
            : 'UNAVAILABLE';

  return {
    ...descriptor,
    availability: mappedAvailability,
    provider: outcome.provider || descriptor.provider,
    version: outcome.modelVersion || descriptor.version,
    lastCheckedAt: now,
    healthCheck: {
      ...descriptor.healthCheck,
      checkedAt: now,
      latencyMs: outcome.latencyMs ?? descriptor.healthCheck.latencyMs,
      message: outcome.detail,
    },
  };
}

export async function runMultimodalDetectionPipeline(params: {
  buffer: Buffer;
  fileName: string;
  media: ValidatedMediaFile;
  modalityMode: ModalityMode;
  sourceUrl?: string;
  registry: ModelRegistrySnapshot;
  geminiContext?: GeminiContextResult;
  transport?: AdapterTransportOptions;
}): Promise<UnifiedDetectionReport> {
  const startedAt = performance.now();
  const {
    buffer,
    fileName,
    media,
    modalityMode,
    sourceUrl,
    registry,
    geminiContext,
    transport,
  } = params;

  const stages: EngineStageResult[] = [
    {
      stage: '1. Media Validation & Fingerprinting',
      service: 'security.validateMediaBuffer',
      status: 'COMPLETED',
      score: null,
      detail: `Verified ${media.detectedFormat} binary signature (${media.sizeBytes} bytes, SHA-256 ${media.sha256.slice(0, 16)}…).`,
      metadata: media.structuralMetadata,
    },
  ];

  // Execute visual/audio/av_sync inference independently with strict contract validation
  const [imageRes, videoRes, audioRes, avSyncRes] = await Promise.all([
    runImageProcessing(buffer, media, registry.models.visual, transport),
    runVideoProcessing(buffer, media, registry.models.visual, transport),
    runAudioProcessing(buffer, media, registry.models.audio, transport),
    runAVSyncAnalysis(buffer, media, registry.models.av_sync, transport),
  ]);

  const primaryVisualRes = media.mediaType === 'image' ? imageRes : videoRes;
  const faceRes = await runFaceAnalysis(media, registry.models.visual, primaryVisualRes);

  const unavailableModalities: UnavailableModalityDetail[] = [];

  if (media.mediaType === 'image') {
    stages.push({
      stage: '2. Visual Frame & Image Analysis',
      service: 'imageProcessor -> visualAdapter',
      status: toStageStatus(imageRes.status),
      score: imageRes.score,
      detail: imageRes.detail,
    });
    stages.push({
      stage: '3. Facial Region Isolation',
      service: 'faceAnalyzer',
      status: toStageStatus(faceRes.status),
      score: null,
      detail: faceRes.detail,
    });
    if (imageRes.status !== 'AVAILABLE') {
      unavailableModalities.push({
        modality: 'visual',
        displayName: registry.models.visual.displayName,
        status: imageRes.status === 'NOT_APPLICABLE' ? 'ERROR' : imageRes.status,
        reason: imageRes.detail,
      });
    }
  } else if (media.mediaType === 'video') {
    stages.push({
      stage: '2. Video Frame Extraction & Visual Analysis',
      service: 'videoProcessor -> visualAdapter',
      status: toStageStatus(videoRes.status),
      score: videoRes.score,
      detail: videoRes.detail,
    });
    stages.push({
      stage: '3. Facial Landmark & ROI Analysis',
      service: 'faceAnalyzer',
      status: toStageStatus(faceRes.status),
      score: null,
      detail: faceRes.detail,
    });
    stages.push({
      stage: '4. Acoustic Stream Analysis',
      service: 'audioProcessor -> audioAdapter',
      status: toStageStatus(audioRes.status),
      score: audioRes.score,
      detail: audioRes.detail,
    });
    stages.push({
      stage: '5. Audio-Visual Synchronization',
      service: 'avSyncAnalyzer -> avSyncAdapter',
      status: toStageStatus(avSyncRes.status),
      score: null,
      detail: avSyncRes.detail,
      metadata: {
        advisoryOnly: true,
        ...(typeof avSyncRes.avSyncOffsetMs === 'number' ? { syncOffsetMs: avSyncRes.avSyncOffsetMs } : {}),
        ...(typeof avSyncRes.avSyncOffsetFrames === 'number' ? { syncOffsetFrames: avSyncRes.avSyncOffsetFrames } : {}),
        ...(typeof avSyncRes.avSyncConfidence === 'number' ? { syncNetConfidence: avSyncRes.avSyncConfidence } : {}),
        ...(typeof avSyncRes.avSyncDistance === 'number' ? { syncNetDistance: avSyncRes.avSyncDistance } : {}),
        ...(typeof avSyncRes.avSyncHasFace === 'boolean' ? { hasFace: avSyncRes.avSyncHasFace } : {}),
        ...(typeof avSyncRes.avSyncTrackCount === 'number' ? { trackCount: avSyncRes.avSyncTrackCount } : {}),
      },
    });

    if (videoRes.status !== 'AVAILABLE') {
      unavailableModalities.push({
        modality: 'visual',
        displayName: registry.models.visual.displayName,
        status: videoRes.status === 'NOT_APPLICABLE' ? 'ERROR' : videoRes.status,
        reason: videoRes.detail,
      });
    }
    if (audioRes.status !== 'AVAILABLE') {
      unavailableModalities.push({
        modality: 'audio',
        displayName: registry.models.audio.displayName,
        status: audioRes.status === 'NOT_APPLICABLE' ? 'ERROR' : audioRes.status,
        reason: audioRes.detail,
      });
    }
  } else {
    stages.push({
      stage: '2. Acoustic Waveform & Spectrogram Analysis',
      service: 'audioProcessor -> audioAdapter',
      status: toStageStatus(audioRes.status),
      score: audioRes.score,
      detail: audioRes.detail,
    });
    if (audioRes.status !== 'AVAILABLE') {
      unavailableModalities.push({
        modality: 'audio',
        displayName: registry.models.audio.displayName,
        status: audioRes.status === 'NOT_APPLICABLE' ? 'ERROR' : audioRes.status,
        reason: audioRes.detail,
      });
    }
  }

  if (geminiContext) {
    stages.push({
      stage: '6. Gemini Contextual Media Inspection (Non-Diagnostic)',
      service: 'geminiService (gemini-4-hydrogen)',
      status: geminiContext.used ? 'COMPLETED' : geminiContext.error ? 'ERROR' : 'SKIPPED',
      score: null,
      detail: geminiContext.used
        ? 'Qualitative media observations generated for human review (not a deepfake score).'
        : geminiContext.error || 'Gemini contextual inspection skipped.',
    });
  }

  // Strictly validate each modality result before admitting into fusion.
  const visualScore =
    media.mediaType === 'image' && isVerifiedScore(imageRes)
      ? imageRes.score
      : media.mediaType === 'video' && isVerifiedScore(videoRes)
        ? videoRes.score
        : null;
  const audioScore = isVerifiedScore(audioRes) ? audioRes.score : null;
  const avSyncScore = null;

  const activeWeightedScores: Array<{ modality: string; score: number; weight: number }> = [];
  if (visualScore !== null) {
    activeWeightedScores.push({ modality: 'visual', score: visualScore, weight: 0.45 });
  }
  if (audioScore !== null) {
    activeWeightedScores.push({ modality: 'audio', score: audioScore, weight: 0.35 });
  }

  const runtimeRegistry: ModelRegistrySnapshot = {
    ...registry,
    models: {
      visual:
        media.mediaType === 'audio'
          ? registry.models.visual
          : updateDescriptorFromExecution(registry.models.visual, primaryVisualRes),
      audio:
        media.mediaType === 'image'
          ? registry.models.audio
          : updateDescriptorFromExecution(registry.models.audio, audioRes),
      av_sync:
        media.mediaType === 'video'
          ? updateDescriptorFromExecution(registry.models.av_sync, avSyncRes)
          : registry.models.av_sync,
    },
  };

  let runtimeModelStatus: UnifiedDetectionReport['modelStatus'] = 'MODEL_NOT_CONFIGURED';
  if (activeWeightedScores.length === 0) {
    runtimeModelStatus = 'MODEL_NOT_CONFIGURED';
  } else if (unavailableModalities.length === 0) {
    runtimeModelStatus = 'VALIDATED_MODEL_ACTIVE';
  } else {
    runtimeModelStatus = 'PARTIAL_MODEL_COVERAGE';
  }
  runtimeRegistry.overallStatus = runtimeModelStatus;

  let classification: UnifiedDetectionReport['classification'] = 'MODEL_NOT_CONFIGURED';
  let isManipulated = false;
  let realProbability: number | null = null;
  let fakeProbability: number | null = null;
  let confidence: number | null = null;
  let explanation: string;

  if (activeWeightedScores.length === 0) {
    classification = 'MODEL_NOT_CONFIGURED';
    isManipulated = false;
    const unavailSummary =
      unavailableModalities.length > 0
        ? ` Modality status: ${unavailableModalities
            .map((u) => `${u.modality} -> ${u.status} (${u.reason})`)
            .join('; ')}.`
        : '';
    explanation =
      `MODEL_NOT_CONFIGURED: Structural container validation succeeded for "${fileName}" (${media.detectedFormat}), ` +
      `but no validated deepfake detection models returned valid scores for ${media.mediaType} classification.` +
      `${unavailSummary} DeepGuard AI refuses to invent classification scores or label unverified media as real or fake.`;
  } else {
    const totalWeight = activeWeightedScores.reduce((sum, item) => sum + item.weight, 0);
    const fusedManipulationScore = Number(
      (
        activeWeightedScores.reduce((sum, item) => sum + item.score * item.weight, 0) /
        totalWeight
      ).toFixed(2)
    );
    fakeProbability = fusedManipulationScore;
    realProbability = Number((100 - fusedManipulationScore).toFixed(2));
    confidence = Number(Math.max(fakeProbability, realProbability).toFixed(2));
    isManipulated = fakeProbability >= 50;
    classification =
      Math.abs(fakeProbability - 50) < 5
        ? 'Inconclusive'
        : isManipulated
          ? 'Potentially Manipulated'
          : 'Likely Real';

    const activeNames = activeWeightedScores.map((s) => s.modality).join(', ');
    const unavailNotice =
      unavailableModalities.length > 0
        ? ` Unavailable modalities excluded from fusion: ${unavailableModalities
            .map((u) => `${u.modality} (${u.status})`)
            .join(', ')}.`
        : '';

    explanation =
      `Multimodal fusion aggregated ${activeWeightedScores.length} validated detection stream(s) [${activeNames}], returning ` +
      `"${classification}" (${confidence.toFixed(1)}% confidence).${unavailNotice} Predictions are probabilistic assessments, not guaranteed proof.`;
  }

  const combinedTimestamps = [
    ...(primaryVisualRes.suspiciousTimestamps ?? []),
    ...(audioRes.suspiciousTimestamps ?? []),
    ...(avSyncRes.suspiciousTimestamps ?? []),
  ];

  const detectedFaces =
    primaryVisualRes.facesDetected && primaryVisualRes.facesDetected.length > 0
      ? primaryVisualRes.facesDetected
      : undefined;

  const framePredictions =
    videoRes.framePredictions && videoRes.framePredictions.length > 0
      ? videoRes.framePredictions
      : undefined;

  const avSyncSeries =
    avSyncRes.avSyncSeries && avSyncRes.avSyncSeries.length > 0
      ? avSyncRes.avSyncSeries
      : undefined;

  const heatmapUrl = primaryVisualRes.heatmapUrl || audioRes.heatmapUrl;

  const processingTimeMs = Math.max(1, Math.round(performance.now() - startedAt));
  const id = `DG-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;

  return {
    id,
    fileName,
    mediaType: media.mediaType,
    modalityMode,
    fileSizeBytes: media.sizeBytes,
    sha256: media.sha256,
    detectedFormat: media.detectedFormat,
    ...(sourceUrl ? { sourceUrl } : {}),
    modelStatus: runtimeModelStatus,
    classification,
    isManipulated,
    realProbability,
    fakeProbability,
    confidence,
    visualScore,
    audioScore,
    avSyncScore,
    avSyncOffsetMs: avSyncRes.avSyncOffsetMs ?? null,
    avSyncOffsetFrames: avSyncRes.avSyncOffsetFrames ?? null,
    avSyncConfidence: avSyncRes.avSyncConfidence ?? null,
    avSyncDistance: avSyncRes.avSyncDistance ?? null,
    avSyncHasFace: avSyncRes.avSyncHasFace,
    avSyncTrackCount: avSyncRes.avSyncTrackCount,
    avSyncAdvisoryOnly: avSyncRes.avSyncAdvisoryOnly,
    avSyncStatus: avSyncRes.avSyncStatus,
    avSyncInterpretation: avSyncRes.avSyncInterpretation ?? null,
    avSyncModelVersion: media.mediaType === 'video' ? (avSyncRes.modelVersion ?? runtimeRegistry.models.av_sync.version ?? null) : null,
    avSyncProvider: media.mediaType === 'video' ? (avSyncRes.provider ?? runtimeRegistry.models.av_sync.provider ?? null) : null,
    visualModelVersion: media.mediaType !== 'audio' ? (primaryVisualRes.modelVersion ?? runtimeRegistry.models.visual.version ?? null) : null,
    visualProvider: media.mediaType !== 'audio' ? (primaryVisualRes.provider ?? runtimeRegistry.models.visual.provider ?? null) : null,
    audioModelVersion: media.mediaType !== 'image' ? (audioRes.modelVersion ?? runtimeRegistry.models.audio.version ?? null) : null,
    audioProvider: media.mediaType !== 'image' ? (audioRes.provider ?? runtimeRegistry.models.audio.provider ?? null) : null,
    processingTimeMs,
    explanation,
    unavailableModalities,
    structuralMetadata: media.structuralMetadata,
    engineStages: stages,
    modelRegistry: runtimeRegistry,
    ...(detectedFaces ? { detectedFaces } : {}),
    ...(combinedTimestamps.length > 0 ? { suspiciousTimestamps: combinedTimestamps } : {}),
    ...(framePredictions ? { framePredictions } : {}),
    ...(avSyncSeries ? { avSyncSeries } : {}),
    ...(heatmapUrl ? { heatmapUrl } : {}),
    ...(geminiContext ? { geminiContext } : {}),
    timestamp: new Date().toISOString(),
  };
}
