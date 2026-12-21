import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, Instagram, Loader2, RefreshCw, Unplug } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { LinkReview } from "./link-review";
import { AutopublishSection } from "./autopublish-section";

const fmt = (v?: string | null) =>
  v ? new Date(v).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "—";
const ACCOUNT_TYPE: Record<string, string> = { BUSINESS: "Empresa", MEDIA_CREATOR: "Criador de conteúdo", CREATOR: "Criador de conteúdo" };

const REASONS: Record<string, string> = {
  pessoal: "Essa conta do Instagram é pessoal. Ela precisa ser profissional (Empresa ou Criador) para liberar as métricas.",
  testador: "Essa conta ainda não é testadora do app da RSM na Meta. Veja abaixo como cadastrar e tente de novo.",
  negado: "A autorização foi recusada na tela do Instagram.",
  cancelado: "A conexão foi cancelada antes de terminar.",
  expirado: "A tentativa de conexão expirou. Clique em “Conectar Instagram” de novo.",
  falha: "O Instagram não confirmou a conexão. Tente de novo em alguns minutos.",
};

/** Ficha do cliente › Cadastro › Redes: conectar o Instagram e acompanhar a importação (Lote 11). */
export function InstagramConnectionCard({
  clientId,
  clientName,
  igResult,
  igReason,
}: {
  clientId: string;
  clientName: string;
  igResult?: string;
  igReason?: string;
}) {
  const qc = useQueryClient();
  const { session, hasRole } = useAuth();
  const staff = hasRole("administrator") || hasRole("team");
  const status = useQuery({
    queryKey: ["instagram-configured"],
    staleTime: 5 * 60 * 1000,
    queryFn: async () => {
      const r = await fetch("/api/instagram/status");
      return ((await r.json().catch(() => ({}))) as { configured?: boolean }).configured ?? false;
    },
  });
  const conn = useQuery({
    queryKey: ["instagram-connection", clientId],
    refetchInterval: (q) => (q.state.data && !q.state.data.backfill_done ? 15_000 : 60_000),
    queryFn: async () => {
      const { data, error } = await supabase.from("instagram_connections").select("*").eq("client_id", clientId).maybeSingle();
      if (error) throw error;
      return data;
    },
  });
  const counts = useQuery({
    queryKey: ["instagram-media-count", clientId],
    enabled: !!conn.data,
    refetchInterval: 30_000,
    queryFn: async () => {
      const { data, error } = await supabase.from("instagram_media").select("link_status").eq("client_id", clientId);
      if (error) throw error;
      const by = (s: string) => (data ?? []).filter((m) => m.link_status === s).length;
      return { total: data?.length ?? 0, linked: by("linked"), suggested: by("suggested"), external: by("external") };
    },
  });

  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (shown || !igResult) return;
    setShown(true);
    if (igResult === "ok") toast.success("Instagram conectado 💜 A importação dos últimos 90 dias começou.");
  }, [igResult, shown]);

  const connect = useMutation({
    mutationFn: async (publish?: boolean) => {
      const res = await fetch("/api/instagram/connect-url", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${session?.access_token ?? ""}` },
        body: JSON.stringify({ clientId, publish: publish === true }),
      });
      const body = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
      if (!res.ok || !body.url) throw new Error(body.error || "Não foi possível abrir o login do Instagram.");
      window.location.href = body.url;
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const sync = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc("ig_request_sync", { _client_id: clientId, _origin: window.location.origin });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Atualização pedida. As métricas chegam em alguns instantes.");
      setTimeout(() => void qc.invalidateQueries({ queryKey: ["instagram-connection", clientId] }), 8000);
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const disconnect = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc("ig_disconnect", { _client_id: clientId });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Instagram desconectado. As métricas já importadas continuam no histórico.");
      void qc.invalidateQueries({ queryKey: ["instagram-connection", clientId] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const c = conn.data;
  const active = c?.status === "active";
  const down = c && (c.status === "expired" || c.status === "error");
  const reason = igResult === "erro" ? REASONS[igReason ?? ""] ?? REASONS.falha : null;

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base">
          <Instagram className="h-4 w-4" aria-hidden /> Instagram
        </CardTitle>
        <p className="text-sm text-muted-foreground">
          Conecte a conta profissional de {clientName} para importar as métricas dos posts e da conta automaticamente.
        </p>
      </CardHeader>
      <CardContent className="space-y-4">
        {status.data === false && (
          <p role="status" className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
            O app do Instagram ainda não está configurado no servidor (faltam as chaves da Meta). Assim que estiver, o botão de
            conexão funciona.
          </p>
        )}
        {reason && (
          <p role="alert" className="rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-900 dark:bg-red-950/30 dark:text-red-200">
            {reason}
          </p>
        )}
        {down && (
          <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-900 dark:bg-red-950/30 dark:text-red-200">
            <span className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden />
              A conexão com @{c.username} caiu{c.last_error ? `: ${c.last_error}` : ""}. As métricas pararam de atualizar.
            </span>
            {staff && (
              <Button size="sm" className="min-h-10" onClick={() => connect.mutate(false)} disabled={connect.isPending}>
                Reconectar Instagram
              </Button>
            )}
          </div>
        )}

        {c && c.status !== "disconnected" ? (
          <div className="flex flex-wrap items-center gap-4 rounded-lg border p-3">
            {c.profile_picture_url ? (
              <img src={c.profile_picture_url} alt="" className="h-12 w-12 rounded-full object-cover" />
            ) : (
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-muted">
                <Instagram className="h-5 w-5" aria-hidden />
              </div>
            )}
            <div className="min-w-0 flex-1 text-sm">
              <p className="flex items-center gap-2 font-semibold">
                @{c.username}
                {active && <CheckCircle2 className="h-4 w-4 text-emerald-600" aria-label="Conectado" />}
              </p>
              <p className="text-muted-foreground">
                {ACCOUNT_TYPE[c.account_type ?? ""] ?? c.account_type ?? "Conta profissional"} ·{" "}
                {(c.followers_count ?? 0).toLocaleString("pt-BR")} seguidores
              </p>
              <p className="text-xs text-muted-foreground">
                Última atualização: {fmt(c.last_sync_at)} · Conexão renovada em {fmt(c.token_refreshed_at)} · vale até{" "}
                {c.token_expires_at ? new Date(c.token_expires_at).toLocaleDateString("pt-BR") : "—"} (renova sozinha)
              </p>
              {counts.data && (
                <p className="text-xs text-muted-foreground">
                  {counts.data.total} posts importados · {counts.data.linked} ligados a posts do RSM ·{" "}
                  {counts.data.suggested} para confirmar · {counts.data.external} publicados fora do RSM
                  {!c.backfill_done && active && " · importando os últimos 90 dias…"}
                </p>
              )}
            </div>
            {staff && active && (
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" className="min-h-10" onClick={() => sync.mutate()} disabled={sync.isPending}>
                  {sync.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RefreshCw className="mr-2 h-4 w-4" />}
                  Atualizar agora
                </Button>
                <Button variant="outline" className="min-h-10" onClick={() => connect.mutate(false)} disabled={connect.isPending}>
                  Reconectar
                </Button>
                <AlertDialog>
                  <AlertDialogTrigger asChild>
                    <Button variant="ghost" className="min-h-10 text-destructive">
                      <Unplug className="mr-2 h-4 w-4" /> Desconectar
                    </Button>
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>Desconectar o Instagram de {clientName}?</AlertDialogTitle>
                      <AlertDialogDescription>
                        A importação para e o acesso é apagado do servidor. As métricas já importadas continuam no histórico.
                      </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel>Voltar</AlertDialogCancel>
                      <AlertDialogAction onClick={() => disconnect.mutate()}>Desconectar Instagram</AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              </div>
            )}
          </div>
        ) : (
          staff && (
            <Button className="min-h-11" onClick={() => connect.mutate(false)} disabled={connect.isPending || status.data === false}>
              {connect.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Instagram className="mr-2 h-4 w-4" />}
              Conectar Instagram
            </Button>
          )
        )}

        {(!active || igReason === "pessoal" || igReason === "testador") && (
          <div className="grid gap-3 md:grid-cols-2">
            <details className="rounded-lg border p-3 text-sm" open={igReason === "pessoal"}>
              <summary className="cursor-pointer font-medium">A conta precisa ser profissional (Empresa ou Criador)</summary>
              <ol className="mt-2 list-decimal space-y-1 pl-5 text-muted-foreground">
                <li>No app do Instagram, abra o perfil e toque em ☰ (menu) › Configurações e privacidade.</li>
                <li>Toque em Tipo de conta e ferramentas › Mudar para conta profissional.</li>
                <li>Escolha uma categoria e o tipo Empresa ou Criador de conteúdo. Pronto: volte aqui e conecte.</li>
              </ol>
            </details>
            <details className="rounded-lg border p-3 text-sm" open={igReason === "testador"}>
              <summary className="cursor-pointer font-medium">Enquanto o app da RSM está em teste na Meta</summary>
              <ol className="mt-2 list-decimal space-y-1 pl-5 text-muted-foreground">
                <li>
                  A RSM adiciona o @ do cliente em developers.facebook.com › app da RSM › Funções do app › Funções ›
                  Testadores do Instagram › Adicionar testadores do Instagram.
                </li>
                <li>
                  O cliente aceita o convite: em instagram.com (pelo navegador), Configurações › Apps e sites › Convites
                  de testador › Aceitar. Pode levar alguns minutos para aparecer.
                </li>
                <li>Depois disso, clique em “Conectar Instagram” e entre com a conta do cliente.</li>
              </ol>
            </details>
          </div>
        )}

        {staff && c && (
          <AutopublishSection
            clientId={clientId}
            connected={!!active}
            onReconnectWithPublish={() => connect.mutate(true)}
            reconnecting={connect.isPending}
          />
        )}
        {c && <LinkReview clientId={clientId} />}
      </CardContent>
    </Card>
  );
}
