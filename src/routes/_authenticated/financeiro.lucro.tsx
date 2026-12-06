import { createFileRoute, Link } from "@tanstack/react-router";
import { Fragment, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, ArrowDownRight, ArrowUpRight, ChevronDown, ChevronRight, Lock, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { useTimeClients } from "@/hooks/use-time";
import { useTeamCosts } from "@/components/time/team-costs";
import {
  brl,
  COST_CATEGORIES,
  monthLong,
  monthShort,
  pct,
  type ProfitClientRow,
  type ProfitReport,
} from "@/lib/profit";
import { fmtHours, todayFortaleza } from "@/lib/time-tracking";
import { HoursBar } from "@/components/time/hours-bar";
import { useProfitReport } from "@/hooks/use-profit";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/financeiro/lucro")({
  head: () => ({ meta: [{ title: "Lucro por cliente · Financeiro · RSM" }] }),
  validateSearch: (s: Record<string, unknown>): { mes?: string } => ({
    mes: typeof s.mes === "string" && /^\d{4}-\d{2}$/.test(s.mes) ? s.mes : undefined,
  }),
  component: ProfitPage,
});

function ProfitPage() {
  const { hasRole } = useAuth();
  const isAdmin = hasRole("administrator");
  const { mes } = Route.useSearch();
  const navigate = Route.useNavigate();
  const month = mes ?? todayFortaleza().slice(0, 7);
  const report = useProfitReport(month, 3, isAdmin);
  const [open, setOpen] = useState<string | null>(null);

  if (!isAdmin)
    return (
      <div className="px-6 py-16 text-center text-sm text-muted-foreground">
        <Lock className="mx-auto mb-2 h-5 w-5" /> Lucro e custos são vistos só pelo administrador.
      </div>
    );

  const r = report.data;
  const current = (r?.clients ?? []).filter((c) => c.month.startsWith(month));
  const ranking = current.filter((c) => !c.internal).sort((a, b) => (b.margin ?? -Infinity) - (a.margin ?? -Infinity));
  const internal = current.filter((c) => c.internal);
  const agency = r?.agency.find((a) => a.month.startsWith(month));
  const threshold = r?.margin_alert_pct ?? 30;
  const months = (r?.agency ?? []).map((a) => a.month);

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6 p-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
            Lucro por cliente
            <Badge variant="outline" className="gap-1 text-[11px] font-normal">
              <Lock className="h-3 w-3" /> só administrador
            </Badge>
          </h1>
          <p className="text-sm text-muted-foreground">
            Receita (mensalidade recebida) − custo das horas − custos diretos − parte dos custos fixos = lucro.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Label htmlFor="mes" className="text-sm">
            Mês
          </Label>
          <Input
            id="mes"
            type="month"
            className="w-[170px]"
            value={month}
            max={todayFortaleza().slice(0, 7)}
            onChange={(e) => e.target.value && void navigate({ search: { mes: e.target.value }, replace: true })}
          />
        </div>
      </header>

      {r && r.missing_rates.length > 0 && (
        <div className="flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/5 p-3 text-sm">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
          <span>
            Sem custo/hora cadastrado: <strong>{r.missing_rates.join(", ")}</strong>. As horas dessas pessoas entram com custo zero.{" "}
            <Link to="/configuracoes/equipe" className="underline">
              Cadastrar em Configurações › Equipe
            </Link>
          </span>
        </div>
      )}

      {/* Relatório da agência */}
      <section aria-label="Agência no mês" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat
          label={`Margem da agência · ${month.slice(5)}/${month.slice(0, 4)}`}
          value={pct(agency?.margin)}
          hint={`Lucro ${brl(agency?.profit)} de ${brl(agency?.revenue)} recebidos`}
          tone={agency?.margin != null && agency.margin < threshold ? "danger" : "neutral"}
        />
        <Stat
          label="Horas totais"
          value={fmtHours(agency?.total_hours)}
          hint={`${fmtHours(agency?.billable_hours)} faturáveis · ${fmtHours(agency?.internal_hours)} internas`}
        />
        <Stat
          label="Utilização"
          value={pct(agency?.utilization)}
          hint="Horas faturáveis ÷ horas totais"
        />
        <Stat
          label="Custo/hora médio"
          value={agency?.avg_hour_cost != null ? brl(agency.avg_hour_cost) : "—"}
          hint={`Horas ${brl(agency?.hour_cost)} · diretos ${brl(agency?.direct)} · fixos ${brl(agency?.fixed)}`}
        />
      </section>

      {/* Ranking */}
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 pb-2">
          <div>
            <CardTitle className="text-base">Ranking por margem · {monthLong(month + "-01")}</CardTitle>
            <CardDescription>Clique no cliente para abrir a conta. Margem abaixo de {pct(threshold)} fica em destaque.</CardDescription>
          </div>
          <ThresholdEditor value={threshold} />
        </CardHeader>
        <CardContent className="overflow-x-auto p-0">
          <table className="w-full min-w-[900px] text-sm">
            <thead className="border-b text-left text-xs text-muted-foreground">
              <tr>
                <th className="px-4 py-2 font-medium">#</th>
                <th className="px-2 py-2 font-medium">Cliente</th>
                <th className="px-2 py-2 text-right font-medium">Receita</th>
                <th className="px-2 py-2 font-medium">Horas usadas × previstas</th>
                <th className="px-2 py-2 text-right font-medium">Custo horas</th>
                <th className="px-2 py-2 text-right font-medium">Diretos</th>
                <th className="px-2 py-2 text-right font-medium">Fixos</th>
                <th className="px-2 py-2 text-right font-medium">Lucro</th>
                <th className="px-4 py-2 text-right font-medium">Margem</th>
              </tr>
            </thead>
            <tbody>
              {report.isLoading && (
                <tr>
                  <td colSpan={9} className="px-4 py-8 text-center text-muted-foreground">
                    Calculando…
                  </td>
                </tr>
              )}
              {ranking.map((c, i) => {
                const low = c.margin == null || c.margin < threshold;
                const isOpen = open === c.client_id;
                return (
                  <Fragment key={c.client_id}>
                    <tr
                      className={cn("cursor-pointer border-b last:border-0 hover:bg-muted/40", low && "bg-red-500/[0.04]")}
                      onClick={() => setOpen(isOpen ? null : c.client_id)}
                    >
                      <td className="px-4 py-2.5 tabular-nums text-muted-foreground">{i + 1}</td>
                      <td className="px-2 py-2.5 font-medium">
                        <span className="inline-flex items-center gap-1">
                          {isOpen ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                          {c.name}
                        </span>
                      </td>
                      <td className="px-2 py-2.5 text-right tabular-nums">{brl(c.revenue)}</td>
                      <td className="px-2 py-2.5">
                        <HoursBar used={c.hours} planned={c.planned_hours} />
                        {(c.negotiation_hours ?? 0) > 0 && (
                          <span className="mt-0.5 block text-[11px] font-medium text-violet-700 dark:text-violet-300">
                            {fmtHours(c.negotiation_hours)} em negociação
                          </span>
                        )}
                      </td>
                      <td className="px-2 py-2.5 text-right tabular-nums">{brl(c.hour_cost)}</td>
                      <td className="px-2 py-2.5 text-right tabular-nums">{brl(c.direct)}</td>
                      <td className="px-2 py-2.5 text-right tabular-nums">{brl(c.fixed_share)}</td>
                      <td className={cn("px-2 py-2.5 text-right font-medium tabular-nums", c.profit < 0 && "text-red-600")}>
                        {brl(c.profit)}
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <span
                          className={cn(
                            "inline-flex rounded-full border px-2 py-0.5 text-xs font-semibold tabular-nums",
                            low
                              ? "border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-300"
                              : "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
                          )}
                        >
                          {c.margin == null ? "sem receita" : pct(c.margin)}
                        </span>
                      </td>
                    </tr>
                    {isOpen && (
                      <tr className="border-b bg-muted/20">
                        <td />
                        <td colSpan={8} className="px-2 py-3">
                          <MarginBreakdown row={c} />
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
              {!report.isLoading && !ranking.length && (
                <tr>
                  <td colSpan={9} className="px-4 py-8 text-center text-muted-foreground">
                    Nenhum cliente com receita, horas ou custos neste mês.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
          {internal.length > 0 && (
            <p className="border-t px-4 py-2.5 text-xs text-muted-foreground">
              Fora do ranking (cliente interno):{" "}
              {internal.map((c) => `${c.name} · ${fmtHours(c.hours)}`).join(" · ")}
            </p>
          )}
        </CardContent>
      </Card>

      {/* Tendência de 3 meses */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Tendência · últimos 3 meses</CardTitle>
          <CardDescription>Margem de cada cliente mês a mês.</CardDescription>
        </CardHeader>
        <CardContent className="overflow-x-auto p-0">
          <table className="w-full min-w-[560px] text-sm">
            <thead className="border-b text-left text-xs text-muted-foreground">
              <tr>
                <th className="px-4 py-2 font-medium">Cliente</th>
                {months.map((m) => (
                  <th key={m} className="px-2 py-2 text-right font-medium">
                    {monthShort(m)}
                  </th>
                ))}
                <th className="px-4 py-2 text-right font-medium">Tendência</th>
              </tr>
            </thead>
            <tbody>
              <TrendRow
                name="Agência"
                strong
                values={(r?.agency ?? []).map((a) => a.margin)}
                threshold={threshold}
              />
              {ranking.map((c) => (
                <TrendRow
                  key={c.client_id}
                  name={c.name}
                  values={months.map((m) => r?.clients.find((x) => x.client_id === c.client_id && x.month === m)?.margin ?? null)}
                  threshold={threshold}
                />
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>

      <CostsManager month={month} />
    </div>
  );
}

function Stat({ label, value, hint, tone = "neutral" }: { label: string; value: string; hint: string; tone?: "neutral" | "danger" }) {
  return (
    <div className={cn("rounded-xl border p-4", tone === "danger" && "border-red-500/30 bg-red-500/5")}>
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={cn("mt-1 text-2xl font-semibold tabular-nums", tone === "danger" && "text-red-700 dark:text-red-300")}>{value}</p>
      <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>
    </div>
  );
}

/** A conta aberta, passo a passo. */
function MarginBreakdown({ row }: { row: ProfitClientRow }) {
  const lines: [string, number, string?][] = [
    ["Receita (mensalidades recebidas da competência)", row.revenue],
    [
      `− Custo das horas (${fmtHours(row.hours)} × custo/hora de quem trabalhou${
        (row.negotiation_hours ?? 0) > 0 ? `; ${fmtHours(row.negotiation_hours)} em negociação, com o cliente congelado` : ""
      })`,
      -row.hour_cost,
    ],
    ["− Custos diretos do cliente", -row.direct],
    ["− Parte dos custos fixos (proporcional às horas)", -row.fixed_share],
  ];
  return (
    <div className="max-w-xl space-y-1 text-sm">
      {lines.map(([l, v]) => (
        <div key={l} className="flex justify-between gap-4">
          <span className="text-muted-foreground">{l}</span>
          <span className="tabular-nums">{brl(v)}</span>
        </div>
      ))}
      <div className="flex justify-between gap-4 border-t pt-1 font-semibold">
        <span>= Lucro</span>
        <span className="tabular-nums">{brl(row.profit)}</span>
      </div>
      <div className="flex justify-between gap-4">
        <span className="text-muted-foreground">Margem = lucro ÷ receita</span>
        <span className="tabular-nums">{row.margin == null ? "sem receita" : pct(row.margin)}</span>
      </div>
      {row.no_rate && <p className="text-xs text-amber-700">Alguém trabalhou neste cliente sem custo/hora cadastrado.</p>}
    </div>
  );
}

function TrendRow({ name, values, threshold, strong }: { name: string; values: (number | null)[]; threshold: number; strong?: boolean }) {
  const known = values.filter((v): v is number => v != null);
  const delta = known.length >= 2 ? known[known.length - 1] - known[0] : null;
  return (
    <tr className={cn("border-b last:border-0", strong && "bg-muted/30 font-medium")}>
      <td className="px-4 py-2">{name}</td>
      {values.map((v, i) => (
        <td key={i} className={cn("px-2 py-2 text-right tabular-nums", v != null && v < threshold && "text-red-600")}>
          {pct(v)}
        </td>
      ))}
      <td className="px-4 py-2 text-right">
        {delta == null ? (
          <span className="text-muted-foreground">—</span>
        ) : (
          <span className={cn("inline-flex items-center gap-0.5 tabular-nums", delta >= 0 ? "text-emerald-600" : "text-red-600")}>
            {delta >= 0 ? <ArrowUpRight className="h-3.5 w-3.5" /> : <ArrowDownRight className="h-3.5 w-3.5" />}
            {Math.abs(delta).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} p.p.
          </span>
        )}
      </td>
    </tr>
  );
}

function ThresholdEditor({ value }: { value: number }) {
  const qc = useQueryClient();
  const [v, setV] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: async (n: number) => {
      const { error } = await supabase.from("profit_settings").update({ margin_alert_pct: n, updated_at: new Date().toISOString() }).eq("id", 1);
      if (error) throw error;
    },
    onSuccess: () => {
      setV(null);
      void qc.invalidateQueries({ queryKey: ["profit-report"] });
      toast.success("Margem mínima salva");
    },
    onError: (e: Error) => toast.error(e.message),
  });
  return (
    <label className="flex items-center gap-2 text-xs text-muted-foreground">
      Destacar abaixo de
      <Input
        className="h-8 w-16 text-right"
        inputMode="decimal"
        value={v ?? String(value)}
        onChange={(e) => setV(e.target.value)}
        onBlur={() => {
          if (v == null) return;
          const n = Number(v.replace(",", "."));
          if (Number.isFinite(n) && n >= 0 && n <= 100 && n !== value) save.mutate(n);
          else setV(null);
        }}
      />
      %
    </label>
  );
}

/* --------------------------- Custos diretos e fixos --------------------------- */

function CostsManager({ month }: { month: string }) {
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-base">Custos</CardTitle>
        <CardDescription>
          Custos diretos são de um cliente só (freelancer, banco de imagens, ferramenta só dele). Investimento em anúncios do
          cliente não entra: é dinheiro dele. Custos fixos da agência são divididos entre os clientes ativos pelas horas.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Tabs defaultValue="direct">
          <TabsList>
            <TabsTrigger value="direct">Custos diretos · {month.slice(5)}/{month.slice(0, 4)}</TabsTrigger>
            <TabsTrigger value="fixed">Custos fixos</TabsTrigger>
          </TabsList>
          <TabsContent value="direct" className="mt-4">
            <DirectCosts month={month} />
          </TabsContent>
          <TabsContent value="fixed" className="mt-4">
            <FixedCosts month={month} />
          </TabsContent>
        </Tabs>
      </CardContent>
    </Card>
  );
}

const parseMoney = (s: string) => Number(s.replace(/\./g, "").replace(",", "."));

function DirectCosts({ month }: { month: string }) {
  const qc = useQueryClient();
  const { data: clients = [] } = useTimeClients();
  const people = useTeamCosts();
  const freelancers = (people.data ?? []).filter((p) => p.kind === "freelancer");
  const list = useQuery({
    queryKey: ["client-costs", month],
    queryFn: async () => {
      const { data, error } = await supabase.from("client_costs").select("*").eq("month", month + "-01").order("created_at");
      if (error) throw error;
      return data ?? [];
    },
  });
  const [clientId, setClientId] = useState("");
  const [category, setCategory] = useState("freelancer");
  const [freelancerId, setFreelancerId] = useState("none");
  const [qty, setQty] = useState("1");
  const [desc, setDesc] = useState("");
  const [amount, setAmount] = useState("");
  const fl = freelancers.find((f) => f.id === freelancerId);
  const suggested = useMemo(() => {
    if (!fl) return null;
    const rate = fl.cost_mode === "per_delivery" ? fl.delivery_rate : fl.cost_mode === "hourly" ? fl.hourly_rate : null;
    const q = parseMoney(qty);
    return rate != null && Number.isFinite(q) ? Number(rate) * q : null;
  }, [fl, qty]);
  const invalidate = () => {
    void qc.invalidateQueries({ queryKey: ["client-costs"] });
    void qc.invalidateQueries({ queryKey: ["profit-report"] });
  };
  const add = useMutation({
    mutationFn: async () => {
      const value = amount ? parseMoney(amount) : (suggested ?? NaN);
      if (!clientId) throw new Error("Escolha o cliente");
      if (!Number.isFinite(value) || value < 0) throw new Error("Informe o valor");
      const description = desc.trim() || (fl ? `${fl.name} · ${qty} ${fl.cost_mode === "hourly" ? "h" : "entrega(s)"}` : "");
      if (description.length < 2) throw new Error("Descreva o custo");
      const { error } = await supabase.from("client_costs").insert({
        client_id: clientId,
        month: month + "-01",
        category,
        description,
        freelancer_id: category === "freelancer" && fl ? fl.id : null,
        quantity: category === "freelancer" && fl ? parseMoney(qty) : null,
        amount: Math.round(value * 100) / 100,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      setDesc("");
      setAmount("");
      invalidate();
      toast.success("Custo direto lançado");
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const del = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("client_costs").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: invalidate,
  });
  const name = (id: string) => clients.find((c) => c.id === id)?.name ?? "Cliente";

  return (
    <div className="space-y-4">
      <div className="grid gap-2 md:grid-cols-[1fr_170px_1fr_90px_1fr_130px_auto]">
        <Select value={clientId} onValueChange={setClientId}>
          <SelectTrigger aria-label="Cliente">
            <SelectValue placeholder="Cliente" />
          </SelectTrigger>
          <SelectContent>
            {clients.filter((c) => !c.is_internal).map((c) => (
              <SelectItem key={c.id} value={c.id}>
                {c.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={category} onValueChange={setCategory}>
          <SelectTrigger aria-label="Tipo">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {Object.entries(COST_CATEGORIES).map(([k, l]) => (
              <SelectItem key={k} value={k}>
                {l}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {category === "freelancer" ? (
          <Select value={freelancerId} onValueChange={setFreelancerId}>
            <SelectTrigger aria-label="Freelancer">
              <SelectValue placeholder="Freelancer" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">Sem cadastro</SelectItem>
              {freelancers.map((f) => (
                <SelectItem key={f.id} value={f.id}>
                  {f.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : (
          <span className="hidden md:block" />
        )}
        <Input
          aria-label={fl?.cost_mode === "hourly" ? "Horas" : "Entregas"}
          placeholder={fl?.cost_mode === "hourly" ? "horas" : "qtd."}
          value={qty}
          disabled={!fl}
          onChange={(e) => setQty(e.target.value)}
        />
        <Input placeholder="Descrição" value={desc} onChange={(e) => setDesc(e.target.value)} />
        <Input
          inputMode="decimal"
          placeholder={suggested != null ? brl(suggested) : "Valor R$"}
          aria-label="Valor"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
        />
        <Button className="gap-1" disabled={add.isPending} onClick={() => add.mutate()}>
          <Plus className="h-4 w-4" /> Lançar
        </Button>
      </div>
      <ul className="divide-y rounded-lg border">
        {(list.data ?? []).map((c) => (
          <li key={c.id} className="flex items-center justify-between gap-2 px-3 py-2 text-sm">
            <span>
              <strong>{name(c.client_id)}</strong> · {COST_CATEGORIES[c.category] ?? c.category} · {c.description}
            </span>
            <span className="flex items-center gap-2">
              <span className="tabular-nums">{brl(c.amount)}</span>
              <Button size="sm" variant="ghost" aria-label="Apagar custo" onClick={() => del.mutate(c.id)}>
                <Trash2 className="h-4 w-4" />
              </Button>
            </span>
          </li>
        ))}
        {!list.data?.length && <li className="px-3 py-3 text-sm text-muted-foreground">Nenhum custo direto neste mês.</li>}
      </ul>
    </div>
  );
}

function FixedCosts({ month }: { month: string }) {
  const qc = useQueryClient();
  const list = useQuery({
    queryKey: ["fixed-costs"],
    queryFn: async () => {
      const { data, error } = await supabase.from("agency_fixed_costs").select("*").order("start_month", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });
  const [desc, setDesc] = useState("");
  const [amount, setAmount] = useState("");
  const [start, setStart] = useState(month);
  const invalidate = () => {
    void qc.invalidateQueries({ queryKey: ["fixed-costs"] });
    void qc.invalidateQueries({ queryKey: ["profit-report"] });
  };
  const add = useMutation({
    mutationFn: async () => {
      const value = parseMoney(amount);
      if (desc.trim().length < 2) throw new Error("Descreva o custo");
      if (!Number.isFinite(value) || value < 0) throw new Error("Informe o valor mensal");
      const { error } = await supabase.from("agency_fixed_costs").insert({ description: desc.trim(), amount: value, start_month: start + "-01" });
      if (error) throw error;
    },
    onSuccess: () => {
      setDesc("");
      setAmount("");
      invalidate();
      toast.success("Custo fixo salvo");
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const end = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("agency_fixed_costs").update({ end_month: month + "-01" }).eq("id", id);
      if (error) throw error;
    },
    onSuccess: invalidate,
  });
  const del = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("agency_fixed_costs").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: invalidate,
  });
  const active = (list.data ?? []).filter((f) => f.start_month <= month + "-01" && (!f.end_month || f.end_month >= month + "-01"));
  const total = active.reduce((s, f) => s + Number(f.amount), 0);
  return (
    <div className="space-y-4">
      <div className="grid gap-2 md:grid-cols-[1fr_150px_170px_auto]">
        <Input placeholder="Ex.: Canva, internet, contador" value={desc} onChange={(e) => setDesc(e.target.value)} />
        <Input inputMode="decimal" placeholder="R$ por mês" value={amount} onChange={(e) => setAmount(e.target.value)} aria-label="Valor mensal" />
        <Input type="month" value={start} onChange={(e) => setStart(e.target.value)} aria-label="A partir de" />
        <Button className="gap-1" disabled={add.isPending} onClick={() => add.mutate()}>
          <Plus className="h-4 w-4" /> Adicionar
        </Button>
      </div>
      <ul className="divide-y rounded-lg border">
        {(list.data ?? []).map((f) => {
          const on = active.some((a) => a.id === f.id);
          return (
            <li key={f.id} className={cn("flex items-center justify-between gap-2 px-3 py-2 text-sm", !on && "opacity-60")}>
              <span>
                {f.description}
                <span className="text-xs text-muted-foreground">
                  {" "}
                  · desde {monthShort(f.start_month)}
                  {f.end_month ? ` até ${monthShort(f.end_month)}` : ""}
                </span>
              </span>
              <span className="flex items-center gap-2">
                <span className="tabular-nums">{brl(f.amount)}/mês</span>
                {on && !f.end_month && (
                  <Button size="sm" variant="ghost" className="text-xs" onClick={() => end.mutate(f.id)}>
                    Encerrar neste mês
                  </Button>
                )}
                <Button size="sm" variant="ghost" aria-label="Apagar custo fixo" onClick={() => del.mutate(f.id)}>
                  <Trash2 className="h-4 w-4" />
                </Button>
              </span>
            </li>
          );
        })}
        {!list.data?.length && <li className="px-3 py-3 text-sm text-muted-foreground">Nenhum custo fixo cadastrado.</li>}
      </ul>
      <p className="text-sm">
        Total no mês: <strong className="tabular-nums">{brl(total)}</strong>
      </p>
    </div>
  );
}
