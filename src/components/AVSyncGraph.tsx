import { Activity } from 'lucide-react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { AVSyncPoint } from '../types/detection';

interface AVSyncGraphProps {
  series?: AVSyncPoint[];
}

export function AVSyncGraph({ series }: AVSyncGraphProps) {
  const hasSeries = Array.isArray(series) && series.length > 0;

  return (
    <div className="rounded-xl border border-slate-800 bg-[#141F30] p-5">
      <div className="flex items-center gap-2.5 border-b border-slate-800 pb-3.5">
        <Activity className="h-4 w-4 text-[#10B981]" />
        <h4 className="text-sm font-semibold text-[#F8FAFC]">
          Audio-Visual Synchronization Timeline
        </h4>
      </div>

      {hasSeries ? (
        <div className="mt-4 h-56 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={series}>
              <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
              <XAxis dataKey="time" stroke="#94A3B8" fontSize={11} unit="s" />
              <YAxis stroke="#94A3B8" fontSize={11} />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#101827',
                  borderColor: '#334155',
                  borderRadius: '8px',
                  color: '#F8FAFC',
                  fontSize: '12px',
                }}
              />
              <Line
                type="monotone"
                dataKey="syncScore"
                name="AV Sync"
                stroke="#10B981"
                strokeWidth={2}
                dot={false}
              />
              <Line
                type="monotone"
                dataKey="audioEnergy"
                name="Audio Energy"
                stroke="#34D399"
                strokeWidth={1.5}
                dot={false}
              />
              <Line
                type="monotone"
                dataKey="lipMotion"
                name="Lip Motion"
                stroke="#F59E0B"
                strokeWidth={1.5}
                dot={false}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      ) : (
        <p className="mt-4 text-xs leading-relaxed text-[#94A3B8]">
          Time-series audio-visual correlation vectors were not returned in this backend payload.
          The measured offset, SyncNet confidence, and distance are shown in the modality breakdown
          above when available.
        </p>
      )}
    </div>
  );
}
