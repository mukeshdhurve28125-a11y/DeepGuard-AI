import { useEffect, useRef, useState } from 'react';
import {
  AudioWaveform,
  Cpu,
  FileImage,
  FileVideo,
  Info,
  Lock,
  ScanSearch,
  ServerCrash,
  Sparkles,
} from 'lucide-react';
import { useFirebase } from '../context/FirebaseContext';
import {
  saveAnalysisToFirestore,
  startMediaAnalysis,
} from '../services/detectionService';
import type { UploadRequestHandle } from '../services/uploadService';
import type {
  AnalysisResult,
  BackendHealthStatus,
  PageRoute,
  ToastMessage,
} from '../types/detection';
import { AnalysisProgress } from '../components/AnalysisProgress';
import { ResultCard } from '../components/ResultCard';
import { UploadBox } from '../components/UploadBox';

export type DetectionViewMode = 'multimodal' | 'video' | 'image' | 'audio';

interface DetectionProps {
  mode?: DetectionViewMode;
  backendHealth: BackendHealthStatus | null;
  onAnalysisComplete: (result: AnalysisResult) => void;
  onNavigate: (route: PageRoute) => void;
  onOpenAuthModal: () => void;
  onToast: (toast: Omit<ToastMessage, 'id'>) => void;
}

const MODE_DETAILS: Record<
  DetectionViewMode,
  { title: string; subtitle: string; route: PageRoute; icon: typeof ScanSearch }
> = {
  multimodal: {
    title: 'Multimodal Media Detection',
    subtitle: 'Evaluate video, audio, or image media across visual, acoustic, and AV-sync streams.',
    route: 'detection',
    icon: ScanSearch,
  },
  video: {
    title: 'Video Deepfake Detection',
    subtitle: 'Inspect MP4, MOV, AVI, and MKV containers for facial manipulation and lip-sync drift.',
    route: 'video-detection',
    icon: FileVideo,
  },
  image: {
    title: 'Image Manipulation Detection',
    subtitle: 'Inspect JPG and PNG imagery for synthetic facial texture and frequency artifacts.',
    route: 'image-detection',
    icon: FileImage,
  },
  audio: {
    title: 'Audio Spoofing Detection',
    subtitle: 'Inspect MP3 and WAV recordings for synthetic vocoder and voice-cloning signatures.',
    route: 'audio-detection',
    icon: AudioWaveform,
  },
};

