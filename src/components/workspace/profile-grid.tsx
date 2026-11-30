import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import { Film, GripVertical, ImageIcon, Layers } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { postNetworks, stageOf, statusMeta, type Post } from "@/lib/posts";
import { ClientLogo } from "@/components/clients/client-logo";
import { refreshPostViews } from "@/components/posts/post-workspace";
import { useInstagramIdentity } from "@/hooks/use-instagram-preview";
import { cn } from "@/lib/utils";

type Cover = { url: string | null; video: boolean };

const isInstagramFeed = (p: Post) => {
  const nets = postNetworks(p);
  const onInstagram = nets.length === 0 || nets.some((n) => n.toLowerCase().includes("instagram"));
  return onInstagram && !(p.format ?? "").toLowerCase().includes("story");
};
const when = (p: Post) => `${p.scheduled_date ?? ""} ${p.scheduled_time ?? "99:99"}`;
const fmtDate = (p: Post) =>
  `${p.scheduled_date?.split("-").reverse().slice(0, 2).join("/") ?? ""}${p.scheduled_time ? ` ${p.scheduled_time.slice(0, 5)}` : ""}`;

/**
 * Grade do perfil (Lote 7): próximos posts e os últimos publicados em 3 colunas,
 * como no Instagram (mais recente no canto superior esquerdo). Arrastar um post
 * agendado sobre outro troca a data e a hora entre eles; o conteúdo não muda,
 * então a aprovação continua valendo.
 */
export function ProfileGrid({
  posts,
  clientId,
  today,
  canEdit,
  onOpen,
}: {
  posts: Post[];
  clientId?: string;
  today: string;
  canEdit: boolean;
  onOpen: (p: Post) => void;
}) {
  const qc = useQueryClient();
  const accountId = clientId ?? posts[0]?.client_id ?? null;
  const identity = useInstagramIdentity(accountId);
  const feed = posts.filter(isInstagramFeed);
  const upcoming = feed
    .filter(
      (p) =>
        p.scheduled_date &&
        p.scheduled_date >= today &&
        !["published", "archived", "rejected"].includes(p.status),
    )
    .sort((a, b) => when(b).localeCompare(when(a)));
  const published = feed
    .filter((p) => p.status === "published")
    .sort((a, b) => when(b).localeCompare(when(a)))
    .slice(0, 12);
  const undated = feed.filter(
    (p) => !p.scheduled_date && !["published", "archived", "rejected"].includes(p.status),
  ).length;
  const tiles = [...upcoming, ...published];
  const ids = tiles.map((p) => p.id);

  const covers = useQuery({
    queryKey: ["profile-grid-covers", ids],
    enabled: ids.length > 0,
    staleTime: 5 * 60 * 1000,
    queryFn: async () => {
      const { data: files, error } = await supabase
        .from("post_files")
        .select("post_id,storage_path,mime_type,sort_order,created_at")
        .in("post_id", ids)
        .order("sort_order")
        .order("created_at");
      if (error) throw error;
      const first = ids
        .map((id) => {
          const row = (files ?? []).filter((f) => f.post_id === id);
          return (
            row.find((f) => (f.mime_type ?? "").startsWith("image/")) ??
            row.find((f) => (f.mime_type ?? "").startsWith("video/"))
          );
        })
        .filter((f): f is NonNullable<typeof f> => !!f);
      if (!first.length) return {} as Record<string, Cover>;
      const { data: signed, error: e2 } = await supabase.storage
        .from("post-files")
        .createSignedUrls(
          first.map((f) => f.storage_path),
          3600,
        );
      if (e2) throw e2;
      return Object.fromEntries(
        first.map((f, i) => [
          f.post_id,
          { url: signed?.[i]?.signedUrl ?? null, video: (f.mime_type ?? "").startsWith("video/") },
        ]),
      ) as Record<string, Cover>;
    },
  });

  const movable = (p: Post) =>
    canEdit &&
    p.status !== "published" &&
    (!p.publication_source || p.publication_source === "manual");
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 6 } }),
    useSensor(KeyboardSensor),
  );
  const [active, setActive] = useState<Post | null>(null);
  const [busy, setBusy] = useState(false);
  const byId = new Map(tiles.map((p) => [p.id, p]));

  const save = (p: Pick<Post, "id" | "updated_at">, date: string | null, time: string | null) =>
    supabase.rpc("save_calendar_post", {
      _post_id: p.id,
      _expected_updated_at: p.updated_at,
      _patch: { scheduled_date: date, scheduled_time: time },
    });

  const swap = async (a: Post, b: Post) => {
    setBusy(true);
    try {
      const first = await save(a, b.scheduled_date, b.scheduled_time);
      if (first.error) throw first.error;
      const second = await save(b, a.scheduled_date, a.scheduled_time);
      if (second.error) {
        // Volta o primeiro para não deixar dois posts no mesmo horário.
        const savedA = first.data as unknown as Post;
        await save(savedA, a.scheduled_date, a.scheduled_time);
        throw second.error;
      }
      await refreshPostViews(qc);
      await qc.invalidateQueries({ queryKey: ["portal-calendar-posts"] });
      toast.success(`Ordem trocada: "${a.title}" agora em ${fmtDate(b)} e "${b.title}" em ${fmtDate(a)}.`, {
        description: "Só a data e a hora mudaram. A aprovação continua valendo.",
      });
    } catch (e) {
      toast.error((e as { message?: string })?.message || "Não foi possível trocar a ordem.");
    } finally {
      setBusy(false);
    }
  };

  const onDragEnd = (e: DragEndEvent) => {
    setActive(null);
    const a = byId.get(String(e.active.id));
    const b = e.over ? byId.get(String(e.over.id)) : undefined;
    if (!a || !b || a.id === b.id || !movable(a) || !movable(b) || busy) return;
    void swap(a, b);
  };

  return (
    <section className="space-y-3" aria-label="Grade do perfil">
      <div className="mx-auto max-w-[620px] overflow-hidden rounded-2xl border bg-card">
        <header className="flex items-center gap-3 border-b px-4 py-3">
          <ClientLogo path={identity.logo} name={identity.name} className="h-12 w-12 rounded-full" />
          <div className="min-w-0">
            <p className="truncate font-semibold">{identity.handle ?? identity.name}</p>
            <p className="text-xs text-muted-foreground">
              {upcoming.length} próximo(s) · {published.length} último(s) publicado(s)
            </p>
          </div>
        </header>
        {tiles.length === 0 ? (
          <p className="p-8 text-center text-sm text-muted-foreground">
            Nenhum post de feed com data para mostrar na grade.
          </p>
        ) : (
          <DndContext
            sensors={sensors}
            onDragStart={(e) => setActive(byId.get(String(e.active.id)) ?? null)}
            onDragCancel={() => setActive(null)}
            onDragEnd={onDragEnd}
          >
            <div className={cn("grid grid-cols-3 gap-0.5", busy && "pointer-events-none opacity-70")}>
              {tiles.map((p) => (
                <Tile
                  key={p.id}
                  post={p}
                  cover={covers.data?.[p.id]}
                  upcoming={p.status !== "published"}
                  draggable={movable(p)}
                  dropTarget={!!active && active.id !== p.id && movable(p)}
                  onOpen={() => onOpen(p)}
                />
              ))}
            </div>
            <DragOverlay>
              {active && (
                <div className="aspect-square w-40 overflow-hidden rounded-md shadow-xl ring-2 ring-brand-accent">
                  <CoverImage cover={covers.data?.[active.id]} title={active.title} />
                </div>
              )}
            </DragOverlay>
          </DndContext>
        )}
      </div>
      <p className="mx-auto max-w-[620px] text-xs text-muted-foreground">
        Mais recente no canto superior esquerdo, como no perfil.{" "}
        {canEdit
          ? "Arraste um post que ainda não foi publicado sobre outro para trocar a data e a hora entre eles."
          : "A ordem segue as datas planejadas."}
        {undated > 0 && ` ${undated} post(s) sem data não aparecem aqui.`} Stories ficam de fora.
      </p>
    </section>
  );
}

