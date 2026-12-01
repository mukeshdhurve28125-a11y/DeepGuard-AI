import { Clock3 } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { FramePrediction, SuspiciousTimestamp } from '../types/detection';
import { formatSeconds } from '../utils/formatters';

interface TimelineProps {
  suspiciousTimestamps?: SuspiciousTimestamp[];
  framePredictions?: FramePrediction[];
}

export function Timeline({ suspiciousTimestamps, framePredictions }: TimelineProps) {
  const hasTimestamps = Array.isArray(suspiciousTimestamps) && suspiciousTimestamps.length > 0;
  const hasFrames = Array.isArray(framePredictions) && framePredictions.length > 0;

  return (
    <div className="rounded-xl border border-slate-800 bg-[#141F30] p-5 space-y-5">
      <div className="flex items-center justify-between gap-3 border-b border-slate-800 pb-3.5">
        <div className="flex items-center gap-2.5">
          <Clock3 className="h-4 w-4 text-[#10B981]" />
          <h4 className="text-sm font-semibold text-[#F8FAFC]">
            Suspicious Timestamps & Frame-Level Predictions
          </h4>
        </div>
        {hasTimestamps && (
          <span className="font-mono text-xs tabular-nums text-[#F59E0B]">
            {suspiciousTimestamps.length} flagged intervals
          </span>
        )}
      </div>

      {hasTimestamps ? (
        <div className="space-y-2">
          <p className="text-xs font-medium text-[#94A3B8]">Flagged Intervals</p>
          <div className="divide-y divide-slate-800 rounded-lg border border-slate-800 bg-[#101827]">
            {suspiciousTimestamps.map((ts, idx) => (
              <div
                key={`ts-${idx}`}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 text-xs"
              >
                <span className="font-mono tabular-nums text-[#F8FAFC]">
                  {formatSeconds(ts.start)}
                  {ts.end !== undefined ? ` – ${formatSeconds(ts.end)}` : ''}
                </span>
                {ts.reason && <span className="text-[#94A3B8] flex-1">{ts.reason}</span>}
                {typeof ts.score === 'number' && (
                  <span className="font-mono tabular-nums text-[#EF4444]">
                    {(ts.score <= 1 ? ts.score * 100 : ts.score).toFixed(1)}% anomaly
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>
      ) : (
        <p className="text-xs text-[#94A3B8]">
          No suspicious timestamp intervals were returned by the backend for this file.
        </p>
      )}

      {hasFrames ? (
        <div>
          <p className="mb-3 text-xs font-medium text-[#94A3B8]">Frame-Level Score Trajectory</p>
          <div className="h-52 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={framePredictions.map((fp) => ({
                  frame: `F${fp.frame}`,
                  fake:
                    typeof fp.fakeScore === 'number'
                      ? Number((fp.fakeScore <= 1 ? fp.fakeScore * 100 : fp.fakeScore).toFixed(1))
                      : 0,
                  real:
                    typeof fp.realScore === 'number'
                      ? Number((fp.realScore <= 1 ? fp.realScore * 100 : fp.realScore).toFixed(1))
                      : 0,
                }))}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="frame" stroke="#94A3B8" fontSize={11} />
                <YAxis stroke="#94A3B8" fontSize={11} domain={[0, 100]} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#101827',
                    borderColor: '#334155',
                    borderRadius: '8px',
                    color: '#F8FAFC',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="fake" name="Fake Score %" fill="#EF4444" radius={[3, 3, 0, 0]} />
                <Bar dataKey="real" name="Real Score %" fill="#10B981" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      ) : (
        <p className="text-xs text-[#94A3B8]">
          Frame-by-frame prediction arrays were not included in the backend response.
        </p>
      )}
    </div>
  );
}
