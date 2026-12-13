import assert from 'node:assert/strict';
import test from 'node:test';
import {
  getModelRegistrySnapshot,
  probeAllModelsHealth,
} from '../server/config/modelRegistry.ts';
import type { AdapterTransportOptions } from '../server/engine/adapters/baseAdapter.ts';
import {
  inferAudioDeepfake,
} from '../server/engine/adapters/audioAdapter.ts';
import {
  inferAVSyncDeepfake,
} from '../server/engine/adapters/avSyncAdapter.ts';
import {
  inferVisualDeepfake,
} from '../server/engine/adapters/visualAdapter.ts';
import {
  validateAudioModelResponse,
  validateAVSyncModelResponse,
  validateModelHealthResponse,
  validateVisualModelResponse,
} from '../server/engine/contracts.ts';
import { runMultimodalDetectionPipeline } from '../server/engine/multimodalFusion.ts';
import {
  classifySupportedMediaUrl,
  assertSafePublicHttpUrl,
  validateMediaBuffer,
} from '../server/utils/security.ts';
import { generatePdfForensicReport } from '../server/services/pdfReportService.ts';
import {
  buildServerPdfReportPayload,
  normalizeServerDetectionResponse,
} from '../src/services/api.ts';

// Minimal valid 1x1 PNG binary buffer
const SAMPLE_PNG_BUFFER = Buffer.from(
  '89504e470d0a1a0a0000000d4948445200000001000000010802000000907753de0000000c49444154789c63606060000000040001f61738550000000049454e44ae426082',
  'hex'
);

// Minimal valid ISO-BMFF MP4 ftyp header buffer
const SAMPLE_MP4_BUFFER = Buffer.concat([
  Buffer.from([0x00, 0x00, 0x00, 0x18]),
  Buffer.from('ftypisom', 'ascii'),
  Buffer.from([0x00, 0x00, 0x02, 0x00]),
  Buffer.from('isomiso2mp41', 'ascii'),
]);

const passthroughValidator = async (raw: string): Promise<URL> => new URL(raw);

test('AV-Sync measurements survive API normalization without percentage conversion', () => {
  const result = normalizeServerDetectionResponse(
    {
      mediaType: 'video',
      avSyncScore: null,
      avSyncOffsetMs: -80,
      avSyncOffsetFrames: -2,
      avSyncConfidence: 6.42,
      avSyncDistance: 4.18,
      avSyncHasFace: true,
      avSyncTrackCount: 1,
      avSyncAdvisoryOnly: true,
      avSyncStatus: 'available',
      avSyncInterpretation: 'Audio delayed relative to video.',
    },
    { fileName: 'sample.mp4', mediaType: 'video' }
  );

  assert.equal(result.avSyncScore, null);
  assert.equal(result.avSyncOffsetMs, -80);
  assert.equal(result.avSyncOffsetFrames, -2);
  assert.equal(result.avSyncConfidence, 6.42);
  assert.equal(result.avSyncDistance, 4.18);
  assert.equal(result.avSyncHasFace, true);
  assert.equal(result.avSyncTrackCount, 1);
  assert.equal(result.avSyncAdvisoryOnly, true);
  assert.equal(result.avSyncStatus, 'available');
  assert.equal(result.avSyncInterpretation, 'Audio delayed relative to video.');

  const pdfPayload = buildServerPdfReportPayload(result);
  assert.equal(pdfPayload.avSyncOffsetMs, -80);
  assert.equal(pdfPayload.avSyncOffsetFrames, -2);
  assert.equal(pdfPayload.avSyncConfidence, 6.42);
  assert.equal(pdfPayload.avSyncDistance, 4.18);
  assert.equal(pdfPayload.avSyncHasFace, true);
  assert.equal(pdfPayload.avSyncTrackCount, 1);
  assert.equal(pdfPayload.avSyncStatus, 'available');
  assert.equal(pdfPayload.avSyncInterpretation, 'Audio delayed relative to video.');
});

