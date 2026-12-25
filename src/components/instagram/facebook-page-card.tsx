import { useEffect, useRef, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Check, Facebook, Loader2, MoreHorizontal, RotateCcw, Unplug } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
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
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

type Conn = { page_id: string; page_name: string | null; picture_url: string | null; status: string; last_error: string | null; connected_at: string };
type Page = { id: string; name: string; picture: string | null; canPost: boolean };

const REASONS: Record<string, string> = {
  negado: "A autorização foi recusada na tela do Facebook.",
  cancelado: "A conexão foi cancelada antes de terminar.",
  expirado: "A tentativa de conexão expirou. Clique em “Conectar Página” de novo.",
  falha: "O Facebook não confirmou a conexão. Tente de novo em alguns minutos.",
};

/** Ficha do cliente › Integrações: ligar a Página do Facebook para a publicação automática. */
export function FacebookPageCard({ clientId, fbResult, fbReason, fbState }: { clientId: string; fbResult?: string; fbReason?: string; fbState?: string }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { session } = useAuth();
  const auth = { "Content-Type": "application/json", Authorization: `Bearer ${session?.access_token ?? ""}` };

  const configured = useQuery({
    queryKey: ["facebook-configured"],
    staleTime: 5 * 60 * 1000,
    queryFn: async () => {
      const r = await fetch("/api/facebook/connect-url");
      return ((await r.json().catch(() => ({}))) as { configured?: boolean }).configured ?? false;
    },
  });
  const conn = useQuery({
    queryKey: ["facebook-page", clientId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("facebook_page_connections" as never)
        .select("page_id, page_name, picture_url, status, last_error, connected_at")
        .eq("client_id", clientId)
        .maybeSingle();
      if (error) throw error;
      return data as Conn | null;
    },
  });

  const clearSearch = () =>
    void navigate({ to: ".", search: (s: Record<string, unknown>) => ({ ...s, fb: undefined, fbstate: undefined, motivo: undefined }), replace: true } as never);

  // Escolha da Página depois do login
  const [pages, setPages] = useState<Page[] | null>(null);
  const [picking, setPicking] = useState(false);
  const loaded = useRef(false);
  useEffect(() => {
    if (loaded.current || fbResult !== "escolher" || !fbState || !session) return;
    loaded.current = true;
    setPicking(true);
    void (async () => {
      const r = await fetch("/api/facebook/pages", { method: "POST", headers: auth, body: JSON.stringify({ state: fbState }) });
      const b = (await r.json().catch(() => ({}))) as { pages?: Page[]; error?: string };
      if (!r.ok) {
        toast.error(b.error || "Não foi possível listar as Páginas.");
        setPicking(false);
        clearSearch();
        return;
      }
      setPages(b.pages ?? []);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fbResult, fbState, session]);

  const choose = useMutation({
    mutationFn: async (pageId: string) => {
      const r = await fetch("/api/facebook/pages", { method: "POST", headers: auth, body: JSON.stringify({ state: fbState, pageId }) });
      const b = (await r.json().catch(() => ({}))) as { error?: string };
      if (!r.ok) throw new Error(b.error || "Não foi possível ligar a Página.");
    },
    onSuccess: () => {
      toast.success("Página do Facebook conectada 💜");
      setPicking(false);
      clearSearch();
      void qc.invalidateQueries({ queryKey: ["facebook-page", clientId] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const connect = useMutation({
    mutationFn: async () => {
      const r = await fetch("/api/facebook/connect-url", { method: "POST", headers: auth, body: JSON.stringify({ clientId }) });
      const b = (await r.json().catch(() => ({}))) as { url?: string; error?: string };
      if (!r.ok || !b.url) throw new Error(b.error || "Não foi possível abrir o login do Facebook.");
      window.location.href = b.url;
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const [confirmOff, setConfirmOff] = useState(false);
  const disconnect = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc("fb_disconnect" as never, { _client_id: clientId } as never);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Página do Facebook desconectada.");
      void qc.invalidateQueries({ queryKey: ["facebook-page", clientId] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const c = conn.data;
  const active = c?.status === "active";
  const reason = fbResult === "erro" ? (REASONS[fbReason ?? ""] ?? REASONS.falha) : null;

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base">
          <Facebook className="h-4 w-4 text-blue-600" aria-hidden /> Página do Facebook
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        {reason && (
          <p role="alert" className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/5 p-2 text-xs">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" /> {reason}
          </p>
        )}
        {c && c.status !== "disconnected" ? (
          <div className="flex items-center gap-3">
            {c.picture_url ? (
              <img src={c.picture_url} alt="" className="h-10 w-10 shrink-0 rounded-full border object-cover" />
            ) : (
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-blue-600/10">
                <Facebook className="h-5 w-5 text-blue-600" aria-hidden />
              </div>
            )}
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium">{c.page_name ?? c.page_id}</p>
              {active ? (
                <span className="rounded-full bg-emerald-500/10 px-2 py-0.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">Conectada</span>
              ) : (
                <span className="rounded-full bg-destructive/10 px-2 py-0.5 text-xs font-medium text-destructive">Precisa reconectar</span>
              )}
            </div>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button size="icon" variant="ghost" aria-label="Mais opções da Página">
                  <MoreHorizontal className="h-4 w-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onClick={() => connect.mutate()} disabled={!configured.data}>
                  <RotateCcw className="mr-2 h-4 w-4" /> Trocar ou reconectar Página
                </DropdownMenuItem>
                <DropdownMenuItem className="text-destructive" onClick={() => setConfirmOff(true)}>
                  <Unplug className="mr-2 h-4 w-4" /> Desconectar Página
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        ) : (
          <div className="space-y-2">
            <p className="text-muted-foreground">
              Conecte a Página do cliente para os posts marcados com <strong>Facebook</strong> saírem sozinhos no horário agendado.
            </p>
            <Button onClick={() => connect.mutate()} disabled={!configured.data || connect.isPending}>
              {connect.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Facebook className="mr-2 h-4 w-4" />}
              Conectar Página
            </Button>
            {configured.data === false && (
              <p className="text-xs text-muted-foreground">O app da Meta ainda não está configurado no servidor.</p>
            )}
          </div>
        )}
        {c?.last_error && !active && <p className="text-xs text-muted-foreground">Motivo: {c.last_error}</p>}
        {active && (
          <p className="text-xs text-muted-foreground">
            Usa a mesma chave <strong>Publicação automática</strong> do card do Instagram. Feed (foto ou várias fotos), vídeo e Stories.
          </p>
        )}
      </CardContent>

      <Dialog open={picking} onOpenChange={(o) => { if (!o) { setPicking(false); clearSearch(); } }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Qual Página é deste cliente?</DialogTitle>
            <DialogDescription>Estas são as Páginas que a sua conta do Facebook administra.</DialogDescription>
          </DialogHeader>
          {!pages ? (
            <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Buscando Páginas…</p>
          ) : pages.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Nenhuma Página apareceu. Confira se você marcou a Página na tela do Facebook e se é administradora dela.
            </p>
          ) : (
            <ul className="max-h-80 space-y-2 overflow-y-auto">
              {pages.map((p) => (
                <li key={p.id}>
                  <button
                    type="button"
                    disabled={!p.canPost || choose.isPending}
                    onClick={() => choose.mutate(p.id)}
                    className="flex w-full items-center gap-3 rounded-lg border p-2 text-left hover:bg-muted disabled:opacity-50"
                  >
                    {p.picture ? <img src={p.picture} alt="" className="h-9 w-9 shrink-0 rounded-full object-cover" /> : <Facebook className="h-9 w-9 shrink-0 p-2 text-blue-600" />}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{p.name}</span>
                      {!p.canPost && <span className="text-xs text-muted-foreground">Sua função não permite publicar</span>}
                    </span>
                    {choose.isPending && choose.variables === p.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4 text-muted-foreground" />}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </DialogContent>
      </Dialog>

      <AlertDialog open={confirmOff} onOpenChange={setConfirmOff}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Desconectar a Página do Facebook?</AlertDialogTitle>
            <AlertDialogDescription>Os próximos posts deste cliente deixam de sair no Facebook. O Instagram não muda.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={() => disconnect.mutate()}>Desconectar</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}
