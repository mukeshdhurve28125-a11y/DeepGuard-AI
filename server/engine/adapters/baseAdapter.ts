import { assertSafePublicHttpUrl } from '../../utils/security.ts';
import {
  validateModelHealthResponse,
  type AdapterErrorCode,
  type ModalityKey,
  type ModelAvailabilityStatus,
  type ValidationResult,
} from '../contracts.ts';

export interface AdapterTransportOptions {
  fetchImpl?: typeof fetch;
  urlValidator?: (rawUrl: string) => Promise<URL>;
}

export interface AdapterCallContext {
  modality: ModalityKey;
  endpointUrl: string | null;
  healthCheckUrl?: string | null;
  apiKey?: string | null;
  timeoutMs: number;
  transport?: AdapterTransportOptions;
}

export interface AdapterSuccess<T> {
  ok: true;
  availability: 'AVAILABLE';
  latencyMs: number;
  data: T;
}

export interface AdapterFailure {
  ok: false;
  errorCode: AdapterErrorCode;
  availability: Exclude<ModelAvailabilityStatus, 'AVAILABLE'>;
  latencyMs: number;
  httpStatus: number | null;
  message: string;
}

export type AdapterResult<T> = AdapterSuccess<T> | AdapterFailure;

export interface HealthProbeOutcome {
  availability: ModelAvailabilityStatus;
  checkedAt: string;
  latencyMs: number | null;
  httpStatus: number | null;
  healthUrlChecked: string | null;
  reportedProvider: string | null;
  reportedVersion: string | null;
  message: string;
}

function isTimeoutError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  return (
    err.name === 'TimeoutError' ||
    err.name === 'AbortError' ||
    err.message.toLowerCase().includes('timed out') ||
    err.message.toLowerCase().includes('aborted')
  );
}

export function deriveDefaultHealthUrl(endpointUrl: string): string {
  const parsed = new URL(endpointUrl);
  const segments = parsed.pathname.split('/').filter(Boolean);
  // If endpoint looks like /api/infer/visual or /predict, probe origin + /health
  // while preserving custom subpath prefix if a single base URL was supplied.
  if (segments.length === 0) {
    parsed.pathname = '/health';
  } else {
    parsed.pathname = `/${segments[0] === 'api' ? 'health' : `${segments.join('/')}/health`}`;
    if (segments.length >= 2) {
      parsed.pathname = '/health';
    }
  }
  parsed.search = '';
  parsed.hash = '';
  return parsed.toString();
}