test('URL analysis: public platform hosts are classified for yt-dlp extraction', () => {
  assert.equal(
    classifySupportedMediaUrl(new URL('https://www.youtube.com/watch?v=jNQXAC9IVRw')),
    'youtube'
  );
  assert.equal(
    classifySupportedMediaUrl(new URL('https://youtu.be/jNQXAC9IVRw')),
    'youtube'
  );
  assert.equal(
    classifySupportedMediaUrl(new URL('https://www.instagram.com/reel/example')),
    'instagram'
  );
  assert.equal(
    classifySupportedMediaUrl(new URL('https://example.com/clip.mp4')),
    'direct'
  );
});

test('Contracts: strict visual, audio, AV-Sync, and health response validation', () => {
  const visualOk = validateVisualModelResponse({
    visual_score: 0.785,
    score_scale: 'unit',
    model_version: 'resnet18-ffpp-v2.1',
    provider: 'DeepGuard PyTorch Lab',
    confidence: 0.91,
    faces_detected: [{ id: 'f1', label: 'Primary Face', confidence: 98, box: [10, 20, 120, 120] }],
    frame_predictions: [{ frame: 1, timestamp: 0.5, fake_score: 78.5 }],
    heatmap_url: 'https://cdn.example.com/gradcam/123.png',
  });
  assert.equal(visualOk.ok, true);
  if (visualOk.ok) {
    assert.equal(visualOk.data.visualScore, 78.5);
    assert.equal(visualOk.data.confidence, 91);
    assert.equal(visualOk.data.facesDetected.length, 1);
    assert.equal(visualOk.data.framePredictions[0].realScore, 21.5);
    assert.equal(visualOk.data.heatmapUrl, 'https://cdn.example.com/gradcam/123.png');
  }

  // Reject out-of-range, negative, NaN, and unsafe javascript: heatmap URLs
  assert.equal(validateVisualModelResponse({ visual_score: 120 }).ok, false);
  assert.equal(validateVisualModelResponse({ visual_score: -1 }).ok, false);
  assert.equal(validateVisualModelResponse({ visual_score: 2, score_scale: 'unit' }).ok, false);
  assert.equal(validateVisualModelResponse({ visual_score: '80' }).ok, false);

  const unsafeHeatmap = validateVisualModelResponse({
    visual_score: 42,
    score_scale: 'percent',
    heatmap_url: 'javascript:alert(1)',
  });
  assert.equal(unsafeHeatmap.ok, true);
  if (unsafeHeatmap.ok) {
    assert.equal(unsafeHeatmap.data.heatmapUrl, undefined);
  }

  const audioOk = validateAudioModelResponse({
    audio_score: 64.2,
    score_scale: 'percent',
    sample_rate_hz: 16000,
    model_version: 'melcnn-asvspoof-v1',
  });
  assert.equal(audioOk.ok, true);
  assert.equal(validateAudioModelResponse({ audio_score: 50, sample_rate_hz: -16000 }).ok, false);

  const avOk = validateAVSyncModelResponse({
    status: 'available',
    provider: 'local_syncnet',
    model_version: 'SyncNet pretrained v2',
    sync_offset_ms: -80,
    sync_offset_frames: -2,
    confidence: 6.42,
    distance: 4.18,
    has_face: true,
    track_count: 1,
    advisory_only: true,
    interpretation: 'Audio delayed relative to video.',
    av_sync_series: [{ time: 0.5, audio_energy: 0.72, lip_motion: 0.69 }],
  });
  assert.equal(avOk.ok, true);
  if (avOk.ok) {
    assert.equal(avOk.data.advisoryOnly, true);
    assert.equal(avOk.data.syncOffsetMs, -80);
    assert.equal(avOk.data.syncOffsetFrames, -2);
    assert.equal(avOk.data.hasFace, true);
    assert.equal(avOk.data.trackCount, 1);
  }
  assert.equal(validateAVSyncModelResponse({ sync_offset_ms: -40 }).ok, false);

  const healthOk = validateModelHealthResponse({
    status: 'ok',
    provider: 'PyTorch FastAPI',
    version: '1.4.0',
    ready: true,
  });
  assert.equal(healthOk.ok, true);
  assert.equal(validateModelHealthResponse({ status: 'banana' }).ok, false);

  const pythonSyncUnavail = validateModelHealthResponse(
    {
      status: 'ok',
      ready: true,
      service: 'DeepGuard AI Inference API',
      visual_model: 'ResNet18',
      audio_model: 'AudioCNN',
      syncnet_model: 'not_loaded',
    },
    'av_sync'
  );
  assert.equal(pythonSyncUnavail.ok, true);
  if (pythonSyncUnavail.ok) {
    assert.equal(pythonSyncUnavail.data.availability, 'UNAVAILABLE');
  }
});

