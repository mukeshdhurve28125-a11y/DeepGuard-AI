import type { DetectionModalityKey, ModelRegistrySnapshot } from '../config/modelRegistry.ts';
import type { GeminiContextResult } from '../services/geminiService.ts';
import type { ValidatedMediaFile } from '../utils/security.ts';
import type {
  ValidatedAVSyncPoint,
  ValidatedFaceDetection,
  ValidatedFramePrediction,
  ValidatedSuspiciousTimestamp,
} from './contracts.ts';

export type ModalityMode = 'video' | 'image' | 'audio' | 'multimodal' | 'url' | 'live-frame';

export type EngineStageStatus =
  | 'COMPLETED'
  | 'MODEL_NOT_CONFIGURED'
  | 'UNAVAILABLE'
  | 'SKIPPED'
  | 'ERROR';

export interface EngineStageResult {
  stage: string;
  service: string;
  status: EngineStageStatus;
  score: number | null;
  detail: string;
  metadata?: Record<string, string | number | boolean>;
}

export type ModalityExecutionStatus =
  | 'AVAILABLE'
  | 'MODEL_NOT_CONFIGURED'
  | 'NOT_APPLICABLE'
  | 'TIMEOUT'
  | 'UNAVAILABLE'
  | 'INVALID_RESPONSE'
  | 'ERROR';

export interface ModalityInferenceResult {
  status: ModalityExecutionStatus;
  score: number | null;
  confidence?: number | null;
  modelVersion?: string | null;
  provider?: string | null;
  latencyMs?: number;
  detail: string;
  facesDetected?: ValidatedFaceDetection[];
  framePredictions?: ValidatedFramePrediction[];
  avSyncSeries?: ValidatedAVSyncPoint[];
  avSyncOffsetMs?: number | null;
  avSyncOffsetFrames?: number | null;
  avSyncConfidence?: number | null;
  avSyncDistance?: number | null;
  avSyncHasFace?: boolean;
  avSyncTrackCount?: number;
  avSyncAdvisoryOnly?: true;
  avSyncStatus?: 'available' | 'no_track' | 'unavailable';
  avSyncInterpretation?: string | null;
  suspiciousTimestamps?: ValidatedSuspiciousTimestamp[];
  heatmapUrl?: string;
}

export interface UnavailableModalityDetail {
  modality: DetectionModalityKey;
  displayName: string;
  status: Exclude<ModalityExecutionStatus, 'AVAILABLE' | 'NOT_APPLICABLE'>;
  reason: string;
}

export interface UnifiedDetectionReport {
  id: string;
  fileName: string;
  mediaType: ValidatedMediaFile['mediaType'];
  modalityMode: ModalityMode;
  fileSizeBytes: number;
  sha256: string;
  detectedFormat: string;
  sourceUrl?: string;
  modelStatus: 'MODEL_NOT_CONFIGURED' | 'PARTIAL_MODEL_COVERAGE' | 'VALIDATED_MODEL_ACTIVE';
  classification: 'MODEL_NOT_CONFIGURED' | 'Likely Real' | 'Potentially Manipulated' | 'Inconclusive';
  isManipulated: boolean;
  realProbability: number | null;
  fakeProbability: number | null;
  confidence: number | null;
  visualScore: number | null;
  audioScore: number | null;
  avSyncScore: number | null;
  avSyncOffsetMs?: number | null;
  avSyncOffsetFrames?: number | null;
  avSyncConfidence?: number | null;
  avSyncDistance?: number | null;
  avSyncHasFace?: boolean;
  avSyncTrackCount?: number;
  avSyncAdvisoryOnly?: true;
  avSyncStatus?: 'available' | 'no_track' | 'unavailable';
  avSyncInterpretation?: string | null;
  avSyncModelVersion?: string | null;
  avSyncProvider?: string | null;
  visualModelVersion?: string | null;
  visualProvider?: string | null;
  audioModelVersion?: string | null;
  audioProvider?: string | null;
  processingTimeMs: number;
  explanation: string;
  unavailableModalities: UnavailableModalityDetail[];
  structuralMetadata: Record<string, string | number | boolean>;
  engineStages: EngineStageResult[];
  modelRegistry: ModelRegistrySnapshot;
  detectedFaces?: ValidatedFaceDetection[];
  suspiciousTimestamps?: ValidatedSuspiciousTimestamp[];
  framePredictions?: ValidatedFramePrediction[];
  avSyncSeries?: ValidatedAVSyncPoint[];
  heatmapUrl?: string;
  geminiContext?: GeminiContextResult;
  timestamp: string;
}
