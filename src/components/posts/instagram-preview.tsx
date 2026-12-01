import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Bookmark,
  ChevronLeft,
  ChevronRight,
  Heart,
  ImageIcon,
  MessageCircle,
  MoreHorizontal,
  Music2,
  Send,
} from "lucide-react";
import { ClientLogo } from "@/components/clients/client-logo";
import { cn } from "@/lib/utils";
import {
  FEED_RATIOS,
  IG_CAPTION_FOLD,
  IG_KIND_LABEL,
  closestFeedRatio,
  fullCaption,
  igKindOf,
  igWarnings,
  type FeedRatioKey,
  type IgKind,
  type MediaMeta,
} from "@/lib/instagram";
import { useInstagramIdentity, useMediaMeta, type IgIdentity } from "@/hooks/use-instagram-preview";

export type PreviewMedia = { url: string | null; mime: string | null; name?: string };

type Props = {
  clientId?: string | null;
  clientName?: string;
  format: string | null | undefined;
  caption: string | null | undefined;
  hashtags: string | null | undefined;
  media: PreviewMedia[];
  scheduledDate?: string | null;
  scheduledTime?: string | null;
  className?: string;
  /** Mostra a escolha de formato (Feed, Carrossel, Reels, Story). */
  allowKindSwitch?: boolean;
  published?: boolean;
  /** Equipe: avisa quando o @ não está cadastrado em Acessos. */
  showMissingHandleHint?: boolean;
  /** Identidade já conhecida (ex.: link público, sem acesso à ficha). */
  identity?: IgIdentity;
};

/**
 * Prévia do post no formato do Instagram (Lote 7). Atualiza com o texto e a
 * mídia do editor. Só visual: não grava nada.
 */
export function InstagramPreview({
  clientId,
  clientName,
  format,
  caption,
  hashtags,
  media,
  scheduledDate,
  scheduledTime,
  className,
  allowKindSwitch = true,
  published = false,
  showMissingHandleHint = false,
  identity: identityOverride,
}: Props) {
  const fetched = useInstagramIdentity(identityOverride ? null : clientId, clientName);
  const identity = identityOverride ?? fetched;
  const items = useMemo(
    () =>
      media
        .filter((m) => (m.mime ?? "").startsWith("image/") || (m.mime ?? "").startsWith("video/"))
        .map((m) => ({ url: m.url, video: (m.mime ?? "").startsWith("video/") })),
    [media],
  );
  const meta = useMediaMeta(items);
  const detected = igKindOf(format, items.length);
  const [override, setOverride] = useState<IgKind | null>(null);
  useEffect(() => setOverride(null), [format]);
  const kind = override ?? detected;
  const text = fullCaption(caption, hashtags);
  const warnings = igWarnings(kind, text, meta);

  return (
    <div className={cn("space-y-3", className)}>
      {allowKindSwitch && (
        <div role="group" aria-label="Formato da prévia" className="flex flex-wrap gap-1">
          {(Object.keys(IG_KIND_LABEL) as IgKind[]).map((k) => (
            <button
              key={k}
              type="button"
              aria-pressed={kind === k}
              onClick={() => setOverride(k === detected ? null : k)}
              className={cn(
                "h-8 rounded-full border px-3 text-xs transition-colors",
                kind === k
                  ? "border-brand bg-brand text-white"
                  : "border-border bg-background text-muted-foreground hover:text-foreground",
              )}
            >
              {IG_KIND_LABEL[k]}
              {k === detected && kind !== k ? " · do post" : ""}
            </button>
          ))}
        </div>
      )}
      {kind === "feed" || kind === "carrossel" ? (
        <FeedPost
          identity={identity}
          kind={kind}
          items={meta}
          text={text}
          scheduledDate={scheduledDate}
          scheduledTime={scheduledTime}
          published={published}
          hint={showMissingHandleHint}
        />
      ) : kind === "reels" ? (
        <ReelsFrame identity={identity} items={meta} text={text} />
      ) : (
        <StoryFrame identity={identity} items={meta} />
      )}
      {warnings.length > 0 && (
        <ul aria-label="Avisos da prévia" className="space-y-1.5">
          {warnings.map((w) => (
            <li
              key={w.key}
              className="flex gap-2 rounded-md border border-amber-500/40 bg-amber-500/5 px-2.5 py-2 text-xs text-amber-900"
            >
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
              {w.text}
            </li>
          ))}
        </ul>
      )}
      <p className="text-[11px] text-muted-foreground">
        Simulação. O Instagram pode variar um pouco conforme o aparelho. Avisos não impedem salvar
        nem aprovar.
      </p>
    </div>
  );
}

