import { useStickyState } from "@/hooks/use-sticky-state";
import { useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowUpDown, Footprints, Hourglass, LayoutGrid, Plus, Search, Table2 } from "lucide-react";

import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import type { Client } from "@/lib/clients";
import { useStaffMembers } from "@/hooks/use-staff";
import { useFinanceAccess } from "@/hooks/use-finance";
import { openExitOf, useClientExits, useNextSteps } from "@/hooks/use-client-lifecycle";
import { useClientMargins, useClientMonthFacts } from "@/hooks/use-client-facts";
import { clientSituation, dateBR, daysUntil, SITUATION_META, type Situation } from "@/lib/client-lifecycle";
import { pct } from "@/lib/profit";

import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ClientLogo } from "@/components/clients/client-logo";
import { SituationBadge } from "@/components/clients/situation-badge";
import { NewClientWizard } from "@/components/clients/new-client-wizard";
import { InlineSkeleton, ListSkeleton } from "@/components/skeletons";
import { useClientAlerts } from "@/hooks/use-client-alerts";

export const Route = createFileRoute("/_authenticated/clientes/")({
  head: () => ({
    meta: [
      { title: "Clientes · RSM Gestão de Marketing" },
      {
        name: "description",
        content: "Cadastro mestre dos clientes da agência em um só lugar.",
      },
    ],
  }),
  component: ManagementClientsPage,
  errorComponent: ({ error }) => (
    <div className="px-6 py-16 text-center text-sm text-muted-foreground">{error.message}</div>
  ),
  notFoundComponent: () => (
    <div className="px-6 py-16 text-center text-sm text-muted-foreground">Não encontrado</div>
  ),
});

type Lifecycle = "current" | "active" | "leaving" | "closed" | "all";
type SortKey = "situation" | "name" | "charge" | "deliveries";

