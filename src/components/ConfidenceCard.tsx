import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';

interface ConfidenceCardProps {
  realProbability: number | null;
  fakeProbability: number | null;
  confidence: number | null;
  isManipulated: boolean;
}

export function ConfidenceCard({
  realProbability,
  fakeProbability,
  confidence,
  isManipulated,
}: ConfidenceCardProps) {
  const hasProbabilities =
    realProbability !== null && fakeProbability !== null && confidence !== null;

  if (!hasProbabilities) {
    return (
      <div className="rounded-xl border border-slate-800/90 bg-[#141F30] p-5 flex flex-col justify-between">
        <div>
          <h4 className="text-sm font-semibold text-[#F8FAFC]">Probability Distribution</h4>
          <p className="mt-1 font-mono text-xs text-[#F59E0B]">MODEL_NOT_CONFIGURED</p>
        </div>
        <div className="mt-4 rounded-lg border border-slate-800 bg-[#101827] p-4">
          <p className="text-xs leading-relaxed text-[#94A3B8]">
            No validated deepfake weights are active for this modality. DeepGuard AI refuses to
            fabricate probability charts or classify media without real inference outputs.
          </p>
        </div>
      </div>
    );
  }

  const data = [
    { name: 'Real Probability', value: Number(realProbability.toFixed(1)), color: '#10B981' },
    { name: 'Fake Probability', value: Number(fakeProbability.toFixed(1)), color: '#EF4444' },
  ];

  return (
    <div className="rounded-xl border border-slate-800/90 bg-[#141F30] p-5">
      <div className="flex items-baseline justify-between gap-2">
        <h4 className="text-sm font-semibold text-[#F8FAFC]">Probability Distribution</h4>
        <span className="font-mono text-xs tabular-nums text-[#94A3B8]">
          Confidence: {confidence.toFixed(1)}%
        </span>
      </div>

      <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 items-center gap-4">
        <div className="h-44 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={data}
                dataKey="value"
                nameKey="name"
                cx="50%"
                cy="50%"
                innerRadius={44}
                outerRadius={66}
                paddingAngle={3}
                stroke="none"
              >
                {data.map((entry) => (
                  <Cell key={entry.name} fill={entry.color} />
                ))}
              </Pie>
              <Tooltip
                contentStyle={{
                  backgroundColor: '#101827',
                  borderColor: '#334155',
                  borderRadius: '8px',
                  color: '#F8FAFC',
                  fontSize: '12px',
                }}
                formatter={(val) => `${Number(val ?? 0).toFixed(1)}%`}
              />
            </PieChart>
          </ResponsiveContainer>
        </div>

        <div className="space-y-3">
          <div>
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#94A3B8]">Authentic / Real</span>
              <span className="font-mono font-semibold tabular-nums text-[#10B981]">
                {realProbability.toFixed(1)}%
              </span>
            </div>
            <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-[#080D18]">
              <div
                className="h-full rounded-full bg-[#10B981]"
                style={{ width: `${Math.min(100, Math.max(0, realProbability))}%` }}
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#94A3B8]">Manipulated / Fake</span>
              <span className="font-mono font-semibold tabular-nums text-[#EF4444]">
                {fakeProbability.toFixed(1)}%
              </span>
            </div>
            <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-[#080D18]">
              <div
                className="h-full rounded-full bg-[#EF4444]"
                style={{ width: `${Math.min(100, Math.max(0, fakeProbability))}%` }}
              />
            </div>
          </div>

          <p className="pt-1 text-xs leading-relaxed text-[#94A3B8]">
            {isManipulated
              ? 'Elevated manipulation probability detected across evaluated streams.'
              : 'Signal characteristics align more closely with authentic media.'}
          </p>
        </div>
      </div>
    </div>
  );
}
