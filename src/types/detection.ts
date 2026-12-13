export type MediaType = 'video' | 'audio' | 'image';

export type ModalityMode =
  | 'multimodal'
  | 'video'
  | 'image'
  | 'audio'
  | 'url'
;

export type PageRoute =
  | 'home'
  | 'dashboard'
  | 'detection'
  | 'video-detection'
  | 'image-detection'
  | 'audio-detection'
  | 'results'
  | 'url-analysis'
  | 'history'
  | 'reports'
  | 'content-safety'
  | 'about';

export type ModelOverallStatus =
  | 'MODEL_NOT_CONFIGURED'
  | 'PARTIAL_MODEL_COVERAGE'
  | 'VALIDATED_MODEL_ACTIVE';

export type DetectionClassification =
  | 'MODEL_NOT_CONFIGURED'
  | 'Likely Real'
  | 'Potentially Manipulated'
  | 'Inconclusive';

export interface DetectedFace {
  id?: string;
  label?: string;
  confidence?: number;
  box?: number[];
  frameIndex?: number;
  thumbnailUrl?: string;
}

export interface SuspiciousTimestamp {
  start: number;
  end?: number;
  score?: number;
  reason?: string;
}

export interface FramePrediction {
  frame: number;
  timestamp?: number;
  realScore?: number;
  fakeScore?: number;
  syncScore?: number;
}

export interface AVSyncPoint {
  time: number;
  audioEnergy?: number;
  lipMotion?: number;
  syncScore?: number;
}

export type ModelAvailabilityStatus =
  | 'UNCONFIGURED'
  | 'UNVERIFIED'
  | 'AVAILABLE'
  | 'DEGRADED'
  | 'UNAVAILABLE'
  | 'TIMEOUT'
  | 'INVALID_RESPONSE';

export interface EngineStageResult {
  stage: string;
  service: string;
  status: 'COMPLETED' | 'MODEL_NOT_CONFIGURED' | 'UNAVAILABLE' | 'SKIPPED' | 'ERROR';
  score: number | null;
  detail: string;
  metadata?: Record<string, string | number | boolean>;
}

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
  key: 'visual' | 'audio' | 'av_sync';
  displayName: string;
  architecture: string;
  expectedInput: string;
  status: 'MODEL_NOT_CONFIGURED' | 'CONFIGURED';
  configurationStatus?: 'MODEL_NOT_CONFIGURED' | 'CONFIGURED';
  availability?: ModelAvailabilityStatus;
  provider?: string;
  version?: string | null;
  configuredEndpoint: string | null;
  healthCheckUrl?: string | null;
  timeoutMs?: number;
  apiKeyConfigured?: boolean;
  lastCheckedAt: string;
  healthCheck?: ModelHealthCheckDetails;
  notes: string;
}

export interface UnavailableModalityDetail {
  modality: 'visual' | 'audio' | 'av_sync';
  displayName: string;
  status: 'MODEL_NOT_CONFIGURED' | 'TIMEOUT' | 'UNAVAILABLE' | 'INVALID_RESPONSE' | 'ERROR';
  reason: string;
}

export interface ModelRegistrySnapshot {
  overallStatus: ModelOverallStatus;
  geminiContextAvailable: boolean;
  geminiModelId: string;
  models: Record<'visual' | 'audio' | 'av_sync', DetectionModelDescriptor>;
}

export interface GeminiContextResult {
  used: boolean;
  model: string;
  summary: string | null;
  disclaimer: string;
  error?: string;
}

export interface AnalysisResult {
  id: string;
  userId?: string;
  fileName: string;
  mediaType: MediaType;
  modalityMode: ModalityMode;
  fileSizeBytes?: number;
  sha256?: string;
  detectedFormat?: string;
  sourceUrl?: string;
  modelStatus: ModelOverallStatus;
  classification: DetectionClassification;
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
  avSyncAdvisoryOnly?: boolean;
  avSyncStatus?: 'available' | 'no_track' | 'unavailable';
  avSyncInterpretation?: string | null;
  avSyncModelVersion?: string | null;
  avSyncProvider?: string | null;
  processingTimeMs: number | null;
  explanation: string;
  unavailableModalities?: UnavailableModalityDetail[];
  geminiContextSummary?: string | null;
  geminiContext?: GeminiContextResult;
  analystNotes?: string;
  status?: 'active' | 'archived';
  structuralMetadata?: Record<string, string | number | boolean>;
  engineStages?: EngineStageResult[];
  modelRegistry?: ModelRegistrySnapshot;
  timestamp: string;
  detectedFaces?: DetectedFace[];
  suspiciousTimestamps?: SuspiciousTimestamp[];
  framePredictions?: FramePrediction[];
  avSyncSeries?: AVSyncPoint[];
  heatmapUrl?: string;
  rawResponse?: Record<string, unknown>;
}

export interface ReportRecord {
  id: string;
  analysisId: string;
  userId: string;
  fileName: string;
  format: 'pdf' | 'json' | 'markdown';
  modelStatus: ModelOverallStatus;
  classification: string;
  createdAt: string;
}

export interface WorkspaceSettings {
  id: string;
  ownerId: string;
  visualModelName: string;
  visualModelConfigured: boolean;
  visualEndpointUrl?: string;
  audioModelName: string;
  audioModelConfigured: boolean;
  audioEndpointUrl?: string;
  avSyncModelName: string;
  avSyncModelConfigured: boolean;
  avSyncEndpointUrl?: string;
  geminiContextEnabled: boolean;
  maxUploadMb: number;
}

export interface AuthUser {
  uid: string;
  email: string;
  displayName: string;
  emailVerified: boolean;
  role: 'analyst' | 'admin';
  organization?: string;
}

export interface BackendHealthStatus {
  reachable: boolean;
  latencyMs?: number;
  checkedAt: string;
  service?: string;
  firebaseProjectId?: string | null;
  geminiContextAvailable?: boolean;
  modelStatus?: ModelOverallStatus;
  models?: {
    visual: string;
    audio: string;
    av_sync: string;
  };
  modelDetails?: Record<
    'visual' | 'audio' | 'av_sync',
    {
      configurationStatus: 'MODEL_NOT_CONFIGURED' | 'CONFIGURED';
      availability: ModelAvailabilityStatus;
      provider: string;
      version: string | null;
      lastCheckedAt: string;
    }
  >;
  error?: string;
}

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'warning' | 'info';
  title: string;
  description?: string;
}
