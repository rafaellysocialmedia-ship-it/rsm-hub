import { useMemo } from "react";
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  useSensor,
  useSensors,
  useDraggable,
  useDroppable,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { useState } from "react";
import { Plus } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { POST_STATUS, stageOf, statusForStage, type Post, type PostStatus } from "@/lib/posts";
import { PostCard } from "../post-card";
import { cn } from "@/lib/utils";
import { useIsMobile } from "@/hooks/use-mobile";
import { useRememberedState } from "@/hooks/use-remembered-state";
import { StageTabs } from "@/components/stage-tabs";

type Props = {
  posts: Post[];
  clientMap: Map<string, string>;
  onOpen: (post: Post) => void;
  onStatusChange: (id: string, status: PostStatus) => void;
  onAdd?: (status: PostStatus) => void;
};

export function KanbanView({ posts, clientMap, onOpen, onStatusChange, onAdd }: Props) {
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));
  const [activeId, setActiveId] = useState<string | null>(null);

  const grouped = useMemo(() => {
    const m = new Map<PostStatus, Post[]>();
    POST_STATUS.forEach((s) => m.set(s.value, []));
    posts.forEach((p) => m.get(stageOf(p.status).value)?.push(p));
    return m;
  }, [posts]);

  const active = posts.find((p) => p.id === activeId) ?? null;
  const isMobile = useIsMobile();
  // Celular: uma etapa por vez, escolhida nas abas (lembrada entre visitas).
  const [stage, setStage] = useRememberedState<string>("rsm:conteudo:quadro:etapa", "");
  const currentStage =
    POST_STATUS.find((s) => s.value === stage)?.value ??
    POST_STATUS.find((s) => (grouped.get(s.value)?.length ?? 0) > 0)?.value ??
    POST_STATUS[0].value;

  function handleDragStart(e: DragStartEvent) {
    setActiveId(String(e.active.id));
  }
  function handleDragEnd(e: DragEndEvent) {
    setActiveId(null);
    const id = String(e.active.id);
    const over = e.over?.id ? String(e.over.id) : null;
    if (!over) return;
    const stageValue = over as PostStatus;
    const post = posts.find((p) => p.id === id);
    // Soltar na mesma etapa não muda nada (ex.: Ajuste solicitado continua em Produção).
    if (!post || stageOf(post.status).value === stageValue) return;
    onStatusChange(id, statusForStage(stageValue, post));
  }

  return (
    <DndContext sensors={sensors} onDragStart={handleDragStart} onDragEnd={handleDragEnd}>
      {isMobile && (
        <StageTabs
          label="Etapas do quadro"
          value={currentStage}
          onChange={setStage}
          stages={POST_STATUS.map((s) => ({
            id: s.value,
            label: s.label,
            dot: s.dot,
            count: grouped.get(s.value)?.length ?? 0,
          }))}
        />
      )}
      <div className={isMobile ? "pb-3" : "flex gap-2.5 overflow-x-auto pb-3"}>
        {POST_STATUS.filter((s) => !isMobile || s.value === currentStage).map((s) => (
          <Column
            key={s.value}
            status={s.value}
            label={s.label}
            dot={s.dot}
            posts={grouped.get(s.value) ?? []}
            clientMap={clientMap}
            onOpen={onOpen}
            onAdd={onAdd ? () => onAdd(s.value) : undefined}
            fullWidth={isMobile}
          />
        ))}
      </div>
      <DragOverlay>
        {active && (
          <div className="w-60">
            <PostCard post={active} clientName={active.client_id ? clientMap.get(active.client_id) : undefined} dragging />
          </div>
        )}
      </DragOverlay>
    </DndContext>
  );
}

function Column({
  status, label, dot, posts, clientMap, onOpen, onAdd, fullWidth = false,
}: {
  status: PostStatus; label: string; dot: string;
  posts: Post[]; clientMap: Map<string, string>;
  onOpen: (p: Post) => void; onAdd?: () => void; fullWidth?: boolean;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: status });
  return (
    <div className={cn("flex shrink-0 flex-col", fullWidth ? "w-full" : "w-60")}>
      <div className="mb-1.5 flex items-center justify-between px-1">
        <div className="flex items-center gap-2">
          <span className={cn("h-2 w-2 rounded-full", dot)} />
          <span className="text-xs font-medium">{label}</span>
          <Badge variant="secondary" className="h-5 px-1.5 text-[10px]">{posts.length}</Badge>
        </div>
        {onAdd && (
          <Button size="icon" variant="ghost" className={fullWidth ? "size-10" : "h-6 w-6"} aria-label={`Nova publicação em ${label}`} onClick={onAdd}>
          <Plus className="h-3.5 w-3.5" />
        </Button>
        )}
      </div>
      <div
        ref={setNodeRef}
        className={cn(
          "flex-1 space-y-1.5 rounded-lg border border-transparent p-1.5 transition-colors",
          isOver && "border-primary/40 bg-primary/5",
        )}
      >
        {posts.map((p) => (
          <Draggable key={p.id} id={p.id}>
            <PostCard
              post={p}
              clientName={p.client_id ? clientMap.get(p.client_id) : undefined}
              onClick={() => onOpen(p)}
            />
          </Draggable>
        ))}
        {posts.length === 0 && (
          <p className="rounded-md border border-dashed border-border py-6 text-center text-[11px] text-muted-foreground">
            {fullWidth ? "Nenhuma publicação nesta etapa." : "Solte aqui"}
          </p>
        )}
      </div>
    </div>
  );
}

function Draggable({ id, children }: { id: string; children: React.ReactNode }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id });
  return (
    <div
      ref={setNodeRef}
      {...attributes}
      {...listeners}
      className={cn(isDragging && "opacity-30")}
    >
      {children}
    </div>
  );
}
