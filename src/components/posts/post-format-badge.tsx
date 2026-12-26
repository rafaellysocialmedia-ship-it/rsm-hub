import { CircleFadingPlus, Clapperboard, GalleryHorizontalEnd, Image, Newspaper, Radio, Video, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

type FormatStyle = { label: string; icon: LucideIcon; className: string; solid: string; edge: string };

/** Ícone e cor de cada formato de publicação (calendários e listas). */
const STYLES: { match: RegExp; style: FormatStyle }[] = [
  { match: /reel/i, style: { label: "Reels", icon: Clapperboard, className: "bg-rose-500/15 text-rose-700 dark:text-rose-300", solid: "bg-rose-500 text-white", edge: "border-l-rose-500" } },
  { match: /stor/i, style: { label: "Story", icon: CircleFadingPlus, className: "bg-amber-500/20 text-amber-800 dark:text-amber-200", solid: "bg-amber-500 text-white", edge: "border-l-amber-500" } },
  { match: /carros|carous/i, style: { label: "Carrossel", icon: GalleryHorizontalEnd, className: "bg-violet-500/15 text-violet-700 dark:text-violet-300", solid: "bg-violet-500 text-white", edge: "border-l-violet-500" } },
  { match: /feed|foto|imagem|post/i, style: { label: "Feed", icon: Image, className: "bg-sky-500/15 text-sky-700 dark:text-sky-300", solid: "bg-sky-500 text-white", edge: "border-l-sky-500" } },
  { match: /v[ií]deo/i, style: { label: "Vídeo", icon: Video, className: "bg-red-500/15 text-red-700 dark:text-red-300", solid: "bg-red-600 text-white", edge: "border-l-red-600" } },
  { match: /live/i, style: { label: "Live", icon: Radio, className: "bg-orange-500/15 text-orange-700 dark:text-orange-300", solid: "bg-orange-500 text-white", edge: "border-l-orange-500" } },
  { match: /artigo|blog/i, style: { label: "Artigo", icon: Newspaper, className: "bg-slate-500/15 text-slate-700 dark:text-slate-300", solid: "bg-slate-500 text-white", edge: "border-l-slate-500" } },
];

export function formatStyle(format: string | null | undefined): FormatStyle | null {
  if (!format?.trim()) return null;
  const hit = STYLES.find((s) => s.match.test(format));
  return hit ? { ...hit.style, label: format.trim() } : { label: format.trim(), icon: Image, className: "bg-muted text-muted-foreground", solid: "bg-muted-foreground text-background", edge: "border-l-border" };
}

/**
 * Selo do formato com ícone e cor próprios.
 * size "xs": só ícone + nome pequeno (calendário mensal); iconOnly: só o ícone (com nome no title).
 */
export function PostFormatBadge({
  format,
  size = "sm",
  iconOnly = false,
  className,
}: {
  format: string | null | undefined;
  size?: "xs" | "sm";
  iconOnly?: boolean;
  className?: string;
}) {
  const s = formatStyle(format);
  if (!s) return null;
  const Icon = s.icon;
  return (
    <span
      className={cn(
        "inline-flex min-w-0 max-w-full shrink-0 items-center gap-1 rounded-full font-semibold",
        size === "xs" ? "px-1.5 py-0.5 text-[9px]" : "px-2 py-0.5 text-[10px]",
        iconOnly ? cn("justify-center rounded-md p-0", size === "xs" ? "size-4" : "size-5", s.solid) : s.className,
        className,
      )}
      title={s.label}
      aria-label={iconOnly ? `Formato: ${s.label}` : undefined}
    >
      <Icon className={iconOnly ? (size === "xs" ? "size-3 shrink-0" : "size-3.5 shrink-0") : size === "xs" ? "size-2.5 shrink-0" : "size-3 shrink-0"} aria-hidden="true" />
      {!iconOnly && <span className="truncate">{s.label}</span>}
    </span>
  );
}

/** Legenda dos formatos (aparece acima do calendário). */
export function PostFormatLegend({ formats }: { formats: string[] }) {
  const seen = new Set<string>();
  const list = formats
    .map((f) => formatStyle(f))
    .filter((s): s is FormatStyle => !!s)
    .filter((s) => {
      const k = s.label.toLowerCase();
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  if (!list.length) return null;
  return (
    <div className="flex flex-wrap items-center gap-1.5" aria-label="Legenda dos formatos">
      {list.map((s) => (
        <PostFormatBadge key={s.label} format={s.label} />
      ))}
    </div>
  );
}
