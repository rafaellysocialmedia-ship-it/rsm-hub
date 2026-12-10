import { useAuth } from "@/hooks/use-auth";
import { usePermissions } from "@/hooks/use-permissions";
import { localDate } from "@/lib/account-workspace";
import { isActiveClient, belongsToActiveClient } from "@/lib/active-clients";
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ListTodo, Plus, Search, SearchX } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

import { supabase } from "@/integrations/supabase/client";
import { KanbanBoard } from "@/components/tasks/kanban-board";
import { EmptyState } from "@/components/empty-state";
import { BoardSkeleton } from "@/components/skeletons";
import { TaskDialog } from "@/components/tasks/task-dialog";
import { listTasks, updateTask, type Task, type TaskStatus, PRIORITY_META } from "@/lib/tasks";
import type { Client } from "@/lib/clients";

export const Route = createFileRoute("/_authenticated/tarefas/")({
  validateSearch: (s: Record<string, unknown>): { de?: "minhas" | "equipe"; overdue?: string } => ({
    de: s.de === "equipe" ? "equipe" : "minhas",
    // Links digitados trazem overdue=1 como número; os do app, como texto.
    overdue: s.overdue === "1" || s.overdue === 1 ? "1" : undefined,
  }),
  component: TasksPage,
  errorComponent: ({ error }) => (
    <div className="p-8 text-sm text-destructive">Erro: {error.message}</div>
  ),
  notFoundComponent: () => <div className="p-8">Não encontrado</div>,
});

