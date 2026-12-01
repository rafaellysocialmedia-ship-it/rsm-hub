import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { monthName } from "@/lib/approval-message";

type M = {
  month: string;
  decisions: number;
  avg_hours: number | null;
  with_send: number;
  portal_link: number;
  outside: number;
  changes: number;
  posts: number;
};

const hours = (h: number | null) =>
  h == null ? "—" : h < 1 ? "< 1 h" : h < 48 ? `${Math.round(h)} h` : `${(h / 24).toFixed(1).replace(".", ",")} dias`;
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : "—");
const avg = (a: number, b: number) => (b ? (a / b).toFixed(1).replace(".", ",") : "—");

/** Métricas do piloto do portal (Lote 8): mês atual e anterior. */
export function ApprovalMetrics({ clientId }: { clientId: string }) {
  const q = useQuery({
    queryKey: ["approval-metrics", clientId],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("approval_metrics", { _client_id: clientId });
      if (error) throw error;
      return (data as unknown as M[]) ?? [];
    },
  });
  if (q.isLoading || q.error || !q.data?.length) return null;
  const rows: { label: string; value: (m: M) => string; hint: string }[] = [
    { label: "Tempo médio até a decisão", value: (m) => hours(m.avg_hours), hint: "Do envio ao cliente até aprovar ou pedir ajuste" },
    { label: "Aprovado pelo portal/link", value: (m) => pct(m.portal_link, m.portal_link + m.outside), hint: "Decisões feitas pelo próprio cliente" },
    { label: "Recebido por fora", value: (m) => pct(m.outside, m.portal_link + m.outside), hint: "WhatsApp, e-mail ou reunião, registrado pela equipe" },
    { label: "Pedidos de ajuste por post", value: (m) => avg(m.changes, m.posts), hint: "Média entre os posts decididos no mês" },
  ];
  return (
    <section aria-labelledby="pilot-metrics" className="rounded-xl border bg-card p-4">
      <h3 id="pilot-metrics" className="text-sm font-semibold">Aprovações · piloto do portal</h3>
      <div className="mt-3 overflow-x-auto">
        <table className="w-full min-w-[420px] text-sm">
          <thead>
            <tr className="text-left text-xs text-muted-foreground">
              <th className="py-1.5 pr-3 font-medium">Indicador</th>
              {q.data.map((m) => (
                <th key={m.month} className="py-1.5 pr-3 text-right font-medium capitalize">
                  {monthName(m.month)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.label} className="border-t">
                <td className="py-2 pr-3">
                  <span className="font-medium">{r.label}</span>
                  <span className="block text-xs text-muted-foreground">{r.hint}</span>
                </td>
                {q.data.map((m) => (
                  <td key={m.month} className="py-2 pr-3 text-right tabular-nums">{r.value(m)}</td>
                ))}
              </tr>
            ))}
            <tr className="border-t text-xs text-muted-foreground">
              <td className="py-2 pr-3">Decisões no mês</td>
              {q.data.map((m) => (
                <td key={m.month} className="py-2 pr-3 text-right tabular-nums">{m.decisions}</td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  );
}
