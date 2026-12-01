import { useState } from 'react';
import { AlertTriangle, CheckCircle2, Download, Info, ShieldAlert } from 'lucide-react';
import type { AnalysisResult, ToastMessage } from '../types/detection';
import { ConfirmDialog } from '../components/ConfirmDialog';

interface ContentSafetyProps {
  latestResult: AnalysisResult | null;
  onToast: (toast: Omit<ToastMessage, 'id'>) => void;
}

export function ContentSafety({ latestResult, onToast }: ContentSafetyProps) {
  const [sensitiveWarningAck, setSensitiveWarningAck] = useState(false);
  const [ncimFlag, setNcimFlag] = useState(false);
  const [mediaUrl, setMediaUrl] = useState(latestResult?.sourceUrl || '');
  const [timestampRef, setTimestampRef] = useState('');
  const [evidenceNotes, setEvidenceNotes] = useState('');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [stagedPackage, setStagedPackage] = useState<Record<string, unknown> | null>(null);

  const handlePrepareReview = (e: React.FormEvent) => {
    e.preventDefault();
    setConfirmOpen(true);
  };

  const handleConfirmPackage = () => {
    const pkg = {
      module: 'Content Safety & Reporting Module (Planned Future Enhancement)',
      status: 'LOCAL_DRAFT_ONLY_NOT_SUBMITTED',
      createdAt: new Date().toISOString(),
      sensitiveContentWarningAcknowledged: sensitiveWarningAck,
      potentiallyNonConsensualIntimateMediaFlag: ncimFlag,
      associatedAnalysisId: latestResult?.id ?? null,
      mediaUrlOrReference: mediaUrl.trim() || latestResult?.fileName || 'Not specified',
      timestampReferences: timestampRef.trim() || 'None specified',
      evidenceNotes: evidenceNotes.trim() || 'None provided',
      governanceNote:
        'AI predictions alone do not determine legality. Automated deletion is disabled. Final review must be performed by authorized platform moderators.',
    };
    setStagedPackage(pkg);
    setConfirmOpen(false);
    onToast({
      type: 'info',
      title: 'Review Draft Prepared Locally',
      description:
        'No external platform report was submitted because the moderation reporting API is a planned enhancement.',
    });
  };

  const handleDownloadDraft = () => {
    if (!stagedPackage) return;
    const blob = new Blob([JSON.stringify(stagedPackage, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `deepguard-safety-review-draft.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[#F59E0B]">Planned Future Enhancement</p>
          <h1 className="mt-1 font-display text-2xl font-bold text-[#F8FAFC]">
            Content Safety & Reporting Module
          </h1>
          <p className="mt-1 text-sm text-[#94A3B8]">
            Intended to help identify potentially explicit or non-consensual synthetic media and
            prepare structured evidence packages for authorized platform moderators.
          </p>
        </div>
      </div>

      {/* Mandatory Safeguards Banner */}
      <div className="rounded-xl border border-[#F59E0B]/35 bg-[#F59E0B]/5 p-5 space-y-2.5">
        <div className="flex items-center gap-2.5 text-sm font-semibold text-[#FCD34D]">
          <ShieldAlert className="h-4 w-4 text-[#F59E0B]" />
          <span>Safeguards & Planned Module Status</span>
        </div>
        <ul className="space-y-1.5 text-xs leading-relaxed text-[#94A3B8] list-disc pl-5">
          <li>
            This module is clearly labelled as a <strong className="text-[#F8FAFC]">planned enhancement</strong>; no live external platform reporting API is currently integrated.
          </li>
          <li>
            DeepGuard AI never automatically deletes content and never claims a report has been
            submitted when no reporting endpoint exists.
          </li>
          <li>
            AI model predictions do not determine whether content is illegal. Authorized platform
            moderators or human reviewers must make all final decisions.
          </li>
        </ul>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form
          onSubmit={handlePrepareReview}
          className="lg:col-span-7 rounded-xl border border-slate-800 bg-[#141F30] p-6 space-y-5"
        >
          <h2 className="text-base font-semibold text-[#F8FAFC]">
            Prepare Platform Review Package (Draft Preview)
          </h2>

          <div className="space-y-3">
            <label className="flex items-start gap-3 rounded-lg border border-slate-800 bg-[#101827] p-3.5 cursor-pointer">
              <input
                type="checkbox"
                checked={sensitiveWarningAck}
                onChange={(e) => setSensitiveWarningAck(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-[#10B981]"
              />
              <span className="text-xs leading-relaxed text-[#F8FAFC]">
                Sensitive-Content Warning: Mark media preview for blurred/restricted handling during
                moderator review.
              </span>
            </label>

            <label className="flex items-start gap-3 rounded-lg border border-slate-800 bg-[#101827] p-3.5 cursor-pointer">
              <input
                type="checkbox"
                checked={ncimFlag}
                onChange={(e) => setNcimFlag(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-[#10B981]"
              />
              <span className="text-xs leading-relaxed text-[#F8FAFC]">
                Flag as Potentially Non-Consensual Intimate Media (subject to human moderator
                verification).
              </span>
            </label>
          </div>

          <div>
            <label htmlFor="safety-media-url" className="block text-xs font-medium text-[#F8FAFC]">
              Media URL or File Reference
            </label>
            <input
              id="safety-media-url"
              type="text"
              value={mediaUrl}
              onChange={(e) => setMediaUrl(e.target.value)}
              placeholder="https://... or local analysis reference"
              className="mt-1.5 w-full min-h-[42px] rounded-lg border border-slate-700 bg-[#080D18] px-3.5 text-sm text-[#F8FAFC] placeholder:text-slate-500 focus:border-[#10B981] focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="safety-timestamps" className="block text-xs font-medium text-[#F8FAFC]">
              Timestamp References
            </label>
            <input
              id="safety-timestamps"
              type="text"
              value={timestampRef}
              onChange={(e) => setTimestampRef(e.target.value)}
              placeholder="e.g., 00:12 – 00:19"
              className="mt-1.5 w-full min-h-[42px] rounded-lg border border-slate-700 bg-[#080D18] px-3.5 text-sm text-[#F8FAFC] placeholder:text-slate-500 focus:border-[#10B981] focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="safety-notes" className="block text-xs font-medium text-[#F8FAFC]">
              Evidence Context & Reviewer Notes
            </label>
            <textarea
              id="safety-notes"
              rows={4}
              value={evidenceNotes}
              onChange={(e) => setEvidenceNotes(e.target.value)}
              placeholder="Summarize context for human platform moderators..."
              className="mt-1.5 w-full rounded-lg border border-slate-700 bg-[#080D18] p-3.5 text-sm text-[#F8FAFC] placeholder:text-slate-500 focus:border-[#10B981] focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <span className="text-xs text-[#94A3B8]">
              Generates a local draft only — does not auto-delete or auto-submit.
            </span>
            <button
              type="submit"
              className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-[#10B981] px-5 py-2.5 text-sm font-semibold text-[#080D18] transition-colors hover:bg-[#34D399] whitespace-nowrap"
            >
              <AlertTriangle className="h-4 w-4" />
              Request Platform Review
            </button>
          </div>
        </form>

        <div className="lg:col-span-5 rounded-xl border border-slate-800 bg-[#141F30] p-6 space-y-4">
          <div className="flex items-center gap-2 border-b border-slate-800 pb-3.5">
            <Info className="h-4 w-4 text-[#10B981]" />
            <h3 className="text-sm font-semibold text-[#F8FAFC]">Staged Review Package Preview</h3>
          </div>

          {stagedPackage ? (
            <div className="space-y-4">
              <div className="flex items-center gap-2 text-xs font-medium text-[#34D399]">
                <CheckCircle2 className="h-4 w-4" />
                <span>Local Draft Prepared (Not Submitted Externally)</span>
              </div>
              <pre className="max-h-80 overflow-auto rounded-lg border border-slate-800 bg-[#080D18] p-3.5 font-mono text-xs text-[#94A3B8]">
                {JSON.stringify(stagedPackage, null, 2)}
              </pre>
              <button
                type="button"
                onClick={handleDownloadDraft}
                className="inline-flex min-h-[40px] w-full items-center justify-center gap-2 rounded-lg border border-slate-700 bg-[#101827] px-4 py-2 text-xs font-medium text-[#F8FAFC] hover:bg-slate-800"
              >
                <Download className="h-4 w-4 text-[#10B981]" />
                Download Draft JSON for Moderator Escalation
              </button>
            </div>
          ) : (
            <p className="text-xs leading-relaxed text-[#94A3B8]">
              Fill out the form and select &ldquo;Request Platform Review&rdquo; to preview the
              structured evidence JSON package intended for future moderation API integration.
            </p>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={confirmOpen}
        title="Prepare Local Platform Review Draft?"
        description="Because the external Content Safety Reporting API is a planned future enhancement, confirming will generate a local review draft file without submitting any live report or deleting media."
        confirmLabel="Prepare Local Draft"
        onConfirm={handleConfirmPackage}
        onCancel={() => setConfirmOpen(false)}
      />
    </div>
  );
}