export async function invokeValidatedMultipartInference<T>(params: {
  ctx: AdapterCallContext;
  form: FormData;
  validator: (payload: unknown) => ValidationResult<T>;
}): Promise<AdapterResult<T>> {
  const { ctx, form, validator } = params;

  if (!ctx.endpointUrl || !ctx.endpointUrl.trim()) {
    return {
      ok: false,
      errorCode: 'MODEL_NOT_CONFIGURED',
      availability: 'UNCONFIGURED',
      latencyMs: 0,
      httpStatus: null,
      message: `No inference endpoint configured for ${ctx.modality} modality.`,
    };
  }

  const validateUrl = ctx.transport?.urlValidator ?? assertSafePublicHttpUrl;
  const fetchFn = ctx.transport?.fetchImpl ?? fetch;
  const startedAt = performance.now();

  let safeUrl: URL;
  try {
    safeUrl = await validateUrl(ctx.endpointUrl);
  } catch (err) {
    return {
      ok: false,
      errorCode: 'SSRF_BLOCKED',
      availability: 'UNAVAILABLE',
      latencyMs: Math.round(performance.now() - startedAt),
      httpStatus: null,
      message:
        err instanceof Error
          ? err.message
          : `Endpoint URL for ${ctx.modality} failed security validation.`,
    };
  }

  const headers: Record<string, string> = {
    Accept: 'application/json',
  };
  if (ctx.apiKey && ctx.apiKey.trim()) {
    headers.Authorization = `Bearer ${ctx.apiKey.trim()}`;
  }

  let response: Response;
  try {
    response = await fetchFn(safeUrl.toString(), {
      method: 'POST',
      headers,
      body: form,
      redirect: 'manual',
      signal: AbortSignal.timeout(Math.max(1000, ctx.timeoutMs)),
    });
  } catch (err) {
    const latencyMs = Math.round(performance.now() - startedAt);
    if (isTimeoutError(err)) {
      return {
        ok: false,
        errorCode: 'TIMEOUT',
        availability: 'TIMEOUT',
        latencyMs,
        httpStatus: null,
        message: `${ctx.modality} inference endpoint timed out after ${ctx.timeoutMs} ms.`,
      };
    }
    return {
      ok: false,
      errorCode: 'UNAVAILABLE',
      availability: 'UNAVAILABLE',
      latencyMs,
      httpStatus: null,
      message:
        err instanceof Error
          ? `${ctx.modality} inference endpoint unreachable: ${err.message}`
          : `${ctx.modality} inference endpoint unreachable.`,
    };
  }

  const latencyMs = Math.round(performance.now() - startedAt);

  if (response.status >= 300 && response.status < 400) {
    return {
      ok: false,
      errorCode: 'SSRF_BLOCKED',
      availability: 'UNAVAILABLE',
      latencyMs,
      httpStatus: response.status,
      message: `${ctx.modality} endpoint attempted an HTTP redirect (${response.status}), which is blocked for inference calls.`,
    };
  }

  if (!response.ok) {
    const isTransient =
      response.status === 502 || response.status === 503 || response.status === 504;
    let detailSuffix = '';
    try {
      const errBody = (await response.json()) as Record<string, unknown>;
      const rawDetail =
        typeof errBody?.detail === 'string'
          ? errBody.detail
          : typeof errBody?.error === 'string'
            ? errBody.error
            : '';
      if (rawDetail.trim()) {
        detailSuffix = ` (${rawDetail.trim().slice(0, 200)})`;
      }
    } catch {
      // Ignore non-JSON error bodies
    }
    return {
      ok: false,
      errorCode: isTransient ? 'UNAVAILABLE' : 'HTTP_ERROR',
      availability: 'UNAVAILABLE',
      latencyMs,
      httpStatus: response.status,
      message: `${ctx.modality} inference endpoint returned HTTP ${response.status}${detailSuffix}.`,
    };
  }

  let rawJson: unknown;
  try {
    rawJson = await response.json();
  } catch {
    return {
      ok: false,
      errorCode: 'INVALID_RESPONSE',
      availability: 'INVALID_RESPONSE',
      latencyMs,
      httpStatus: response.status,
      message: `${ctx.modality} inference endpoint returned malformed or non-JSON output.`,
    };
  }

  const validation = validator(rawJson);
  if (!validation.ok) {
    return {
      ok: false,
      errorCode: 'INVALID_RESPONSE',
      availability: 'INVALID_RESPONSE',
      latencyMs,
      httpStatus: response.status,
      message: `${ctx.modality} response contract validation failed: ${validation.reason}`,
    };
  }

  return {
    ok: true,
    availability: 'AVAILABLE',
    latencyMs,
    data: validation.data,
  };
}

