import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, Instagram, Loader2, MoreHorizontal, RefreshCw, RotateCcw, Unplug } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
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
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);
  useEffect(() => {
    if (shown || !igResult) return;
    setShown(true);
    if (igResult === "ok") toast.success("Instagram conectado 💜 A importação dos últimos 90 dias começou.");
  }, [igResult, shown]);

  const connect = useMutation({
    // Sempre pede também a permissão de publicar: assim existe um só "Conectar/Reconectar".
    mutationFn: async () => {
      const res = await fetch("/api/instagram/connect-url", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${session?.access_token ?? ""}` },
        body: JSON.stringify({ clientId, publish: true }),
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
              <Button size="sm" className="min-h-10" onClick={() => connect.mutate()} disabled={connect.isPending}>
                Reconectar Instagram
              </Button>
            )}
          </div>
        )}

        {c && c.status !== "disconnected" ? (
          <div className="space-y-3 rounded-lg border p-3">
            <div className="flex items-center gap-3">
              {c.profile_picture_url ? (
                <img src={c.profile_picture_url} alt="" className="h-12 w-12 shrink-0 rounded-full object-cover" />
              ) : (
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-muted">
                  <Instagram className="h-5 w-5" aria-hidden />
                </div>
              )}
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-2 text-sm font-semibold">
                  @{c.username}
                  {active && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden /> Conectado
                    </span>
                  )}
                </p>
                <p className="text-sm text-muted-foreground">
                  {ACCOUNT_TYPE[c.account_type ?? ""] ?? c.account_type ?? "Conta profissional"} ·{" "}
                  {(c.followers_count ?? 0).toLocaleString("pt-BR")} seguidores
                </p>
              </div>
              {staff && active && (
                <div className="flex shrink-0 items-center gap-1">
                  <Button
                    variant="outline"
                    size="sm"
                    className="min-h-9"
                    onClick={() => sync.mutate()}
                    disabled={sync.isPending}
                    title="Busca agora as métricas novas no Instagram"
                  >
                    {sync.isPending ? <Loader2 className="h-4 w-4 animate-spin sm:mr-2" /> : <RefreshCw className="h-4 w-4 sm:mr-2" />}
                    <span className="hidden sm:inline">Atualizar métricas</span>
                  </Button>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="ghost" size="icon" className="h-9 w-9" aria-label="Mais opções da conexão">
                        <MoreHorizontal className="h-4 w-4" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-64">
                      <DropdownMenuItem onSelect={() => connect.mutate()} disabled={connect.isPending}>
                        <RotateCcw className="mr-2 h-4 w-4" />
                        <div>
                          <p>Reconectar conta</p>
                          <p className="text-xs text-muted-foreground">Renova o acesso e as permissões</p>
                        </div>
                      </DropdownMenuItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem className="text-destructive focus:text-destructive" onSelect={() => setConfirmDisconnect(true)}>
                        <Unplug className="mr-2 h-4 w-4" />
                        Desconectar Instagram
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              )}
            </div>
            {counts.data && (
              <div className="flex flex-wrap gap-2 text-xs">
                <span className="rounded-md bg-muted px-2 py-1">{counts.data.total} posts importados</span>
                <span className="rounded-md bg-muted px-2 py-1">{counts.data.linked} ligados ao RSM</span>
                {counts.data.suggested > 0 && (
                  <span className="rounded-md bg-amber-500/10 px-2 py-1 text-amber-800 dark:text-amber-300">
                    {counts.data.suggested} para confirmar
                  </span>
                )}
                <span className="rounded-md bg-muted px-2 py-1">{counts.data.external} publicados fora do RSM</span>
                {!c.backfill_done && active && <span className="rounded-md bg-muted px-2 py-1">importando os últimos 90 dias…</span>}
              </div>
            )}
            <p className="text-xs text-muted-foreground">
              Métricas atualizadas em {fmt(c.last_sync_at)} · acesso válido até{" "}
              {c.token_expires_at ? new Date(c.token_expires_at).toLocaleDateString("pt-BR") : "—"} (renova sozinho)
            </p>
            <AlertDialog open={confirmDisconnect} onOpenChange={setConfirmDisconnect}>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Desconectar o Instagram de {clientName}?</AlertDialogTitle>
                  <AlertDialogDescription>
                    A importação de métricas e a publicação automática param, e o acesso é apagado do servidor. As métricas já
                    importadas continuam no histórico.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Voltar</AlertDialogCancel>
                  <AlertDialogAction onClick={() => disconnect.mutate()}>Desconectar Instagram</AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </div>
        ) : (
          staff && (
            <Button className="min-h-11" onClick={() => connect.mutate()} disabled={connect.isPending || status.data === false}>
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
          <AutopublishSection clientId={clientId} connected={!!active} />
        )}
        {c && <LinkReview clientId={clientId} />}
      </CardContent>
    </Card>
  );
}
