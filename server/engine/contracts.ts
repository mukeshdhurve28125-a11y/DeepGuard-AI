export type ModalityKey = 'visual' | 'audio' | 'av_sync';

export type ModelConfigurationStatus = 'MODEL_NOT_CONFIGURED' | 'CONFIGURED';

export type ModelAvailabilityStatus =
  | 'UNCONFIGURED'
  | 'AVAILABLE'
  | 'DEGRADED'
  | 'UNAVAILABLE'
  | 'TIMEOUT'
  | 'INVALID_RESPONSE';

export type AdapterErrorCode =
  | 'MODEL_NOT_CONFIGURED'
  | 'SSRF_BLOCKED'
  | 'TIMEOUT'
  | 'UNAVAILABLE'
  | 'HTTP_ERROR'
  | 'INVALID_RESPONSE';

export type ScoreScale = 'unit' | 'percent';

export interface ValidatedFaceDetection {
  id: string;
  label?: string;
  confidence: number;
  box?: [number, number, number, number];
  frameIndex?: number;
}

export interface ValidatedFramePrediction {
  frame: number;
  timestamp?: number;
  realScore?: number;
  fakeScore?: number;
}

export interface ValidatedSuspiciousTimestamp {
  start: number;
  end?: number;
  score?: number;
  reason?: string;
}

export interface ValidatedAVSyncPoint {
  time: number;
  audioEnergy?: number;
  lipMotion?: number;
  syncScore?: number;
}

export interface VisualModelRequestMeta {
  requestId: string;
  modality: 'image' | 'video';
  mediaType: 'image' | 'video';
  extension: string;
  sha256: string;
  sizeBytes: number;
  expectedModel: string;
}

export interface AudioModelRequestMeta {
  requestId: string;
  modality: 'audio';
  mediaType: 'audio' | 'video';
  extension: string;
  sha256: string;
  sizeBytes: number;
  expectedFeatures: string;
}

export interface AVSyncModelRequestMeta {
  requestId: string;
  modality: 'av_sync';
  mediaType: 'video';
  extension: string;
  sha256: string;
  sizeBytes: number;
  expectedModel: string;
}

export interface ValidatedVisualOutput {
  visualScore: number;
  confidence: number | null;
  modelVersion: string | null;
  provider: string | null;
  facesDetected: ValidatedFaceDetection[];
  framePredictions: ValidatedFramePrediction[];
  suspiciousTimestamps: ValidatedSuspiciousTimestamp[];
  heatmapUrl?: string;
}

export interface ValidatedAudioOutput {
  audioScore: number;
  confidence: number | null;
  modelVersion: string | null;
  provider: string | null;
  sampleRateHz: number | null;
  suspiciousTimestamps: ValidatedSuspiciousTimestamp[];
  heatmapUrl?: string;
}

export interface ValidatedAVSyncOutput {
  status?: 'available' | 'no_track';
  syncOffsetMs: number | null;
  syncOffsetFrames: number | null;
  confidence: number | null;
  distance: number | null;
  hasFace: boolean;
  trackCount: number;
  advisoryOnly: true;
  interpretation?: string | null;
  modelVersion: string | null;
  provider: string | null;
  avSyncSeries: ValidatedAVSyncPoint[];
  suspiciousTimestamps: ValidatedSuspiciousTimestamp[];
}

export interface ValidatedHealthPayload {
  availability: 'AVAILABLE' | 'DEGRADED' | 'UNAVAILABLE';
  reportedStatus: string;
  provider: string | null;
  version: string | null;
  modality: string | null;
  ready: boolean;
}

export type ValidationResult<T> =
  | { ok: true; data: T }
  | { ok: false; reason: string };

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function asNonEmptyString(value: unknown, maxLen = 128): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  return trimmed.slice(0, maxLen);
}

function asFiniteNumber(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  return value;
}

/**
 * Strictly normalizes a score to 0..100 without fabricating or clamping out-of-range values.
 * Rejects NaN, Infinity, negative numbers, > 100, or > 1 when score_scale === 'unit'.
 */
