import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Lock, Save, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";

export const Route = createFileRoute("/_authenticated/configuracoes/ia")({
  head: () => ({ meta: [{ title: "IA · Configurações · RSM Gestão de Marketing" }] }),
  component: AiSettingsPage,
});

type Summary = {
  spent_brl: number;
  uses: number;
  estimate_brl: number;
  limit_brl: number;
  by_kind: Record<string, number>;
  price_input_usd_mtok: number;
  price_output_usd_mtok: number;
  usd_brl: number;
};

const KIND_LABEL: Record<string, string> = {
  caption: "Legendas geradas",
  caption_shorter: "Ajuste: mais curta",
  caption_formal: "Ajuste: mais formal",
  caption_lighter: "Ajuste: mais leve",
  report: "Comentários de relatório",
};

const brl = (n: number) => Number(n ?? 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

function AiSettingsPage() {
  const { hasRole, loading } = useAuth();
  if (loading) return null;
  if (!hasRole("administrator")) {
    return (
      <div className="mx-auto max-w-md px-6 py-16 text-center">
        <Lock className="mx-auto h-8 w-8 text-muted-foreground" aria-hidden />
        <h1 className="mt-3 text-lg font-semibold">Só administradores</h1>
        <p className="mt-1 text-sm text-muted-foreground">O custo e o limite da IA são configurados pela administração.</p>
      </div>
    );
  }
  return <AiSettings />;
}

function AiSettings() {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["ai-month-summary"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("ai_month_summary" as never);
      if (error) throw error;
      return data as unknown as Summary;
    },
  });
  const [limit, setLimit] = useState("");
  const [pin, setPin] = useState("");
  const [pout, setPout] = useState("");
  const [fx, setFx] = useState("");
  useEffect(() => {
    if (!q.data) return;
    setLimit(String(q.data.limit_brl));
    setPin(String(q.data.price_input_usd_mtok));
    setPout(String(q.data.price_output_usd_mtok));
    setFx(String(q.data.usd_brl));
  }, [q.data]);

  const save = useMutation({
    mutationFn: async () => {
      const num = (v: string) => Number(v.replace(",", "."));
      const patch = {
        monthly_limit_brl: num(limit),
        price_input_usd_mtok: num(pin),
        price_output_usd_mtok: num(pout),
        usd_brl: num(fx),
        updated_at: new Date().toISOString(),
      };
      if (Object.values(patch).some((v) => typeof v === "number" && (!Number.isFinite(v) || v < 0))) throw new Error("Confira os valores.");
      const { error } = await supabase.from("ai_settings" as never).update(patch as never).eq("id", 1);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Configuração da IA salva");
      void qc.invalidateQueries({ queryKey: ["ai-month-summary"] });
    },
    onError: (e) => toast.error((e as Error).message),
  });

  const s = q.data;
  const pct = s && s.limit_brl > 0 ? Math.min(100, (s.spent_brl / s.limit_brl) * 100) : 0;

  return (
    <div className="mx-auto max-w-3xl space-y-4 px-4 py-6 md:px-6">
      <div>
        <h1 className="flex items-center gap-2 text-xl font-semibold">
          <Sparkles className="h-5 w-5 text-brand-accent" /> IA
        </h1>
        <p className="text-sm text-muted-foreground">
          Custo da IA no editor de posts e nos relatórios. Ao atingir o limite do mês, a IA pausa até o mês seguinte.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Este mês</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {!s ? (
            <Skeleton className="h-24" />
          ) : (
            <>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <Stat label="Gasto até agora" value={brl(s.spent_brl)} />
                <Stat label="Estimativa do mês" value={brl(s.estimate_brl)} hint="no ritmo atual" />
                <Stat label="Usos" value={String(s.uses)} />
              </div>
              <div>
                <div className="mb-1 flex justify-between text-xs text-muted-foreground">
                  <span>Limite mensal</span>
                  <span>
                    {brl(s.spent_brl)} de {brl(s.limit_brl)}
                  </span>
                </div>
                <div className="h-2 rounded-full bg-muted">
                  <div
                    className={pct >= 90 ? "h-2 rounded-full bg-destructive" : "h-2 rounded-full bg-brand-accent"}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
              {Object.keys(s.by_kind).length > 0 && (
                <ul className="space-y-1 text-sm">
                  {Object.entries(s.by_kind).map(([k, n]) => (
                    <li key={k} className="flex justify-between">
                      <span>{KIND_LABEL[k] ?? k}</span>
                      <span className="tabular-nums text-muted-foreground">{n}</span>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Limite e preços</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field id="ia-limite" label="Limite mensal (R$)" value={limit} onChange={setLimit} />
            <Field id="ia-cambio" label="Dólar usado no cálculo (R$)" value={fx} onChange={setFx} />
            <Field id="ia-in" label="Preço de entrada (US$ por 1 milhão de tokens)" value={pin} onChange={setPin} />
            <Field id="ia-out" label="Preço de saída (US$ por 1 milhão de tokens)" value={pout} onChange={setPout} />
          </div>
          <p className="text-xs text-muted-foreground">
            O custo é uma estimativa feita com esses preços (padrão: gpt-4.1-mini). A cobrança real vem do provedor da IA.
          </p>
          <Button disabled={save.isPending || !s} onClick={() => save.mutate()}>
            <Save className="mr-1.5 h-4 w-4" /> Salvar
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-lg border bg-card p-3">
      <p className="text-xs uppercase text-muted-foreground">{label}</p>
      <p className="text-lg font-semibold tabular-nums">{value}</p>
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

function Field({ id, label, value, onChange }: { id: string; label: string; value: string; onChange: (v: string) => void }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} inputMode="decimal" value={value} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}
