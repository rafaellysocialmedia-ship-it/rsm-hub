import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, CircleAlert, Copy, Loader2, RefreshCw, Zap } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";

type Status = { configured: boolean; env: "sandbox" | "production"; webhookConfigured: boolean; webhookUrl: string; ok: boolean; error?: string };

async function authed(path: string) {
  const { data } = await supabase.auth.getSession();
  const res = await fetch(path, { method: "POST", headers: { Authorization: `Bearer ${data.session?.access_token ?? ""}`, "Content-Type": "application/json" }, body: "{}" });
  if (!res.ok) throw new Error(res.status === 403 ? "Só administrador." : `Erro ${res.status}`);
  return res.json();
}

/** Configurações › Financeiro: integração Asaas (só administrador). */
export function AsaasSettingsCard() {
  const qc = useQueryClient();
  const { hasRole } = useAuth();
  const admin = hasRole("administrator");
  const status = useQuery({ queryKey: ["asaas-status"], enabled: admin, queryFn: () => authed("/api/billing/asaas/status") as Promise<Status> });
  const settings = useQuery({
    queryKey: ["billing-gateway-settings"],
    enabled: admin,
    queryFn: async () => {
      const { data, error } = await supabase.from("billing_gateway_settings" as never).select("enabled, enabled_at").eq("id", 1).maybeSingle();
      if (error) throw error;
      return (data as { enabled: boolean; enabled_at: string | null } | null) ?? { enabled: false, enabled_at: null };
    },
  });
  const issues = useQuery({
    queryKey: ["billing-gateway-issues"],
    enabled: admin,
    queryFn: async () => {
      const { data } = await supabase.from("billing_gateway_issues" as never).select("charge_id, message, updated_at").order("updated_at", { ascending: false }).limit(10);
      return (data as { charge_id: string; message: string }[] | null) ?? [];
    },
  });
  const toggle = useMutation({
    mutationFn: async (v: boolean) => {
      const { error } = await supabase.rpc("set_billing_gateway_enabled" as never, { _enabled: v } as never);
      if (error) throw error;
      return v;
    },
    onSuccess: (v) => {
      toast.success(v ? "Cobranças pelo Asaas ligadas. As cobranças liberadas vão para o Asaas em até 30 min." : "Cobranças pelo Asaas desligadas.");
      void qc.invalidateQueries({ queryKey: ["billing-gateway-settings"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const runNow = useMutation({
    mutationFn: () => authed("/api/billing/asaas/sync") as Promise<{ created?: number; updated?: number; cancelled?: number; issues?: string[]; skipped?: string }>,
    onSuccess: (r) => {
      if (r.skipped === "disabled") toast.info("Ligue a integração primeiro.");
      else if (r.skipped) toast.error("A chave do Asaas não está configurada.");
      else toast.success(`Asaas: ${r.created ?? 0} criada(s), ${r.updated ?? 0} atualizada(s), ${r.cancelled ?? 0} cancelada(s).`);
      void qc.invalidateQueries({ queryKey: ["billing-gateway-issues"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  if (!admin) return null;
  const s = status.data;
  const on = settings.data?.enabled ?? false;

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex flex-wrap items-center gap-2 text-base">
          <Zap className="h-4 w-4 text-brand-accent" /> Cobranças pelo Asaas
          {s && <Badge variant="secondary">{s.env === "production" ? "Produção" : "Teste (sandbox)"}</Badge>}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        <p className="text-muted-foreground">
          Gera cada cobrança liberada no Asaas: o cliente paga por Pix ou cartão no link de pagamento do app e a baixa é
          automática. Os avisos do Asaas ao cliente ficam desligados; quem avisa é o app.
        </p>
        <ul className="space-y-1.5">
          <Line ok={!!s?.configured && s.ok} loading={status.isPending} label="Chave do Asaas" detail={s && !s.configured ? "Falta o segredo ASAAS_API_KEY no Cloudflare." : s?.error} />
          <Line ok={!!s?.webhookConfigured} loading={status.isPending} label="Aviso de pagamento (webhook)" detail={s && !s.webhookConfigured ? "Falta o segredo ASAAS_WEBHOOK_TOKEN no Cloudflare." : undefined} />
        </ul>
        {s?.webhookUrl && (
          <div className="rounded-md border bg-muted/40 p-2 text-xs">
            <p className="font-medium">Endereço do webhook para cadastrar no Asaas</p>
            <div className="mt-1 flex items-center gap-2">
              <code className="min-w-0 flex-1 truncate">{s.webhookUrl}</code>
              <Button size="icon" variant="ghost" aria-label="Copiar endereço" onClick={() => void navigator.clipboard.writeText(s.webhookUrl).then(() => toast.success("Copiado"))}>
                <Copy className="h-3.5 w-3.5" />
              </Button>
            </div>
            <p className="mt-1 text-muted-foreground">Eventos: Cobrança recebida, confirmada, estornada e removida.</p>
          </div>
        )}
        <label className="flex items-center justify-between gap-3 rounded-md border p-3">
          <span>
            <span className="font-medium">Gerar cobranças no Asaas</span>
            <span className="block text-xs text-muted-foreground">Começa desligado. Vale para cobranças liberadas em aberto.</span>
          </span>
          <Switch aria-label="Gerar cobranças no Asaas" checked={on} disabled={toggle.isPending || !s?.ok} onCheckedChange={(v) => toggle.mutate(v)} />
        </label>
        <Button variant="outline" size="sm" disabled={!on || runNow.isPending} onClick={() => runNow.mutate()}>
          {runNow.isPending ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <RefreshCw className="mr-1.5 h-4 w-4" />}
          Enviar para o Asaas agora
        </Button>
        {(issues.data?.length ?? 0) > 0 && (
          <div className="space-y-1 rounded-md border border-amber-500/40 bg-amber-500/5 p-2 text-xs">
            <p className="font-medium">Cobranças que não foram para o Asaas</p>
            {issues.data!.map((i) => (
              <p key={i.charge_id} className="text-muted-foreground">• {i.message}</p>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function Line({ ok, loading, label, detail }: { ok: boolean; loading: boolean; label: string; detail?: string }) {
  return (
    <li className="flex items-start gap-2">
      {loading ? <Loader2 className="mt-0.5 h-4 w-4 animate-spin" /> : ok ? <CheckCircle2 className="mt-0.5 h-4 w-4 text-emerald-600" /> : <CircleAlert className="mt-0.5 h-4 w-4 text-amber-600" />}
      <span>
        {label}
        {detail && <span className="block text-xs text-muted-foreground">{detail}</span>}
      </span>
    </li>
  );
}