export function validateScoreValue(
  rawScore: unknown,
  fieldName: string,
  scoreScale?: unknown
): ValidationResult<number> {
  if (typeof rawScore !== 'number' || !Number.isFinite(rawScore)) {
    return {
      ok: false,
      reason: `Field "${fieldName}" must be a finite numeric value.`,
    };
  }

  let scale: ScoreScale | undefined;
  if (scoreScale !== undefined) {
    if (scoreScale === 'unit' || scoreScale === 'percent') {
      scale = scoreScale;
    } else {
      return {
        ok: false,
        reason: `Field "score_scale" must be "unit" or "percent" when provided.`,
      };
    }
  }

  if (rawScore < 0) {
    return {
      ok: false,
      reason: `Field "${fieldName}" cannot be negative (received ${rawScore}).`,
    };
  }

  if (scale === 'unit') {
    if (rawScore > 1) {
      return {
        ok: false,
        reason: `Field "${fieldName}" exceeds unit range [0, 1] (received ${rawScore}).`,
      };
    }
    return { ok: true, data: Number((rawScore * 100).toFixed(2)) };
  }

  if (scale === 'percent') {
    if (rawScore > 100) {
      return {
        ok: false,
        reason: `Field "${fieldName}" exceeds percentage range [0, 100] (received ${rawScore}).`,
      };
    }
    return { ok: true, data: Number(rawScore.toFixed(2)) };
  }

  if (rawScore > 100) {
    return {
      ok: false,
      reason: `Field "${fieldName}" exceeds valid score bounds [0, 100] (received ${rawScore}).`,
    };
  }

  const normalized = rawScore <= 1 ? rawScore * 100 : rawScore;
  return { ok: true, data: Number(normalized.toFixed(2)) };
}

function validateSafeHttpImageUrl(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    return undefined;
  }
  return undefined;
}

function validateSuspiciousTimestamps(
  raw: unknown
): ValidationResult<ValidatedSuspiciousTimestamp[]> {
  if (raw === undefined || raw === null) return { ok: true, data: [] };
  if (!Array.isArray(raw)) {
    return { ok: false, reason: 'Field "suspicious_timestamps" must be an array.' };
  }

  const result: ValidatedSuspiciousTimestamp[] = [];
  for (let i = 0; i < Math.min(raw.length, 200); i++) {
    const item = raw[i];
    if (!isPlainObject(item)) {
      return { ok: false, reason: `suspicious_timestamps[${i}] must be an object.` };
    }
    const start = asFiniteNumber(item.start);
    if (start === null || start < 0) {
      return {
        ok: false,
        reason: `suspicious_timestamps[${i}].start must be a non-negative finite number.`,
      };
    }
    const entry: ValidatedSuspiciousTimestamp = { start: Number(start.toFixed(3)) };
    if (item.end !== undefined) {
      const end = asFiniteNumber(item.end);
      if (end === null || end < start) {
        return {
          ok: false,
          reason: `suspicious_timestamps[${i}].end must be >= start.`,
        };
      }
      entry.end = Number(end.toFixed(3));
    }
    if (item.score !== undefined) {
      const scoreCheck = validateScoreValue(item.score, `suspicious_timestamps[${i}].score`);
      if (!scoreCheck.ok) return scoreCheck;
      entry.score = scoreCheck.data;
    }
    const reason = asNonEmptyString(item.reason, 240);
    if (reason) entry.reason = reason;
    result.push(entry);
  }
  return { ok: true, data: result };
}

function validateFacesDetected(raw: unknown): ValidationResult<ValidatedFaceDetection[]> {
  if (raw === undefined || raw === null) return { ok: true, data: [] };
  if (!Array.isArray(raw)) {
    return { ok: false, reason: 'Field "faces_detected" must be an array.' };
  }

  const faces: ValidatedFaceDetection[] = [];
  for (let i = 0; i < Math.min(raw.length, 100); i++) {
    const item = raw[i];
    if (!isPlainObject(item)) {
      return { ok: false, reason: `faces_detected[${i}] must be an object.` };
    }

    const rawConf = item.confidence ?? 100;
    const confRes = validateScoreValue(rawConf, `faces_detected[${i}].confidence`);
    if (!confRes.ok) return confRes;

    const face: ValidatedFaceDetection = {
      id: asNonEmptyString(item.id, 64) ?? `face-${i + 1}`,
      confidence: confRes.data,
    };

    const label = asNonEmptyString(item.label, 64);
    if (label) face.label = label;

    if (item.frame_index !== undefined || item.frameIndex !== undefined) {
      const fi = asFiniteNumber(item.frame_index ?? item.frameIndex);
      if (fi === null || fi < 0) {
        return {
          ok: false,
          reason: `faces_detected[${i}].frame_index must be a non-negative number.`,
        };
      }
      face.frameIndex = Math.round(fi);
    }

    if (item.box !== undefined) {
      if (
        !Array.isArray(item.box) ||
        item.box.length !== 4 ||
        item.box.some((n) => typeof n !== 'number' || !Number.isFinite(n))
      ) {
        return {
          ok: false,
          reason: `faces_detected[${i}].box must be a 4-element numeric bounding box [x, y, w, h].`,
        };
      }
      face.box = [item.box[0], item.box[1], item.box[2], item.box[3]];
    }

    faces.push(face);
  }
  return { ok: true, data: faces };
}

