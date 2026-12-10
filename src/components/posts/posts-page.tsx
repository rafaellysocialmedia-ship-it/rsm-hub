import { matchesClients, selectedClients } from "@/lib/calendar-period";
import { usePostWorkspace } from "@/components/posts/post-workspace";
import { ContentFilters } from "@/components/posts/content-filters";
import { ClientCalendarPage } from "@/components/workspace/client-calendar";
import { isActiveClient, belongsToActiveClient } from "@/lib/active-clients";
import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { addMonths, format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { useIsMobile } from "@/hooks/use-mobile";
import { useRememberedState } from "@/hooks/use-remembered-state";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CalendarDays,
  KanbanSquare,
  List as ListIcon,
  GanttChart,
  Table2,
  Plus,
  X,
  ChevronLeft,
  ChevronRight,
  Download,
  Send,
  CheckSquare,
  AlertTriangle,
} from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { supabase } from "@/integrations/supabase/client";
import { POST_STATUS, SOCIAL_NETWORKS, matchesStageFilter, type Post, type PostStatus } from "@/lib/posts";
import type { Client } from "@/lib/clients";
import { useAuth } from "@/hooks/use-auth";

// Visualizações carregam sob demanda — só a que o usuário abre entra no bundle.
const KanbanView = lazy(() =>
  import("@/components/posts/views/kanban-view").then((m) => ({ default: m.KanbanView })),
);
const CalendarView = lazy(() =>
  import("@/components/posts/views/calendar-view").then((m) => ({ default: m.CalendarView })),
);
const ListView = lazy(() =>
  import("@/components/posts/views/list-view").then((m) => ({ default: m.ListView })),
);
const TableView = lazy(() =>
  import("@/components/posts/views/table-view").then((m) => ({ default: m.TableView })),
);
const TimelineView = lazy(() =>
  import("@/components/posts/views/timeline-view").then((m) => ({ default: m.TimelineView })),
);

import { PostEditorSheet } from "@/components/posts/post-editor-sheet";
import { PostDetailSheet } from "@/components/posts/post-detail-sheet";
import { PostBalanceControlBar } from "@/components/posts/post-balance-control-bar";
import { formatMonth } from "@/lib/post-quota";
import { usePostLedger } from "@/hooks/use-post-ledger";
import { monthOverflow, type PostLedgerRow } from "@/lib/post-ledger";
import { exportCalendarXlsx } from "@/lib/export-calendar";
import { CalendarSkeleton, InlineSkeleton, ListSkeleton, TableSkeleton } from "@/components/skeletons";
import { useStickyState } from "@/hooks/use-sticky-state";

type ViewMode = "calendar" | "list" | "kanban" | "timeline" | "table";

/** Abas da área Conteúdo: o Calendário reúne Mês/Semana/Dia, Lista e Timeline;
 *  o Quadro reúne Kanban e Tabela. */
export const POSTS_SECTIONS = {
  calendario: { title: "Calendário", path: "/conteudo/calendario", views: ["calendar", "list", "timeline"] as ViewMode[] },
  quadro: { title: "Quadro", path: "/conteudo/quadro", views: ["kanban", "table"] as ViewMode[] },
} as const;
export type PostsSection = keyof typeof POSTS_SECTIONS;

function defaultView(section: PostsSection, isMobile: boolean): ViewMode {
  if (section === "quadro") return "kanban";
  // No celular o Calendário abre em Lista (agrupada por dia).
  return isMobile ? "list" : "calendar";
}

export function validatePostsSearch(section: PostsSection) {
  return (s: Record<string, unknown>): { view?: ViewMode } & Record<string, unknown> => ({
    ...s,
    view: (POSTS_SECTIONS[section].views as string[]).includes(String(s.view))
      ? (String(s.view) as ViewMode)
      : undefined,
  });
}

const VIEW_OPTIONS = [
  ["calendar", CalendarDays, "Calendário"],
  ["list", ListIcon, "Lista"],
  ["timeline", GanttChart, "Linha do tempo"],
  ["kanban", KanbanSquare, "Quadro"],
  ["table", Table2, "Tabela"],
] as const;

