import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type {
  AnalysisResult,
  ModalityMode,
  ReportRecord,
  WorkspaceSettings,
} from '../types/detection';
import {
  buildServerPdfReportPayload,
  extractApiErrorMessage,
  inferMediaType,
  normalizeServerDetectionResponse,
} from './api';
import { uploadMediaForAnalysis, type UploadRequestHandle } from './uploadService';

export function startMediaAnalysis(params: {
  file: File;
  idToken: string | null;
  modalityMode: ModalityMode;
  includeGeminiContext: boolean;
  settings?: WorkspaceSettings;
  onProgress: (percent: number) => void;
}): UploadRequestHandle {
  return uploadMediaForAnalysis(params);
}

export async function analyzeMediaByUrl(params: {
  url: string;
  idToken: string | null;
  includeGeminiContext: boolean;
  settings?: WorkspaceSettings;
}): Promise<AnalysisResult> {
  const { url, idToken, includeGeminiContext, settings } = params;
  if (!idToken) {
    throw new Error('AUTH_REQUIRED: Please sign in with Firebase to analyze a media URL.');
  }

  const res = await fetch('/api/detection/analyze-url', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({
      url,
      includeGeminiContext,
      visualEndpointUrl: settings?.visualEndpointUrl || undefined,
      audioEndpointUrl: settings?.audioEndpointUrl || undefined,
      avSyncEndpointUrl: settings?.avSyncEndpointUrl || undefined,
    }),
    signal: AbortSignal.timeout(600_000),
  });

  const body = await res.json().catch(() => null);
  if (res.status === 401 || res.status === 403) {
    throw new Error(
      `AUTH_REQUIRED: ${extractApiErrorMessage(body, 'Sign in required before running URL analysis.')}`
    );
  }
  if (!res.ok) {
    throw new Error(extractApiErrorMessage(body, `URL analysis failed (HTTP ${res.status}).`));
  }

  const parsedUrl = new URL(url);
  const derivedName = parsedUrl.pathname.split('/').filter(Boolean).pop() || parsedUrl.hostname;
  return normalizeServerDetectionResponse(body, {
    fileName: derivedName,
    mediaType: inferMediaType(derivedName),
    sourceUrl: url,
  });
}

export async function downloadServerPdfReport(
  result: AnalysisResult,
  idToken: string | null
): Promise<Blob> {
  if (!idToken) {
    throw new Error('AUTH_REQUIRED: Please sign in to generate a server-side PDF report.');
  }

  const res = await fetch('/api/reports/pdf', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify(buildServerPdfReportPayload(result)),
    signal: AbortSignal.timeout(20_000),
  });

  if (!res.ok) {
    const errBody = await res.json().catch(() => null);
    throw new Error(
      extractApiErrorMessage(errBody, `PDF generation failed with HTTP ${res.status}.`)
    );
  }

  return res.blob();
}

function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 128);
  return cleaned || `DG-${Date.now()}`;
}

