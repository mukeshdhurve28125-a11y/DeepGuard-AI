import { useState } from 'react';
import { Download, FileText, Loader2, Printer } from 'lucide-react';
import { useFirebase } from '../context/FirebaseContext';
import {
  downloadServerPdfReport,
  recordReportExportInFirestore,
} from '../services/detectionService';
import type { AnalysisResult, PageRoute, ReportRecord, ToastMessage } from '../types/detection';
import { formatBytes, formatDurationMs, formatTimestamp } from '../utils/formatters';

interface ReportProps {
  selectedResult: AnalysisResult | null;
  realRecords: AnalysisResult[];
  reportLogs: ReportRecord[];
  onSelectResult: (result: AnalysisResult) => void;
  onNavigate: (route: PageRoute) => void;
  onToast: (toast: Omit<ToastMessage, 'id'>) => void;
}

export function Report({
  selectedResult,
  realRecords,
  reportLogs,
  onSelectResult,
  onNavigate,
  onToast,
}: ReportProps) {
  const { authUser, getIdToken } = useFirebase();
  const [generatingPdf, setGeneratingPdf] = useState(false);

  const availableRecords = realRecords;
  const activeReport = selectedResult ?? availableRecords[0] ?? null;

  const triggerDownload = (filename: string, blob: Blob) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const logExportMetadata = async (format: 'pdf' | 'json' | 'markdown') => {
    if (!activeReport || !authUser?.emailVerified) return;
    await recordReportExportInFirestore({
      analysis: activeReport,
      userId: authUser.uid,
      format,
    }).catch(() => undefined);
  };

  const handleDownloadServerPdf = async () => {
    if (!activeReport) return;
    if (!authUser) {
      onToast({
        type: 'warning',
        title: 'Sign In Required',
        description: 'Sign in with Firebase to generate authenticated server PDF reports.',
      });
      return;
    }

    setGeneratingPdf(true);
    try {
      const token = await getIdToken();
      const blob = await downloadServerPdfReport(activeReport, token);
      triggerDownload(`deepguard-report-${activeReport.id}.pdf`, blob);
      await logExportMetadata('pdf');
      onToast({
        type: 'success',
        title: 'PDF Forensic Report Downloaded',
        description: `Generated server-side PDF for ${activeReport.id}.`,
      });
    } catch (err) {
      onToast({
        type: 'error',
        title: 'PDF Export Failed',
        description: err instanceof Error ? err.message : 'Unable to generate PDF.',
      });
    } finally {
      setGeneratingPdf(false);
    }
  };

  const handleDownloadJson = async () => {
    if (!activeReport) return;
    const payload = {
      system: 'DeepGuard AI — Multimodal Deepfake Detection System',
      disclaimer:
        'Predictions are AI-generated assessments and do not constitute guaranteed proof of authenticity.',
      report: activeReport,
    };
    triggerDownload(
      `deepguard-report-${activeReport.id}.json`,
      new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })
    );
    await logExportMetadata('json');
    onToast({
      type: 'success',
      title: 'JSON Report Downloaded',
      description: `Saved deepguard-report-${activeReport.id}.json`,
    });
  };

  const handleDownloadMarkdown = async () => {
    if (!activeReport) return;
    const fmt = (val: number | null) =>
      val !== null ? `${val.toFixed(1)}%` : 'Unavailable (MODEL_NOT_CONFIGURED)';
    const fmtMeasurement = (val: number | null | undefined, digits = 2) =>
      typeof val === 'number' && Number.isFinite(val) ? val.toFixed(digits) : 'N/A';

    const md = [
      `# DeepGuard AI — Multimodal Forensic Assessment Report`,
      ``,
      `- **Analysis ID:** ${activeReport.id}`,
      `- **Timestamp:** ${formatTimestamp(activeReport.timestamp)}`,
      `- **File Name:** ${activeReport.fileName}`,
      `- **Media Type:** ${activeReport.mediaType}`,
      `- **File Size:** ${formatBytes(activeReport.fileSizeBytes)}`,
      `- **Model Registry Status:** ${activeReport.modelStatus}`,
      `- **Processing Time:** ${formatDurationMs(activeReport.processingTimeMs)}`,
      ``,
      `## Overall Assessment`,
      `- **Classification:** ${activeReport.classification}`,
      `- **Overall Confidence:** ${fmt(activeReport.confidence)}`,
      `- **Real Probability:** ${fmt(activeReport.realProbability)}`,
      `- **Fake Probability:** ${fmt(activeReport.fakeProbability)}`,
      ``,
      `## Modality Breakdown`,
      `- **Visual Detection (ResNet18):** ${fmt(activeReport.visualScore)}`,
      `- **Audio Detection (CNN Mel Spectrogram):** ${fmt(activeReport.audioScore)}`,
      ``,
      `## Audio-Visual Synchronization (Advisory Only)`,
      `- **Status:** ${activeReport.avSyncStatus ?? 'N/A'}`,
      `- **Synchronization Offset:** ${fmtMeasurement(activeReport.avSyncOffsetMs)} ms`,
      `- **Offset:** ${fmtMeasurement(activeReport.avSyncOffsetFrames)} frames (25 FPS = 40 ms/frame)`,
      `- **Interpretation:** ${activeReport.avSyncInterpretation ?? 'N/A'}`,
      `- **SyncNet Raw Confidence:** ${fmtMeasurement(activeReport.avSyncConfidence, 4)}`,
      `- **SyncNet Distance:** ${fmtMeasurement(activeReport.avSyncDistance, 4)}`,
      `- **Face Detection:** ${activeReport.avSyncHasFace === true ? 'Detected' : activeReport.avSyncHasFace === false ? 'Not detected' : 'N/A'}`,
      `- **Track Count:** ${fmtMeasurement(activeReport.avSyncTrackCount, 0)}`,
      `- **Model / Provider:** ${activeReport.avSyncModelVersion ?? 'SyncNet pretrained v2'} · ${activeReport.avSyncProvider ?? 'local_syncnet'}`,
      `- Advisory only; SyncNet is not used for fake/real classification.`,
      ``,
      `## Explanation`,
      activeReport.explanation,
      activeReport.geminiContext?.summary || activeReport.geminiContextSummary
        ? `\n## Gemini Contextual Inspection (Non-Diagnostic)\n${activeReport.geminiContext?.summary || activeReport.geminiContextSummary}`
        : '',
      ``,
      `## Important Limitations`,
      `DeepGuard AI predictions are probabilistic assessments and do not represent guaranteed proof of authenticity.`,
    ]
      .filter(Boolean)
      .join('\n');

    triggerDownload(
      `deepguard-report-${activeReport.id}.md`,
      new Blob([md], { type: 'text/markdown' })
    );
    await logExportMetadata('markdown');
    onToast({
      type: 'success',
      title: 'Markdown Report Downloaded',
      description: `Saved deepguard-report-${activeReport.id}.md`,
    });
  };

  if (!activeReport) {
    return (
      <div className="rounded-xl border border-slate-800 bg-[#141F30] p-10 text-center">
        <FileText className="mx-auto h-10 w-10 text-[#10B981]" />
        <h2 className="mt-4 font-display text-xl font-bold text-[#F8FAFC]">No Report Available</h2>
        <p className="mt-2 text-sm text-[#94A3B8]">
          Analyze a media file first to generate a forensic assessment report.
        </p>
        <button
          type="button"
          onClick={() => onNavigate('detection')}
          className="mt-5 min-h-[40px] rounded-lg bg-[#10B981] px-5 py-2 text-sm font-semibold text-[#080D18]"
        >
          Go to Media Detection
        </button>
      </div>
    );
  }

  const fmtPct = (v: number | null) => (v !== null ? `${v.toFixed(1)}%` : 'N/A');

  return (
    <div className="space-y-6">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-4 no-print">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#F8FAFC]">Forensic PDF Reports</h1>
          <p className="mt-1 text-sm text-[#94A3B8]">
            Generate server-rendered PDF reports and track exports in Cloud Firestore.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={activeReport.id}
            onChange={(e) => {
              const found = availableRecords.find((r) => r.id === e.target.value);
              if (found) onSelectResult(found);
            }}
            aria-label="Select analysis record for report"
            className="min-h-[40px] rounded-lg border border-slate-700 bg-[#101827] px-3 text-xs text-[#F8FAFC] focus:border-[#10B981] focus:outline-none max-w-[240px]"
          >
            {availableRecords.map((rec) => (
              <option key={rec.id} value={rec.id}>
                {rec.id} — {rec.fileName}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => void handleDownloadServerPdf()}
            disabled={generatingPdf}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#10B981] px-4 py-2 text-xs font-semibold text-[#080D18] hover:bg-[#34D399] disabled:opacity-60 whitespace-nowrap"
          >
            {generatingPdf ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Download className="h-3.5 w-3.5" />
            )}
            Download PDF Report
          </button>

          <button
            type="button"
            onClick={() => void handleDownloadJson()}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-700 bg-[#101827] px-3.5 py-2 text-xs font-medium text-[#F8FAFC] hover:bg-[#141F30] whitespace-nowrap"
          >
            JSON
          </button>

          <button
            type="button"
            onClick={() => void handleDownloadMarkdown()}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-700 bg-[#101827] px-3.5 py-2 text-xs font-medium text-[#F8FAFC] hover:bg-[#141F30] whitespace-nowrap"
          >
            Markdown
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-700 bg-[#101827] px-3.5 py-2 text-xs font-medium text-[#F8FAFC] hover:bg-[#141F30] whitespace-nowrap"
          >
            <Printer className="h-3.5 w-3.5" />
            Print View
          </button>
        </div>
      </div>

      {/* Printable Report Document */}
      <article className="rounded-xl border border-slate-800 bg-[#141F30] p-6 sm:p-10 space-y-8">
        <header className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-800 pb-6">
          <div>
            <p className="font-display text-xl font-bold text-[#F8FAFC]">DeepGuard AI</p>
            <p className="mt-1 text-xs text-[#94A3B8]">
              Multimodal Deepfake Detection System · Forensic Assessment Report
            </p>
          </div>
          <div className="text-left sm:text-right font-mono text-xs text-[#94A3B8] space-y-1">
            <p>
              ID: <span className="text-[#F8FAFC]">{activeReport.id}</span>
            </p>
            <p>Generated: {formatTimestamp(activeReport.timestamp)}</p>
          </div>
        </header>

        <section className="grid grid-cols-1 md:grid-cols-2 gap-6 border-b border-slate-800 pb-6">
          <div className="space-y-3">
            <h2 className="text-sm font-semibold text-[#F8FAFC]">File Information</h2>
            <dl className="space-y-2 text-xs">
              <div className="flex justify-between gap-4">
                <dt className="text-[#94A3B8]">File Name</dt>
                <dd className="font-medium text-[#F8FAFC] truncate max-w-[240px]">
                  {activeReport.fileName}
                </dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-[#94A3B8]">Media Type</dt>
                <dd className="capitalize text-[#F8FAFC]">{activeReport.mediaType}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-[#94A3B8]">File Size</dt>
                <dd className="font-mono tabular-nums text-[#F8FAFC]">
                  {formatBytes(activeReport.fileSizeBytes)}
                </dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-[#94A3B8]">Processing Time</dt>
                <dd className="font-mono tabular-nums text-[#F8FAFC]">
                  {formatDurationMs(activeReport.processingTimeMs)}
                </dd>
              </div>
            </dl>
          </div>

          <div className="space-y-3">
            <h2 className="text-sm font-semibold text-[#F8FAFC]">Overall Prediction</h2>
            <dl className="space-y-2 text-xs">
              <div className="flex justify-between gap-4">
                <dt className="text-[#94A3B8]">Classification</dt>
                <dd
                  className={`font-semibold ${
                    activeReport.classification === 'MODEL_NOT_CONFIGURED'
                      ? 'text-[#F59E0B]'
                      : activeReport.isManipulated
                        ? 'text-[#EF4444]'
                        : 'text-[#10B981]'
                  }`}
                >
                  {activeReport.classification}
                </dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-[#94A3B8]">Overall Confidence</dt>
                <dd className="font-mono tabular-nums text-[#F8FAFC]">
                  {fmtPct(activeReport.confidence)}
                </dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-[#94A3B8]">Real Probability</dt>
                <dd className="font-mono tabular-nums text-[#10B981]">
                  {fmtPct(activeReport.realProbability)}
                </dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-[#94A3B8]">Fake Probability</dt>
                <dd className="font-mono tabular-nums text-[#EF4444]">
                  {fmtPct(activeReport.fakeProbability)}
                </dd>
              </div>
            </dl>
          </div>
        </section>

        <section className="space-y-4 border-b border-slate-800 pb-6">
          <h2 className="text-sm font-semibold text-[#F8FAFC]">Multimodal Signal Breakdown</h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="rounded-lg border border-slate-800 bg-[#101827] p-4">
              <p className="text-xs text-[#94A3B8]">Visual Analysis (ResNet18)</p>
              <p className="mt-2 font-mono text-xl font-semibold tabular-nums text-[#F8FAFC]">
                {fmtPct(activeReport.visualScore)}
              </p>
            </div>
            <div className="rounded-lg border border-slate-800 bg-[#101827] p-4">
              <p className="text-xs text-[#94A3B8]">Audio Analysis (CNN)</p>
              <p className="mt-2 font-mono text-xl font-semibold tabular-nums text-[#F8FAFC]">
                {fmtPct(activeReport.audioScore)}
              </p>
            </div>
            <div className="rounded-lg border border-slate-800 bg-[#101827] p-4">
              <p className="text-xs text-[#94A3B8]">Audio-Visual Sync (Advisory)</p>
              <p className="mt-2 font-mono text-xl font-semibold tabular-nums text-[#F8FAFC]">
                {typeof activeReport.avSyncOffsetMs === 'number' &&
                Number.isFinite(activeReport.avSyncOffsetMs)
                  ? `${activeReport.avSyncOffsetMs > 0 ? '+' : ''}${activeReport.avSyncOffsetMs.toFixed(2)} ms`
                  : 'N/A'}
              </p>
              <p className="mt-1 text-[11px] text-[#94A3B8]">
                Confidence {typeof activeReport.avSyncConfidence === 'number'
                  ? activeReport.avSyncConfidence.toFixed(4)
                  : 'N/A'} · Distance {typeof activeReport.avSyncDistance === 'number'
                  ? activeReport.avSyncDistance.toFixed(4)
                  : 'N/A'}
              </p>
              <p className="mt-1 text-[11px] text-[#94A3B8]">
                {activeReport.avSyncInterpretation ?? activeReport.avSyncStatus ?? 'N/A'}
              </p>
            </div>
          </div>
        </section>

        <section className="space-y-4">
          <div>
            <h2 className="text-sm font-semibold text-[#F8FAFC]">Summary Explanation</h2>
            <p className="mt-1.5 text-sm leading-relaxed text-[#94A3B8]">
              {activeReport.explanation}
            </p>
          </div>

          {(activeReport.geminiContext?.summary || activeReport.geminiContextSummary) && (
            <div className="rounded-lg border border-slate-800 bg-[#101827] p-4 space-y-1.5">
              <h3 className="text-xs font-semibold text-[#34D399]">
                Gemini Contextual Observation (Non-Diagnostic)
              </h3>
              <p className="text-xs leading-relaxed text-[#F8FAFC]">
                {activeReport.geminiContext?.summary || activeReport.geminiContextSummary}
              </p>
            </div>
          )}

          <div className="rounded-lg border border-[#F59E0B]/30 bg-[#F59E0B]/5 p-4">
            <h3 className="text-xs font-semibold text-[#F59E0B]">Important Limitations</h3>
            <p className="mt-1 text-xs leading-relaxed text-[#94A3B8]">
              Predictions generated by DeepGuard AI are probabilistic assessments and do not
              represent guaranteed proof of authenticity or legal evidence. Human review is always
              required.
            </p>
          </div>
        </section>
      </article>

      {reportLogs.length > 0 && (
        <section className="rounded-xl border border-slate-800 bg-[#141F30] p-5 no-print">
          <h2 className="text-sm font-semibold text-[#F8FAFC] mb-3">
            Exported Report Ledger (Cloud Firestore)
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-800 text-[#94A3B8]">
                <tr>
                  <th className="py-2 pr-4">Report ID</th>
                  <th className="py-2 pr-4">Analysis ID</th>
                  <th className="py-2 pr-4">File</th>
                  <th className="py-2 pr-4">Format</th>
                  <th className="py-2">Exported At</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {reportLogs.slice(0, 8).map((log) => (
                  <tr key={log.id}>
                    <td className="py-2 pr-4 font-mono text-[#94A3B8]">{log.id}</td>
                    <td className="py-2 pr-4 font-mono text-[#34D399]">{log.analysisId}</td>
                    <td className="py-2 pr-4 text-[#F8FAFC] truncate max-w-[200px]">
                      {log.fileName}
                    </td>
                    <td className="py-2 pr-4 uppercase font-mono text-[#F8FAFC]">{log.format}</td>
                    <td className="py-2 text-[#94A3B8]">{formatTimestamp(log.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
