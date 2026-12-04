import { fmtHours } from "@/lib/time-tracking";
import { cn } from "@/lib/utils";

/** Horas usadas × previstas, com barra de progresso (âmbar a partir de 70%, vermelho acima de 100%). */
export function HoursBar({ used, planned, className }: { used: number; planned: number | null; className?: string }) {
  const p = planned && planned > 0 ? (used / planned) * 100 : null;
  return (
    <div className={cn("min-w-[150px]", className)}>
      <div className="flex justify-between text-xs">
        <span className="tabular-nums">
          {fmtHours(used)} {planned ? `de ${fmtHours(planned)}` : ""}
        </span>
        <span className={cn("tabular-nums text-muted-foreground", p != null && p > 100 && "font-semibold text-red-600", p != null && p >= 70 && p <= 100 && "text-amber-600")}>
          {p == null ? "sem previsão" : `${Math.round(p)}%`}
        </span>
      </div>
      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={p == null ? undefined : Math.round(p)} aria-valuemin={0} aria-valuemax={100}>
        <div
          className={cn("h-full rounded-full", p == null ? "bg-muted-foreground/30" : p > 100 ? "bg-red-500" : p >= 70 ? "bg-amber-500" : "bg-brand-accent")}
          style={{ width: `${Math.min(100, p ?? 0)}%` }}
        />
      </div>
    </div>
  );
}