function TasksPage() {
  const { user } = useAuth();
  const canCreateTask = usePermissions().level("tarefas") >= 2;
  const { de, overdue } = Route.useSearch();
  const scope = de === "equipe" ? "all" : "mine";
  const navigate = Route.useNavigate();
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const [clientFilter, setClientFilter] = useState("all");
  const [priorityFilter, setPriorityFilter] = useState("all");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<Task | null>(null);
  const [defaultStatus, setDefaultStatus] = useState<TaskStatus>("todo");

  const { data: tasks = [], isLoading } = useQuery({ queryKey: ["tasks"], queryFn: listTasks });
  const { data: allClients = [] } = useQuery({
    queryKey: ["clients"],
    queryFn: async () => {
      const { data, error } = await supabase.from("clients").select("*").order("name");
      if (error) throw error;
      return (data ?? []) as Client[];
    },
  });

  const clients = useMemo(() => allClients.filter(isActiveClient), [allClients]);
  const activeIds = useMemo(() => new Set(clients.map((c) => c.id)), [clients]);

  useEffect(() => {
    const ch = supabase
      .channel("tasks-rt")
      .on("postgres_changes", { event: "*", schema: "public", table: "clients" }, () =>
        qc.invalidateQueries({ queryKey: ["clients"] }),
      )
      .on("postgres_changes", { event: "*", schema: "public", table: "tasks" }, () => {
        qc.invalidateQueries({ queryKey: ["tasks"] });
      })
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [qc]);

  const move = useMutation({
    mutationFn: ({ id, status }: { id: string; status: TaskStatus }) => updateTask(id, { status }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["tasks"] }),
    onError: (e: Error) => toast.error(e.message),
  });

  const filtered = useMemo(() => {
    return tasks.filter((t) => {
      if (scope === "mine" && t.assignee_id !== user?.id) return false;
      if (overdue === "1" && (!t.due_date || t.due_date >= localDate() || t.status === "done"))
        return false;
      if (!belongsToActiveClient(t, activeIds)) return false;
      if (search && !t.title.toLowerCase().includes(search.toLowerCase())) return false;
      if (clientFilter !== "all" && t.client_id !== clientFilter) return false;
      if (priorityFilter !== "all" && t.priority !== priorityFilter) return false;
      return true;
    });
  }, [tasks, search, clientFilter, priorityFilter, activeIds, scope, overdue, user?.id]);

  return (
    <div className="space-y-6 p-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Tarefas
          </h1>
          <p className="text-sm text-muted-foreground">Gestão completa do seu fluxo de produção.</p>
        </div>
        {canCreateTask && (
        <Button
          onClick={() => {
            setEditing(null);
            setDefaultStatus("todo");
            setDialogOpen(true);
          }}
        >
          <Plus className="mr-2 h-4 w-4" /> Nova tarefa
        </Button>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div role="group" aria-label="De quem são as tarefas" className="inline-flex rounded-lg border border-border bg-muted/40 p-0.5">
          {(
            [
              ["minhas", "Minhas"],
              ["equipe", "Equipe"],
            ] as const
          ).map(([value, label]) => (
            <Button
              key={value}
              size="sm"
              variant={de === value ? "secondary" : "ghost"}
              aria-pressed={de === value}
              className="h-8 px-3"
              onClick={() => void navigate({ search: { de: value, overdue } })}
            >
              {label}
            </Button>
          ))}
        </div>
        <Button
          variant="outline"
          onClick={() => void navigate({ search: { de, overdue: overdue ? undefined : "1" } })}
        >
          {overdue ? "Mostrar todas" : "Somente vencidas"}
        </Button>
        <div className="relative w-full min-w-0 sm:max-w-sm sm:flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Buscar tarefas..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="h-9 pl-9"
          />
        </div>
        <Select value={clientFilter} onValueChange={setClientFilter}>
          <SelectTrigger className="h-9 w-full sm:w-[180px]">
            <SelectValue placeholder="Cliente" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todos os clientes</SelectItem>
            {clients.map((c) => (
              <SelectItem key={c.id} value={c.id}>
                {c.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={priorityFilter} onValueChange={setPriorityFilter}>
          <SelectTrigger className="h-9 w-full sm:w-[180px]">
            <SelectValue placeholder="Prioridade" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todas as prioridades</SelectItem>
            {(Object.keys(PRIORITY_META) as Array<keyof typeof PRIORITY_META>).map((p) => (
              <SelectItem key={p} value={p}>
                {PRIORITY_META[p].label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {isLoading ? (
        <BoardSkeleton />
      ) : filtered.length === 0 ? (
        // Sem tarefas: um único aviso no lugar das 4 colunas vazias.
        search || clientFilter !== "all" || priorityFilter !== "all" || overdue ? (
          <EmptyState
            icon={SearchX}
            title="Nenhuma tarefa com esses filtros"
            description="Ajuste a busca ou os filtros para ver outras tarefas."
            actions={[
              {
                label: "Limpar filtros",
                onClick: () => {
                  setSearch("");
                  setClientFilter("all");
                  setPriorityFilter("all");
                  if (overdue) void navigate({ search: { de, overdue: undefined } });
                },
              },
            ]}
          />
        ) : de === "equipe" ? (
          <EmptyState
            icon={ListTodo}
            title="A equipe não tem tarefas abertas."
            description="Tarefas criadas para os clientes ativos aparecem aqui."
            actions={canCreateTask ? [{ label: "Nova tarefa", onClick: () => { setEditing(null); setDefaultStatus("todo"); setDialogOpen(true); } }] : []}
          />
        ) : (
          <EmptyState
            icon={ListTodo}
            title="Você não tem tarefas atribuídas."
            description="Quando alguém atribuir uma tarefa a você, ela aparece aqui."
            actions={[
              ...(canCreateTask ? [{ label: "Nova tarefa", onClick: () => { setEditing(null); setDefaultStatus("todo"); setDialogOpen(true); } }] : []),
              { label: "Ver tarefas da equipe", onClick: () => void navigate({ search: { de: "equipe", overdue } }) },
            ]}
          />
        )
      ) : (
        <KanbanBoard
          tasks={filtered}
          clients={clients}
          onMove={(id, status) => move.mutate({ id, status })}
          onAdd={(status) => {
            setEditing(null);
            setDefaultStatus(status);
            setDialogOpen(true);
          }}
          onOpen={(t) => {
            setEditing(t);
            setDialogOpen(true);
          }}
        />
      )}

      <TaskDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        task={editing}
        defaultStatus={defaultStatus}
        clients={clients}
      />
    </div>
  );
}