function Avatar({ identity, size = "h-8 w-8", ring = true }: { identity: IgIdentity; size?: string; ring?: boolean }) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 rounded-full",
        ring && "bg-gradient-to-tr from-amber-400 via-pink-500 to-purple-600 p-[2px]",
      )}
    >
      <span className="rounded-full bg-white p-[1.5px]">
        <ClientLogo path={identity.logo} name={identity.name} className={cn(size, "rounded-full text-[10px]")} />
      </span>
    </span>
  );
}

const displayName = (identity: IgIdentity) => identity.handle ?? identity.name;

function Caption({ identity, text, light = false, lines }: { identity: IgIdentity; text: string; light?: boolean; lines?: number }) {
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [text]);
  if (!text) {
    return (
      <p className={cn("text-[13px]", light ? "text-white/70" : "text-neutral-400")}>
        <span className={cn("mr-1 font-semibold", light ? "text-white" : "text-neutral-900")}>{displayName(identity)}</span>
        Sem legenda ainda
      </p>
    );
  }
  const long = text.length > IG_CAPTION_FOLD;
  const shown = open || !long ? text : text.slice(0, IG_CAPTION_FOLD).trimEnd();
  return (
    <p
      className={cn(
        "whitespace-pre-line break-words text-[13px] leading-[18px]",
        light ? "text-white" : "text-neutral-900",
        !open && lines === 1 && "line-clamp-1",
      )}
    >
      <span className="mr-1 font-semibold">{displayName(identity)}</span>
      {renderTags(shown, light)}
      {long && !open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className={cn("ml-0.5", light ? "text-white/70" : "text-neutral-500")}
        >
          … mais
        </button>
      )}
    </p>
  );
}

