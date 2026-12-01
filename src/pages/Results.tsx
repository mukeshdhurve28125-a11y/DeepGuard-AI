import { useEffect, useState } from 'react';
import { Code2, Cpu, FileText, Fingerprint, Loader2, RotateCcw, Save, ScanSearch } from 'lucide-react';
import { useFirebase } from '../context/FirebaseContext';
import { updateAnalysisNotesInFirestore } from '../services/detectionService';
import type { AnalysisResult, PageRoute, ToastMessage } from '../types/detection';
import { ResultCard } from '../components/ResultCard';
import { FaceDetection } from '../components/FaceDetection';
import { Timeline } from '../components/Timeline';
import { AVSyncGraph } from '../components/AVSyncGraph';
import { HeatmapViewer } from '../components/HeatmapViewer';

interface ResultsProps {
  result: AnalysisResult | null;
  onNavigate: (route: PageRoute) => void;
  onToast?: (toast: Omit<ToastMessage, 'id'>) => void;
}

export function Results({ result, onNavigate, onToast }: ResultsProps) {
  const { authUser } = useFirebase();
  const [showRawJson, setShowRawJson] = useState(false);
  const [notes, setNotes] = useState(result?.analystNotes ?? '');
  const [savingNotes, setSavingNotes] = useState(false);

  useEffect(() => {
    setNotes(result?.analystNotes ?? '');
  }, [result?.id, result?.analystNotes]);

  const handleSaveNotes = async () => {
    if (!result || !authUser?.emailVerified) return;
    setSavingNotes(true);
    try {
      await updateAnalysisNotesInFirestore(result.id, notes.trim());
      onToast?.({
        type: 'success',
        title: 'Analyst Notes Saved',
        description: `Updated notes on ${result.id} in Cloud Firestore.`,
      });
    } catch (err) {
      onToast?.({
        type: 'error',
        title: 'Failed to Save Notes',
        description: err instanceof Error ? err.message : 'Unable to update analyst notes.',
      });
    } finally {
      setSavingNotes(false);
    }
  };

  if (!result) {
    return (
      <div className="rounded-xl border border-slate-800 bg-[#141F30] p-10 text-center max-w-2xl mx-auto my-8">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-[#10B981]/30 bg-[#10B981]/10 text-[#10B981]">
          <ScanSearch className="h-6 w-6" />
        </div>
        <h1 className="mt-4 font-display text-xl font-bold text-[#F8FAFC]">
          No Analysis Selected
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-[#94A3B8]">
          Upload a video, audio file, or image on a Detection screen or select a saved record from
          Analysis History to inspect pipeline results here.
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => onNavigate('detection')}
            className="min-h-[42px] rounded-lg bg-[#10B981] px-5 py-2.5 text-sm font-semibold text-[#080D18] transition-colors hover:bg-[#34D399]"
          >
            Analyze Media
          </button>
          <button
            type="button"
            onClick={() => onNavigate('history')}
            className="min-h-[42px] rounded-lg border border-slate-700 bg-[#101827] px-5 py-2.5 text-sm font-medium text-[#F8FAFC] transition-colors hover:bg-slate-800"
          >
            Browse History
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#F8FAFC]">
            Multimodal Analysis Results
          </h1>
          <p className="mt-1 text-sm text-[#94A3B8]">
            Detailed breakdown for <span className="text-[#F8FAFC]">{result.fileName}</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => onNavigate('reports')}
            className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-slate-700 bg-[#101827] px-4 py-2 text-sm font-medium text-[#F8FAFC] transition-colors hover:bg-[#141F30] whitespace-nowrap shrink-0"
          >
            <FileText className="h-4 w-4 text-[#10B981]" />
            Export Report
          </button>
          <button
            type="button"
            onClick={() => onNavigate('detection')}
            className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-[#10B981] px-4 py-2 text-sm font-semibold text-[#080D18] transition-colors hover:bg-[#34D399] whitespace-nowrap shrink-0"
          >
            <RotateCcw className="h-4 w-4" />
            Analyze Another File
          </button>
        </div>
      </div>

      <ResultCard result={result} />

      {/* Structural Integrity & Engine Stage Execution Audit */}
      {(result.sha256 || result.engineStages) && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {result.sha256 && (
            <div className="lg:col-span-5 rounded-xl border border-slate-800 bg-[#141F30] p-5 space-y-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#F8FAFC]">
                <Fingerprint className="h-4 w-4 text-[#10B981]" />
                <span>Media Integrity &amp; Structural Metadata</span>
              </div>
              <dl className="space-y-2 text-xs">
                <div>
                  <dt className="text-[#94A3B8]">SHA-256 Digest</dt>
                  <dd className="mt-0.5 font-mono text-[11px] text-[#34D399] break-all">
                    {result.sha256}
                  </dd>
                </div>
                {result.detectedFormat && (
                  <div className="flex justify-between">
                    <dt className="text-[#94A3B8]">Detected Format</dt>
                    <dd className="font-mono text-[#F8FAFC]">{result.detectedFormat}</dd>
                  </div>
                )}
                {result.structuralMetadata &&
                  Object.entries(result.structuralMetadata).map(([k, v]) => (
                    <div key={k} className="flex justify-between">
                      <dt className="text-[#94A3B8]">{k}</dt>
                      <dd className="font-mono text-[#F8FAFC]">{String(v)}</dd>
                    </div>
                  ))}
              </dl>
            </div>
          )}

          {result.engineStages && result.engineStages.length > 0 && (
            <div
              className={`${
                result.sha256 ? 'lg:col-span-7' : 'lg:col-span-12'
              } rounded-xl border border-slate-800 bg-[#141F30] p-5 space-y-3`}
            >
              <div className="flex items-center gap-2 text-sm font-semibold text-[#F8FAFC]">
                <Cpu className="h-4 w-4 text-[#10B981]" />
                <span>Detection Engine Pipeline Stages</span>
              </div>
              <div className="divide-y divide-slate-800/80">
                {result.engineStages.map((stage) => (
                  <div key={stage.stage} className="py-2.5 flex items-start justify-between gap-4">
                    <div>
                      <p className="text-xs font-medium text-[#F8FAFC]">{stage.stage}</p>
                      <p className="mt-0.5 text-xs text-[#94A3B8]">{stage.detail}</p>
                    </div>
                    <span
                      className={`font-mono text-[11px] shrink-0 ${
                        stage.status === 'COMPLETED'
                          ? 'text-[#10B981]'
                          : stage.status === 'MODEL_NOT_CONFIGURED'
                            ? 'text-[#F59E0B]'
                            : stage.status === 'ERROR' || stage.status === 'UNAVAILABLE'
                              ? 'text-[#EF4444]'
                              : 'text-[#94A3B8]'
                      }`}
                    >
                      {stage.status}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <FaceDetection faces={result.detectedFaces} />
        <HeatmapViewer heatmapUrl={result.heatmapUrl} />
      </div>

      <Timeline
        suspiciousTimestamps={result.suspiciousTimestamps}
        framePredictions={result.framePredictions}
      />

      <AVSyncGraph series={result.avSyncSeries} />

      {authUser?.emailVerified && (
        <div className="rounded-xl border border-slate-800 bg-[#141F30] p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h4 className="text-sm font-semibold text-[#F8FAFC]">Analyst Notes (Cloud Firestore)</h4>
              <p className="text-xs text-[#94A3B8]">
                {result.status === 'archived'
                  ? 'This record is archived and locked against edits.'
                  : 'Attach review notes to this verification record (max 2,000 chars).'}
              </p>
            </div>
            {result.status !== 'archived' && (
              <button
                type="button"
                disabled={savingNotes}
                onClick={() => void handleSaveNotes()}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#10B981] px-3.5 py-1.5 text-xs font-semibold text-[#080D18] hover:bg-[#34D399] disabled:opacity-60"
              >
                {savingNotes ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Save className="h-3.5 w-3.5" />
                )}
                Save Notes
              </button>
            )}
          </div>
          <textarea
            rows={3}
            maxLength={2000}
            disabled={result.status === 'archived' || savingNotes}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Record human verification findings, context, or escalation notes..."
            className="w-full rounded-lg border border-slate-700 bg-[#080D18] p-3 text-xs text-[#F8FAFC] placeholder:text-slate-600 focus:border-[#10B981] focus:outline-none disabled:opacity-60"
          />
        </div>
      )}

      {result.rawResponse && (
        <div className="rounded-xl border border-slate-800 bg-[#141F30] p-5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Code2 className="h-4 w-4 text-[#10B981]" />
              <h4 className="text-sm font-semibold text-[#F8FAFC]">Raw Verification Payload</h4>
            </div>
            <button
              type="button"
              onClick={() => setShowRawJson((prev) => !prev)}
              className="text-xs font-medium text-[#10B981] hover:text-[#34D399]"
            >
              {showRawJson ? 'Hide JSON' : 'Inspect JSON'}
            </button>
          </div>
          {showRawJson && (
            <pre className="mt-4 max-h-80 overflow-auto rounded-lg border border-slate-800 bg-[#080D18] p-4 font-mono text-xs text-[#94A3B8]">
              {JSON.stringify(result.rawResponse, null, 2)}
            </pre>
          )}
        </div>
      )}
    </div>
  );
}
