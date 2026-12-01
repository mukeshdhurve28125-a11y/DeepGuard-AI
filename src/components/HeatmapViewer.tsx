import { Layers } from 'lucide-react';

interface HeatmapViewerProps {
  heatmapUrl?: string;
}

export function HeatmapViewer({ heatmapUrl }: HeatmapViewerProps) {
  return (
    <div className="rounded-xl border border-slate-800 bg-[#141F30] p-5">
      <div className="flex items-center gap-2.5 border-b border-slate-800 pb-3.5">
        <Layers className="h-4 w-4 text-[#10B981]" />
        <h4 className="text-sm font-semibold text-[#F8FAFC]">Saliency & Spectrogram Heatmap</h4>
      </div>

      {heatmapUrl ? (
        <div className="mt-4 overflow-hidden rounded-lg border border-slate-800 bg-[#080D18]">
          <img
            src={heatmapUrl}
            alt="Backend model attention or spectrogram heatmap"
            referrerPolicy="no-referrer"
            className="mx-auto max-h-72 w-auto object-contain"
          />
        </div>
      ) : (
        <p className="mt-4 text-xs leading-relaxed text-[#94A3B8]">
          No Grad-CAM or Mel spectrogram heatmap image URL was returned by the backend for this
          analysis.
        </p>
      )}
    </div>
  );
}
