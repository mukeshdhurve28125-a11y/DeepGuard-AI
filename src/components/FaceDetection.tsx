import { ScanFace } from 'lucide-react';
import type { DetectedFace } from '../types/detection';

interface FaceDetectionProps {
  faces?: DetectedFace[];
}

export function FaceDetection({ faces }: FaceDetectionProps) {
  const hasFaces = Array.isArray(faces) && faces.length > 0;

  return (
    <div className="rounded-xl border border-slate-800 bg-[#141F30] p-5">
      <div className="flex items-center justify-between gap-3 border-b border-slate-800 pb-3.5">
        <div className="flex items-center gap-2.5">
          <ScanFace className="h-4 w-4 text-[#10B981]" />
          <h4 className="text-sm font-semibold text-[#F8FAFC]">Detected Faces</h4>
        </div>
        {hasFaces && (
          <span className="font-mono text-xs tabular-nums text-[#94A3B8]">
            {faces.length} {faces.length === 1 ? 'region' : 'regions'}
          </span>
        )}
      </div>

      {hasFaces ? (
        <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {faces.map((face, idx) => (
            <div
              key={face.id ?? `face-${idx}`}
              className="rounded-lg border border-slate-800 bg-[#101827] p-3.5 space-y-2"
            >
              {face.thumbnailUrl && (
                <img
                  src={face.thumbnailUrl}
                  alt={face.label || `Detected face ${idx + 1}`}
                  referrerPolicy="no-referrer"
                  className="h-28 w-full rounded-md object-cover bg-black"
                />
              )}
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[#F8FAFC]">
                  {face.label || `Face Region #${idx + 1}`}
                </span>
                {typeof face.confidence === 'number' && (
                  <span className="font-mono tabular-nums text-[#34D399]">
                    {(face.confidence <= 1 ? face.confidence * 100 : face.confidence).toFixed(1)}%
                  </span>
                )}
              </div>
              {face.frameIndex !== undefined && (
                <p className="font-mono text-[11px] tabular-nums text-[#94A3B8]">
                  Frame {face.frameIndex}
                </p>
              )}
              {Array.isArray(face.box) && face.box.length === 4 && (
                <p className="font-mono text-[11px] tabular-nums text-[#94A3B8]">
                  Box [{face.box.map((n) => Math.round(n)).join(', ')}]
                </p>
              )}
            </div>
          ))}
        </div>
      ) : (
        <p className="mt-4 text-xs leading-relaxed text-[#94A3B8]">
          No face region bounding boxes or face crop thumbnails were returned by the backend for this
          analysis.
        </p>
      )}
    </div>
  );
}
