import { useEffect, useState, type ReactNode } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { AtSign, Check, Footprints } from "lucide-react";
import { toast } from "sonner";

import { supabase } from "@/integrations/supabase/client";
import { useFinanceAccess } from "@/hooks/use-finance";
import { useStaffMembers } from "@/hooks/use-staff";
import { useRetention } from "@/hooks/use-retention";
import { useClientMonthFacts } from "@/hooks/use-client-facts";
import { useNextSteps } from "@/hooks/use-client-lifecycle";
import { useAuth } from "@/hooks/use-auth";
import { useInstagramResults } from "@/components/instagram/use-instagram-results";
import { dateBR, todayFortalezaISO, type AlertLevel, type Situation } from "@/lib/client-lifecycle";
import { brl } from "@/lib/profit";
import { ClientLogo } from "@/components/clients/client-logo";
import { AlertChip, SituationBadge } from "@/components/clients/situation-badge";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

type HeaderClient = {
  id: string;
  name: string;
  logo_url: string | null;
  plan: string | null;
  is_internal?: boolean | null;
  churned?: boolean | null;
  monthly_post_quota: number | null;
  account_manager_id?: string | null;
  instagram_handle?: string | null;
};

/** Topo fixo da ficha 360°: quem é, situação, próximo passo e 4 números do mês. */
export function Client360Header({
  client,
  situation,
  actions,
  onTab,
  reviewDate,
}: {
  client: HeaderClient;
  situation: { situation: Situation; reason: string; alert?: AlertLevel | null; alertReason?: string } | null;
  reviewDate?: string | null;
  actions: ReactNode;
  onTab: (tab: string) => void;
}) {
  const finance = useFinanceAccess();
  const staff = useStaffMembers();
  const retention = useRetention();
  const facts = useClientMonthFacts(client.id);
  const month = todayFortalezaISO().slice(0, 7);
  const ig = useInstagramResults(client.id, month);
  const f = facts.data?.get(client.id);
  const owner = staff.data?.find((s) => s.id === client.account_manager_id);
  const approvals = retention.data?.find((a) => a.client_id === client.id)?.approvals_pending;
  const connected = ig.data?.connectedClients.has(client.id);

  const tiles: { label: string; value: string; hint: string; tab: string; tone?: string }[] = [
    {
      label: "Entregas do mês",
      value: client.monthly_post_quota ? `${f?.delivered ?? 0} de ${client.monthly_post_quota}` : String(f?.delivered ?? 0),
      hint: client.monthly_post_quota ? "posts aprovados, agendados ou publicados" : "posts entregues (sem cota no plano)",
      tab: "contents",
    },
    {
      label: "Aprovações pendentes",
      value: approvals == null ? "—" : String(approvals),
      hint: approvals ? "aguardando o cliente" : "nada esperando o cliente",
      tab: "approvals",
      tone: approvals ? "text-amber-700 dark:text-amber-300" : undefined,
    },
    {
      label: "Alcance do mês",
      value: connected ? (ig.data?.reach ?? 0).toLocaleString("pt-BR") : "—",
      hint: connected ? "contas alcançadas nos posts do mês" : "Instagram não conectado",
      tab: "reports",
    },
    {
      label: "Mensalidade",
      value: client.is_internal
        ? "Interno"
        : !finance.canView
          ? "—"
          : f?.monthCharge
            ? f.monthCharge.status === "paid"
              ? "Paga"
              : f.monthCharge.status === "overdue"
                ? "Atrasada"
                : f.monthCharge.status === "negotiation"
                  ? "Em negociação"
                : "Em aberto"
            : "Sem cobrança",
      hint:
        finance.canView && f?.monthCharge
          ? `${finance.isAdmin ? brl(f.monthCharge.amount) + " · " : ""}${f.monthCharge.status === "paid" ? "deste mês" : "vence " + (f.nextCharge ? dateBR(f.nextCharge) : "este mês")}`
          : finance.canView
            ? "nenhuma cobrança neste mês"
            : "visível para o financeiro",
      tab: "finance",
      tone:
        f?.monthCharge?.status === "overdue"
          ? "text-red-700 dark:text-red-300"
          : f?.monthCharge?.status === "paid"
            ? "text-emerald-700 dark:text-emerald-300"
            : undefined,
    },
  ];

  return (
    <section aria-label="Resumo do cliente" className="rounded-xl border bg-card p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <ClientLogo path={client.logo_url} name={client.name} className="h-14 w-14 shrink-0" />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="truncate text-xl font-semibold tracking-tight sm:text-2xl">{client.name}</h1>
              {situation ? (
                <>
                  <SituationBadge situation={situation.situation} reason={situation.reason} reviewDate={reviewDate} />
                  {situation.situation !== "active" && <AlertChip level={situation.alert ?? null} reason={situation.alertReason ?? ""} compact />}
                  {situation.situation === "active" && <AlertChip level={situation.alert ?? null} reason={situation.alertReason ?? ""} />}
                </>
              ) : (
                <span className="h-5 w-24 animate-pulse rounded-full bg-muted" aria-label="Carregando situação" />
              )}
              {client.is_internal && (
                <span className="rounded-full border border-violet-300 bg-violet-50 px-2 py-0.5 text-xs font-medium text-violet-800 dark:bg-violet-950/40 dark:text-violet-200">
                  Cliente interno
                </span>
              )}
            </div>
            <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm text-muted-foreground">
              {client.instagram_handle ? (
                <a
                  href={`https://instagram.com/${client.instagram_handle}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-0.5 hover:text-foreground"
                >
                  <AtSign className="h-3.5 w-3.5" aria-hidden />
                  {client.instagram_handle}
                </a>
              ) : (
                <span>Sem @ do Instagram</span>
              )}
              <span aria-hidden>·</span>
              <span>{client.plan || "Plano a definir"}</span>
              <span aria-hidden>·</span>
              <span>Responsável: {owner?.name || owner?.email || "não atribuído"}</span>
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">{actions}</div>
      </div>

      <NextStep client={client} />

      <dl className="mt-3 grid grid-cols-2 gap-2 lg:grid-cols-4">
        {tiles.map((t) => (
          <button
            key={t.label}
            type="button"
            onClick={() => onTab(t.tab)}
            className="rounded-lg border bg-background/60 p-3 text-left transition-colors hover:border-primary/30 hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <dt className="text-xs text-muted-foreground">{t.label}</dt>
            <dd className={cn("mt-0.5 text-lg font-semibold tabular-nums", t.tone)}>
              {facts.isLoading && t.tab !== "approvals" && t.tab !== "reports" ? "…" : t.value}
            </dd>
            <dd className="truncate text-[11px] text-muted-foreground">{t.hint}</dd>
          </button>
        ))}
      </dl>
    </section>
  );
}

function NextStep({ client }: { client: HeaderClient }) {
  const qc = useQueryClient();
  const { user } = useAuth();
  const steps = useNextSteps();
  const current = steps.data?.get(client.id);
  const saved = current?.next_step ?? "";
  const [value, setValue] = useState(saved);
  useEffect(() => setValue(saved), [saved]);
  const dirty = !steps.isLoading && value.trim() !== saved;
  const save = useMutation({
    mutationFn: async () => {
      const v = value.trim();
      const res = v
        ? await supabase
            .from("client_next_steps")
            .upsert({ client_id: client.id, next_step: v, updated_at: new Date().toISOString(), updated_by: user?.id ?? null })
        : await supabase.from("client_next_steps").delete().eq("client_id", client.id);
      if (res.error) throw res.error;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["client-next-steps"] });
      toast.success("Próximo passo salvo");
    },
    onError: (e: Error) => toast.error(e.message),
  });
  return (
    <form
      className="mt-3 flex items-center gap-2 rounded-lg bg-primary/5 px-3 py-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (dirty) save.mutate();
      }}
    >
      <Footprints className="h-4 w-4 shrink-0 text-primary" aria-hidden />
      <label htmlFor="next-step" className="shrink-0 text-sm font-medium">
        Próximo passo
      </label>
      <Input
        id="next-step"
        value={value}
        maxLength={140}
        placeholder="Ex.: Enviar calendário de janeiro até sexta"
        onChange={(e) => setValue(e.target.value)}
        onBlur={() => dirty && save.mutate()}
        className="h-8 min-w-0 flex-1 border-transparent bg-transparent px-1 shadow-none focus-visible:border-input focus-visible:bg-background"
      />
      {dirty ? (
        <button type="submit" className="shrink-0 rounded p-1 text-primary hover:bg-primary/10" aria-label="Salvar próximo passo">
          <Check className="h-4 w-4" />
        </button>
      ) : (
        current && (
          <span className="hidden shrink-0 text-[11px] text-muted-foreground sm:inline">
            atualizado {dateBR(current.updated_at)}
          </span>
        )
      )}
    </form>
  );
}
