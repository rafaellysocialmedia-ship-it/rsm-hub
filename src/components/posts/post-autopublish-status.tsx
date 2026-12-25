import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, Loader2, RotateCcw, Send } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";

type Job = { status: "processing" | "published" | "failed" | "retry"; error: string | null; permalink: string | null };

/** Lote 21: situação da publicação automática do post (só aparece para clientes com a chave ligada). */
export function PostAutopublishStatus({ postId, clientId, status }: { postId: string; clientId: string | null | undefined; status: string | undefined }) {
  const qc = useQueryClient();
  const on = useQuery({
    queryKey: ["client-autopublish", clientId],
    enabled: !!clientId,
    queryFn: async () => {
      const { data } = await supabase.from("client_autopublish" as never).select("enabled, enabled_at").eq("client_id", clientId!).maybeSingle();
      return (data as { enabled: boolean } | null) ?? { enabled: false };
    },
  });
  const job = useQuery({
    queryKey: ["post-autopublish", postId],
    refetchInterval: (q) => ((q.state.data as Job | null)?.status === "processing" ? 30_000 : false),
    queryFn: async () => {
      const { data } = await supabase.from("post_autopublish" as never).select("status, error, permalink").eq("post_id", postId).maybeSingle();
      return (data as Job | null) ?? null;
    },
  });
  const retry = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc("retry_post_autopublish" as never, { _post_id: postId } as never);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Vamos tentar de novo nos próximos 5 minutos.");
      void qc.invalidateQueries({ queryKey: ["post-autopublish", postId] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const j = job.data;
  if (!j && !(on.data?.enabled && status === "scheduled")) return null;

  if (j?.status === "failed")
    return (
      <div role="alert" className="flex w-full flex-wrap items-start gap-2 rounded-md border border-destructive/40 bg-destructive/5 p-2 text-xs">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-destructive">Falha ao publicar</p>
          <p className="text-muted-foreground">{j.error}</p>
        </div>
        <Button size="sm" variant="outline" disabled={retry.isPending} onClick={() => retry.mutate()}>
          {retry.isPending ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : <RotateCcw className="mr-1 h-3.5 w-3.5" />}
          Tentar de novo
        </Button>
      </div>
    );
  if (j?.status === "published")
    return (
      <p className="flex w-full items-center gap-1.5 text-xs text-muted-foreground">
        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" /> Publicado automaticamente e confirmado pelo Instagram
        {j.permalink && (
          <a className="underline" href={j.permalink} target="_blank" rel="noreferrer">
            ver post
          </a>
        )}
      </p>
    );
  return (
    <p className="flex w-full items-center gap-1.5 text-xs text-muted-foreground">
      {j?.status === "processing" || j?.status === "retry" ? (
        <>
          <Loader2 className="h-3.5 w-3.5 animate-spin" /> Publicando no Instagram… o status muda quando o Instagram confirmar.
        </>
      ) : (
        <>
          <Send className="h-3.5 w-3.5 text-brand-accent" /> Publicação automática: sai sozinho no horário agendado, se aprovado pelo cliente.
        </>
      )}
    </p>
  );
}

/** Situação da publicação na Página do Facebook (só aparece depois que o post entrou na fila do Facebook). */
export function PostFacebookPublishStatus({ postId }: { postId: string }) {
  const qc = useQueryClient();
  const job = useQuery({
    queryKey: ["post-fb-autopublish", postId],
    refetchInterval: (q) => ((q.state.data as Job | null)?.status === "processing" ? 30_000 : false),
    queryFn: async () => {
      const { data } = await supabase.from("post_fb_autopublish" as never).select("status, error, permalink").eq("post_id", postId).maybeSingle();
      return (data as Job | null) ?? null;
    },
  });
  const retry = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc("retry_post_fb_autopublish" as never, { _post_id: postId } as never);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Vamos tentar de novo no Facebook nos próximos 5 minutos.");
      void qc.invalidateQueries({ queryKey: ["post-fb-autopublish", postId] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const j = job.data;
  if (!j) return null;
  if (j.status === "failed")
    return (
      <div role="alert" className="flex w-full flex-wrap items-start gap-2 rounded-md border border-destructive/40 bg-destructive/5 p-2 text-xs">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-destructive">Falha ao publicar no Facebook</p>
          <p className="text-muted-foreground">{j.error}</p>
        </div>
        <Button size="sm" variant="outline" disabled={retry.isPending} onClick={() => retry.mutate()}>
          {retry.isPending ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : <RotateCcw className="mr-1 h-3.5 w-3.5" />}
          Tentar de novo
        </Button>
      </div>
    );
  if (j.status === "published")
    return (
      <p className="flex w-full items-center gap-1.5 text-xs text-muted-foreground">
        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" /> Publicado na Página do Facebook
        {j.permalink && (
          <a className="underline" href={j.permalink} target="_blank" rel="noreferrer">
            ver post
          </a>
        )}
      </p>
    );
  return (
    <p className="flex w-full items-center gap-1.5 text-xs text-muted-foreground">
      <Loader2 className="h-3.5 w-3.5 animate-spin" /> Publicando na Página do Facebook…
    </p>
  );
}
