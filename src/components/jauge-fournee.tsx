import { GAUGE_HINT, GAUGE_NAME, gaugeTone } from "@/lib/coffrets/rules";
import { cn } from "@/lib/cn";

const FILL = {
  moss: "bg-moss",
  apricot: "bg-apricot",
  strawberry: "bg-strawberry",
} as const;

const LABEL = {
  moss: "text-moss",
  apricot: "text-copper",
  strawberry: "text-strawberry",
} as const;

export function JaugeFournee({
  used,
  capacity,
  pending = 0,
  title,
}: {
  used: number;
  capacity: number;
  pending?: number;
  title?: string;
}) {
  const safeCapacity = Math.max(capacity, 1);
  const total = Math.min(used + pending, safeCapacity);
  const ratio = total / safeCapacity;
  const tone = gaugeTone(ratio);
  const overflow = used + pending > capacity;

  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <p className="font-display text-2xl">{title ?? "Jauge de fournée"}</p>
        <p className={cn("text-sm font-semibold tabular-nums", LABEL[tone])}>{GAUGE_NAME[tone]}</p>
      </div>
      <div
        className="mt-3 h-3 overflow-hidden bg-parchment"
        role="meter"
        aria-valuemin={0}
        aria-valuemax={capacity}
        aria-valuenow={Math.min(used + pending, capacity)}
        aria-label="Occupation de la fournée"
      >
        <div className="flex h-full">
          <div className={cn("gauge-fill h-full", FILL[tone])} style={{ width: `${(used / safeCapacity) * 100}%` }} />
          {pending > 0 ? (
            <div
              className={cn("gauge-fill h-full opacity-60", FILL[tone])}
              style={{ width: `${(Math.max(0, Math.min(pending, capacity - used)) / safeCapacity) * 100}%` }}
            />
          ) : null}
        </div>
      </div>
      <div className="mt-2 flex flex-wrap items-baseline justify-between gap-2 text-sm text-muted">
        <p className="tabular-nums">
          {used + pending} / {capacity} places
          {pending > 0 ? ` · dont ${pending} pour ce coffret` : ""}
        </p>
        <p>{overflow ? "Capacité dépassée." : GAUGE_HINT[tone]}</p>
      </div>
      <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs tracking-wide text-muted uppercase">
        <li className="flex items-center gap-2">
          <span className="inline-block size-2.5 bg-moss" /> Machová
        </li>
        <li className="flex items-center gap-2">
          <span className="inline-block size-2.5 bg-apricot" /> Marhuľový Kvet
        </li>
        <li className="flex items-center gap-2">
          <span className="inline-block size-2.5 bg-strawberry" /> Lesná Jahoda
        </li>
      </ul>
    </div>
  );
}
