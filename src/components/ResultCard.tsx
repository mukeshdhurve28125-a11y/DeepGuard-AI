import {
  Activity,
  AlertTriangle,
  AudioWaveform,
  CheckCircle2,
  Clock,
  Cpu,
  Eye,
  FileText,
  Info,
  Sparkles,
} from 'lucide-react';
import type { AnalysisResult } from '../types/detection';
import { formatDurationMs, formatTimestamp } from '../utils/formatters';
import { ScoreCard } from './ScoreCard';
import { ConfidenceCard } from './ConfidenceCard';

interface ResultCardProps {
  result: AnalysisResult;
  onOpenFullResults?: () => void;
  onOpenReport?: () => void;
}

export function ResultCard({ result, onOpenFullResults, onOpenReport }: ResultCardProps) {
  const isUnconfigured = result.classification === 'MODEL_NOT_CONFIGURED';
  const isSuspicious = result.isManipulated && !isUnconfigured;
  const geminiSummary = result.geminiContext?.summary ?? result.geminiContextSummary;

  return (
    <div className="space-y-6">
      {/* Verdict Header Card */}
      <div className="rounded-xl border border-slate-800 bg-[#141F30] p-6">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-800 pb-5">
          <div className="flex items-start gap-3.5">
            <div
              className={`mt-0.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border ${
                isUnconfigured
                  ? 'border-[#F59E0B]/40 bg-[#F59E0B]/10 text-[#F59E0B]'
                  : isSuspicious
                    ? 'border-[#EF4444]/40 bg-[#EF4444]/10 text-[#EF4444]'
                    : 'border-[#10B981]/40 bg-[#10B981]/10 text-[#10B981]'
              }`}
            >
              {isUnconfigured ? (
                <Cpu className="h-5 w-5" />
              ) : isSuspicious ? (
                <AlertTriangle className="h-5 w-5" />
              ) : (
                <CheckCircle2 className="h-5 w-5" />
              )}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2 text-xs text-[#94A3B8]">
                <span className="font-mono">{result.id}</span>
                <span aria-hidden="true">·</span>
                <span className="capitalize">{result.mediaType}</span>
                <span aria-hidden="true">·</span>
                <span>{formatTimestamp(result.timestamp)}</span>
              </div>
              <h3
                className={`mt-1 font-display text-2xl font-bold ${
                  isUnconfigured
                    ? 'text-[#F59E0B]'
                    : isSuspicious
                      ? 'text-[#EF4444]'
                      : 'text-[#10B981]'
                }`}
              >
                {result.classification}
              </h3>
              <p className="mt-1 text-sm text-[#94A3B8] truncate max-w-xl">{result.fileName}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="rounded-lg border border-slate-800 bg-[#101827] px-4 py-2.5 text-right">
              <p className="text-xs text-[#94A3B8]">Model Confidence</p>
              <p className="font-mono text-xl font-semibold tabular-nums text-[#F8FAFC]">
                {result.confidence !== null ? `${result.confidence.toFixed(1)}%` : 'Unavailable'}
              </p>
            </div>
            <div className="rounded-lg border border-slate-800 bg-[#101827] px-4 py-2.5 text-right">
              <p className="text-xs text-[#94A3B8]">Processing Time</p>
              <p className="flex items-center justify-end gap-1.5 font-mono text-sm font-medium tabular-nums text-[#F8FAFC] mt-1">
                <Clock className="h-3.5 w-3.5 text-[#10B981]" />
                {formatDurationMs(result.processingTimeMs)}
              </p>
            </div>
          </div>
        </div>

        {/* Explanation & AI Assessment Disclaimer */}
        <div className="mt-5 grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-4">
            <div>
              <h4 className="text-sm font-semibold text-[#F8FAFC]">Pipeline Assessment</h4>
              <p className="mt-1.5 text-sm leading-relaxed text-[#94A3B8]">{result.explanation}</p>
            </div>

            {geminiSummary && (
              <div className="rounded-lg border border-slate-700/80 bg-[#101827] p-4 space-y-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#34D399]">
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>Gemini Contextual Observation (Non-Diagnostic)</span>
                </div>
                <p className="text-xs leading-relaxed text-[#F8FAFC]">{geminiSummary}</p>
                <p className="text-[11px] text-[#94A3B8]">
                  {result.geminiContext?.disclaimer ||
                    'Gemini contextual inspection describes general media quality traits only and is NOT a scientifically validated deepfake detector.'}
                </p>
              </div>
            )}

            {result.unavailableModalities && result.unavailableModalities.length > 0 && (
              <div className="rounded-lg border border-slate-700/80 bg-[#101827] p-4 space-y-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#F59E0B]">
                  <Cpu className="h-3.5 w-3.5" />
                  <span>Unavailable Detection Modalities ({result.unavailableModalities.length})</span>
                </div>
                <ul className="space-y-1.5 text-xs">
                  {result.unavailableModalities.map((item) => (
                    <li key={item.modality} className="flex flex-wrap items-baseline justify-between gap-2">
                      <span className="text-[#F8FAFC] font-medium">
                        {item.displayName}{' '}
                        <span className="font-mono text-[11px] text-[#94A3B8]">({item.modality})</span>
                      </span>
                      <span className="font-mono text-[11px] text-[#F59E0B]">{item.status}</span>
                      <p className="w-full text-[11px] text-[#94A3B8]">{item.reason}</p>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className="flex items-start gap-2.5 rounded-lg border border-[#F59E0B]/25 bg-[#F59E0B]/5 p-3.5 text-xs leading-relaxed text-[#FCD34D]">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#F59E0B]" />
              <span>
                Important Notice: Predictions are AI-generated probabilistic assessments and do not
                constitute guaranteed proof of authenticity. When validated detection weights are
                unavailable, DeepGuard AI explicitly reports MODEL_NOT_CONFIGURED.
              </span>
            </div>
          </div>

          <div className="flex flex-col justify-between gap-3 rounded-lg border border-slate-800 bg-[#101827] p-4">
            <div className="space-y-2 text-xs text-[#94A3B8]">
              <div className="flex justify-between">
                <span>Model Registry</span>
                <span className="font-mono text-[#F8FAFC]">{result.modelStatus}</span>
              </div>
              <div className="flex justify-between">
                <span>Real Probability</span>
                <span className="font-mono font-semibold tabular-nums text-[#10B981]">
                  {result.realProbability !== null ? `${result.realProbability.toFixed(1)}%` : 'N/A'}
                </span>
              </div>
              <div className="flex justify-between">
                <span>Fake Probability</span>
                <span className="font-mono font-semibold tabular-nums text-[#EF4444]">
                  {result.fakeProbability !== null ? `${result.fakeProbability.toFixed(1)}%` : 'N/A'}
                </span>
              </div>
            </div>

            <div className="flex flex-col gap-2 pt-2">
              {onOpenFullResults && (
                <button
                  type="button"
                  onClick={onOpenFullResults}
                  className="min-h-[38px] w-full rounded-lg bg-[#10B981] px-4 py-2 text-xs font-semibold text-[#080D18] transition-colors hover:bg-[#34D399]"
                >
                  Open Detailed Results
                </button>
              )}
              {onOpenReport && (
                <button
                  type="button"
                  onClick={onOpenReport}
                  className="inline-flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-[#141F30] px-4 py-2 text-xs font-medium text-[#F8FAFC] transition-colors hover:bg-slate-800"
                >
                  <FileText className="h-3.5 w-3.5" />
                  Generate Report
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Modality Score Grid + Probability Chart */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        <ScoreCard
          title="Visual Detection"
          subtitle="ResNet18 Facial & Frame Features"
          score={result.visualScore}
          icon={Eye}
        />
        <ScoreCard
          title="Audio Detection"
          subtitle="CNN Mel Spectrogram Classifier"
          score={result.audioScore}
          icon={AudioWaveform}
        />
        <div className="rounded-xl border border-slate-800/90 bg-[#141F30] p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h4 className="text-sm font-semibold text-[#F8FAFC]">Audio-Visual Sync</h4>
              <p className="mt-0.5 text-xs text-[#94A3B8]">Lip-Motion &amp; Acoustic Alignment</p>
            </div>
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-700/70 bg-[#101827] text-[#10B981]">
              <Activity className="h-4 w-4" />
            </div>
          </div>

          {result.mediaType !== 'video' ? (
            <p className="mt-5 rounded-lg border border-slate-800 bg-[#101827] px-3.5 py-3 text-xs text-[#94A3B8]">
              Lip-sync analysis requires a video with audio.
            </p>
          ) : result.avSyncStatus === 'available' &&
            typeof result.avSyncOffsetMs === 'number' &&
            Number.isFinite(result.avSyncOffsetMs) ? (
            <>
              <div className="mt-5 grid grid-cols-2 gap-3">
                <div className="rounded-lg border border-slate-800 bg-[#101827] p-3">
                  <p className="text-[11px] text-[#94A3B8]">Measured Offset</p>
                  <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-[#F8FAFC]">
                    {result.avSyncOffsetMs > 0 ? '+' : ''}
                    {result.avSyncOffsetMs.toFixed(2)} ms
                  </p>
                  {typeof result.avSyncOffsetFrames === 'number' &&
                    Number.isFinite(result.avSyncOffsetFrames) && (
                      <p className="mt-0.5 text-[11px] text-[#94A3B8]">
                        {result.avSyncOffsetFrames.toFixed(2)} frames
                      </p>
                    )}
                </div>
                <div className="rounded-lg border border-slate-800 bg-[#101827] p-3">
                  <p className="text-[11px] text-[#94A3B8]">SyncNet Confidence</p>
                  <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-[#F8FAFC]">
                    {typeof result.avSyncConfidence === 'number' &&
                    Number.isFinite(result.avSyncConfidence)
                      ? result.avSyncConfidence.toFixed(4)
                      : 'Unavailable'}
                  </p>
                  <p className="mt-0.5 text-[11px] text-[#94A3B8]">Raw model value</p>
                </div>
                <div className="rounded-lg border border-slate-800 bg-[#101827] p-3">
                  <p className="text-[11px] text-[#94A3B8]">SyncNet Distance</p>
                  <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-[#F8FAFC]">
                    {typeof result.avSyncDistance === 'number' &&
                    Number.isFinite(result.avSyncDistance)
                      ? result.avSyncDistance.toFixed(4)
                      : 'Unavailable'}
                  </p>
                  <p className="mt-0.5 text-[11px] text-[#94A3B8]">Raw model value</p>
                </div>
                <div className="rounded-lg border border-slate-800 bg-[#101827] p-3">
                  <p className="text-[11px] text-[#94A3B8]">Face Tracks</p>
                  <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-[#F8FAFC]">
                    {typeof result.avSyncTrackCount === 'number'
                      ? result.avSyncTrackCount
                      : 'Unavailable'}
                  </p>
                  <p className="mt-0.5 text-[11px] text-[#94A3B8]">
                    {result.avSyncHasFace === true
                      ? 'Face detected'
                      : result.avSyncHasFace === false
                        ? 'No face detected'
                        : 'Face status unavailable'}
                  </p>
                </div>
              </div>
              <p className="mt-3 text-xs text-[#94A3B8]">
                {result.avSyncInterpretation || 'Offset is estimated at 25 FPS (40 ms per frame).'}
                {' '}Advisory only; not used for the fake/real verdict. Confidence and distance are
                raw model values, not percentages.
              </p>
            </>
          ) : (
            <div className="mt-5 rounded-lg border border-slate-800 bg-[#101827] px-3.5 py-3">
              <p className="text-xs text-[#94A3B8]">
                {result.avSyncInterpretation ||
                  (result.avSyncStatus === 'no_track'
                    ? 'No sustained face track was available for lip-sync analysis.'
                    : 'SyncNet measurements were not returned for this video.')}
              </p>
            </div>
          )}
        </div>
        <ConfidenceCard
          realProbability={result.realProbability}
          fakeProbability={result.fakeProbability}
          confidence={result.confidence}
          isManipulated={isSuspicious}
        />
      </div>
    </div>
  );
}