function CoverImage({ cover, title }: { cover?: Cover; title: string }) {
  if (!cover?.url)
    return (
      <div className="flex h-full w-full flex-col items-center justify-center gap-1 bg-muted p-2 text-muted-foreground">
        <ImageIcon className="h-5 w-5" aria-hidden />
        <span className="line-clamp-3 text-center text-[11px] leading-tight">{title}</span>
      </div>
    );
  return cover.video ? (
    <video src={cover.url} muted playsInline preload="metadata" className="h-full w-full object-cover" />
  ) : (
    <img src={cover.url} alt={title} loading="lazy" className="h-full w-full object-cover" />
  );
}

function Tile({
  post,
  cover,
  upcoming,
  draggable,
  dropTarget,
  onOpen,
}: {
  post: Post;
  cover?: Cover;
  upcoming: boolean;
  draggable: boolean;
  dropTarget: boolean;
  onOpen: () => void;
}) {
  const drag = useDraggable({ id: post.id, disabled: !draggable });
  const drop = useDroppable({ id: post.id, disabled: !draggable });
  const stage = statusMeta(post.status);
  const format = (post.format ?? "").toLowerCase();
  return (
    <div
      ref={(el) => {
        drag.setNodeRef(el);
        drop.setNodeRef(el);
      }}
      className={cn(
        "group relative aspect-square overflow-hidden bg-muted",
        drag.isDragging && "opacity-40",
        dropTarget && drop.isOver && "ring-4 ring-inset ring-brand-accent",
      )}
    >
      <button
        type="button"
        onClick={onOpen}
        aria-label={`${post.title}, ${stage.label}${post.scheduled_date ? `, ${fmtDate(post)}` : ""}`}
        className="block h-full w-full focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-primary"
      >
        <CoverImage cover={cover} title={post.title} />
      </button>
      {format.includes("carrossel") && (
        <Layers className="pointer-events-none absolute right-1.5 top-1.5 h-4 w-4 text-white drop-shadow" aria-hidden />
      )}
      {(format.includes("reels") || format.includes("vídeo")) && (
        <Film className="pointer-events-none absolute right-1.5 top-1.5 h-4 w-4 text-white drop-shadow" aria-hidden />
      )}
      <span
        className={cn(
          "pointer-events-none absolute inset-x-0 bottom-0 flex items-center gap-1 px-1.5 py-1 text-[10px] text-white",
          upcoming ? "bg-black/70" : "bg-black/40",
        )}
      >
        <span className={cn("h-1.5 w-1.5 shrink-0 rounded-full", stage.dot)} aria-hidden />
        <span className="truncate">
          <span className="hidden sm:inline">{upcoming ? stageOf(post.status).label : "Publicado"} · </span>
          {fmtDate(post)}
        </span>
      </span>
      {draggable && (
        <span
          {...drag.listeners}
          {...drag.attributes}
          aria-label={`Arrastar "${post.title}" para trocar a ordem`}
          className="absolute left-1 top-1 flex h-7 w-7 cursor-grab items-center justify-center rounded-md bg-black/55 text-white opacity-90 active:cursor-grabbing sm:opacity-0 sm:group-hover:opacity-100 sm:focus-visible:opacity-100"
        >
          <GripVertical className="h-4 w-4" aria-hidden />
        </span>
      )}
    </div>
  );
}
