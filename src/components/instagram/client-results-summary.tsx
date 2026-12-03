import { useState } from "react";
import { Eye, LayoutList, TrendingUp, Users } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { useInstagramResults } from "./use-instagram-results";
import { fmtNum, fmtWhen } from "./metrics";
import { LinkReview } from "./link-review";

const thisMonth = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
};

/** Ficha do cliente › Resultados: os 4 números do topo vindos da importação do Instagram. */
export function ClientResultsSummary({ clientId, onConnect }: { clientId: string; onConnect: () => void }) {
  const [period, setPeriod] = useState(thisMonth());
  const q = useInstagramResults(clientId, period);
  const connected = (q.data?.connectedClients.size ?? 0) > 0;
  if (q.isLoading) return null;
  if (!connected) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-4 text-sm">
        <span className="text-muted-foreground">
          Instagram não conectado: os resultados deste cliente vêm do registro manual (selo “Manual”).
        </span>
        <button type="button" className="font-medium text-primary underline-offset-2 hover:underline" onClick={onConnect}>
          Conectar Instagram
        </button>
      </div>
    );
  }
  const d = q.data!;
  const tiles = [
    { icon: Eye, label: "Alcance", value: d.reach },
    { icon: TrendingUp, label: "Engajamento", value: d.engagement },
    { icon: Users, label: "Seguidores", value: d.followers },
    { icon: LayoutList, label: "Publicações", value: d.posts },
  ];
  return (
    <section aria-label="Resultados do Instagram" className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <label className="flex items-center gap-2 text-sm text-foreground">
          Mês
          <input type="month" value={period} onChange={(e) => setPeriod(e.target.value)} className="rounded-md border bg-background p-1.5" />
        </label>
        <Badge variant="outline" className="border-emerald-500/30 bg-emerald-500/5 text-emerald-700 dark:text-emerald-300">
          Importado do Instagram · atualizado {fmtWhen(d.lastUpdate)}
        </Badge>
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {tiles.map(({ icon: Icon, label, value }) => (
          <div key={label} className="flex items-center justify-between rounded-xl border bg-card p-3">
            <div>
              <p className="text-[11px] text-muted-foreground">{label}</p>
              <p className="text-lg font-semibold tabular-nums">{fmtNum(value)}</p>
            </div>
            <Icon className="h-4 w-4 text-muted-foreground" aria-hidden />
          </div>
        ))}
      </div>
      <LinkReview clientId={clientId} />
    </section>
  );
}