export function PostsPage({ section }: { section: PostsSection }) {
  const qc = useQueryClient();
  const { user, hasRole } = useAuth();
  // Equipe: o próximo passo é a Revisão interna. Administrador pode enviar direto ao cliente (fica registrado).
  const bulkTarget: PostStatus = hasRole("administrator") ? "review" : "editing";
  const workspace = usePostWorkspace();
  // Filtros e visualização são preservados ao sair e voltar para a tela.
  const rawSearch = useSearch({ strict: false }) as { view?: ViewMode };
  const isMobile = useIsMobile();
  const sectionViews = POSTS_SECTIONS[section].views;
  // Última visualização escolhida, lembrada separadamente no celular e no computador.
  const [rememberedView, setRememberedView] = useRememberedState<ViewMode | "">(
    `rsm:conteudo:${section}:visualizacao:${isMobile ? "celular" : "computador"}`,
    "",
  );
  const view: ViewMode =
    rawSearch.view ??
    (rememberedView && sectionViews.includes(rememberedView) ? rememberedView : defaultView(section, isMobile));
  const navigate = useNavigate();
  // Lista no celular: navegação por mês, com os posts agrupados por dia.
  const [listMonth, setListMonth] = useState(() => format(new Date(), "yyyy-MM"));
  const setView = (value: ViewMode) => {
    setRememberedView(value);
    void navigate({
      to: POSTS_SECTIONS[section].path,
      search: (old: Record<string, unknown>) => ({ ...old, view: value }),
      replace: true,
    } as never);
  };
  const [search, setSearch] = useStickyState<string>(`posts:${user?.id}:search`, "");
  const [statusFilter, setStatusFilter] = useStickyState<string>(
    `posts:${user?.id}:status`,
    "all",
  );
  const [clientFilter, setClientFilter] = useStickyState<string>(`posts:${user?.id}:client`, "all");
  const [networkFilter, setNetworkFilter] = useStickyState<string>(
    `posts:${user?.id}:network`,
    "all",
  );
  const [formatFilter, setFormatFilter] = useStickyState<string>(`posts:${user?.id}:format`, "all");
  const [ownerFilter, setOwnerFilter] = useStickyState<string>(`posts:${user?.id}:owner`, "all");
  const owners = useQuery({
    queryKey: ["post-responsibles"],
    queryFn: async () => {
      const [tasks, people] = await Promise.all([
        supabase.from("tasks").select("source_post_id,assignee_id"),
        supabase.from("profiles").select("id,name"),
      ]);
      if (tasks.error) throw tasks.error;
      if (people.error) throw people.error;
      return { tasks: tasks.data, people: people.data };
    },
  });
  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState<Post | null>(null);
  const [initial, setInitial] = useState<Partial<Post> | undefined>(undefined);
  const [focusedCommentId, setFocusedCommentId] = useState<string | null>(null);
  // Visualização completa (leitura) — abre antes do editor
  const [detailPost, setDetailPost] = useState<Post | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  // Mês exibido no calendário — a contagem de cota acompanha esse mês
  const [calendarMonth, setCalendarMonth] = useState<Date>(() => new Date());
  const handleMonthChange = useCallback((m: Date) => setCalendarMonth(m), []);

  const toggleSelect = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };
  const clearSelection = () => setSelected(new Set());

  const { data: posts = [], isLoading } = useQuery({
    queryKey: ["posts"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("posts")
        .select("*")
        .order("scheduled_date", { ascending: true });
      if (error) throw error;
      return data as Post[];
    },
  });

  const { data: allClients = [] } = useQuery({
    queryKey: ["clients"],
    queryFn: async () => {
      const { data, error } = await supabase.from("clients").select("*").order("name");
      if (error) throw error;
      return data as Client[];
    },
  });

  // Lote 15c: posts pausados por congelamento saem do calendário ativo (sem apagar).
  const { data: pausedIds = new Set<string>() } = useQuery({
    queryKey: ["client-freezes", "paused-posts"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("client_freeze_posts")
        .select("post_id, client_freezes!inner(status)")
        .eq("client_freezes.status", "open");
      if (error) return new Set<string>();
      return new Set((data ?? []).map((r) => r.post_id as string));
    },
  });

  const clients = useMemo(() => allClients.filter(isActiveClient), [allClients]);
  const activeIds = useMemo(() => new Set(clients.map((c) => c.id)), [clients]);

  const clientMap = useMemo(() => new Map(clients.map((c) => [c.id, c.name])), [clients]);

  // Saldo mensal (inclui o que ficou faltando do mês anterior).
  // Excedentes do mês exibido: clientes que passaram do total a entregar e
  // quais publicações são as "extras" (as últimas do mês, em ordem de data).
  const { data: ledgerRows = [] } = usePostLedger();
  const overflow = useMemo(() => {
    const ids = new Set<string>();
    const byClient: { id: string; name: string; extras: number }[] = [];
    for (const client of clients) {
      const contracted = client.monthly_post_quota ?? 0;
      if (contracted <= 0) continue;
      const result = monthOverflow({
        clientId: client.id,
        contracted,
        ledger: ledgerRows as PostLedgerRow[],
        posts,
        ref: calendarMonth,
        since: client.start_date,
      });
      if (result.extras > 0) {
        byClient.push({ id: client.id, name: client.name, extras: result.extras });
        result.extraIds.forEach((id) => ids.add(id));
      }
    }
    byClient.sort((a, b) => b.extras - a.extras || a.name.localeCompare(b.name));
    return { ids, byClient };
  }, [clients, ledgerRows, posts, calendarMonth]);

  // Realtime
  useEffect(() => {
    const channel = supabase
      .channel("posts-rt")
      .on("postgres_changes", { event: "*", schema: "public", table: "clients" }, () =>
        qc.invalidateQueries({ queryKey: ["clients"] }),
      )
      .on("postgres_changes", { event: "*", schema: "public", table: "posts" }, () =>
        qc.invalidateQueries({ queryKey: ["posts"] }),
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [qc]);

  // Auto-open editor when ?open=<post_id> is in URL or when a notification
  // stored a pending post in sessionStorage (survives client-side navigation).
  useEffect(() => {
    if (typeof window === "undefined") return undefined;
    const openFromUrl = () => {
      if (posts.length === 0) return;
      const params = new URLSearchParams(window.location.search);
      let openId = params.get("open");
      let commentId = params.get("comment") ?? (params.get("comments") ? "last" : null);

      if (!openId) {
        const pending = sessionStorage.getItem("pending-open-post");
        if (pending) {
          try {
            const parsed = JSON.parse(pending) as { id: string; comment: string | null };
            openId = parsed.id;
            commentId = parsed.comment ?? null;
          } catch {
            /* ignore malformed payload */
          }
        }
      }
      if (!openId) return;
      sessionStorage.removeItem("pending-open-post");
      const target = posts.find((p) => p.id === openId);
      if (!target) return;
      setDetailPost(target);
      setFocusedCommentId(commentId);
      setDetailOpen(true);
      const url = new URL(window.location.href);
      url.searchParams.delete("open");
      url.searchParams.delete("comment");
      url.searchParams.delete("comments");
      window.history.replaceState({}, "", url.pathname + url.search + url.hash);
    };
    openFromUrl();
    window.addEventListener("notification:navigate", openFromUrl);
    return () => window.removeEventListener("notification:navigate", openFromUrl);
  }, [posts]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return posts.filter((p) => {
      if (!belongsToActiveClient(p, activeIds)) return false;
      if (pausedIds.has(p.id) && !statusFilter.split(",").includes("archived")) return false;
      if (formatFilter !== "all" && !formatFilter.split(",").includes(p.format ?? "")) return false;
      if (
        ownerFilter !== "all" &&
        !owners.data?.tasks.some((t) => t.source_post_id === p.id && ownerFilter.split(",").includes(t.assignee_id ?? ""))
      )
        return false;
      if (!matchesStageFilter(p.status, statusFilter)) return false;
      if (!matchesClients(clientFilter, p.client_id)) return false;
      if (networkFilter !== "all") {
        const nets = (p as { social_networks?: string[] | null }).social_networks ?? [];
        const all = nets.length ? nets : p.social_network ? [p.social_network] : [];
        if (!networkFilter.split(",").some((value) => all.includes(value))) return false;
      }
      if (q) {
        const hay = [p.title, p.headline, p.caption, p.theme, p.pillar, p.hashtags, p.cta]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    posts,
    search,
    statusFilter,
    pausedIds,
    clientFilter,
    networkFilter,
    activeIds,
    formatFilter,
    ownerFilter,
    owners.data,
  ]);

  const updateStatus = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: PostStatus }) => {
      const { error } = await supabase.from("posts").update({ status }).eq("id", id);
      if (error) throw error;
    },
    onMutate: async ({ id, status }) => {
      await qc.cancelQueries({ queryKey: ["posts"] });
      const prev = qc.getQueryData<Post[]>(["posts"]);
      qc.setQueryData<Post[]>(["posts"], (old) =>
        (old ?? []).map((p) => (p.id === id ? { ...p, status } : p)),
      );
      return { prev };
    },
    onError: (_e, _v, ctx) => {
      if (ctx?.prev) qc.setQueryData(["posts"], ctx.prev);
      toast.error((_e as { message?: string } | null)?.message || "Falha ao mover");
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ["posts"] }),
  });

  const bulkReview = useMutation({
    mutationFn: async (ids: string[]) => {
      const { error } = await supabase
        .from("posts")
        .update({ status: bulkTarget })
        .in("id", ids);
      if (error) throw error;
    },
    onSuccess: (_d, ids) => {
      const n = ids.length;
      const plural = n === 1 ? "publicação enviada" : "publicações enviadas";
      toast.success(
        `${n} ${plural} para ${bulkTarget === "review" ? "aprovação do cliente" : "revisão interna"}`,
      );
      clearSelection();
      qc.invalidateQueries({ queryKey: ["posts"] });
    },
    onError: (e: Error) => toast.error(e.message || "Falha ao enviar"),
  });

  const updateDate = useMutation({
    mutationFn: async ({ id, scheduled_date }: { id: string; scheduled_date: string }) => {
      const { error } = await supabase.from("posts").update({ scheduled_date }).eq("id", id);
      if (error) throw error;
    },
    onMutate: async ({ id, scheduled_date }) => {
      await qc.cancelQueries({ queryKey: ["posts"] });
      const prev = qc.getQueryData<Post[]>(["posts"]);
      qc.setQueryData<Post[]>(["posts"], (old) =>
        (old ?? []).map((p) => (p.id === id ? { ...p, scheduled_date } : p)),
      );
      return { prev };
    },
    onError: (_e, _v, ctx) => {
      if (ctx?.prev) qc.setQueryData(["posts"], ctx.prev);
      toast.error((_e as { message?: string } | null)?.message || "Falha ao mover");
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ["posts"] }),
  });

  const openNew = (init?: Partial<Post>) =>
    workspace.createPost({
      client_id: selectedClients(clientFilter).length === 1 ? clientFilter : null,
      ...init,
    });
  const openExisting = (p: Post) => {
    setDetailPost(p);
    setFocusedCommentId(null);
    setDetailOpen(true);
  };
  const editFromDetail = (p: Post) => {
    setDetailOpen(false);
    workspace.openPost(p);
  };

  return (
    <div className="rsm-editorial mx-auto w-full max-w-[1800px] space-y-3 px-3 py-4 sm:px-5 sm:py-5">
      {/* Compact editorial workspace: heading, quota, filters, view mode, calendar. */}
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight">{POSTS_SECTIONS[section].title}</h1>
          <p className="mt-1 text-sm text-muted-foreground">Planejamento e publicações de todos os clientes.</p>
        </div>
        <div className="flex items-center gap-1.5">
          <Button
            type="button"
            size="sm"
            variant="outline"
            title="Exportar publicações para Excel"
            aria-label="Exportar publicações para Excel"
            className="h-8 gap-1.5 px-2.5 text-xs"
            onClick={() => {
              const clientName = clientFilter !== "all"
                ? (clientMap.get(clientFilter) ?? "cliente")
                : "todos-clientes";
              const stamp = new Date().toISOString().slice(0, 10);
              exportCalendarXlsx(filtered, clientMap, `calendario-${clientName}-${stamp}`);
              toast.success(`${filtered.length} publicações exportadas`);
            }}
          >
            <Download className="size-3.5" />
            <span className="hidden sm:inline">Exportar</span>
          </Button>
          {workspace.canCreate && (
            <Button type="button" size="sm" onClick={() => openNew()} className="hidden h-8 gap-1.5 rounded-lg px-3 text-xs md:inline-flex">
              <Plus className="size-3.5" /> Nova publicação
            </Button>
          )}
        </div>
      </div>

      {view === "calendar" && selectedClients(clientFilter).length === 1 && (
        <PostBalanceControlBar clientId={clientFilter} ref={calendarMonth} />
      )}
      {view === "calendar" &&
        selectedClients(clientFilter).length !== 1 &&
        overflow.byClient.filter(
          (c) => clientFilter === "all" || selectedClients(clientFilter).includes(c.id),
        ).length > 0 && (
          <div
            role="status"
            className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-amber-500/40 bg-amber-500/[0.07] px-3 py-2.5"
          >
            <span className="flex items-center gap-1.5 text-xs font-semibold text-amber-900 dark:text-amber-200">
              <AlertTriangle className="size-3.5 shrink-0" aria-hidden />
              Acima do plano em {formatMonth(calendarMonth)}
            </span>
            <div className="flex flex-wrap gap-1.5">
              {overflow.byClient
                .filter(
                  (c) => clientFilter === "all" || selectedClients(clientFilter).includes(c.id),
                )
                .map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setClientFilter(c.id)}
                    title={`Ver o calendário de ${c.name}`}
                    className="inline-flex items-center gap-1.5 rounded-md border border-amber-500/40 bg-background px-2 py-1 text-[11px] font-medium hover:bg-amber-500/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    <span className="max-w-[180px] truncate">{c.name}</span>
                    <span className="rounded bg-amber-500/20 px-1 font-semibold tabular-nums text-amber-900 dark:text-amber-200">
                      +{c.extras}
                    </span>
                  </button>
                ))}
            </div>
            <span className="text-[11px] text-muted-foreground">
              As publicações excedentes aparecem com a etiqueta “Extra”.
            </span>
          </div>
        )}

      <div className="space-y-2 rounded-xl border border-border/60 bg-card p-2.5 sm:p-3">
        <ContentFilters
          search={search}
          onSearch={setSearch}
          filters={[
            {
              key: "client",
              label: "Clientes",
              multiple: true,
              value: clientFilter,
              empty: "all",
              primary: true,
              onChange: setClientFilter,
              options: clients.map((c) => ({ value: c.id, label: c.name })),
            },
            {
              key: "status",
              label: "Etapa",
              value: statusFilter,
              empty: "all",
              multiSelect: true,
              onChange: setStatusFilter,
              options: POST_STATUS.map((s) => ({ value: s.value, label: s.label })),
            },
            {
              key: "channel",
              label: "Canal",
              value: networkFilter,
              empty: "all",
              multiSelect: true,
              onChange: setNetworkFilter,
              options: SOCIAL_NETWORKS.map((n) => ({ value: n, label: n })),
            },
            {
              key: "format",
              label: "Formato",
              value: formatFilter,
              empty: "all",
              multiSelect: true,
              onChange: setFormatFilter,
              options: [...new Set(posts.map((p) => p.format).filter((f): f is string => !!f))].map(
                (f) => ({ value: f, label: f }),
              ),
            },
            {
              key: "owner",
              label: "Responsável",
              value: ownerFilter,
              empty: "all",
              multiSelect: true,
              onChange: setOwnerFilter,
              loading: owners.isLoading,
              error: !!owners.error,
              options:
                owners.data?.people
                  .filter((p) => owners.data.tasks.some((t) => t.assignee_id === p.id))
                  .map((p) => ({ value: p.id, label: p.name ?? "Sem nome" })) ?? [],
            },
          ]}
        />
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/50 pt-2">
          {isMobile ? (
            // Celular: as visualizações ficam num menu, para a barra caber na tela.
            <Select value={view} onValueChange={(v) => setView(v as ViewMode)}>
              <SelectTrigger aria-label="Visualização" className="h-9 w-auto min-w-36 text-xs">
                <span className="text-muted-foreground">Visualização:</span> <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {VIEW_OPTIONS.filter(([value]) => sectionViews.includes(value)).map(([value, Icon, label]) => (
                  <SelectItem key={value} value={value}>
                    <span className="flex items-center gap-2">
                      <Icon className="size-3.5" /> {label}
                    </span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : (
          <Tabs value={view} onValueChange={(v) => setView(v as ViewMode)}>
            <TabsList className="flex h-8 flex-wrap justify-start gap-0.5 bg-muted/40 p-0.5">
              {VIEW_OPTIONS
                .filter(([value]) => sectionViews.includes(value))
                .map(([value, Icon, label]) => (
                  <TabsTrigger key={value} value={value} className="h-7 gap-1 px-2.5 text-[11px]">
                    <Icon className="size-3.5" /> {label}
                  </TabsTrigger>
                ))}
            </TabsList>
          </Tabs>
          )}
          <span className="text-[11px] tabular-nums text-muted-foreground">
            {isLoading ? <InlineSkeleton className="w-16" /> : `${filtered.length} conteúdos`}
          </span>
        </div>
      </div>

      {/* Bulk actions are visible only when content is selected. */}
      {view === "list" && selected.size > 0 && <div className="flex flex-wrap items-center justify-end gap-2">
        {(
          <div className="flex items-center gap-2 rounded-lg border border-border bg-card px-2 py-1 shadow-soft">
            <span className="flex items-center gap-1.5 pl-1 text-xs font-medium">
              <CheckSquare className="h-3.5 w-3.5" /> {selected.size} selecionada
              {selected.size === 1 ? "" : "s"}
            </span>
            <Button
              size="sm"
              className="h-7 gap-1.5 text-xs"
              onClick={() => bulkReview.mutate(Array.from(selected))}
              disabled={bulkReview.isPending}
            >
              <Send className="h-3 w-3" />{" "}
              {bulkTarget === "review" ? "Enviar para aprovação do cliente" : "Enviar para revisão interna"}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              className="h-7 gap-1 text-xs"
              onClick={clearSelection}
            >
              <X className="h-3 w-3" /> Limpar
            </Button>
          </div>
        )}
      </div>}

      {/* Views */}
      <div>
        {isLoading ? (
          view === "calendar" ? (
            <CalendarSkeleton />
          ) : view === "table" ? (
            <TableSkeleton />
          ) : (
            <ListSkeleton rows={7} />
          )
        ) : (
          <Suspense
            fallback={
              view === "calendar" ? (
                <CalendarSkeleton />
              ) : view === "table" ? (
                <TableSkeleton />
              ) : (
                <ListSkeleton rows={7} />
              )
            }
          >
            {view === "calendar" && (
              <ClientCalendarPage
                providedPosts={filtered}
                onMonthChange={handleMonthChange}
                extraPostIds={overflow.ids}
                defaultClientId={
                  selectedClients(clientFilter).length === 1 ? clientFilter : undefined
                }
              />
            )}
            {view === "list" && isMobile && (
              <div className="mb-2 flex items-center justify-between gap-2 rounded-lg border border-border/60 bg-card px-2 py-1.5">
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  className="size-10"
                  aria-label="Mês anterior"
                  onClick={() => setListMonth((m) => format(addMonths(new Date(m + "-15T12:00:00"), -1), "yyyy-MM"))}
                >
                  <ChevronLeft className="size-4" />
                </Button>
                <span className="text-sm font-semibold">
                  {format(new Date(listMonth + "-15T12:00:00"), "MMMM 'de' yyyy", { locale: ptBR })}
                </span>
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  className="size-10"
                  aria-label="Próximo mês"
                  onClick={() => setListMonth((m) => format(addMonths(new Date(m + "-15T12:00:00"), 1), "yyyy-MM"))}
                >
                  <ChevronRight className="size-4" />
                </Button>
              </div>
            )}
            {view === "list" && (
              <ListView
                posts={isMobile ? filtered.filter((p) => p.scheduled_date?.startsWith(listMonth)) : filtered}
                clientMap={clientMap}
                onOpen={openExisting}
                selected={selected}
                onToggleSelect={toggleSelect}
              />
            )}
            {view === "kanban" && (
              <KanbanView
                posts={filtered}
                clientMap={clientMap}
                onOpen={openExisting}
                onStatusChange={(id, status) => updateStatus.mutate({ id, status })}
                onAdd={workspace.canCreate ? (status) => openNew({ status }) : undefined}
              />
            )}
            {view === "timeline" && (
              <TimelineView posts={filtered} clientMap={clientMap} onOpen={openExisting} />
            )}
            {view === "table" && (
              <TableView posts={filtered} clientMap={clientMap} onOpen={openExisting} />
            )}
          </Suspense>
        )}
      </div>

      {/* Celular: botão fixo, grande o bastante para tocar (56 px). */}
      {workspace.canCreate && (
        <Button
          type="button"
          onClick={() => openNew()}
          className="fixed bottom-[calc(1rem+env(safe-area-inset-bottom))] right-4 z-30 h-14 gap-2 rounded-full px-5 text-sm shadow-elevated md:hidden"
        >
          <Plus className="size-5" /> Nova publicação
        </Button>
      )}
      {/* Espaço para o botão fixo não cobrir o último item da lista. */}
      <div className="h-16 md:hidden" aria-hidden="true" />

      {detailPost && (
        <PostDetailSheet
          post={detailPost}
          open={detailOpen}
          onOpenChange={(o) => {
            setDetailOpen(o);
            if (!o) setFocusedCommentId(null);
          }}
          clientName={detailPost.client_id ? (clientMap.get(detailPost.client_id) ?? null) : null}
          onEdit={editFromDetail}
          focusedCommentId={focusedCommentId}
        />
      )}

      <PostEditorSheet
        open={editorOpen}
        onOpenChange={setEditorOpen}
        post={editing}
        initial={initial}
        clients={clients}
        focusedCommentId={null}
      />
    </div>
  );
}
