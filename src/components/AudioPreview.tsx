import { Volume2 } from 'lucide-react';
import { formatBytes } from '../utils/formatters';

interface AudioPreviewProps {
  src: string;
  fileName: string;
  fileSizeBytes?: number;
}

export function AudioPreview({ src, fileName, fileSizeBytes }: AudioPreviewProps) {
  return (
    <div className="rounded-xl border border-slate-800 bg-[#101827] p-5">
      <div className="flex items-center justify-between gap-3 pb-4 border-b border-slate-800/80">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[#10B981]/30 bg-[#10B981]/10 text-[#10B981]">
            <Volume2 className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-medium text-[#F8FAFC]">{fileName}</p>
            <p className="text-xs text-[#94A3B8] tabular-nums">
              Audio Stream · {formatBytes(fileSizeBytes)}
            </p>
          </div>
        </div>
      </div>

      <div className="mt-4">
        <audio src={src} controls preload="metadata" className="w-full">
          Your browser does not support HTML5 audio playback.
        </audio>
      </div>
    </div>
  );
}