export async function probeAdapterHealth(ctx: AdapterCallContext): Promise<HealthProbeOutcome> {
  const checkedAt = new Date().toISOString();

  if (!ctx.endpointUrl || !ctx.endpointUrl.trim()) {
    return {
      availability: 'UNCONFIGURED',
      checkedAt,
      latencyMs: null,
      httpStatus: null,
      healthUrlChecked: null,
      reportedProvider: null,
      reportedVersion: null,
      message: 'No model endpoint configured.',
    };
  }

  const validateUrl = ctx.transport?.urlValidator ?? assertSafePublicHttpUrl;
  const fetchFn = ctx.transport?.fetchImpl ?? fetch;
  const startedAt = performance.now();

  let safeBaseUrl: URL;
  try {
    safeBaseUrl = await validateUrl(ctx.endpointUrl);
  } catch (err) {
    return {
      availability: 'UNAVAILABLE',
      checkedAt,
      latencyMs: Math.round(performance.now() - startedAt),
      httpStatus: null,
      healthUrlChecked: null,
      reportedProvider: null,
      reportedVersion: null,
      message: err instanceof Error ? err.message : 'Endpoint blocked by security validation.',
    };
  }

  const explicitHealth = ctx.healthCheckUrl?.trim();
  const targetHealthRaw = explicitHealth || deriveDefaultHealthUrl(safeBaseUrl.toString());

  let safeHealthUrl: URL;
  try {
    safeHealthUrl = await validateUrl(targetHealthRaw);
  } catch (err) {
    return {
      availability: 'UNAVAILABLE',
      checkedAt,
      latencyMs: Math.round(performance.now() - startedAt),
      httpStatus: null,
      healthUrlChecked: targetHealthRaw,
      reportedProvider: null,
      reportedVersion: null,
      message: err instanceof Error ? err.message : 'Health URL failed security validation.',
    };
  }

  const headers: Record<string, string> = { Accept: 'application/json' };
  if (ctx.apiKey && ctx.apiKey.trim()) {
    headers.Authorization = `Bearer ${ctx.apiKey.trim()}`;
  }

  const probeTimeout = Math.min(ctx.timeoutMs, 6000);

  try {
    const res = await fetchFn(safeHealthUrl.toString(), {
      method: 'GET',
      headers,
      redirect: 'manual',
      signal: AbortSignal.timeout(probeTimeout),
    });

    const latencyMs = Math.round(performance.now() - startedAt);

    if (res.ok) {
      const json = await res.json().catch(() => null);
      const parsed = validateModelHealthResponse(json, ctx.modality);
      if (!parsed.ok) {
        return {
          availability: 'INVALID_RESPONSE',
          checkedAt,
          latencyMs,
          httpStatus: res.status,
          healthUrlChecked: safeHealthUrl.toString(),
          reportedProvider: null,
          reportedVersion: null,
          message: `Health endpoint returned invalid schema: ${parsed.reason}`,
        };
      }
      return {
        availability: parsed.data.availability,
        checkedAt,
        latencyMs,
        httpStatus: res.status,
        healthUrlChecked: safeHealthUrl.toString(),
        reportedProvider: parsed.data.provider,
        reportedVersion: parsed.data.version,
        message: `Health check passed (${parsed.data.reportedStatus}).`,
      };
    }

    // If derived /health returned 404 or 405, check base endpoint reachability with HEAD
    if (!explicitHealth && (res.status === 404 || res.status === 405)) {
      const headRes = await fetchFn(safeBaseUrl.toString(), {
        method: 'HEAD',
        headers,
        redirect: 'manual',
        signal: AbortSignal.timeout(probeTimeout),
      });
      const headLatency = Math.round(performance.now() - startedAt);
      if (headRes.status < 500) {
        return {
          availability: 'DEGRADED',
          checkedAt,
          latencyMs: headLatency,
          httpStatus: headRes.status,
          healthUrlChecked: safeBaseUrl.toString(),
          reportedProvider: null,
          reportedVersion: null,
          message: `Inference URL reachable (HTTP ${headRes.status}), but standardized /health JSON contract was not found.`,
        };
      }
    }

    return {
      availability: 'UNAVAILABLE',
      checkedAt,
      latencyMs,
      httpStatus: res.status,
      healthUrlChecked: safeHealthUrl.toString(),
      reportedProvider: null,
      reportedVersion: null,
      message: `Health check failed with HTTP ${res.status}.`,
    };
  } catch (err) {
    const latencyMs = Math.round(performance.now() - startedAt);
    return {
      availability: isTimeoutError(err) ? 'TIMEOUT' : 'UNAVAILABLE',
      checkedAt,
      latencyMs,
      httpStatus: null,
      healthUrlChecked: safeHealthUrl.toString(),
      reportedProvider: null,
      reportedVersion: null,
      message: isTimeoutError(err)
        ? `Health probe timed out after ${probeTimeout} ms.`
        : err instanceof Error
          ? err.message
          : 'Unable to reach model endpoint.',
    };
  }
}
