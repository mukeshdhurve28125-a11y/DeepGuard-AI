import type { DetectionModelDescriptor } from '../config/modelRegistry.ts';
import type { ValidatedMediaFile } from '../utils/security.ts';
import type { ModalityInferenceResult } from './types.ts';

export async function runFaceAnalysis(
  media: ValidatedMediaFile,
  visualModel: DetectionModelDescriptor,
  visualOutcome?: ModalityInferenceResult
): Promise<ModalityInferenceResult> {
  if (media.mediaType === 'audio') {
    return {
      status: 'NOT_APPLICABLE',
      score: null,
      detail: 'Facial region isolation does not apply to audio-only recordings.',
    };
  }

  if (visualModel.configurationStatus !== 'CONFIGURED') {
    return {
      status: 'MODEL_NOT_CONFIGURED',
      score: null,
      detail:
        'Facial landmark & bounding-box extraction model is MODEL_NOT_CONFIGURED. Connect a validated face detector / ResNet18 inference endpoint to extract facial crops.',
    };
  }

  if (visualOutcome && visualOutcome.status !== 'AVAILABLE') {
    return {
      status: visualOutcome.status,
      score: null,
      detail: `Facial ROI extraction unavailable because visual inference failed (${visualOutcome.status}).`,
    };
  }

  const faces = visualOutcome?.facesDetected ?? [];
  return {
    status: 'AVAILABLE',
    score: null,
    facesDetected: faces,
    detail:
      faces.length > 0
        ? `Visual inference service returned ${faces.length} validated facial region(s).`
        : 'Visual inference completed; no explicit facial bounding-box array was returned in response.',
  };
}
