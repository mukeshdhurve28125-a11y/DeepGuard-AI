import { Film } from 'lucide-react';
import { formatBytes } from '../utils/formatters';

interface VideoPreviewProps {
  src: string;
  fileName: string;
  fileSizeBytes?: number;
}

export function VideoPreview({ src, fileName, fileSizeBytes }: VideoPreviewProps) {
  return (
    <div className="overflow-hidden rounded-xl border border-slate-800 bg-[#080D18]">
      <div className="aspect-video w-full bg-black flex items-center justify-center">
        <video
          src={src}
          controls
          preload="metadata"
          className="h-full w-full object-contain"
        >
          Your browser does not support HTML5 video playback.
        </video>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800 bg-[#101827] px-4 py-2.5 text-xs text-[#94A3B8]">
        <span className="flex items-center gap-2 font-medium text-[#F8FAFC] truncate max-w-[70%]">
          <Film className="h-3.5 w-3.5 shrink-0 text-[#10B981]" />
          <span className="truncate">{fileName}</span>
        </span>
        <span className="font-mono tabular-nums">{formatBytes(fileSizeBytes)}</span>
      </div>
    </div>
  );
}