function validateFramePredictions(raw: unknown): ValidationResult<ValidatedFramePrediction[]> {
  if (raw === undefined || raw === null) return { ok: true, data: [] };
  if (!Array.isArray(raw)) {
    return { ok: false, reason: 'Field "frame_predictions" must be an array.' };
  }

  const frames: ValidatedFramePrediction[] = [];
  for (let i = 0; i < Math.min(raw.length, 500); i++) {
    const item = raw[i];
    if (!isPlainObject(item)) {
      return { ok: false, reason: `frame_predictions[${i}] must be an object.` };
    }
    const frameNum = asFiniteNumber(item.frame);
    if (frameNum === null || frameNum < 0) {
      return {
        ok: false,
        reason: `frame_predictions[${i}].frame must be a non-negative finite number.`,
      };
    }

    const fp: ValidatedFramePrediction = { frame: Math.round(frameNum) };
    if (item.timestamp !== undefined) {
      const ts = asFiniteNumber(item.timestamp);
      if (ts === null || ts < 0) {
        return {
          ok: false,
          reason: `frame_predictions[${i}].timestamp must be non-negative.`,
        };
      }
      fp.timestamp = Number(ts.toFixed(3));
    }

    const rawFake = item.fake_score ?? item.fakeScore;
    if (rawFake !== undefined) {
      const fakeCheck = validateScoreValue(rawFake, `frame_predictions[${i}].fake_score`);
      if (!fakeCheck.ok) return fakeCheck;
      fp.fakeScore = fakeCheck.data;
    }

    const rawReal = item.real_score ?? item.realScore;
    if (rawReal !== undefined) {
      const realCheck = validateScoreValue(rawReal, `frame_predictions[${i}].real_score`);
      if (!realCheck.ok) return realCheck;
      fp.realScore = realCheck.data;
    } else if (fp.fakeScore !== undefined) {
      fp.realScore = Number((100 - fp.fakeScore).toFixed(2));
    }

    frames.push(fp);
  }
  return { ok: true, data: frames };
}

function validateAVSyncSeries(raw: unknown): ValidationResult<ValidatedAVSyncPoint[]> {
  if (raw === undefined || raw === null) return { ok: true, data: [] };
  if (!Array.isArray(raw)) {
    return { ok: false, reason: 'Field "av_sync_series" must be an array.' };
  }

  const series: ValidatedAVSyncPoint[] = [];
  for (let i = 0; i < Math.min(raw.length, 500); i++) {
    const item = raw[i];
    if (!isPlainObject(item)) {
      return { ok: false, reason: `av_sync_series[${i}] must be an object.` };
    }
    const time = asFiniteNumber(item.time);
    if (time === null || time < 0) {
      return {
        ok: false,
        reason: `av_sync_series[${i}].time must be a non-negative finite number.`,
      };
    }
    const point: ValidatedAVSyncPoint = { time: Number(time.toFixed(3)) };

    const audioEnergy = item.audio_energy ?? item.audioEnergy;
    if (audioEnergy !== undefined) {
      const val = asFiniteNumber(audioEnergy);
      if (val === null) {
        return { ok: false, reason: `av_sync_series[${i}].audio_energy must be finite.` };
      }
      point.audioEnergy = Number(val.toFixed(4));
    }

    const lipMotion = item.lip_motion ?? item.lipMotion;
    if (lipMotion !== undefined) {
      const val = asFiniteNumber(lipMotion);
      if (val === null) {
        return { ok: false, reason: `av_sync_series[${i}].lip_motion must be finite.` };
      }
      point.lipMotion = Number(val.toFixed(4));
    }

    const syncScore = item.sync_score ?? item.syncScore;
    if (syncScore !== undefined) {
      const sc = validateScoreValue(syncScore, `av_sync_series[${i}].sync_score`);
      if (!sc.ok) return sc;
      point.syncScore = sc.data;
    }

    series.push(point);
  }
  return { ok: true, data: series };
}

