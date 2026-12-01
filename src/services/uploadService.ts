import {
  extractApiErrorMessage,
  inferMediaType,
  normalizeServerDetectionResponse,
} from './api';
import type { AnalysisResult, ModalityMode, WorkspaceSettings } from '../types/detection';

export interface UploadRequestHandle {
  promise: Promise<AnalysisResult>;
  abort: () => void;
}

const UPLOAD_TIMEOUT_MS = 120_000;

export function uploadMediaForAnalysis(params: {
  file: File;
  idToken: string | null;
  modalityMode: ModalityMode;
  includeGeminiContext: boolean;
  settings?: WorkspaceSettings;
  onProgress: (percent: number) => void;
}): UploadRequestHandle {
  const { file, idToken, modalityMode, includeGeminiContext, settings, onProgress } = params;
  const xhr = new XMLHttpRequest();
  const endpoint = '/api/detection/analyze';

  const promise = new Promise<AnalysisResult>((resolve, reject) => {
    if (!idToken) {
      reject(new Error('AUTH_REQUIRED: Please sign in with Firebase to analyze media.'));
      return;
    }

    const formData = new FormData();
    formData.append('file', file);
    formData.append('modalityMode', modalityMode);
    formData.append('includeGeminiContext', String(includeGeminiContext));
    if (settings?.visualEndpointUrl) {
      formData.append('visualEndpointUrl', settings.visualEndpointUrl);
    }
    if (settings?.audioEndpointUrl) {
      formData.append('audioEndpointUrl', settings.audioEndpointUrl);
    }
    if (settings?.avSyncEndpointUrl) {
      formData.append('avSyncEndpointUrl', settings.avSyncEndpointUrl);
    }

    xhr.open('POST', endpoint, true);
    xhr.timeout = UPLOAD_TIMEOUT_MS;
    xhr.setRequestHeader('Authorization', `Bearer ${idToken}`);

    xhr.upload.onprogress = (event: ProgressEvent) => {
      if (event.lengthComputable) {
        const pct = Math.min(100, Math.round((event.loaded / event.total) * 100));
        onProgress(pct);
      }
    };

    xhr.onload = () => {
      let parsed: unknown = null;
      try {
        parsed = xhr.responseText ? JSON.parse(xhr.responseText) : null;
      } catch {
        parsed = null;
      }

      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress(100);
        resolve(
          normalizeServerDetectionResponse(parsed, {
            fileName: file.name,
            mediaType: inferMediaType(file.name, file.type),
            fileSizeBytes: file.size,
          })
        );
        return;
      }

      if (xhr.status === 401 || xhr.status === 403) {
        const detail = extractApiErrorMessage(
          parsed,
          'Authentication or email verification required before analyzing media.'
        );
        reject(new Error(`AUTH_REQUIRED: ${detail}`));
        return;
      }

      reject(
        new Error(
          extractApiErrorMessage(
            parsed,
            `Server returned HTTP ${xhr.status} (${xhr.statusText || 'Error'})`
          )
        )
      );
    };

    xhr.ontimeout = () => {
      reject(new Error(`Upload timed out after ${Math.round(UPLOAD_TIMEOUT_MS / 1000)}s.`));
    };

    xhr.onerror = () => {
      reject(new Error('Network error while uploading media to DeepGuard AI server.'));
    };

    xhr.onabort = () => {
      reject(new Error('Upload cancelled by user.'));
    };

    xhr.send(formData);
  });

  return {
    promise,
    abort: () => xhr.abort(),
  };
}