function renderTags(text: string, light: boolean) {
  return text.split(/(#[\p{L}\p{N}_]+|@[A-Za-z0-9._]+)/u).map((part, i) =>
    /^[#@]/.test(part) ? (
      <span key={i} className={light ? "font-medium text-white" : "text-[#00376b]"}>
        {part}
      </span>
    ) : (
      part
    ),
  );
}

function MediaFill({ item, alt, className }: { item?: MediaMeta; alt: string; className?: string }) {
  if (!item?.url) {
    return (
      <div className={cn("flex h-full w-full flex-col items-center justify-center gap-2 bg-neutral-100 text-neutral-400", className)}>
        <ImageIcon className="h-8 w-8" aria-hidden />
        <span className="text-xs">Sem mídia anexada</span>
      </div>
    );
  }
  return item.video ? (
    <video
      src={item.url}
      muted
      loop
      autoPlay
      playsInline
      preload="metadata"
      aria-label={alt}
      className={cn("h-full w-full object-cover", className)}
    />
  ) : (
    <img src={item.url} alt={alt} className={cn("h-full w-full object-cover", className)} />
  );
}

function FeedPost({
  identity,
  kind,
  items,
  text,
  scheduledDate,
  scheduledTime,
  published,
  hint,
}: {
  published?: boolean;
  hint?: boolean;
  identity: IgIdentity;
  kind: "feed" | "carrossel";
  items: MediaMeta[];
  text: string;
  scheduledDate?: string | null;
  scheduledTime?: string | null;
}) {
  const first = items[0];
  const natural = first?.width && first?.height ? first.width / first.height : null;
  const auto = closestFeedRatio(natural);
  const [ratioKey, setRatioKey] = useState<FeedRatioKey | null>(null);
  useEffect(() => setRatioKey(null), [first?.url]);
  const ratio = FEED_RATIOS.find((r) => r.key === (ratioKey ?? auto))!;
  const slides = kind === "carrossel" ? (items.length ? items : [undefined, undefined]) : [first];
  const [index, setIndex] = useState(0);
  const track = useRef<HTMLDivElement>(null);
  useEffect(() => {
    setIndex(0);
    track.current?.scrollTo({ left: 0 });
  }, [slides.length, kind]);
  const goTo = (i: number) => {
    const el = track.current;
    if (!el) return;
    const next = Math.max(0, Math.min(slides.length - 1, i));
    el.scrollTo({ left: next * el.clientWidth, behavior: "smooth" });
    setIndex(next);
  };
  const cropped =
    natural && Math.abs(natural - ratio.value) > 0.02
      ? `A mídia original é ${first!.width}×${first!.height}; em ${ratio.label} a parte de fora fica cortada.`
      : null;

  return (
    <div className="space-y-2">
      <div role="group" aria-label="Proporção do feed" className="flex items-center gap-1 text-xs">
        <span className="mr-1 text-muted-foreground">Proporção:</span>
        {FEED_RATIOS.map((r) => (
          <button
            key={r.key}
            type="button"
            aria-pressed={ratio.key === r.key}
            onClick={() => setRatioKey(r.key === auto ? null : r.key)}
            className={cn(
              "h-7 rounded-md border px-2",
              ratio.key === r.key ? "border-foreground bg-foreground text-background" : "border-border bg-background",
            )}
          >
            {r.label}
          </button>
        ))}
      </div>
      <article
        aria-label={`Prévia do ${kind === "carrossel" ? "carrossel" : "post"} no feed`}
        className="mx-auto w-full max-w-[380px] overflow-hidden rounded-xl border border-neutral-200 bg-white text-neutral-900 shadow-sm"
      >
        <header className="flex items-center gap-2.5 px-3 py-2.5">
          <Avatar identity={identity} />
          <div className="min-w-0 flex-1 leading-tight">
            <p className="truncate text-[13px] font-semibold">{displayName(identity)}</p>
            {!identity.handle && hint && (
              <p className="truncate text-[11px] text-neutral-500">@ não cadastrado em Acessos do cliente</p>
            )}
          </div>
          <MoreHorizontal className="h-5 w-5 text-neutral-700" aria-hidden />
        </header>
        <div className="relative">
          <div
            ref={track}
            onScroll={(e) => {
              const el = e.currentTarget;
              setIndex(Math.round(el.scrollLeft / Math.max(1, el.clientWidth)));
            }}
            className="flex snap-x snap-mandatory overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            {slides.map((s, i) => (
              <div
                key={i}
                className="w-full shrink-0 snap-center overflow-hidden bg-neutral-100"
                style={{ aspectRatio: String(ratio.value) }}
              >
                <MediaFill item={s} alt={`Mídia ${i + 1}`} />
              </div>
            ))}
          </div>
          {kind === "carrossel" && (
            <>
              <span className="absolute right-3 top-3 rounded-full bg-neutral-900/70 px-2 py-0.5 text-[12px] font-medium text-white">
                {index + 1}/{slides.length}
              </span>
              {index > 0 && (
                <button
                  type="button"
                  aria-label="Slide anterior"
                  onClick={() => goTo(index - 1)}
                  className="absolute left-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 shadow"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
              )}
              {index < slides.length - 1 && (
                <button
                  type="button"
                  aria-label="Próximo slide"
                  onClick={() => goTo(index + 1)}
                  className="absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 shadow"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              )}
            </>
          )}
        </div>
        <div className="relative flex items-center gap-4 px-3 pb-1 pt-2.5">
          <Heart className="h-6 w-6" aria-label="Curtir" />
          <MessageCircle className="h-6 w-6 -scale-x-100" aria-label="Comentar" />
          <Send className="h-6 w-6" aria-label="Compartilhar" />
          {kind === "carrossel" && slides.length > 1 && (
            <div className="absolute left-1/2 top-4 flex -translate-x-1/2 gap-1" aria-hidden>
              {slides.map((_, i) => (
                <span
                  key={i}
                  className={cn("h-1.5 w-1.5 rounded-full", i === index ? "bg-[#0095f6]" : "bg-neutral-300")}
                />
              ))}
            </div>
          )}
          <Bookmark className="ml-auto h-6 w-6" aria-label="Salvar" />
        </div>
        <div className="space-y-1 px-3 pb-3">
          <Caption identity={identity} text={text} />
          {scheduledDate && (
            <p className="text-[10px] uppercase tracking-wide text-neutral-400">
              {published ? "Publicado em" : "Programado para"} {scheduledDate.split("-").reverse().join("/")}
              {scheduledTime ? ` às ${scheduledTime.slice(0, 5)}` : ""}
            </p>
          )}
        </div>
      </article>
      {cropped && <p className="text-center text-[11px] text-muted-foreground">{cropped}</p>}
    </div>
  );
}

function PhoneFrame({ children, label }: { children: React.ReactNode; label: string }) {
  return (
    <div
      aria-label={label}
      role="group"
      className="relative mx-auto w-full max-w-[300px] overflow-hidden rounded-[28px] border-4 border-neutral-900 bg-black"
      style={{ aspectRatio: "9 / 16" }}
    >
      {children}
    </div>
  );
}