test('Adapters: enforces SSRF blocking, unconfigured state, timeouts, malformed JSON, and Bearer auth', async () => {
  const mediaImg = validateMediaBuffer(SAMPLE_PNG_BUFFER, 'frame.png', 'image/png');
  const mediaMp4 = validateMediaBuffer(SAMPLE_MP4_BUFFER, 'clip.mp4', 'video/mp4');

  // 1. Unconfigured returns MODEL_NOT_CONFIGURED
  const unconf = await inferVisualDeepfake(SAMPLE_PNG_BUFFER, mediaImg, { endpointUrl: null });
  assert.equal(unconf.ok, false);
  if (!unconf.ok) {
    assert.equal(unconf.errorCode, 'MODEL_NOT_CONFIGURED');
    assert.equal(unconf.availability, 'UNCONFIGURED');
  }

  // 2. Real SSRF validator blocks loopback & IPv4-mapped IPv6 addresses
  const ssrfBlocked = await inferVisualDeepfake(SAMPLE_PNG_BUFFER, mediaImg, {
    endpointUrl: 'http://[::ffff:127.0.0.1]:8000/predict',
  });
  assert.equal(ssrfBlocked.ok, false);
  if (!ssrfBlocked.ok) {
    assert.equal(ssrfBlocked.errorCode, 'SSRF_BLOCKED');
  }

  // 3. Valid inference sends expected FormData + Bearer auth header
  let capturedAuth: string | null = null;
  let capturedModality: FormDataEntryValue | null = null;
  const okTransport: AdapterTransportOptions = {
    urlValidator: passthroughValidator,
    fetchImpl: async (_input, init) => {
      const headers = new Headers(init?.headers);
      capturedAuth = headers.get('Authorization');
      const bodyForm = init?.body as FormData;
      capturedModality = bodyForm.get('modality');
      return new Response(
        JSON.stringify({
          visual_score: 88.4,
          score_scale: 'percent',
          model_version: 'resnet18-v3',
          provider: 'Test Inference Host',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    },
  };

  const validCall = await inferVisualDeepfake(SAMPLE_PNG_BUFFER, mediaImg, {
    endpointUrl: 'https://models.example.test/api/infer/visual',
    apiKey: 'secret-token-value',
    transport: okTransport,
  });
  assert.equal(validCall.ok, true);
  assert.equal(capturedAuth, 'Bearer secret-token-value');
  assert.equal(capturedModality, 'image');
  if (validCall.ok) {
    assert.equal(validCall.data.visualScore, 88.4);
  }

  // 4. Timeout handling
  const timeoutTransport: AdapterTransportOptions = {
    urlValidator: passthroughValidator,
    fetchImpl: async () => {
      const err = new Error('The operation was aborted due to timeout');
      err.name = 'TimeoutError';
      throw err;
    },
  };
  const timedOut = await inferAudioDeepfake(SAMPLE_MP4_BUFFER, mediaMp4, {
    endpointUrl: 'https://models.example.test/api/infer/audio',
    timeoutMs: 2500,
    transport: timeoutTransport,
  });
  assert.equal(timedOut.ok, false);
  if (!timedOut.ok) {
    assert.equal(timedOut.errorCode, 'TIMEOUT');
    assert.equal(timedOut.availability, 'TIMEOUT');
  }

  // 5. Malformed non-JSON or out-of-range payload rejected safely
  const invalidTransport: AdapterTransportOptions = {
    urlValidator: passthroughValidator,
    fetchImpl: async () =>
      new Response(JSON.stringify({ av_sync_score: 999 }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
  };
  const invalidRes = await inferAVSyncDeepfake(SAMPLE_MP4_BUFFER, mediaMp4, {
    endpointUrl: 'https://models.example.test/api/infer/av-sync',
    transport: invalidTransport,
  });
  assert.equal(invalidRes.ok, false);
  if (!invalidRes.ok) {
    assert.equal(invalidRes.errorCode, 'INVALID_RESPONSE');
    assert.equal(invalidRes.availability, 'INVALID_RESPONSE');
  }
});

test('Registry Health Monitoring: probes independent endpoints and reports partial/full status', async () => {
  const snapshot = await probeAllModelsHealth(
    {
      visualEndpointUrl: 'https://visual.example.test/api/infer/visual',
      audioEndpointUrl: 'https://audio.example.test/api/infer/audio',
      avSyncEndpointUrl: null,
    },
    {
      urlValidator: passthroughValidator,
      fetchImpl: async (input) => {
        const url = String(input);
        if (url.includes('visual.example.test')) {
          return new Response(
            JSON.stringify({
              status: 'ok',
              provider: 'DeepGuard PyTorch Cluster',
              version: 'resnet18-2.0.4',
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        return new Response('Service Unavailable', { status: 503 });
      },
    }
  );

  assert.equal(snapshot.overallStatus, 'PARTIAL_MODEL_COVERAGE');
  assert.equal(snapshot.models.visual.availability, 'AVAILABLE');
  assert.equal(snapshot.models.visual.provider, 'DeepGuard PyTorch Cluster');
  assert.equal(snapshot.models.visual.version, 'resnet18-2.0.4');
  assert.equal(snapshot.models.audio.availability, 'UNAVAILABLE');
  assert.equal(snapshot.models.av_sync.availability, 'UNCONFIGURED');
});

test('Fusion Pipeline: zero fabrication on unavailable/unconfigured models, clear partial modality reporting, and full fusion', async () => {
  const mediaMp4 = validateMediaBuffer(SAMPLE_MP4_BUFFER, 'sample.mp4', 'video/mp4');

  // Case A: All unconfigured -> MODEL_NOT_CONFIGURED, null scores
  const emptyRegistry = getModelRegistrySnapshot();
  const reportUnconf = await runMultimodalDetectionPipeline({
    buffer: SAMPLE_MP4_BUFFER,
    fileName: 'sample.mp4',
    media: mediaMp4,
    modalityMode: 'video',
    registry: emptyRegistry,
  });
  assert.equal(reportUnconf.classification, 'MODEL_NOT_CONFIGURED');
  assert.equal(reportUnconf.isManipulated, false);
  assert.equal(reportUnconf.realProbability, null);
  assert.equal(reportUnconf.fakeProbability, null);
  assert.equal(reportUnconf.confidence, null);
  assert.equal(reportUnconf.unavailableModalities.length, 2);

  // Case B: Configured endpoints all unreachable/malformed -> STILL MODEL_NOT_CONFIGURED, null scores
  const brokenRegistry = getModelRegistrySnapshot({
    visualEndpointUrl: 'https://v.example.test/infer',
    audioEndpointUrl: 'https://a.example.test/infer',
    avSyncEndpointUrl: 'https://s.example.test/infer',
  });
  const reportBroken = await runMultimodalDetectionPipeline({
    buffer: SAMPLE_MP4_BUFFER,
    fileName: 'sample.mp4',
    media: mediaMp4,
    modalityMode: 'video',
    registry: brokenRegistry,
    transport: {
      urlValidator: passthroughValidator,
      fetchImpl: async () => new Response('not-json', { status: 200 }),
    },
  });
  assert.equal(reportBroken.classification, 'MODEL_NOT_CONFIGURED');
  assert.equal(reportBroken.fakeProbability, null);
  assert.equal(reportBroken.realProbability, null);
  assert.equal(
    reportBroken.unavailableModalities.every((m) => m.status === 'INVALID_RESPONSE'),
    true
  );

  // Case C: Partial coverage (Visual AVAILABLE = 82, Audio TIMEOUT, AV-Sync UNCONFIGURED)
  const partialRegistry = getModelRegistrySnapshot({
    visualEndpointUrl: 'https://v.example.test/infer',
    audioEndpointUrl: 'https://a.example.test/infer',
    avSyncEndpointUrl: null,
  });
  const reportPartial = await runMultimodalDetectionPipeline({
    buffer: SAMPLE_MP4_BUFFER,
    fileName: 'sample.mp4',
    media: mediaMp4,
    modalityMode: 'video',
    registry: partialRegistry,
    geminiContext: {
      used: true,
      model: 'gemini-4-hydrogen',
      summary: 'Qualitative scene notes only.',
      disclaimer: 'Not a deepfake detector.',
    },
    transport: {
      urlValidator: passthroughValidator,
      fetchImpl: async (input) => {
        if (String(input).includes('v.example.test')) {
          return new Response(
            JSON.stringify({
              visual_score: 82,
              score_scale: 'percent',
              model_version: 'resnet18-1.0',
              faces_detected: [{ id: 'face-1', confidence: 99, box: [5, 5, 50, 50] }],
              frame_predictions: [{ frame: 0, fake_score: 82 }],
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        const err = new Error('Request timed out');
        err.name = 'TimeoutError';
        throw err;
      },
    },
  });
  assert.equal(reportPartial.modelStatus, 'PARTIAL_MODEL_COVERAGE');
  assert.equal(reportPartial.classification, 'Potentially Manipulated');
  assert.equal(reportPartial.visualScore, 82);
  assert.equal(reportPartial.audioScore, null);
  assert.equal(reportPartial.avSyncScore, null);
  assert.equal(reportPartial.fakeProbability, 82);
  assert.equal(reportPartial.realProbability, 18);
  assert.equal(reportPartial.unavailableModalities.length, 1);
  assert.deepEqual(
    reportPartial.unavailableModalities.map((u) => [u.modality, u.status]),
    [['audio', 'TIMEOUT']]
  );
  assert.equal(reportPartial.detectedFaces?.length, 1);
  assert.equal(reportPartial.geminiContext?.summary, 'Qualitative scene notes only.');

  // Case D: Full multimodal fusion (Visual=80, Audio=60; SyncNet is advisory only -> (80*0.45 + 60*0.35)/(0.45+0.35) = 71.25)
  const fullRegistry = getModelRegistrySnapshot({
    visualEndpointUrl: 'https://v.example.test/infer',
    audioEndpointUrl: 'https://a.example.test/infer',
    avSyncEndpointUrl: 'https://s.example.test/infer',
  });
  const reportFull = await runMultimodalDetectionPipeline({
    buffer: SAMPLE_MP4_BUFFER,
    fileName: 'sample.mp4',
    media: mediaMp4,
    modalityMode: 'multimodal',
    registry: fullRegistry,
    transport: {
      urlValidator: passthroughValidator,
      fetchImpl: async (input) => {
        const u = String(input);
        if (u.includes('v.example.test')) {
          return new Response(
            JSON.stringify({
              visual_score: 80,
              score_scale: 'percent',
              model_version: 'resnet18-deepguard-v1',
              provider: 'DeepGuard AI',
              heatmap_url: 'https://cdn.example.test/heatmap.png',
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        if (u.includes('a.example.test')) {
          return new Response(
            JSON.stringify({
              audio_score: 60,
              score_scale: 'percent',
              model_version: 'audio-cnn-deepguard-v1',
              provider: 'DeepGuard AI',
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        return new Response(
          JSON.stringify({
            status: 'available',
            provider: 'local_syncnet',
            model_version: 'SyncNet pretrained v2',
            sync_offset_ms: -80,
            sync_offset_frames: -2,
            confidence: 5.5,
            distance: 4.2,
            has_face: true,
            track_count: 1,
            advisory_only: true,
            interpretation: 'Audio delayed relative to video.',
            av_sync_series: [{ time: 1.0, audio_energy: 0.5, lip_motion: 0.4 }],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      },
    },
  });
  assert.equal(reportFull.modelStatus, 'VALIDATED_MODEL_ACTIVE');
  assert.equal(reportFull.fakeProbability, 71.25);
  assert.equal(reportFull.realProbability, 28.75);
  assert.equal(reportFull.avSyncScore, null);
  assert.equal(reportFull.avSyncOffsetMs, -80);
  assert.equal(reportFull.avSyncOffsetFrames, -2);
  assert.equal(reportFull.avSyncHasFace, true);
  assert.equal(reportFull.avSyncTrackCount, 1);
  assert.equal(reportFull.avSyncAdvisoryOnly, true);
  assert.equal(reportFull.classification, 'Potentially Manipulated');
  assert.equal(reportFull.unavailableModalities.length, 0);
  assert.equal(reportFull.heatmapUrl, 'https://cdn.example.test/heatmap.png');
  assert.equal(reportFull.avSyncSeries?.length, 1);
});

test('URL Classification & SSRF + PDF Report generation with advisory AV-Sync metadata', async () => {
  assert.equal(classifySupportedMediaUrl(new URL('https://www.youtube.com/watch?v=dQw4w9WgXcQ')), 'youtube');
  assert.equal(classifySupportedMediaUrl(new URL('https://youtu.be/dQw4w9WgXcQ')), 'youtube');
  assert.equal(classifySupportedMediaUrl(new URL('https://www.instagram.com/reel/abc123/')), 'instagram');
  assert.equal(classifySupportedMediaUrl(new URL('https://www.facebook.com/watch/?v=123')), 'facebook');
  assert.equal(classifySupportedMediaUrl(new URL('https://cdn.example.com/video.mp4')), 'direct');

  await assert.rejects(() => assertSafePublicHttpUrl('http://127.0.0.1:8001/predict/visual'));
  await assert.rejects(() => assertSafePublicHttpUrl('http://169.254.169.254/latest/meta-data/'));
  await assert.rejects(() => assertSafePublicHttpUrl('http://[::ffff:127.0.0.1]/clip.mp4'));

  const pdfBuffer = await generatePdfForensicReport({
    id: 'DG-TEST-PDF',
    fileName: 'sample.mp4',
    mediaType: 'video',
    modelStatus: 'VALIDATED_MODEL_ACTIVE',
    classification: 'Likely Real',
    realProbability: 92.4,
    fakeProbability: 7.6,
    confidence: 92.4,
    visualScore: 6.2,
    audioScore: 9.4,
    avSyncScore: null,
    avSyncOffsetMs: -40,
    avSyncOffsetFrames: -1,
    avSyncConfidence: 7.12,
    avSyncDistance: 3.45,
    avSyncHasFace: true,
    avSyncTrackCount: 1,
    avSyncAdvisoryOnly: true,
    avSyncStatus: 'available',
    avSyncInterpretation: 'Audio delayed relative to video.',
    avSyncModelVersion: 'SyncNet pretrained v2',
    avSyncProvider: 'local_syncnet',
    visualModelVersion: 'resnet18-deepguard-v1',
    visualProvider: 'DeepGuard AI',
    audioModelVersion: 'audio-cnn-deepguard-v1',
    audioProvider: 'DeepGuard AI',
    explanation: 'Verified test report.',
    timestamp: new Date().toISOString(),
  });
  assert.equal(pdfBuffer.subarray(0, 5).toString('ascii'), '%PDF-');
});
