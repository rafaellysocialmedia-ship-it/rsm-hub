import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Link2, Loader2, PlugZap, RefreshCw, Settings2 } from "lucide-react";
import { toast } from "sonner";

import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import {
  periodRange,
  totalsOf,
  useMetaAccess,
  useMetaAccounts,
  useMetaDaily,
  useMetaStatus,
  type MetaDaily,
  type MetaPeriod,
  type MetaTotals,
} from "@/hooks/use-meta-ads";
import { money, num } from "@/lib/traffic";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";

const PERIODS: [MetaPeriod, string][] = [
  ["7", "Últimos 7 dias"],
  ["30", "Últimos 30 dias"],
  ["90", "Últimos 90 dias"],
  ["month", "Este mês"],
  ["last_month", "Mês passado"],
];

const pctFmt = (v: number | null) => (v == null ? "—" : `${v.toFixed(2).replace(".", ",")}%`);
const cplFmt = (v: number | null) => (v == null ? "—" : money(v));

async function authed(path: string) {
  const { data } = await supabase.auth.getSession();
  const res = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session?.access_token ?? ""}` },
    body: "{}",
  });
  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) throw new Error(String(body.error ?? "Não foi possível concluir."));
  return body;
}

/**
 * Painel de Meta Ads (Lote 18), só leitura. Sem `clientId`: total da agência e uma linha por
 * cliente. Com `clientId`: resumo do cliente e uma linha por campanha.
 */
export function MetaAdsPanel({ clientId, compact = false }: { clientId?: string; compact?: boolean }) {
  const { canView, canEdit } = useMetaAccess();
  const { hasRole } = useAuth();
  const isAdmin = hasRole("administrator");
  const qc = useQueryClient();
  const status = useMetaStatus(canView);
  const accounts = useMetaAccounts(canView);
  const [period, setPeriod] = useState<MetaPeriod>("30");
  const [mapOpen, setMapOpen] = useState(false);
  const range = periodRange(period);
  const cur = useMetaDaily(range.from, range.to, clientId, canView && !!status.data?.connected);
  const prev = useMetaDaily(range.prevFrom, range.prevTo, clientId, canView && !!status.data?.connected);

  const connect = useMutation({
    mutationFn: async () => {
      const r = await authed("/api/meta-ads/connect-url");
      window.location.href = String(r.url);
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const sync = useMutation({
    mutationFn: () => authed("/api/meta-ads/sync"),
    onSuccess: (r) => {
      toast.success(`Números atualizados (${num(Number(r.rows ?? 0))} linhas).`);
      void qc.invalidateQueries({ queryKey: ["meta-ads-daily"] });
      void qc.invalidateQueries({ queryKey: ["meta-ads-status"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  // Volta do login da Meta: /trafego?meta=ok|erro&motivo=...
  useEffect(() => {
    if (clientId || typeof window === "undefined") return;
    const sp = new URLSearchParams(window.location.search);
    const r = sp.get("meta");
    if (!r) return;
    const motivo = sp.get("motivo");
    if (r === "ok") toast.success("Meta Ads conectado. Agora ligue cada conta de anúncios ao cliente dela.");
    else
      toast.error(
        motivo === "negado" ? "A permissão foi recusada na Meta." : motivo === "expirado" ? "O pedido expirou. Tente conectar de novo." : "Não foi possível conectar a Meta.",
      );
    sp.delete("meta");
    sp.delete("motivo");
    window.history.replaceState(null, "", `${window.location.pathname}${sp.toString() ? `?${sp}` : ""}`);
  }, [clientId]);

  const myAccounts = (accounts.data ?? []).filter((a) => !clientId || a.client_id === clientId);
  const t = useMemo(() => totalsOf(cur.data ?? []), [cur.data]);
  const p = useMemo(() => totalsOf(prev.data ?? []), [prev.data]);

  if (!canView || status.data === null || status.isLoading) return null;
  const connected = !!status.data?.connected;
  if (clientId && connected && myAccounts.length === 0 && !canEdit) return null;

  return (
    <Card className="space-y-4 p-5 shadow-soft" data-meta-ads-panel>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-base font-semibold">
            Meta Ads <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">só leitura</span>
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {connected
              ? `Conectado como ${status.data?.user_name ?? "agência"}${status.data?.last_sync_at ? ` · atualizado em ${new Date(status.data.last_sync_at).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}` : " · ainda sem atualização"}`
              : "Conecte a conta da agência na Meta para trazer investimento, leads e custo por lead."}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {connected && (
            <Select value={period} onValueChange={(v) => setPeriod(v as MetaPeriod)}>
              <SelectTrigger className="h-9 w-[160px]" aria-label="Período"><SelectValue /></SelectTrigger>
              <SelectContent>
                {PERIODS.map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}
              </SelectContent>
            </Select>
          )}
          {connected && canEdit && (
            <Button size="sm" variant="outline" className="h-9 gap-1.5" onClick={() => setMapOpen(true)}>
              <Settings2 className="h-4 w-4" aria-hidden /> Contas
            </Button>
          )}
          {connected && (
            <Button size="sm" variant="outline" className="h-9 gap-1.5" disabled={sync.isPending} onClick={() => sync.mutate()}>
              {sync.isPending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <RefreshCw className="h-4 w-4" aria-hidden />} Atualizar
            </Button>
          )}
          {isAdmin && (
            <Button size="sm" variant={connected ? "ghost" : "default"} className="h-9 gap-1.5" disabled={connect.isPending} onClick={() => connect.mutate()}>
              {connect.isPending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <PlugZap className="h-4 w-4" aria-hidden />}
              {connected ? "Reconectar" : "Conectar Meta Ads"}
            </Button>
          )}
        </div>
      </div>

      {connected && status.data?.last_error && (
        <p className="flex items-start gap-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-200">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden /> Última atualização com erro: {status.data.last_error}
        </p>
      )}

      {connected && myAccounts.length === 0 ? (
        <div className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
          {clientId ? "Nenhuma conta de anúncios ligada a este cliente." : "Nenhuma conta de anúncios ligada a clientes ainda."}
          {canEdit && (
            <div className="mt-3">
              <Button size="sm" variant="outline" className="gap-1.5" onClick={() => setMapOpen(true)}>
                <Link2 className="h-4 w-4" aria-hidden /> Ligar conta de anúncios
              </Button>
            </div>
          )}
        </div>
      ) : connected ? (
        <>
          <KpiRow t={t} p={p} loading={cur.isLoading} />
          {!compact && <Breakdown rows={cur.data ?? []} byClient={!clientId} accounts={myAccounts} />}
        </>
      ) : null}

      {mapOpen && <AccountsDialog open={mapOpen} onOpenChange={setMapOpen} clientId={clientId} />}
    </Card>
  );
}

function KpiRow({ t, p, loading }: { t: MetaTotals; p: MetaTotals; loading: boolean }) {
  const items: [string, string, string][] = [
    ["Investimento", money(t.spend), money(p.spend)],
    ["Alcance", num(t.reach), num(p.reach)],
    ["Cliques", num(t.clicks), num(p.clicks)],
    ["Leads", num(t.leads), num(p.leads)],
    ["Custo por lead", cplFmt(t.cpl), cplFmt(p.cpl)],
    ["CTR", pctFmt(t.ctr), pctFmt(p.ctr)],
  ];
  return (
    <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
      {items.map(([label, value, before]) => (
        <div key={label} className="rounded-lg border p-3">
          <p className="text-[11px] uppercase tracking-wider text-muted-foreground">{label}</p>
          <p className={cn("mt-1 text-lg font-semibold tabular-nums tracking-tight", loading && "opacity-40")}>{value}</p>
          <p className="text-xs text-muted-foreground tabular-nums">antes: {before}</p>
        </div>
      ))}
      <p className="col-span-full text-[11px] text-muted-foreground">
        Alcance somado por dia (a mesma pessoa pode contar em dias diferentes). "Antes" = período anterior do mesmo tamanho.
      </p>
    </div>
  );
}

function Breakdown({ rows, byClient, accounts }: { rows: MetaDaily[]; byClient: boolean; accounts: { client_id: string }[] }) {
  const names = useClientNames(byClient ? accounts.map((a) => a.client_id) : []);
  const groups = useMemo(() => {
    const m = new Map<string, { label: string; status: string | null; rows: MetaDaily[] }>();
    for (const r of rows) {
      const key = byClient ? r.client_id : r.campaign_id;
      const g = m.get(key) ?? { label: byClient ? "" : r.campaign_name ?? r.campaign_id, status: r.campaign_status, rows: [] };
      g.rows.push(r);
      m.set(key, g);
    }
    return Array.from(m.entries())
      .map(([key, g]) => ({ key, ...g, t: totalsOf(g.rows) }))
      .sort((a, b) => b.t.spend - a.t.spend);
  }, [rows, byClient]);
  if (!groups.length) return <p className="text-sm text-muted-foreground">Sem investimento no período.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[640px] text-sm">
        <thead>
          <tr className="border-b text-left text-xs text-muted-foreground">
            <th className="py-2 pr-3 font-medium">{byClient ? "Cliente" : "Campanha"}</th>
            <th className="py-2 pr-3 text-right font-medium">Investimento</th>
            <th className="py-2 pr-3 text-right font-medium">Alcance</th>
            <th className="py-2 pr-3 text-right font-medium">Cliques</th>
            <th className="py-2 pr-3 text-right font-medium">Leads</th>
            <th className="py-2 pr-3 text-right font-medium">Custo por lead</th>
            <th className="py-2 text-right font-medium">CTR</th>
          </tr>
        </thead>
        <tbody>
          {groups.map((g) => (
            <tr key={g.key} className="border-b last:border-0">
              <td className="py-2 pr-3">
                <span className="font-medium">{byClient ? names.get(g.key) ?? "Cliente" : g.label}</span>
                {!byClient && g.status && (
                  <span className="ml-2 rounded-full bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
                    {g.status === "ACTIVE" ? "Ativa" : g.status === "PAUSED" ? "Pausada" : g.status.toLowerCase()}
                  </span>
                )}
              </td>
              <td className="py-2 pr-3 text-right tabular-nums">{money(g.t.spend)}</td>
              <td className="py-2 pr-3 text-right tabular-nums">{num(g.t.reach)}</td>
              <td className="py-2 pr-3 text-right tabular-nums">{num(g.t.clicks)}</td>
              <td className="py-2 pr-3 text-right tabular-nums">{num(g.t.leads)}</td>
              <td className="py-2 pr-3 text-right tabular-nums">{cplFmt(g.t.cpl)}</td>
              <td className="py-2 text-right tabular-nums">{pctFmt(g.t.ctr)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}


function useClientNames(ids: string[]) {
  const key = Array.from(new Set(ids)).sort();
  const { data } = useQuery({
    queryKey: ["client-names", key],
    enabled: key.length > 0,
    queryFn: async () => {
      const { data } = await supabase.from("clients").select("id, name").in("id", key);
      return new Map((data ?? []).map((c) => [c.id as string, c.name as string]));
    },
  });
  return data ?? new Map<string, string>();
}

function AccountsDialog({ open, onOpenChange, clientId }: { open: boolean; onOpenChange: (v: boolean) => void; clientId?: string }) {
  const qc = useQueryClient();
  const linked = useMetaAccounts(open);
  const remote = useQuery({
    queryKey: ["meta-remote-accounts"],
    enabled: open,
    retry: false,
    queryFn: async () => (await authed("/api/meta-ads/accounts")).accounts as { id: string; name: string; currency: string; account_status: number }[],
  });
  const clients = useQuery({
    queryKey: ["clients-active-names"],
    enabled: open && !clientId,
    queryFn: async () => {
      const { data } = await supabase.from("clients").select("id, name").eq("churned", false).order("name");
      return (data ?? []) as { id: string; name: string }[];
    },
  });
  const save = useMutation({
    mutationFn: async ({ acc, client }: { acc: { id: string; name: string; currency: string }; client: string | null }) => {
      const existing = (linked.data ?? []).find((a) => a.ad_account_id === acc.id);
      if (!client) {
        if (existing) {
          const { error } = await supabase.from("client_ad_accounts").delete().eq("id", existing.id);
          if (error) throw error;
        }
        return;
      }
      if (existing) {
        const { error } = await supabase.from("client_ad_accounts").update({ client_id: client, name: acc.name, currency: acc.currency }).eq("id", existing.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from("client_ad_accounts").insert({ client_id: client, ad_account_id: acc.id, name: acc.name, currency: acc.currency });
        if (error) throw error;
      }
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["meta-ad-accounts"] });
      toast.success("Conta atualizada. Clique em Atualizar para trazer os números.");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Contas de anúncios</DialogTitle>
          <DialogDescription>Ligue cada conta da Meta ao cliente dela. Só leitura: nada é criado, pausado ou editado nos anúncios.</DialogDescription>
        </DialogHeader>
        {remote.isLoading ? (
          <div className="flex justify-center py-8"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" aria-label="Carregando contas" /></div>
        ) : remote.error ? (
          <p className="text-sm text-destructive">{(remote.error as Error).message}</p>
        ) : !remote.data?.length ? (
          <p className="text-sm text-muted-foreground">O login conectado não enxerga nenhuma conta de anúncios.</p>
        ) : (
          <ul className="max-h-[60vh] divide-y overflow-y-auto rounded-lg border">
            {remote.data.map((acc) => {
              const current = (linked.data ?? []).find((a) => a.ad_account_id === acc.id);
              return (
                <li key={acc.id} className="flex flex-wrap items-center justify-between gap-2 p-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{acc.name}</p>
                    <p className="text-xs text-muted-foreground">{acc.id.replace("act_", "")} · {acc.currency}{acc.account_status !== 1 ? " · inativa" : ""}</p>
                  </div>
                  {clientId ? (
                    <Button size="sm" variant={current?.client_id === clientId ? "secondary" : "outline"} disabled={save.isPending}
                      onClick={() => save.mutate({ acc, client: current?.client_id === clientId ? null : clientId })}>
                      {current?.client_id === clientId ? "Desligar" : current ? "Mover para este cliente" : "Ligar a este cliente"}
                    </Button>
                  ) : (
                    <Select value={current?.client_id ?? "none"} onValueChange={(v) => save.mutate({ acc, client: v === "none" ? null : v })}>
                      <SelectTrigger className="h-9 w-[220px]" aria-label={`Cliente da conta ${acc.name}`}><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">Sem cliente</SelectItem>
                        {(clients.data ?? []).map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  );
}
