import type { LucideIcon } from 'lucide-react';

interface ScoreCardProps {
  title: string;
  subtitle: string;
  score: number | null;
  icon: LucideIcon;
  interpretation?: string;
}

export function ScoreCard({
  title,
  subtitle,
  score,
  icon: Icon,
  interpretation,
}: ScoreCardProps) {
  const hasScore = score !== null && !Number.isNaN(score);

  return (
    <div className="rounded-xl border border-slate-800/90 bg-[#141F30] p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h4 className="text-sm font-semibold text-[#F8FAFC]">{title}</h4>
          <p className="mt-0.5 text-xs text-[#94A3B8]">{subtitle}</p>
        </div>
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-700/70 bg-[#101827] text-[#10B981]">
          <Icon className="h-4 w-4" />
        </div>
      </div>

      {hasScore ? (
        <div className="mt-5">
          <div className="flex items-baseline justify-between">
            <span className="font-mono text-2xl font-semibold tabular-nums text-[#F8FAFC]">
              {score.toFixed(1)}%
            </span>
            {interpretation && (
              <span className="text-xs text-[#94A3B8]">{interpretation}</span>
            )}
          </div>
          <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-[#080D18]">
            <div
              className="h-full rounded-full bg-[#10B981] transition-all duration-300"
              style={{ width: `${Math.min(100, Math.max(0, score))}%` }}
            />
          </div>
        </div>
      ) : (
        <div className="mt-5 rounded-lg border border-slate-800 bg-[#101827] px-3.5 py-3">
          <p className="text-xs text-[#94A3B8]">
            Not applicable for this media type or not returned by the backend model.
          </p>
        </div>
      )}
    </div>
  );
}
