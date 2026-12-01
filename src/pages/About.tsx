import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AudioWaveform,
  CheckCircle2,
  Cpu,
  Eye,
  Layers,
  Loader2,
  RefreshCw,
  Save,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { useFirebase } from '../context/FirebaseContext';
import {
  checkBackendHealth,
  probeModelRegistryHealth,
  validateModelEndpoint,
} from '../services/api';
import type {
  BackendHealthStatus,
  DetectionModelDescriptor,
  ModelAvailabilityStatus,
  ModelRegistrySnapshot,
  PageRoute,
  ToastMessage,
} from '../types/detection';
import { formatTimestamp } from '../utils/formatters';

interface AboutProps {
  backendHealth: BackendHealthStatus | null;
  onNavigate: (route: PageRoute) => void;
  onOpenAuthModal: () => void;
  onToast: (toast: Omit<ToastMessage, 'id'>) => void;
}

function getAvailabilityBadgeClass(availability?: ModelAvailabilityStatus): string {
  switch (availability) {
    case 'AVAILABLE':
      return 'border-[#10B981]/40 bg-[#10B981]/10 text-[#10B981]';
    case 'DEGRADED':
    case 'UNVERIFIED':
      return 'border-[#F59E0B]/40 bg-[#F59E0B]/10 text-[#F59E0B]';
    case 'UNAVAILABLE':
    case 'TIMEOUT':
    case 'INVALID_RESPONSE':
      return 'border-[#EF4444]/40 bg-[#EF4444]/10 text-[#EF4444]';
    default:
      return 'border-slate-700 bg-[#080D18] text-[#94A3B8]';
  }
}

