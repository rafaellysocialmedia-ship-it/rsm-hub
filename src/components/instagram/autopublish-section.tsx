import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Send } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { Switch } from "@/components/ui/switch";

/** Lote 21: chave de publicação automática por cliente (desligada por padrão; só administrador muda). */
export function AutopublishSection({ clientId, connected }: { clientId: string; connected: boolean }) {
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
      <div className="flex items-center justify-between gap-3">
        <label htmlFor={`autopublish-${clientId}`} className="flex items-center gap-2 text-sm font-medium">
          <Send className="h-4 w-4 text-brand-accent" aria-hidden /> Publicação automática
          <span
            className={`rounded-full px-2 py-0.5 text-xs font-medium ${
              on ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400" : "bg-muted text-muted-foreground"
            }`}
          >
            {on ? "Ligada" : "Desligada"}
          </span>
        </label>
        <Switch
          id={`autopublish-${clientId}`}
          checked={on}
          disabled={!admin || toggle.isPending || q.isPending || (!on && !connected)}
          onCheckedChange={(v) => toggle.mutate(v)}
        />
      </div>
      <p className="text-xs text-muted-foreground">
        Os posts da coluna <strong>Agendado</strong> saem sozinhos no horário marcado: os aprovados pelo cliente e os que uma
        administradora agendou. Feed (JPEG), carrossel, Reels e Stories. Se o Instagram recusar, o post mostra o motivo e
        você recebe um aviso.
      </p>
      {!admin && <p className="text-xs text-muted-foreground">Só a administração liga ou desliga.</p>}
      {!connected && !on && <p className="text-xs text-muted-foreground">Conecte o Instagram do cliente para poder ligar.</p>}
    </div>
  );
}
