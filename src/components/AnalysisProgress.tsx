import { Loader2, X } from 'lucide-react';

interface AnalysisProgressProps {
  uploadPercent: number;
  stage: 'uploading' | 'processing';
  onCancel: () => void;
}

export function AnalysisProgress({ uploadPercent, stage, onCancel }: AnalysisProgressProps) {
  const isUploading = stage === 'uploading' && uploadPercent < 100;

  return (
    <div className="rounded-xl border border-[#10B981]/30 bg-[#141F30] p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Loader2 className="h-5 w-5 animate-spin text-[#10B981]" />
          <div>
            <p className="text-sm font-semibold text-[#F8FAFC]">
              {isUploading
                ? 'Uploading Media to DeepGuard AI Server'
                : 'Running Modular Detection Pipeline'}
            </p>
            <p className="text-xs text-[#94A3B8]">
              {isUploading
                ? 'Validating file headers and streaming payload to /api/detection/analyze'
                : 'Inspecting media integrity, checking configured model endpoints, and gathering Gemini qualitative context'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <span className="font-mono text-sm font-medium tabular-nums text-[#34D399]">
            {uploadPercent}%
          </span>
          <button
            type="button"
            onClick={onCancel}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-700 bg-[#101827] px-3 py-1.5 text-xs font-medium text-[#94A3B8] transition-colors hover:text-[#F8FAFC]"
          >
            <X className="h-3.5 w-3.5" />
            Cancel
          </button>
        </div>
      </div>

      <div className="mt-4 h-2 w-full overflow-hidden rounded-full bg-[#080D18]">
        <div
          className="h-full rounded-full bg-[#10B981] transition-all duration-150"
          style={{ width: `${Math.max(4, uploadPercent)}%` }}
        />
      </div>
    </div>
  );
}
