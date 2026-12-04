import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Lock, Plus, Trash2, Wallet } from "lucide-react";
import { toast } from "sonner";

import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export type TeamCost = {
  id: string;
  user_id: string | null;
  name: string;
  kind: "staff" | "owner" | "freelancer";
  cost_mode: "hourly" | "monthly" | "per_delivery";
  hourly_rate: number | null;
  monthly_amount: number | null;
  monthly_hours: number | null;
  delivery_rate: number | null;
  active: boolean;
};

const brl = (v: number | null | undefined) =>
  Number(v ?? 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const num = (s: string) => (s.trim() === "" ? null : Number(s.replace(/\./g, "").replace(",", ".")));

export function effectiveHourly(c: Pick<TeamCost, "cost_mode" | "hourly_rate" | "monthly_amount" | "monthly_hours">) {
  if (c.cost_mode === "monthly") return c.monthly_hours ? Number(c.monthly_amount ?? 0) / Number(c.monthly_hours) : 0;
  return Number(c.hourly_rate ?? 0);
}

export function useTeamCosts(enabled = true) {
  return useQuery({
    queryKey: ["team-costs"],
    enabled,
    queryFn: async () => {
      const { data, error } = await supabase.from("team_costs").select("*").order("kind").order("name");
      if (error) throw error;
      return (data ?? []) as TeamCost[];
    },
  });
}

/** Configurações › Equipe: custo/hora de cada pessoa (só administrador). */
export function TeamCostsCard({
  members,
  ownerId,
}: {
  members: { id: string; name: string; isAdmin: boolean }[];
  ownerId?: string | null;
}) {
  const costs = useTeamCosts();
  const freelancers = (costs.data ?? []).filter((c) => c.kind === "freelancer");
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base">
          <Wallet className="h-4 w-4 text-primary" /> Custo de cada pessoa
          <Badge variant="outline" className="gap-1 text-[11px] font-normal">
            <Lock className="h-3 w-3" /> só administrador vê
          </Badge>
        </CardTitle>
        <CardDescription>
          Informe o custo por hora ou o valor mensal e as horas por mês (o sistema divide). Para você, use o valor da sua hora como
          pró-labore. Esses valores não aparecem para a equipe nem no portal.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {members.map((m) => (
          <CostRow
            key={m.id}
            userId={m.id}
            defaultName={m.name}
            kind={(costs.data ?? []).find((c) => c.user_id === m.id)?.kind ?? (m.id === ownerId ? "owner" : "staff")}
            cost={(costs.data ?? []).find((c) => c.user_id === m.id)}
          />
        ))}
        <div className="pt-2">
          <p className="mb-2 text-sm font-medium">Freelancers</p>
          <div className="space-y-3">
            {freelancers.map((f) => (
              <CostRow key={f.id} kind="freelancer" cost={f} defaultName={f.name} />
            ))}
            <NewFreelancer />
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

function CostRow({
  userId,
  defaultName,
  kind,
  cost,
}: {
  userId?: string;
  defaultName: string;
  kind: TeamCost["kind"];
  cost?: TeamCost;
}) {
  const qc = useQueryClient();
  const [mode, setMode] = useState<TeamCost["cost_mode"]>(kind === "freelancer" ? "per_delivery" : "hourly");
  const [hourly, setHourly] = useState("");
  const [monthly, setMonthly] = useState("");
  const [hours, setHours] = useState("");
  const [delivery, setDelivery] = useState("");
  const [name, setName] = useState(defaultName);

  useEffect(() => {
    if (!cost) return;
    setMode(cost.cost_mode);
    setHourly(cost.hourly_rate?.toString().replace(".", ",") ?? "");
    setMonthly(cost.monthly_amount?.toString().replace(".", ",") ?? "");
    setHours(cost.monthly_hours?.toString().replace(".", ",") ?? "");
    setDelivery(cost.delivery_rate?.toString().replace(".", ",") ?? "");
    setName(cost.name);
  }, [cost]);

  const preview = effectiveHourly({ cost_mode: mode, hourly_rate: num(hourly), monthly_amount: num(monthly), monthly_hours: num(hours) });

  const save = useMutation({
    mutationFn: async () => {
      const row = {
        user_id: userId ?? cost?.user_id ?? null,
        name: name.trim() || defaultName,
        kind,
        cost_mode: mode,
        hourly_rate: num(hourly),
        monthly_amount: num(monthly),
        monthly_hours: num(hours),
        delivery_rate: num(delivery),
        updated_at: new Date().toISOString(),
      };
      const { error } = cost
        ? await supabase.from("team_costs").update(row).eq("id", cost.id)
        : await supabase.from("team_costs").insert(row);
      if (error) throw error;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["team-costs"] });
      void qc.invalidateQueries({ queryKey: ["profit-report"] });
      toast.success(`Custo de ${name} salvo`);
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const remove = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("team_costs").delete().eq("id", cost!.id);
      if (error) throw error;
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["team-costs"] }),
  });

  return (
    <div className="grid items-end gap-2 rounded-lg border p-3 sm:grid-cols-[minmax(140px,1fr)_150px_1fr_auto]">
      <div>
        {kind === "freelancer" ? (
          <Input value={name} onChange={(e) => setName(e.target.value)} aria-label="Nome do freelancer" />
        ) : (
          <p className="text-sm font-medium">
            {defaultName} {kind === "owner" && <span className="text-xs font-normal text-muted-foreground">· dona (pró-labore)</span>}
          </p>
        )}
        <p className="text-xs text-muted-foreground">
          {mode === "per_delivery"
            ? `${brl(num(delivery))} por entrega`
            : preview
              ? `${brl(preview)} por hora`
              : "Sem custo informado"}
        </p>
      </div>
      <Select value={mode} onValueChange={(v) => setMode(v as TeamCost["cost_mode"])}>
        <SelectTrigger aria-label="Como informar o custo">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="hourly">Valor por hora</SelectItem>
          <SelectItem value="monthly">Mensal ÷ horas</SelectItem>
          {kind === "freelancer" && <SelectItem value="per_delivery">Por entrega</SelectItem>}
        </SelectContent>
      </Select>
      <div className="flex gap-2">
        {mode === "hourly" && (
          <Input inputMode="decimal" placeholder="R$ por hora" value={hourly} onChange={(e) => setHourly(e.target.value)} aria-label="Valor por hora" />
        )}
        {mode === "monthly" && (
          <>
            <Input inputMode="decimal" placeholder="R$ por mês" value={monthly} onChange={(e) => setMonthly(e.target.value)} aria-label="Valor mensal" />
            <Input inputMode="decimal" placeholder="horas/mês" value={hours} onChange={(e) => setHours(e.target.value)} aria-label="Horas por mês" />
          </>
        )}
        {mode === "per_delivery" && (
          <Input inputMode="decimal" placeholder="R$ por entrega" value={delivery} onChange={(e) => setDelivery(e.target.value)} aria-label="Valor por entrega" />
        )}
      </div>
      <div className="flex gap-1">
        <Button size="sm" variant="outline" disabled={save.isPending} onClick={() => save.mutate()}>
          Salvar
        </Button>
        {kind === "freelancer" && cost && (
          <Button size="sm" variant="ghost" aria-label="Remover freelancer" onClick={() => remove.mutate()}>
            <Trash2 className="h-4 w-4" />
          </Button>
        )}
      </div>
    </div>
  );
}

function NewFreelancer() {
  const qc = useQueryClient();
  const [name, setName] = useState("");
  const add = useMutation({
    mutationFn: async () => {
      const { error } = await supabase
        .from("team_costs")
        .insert({ name: name.trim(), kind: "freelancer", cost_mode: "per_delivery" });
      if (error) throw error;
    },
    onSuccess: () => {
      setName("");
      void qc.invalidateQueries({ queryKey: ["team-costs"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  return (
    <div className="flex gap-2">
      <Input placeholder="Nome do freelancer" value={name} onChange={(e) => setName(e.target.value)} />
      <Button size="sm" variant="outline" className="gap-1" disabled={name.trim().length < 2 || add.isPending} onClick={() => add.mutate()}>
        <Plus className="h-4 w-4" /> Adicionar
      </Button>
    </div>
  );
}
