import { useMemo } from 'react';
import {
  ArrowRight,
  AudioWaveform,
  Clock,
  Cpu,
  FileImage,
  FileVideo,
  ScanSearch,
  ShieldAlert,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { AnalysisResult, BackendHealthStatus, PageRoute } from '../types/detection';
import { formatDurationMs, formatTimestamp } from '../utils/formatters';

interface DashboardProps {
  realRecords: AnalysisResult[];
  backendHealth: BackendHealthStatus | null;
  onNavigate: (route: PageRoute) => void;
  onSelectResult: (result: AnalysisResult) => void;
}

export function Dashboard({
  realRecords,
  backendHealth,
  onNavigate,
  onSelectResult,
}: DashboardProps) {
  const hasRealRecords = realRecords.length > 0;

  const stats = useMemo(() => {
    const total = realRecords.length;
    const manipulated = realRecords.filter((r) => r.isManipulated).length;
    const authentic = realRecords.filter(
      (r) => r.classification === 'Likely Real'
    ).length;
    const unconfigured = realRecords.filter(
      (r) => r.classification === 'MODEL_NOT_CONFIGURED'
    ).length;

    const timings = realRecords
      .map((r) => r.processingTimeMs)
      .filter((t): t is number => typeof t === 'number' && !Number.isNaN(t));

    const avgMs =
      timings.length > 0
        ? Math.round(timings.reduce((a, b) => a + b, 0) / timings.length)
        : null;

    return { total, manipulated, authentic, unconfigured, avgMs };
  }, [realRecords]);

  const distributionData = useMemo(() => {
    const buckets: Record<
      'video' | 'audio' | 'image',
      { authentic: number; manipulated: number; unconfigured: number }
    > = {
      video: { authentic: 0, manipulated: 0, unconfigured: 0 },
      audio: { authentic: 0, manipulated: 0, unconfigured: 0 },
      image: { authentic: 0, manipulated: 0, unconfigured: 0 },
    };

    for (const record of realRecords) {
      if (record.classification === 'MODEL_NOT_CONFIGURED') {
        buckets[record.mediaType].unconfigured += 1;
      } else if (record.isManipulated) {
        buckets[record.mediaType].manipulated += 1;
      } else {
        buckets[record.mediaType].authentic += 1;
      }
    }

    return [
      { label: 'Video', ...buckets.video },
      { label: 'Audio', ...buckets.audio },
      { label: 'Image', ...buckets.image },
    ];
  }, [realRecords]);

  const trendData = useMemo(
    () =>
      realRecords
        .slice(0, 8)
        .reverse()
        .map((record, index) => ({
          period: `#${index + 1}`,
          real:
            record.realProbability !== null
              ? Number(record.realProbability.toFixed(1))
              : 0,
          fake:
            record.fakeProbability !== null
              ? Number(record.fakeProbability.toFixed(1))
              : 0,
        })),
    [realRecords]
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#F8FAFC]">
            Verification Dashboard
          </h1>
          <p className="mt-1 text-sm text-[#94A3B8]">
            Cloud Firestore analysis telemetry, modality distribution, and detection engine status.
          </p>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('detection')}
          className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-[#10B981] px-4 py-2 text-sm font-semibold text-[#080D18] transition-colors hover:bg-[#34D399] whitespace-nowrap"
        >
          <ScanSearch className="h-4 w-4" />
          Analyze Media
        </button>
      </div>

      {!hasRealRecords ? (
        <div className="rounded-xl border border-slate-800 bg-[#141F30] px-6 py-14 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-[#101827] text-[#10B981]">
            <ScanSearch className="h-7 w-7" />
          </div>
          <h2 className="mt-5 text-lg font-semibold text-[#F8FAFC]">
            No analysis records found
          </h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-[#94A3B8]">
            Upload a video, audio, or image file to start an analysis. Your genuine
            analysis records will appear here after they are saved to Cloud Firestore.
          </p>
          <button
            type="button"
            onClick={() => onNavigate('detection')}
            className="mt-6 inline-flex items-center gap-2 rounded-lg bg-[#10B981] px-5 py-2.5 text-sm font-semibold text-[#080D18] hover:bg-[#34D399]"
          >
            Analyze Media
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {[
              {
                label: 'Video Detection',
                desc: 'MP4 · MOV · AVI · MKV',
                route: 'video-detection' as PageRoute,
                icon: FileVideo,
              },
              {
                label: 'Image Detection',
                desc: 'JPG · JPEG · PNG',
                route: 'image-detection' as PageRoute,
                icon: FileImage,
              },
              {
                label: 'Audio Detection',
                desc: 'MP3 · WAV Acoustics',
                route: 'audio-detection' as PageRoute,
                icon: AudioWaveform,
              },
              {
                label: 'Multimodal Engine',
                desc: 'All Streams + Gemini',
                route: 'detection' as PageRoute,
                icon: ScanSearch,
              },
            ].map((mod) => {
              const Icon = mod.icon;
              return (
                <button
                  key={mod.route}
                  type="button"
                  onClick={() => onNavigate(mod.route)}
                  className="flex items-center gap-3 rounded-xl border border-slate-800 bg-[#101827] p-4 text-left transition-colors hover:border-[#10B981]/40 hover:bg-[#141F30]"
                >
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-700 bg-[#141F30] text-[#10B981]">
                    <Icon className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[#F8FAFC] truncate">
                      {mod.label}
                    </p>
                    <p className="text-xs text-[#94A3B8] truncate">{mod.desc}</p>
                  </div>
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <div className="rounded-xl border border-slate-800 bg-[#141F30] p-5">
              <div className="flex items-center justify-between text-xs text-[#94A3B8]">
                <span>Total Analyses</span>
                <ScanSearch className="h-4 w-4 text-[#10B981]" />
              </div>
              <p className="mt-3 font-mono text-3xl font-semibold tabular-nums text-[#F8FAFC]">
                {stats.total}
              </p>
              <p className="mt-1 text-xs text-[#94A3B8]">Stored in Cloud Firestore</p>
            </div>

            <div className="rounded-xl border border-slate-800 bg-[#141F30] p-5">
              <div className="flex items-center justify-between text-xs text-[#94A3B8]">
                <span>Potentially Manipulated</span>
                <ShieldAlert className="h-4 w-4 text-[#EF4444]" />
              </div>
              <p className="mt-3 font-mono text-3xl font-semibold tabular-nums text-[#EF4444]">
                {stats.manipulated}
              </p>
              <p className="mt-1 text-xs text-[#94A3B8]">Flagged by configured models</p>
            </div>

            <div className="rounded-xl border border-slate-800 bg-[#141F30] p-5">
              <div className="flex items-center justify-between text-xs text-[#94A3B8]">
                <span>Model Registry Status</span>
                <Cpu className="h-4 w-4 text-[#F59E0B]" />
              </div>
              <p className="mt-3 font-mono text-sm font-semibold text-[#F8FAFC] truncate">
                {backendHealth?.modelStatus || 'MODEL_NOT_CONFIGURED'}
              </p>
              <p className="mt-2 text-xs text-[#94A3B8]">
                {stats.unconfigured} awaiting model configuration
              </p>
            </div>

            <div className="rounded-xl border border-slate-800 bg-[#141F30] p-5">
              <div className="flex items-center justify-between text-xs text-[#94A3B8]">
                <span>Average Pipeline Latency</span>
                <Clock className="h-4 w-4 text-[#34D399]" />
              </div>
              <p className="mt-3 font-mono text-3xl font-semibold tabular-nums text-[#F8FAFC]">
                {formatDurationMs(stats.avgMs)}
              </p>
              <p className="mt-1 text-xs text-[#94A3B8]">Mean validation &amp; inspection time</p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="rounded-xl border border-slate-800 bg-[#141F30] p-5">
              <div className="pb-4 border-b border-slate-800">
                <h2 className="text-base font-semibold text-[#F8FAFC]">
                  Inspections by Media Type
                </h2>
                <p className="text-xs text-[#94A3B8]">Firestore record breakdown</p>
              </div>

              <div className="mt-5 h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={distributionData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis dataKey="label" stroke="#94A3B8" fontSize={12} />
                    <YAxis stroke="#94A3B8" fontSize={12} allowDecimals={false} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#101827',
                        borderColor: '#334155',
                        borderRadius: '8px',
                        color: '#F8FAFC',
                        fontSize: '12px',
                      }}
                    />
                    <Bar dataKey="authentic" name="Likely Real" fill="#10B981" radius={[4, 4, 0, 0]} />
                    <Bar
                      dataKey="manipulated"
                      name="Potentially Manipulated"
                      fill="#EF4444"
                      radius={[4, 4, 0, 0]}
                    />
                    <Bar
                      dataKey="unconfigured"
                      name="MODEL_NOT_CONFIGURED"
                      fill="#F59E0B"
                      radius={[4, 4, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-[#141F30] p-5">
              <div className="pb-4 border-b border-slate-800">
                <h2 className="text-base font-semibold text-[#F8FAFC]">
                  Probability Trend Across Configured Runs
                </h2>
                <p className="text-xs text-[#94A3B8]">
                  Based on saved Firestore analysis records
                </p>
              </div>

              <div className="mt-5 h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={trendData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis dataKey="period" stroke="#94A3B8" fontSize={12} />
                    <YAxis stroke="#94A3B8" fontSize={12} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#101827',
                        borderColor: '#334155',
                        borderRadius: '8px',
                        color: '#F8FAFC',
                        fontSize: '12px',
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="real"
                      name="Real Prob %"
                      stroke="#10B981"
                      fill="#10B981"
                      fillOpacity={0.18}
                      strokeWidth={2}
                    />
                    <Area
                      type="monotone"
                      dataKey="fake"
                      name="Fake Prob %"
                      stroke="#EF4444"
                      fill="#EF4444"
                      fillOpacity={0.15}
                      strokeWidth={2}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-[#141F30] overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 px-6 py-4">
              <div>
                <h2 className="text-base font-semibold text-[#F8FAFC]">
                  Recent Verification Activity
                </h2>
                <p className="text-xs text-[#94A3B8]">
                  Synced from Cloud Firestore
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('history')}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#10B981] hover:text-[#34D399]"
              >
                View Full History
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-800 bg-[#101827] text-xs font-medium text-[#94A3B8]">
                  <tr>
                    <th className="px-6 py-3">Analysis ID</th>
                    <th className="px-6 py-3">File Name</th>
                    <th className="px-6 py-3">Media Type</th>
                    <th className="px-6 py-3">Status / Classification</th>
                    <th className="px-6 py-3 text-right">Confidence</th>
                    <th className="px-6 py-3">Date</th>
                    <th className="px-6 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {realRecords.slice(0, 6).map((item) => (
                    <tr key={item.id} className="transition-colors hover:bg-[#101827]/60">
                      <td className="px-6 py-3 font-mono text-xs text-[#94A3B8]">{item.id}</td>
                      <td className="px-6 py-3 font-medium text-[#F8FAFC] max-w-[220px] truncate">
                        {item.fileName}
                      </td>
                      <td className="px-6 py-3 capitalize text-xs text-[#94A3B8]">
                        {item.mediaType}
                      </td>
                      <td
                        className={`px-6 py-3 text-xs font-medium ${
                          item.classification === 'MODEL_NOT_CONFIGURED'
                            ? 'text-[#F59E0B]'
                            : item.isManipulated
                              ? 'text-[#EF4444]'
                              : 'text-[#10B981]'
                        }`}
                      >
                        {item.classification}
                      </td>
                      <td className="px-6 py-3 text-right font-mono text-xs tabular-nums text-[#F8FAFC]">
                        {item.confidence !== null
                          ? `${item.confidence.toFixed(1)}%`
                          : 'N/A'}
                      </td>
                      <td className="px-6 py-3 text-xs text-[#94A3B8] whitespace-nowrap">
                        {formatTimestamp(item.timestamp)}
                      </td>
                      <td className="px-6 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            onSelectResult(item);
                            onNavigate('results');
                          }}
                          className="text-xs font-medium text-[#10B981] hover:text-[#34D399] whitespace-nowrap"
                        >
                          View Details
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
