import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Send } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";

/** Lote 21: chave de publicação automática por cliente (desligada por padrão; só administrador muda). */
export function AutopublishSection({
  clientId,
  connected,
  onReconnectWithPublish,
  reconnecting,
}: {
  clientId: string;
  connected: boolean;
  onReconnectWithPublish: () => void;
  reconnecting: boolean;
}) {
  const qc = useQueryClient();
  const { hasRole } = useAuth();
  const admin = hasRole("administrator");
  const q = useQuery({
    queryKey: ["client-autopublish", clientId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("client_autopublish" as never)
        .select("enabled, enabled_at")
        .eq("client_id", clientId)
        .maybeSingle();
      if (error) throw error;
      return (data as { enabled: boolean; enabled_at: string | null } | null) ?? { enabled: false, enabled_at: null };
    },
  });
  const toggle = useMutation({
    mutationFn: async (enabled: boolean) => {
      const { error } = await supabase.rpc("set_client_autopublish" as never, { _client_id: clientId, _enabled: enabled } as never);
      if (error) throw error;
      return enabled;
    },
    onSuccess: (enabled) => {
      toast.success(
        enabled
          ? "Publicação automática ligada. Vale para posts agendados a partir de agora."
          : "Publicação automática desligada. Os posts voltam a ser publicados por você.",
      );
      void qc.invalidateQueries({ queryKey: ["client-autopublish", clientId] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const on = q.data?.enabled ?? false;

  return (
    <div className="space-y-2 rounded-lg border p-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="flex items-center gap-1.5 text-sm font-medium">
            <Send className="h-4 w-4 text-brand-accent" /> Publicação automática
          </p>
          <p className="text-xs text-muted-foreground">
            Posts em <strong>Agendado</strong> saem sozinhos no dia e horário marcados (foto JPEG, carrossel ou Reels)
            quando foram aprovados pelo cliente ou quando uma administradora colocou em Agendado. Só ficam como Publicado depois que o Instagram confirma; se a Meta recusar, o post mostra
            "Falha ao publicar" com o motivo e você recebe um aviso.
          </p>
        </div>
        <Switch
          aria-label="Publicação automática"
          checked={on}
          disabled={!admin || toggle.isPending || q.isPending || (!on && !connected)}
          onCheckedChange={(v) => toggle.mutate(v)}
        />
      </div>
      {!admin && <p className="text-xs text-muted-foreground">Só a administração liga ou desliga.</p>}
      {!connected && !on && <p className="text-xs text-muted-foreground">Conecte o Instagram do cliente para poder ligar.</p>}
      {connected && (
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <span>
            {on
              ? "A conta precisa ter dado a permissão “publicar conteúdo”. Se conectou antes, reconecte uma vez:"
              : "Antes de ligar, reconecte uma vez para a conta dar a permissão “publicar conteúdo”:"}
          </span>
          <Button size="sm" variant="outline" disabled={reconnecting} onClick={onReconnectWithPublish}>
            {reconnecting && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
            Reconectar com permissão de publicar
          </Button>
        </div>
      )}
    </div>
  );
}