function ReelsFrame({ identity, items, text }: { identity: IgIdentity; items: MediaMeta[]; text: string }) {
  const [zones, setZones] = useState(true);
  const cover = items.find((i) => i.video) ?? items[0];
  return (
    <div className="space-y-2">
      <label className="flex items-center gap-2 text-xs text-muted-foreground">
        <input type="checkbox" checked={zones} onChange={(e) => setZones(e.target.checked)} />
        Mostrar a área que o Instagram cobre
      </label>
      <PhoneFrame label="Prévia do Reels em tela 9:16">
        <MediaFill item={cover} alt="Capa do Reels" />
        <div className="pointer-events-none absolute inset-x-0 top-0 flex items-center justify-between px-3 pt-3 text-white">
          <span className="text-sm font-semibold drop-shadow">Reels</span>
        </div>
        <div className="absolute bottom-16 right-2 flex flex-col items-center gap-4 text-white drop-shadow" aria-hidden>
          <Heart className="h-6 w-6" />
          <MessageCircle className="h-6 w-6 -scale-x-100" />
          <Send className="h-6 w-6" />
          <Bookmark className="h-6 w-6" />
        </div>
        <div className="absolute inset-x-0 bottom-0 space-y-1.5 bg-gradient-to-t from-black/70 to-transparent px-3 pb-4 pt-10 pr-12">
          <div className="flex items-center gap-2">
            <Avatar identity={identity} size="h-7 w-7" ring={false} />
            <span className="truncate text-[13px] font-semibold text-white">{displayName(identity)}</span>
            <span className="rounded-md border border-white/70 px-1.5 text-[11px] font-semibold text-white">Seguir</span>
          </div>
          <Caption identity={identity} text={text} light lines={1} />
          <p className="flex items-center gap-1 text-[11px] text-white/90">
            <Music2 className="h-3 w-3" aria-hidden /> Áudio original
          </p>
        </div>
        {zones && (
          <>
            <div
              className="pointer-events-none absolute inset-x-0 bottom-0 border-t-2 border-dashed border-red-400 bg-red-500/25"
              style={{ height: "22%" }}
            >
              <span className="absolute left-2 top-1 rounded bg-red-600 px-1.5 text-[10px] font-medium text-white">
                Legenda e botões cobrem esta área
              </span>
            </div>
            <div
              className="pointer-events-none absolute bottom-[22%] right-0 border-l-2 border-dashed border-red-400 bg-red-500/25"
              style={{ width: "16%", height: "40%" }}
            />
          </>
        )}
      </PhoneFrame>
      <p className="text-center text-[11px] text-muted-foreground">
        Mantenha textos e rostos fora das áreas em vermelho.
      </p>
    </div>
  );
}

function StoryFrame({ identity, items }: { identity: IgIdentity; items: MediaMeta[] }) {
  return (
    <div className="space-y-2">
      <PhoneFrame label="Prévia do Story em tela 9:16">
        <MediaFill item={items[0]} alt="Story" />
        <div className="absolute inset-x-0 top-0 space-y-2 px-2.5 pt-2.5">
          <div className="flex gap-1" aria-hidden>
            {(items.length > 1 ? items : [items[0]]).map((_, i) => (
              <span key={i} className={cn("h-0.5 flex-1 rounded-full", i === 0 ? "bg-white" : "bg-white/40")} />
            ))}
          </div>
          <div className="flex items-center gap-2 text-white drop-shadow">
            <Avatar identity={identity} size="h-7 w-7" ring={false} />
            <span className="truncate text-[13px] font-semibold">{displayName(identity)}</span>
            <span className="text-[12px] text-white/70">agora</span>
          </div>
        </div>
        <div className="absolute inset-x-3 bottom-3 flex items-center gap-3 text-white" aria-hidden>
          <span className="flex-1 rounded-full border border-white/70 px-3 py-1.5 text-[12px]">Enviar mensagem</span>
          <Heart className="h-5 w-5" />
          <Send className="h-5 w-5" />
        </div>
        <div
          className="pointer-events-none absolute inset-x-0 top-0 border-b-2 border-dashed border-sky-300 bg-sky-500/20"
          style={{ height: "14%" }}
        >
          <span className="absolute bottom-1 left-2 rounded bg-sky-700 px-1.5 text-[10px] font-medium text-white">
            Área de segurança: evite texto aqui
          </span>
        </div>
        <div
          className="pointer-events-none absolute inset-x-0 bottom-0 border-t-2 border-dashed border-sky-300 bg-sky-500/20"
          style={{ height: "20%" }}
        >
          <span className="absolute left-2 top-1 rounded bg-sky-700 px-1.5 text-[10px] font-medium text-white">
            Área de segurança: evite texto aqui
          </span>
        </div>
      </PhoneFrame>
      <p className="text-center text-[11px] text-muted-foreground">
        O topo e a base ficam cobertos pela barra do perfil e pela caixa de mensagem.
      </p>
    </div>
  );
}
