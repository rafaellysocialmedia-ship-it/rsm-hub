import { CircleAlert, CircleCheck, DoorOpen, Hourglass, Sparkles, TriangleAlert } from "lucide-react";

import { SITUATION_META, type Situation } from "@/lib/client-lifecycle";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

const ICON: Record<Situation, typeof CircleCheck> = {
  needs_action: CircleAlert,
  attention: TriangleAlert,
  ok: CircleCheck,
  onboarding: Sparkles,
  leaving: Hourglass,
  closed: DoorOpen,
};

/** Selo de situação; o motivo aparece ao passar o mouse (e fica no aria-label). */
export function SituationBadge({ situation, reason, className }: { situation: Situation; reason: string; className?: string }) {
  const meta = SITUATION_META[situation];
  const Icon = ICON[situation];
  return (
    <TooltipProvider delayDuration={150}>
    <Tooltip>
      <TooltipTrigger asChild>
        <span
          tabIndex={0}
          aria-label={`${meta.label}: ${reason}`}
          className={cn(
            "inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
            meta.tone,
            className,
          )}
        >
          <Icon className="h-3 w-3" aria-hidden />
          {meta.label}
        </span>
      </TooltipTrigger>
      <TooltipContent className="max-w-xs">{reason}</TooltipContent>
    </Tooltip>
    </TooltipProvider>
  );
}