export function validateVisualModelResponse(
  payload: unknown
): ValidationResult<ValidatedVisualOutput> {
  if (!isPlainObject(payload)) {
    return { ok: false, reason: 'Visual inference response must be a JSON object.' };
  }

  const rawPrimary = payload.visual_score !== undefined ? payload.visual_score : payload.score;
  const scoreRes = validateScoreValue(rawPrimary, 'visual_score', payload.score_scale);
  if (!scoreRes.ok) return scoreRes;

  let confidence: number | null = null;
  if (payload.confidence !== undefined && payload.confidence !== null) {
    const confRes = validateScoreValue(payload.confidence, 'confidence', payload.score_scale);
    if (!confRes.ok) return confRes;
    confidence = confRes.data;
  }

  const facesRes = validateFacesDetected(payload.faces_detected);
  if (!facesRes.ok) return facesRes;

  const framesRes = validateFramePredictions(payload.frame_predictions);
  if (!framesRes.ok) return framesRes;

  const tsRes = validateSuspiciousTimestamps(payload.suspicious_timestamps);
  if (!tsRes.ok) return tsRes;

  return {
    ok: true,
    data: {
      visualScore: scoreRes.data,
      confidence,
      modelVersion: asNonEmptyString(payload.model_version ?? payload.version, 64),
      provider: asNonEmptyString(payload.provider, 96),
      facesDetected: facesRes.data,
      framePredictions: framesRes.data,
      suspiciousTimestamps: tsRes.data,
      heatmapUrl: validateSafeHttpImageUrl(payload.heatmap_url),
    },
  };
}

export function validateAudioModelResponse(
  payload: unknown
): ValidationResult<ValidatedAudioOutput> {
  if (!isPlainObject(payload)) {
    return { ok: false, reason: 'Audio inference response must be a JSON object.' };
  }

  const rawPrimary = payload.audio_score !== undefined ? payload.audio_score : payload.score;
  const scoreRes = validateScoreValue(rawPrimary, 'audio_score', payload.score_scale);
  if (!scoreRes.ok) return scoreRes;

  let confidence: number | null = null;
  if (payload.confidence !== undefined && payload.confidence !== null) {
    const confRes = validateScoreValue(payload.confidence, 'confidence', payload.score_scale);
    if (!confRes.ok) return confRes;
    confidence = confRes.data;
  }

  let sampleRateHz: number | null = null;
  if (payload.sample_rate_hz !== undefined && payload.sample_rate_hz !== null) {
    const sr = asFiniteNumber(payload.sample_rate_hz);
    if (sr === null || sr <= 0) {
      return { ok: false, reason: 'Field "sample_rate_hz" must be a positive finite number.' };
    }
    sampleRateHz = Math.round(sr);
  }

  const tsRes = validateSuspiciousTimestamps(payload.suspicious_timestamps);
  if (!tsRes.ok) return tsRes;

  return {
    ok: true,
    data: {
      audioScore: scoreRes.data,
      confidence,
      modelVersion: asNonEmptyString(payload.model_version ?? payload.version, 64),
      provider: asNonEmptyString(payload.provider, 96),
      sampleRateHz,
      suspiciousTimestamps: tsRes.data,
      heatmapUrl: validateSafeHttpImageUrl(payload.heatmap_url),
    },
  };
}