export function About({
  backendHealth,
  onNavigate,
  onOpenAuthModal,
  onToast,
}: AboutProps) {
  const { authUser, workspaceSettings, saveWorkspaceSettings, getIdToken } = useFirebase();

  const [visualUrl, setVisualUrl] = useState(workspaceSettings.visualEndpointUrl || '');
  const [audioUrl, setAudioUrl] = useState(workspaceSettings.audioEndpointUrl || '');
  const [avSyncUrl, setAvSyncUrl] = useState(workspaceSettings.avSyncEndpointUrl || '');
  const [geminiEnabled, setGeminiEnabled] = useState(workspaceSettings.geminiContextEnabled);
  const [saving, setSaving] = useState(false);
  const [probing, setProbing] = useState(false);
  const [liveRegistry, setLiveRegistry] = useState<ModelRegistrySnapshot | null>(null);
  const [publicHealthProbe, setPublicHealthProbe] = useState<BackendHealthStatus | null>(null);

  useEffect(() => {
    setVisualUrl(workspaceSettings.visualEndpointUrl || '');
    setAudioUrl(workspaceSettings.audioEndpointUrl || '');
    setAvSyncUrl(workspaceSettings.avSyncEndpointUrl || '');
    setGeminiEnabled(workspaceSettings.geminiContextEnabled);
  }, [workspaceSettings]);

  const handleProbeConnections = useCallback(
    async (silent = false) => {
      setProbing(true);
      try {
        const token = authUser ? await getIdToken() : null;
        if (token) {
          const snapshot = await probeModelRegistryHealth(token, {
            visualEndpointUrl: visualUrl.trim() || undefined,
            audioEndpointUrl: audioUrl.trim() || undefined,
            avSyncEndpointUrl: avSyncUrl.trim() || undefined,
          });
          setLiveRegistry(snapshot);
          if (!silent) {
            onToast({
              type: 'info',
              title: 'Model Health Probe Complete',
              description: `Overall status: ${snapshot.overallStatus}`,
            });
          }
        } else {
          const health = await checkBackendHealth(true);
          setPublicHealthProbe(health);
          if (!silent) {
            onToast({
              type: 'info',
              title: 'Server Model Snapshot Refreshed',
              description: `Server default status: ${health.modelStatus || 'MODEL_NOT_CONFIGURED'}`,
            });
          }
        }
      } catch (err) {
        if (!silent) {
          onToast({
            type: 'error',
            title: 'Health Probe Failed',
            description: err instanceof Error ? err.message : 'Unable to probe model endpoints.',
          });
        }
      } finally {
        setProbing(false);
      }
    },
    [authUser, getIdToken, visualUrl, audioUrl, avSyncUrl, onToast]
  );

  useEffect(() => {
    void handleProbeConnections(true);
  }, [authUser?.uid]);

  const handleSaveRegistry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authUser) {
      onOpenAuthModal();
      return;
    }

    setSaving(true);
    try {
      const token = await getIdToken();
      const checks: Array<{ modality: 'visual' | 'audio' | 'av_sync'; url: string }> = [
        { modality: 'visual', url: visualUrl.trim() },
        { modality: 'audio', url: audioUrl.trim() },
        { modality: 'av_sync', url: avSyncUrl.trim() },
      ];
      for (const item of checks) {
        if (item.url && token) {
          const check = await validateModelEndpoint(item.url, token, item.modality);
          if (!check.valid) {
            throw new Error(check.detail || `Endpoint "${item.url}" failed security validation.`);
          }
        }
      }

      await saveWorkspaceSettings({
        visualEndpointUrl: visualUrl.trim(),
        audioEndpointUrl: audioUrl.trim(),
        avSyncEndpointUrl: avSyncUrl.trim(),
        geminiContextEnabled: geminiEnabled,
      });

      await handleProbeConnections(true);

      onToast({
        type: 'success',
        title: 'Model Registry Updated',
        description: 'Workspace configuration saved to Cloud Firestore and health-checked.',
      });
    } catch (err) {
      onToast({
        type: 'error',
        title: 'Configuration Error',
        description: err instanceof Error ? err.message : 'Unable to save settings.',
      });
    } finally {
      setSaving(false);
    }
  };

  const activeHealth = publicHealthProbe || backendHealth;

  const fallbackModels: Record<'visual' | 'audio' | 'av_sync', DetectionModelDescriptor> = {
    visual: {
      key: 'visual',
      displayName: 'Visual Deepfake Classifier',
      architecture: 'ResNet18 / Vision Forensic Backbone',
      expectedInput: 'RGB facial crops & sampled video keyframes',
      status: visualUrl.trim()
        ? 'CONFIGURED'
        : activeHealth?.modelDetails?.visual?.configurationStatus || 'MODEL_NOT_CONFIGURED',
      configurationStatus: visualUrl.trim()
        ? 'CONFIGURED'
        : activeHealth?.modelDetails?.visual?.configurationStatus || 'MODEL_NOT_CONFIGURED',
      availability: visualUrl.trim()
        ? 'UNVERIFIED'
        : activeHealth?.modelDetails?.visual?.availability || 'UNCONFIGURED',
      provider: activeHealth?.modelDetails?.visual?.provider || 'Unconfigured',
      version: activeHealth?.modelDetails?.visual?.version ?? null,
      configuredEndpoint: visualUrl.trim() || null,
      lastCheckedAt:
        activeHealth?.modelDetails?.visual?.lastCheckedAt || activeHealth?.checkedAt || '',
      notes: 'ResNet18 spatial/temporal visual manipulation classifier.',
    },
    audio: {
      key: 'audio',
      displayName: 'Acoustic Spoofing Classifier',
      architecture: 'CNN + Mel Spectrogram / MFCC Extractor',
      expectedInput: '16kHz PCM / WAV / MP3 acoustic waveform',
      status: audioUrl.trim()
        ? 'CONFIGURED'
        : activeHealth?.modelDetails?.audio?.configurationStatus || 'MODEL_NOT_CONFIGURED',
      configurationStatus: audioUrl.trim()
        ? 'CONFIGURED'
        : activeHealth?.modelDetails?.audio?.configurationStatus || 'MODEL_NOT_CONFIGURED',
      availability: audioUrl.trim()
        ? 'UNVERIFIED'
        : activeHealth?.modelDetails?.audio?.availability || 'UNCONFIGURED',
      provider: activeHealth?.modelDetails?.audio?.provider || 'Unconfigured',
      version: activeHealth?.modelDetails?.audio?.version ?? null,
      configuredEndpoint: audioUrl.trim() || null,
      lastCheckedAt:
        activeHealth?.modelDetails?.audio?.lastCheckedAt || activeHealth?.checkedAt || '',
      notes: 'Acoustic spoofing and neural vocoder artifact classifier.',
    },
    av_sync: {
      key: 'av_sync',
      displayName: 'Audio-Visual Synchronization Model',
      architecture: 'Cross-Modal Lip-Motion & Phoneme Correlator',
      expectedInput: 'Paired facial mouth-ROI track + extracted audio track',
      status: avSyncUrl.trim()
        ? 'CONFIGURED'
        : activeHealth?.modelDetails?.av_sync?.configurationStatus || 'MODEL_NOT_CONFIGURED',
      configurationStatus: avSyncUrl.trim()
        ? 'CONFIGURED'
        : activeHealth?.modelDetails?.av_sync?.configurationStatus || 'MODEL_NOT_CONFIGURED',
      availability: avSyncUrl.trim()
        ? 'UNVERIFIED'
        : activeHealth?.modelDetails?.av_sync?.availability || 'UNCONFIGURED',
      provider: activeHealth?.modelDetails?.av_sync?.provider || 'Unconfigured',
      version: activeHealth?.modelDetails?.av_sync?.version ?? null,
      configuredEndpoint: avSyncUrl.trim() || null,
      lastCheckedAt:
        activeHealth?.modelDetails?.av_sync?.lastCheckedAt || activeHealth?.checkedAt || '',
      notes: 'Lip movement to acoustic phoneme synchronization detector.',
    },
  };

  const registryModels = liveRegistry?.models ?? fallbackModels;
  const overallRegistryStatus =
    liveRegistry?.overallStatus ?? activeHealth?.modelStatus ?? 'MODEL_NOT_CONFIGURED';

  const modelCards: Array<{
    key: 'visual' | 'audio' | 'av_sync';
    icon: typeof Eye;
    descriptor: DetectionModelDescriptor;
  }> = [
    { key: 'visual', icon: Eye, descriptor: registryModels.visual },
    { key: 'audio', icon: AudioWaveform, descriptor: registryModels.audio },
    { key: 'av_sync', icon: Activity, descriptor: registryModels.av_sync },
  ];

  return (
    <div className="space-y-8 max-w-5xl">
      <div className="border-b border-slate-800 pb-6">
        <p className="text-xs font-medium text-[#34D399]">
          Architecture &amp; Model Registry Configuration
        </p>
        <h1 className="mt-2 font-display text-3xl font-bold text-[#F8FAFC] text-balance">
          About DeepGuard AI
        </h1>
        <p className="mt-3 text-base leading-relaxed text-[#94A3B8]">
          DeepGuard AI is a modular media verification platform built with Node.js, React,
          Firebase Authentication, Cloud Firestore, and optional server-side Gemini contextual
          inspection. Validated deepfake detection models plug cleanly into independent inference
          adapters tracked below.
        </p>
      </div>

      {/* Live Model Registry & Connection Status Monitor */}
      <section className="rounded-xl border border-slate-800 bg-[#141F30] p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
          <div className="flex items-center gap-2.5">
            <Cpu className="h-5 w-5 text-[#10B981]" />
            <div>
              <h2 className="text-lg font-semibold text-[#F8FAFC]">
                Live Model Availability &amp; Health Status
              </h2>
              <p className="text-xs text-[#94A3B8]">
                Real-time adapter monitoring for visual, audio, and audio-visual synchronization
                models.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <span
              className={`rounded-md border px-2.5 py-1 font-mono text-xs ${
                overallRegistryStatus === 'VALIDATED_MODEL_ACTIVE'
                  ? 'border-[#10B981]/40 bg-[#10B981]/10 text-[#10B981]'
                  : 'border-[#F59E0B]/40 bg-[#F59E0B]/10 text-[#F59E0B]'
              }`}
            >
              {overallRegistryStatus}
            </span>

            <button
              type="button"
              disabled={probing}
              onClick={() => void handleProbeConnections(false)}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-700 bg-[#101827] px-3 py-1.5 text-xs font-medium text-[#F8FAFC] transition-colors hover:bg-slate-800 disabled:opacity-60"
            >
              {probing ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[#10B981]" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5 text-[#10B981]" />
              )}
              Check Connections
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {modelCards.map(({ key, icon: Icon, descriptor }) => (
            <div
              key={key}
              className="rounded-lg border border-slate-800 bg-[#101827] p-4 flex flex-col justify-between gap-3"
            >
              <div className="space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Icon className="h-4 w-4 text-[#10B981] shrink-0" />
                    <span className="text-xs font-semibold text-[#F8FAFC]">
                      {descriptor.displayName}
                    </span>
                  </div>
                  <span
                    className={`rounded border px-2 py-0.5 font-mono text-[10px] shrink-0 ${getAvailabilityBadgeClass(
                      descriptor.availability
                    )}`}
                  >
                    {descriptor.availability || 'UNCONFIGURED'}
                  </span>
                </div>

                <dl className="space-y-1.5 text-[11px]">
                  <div className="flex justify-between gap-2">
                    <dt className="text-[#94A3B8]">Config Status</dt>
                    <dd className="font-mono text-[#F8FAFC]">
                      {descriptor.configurationStatus || descriptor.status}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-[#94A3B8]">Provider</dt>
                    <dd className="text-[#F8FAFC] text-right truncate max-w-[150px]">
                      {descriptor.provider || 'Unconfigured'}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-[#94A3B8]">Version</dt>
                    <dd className="font-mono text-[#F8FAFC]">
                      {descriptor.version || 'Not reported'}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-[#94A3B8]">Architecture</dt>
                    <dd className="text-[#94A3B8] text-right truncate max-w-[160px]">
                      {descriptor.architecture}
                    </dd>
                  </div>
                  {descriptor.healthCheck?.latencyMs !== null &&
                    descriptor.healthCheck?.latencyMs !== undefined && (
                      <div className="flex justify-between gap-2">
                        <dt className="text-[#94A3B8]">Probe Latency</dt>
                        <dd className="font-mono text-[#34D399]">
                          {descriptor.healthCheck.latencyMs} ms
                        </dd>
                      </div>
                    )}
                </dl>
              </div>

              <div className="border-t border-slate-800/80 pt-2.5 space-y-1">
                <p className="text-[11px] leading-relaxed text-[#94A3B8]">
                  {descriptor.healthCheck?.message || descriptor.notes}
                </p>
                {descriptor.lastCheckedAt && (
                  <p className="font-mono text-[10px] text-slate-500">
                    Checked: {formatTimestamp(descriptor.lastCheckedAt)}
                  </p>
                )}
              </div>
            </div>
          ))}
        </div>

        {/* Non-diagnostic Gemini Contextual Engine Separation Row */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-800 bg-[#080D18] px-4 py-3 text-xs">
          <div className="flex items-center gap-2 text-[#94A3B8]">
            <Sparkles className="h-4 w-4 text-[#34D399] shrink-0" />
            <span>
              <strong className="text-[#F8FAFC]">Gemini Contextual Inspection</strong> (
              {liveRegistry?.geminiModelId || 'gemini-4-hydrogen'}): Non-diagnostic qualitative
              reviewer helper — strictly separated from validated deepfake probabilities.
            </span>
          </div>
          <span
            className={`font-mono text-[11px] ${
              activeHealth?.geminiContextAvailable ? 'text-[#10B981]' : 'text-[#F59E0B]'
            }`}
          >
            {activeHealth?.geminiContextAvailable ? 'CONTEXT_ENGINE_READY' : 'KEY_NOT_DETECTED'}
          </span>
        </div>
      </section>

      {/* Workspace Endpoint Overrides (Firestore) */}
      <section className="rounded-xl border border-slate-800 bg-[#141F30] p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
          <div>
            <h2 className="text-lg font-semibold text-[#F8FAFC]">
              Workspace Inference Endpoints
            </h2>
            <p className="text-xs text-[#94A3B8]">
              Connect validated pretrained PyTorch/FastAPI deepfake inference endpoints (HTTPS).
              Leave blank to report MODEL_NOT_CONFIGURED honestly.
            </p>
          </div>
        </div>

        <form onSubmit={(e) => void handleSaveRegistry(e)} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="rounded-lg border border-slate-800 bg-[#101827] p-4 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[#F8FAFC] flex items-center gap-1.5">
                  <Eye className="h-3.5 w-3.5 text-[#10B981]" />
                  Visual Endpoint
                </span>
                <span
                  className={`font-mono text-[11px] ${
                    visualUrl.trim() ? 'text-[#10B981]' : 'text-[#F59E0B]'
                  }`}
                >
                  {visualUrl.trim() ? 'OVERRIDE_SET' : 'SERVER_DEFAULT'}
                </span>
              </div>
              <p className="text-[11px] text-[#94A3B8]">ResNet18 / Vision Backbone URL</p>
              <input
                type="url"
                value={visualUrl}
                onChange={(e) => setVisualUrl(e.target.value)}
                placeholder="https://inference.example.com/api/infer/visual"
                className="w-full min-h-[38px] rounded-lg border border-slate-700 bg-[#080D18] px-3 text-xs text-[#F8FAFC] placeholder:text-slate-600 focus:border-[#10B981] focus:outline-none"
              />
            </div>

            <div className="rounded-lg border border-slate-800 bg-[#101827] p-4 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[#F8FAFC] flex items-center gap-1.5">
                  <AudioWaveform className="h-3.5 w-3.5 text-[#10B981]" />
                  Audio Endpoint
                </span>
                <span
                  className={`font-mono text-[11px] ${
                    audioUrl.trim() ? 'text-[#10B981]' : 'text-[#F59E0B]'
                  }`}
                >
                  {audioUrl.trim() ? 'OVERRIDE_SET' : 'SERVER_DEFAULT'}
                </span>
              </div>
              <p className="text-[11px] text-[#94A3B8]">CNN Mel-Spectrogram Endpoint URL</p>
              <input
                type="url"
                value={audioUrl}
                onChange={(e) => setAudioUrl(e.target.value)}
                placeholder="https://inference.example.com/api/infer/audio"
                className="w-full min-h-[38px] rounded-lg border border-slate-700 bg-[#080D18] px-3 text-xs text-[#F8FAFC] placeholder:text-slate-600 focus:border-[#10B981] focus:outline-none"
              />
            </div>

            <div className="rounded-lg border border-slate-800 bg-[#101827] p-4 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[#F8FAFC] flex items-center gap-1.5">
                  <Activity className="h-3.5 w-3.5 text-[#10B981]" />
                  AV-Sync Endpoint
                </span>
                <span
                  className={`font-mono text-[11px] ${
                    avSyncUrl.trim() ? 'text-[#10B981]' : 'text-[#F59E0B]'
                  }`}
                >
                  {avSyncUrl.trim() ? 'OVERRIDE_SET' : 'SERVER_DEFAULT'}
                </span>
              </div>
              <p className="text-[11px] text-[#94A3B8]">Lip-Motion Synchronization URL</p>
              <input
                type="url"
                value={avSyncUrl}
                onChange={(e) => setAvSyncUrl(e.target.value)}
                placeholder="https://inference.example.com/api/infer/av-sync"
                className="w-full min-h-[38px] rounded-lg border border-slate-700 bg-[#080D18] px-3 text-xs text-[#F8FAFC] placeholder:text-slate-600 focus:border-[#10B981] focus:outline-none"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-slate-800 bg-[#101827] px-4 py-3">
            <label className="flex items-center gap-2.5 text-xs text-[#F8FAFC] cursor-pointer">
              <input
                type="checkbox"
                checked={geminiEnabled}
                onChange={(e) => setGeminiEnabled(e.target.checked)}
                className="h-4 w-4 accent-[#10B981]"
              />
              <span>
                Enable Gemini Contextual Media Inspection by default (
                {activeHealth?.geminiContextAvailable
                  ? 'Server GEMINI_API_KEY Active'
                  : 'GEMINI_API_KEY Not Detected'}
                )
              </span>
            </label>

            <button
              type="submit"
              disabled={saving}
              className="inline-flex min-h-[38px] items-center gap-2 rounded-lg bg-[#10B981] px-4 py-2 text-xs font-semibold text-[#080D18] hover:bg-[#34D399] disabled:opacity-60"
            >
              {saving ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Save className="h-3.5 w-3.5" />
              )}
              Save to Firestore Settings
            </button>
          </div>
        </form>
      </section>

      {/* Scientific Honesty & Architecture */}
      <section className="rounded-xl border border-slate-800 bg-[#141F30] p-6 space-y-3">
        <div className="flex items-center gap-2.5">
          <ShieldCheck className="h-5 w-5 text-[#10B981]" />
          <h2 className="text-lg font-semibold text-[#F8FAFC]">
            Scientific Integrity &amp; Non-Fabrication Guarantee
          </h2>
        </div>
        <ul className="space-y-2 text-sm leading-relaxed text-[#94A3B8] list-disc pl-5">
          <li>
            DeepGuard AI never simulates trained model weights or generates fabricated real/fake
            scores when validated detectors are unavailable.
          </li>
          <li>
            Every external inference response undergoes strict runtime schema and finite-range
            validation before entering multimodal fusion; timeouts or malformed payloads are safely
            excluded and reported per modality.
          </li>
          <li>
            General-purpose Gemini multimodal inspection provides qualitative observations for human
            reviewers only and is never presented as a scientifically validated deepfake detector.
          </li>
          <li>
            All uploads undergo strict magic-byte validation, SHA-256 hashing, and SSRF protection
            on public URL fetches and model endpoints.
          </li>
        </ul>
      </section>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <section className="rounded-xl border border-slate-800 bg-[#141F30] p-6 space-y-3">
          <div className="flex items-center gap-2">
            <Layers className="h-5 w-5 text-[#10B981]" />
            <h2 className="text-base font-semibold text-[#F8FAFC]">Cloud Firestore Collections</h2>
          </div>
          <ul className="space-y-1.5 text-xs text-[#94A3B8]">
            <li className="flex items-center gap-2">
              <CheckCircle2 className="h-3.5 w-3.5 text-[#10B981]" />
              <span className="font-mono text-[#F8FAFC]">/users/{'{userId}'}</span> — Verified analyst profiles
            </li>
            <li className="flex items-center gap-2">
              <CheckCircle2 className="h-3.5 w-3.5 text-[#10B981]" />
              <span className="font-mono text-[#F8FAFC]">/analyses/{'{analysisId}'}</span> — Owner-isolated verification records
            </li>
            <li className="flex items-center gap-2">
              <CheckCircle2 className="h-3.5 w-3.5 text-[#10B981]" />
              <span className="font-mono text-[#F8FAFC]">/reports/{'{reportId}'}</span> — Exported forensic report audit trail
            </li>
            <li className="flex items-center gap-2">
              <CheckCircle2 className="h-3.5 w-3.5 text-[#10B981]" />
              <span className="font-mono text-[#F8FAFC]">/settings/{'{settingId}'}</span> — Model Registry &amp; workspace configuration
            </li>
          </ul>
        </section>

        <section className="rounded-xl border border-slate-800 bg-[#141F30] p-6 flex flex-col justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-[#F8FAFC]">Ready to Inspect Media?</h2>
            <p className="mt-1.5 text-xs leading-relaxed text-[#94A3B8]">
              Upload video, image, or audio media, inspect public URLs, or preview the planned
              Content Safety &amp; Reporting module.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => onNavigate('detection')}
              className="min-h-[40px] rounded-lg bg-[#10B981] px-4 py-2 text-xs font-semibold text-[#080D18] hover:bg-[#34D399]"
            >
              Launch Media Detection
            </button>
            <button
              type="button"
              onClick={() => onNavigate('content-safety')}
              className="min-h-[40px] rounded-lg border border-slate-700 bg-[#101827] px-4 py-2 text-xs font-medium text-[#F8FAFC] hover:bg-slate-800"
            >
              Content Safety Module
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
