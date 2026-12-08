import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { AlertTriangle, KeyRound, Loader2, Shield, ShieldCheck, Trash2 } from "lucide-react";

import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { useTeamOverview } from "@/hooks/use-team";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/_authenticated/configuracoes/registro")({
  head: () => ({
    meta: [
      { title: "Registro de atividades · Social Media Hub" },
      { name: "description", content: "Mudanças de permissão, acessos a senhas e exclusões." },
    ],
  }),
  component: ActivityLogPage,
});

type LogRow = {
  id: string;
  created_at: string;
  actor_id: string | null;
  kind: "permission" | "vault" | "deletion" | "critical";
  title: string;
  detail: string;
};

const KINDS: { key: LogRow["kind"] | "all"; label: string; icon: typeof Shield }[] = [
  { key: "all", label: "Tudo", icon: ShieldCheck },
  { key: "permission", label: "Permissões", icon: Shield },
  { key: "vault", label: "Senhas vistas", icon: KeyRound },
  { key: "deletion", label: "Exclusões", icon: Trash2 },
  { key: "critical", label: "Ações críticas", icon: AlertTriangle },
];

function ActivityLogPage() {
  const { hasRole, loading } = useAuth();
  const isAdmin = hasRole("administrator");
  const [kind, setKind] = useState<LogRow["kind"] | "all">("all");
  const [limit, setLimit] = useState(100);
  const team = useTeamOverview(!loading && isAdmin);
  const names = useMemo(() => new Map((team.data ?? []).map((m) => [m.user_id, m.name])), [team.data]);

  const q = useQuery({
    queryKey: ["activity-log", kind, limit],
    enabled: !loading && isAdmin,
    queryFn: async () => {
      let req = supabase
        .from("activity_log" as never)
        .select("id,created_at,actor_id,kind,title,detail")
        .order("created_at", { ascending: false })
        .limit(limit);
      if (kind !== "all") req = req.eq("kind", kind);
      const { data, error } = await req;
      if (error) throw error;
      return (data ?? []) as unknown as LogRow[];
    },
  });

  if (!loading && !isAdmin) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center p-6">
        <Card className="max-w-md">
          <CardContent className="flex flex-col items-center gap-2 p-8 text-center">
            <Shield className="h-8 w-8 text-muted-foreground" />
            <h2 className="text-lg font-semibold">Acesso restrito</h2>
            <p className="text-sm text-muted-foreground">Só o administrador vê o registro de atividades.</p>
          </CardContent>
        </Card>
      </div>
    );
  }

  const rows = q.data ?? [];
  return (
    <div className="mx-auto max-w-5xl space-y-5 p-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Registro de atividades</h1>
        <p className="text-sm text-muted-foreground">
          Quem mudou permissões, quem viu cada senha, o que foi excluído e as ações críticas, com data e hora.
        </p>
      </div>
      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Tipo de atividade">
        {KINDS.map((k) => (
          <Button
            key={k.key}
            size="sm"
            role="tab"
            aria-selected={kind === k.key}
            variant={kind === k.key ? "default" : "outline"}
            onClick={() => setKind(k.key)}
          >
            <k.icon className="mr-1 h-4 w-4" /> {k.label}
          </Button>
        ))}
      </div>
      <Card>
        <CardContent className="p-0">
          {q.isLoading ? (
            <div className="flex justify-center p-8">
              <Loader2 className="h-5 w-5 animate-spin" />
            </div>
          ) : q.error ? (
            <p role="alert" className="p-6 text-sm text-destructive">
              Não foi possível carregar o registro.
            </p>
          ) : rows.length === 0 ? (
            <p className="p-6 text-sm text-muted-foreground">Nada registrado ainda.</p>
          ) : (
            <ul className="divide-y">
              {rows.map((r) => {
                const Icon = KINDS.find((k) => k.key === r.kind)?.icon ?? Shield;
                return (
                  <li key={r.id} className="flex items-start gap-3 px-4 py-3 text-sm">
                    <Icon className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                    <div className="min-w-0 flex-1">
                      <p className="font-medium">{r.title}</p>
                      <p className="text-xs text-muted-foreground">
                        {r.actor_id ? names.get(r.actor_id) ?? "Pessoa removida" : "Sistema"} ·{" "}
                        {format(new Date(r.created_at), "dd/MM/yyyy 'às' HH:mm", { locale: ptBR })}
                        {r.detail ? ` · ${r.detail}` : ""}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>
      {rows.length >= limit && (
        <Button variant="outline" onClick={() => setLimit((l) => l + 100)}>
          Carregar mais
        </Button>
      )}
    </div>
  );
}