function ManagementClientsPage() {
  const { hasRole } = useAuth();
  const canManage = hasRole("administrator") || hasRole("team");
  const finance = useFinanceAccess();
  const [search, setSearch] = useStickyState("client-list-search", "");
  const [lifecycle, setLifecycle] = useStickyState<Lifecycle>("client-list-lifecycle", "current");
  const [situationFilter, setSituationFilter] = useStickyState<string>("client-list-situation", "all");
  const [planFilter, setPlanFilter] = useStickyState<string>("client-list-plan", "all");
  const [ownerFilter, setOwnerFilter] = useStickyState<string>("client-list-owner", "all");
  const [sort, setSort] = useStickyState<SortKey>("client-list-sort-v2", "situation");
  const [viewMode, setViewMode] = useStickyState<"grid" | "list">("client-list-view", "grid");
  const [newClientOpen, setNewClientOpen] = useState(false);
  const { data: staff = [] } = useStaffMembers();
  const alerts = useClientAlerts();
  const exits = useClientExits(canManage);
  const facts = useClientMonthFacts();
  const margins = useClientMargins();
  const nextSteps = useNextSteps(canManage);

  const { data: clients, isLoading } = useQuery({
    queryKey: ["management-clients"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("clients")
        .select("*")
        .order("name");
      if (error) throw error;
      return (data ?? []) as Client[];
    },
  });

  const nameOf = (id: string | null | undefined) => {
    if (!id) return "Sem responsável";
    const m = staff.find((s) => s.id === id);
    return m?.name || m?.email || "—";
  };

  const enriched = useMemo(
    () =>
      (clients ?? []).map((c) => {
        const exit = openExitOf(exits.data, c.id);
        const sit = clientSituation(c, alerts.byClient.get(c.id)?.alerts ?? [], exit);
        return { client: c, exit, ...sit, facts: facts.data?.get(c.id), nextStep: nextSteps.data?.get(c.id)?.next_step ?? "" };
      }),
    [clients, exits.data, alerts.byClient, facts.data, nextSteps.data],
  );

  const plans = useMemo(
    () => Array.from(new Set((clients ?? []).map((c) => c.plan?.trim()).filter(Boolean) as string[])).sort(),
    [clients],
  );

  const inLifecycle = (s: Situation) =>
    lifecycle === "all" ||
    (lifecycle === "closed" ? s === "closed" : lifecycle === "leaving" ? s === "leaving" : lifecycle === "active" ? s !== "closed" && s !== "leaving" : s !== "closed");

  const counts = useMemo(() => {
    const m: Record<string, number> = {};
    for (const r of enriched) if (r.situation !== "closed") m[r.situation] = (m[r.situation] ?? 0) + 1;
    return m;
  }, [enriched]);

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return enriched
      .filter((r) => inLifecycle(r.situation))
      .filter((r) => situationFilter === "all" || r.situation === situationFilter)
      .filter((r) => planFilter === "all" || (r.client.plan ?? "").trim() === planFilter)
      .filter((r) =>
        ownerFilter === "all"
          ? true
          : ownerFilter === "none"
            ? !r.client.account_manager_id
            : r.client.account_manager_id === ownerFilter,
      )
      .filter((r) =>
        !q
          ? true
          : [r.client.name, r.nextStep, r.client.legal_name, r.client.responsible, r.client.email, r.client.segment, r.client.instagram_handle, r.client.plan]
              .filter(Boolean)
              .some((v) => (v as string).toLowerCase().includes(q)),
      )
      .sort((a, b) => {
        if (sort === "name") return a.client.name.localeCompare(b.client.name);
        if (sort === "charge")
          return (a.facts?.nextCharge ?? "9999").localeCompare(b.facts?.nextCharge ?? "9999") || a.client.name.localeCompare(b.client.name);
        if (sort === "deliveries") {
          const pctOf = (r: typeof a) => (r.client.monthly_post_quota ? (r.facts?.delivered ?? 0) / r.client.monthly_post_quota : 2);
          return pctOf(a) - pctOf(b) || a.client.name.localeCompare(b.client.name);
        }
        return (
          SITUATION_META[a.situation].order - SITUATION_META[b.situation].order ||
          a.client.name.localeCompare(b.client.name)
        );
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enriched, search, lifecycle, situationFilter, planFilter, ownerFilter, sort]);

  const ready = alerts.ready && !exits.isLoading && !isLoading;
  const anyFilter = situationFilter !== "all" || planFilter !== "all" || ownerFilter !== "all" || lifecycle !== "current" || !!search;
  const deliveries = (r: (typeof rows)[number]) => {
    const d = r.facts?.delivered ?? 0;
    const quota = r.client.monthly_post_quota;
    return quota ? `${d} de ${quota} posts` : d ? `${d} posts` : "Sem posts no mês";
  };
  const deliveriesPct = (r: (typeof rows)[number]) =>
    r.client.monthly_post_quota ? Math.min(100, ((r.facts?.delivered ?? 0) / r.client.monthly_post_quota) * 100) : 0;
  const nextCharge = (r: (typeof rows)[number]) =>
    r.client.is_internal ? "Interno" : r.facts?.nextCharge ? dateBR(r.facts.nextCharge) : "Nenhuma";
  const marginOf = (r: (typeof rows)[number]) => (margins.map.has(r.client.id) ? pct(margins.map.get(r.client.id)) : "—");
  const marginTone = (r: (typeof rows)[number]) => {
    const m = margins.map.get(r.client.id);
    return m == null ? "" : m < 0 ? "text-red-600 dark:text-red-400" : m < 20 ? "text-amber-700 dark:text-amber-300" : "text-emerald-700 dark:text-emerald-300";
  };

  return (
    <div className="mx-auto w-full max-w-[1600px] space-y-5 px-4 py-5 sm:px-6 sm:py-6">
      <PageHeader
        title="Clientes"
        description="Quem precisa de ação aparece primeiro. Passe o mouse na situação para ver o motivo."
        actions={
          canManage && (
            <Button onClick={() => setNewClientOpen(true)} className="gap-2">
              <Plus className="size-4" /> Adicionar cliente
            </Button>
          )
        }
      />

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5" role="group" aria-label="Filtrar por situação">
        {(["needs_action", "leaving", "attention", "onboarding", "ok"] as Situation[]).map((s) => {
          const active = situationFilter === s;
          return (
            <button
              key={s}
              type="button"
              aria-pressed={active}
              onClick={() => setSituationFilter(active ? "all" : s)}
              className={`flex items-center justify-between gap-2 rounded-xl border p-3 text-left shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                active ? SITUATION_META[s].tone : "bg-card hover:bg-muted/40"
              }`}
            >
              <span className="truncate text-xs font-medium">{SITUATION_META[s].label}</span>
              <span className="text-xl font-semibold tabular-nums">{!ready ? "…" : (counts[s] ?? 0)}</span>
            </button>
          );
        })}
      </div>

      <div className="flex flex-col gap-2 rounded-xl border bg-card p-3 shadow-sm lg:flex-row lg:items-center">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            className="pl-9"
            placeholder="Buscar por nome, @, responsável, plano…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Buscar clientes"
          />
        </div>
        <div className="grid grid-cols-2 gap-2 sm:flex">
          <Select value={lifecycle} onValueChange={(v) => setLifecycle(v as Lifecycle)}>
            <SelectTrigger className="sm:w-[170px]" aria-label="Ciclo">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="current">Ativos e em saída</SelectItem>
              <SelectItem value="active">Só ativos</SelectItem>
              <SelectItem value="leaving">Em saída</SelectItem>
              <SelectItem value="closed">Encerrados</SelectItem>
              <SelectItem value="all">Todos</SelectItem>
            </SelectContent>
          </Select>
          <Select value={situationFilter} onValueChange={setSituationFilter}>
            <SelectTrigger className="sm:w-[160px]" aria-label="Situação">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Toda situação</SelectItem>
              {(Object.keys(SITUATION_META) as Situation[]).map((s) => (
                <SelectItem key={s} value={s}>
                  {SITUATION_META[s].label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={planFilter} onValueChange={setPlanFilter}>
            <SelectTrigger className="sm:w-[150px]" aria-label="Plano">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todo plano</SelectItem>
              {plans.map((p) => (
                <SelectItem key={p} value={p}>
                  {p}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={ownerFilter} onValueChange={setOwnerFilter}>
            <SelectTrigger className="sm:w-[170px]" aria-label="Responsável">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todo responsável</SelectItem>
              <SelectItem value="none">Sem responsável</SelectItem>
              {staff.map((s) => (
                <SelectItem key={s.id} value={s.id}>
                  {s.name || s.email}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={sort} onValueChange={(v) => setSort(v as SortKey)}>
            <SelectTrigger className="sm:w-[190px]" aria-label="Ordenar">
              <ArrowUpDown className="mr-2 h-3.5 w-3.5" />
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="situation">Precisa de ação primeiro</SelectItem>
              <SelectItem value="name">Nome (A-Z)</SelectItem>
              <SelectItem value="deliveries">Menos entregas no mês</SelectItem>
              {finance.canView && <SelectItem value="charge">Próxima cobrança</SelectItem>}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-2 text-xs text-muted-foreground" role="status">
          {isLoading ? (
            <InlineSkeleton className="w-32" />
          ) : (
            `${rows.length} cliente${rows.length === 1 ? "" : "s"}${lifecycle === "current" ? " · encerrados ocultos" : ""}`
          )}
          {anyFilter && (
            <button
              type="button"
              className="font-medium text-primary hover:underline"
              onClick={() => {
                setSearch("");
                setLifecycle("current");
                setSituationFilter("all");
                setPlanFilter("all");
                setOwnerFilter("all");
              }}
            >
              Limpar filtros
            </button>
          )}
        </p>
        <div className="flex items-center gap-1 rounded-lg border bg-card p-1" aria-label="Visualização de clientes">
          <Button
            size="sm"
            variant={viewMode === "grid" ? "secondary" : "ghost"}
            aria-pressed={viewMode === "grid"}
            onClick={() => setViewMode("grid")}
            className="h-8 gap-1.5 text-xs"
          >
            <LayoutGrid className="size-3.5" aria-hidden /> Cards
          </Button>
          <Button
            size="sm"
            variant={viewMode === "list" ? "secondary" : "ghost"}
            aria-pressed={viewMode === "list"}
            onClick={() => setViewMode("list")}
            className="h-8 gap-1.5 text-xs"
          >
            <Table2 className="size-3.5" aria-hidden /> Tabela
          </Button>
        </div>
      </div>

      {!ready ? (
        <ListSkeleton />
      ) : rows.length === 0 ? (
        <Card className="border-dashed p-10 text-center text-sm text-muted-foreground">
          Nenhum cliente encontrado com os filtros atuais.
        </Card>
      ) : viewMode === "grid" ? (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {rows.map((r) => (
            <Link
              key={r.client.id}
              to="/clientes/$clientId"
              params={{ clientId: r.client.id }}
              className="group flex min-w-0 flex-col gap-3 rounded-xl border border-border/75 bg-card p-4 shadow-sm transition-all hover:-translate-y-0.5 hover:border-primary/25 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <div className="flex min-w-0 items-start gap-3">
                <ClientLogo path={r.client.logo_url} name={r.client.name} className="size-11 shrink-0 rounded-xl" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold" title={r.client.name}>
                    {r.client.name}
                  </p>
                  <p className="truncate text-xs text-muted-foreground">
                    {r.client.is_internal ? "Cliente interno" : r.client.plan || "Plano a definir"} · {nameOf(r.client.account_manager_id)}
                  </p>
                </div>
                <SituationBadge situation={r.situation} reason={r.reason} />
              </div>
              {r.exit && (
                <p className="flex items-center gap-1.5 rounded-md bg-amber-500/10 px-2 py-1 text-xs font-medium text-amber-800 dark:text-amber-300">
                  <Hourglass className="size-3.5" aria-hidden /> {countdown(r.exit.end_date)}
                </p>
              )}
              <div>
                <div className="mb-1 flex items-center justify-between text-xs">
                  <span className="text-muted-foreground">Entregas do mês</span>
                  <span className="font-medium tabular-nums">{facts.isLoading ? "…" : deliveries(r)}</span>
                </div>
                {r.client.monthly_post_quota ? (
                  <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                    <div className="h-full rounded-full bg-primary/70" style={{ width: `${deliveriesPct(r)}%` }} />
                  </div>
                ) : null}
              </div>
              <div className={`grid gap-2 border-t border-border/60 pt-3 text-xs ${margins.isAdmin ? "grid-cols-2" : "grid-cols-1"}`}>
                {finance.canView && (
                  <div className="min-w-0">
                    <p className="text-[11px] text-muted-foreground">Próxima cobrança</p>
                    <p className="font-medium">{facts.isLoading ? "…" : nextCharge(r)}</p>
                  </div>
                )}
                {margins.isAdmin && (
                  <div className="min-w-0">
                    <p className="text-[11px] text-muted-foreground">Margem do mês</p>
                    <p className={`font-medium ${marginTone(r)}`}>{margins.isLoading ? "…" : marginOf(r)}</p>
                  </div>
                )}
              </div>
              <p className="flex items-start gap-1.5 text-xs text-muted-foreground" title="Próximo passo">
                <Footprints className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                <span className={r.nextStep ? "text-foreground" : ""}>{r.nextStep || "Sem próximo passo"}</span>
              </p>
            </Link>
          ))}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border bg-card shadow-sm">
          <table className="w-full min-w-[860px] text-sm">
            <thead>
              <tr className="border-b text-left text-xs text-muted-foreground">
                <th className="px-3 py-2 font-medium">Cliente</th>
                <th className="px-3 py-2 font-medium">Situação</th>
                <th className="px-3 py-2 font-medium">Plano</th>
                <th className="px-3 py-2 font-medium">Entregas do mês</th>
                {finance.canView && <th className="px-3 py-2 font-medium">Próxima cobrança</th>}
                {margins.isAdmin && <th className="px-3 py-2 text-right font-medium">Margem</th>}
                <th className="px-3 py-2 font-medium">Próximo passo</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.client.id} className="border-b last:border-0 hover:bg-muted/40">
                  <td className="px-3 py-2">
                    <Link
                      to="/clientes/$clientId"
                      params={{ clientId: r.client.id }}
                      className="flex min-w-0 items-center gap-2 font-medium hover:text-primary"
                    >
                      <ClientLogo path={r.client.logo_url} name={r.client.name} className="size-7 shrink-0" />
                      <span className="min-w-0">
                        <span className="block max-w-[220px] truncate">{r.client.name}</span>
                        <span className="block max-w-[220px] truncate text-[11px] font-normal text-muted-foreground">
                          {nameOf(r.client.account_manager_id)}
                        </span>
                      </span>
                    </Link>
                  </td>
                  <td className="px-3 py-2">
                    <SituationBadge situation={r.situation} reason={r.reason} />
                    {r.exit && <p className="mt-0.5 text-[11px] text-amber-700 dark:text-amber-300">{countdown(r.exit.end_date)}</p>}
                  </td>
                  <td className="px-3 py-2 text-muted-foreground">{r.client.is_internal ? "Interno" : r.client.plan || "—"}</td>
                  <td className="px-3 py-2 tabular-nums">{facts.isLoading ? "…" : deliveries(r)}</td>
                  {finance.canView && <td className="px-3 py-2 tabular-nums">{facts.isLoading ? "…" : nextCharge(r)}</td>}
                  {margins.isAdmin && (
                    <td className={`px-3 py-2 text-right font-medium tabular-nums ${marginTone(r)}`}>
                      {margins.isLoading ? "…" : marginOf(r)}
                    </td>
                  )}
                  <td className="max-w-[260px] truncate px-3 py-2 text-muted-foreground" title={r.nextStep}>
                    {r.nextStep || "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <NewClientWizard open={newClientOpen} onOpenChange={setNewClientOpen} />
    </div>
  );
}

function countdown(end: string) {
  const d = daysUntil(end);
  return d > 0 ? `Sai em ${d} dia${d === 1 ? "" : "s"} · ${dateBR(end)}` : d === 0 ? "Sai hoje" : "Encerra hoje à noite";
}
