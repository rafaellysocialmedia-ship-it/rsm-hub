import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { ConfirmButton } from "@/components/confirm-button";
import { useAuth } from "@/hooks/use-auth";
import { monthName } from "@/lib/approval-message";

/** Links "do mês" ativos do cliente, com a opção de revogar (Lote 8). */
export function MonthLinks({ clientId }: { clientId: string }) {
  const qc = useQueryClient();
  const isAdmin = useAuth().hasRole("administrator");
  const q = useQuery({
    queryKey: ["month-links", clientId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("approval_links")
        .select("id, month, expires_at, revoked_at, created_at")
        .eq("kind", "month")
        .eq("client_id", clientId)
        .is("revoked_at", null)
        .gt("expires_at", new Date().toISOString())
        .order("created_at", { ascending: false })
        .limit(10);
      if (error) throw error;
      return data;
    },
  });
  const revoke = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("approval_links").update({ revoked_at: new Date().toISOString() }).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Link desativado");
      void qc.invalidateQueries({ queryKey: ["month-links", clientId] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  if (!q.data?.length) return null;
  return (
    <details className="rounded-xl border bg-card p-4 text-sm">
      <summary className="cursor-pointer font-medium">Links do mês ativos ({q.data.length})</summary>
      <ul className="mt-3 divide-y">
        {q.data.map((l) => (
          <li key={l.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
            <span>
              <span className="capitalize">{l.month ? monthName(l.month) : "—"}</span> · criado em{" "}
              {new Date(l.created_at).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })} · vence em{" "}
              {new Date(l.expires_at).toLocaleDateString("pt-BR")}
            </span>
            {isAdmin && (
              <ConfirmButton
                size="sm"
                variant="outline"
                className="min-h-9"
                disabled={revoke.isPending}
                title="Desativar este link do mês?"
                description="O cliente não consegue mais abrir nem aprovar pelo link."
                confirmLabel="Desativar"
                onConfirm={() => revoke.mutate(l.id)}
              >
                Desativar
              </ConfirmButton>
            )}
          </li>
        ))}
      </ul>
    </details>
  );
}