export async function saveAnalysisToFirestore(
  result: AnalysisResult,
  userId: string
): Promise<void> {
  const docId = sanitizeId(result.id);
  const path = `analyses/${docId}`;
  const docRef = doc(db, 'analyses', docId);

  const payload: Record<string, unknown> = {
    id: docId,
    userId,
    fileName: result.fileName.slice(0, 260) || 'untitled',
    mediaType: result.mediaType,
    modalityMode: result.modalityMode,
    modelStatus: result.modelStatus,
    classification: result.classification,
    isManipulated: result.isManipulated,
    explanation: result.explanation.slice(0, 4000),
    status: 'active',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (typeof result.fileSizeBytes === 'number') payload.fileSizeBytes = result.fileSizeBytes;
  if (result.sha256) payload.sha256 = result.sha256.slice(0, 64);
  if (result.detectedFormat) payload.detectedFormat = result.detectedFormat.slice(0, 32);
  if (result.sourceUrl) payload.sourceUrl = result.sourceUrl.slice(0, 2048);
  if (typeof result.realProbability === 'number') payload.realProbability = result.realProbability;
  if (typeof result.fakeProbability === 'number') payload.fakeProbability = result.fakeProbability;
  if (typeof result.confidence === 'number') payload.confidence = result.confidence;
  if (typeof result.visualScore === 'number') payload.visualScore = result.visualScore;
  if (typeof result.audioScore === 'number') payload.audioScore = result.audioScore;
  if (typeof result.avSyncScore === 'number') payload.avSyncScore = result.avSyncScore;
  if (typeof result.avSyncOffsetMs === 'number') payload.avSyncOffsetMs = result.avSyncOffsetMs;
  if (typeof result.avSyncOffsetFrames === 'number') payload.avSyncOffsetFrames = result.avSyncOffsetFrames;
  if (typeof result.avSyncConfidence === 'number') payload.avSyncConfidence = result.avSyncConfidence;
  if (typeof result.avSyncDistance === 'number') payload.avSyncDistance = result.avSyncDistance;
  if (typeof result.avSyncHasFace === 'boolean') payload.avSyncHasFace = result.avSyncHasFace;
  if (typeof result.avSyncTrackCount === 'number') payload.avSyncTrackCount = result.avSyncTrackCount;
  if (result.avSyncAdvisoryOnly) payload.avSyncAdvisoryOnly = true;
  if (result.avSyncStatus) payload.avSyncStatus = result.avSyncStatus;
  if (result.avSyncInterpretation) payload.avSyncInterpretation = result.avSyncInterpretation;
  if (result.avSyncModelVersion) payload.avSyncModelVersion = result.avSyncModelVersion;
  if (result.avSyncProvider) payload.avSyncProvider = result.avSyncProvider;
  if (typeof result.processingTimeMs === 'number') payload.processingTimeMs = result.processingTimeMs;

  const geminiSummary = result.geminiContext?.summary ?? result.geminiContextSummary;
  if (typeof geminiSummary === 'string' && geminiSummary.trim()) {
    payload.geminiContextSummary = geminiSummary.trim().slice(0, 4000);
  }

  try {
    await setDoc(docRef, payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateAnalysisNotesInFirestore(
  analysisId: string,
  notes: string
): Promise<void> {
  const docId = sanitizeId(analysisId);
  const path = `analyses/${docId}`;
  try {
    await updateDoc(doc(db, 'analyses', docId), {
      analystNotes: notes.slice(0, 2000),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function archiveAnalysisInFirestore(analysisId: string): Promise<void> {
  const docId = sanitizeId(analysisId);
  const path = `analyses/${docId}`;
  try {
    await updateDoc(doc(db, 'analyses', docId), {
      status: 'archived',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteAnalysisFromFirestore(analysisId: string): Promise<void> {
  const docId = sanitizeId(analysisId);
  const path = `analyses/${docId}`;
  try {
    await deleteDoc(doc(db, 'analyses', docId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

function timestampToIso(val: unknown): string {
  if (val instanceof Timestamp) {
    return val.toDate().toISOString();
  }
  if (typeof val === 'string') return val;
  return new Date().toISOString();
}

export function subscribeUserAnalyses(
  userId: string,
  onData: (items: AnalysisResult[]) => void
): Unsubscribe {
  const q = query(
    collection(db, 'analyses'),
    where('userId', '==', userId)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const items: AnalysisResult[] = snapshot.docs.map((snap) => {
        const d = snap.data() as Record<string, unknown>;
        return {
          id: typeof d.id === 'string' ? d.id : snap.id,
          userId: typeof d.userId === 'string' ? d.userId : userId,
          fileName: typeof d.fileName === 'string' ? d.fileName : 'Unnamed media',
          mediaType: (d.mediaType as AnalysisResult['mediaType']) || 'image',
          modalityMode: (d.modalityMode as ModalityMode) || 'multimodal',
          fileSizeBytes: typeof d.fileSizeBytes === 'number' ? d.fileSizeBytes : undefined,
          sha256: typeof d.sha256 === 'string' ? d.sha256 : undefined,
          detectedFormat: typeof d.detectedFormat === 'string' ? d.detectedFormat : undefined,
          sourceUrl: typeof d.sourceUrl === 'string' ? d.sourceUrl : undefined,
          modelStatus:
            (d.modelStatus as AnalysisResult['modelStatus']) || 'MODEL_NOT_CONFIGURED',
          classification:
            (d.classification as AnalysisResult['classification']) || 'MODEL_NOT_CONFIGURED',
          isManipulated: Boolean(d.isManipulated),
          realProbability: typeof d.realProbability === 'number' ? d.realProbability : null,
          fakeProbability: typeof d.fakeProbability === 'number' ? d.fakeProbability : null,
          confidence: typeof d.confidence === 'number' ? d.confidence : null,
          visualScore: typeof d.visualScore === 'number' ? d.visualScore : null,
          audioScore: typeof d.audioScore === 'number' ? d.audioScore : null,
          avSyncScore: typeof d.avSyncScore === 'number' ? d.avSyncScore : null,
          avSyncOffsetMs: typeof d.avSyncOffsetMs === 'number' ? d.avSyncOffsetMs : null,
          avSyncOffsetFrames:
            typeof d.avSyncOffsetFrames === 'number' ? d.avSyncOffsetFrames : null,
          avSyncConfidence: typeof d.avSyncConfidence === 'number' ? d.avSyncConfidence : null,
          avSyncDistance: typeof d.avSyncDistance === 'number' ? d.avSyncDistance : null,
          avSyncHasFace: typeof d.avSyncHasFace === 'boolean' ? d.avSyncHasFace : undefined,
          avSyncTrackCount:
            typeof d.avSyncTrackCount === 'number' ? d.avSyncTrackCount : undefined,
          avSyncAdvisoryOnly: d.avSyncAdvisoryOnly === true,
          avSyncStatus:
            d.avSyncStatus === 'available' ||
            d.avSyncStatus === 'no_track' ||
            d.avSyncStatus === 'unavailable'
              ? d.avSyncStatus
              : undefined,
          avSyncInterpretation:
            typeof d.avSyncInterpretation === 'string' ? d.avSyncInterpretation : null,
          avSyncModelVersion:
            typeof d.avSyncModelVersion === 'string' ? d.avSyncModelVersion : null,
          avSyncProvider: typeof d.avSyncProvider === 'string' ? d.avSyncProvider : null,
          processingTimeMs:
            typeof d.processingTimeMs === 'number' ? d.processingTimeMs : null,
          explanation: typeof d.explanation === 'string' ? d.explanation : '',
          geminiContextSummary:
            typeof d.geminiContextSummary === 'string' ? d.geminiContextSummary : null,
          analystNotes: typeof d.analystNotes === 'string' ? d.analystNotes : undefined,
          status: d.status === 'archived' ? 'archived' : 'active',
          timestamp: timestampToIso(d.createdAt),
              };
      });
      items.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
      onData(items);
    },
    (err) => {
      handleFirestoreError(err, OperationType.LIST, 'analyses');
    }
  );
}

export async function recordReportExportInFirestore(params: {
  analysis: AnalysisResult;
  userId: string;
  format: 'pdf' | 'json' | 'markdown';
}): Promise<void> {
  const { analysis, userId, format } = params;
  const reportId = sanitizeId(`REP-${Date.now().toString(36).toUpperCase()}`);
  const analysisId = sanitizeId(analysis.id);
  const path = `reports/${reportId}`;

  try {
    await setDoc(doc(db, 'reports', reportId), {
      id: reportId,
      analysisId,
      userId,
      fileName: analysis.fileName.slice(0, 260),
      format,
      modelStatus: analysis.modelStatus,
      classification: analysis.classification.slice(0, 80),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export function subscribeUserReports(
  userId: string,
  onData: (reports: ReportRecord[]) => void
): Unsubscribe {
  const q = query(
    collection(db, 'reports'),
    where('userId', '==', userId)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const items: ReportRecord[] = snapshot.docs.map((snap) => {
        const d = snap.data() as Record<string, unknown>;
        return {
          id: typeof d.id === 'string' ? d.id : snap.id,
          analysisId: typeof d.analysisId === 'string' ? d.analysisId : '',
          userId: typeof d.userId === 'string' ? d.userId : userId,
          fileName: typeof d.fileName === 'string' ? d.fileName : '',
          format:
            d.format === 'pdf' || d.format === 'json' || d.format === 'markdown'
              ? d.format
              : 'pdf',
          modelStatus:
            (d.modelStatus as ReportRecord['modelStatus']) || 'MODEL_NOT_CONFIGURED',
          classification:
            typeof d.classification === 'string' ? d.classification : 'MODEL_NOT_CONFIGURED',
          createdAt: timestampToIso(d.createdAt),
        };
      });
      items.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      onData(items);
    },
    (err) => {
      handleFirestoreError(err, OperationType.LIST, 'reports');
    }
  );
}
