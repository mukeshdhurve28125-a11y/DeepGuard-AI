import { useState } from 'react';
import { AlertTriangle, Link2, Loader2, Lock, ServerCrash, Sparkles } from 'lucide-react';
import { useFirebase } from '../context/FirebaseContext';
import {
  analyzeMediaByUrl,
  saveAnalysisToFirestore,
} from '../services/detectionService';
import type { AnalysisResult, PageRoute, ToastMessage } from '../types/detection';
import { ResultCard } from '../components/ResultCard';

interface URLAnalysisProps {
  onAnalysisComplete: (result: AnalysisResult) => void;
  onNavigate: (route: PageRoute) => void;
  onOpenAuthModal: () => void;
  onToast: (toast: Omit<ToastMessage, 'id'>) => void;
}

const RESTRICTED_DOMAINS = [
  'youtube.com',
  'youtu.be',
  'instagram.com',
  'tiktok.com',
  'facebook.com',
  'fb.watch',
  'x.com',
  'twitter.com',
  'vimeo.com',
];

export function URLAnalysis({
  onAnalysisComplete,
  onNavigate,
  onOpenAuthModal,
  onToast,
}: URLAnalysisProps) {
  const { authUser, workspaceSettings, getIdToken } = useFirebase();
  const [urlInput, setUrlInput] = useState('');
  const [includeGeminiContext, setIncludeGeminiContext] = useState(
    workspaceSettings.geminiContextEnabled
  );
  const [validationError, setValidationError] = useState<string | null>(null);
  const [apiError, setApiError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<AnalysisResult | null>(null);

  const validateUrl = (raw: string): { valid: boolean; error?: string; parsed?: URL } => {
    const trimmed = raw.trim();
    if (!trimmed) {
      return { valid: false, error: 'Please enter a publicly accessible direct media URL.' };
    }

    let parsed: URL;
    try {
      parsed = new URL(trimmed);
    } catch {
      return {
        valid: false,
        error: 'Invalid URL format. Enter a complete URL starting with http:// or https://.',
      };
    }

    if (!['http:', 'https:'].includes(parsed.protocol)) {
      return { valid: false, error: 'Only HTTP and HTTPS media URLs are supported.' };
    }

    const host = parsed.hostname.toLowerCase();
    const matchedRestricted = RESTRICTED_DOMAINS.find(
      (domain) => host === domain || host.endsWith(`.${domain}`)
    );
    if (matchedRestricted) {
      return {
        valid: false,
        error: `Restricted platform URL detected (${matchedRestricted}). Supply a direct publicly accessible media file URL (.mp4, .wav, .mp3, .jpg, .png) or upload the media file directly.`,
      };
    }

    return { valid: true, parsed };
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setApiError(null);
    setResult(null);

    const check = validateUrl(urlInput);
    if (!check.valid) {
      setValidationError(check.error || 'Invalid URL.');
      return;
    }

    if (!authUser) {
      onOpenAuthModal();
      onToast({
        type: 'warning',
        title: 'Sign In Required',
        description: 'Sign in with Firebase before executing SSRF-protected URL analysis.',
      });
      return;
    }

    setValidationError(null);
    setLoading(true);

    try {
      const idToken = await getIdToken();
      const analysis = await analyzeMediaByUrl({
        url: urlInput.trim(),
        idToken,
        includeGeminiContext,
        settings: workspaceSettings,
      });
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
                : 'URL analysis succeeded, but saving to Cloud Firestore failed.',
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
        title: `URL Verification Complete: ${analysis.classification}`,
        description:
          analysis.confidence !== null
            ? `Confidence: ${analysis.confidence.toFixed(1)}%`
            : 'Media verified cleanly with honest MODEL_NOT_CONFIGURED status.',
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'URL analysis request failed.';
      setApiError(message);
      onToast({
        type: 'error',
        title: 'URL Analysis Failed',
        description: message,
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-[#F8FAFC]">Public Media URL Analysis</h1>
        <p className="mt-1 text-sm text-[#94A3B8]">
          Submit a publicly accessible direct media URL for SSRF-guarded server fetching and
          multimodal verification.
        </p>
      </div>

      <form
        onSubmit={handleSubmit}
        className="rounded-xl border border-slate-800 bg-[#141F30] p-6 space-y-4"
      >
        <div>
          <label htmlFor="media-url-input" className="block text-sm font-medium text-[#F8FAFC]">
            Direct Public Media URL
          </label>
          <p className="mt-1 text-xs text-[#94A3B8]">
            Supported direct file URLs: MP4, MOV, AVI, MKV, MP3, WAV, JPG, JPEG, PNG (20 MB fetch
            cap). Private/loopback IPs and restricted streaming platforms are blocked.
          </p>

          <div className="mt-3 flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Link2 className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#94A3B8]" />
              <input
                id="media-url-input"
                type="text"
                value={urlInput}
                onChange={(e) => {
                  setUrlInput(e.target.value);
                  if (validationError) setValidationError(null);
                }}
                placeholder="https://example.com/public-clip.mp4"
                disabled={loading}
                className="w-full min-h-[44px] rounded-lg border border-slate-700 bg-[#080D18] pl-10 pr-4 text-sm text-[#F8FAFC] placeholder:text-slate-500 focus:border-[#10B981] focus:outline-none focus:ring-1 focus:ring-[#10B981]"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-[#10B981] px-6 py-2.5 text-sm font-semibold text-[#080D18] transition-colors hover:bg-[#34D399] disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              {loading && <Loader2 className="h-4 w-4 animate-spin" />}
              {loading ? 'Inspecting URL...' : 'Analyze URL'}
            </button>
          </div>
        </div>

        <label className="flex items-start gap-3 pt-1 cursor-pointer">
          <input
            type="checkbox"
            checked={includeGeminiContext}
            onChange={(e) => setIncludeGeminiContext(e.target.checked)}
            disabled={loading}
            className="mt-0.5 h-4 w-4 accent-[#10B981]"
          />
          <span className="text-xs text-[#94A3B8]">
            <span className="font-medium text-[#F8FAFC] inline-flex items-center gap-1.5">
              <Sparkles className="h-3.5 w-3.5 text-[#34D399]" />
              Include Gemini Contextual Inspection (Non-Diagnostic)
            </span>{' '}
            — qualitative media summary only, never a deepfake score.
          </span>
        </label>

        {validationError && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-lg border border-[#F59E0B]/40 bg-[#F59E0B]/10 p-3.5 text-xs leading-relaxed text-[#FCD34D]"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#F59E0B]" />
            <span>{validationError}</span>
          </div>
        )}
      </form>

      {apiError && (
        <div
          role="alert"
          className="rounded-xl border border-[#EF4444]/40 bg-[#141F30] p-6 space-y-3"
        >
          <div className="flex items-start gap-3">
            <ServerCrash className="mt-0.5 h-5 w-5 shrink-0 text-[#EF4444]" />
            <div>
              <h3 className="text-base font-semibold text-[#F8FAFC]">URL Verification Failed</h3>
              <p className="mt-1 text-sm leading-relaxed text-[#FCA5A5]">{apiError}</p>
            </div>
          </div>

          {apiError.startsWith('AUTH_REQUIRED:') && (
            <button
              type="button"
              onClick={onOpenAuthModal}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#10B981] px-3.5 py-1.5 text-xs font-semibold text-[#080D18] hover:bg-[#34D399]"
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
