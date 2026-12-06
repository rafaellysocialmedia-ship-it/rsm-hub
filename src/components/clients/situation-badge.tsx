import { CircleAlert, CircleCheck, DoorOpen, Hourglass, Snowflake, Sparkles, TriangleAlert } from "lucide-react";

import { ALERT_META, dateBR, SITUATION_META, type AlertLevel, type Situation } from "@/lib/client-lifecycle";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

const ICON: Record<Situation, typeof CircleCheck> = {
  onboarding: Sparkles,
  active: CircleCheck,
  frozen: Snowflake,
  leaving: Hourglass,
  closed: DoorOpen,
};

/** Selo de situação; o motivo aparece ao passar o mouse (e fica no aria-label). */
export function SituationBadge({
  situation,
  reason,
  reviewDate,
  className,
}: {
  situation: Situation;
  reason: string;
  /** Congelado: mostra a data de revisão no próprio selo. */
  reviewDate?: string | null;
  className?: string;
}) {
  const meta = SITUATION_META[situation];
  const Icon = ICON[situation];
  const label = situation === "frozen" && reviewDate ? `${meta.label} · revisão ${dateBR(reviewDate).slice(0, 5)}` : meta.label;
  return (
    <Hint text={reason}>
      <span
        tabIndex={0}
        aria-label={`${label}: ${reason}`}
        className={cn(
          "inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
          meta.tone,
          className,
        )}
      >
        <Icon className="h-3 w-3" aria-hidden />
        {label}
      </span>
    </Hint>
  );
}

/** Sinal de alerta ("Precisa de ação" ou "Atenção"), separado da situação. */
export function AlertChip({ level, reason, compact }: { level: AlertLevel | null; reason: string; compact?: boolean }) {
  if (!level) return null;
  const meta = ALERT_META[level];
  const Icon = level === "urgent" ? CircleAlert : TriangleAlert;
  return (
    <Hint text={reason}>
      <span
        tabIndex={0}
        aria-label={`${meta.label}: ${reason}`}
        className={cn(
          "inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
          meta.tone,
        )}
      >
        <Icon className="h-3 w-3" aria-hidden />
        {compact ? null : meta.label}
      </span>
    </Hint>
  );
}

function Hint({ text, children }: { text: string; children: React.ReactNode }) {
  return (
    <TooltipProvider delayDuration={150}>
      <Tooltip>
        <TooltipTrigger asChild>{children}</TooltipTrigger>
        <TooltipContent className="max-w-xs">{text}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}