export function validateAVSyncModelResponse(
  payload: unknown
): ValidationResult<ValidatedAVSyncOutput> {
  if (!isPlainObject(payload)) {
    return { ok: false, reason: 'AV-Sync inference response must be a JSON object.' };
  }
  if (payload.advisory_only !== true) {
    return { ok: false, reason: 'SyncNet response must explicitly declare advisory_only=true.' };
  }

  const readFinite = (field: string): ValidationResult<number | null> => {
    const raw = payload[field];
    if (raw === undefined || raw === null) return { ok: true, data: null };
    const value = asFiniteNumber(raw);
    if (value === null) return { ok: false, reason: `Field "${field}" must be a finite number.` };
    return { ok: true, data: Number(value.toFixed(4)) };
  };

  const offsetMs = readFinite('sync_offset_ms');
  if (!offsetMs.ok) return offsetMs;
  const offsetFrames = readFinite('sync_offset_frames');
  if (!offsetFrames.ok) return offsetFrames;
  const confidence = readFinite('confidence');
  if (!confidence.ok) return confidence;
  const distance = readFinite('distance');
  if (!distance.ok) return distance;

  if (confidence.data !== null && confidence.data < 0) {
    return { ok: false, reason: 'Field "confidence" cannot be negative.' };
  }
  if (distance.data !== null && distance.data < 0) {
    return { ok: false, reason: 'Field "distance" cannot be negative.' };
  }
  if (typeof payload.has_face !== 'boolean') {
    return { ok: false, reason: 'Field "has_face" must be a boolean.' };
  }
  if (!Number.isInteger(payload.track_count) || (payload.track_count as number) < 0) {
    return { ok: false, reason: 'Field "track_count" must be a non-negative integer.' };
  }

  const seriesRes = validateAVSyncSeries(payload.av_sync_series);
  if (!seriesRes.ok) return seriesRes;
  const tsRes = validateSuspiciousTimestamps(payload.suspicious_timestamps);
  if (!tsRes.ok) return tsRes;

  const rawStatus = asNonEmptyString(payload.status, 32)?.toLowerCase();
  const status: ValidatedAVSyncOutput['status'] =
    rawStatus === 'no_track' ? 'no_track' : rawStatus === 'available' ? 'available' : undefined;

  return {
    ok: true,
    data: {
      ...(status ? { status } : {}),
      syncOffsetMs: offsetMs.data,
      syncOffsetFrames: offsetFrames.data,
      confidence: confidence.data,
      distance: distance.data,
      hasFace: payload.has_face,
      trackCount: payload.track_count as number,
      advisoryOnly: true,
      interpretation: asNonEmptyString(payload.interpretation, 240),
      modelVersion: asNonEmptyString(payload.model_version ?? payload.version, 64),
      provider: asNonEmptyString(payload.provider, 96),
      avSyncSeries: seriesRes.data,
      suspiciousTimestamps: tsRes.data,
    },
  };
}

export function validateModelHealthResponse(
  payload: unknown,
  modality?: ModalityKey
): ValidationResult<ValidatedHealthPayload> {
  if (!isPlainObject(payload)) {
    return { ok: false, reason: 'Health endpoint returned non-object JSON payload.' };
  }

  const rawStatus = asNonEmptyString(payload.status, 40)?.toLowerCase() ?? '';
  const readyFlag = typeof payload.ready === 'boolean' ? payload.ready : undefined;

  if (!rawStatus && readyFlag === undefined) {
    return {
      ok: false,
      reason: 'Health endpoint payload must contain "status" or boolean "ready".',
    };
  }

  let availability: ValidatedHealthPayload['availability'] = 'AVAILABLE';
  if (
    rawStatus === 'unavailable' ||
    rawStatus === 'error' ||
    rawStatus === 'down' ||
    readyFlag === false
  ) {
    availability = 'UNAVAILABLE';
  } else if (rawStatus === 'degraded' || rawStatus === 'loading' || rawStatus === 'warming') {
    availability = 'DEGRADED';
  } else if (
    rawStatus === 'ok' ||
    rawStatus === 'ready' ||
    rawStatus === 'healthy' ||
    readyFlag === true
  ) {
    availability = 'AVAILABLE';
  } else {
    return {
      ok: false,
      reason: `Unrecognized health status "${rawStatus}". Expected ok/ready/healthy/degraded/unavailable.`,
    };
  }

  // Check per-modality readiness fields exposed by the Python FastAPI /health endpoint
  const modalityModelField =
    modality === 'visual'
      ? asNonEmptyString(payload.visual_model, 64)
      : modality === 'audio'
        ? asNonEmptyString(payload.audio_model, 64)
        : modality === 'av_sync'
          ? asNonEmptyString(payload.syncnet_model, 64)
          : null;

  if (modalityModelField && modalityModelField.toLowerCase() === 'not_loaded') {
    availability = 'UNAVAILABLE';
  }

  const reportedProvider = asNonEmptyString(payload.provider ?? payload.service, 96);
  const reportedVersion = asNonEmptyString(
    payload.version ?? payload.model_version ?? modalityModelField,
    64
  );

  return {
    ok: true,
    data: {
      availability,
      reportedStatus:
        availability === 'UNAVAILABLE' && modalityModelField === 'not_loaded'
          ? 'not_loaded'
          : rawStatus || (readyFlag ? 'ready' : 'unavailable'),
      provider: reportedProvider,
      version: reportedVersion,
      modality: asNonEmptyString(payload.modality, 32) ?? modality ?? null,
      ready: availability === 'AVAILABLE',
    },
  };
}