export function Detection({
  mode = 'multimodal',
  backendHealth,
  onAnalysisComplete,
  onNavigate,
  onOpenAuthModal,
  onToast,
}: DetectionProps) {
  const { authUser, workspaceSettings, getIdToken } = useFirebase();

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [includeGeminiContext, setIncludeGeminiContext] = useState<boolean>(
    workspaceSettings.geminiContextEnabled
  );

  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [uploadPercent, setUploadPercent] = useState(0);
  const [stage, setStage] = useState<'uploading' | 'processing'>('uploading');
  const [apiError, setApiError] = useState<string | null>(null);
  const [result, setResult] = useState<AnalysisResult | null>(null);

  const activeRequestRef = useRef<UploadRequestHandle | null>(null);

  useEffect(() => {
    setIncludeGeminiContext(workspaceSettings.geminiContextEnabled);
  }, [workspaceSettings.geminiContextEnabled]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const handleFileSelect = (file: File) => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    const objectUrl = URL.createObjectURL(file);
    setSelectedFile(file);
    setPreviewUrl(objectUrl);
    setApiError(null);
    setResult(null);
    setUploadPercent(0);
  };

  const handleFileClear = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setSelectedFile(null);
    setPreviewUrl(null);
    setValidationError(null);
    setApiError(null);
    setResult(null);
    setUploadPercent(0);
  };

  const handleAnalyze = async () => {
    if (!selectedFile || isAnalyzing) return;

    if (!authUser) {
      onOpenAuthModal();
      onToast({
        type: 'warning',
        title: 'Sign In Required',
        description: 'Sign in with Firebase before running server-side media verification.',
      });
      return;
    }

    setApiError(null);
    setResult(null);
    setIsAnalyzing(true);
    setUploadPercent(0);
    setStage('uploading');

    const idToken = await getIdToken();
    const handle = startMediaAnalysis({
      file: selectedFile,
      idToken,
      modalityMode: mode,
      includeGeminiContext,
      settings: workspaceSettings,
      onProgress: (pct) => {
        setUploadPercent(pct);
        if (pct >= 100) setStage('processing');
      },
    });
    activeRequestRef.current = handle;

    try {
      const analysis = await handle.promise;
      setResult(analysis);
      onAnalysisComplete(analysis);

      if (authUser.emailVerified) {
        try {
          await saveAnalysisToFirestore(analysis, authUser.uid);
        } catch (persistErr) {
          onToast({
            type: 'warning',
            title: 'Cloud History Sync Warning',
            description:
              persistErr instanceof Error
                ? persistErr.message
                : 'Analysis succeeded, but saving to Cloud Firestore failed.',
          });
        }
      }

      onToast({
        type:
          analysis.classification === 'MODEL_NOT_CONFIGURED'
            ? 'info'
            : analysis.isManipulated
              ? 'warning'
              : 'success',
        title:
          analysis.classification === 'MODEL_NOT_CONFIGURED'
            ? 'Validation Complete (MODEL_NOT_CONFIGURED)'
            : `Analysis Complete: ${analysis.classification}`,
        description:
          analysis.classification === 'MODEL_NOT_CONFIGURED'
            ? 'Container verified honestly. Configure validated model endpoints in Model Registry for deepfake scoring.'
            : `${analysis.fileName} evaluated (${analysis.confidence?.toFixed(1) ?? 'N/A'}% confidence).`,
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unexpected error communicating with DeepGuard AI.';
      setApiError(message);
      onToast({
        type: 'error',
        title: 'Media Analysis Failed',
        description: message,
      });
    } finally {
      activeRequestRef.current = null;
      setIsAnalyzing(false);
    }
  };

  const handleCancel = () => {
    activeRequestRef.current?.abort();
    activeRequestRef.current = null;
    setIsAnalyzing(false);
    setUploadPercent(0);
  };

  const meta = MODE_DETAILS[mode];
  const anyModelConfigured =
    Boolean(workspaceSettings.visualEndpointUrl) ||
    Boolean(workspaceSettings.audioEndpointUrl) ||
    Boolean(workspaceSettings.avSyncEndpointUrl) ||
    backendHealth?.modelStatus === 'VALIDATED_MODEL_ACTIVE' ||
    backendHealth?.modelStatus === 'PARTIAL_MODEL_COVERAGE';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#F8FAFC]">{meta.title}</h1>
          <p className="mt-1 text-sm text-[#94A3B8]">{meta.subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-1 rounded-lg border border-slate-800 bg-[#101827] p-1">
          {(['multimodal', 'video', 'image', 'audio'] as DetectionViewMode[]).map((tab) => {
            const tabMeta = MODE_DETAILS[tab];
            const active = mode === tab;
            return (
              <button
                key={tab}
                type="button"
                onClick={() => {
                  handleFileClear();
                  onNavigate(tabMeta.route);
                }}
                className={`rounded-md px-3 py-1.5 text-xs font-medium capitalize transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#141F30] text-[#10B981]'
                    : 'text-[#94A3B8] hover:text-[#F8FAFC]'
                }`}
              >
                {tab}
              </button>
            );
          })}
        </div>
      </div>

      {/* Upload & Trigger Area */}
      <div className="space-y-4">
        <UploadBox
          mode={mode}
          selectedFile={selectedFile}
          previewUrl={previewUrl}
          disabled={isAnalyzing}
          validationError={validationError}
          onFileSelect={handleFileSelect}
          onFileClear={handleFileClear}
          onValidationError={setValidationError}
        />

        {/* Gemini Non-Diagnostic Contextual Inspection Option */}
        <div className="rounded-xl border border-slate-800 bg-[#101827] px-5 py-4 flex flex-wrap items-center justify-between gap-4">
          <label className="flex items-start gap-3 cursor-pointer max-w-2xl">
            <input
              type="checkbox"
              checked={includeGeminiContext}
              onChange={(e) => setIncludeGeminiContext(e.target.checked)}
              disabled={isAnalyzing}
              className="mt-0.5 h-4 w-4 accent-[#10B981]"
            />
            <span className="text-xs leading-relaxed text-[#94A3B8]">
              <span className="font-semibold text-[#F8FAFC] inline-flex items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5 text-[#34D399]" />
                Include Gemini Contextual Media Inspection (gemini-4-hydrogen)
              </span>
              <br />
              Generates qualitative visual/audio observations for human review. Gemini is{' '}
              <strong className="text-[#F8FAFC]">not</strong> a validated deepfake detector and
              never outputs deepfake probabilities.
            </span>
          </label>

          {selectedFile && !isAnalyzing && (
            <button
              type="button"
              onClick={handleAnalyze}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-[#10B981] px-6 py-2.5 text-sm font-semibold text-[#080D18] transition-colors hover:bg-[#34D399] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#10B981]"
            >
              <ScanSearch className="h-4 w-4" />
              Run Verification Pipeline
            </button>
          )}
        </div>

        {!authUser && (
          <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-800 bg-[#141F30] px-4 py-3 text-xs text-[#94A3B8]">
            <span className="flex items-center gap-2">
              <Info className="h-4 w-4 text-[#10B981]" />
              Sign in with Firebase to execute server-side analysis and save results to Firestore.
            </span>
            <button
              type="button"
              onClick={onOpenAuthModal}
              className="inline-flex items-center gap-1.5 font-semibold text-[#10B981] hover:text-[#34D399] whitespace-nowrap"
            >
              <Lock className="h-3.5 w-3.5" />
              Sign In
            </button>
          </div>
        )}

        {isAnalyzing && (
          <AnalysisProgress uploadPercent={uploadPercent} stage={stage} onCancel={handleCancel} />
        )}
      </div>

      {/* Honest Error State */}
      {apiError && (
        <div
          role="alert"
          className="rounded-xl border border-[#EF4444]/40 bg-[#141F30] p-6 space-y-4"
        >
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[#EF4444]/30 bg-[#EF4444]/10 text-[#EF4444]">
              <ServerCrash className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-[#F8FAFC]">Verification Request Failed</h3>
              <p className="mt-1 text-sm leading-relaxed text-[#FCA5A5]">{apiError}</p>
            </div>
          </div>

          {apiError.startsWith('AUTH_REQUIRED:') && (
            <button
              type="button"
              onClick={onOpenAuthModal}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-[#10B981] px-4 py-2 text-xs font-semibold text-[#080D18] hover:bg-[#34D399]"
            >
              <Lock className="h-3.5 w-3.5" />
              Sign In with Firebase
            </button>
          )}
        </div>
      )}

      {result && (
        <ResultCard
          result={result}
          onOpenFullResults={() => onNavigate('results')}
          onOpenReport={() => onNavigate('reports')}
        />
      )}
    </div>
  );
}

