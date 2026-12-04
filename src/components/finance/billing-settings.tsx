import { useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { BellRing, Layers, QrCode, RotateCcw } from "lucide-react";
import { toast } from "sonner";

import { supabase } from "@/integrations/supabase/client";
import { useBillingSettings, useFinancePlans } from "@/hooks/use-finance";
import { DEFAULT_REMINDERS, brl, type ReminderKind } from "@/lib/billing";
import { PIX_KEY_TYPES, normalizePixKey, pixKeyProblem, type PixKeyType } from "@/lib/pix";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

/** Chave Pix da RSM, prazo de geração e textos dos lembretes. */
export function BillingSettingsCard({ canEdit }: { canEdit: boolean }) {
  const qc = useQueryClient();
  const { data: s } = useBillingSettings();
  const [keyType, setKeyType] = useState<PixKeyType>("cnpj");
  const [pixKey, setPixKey] = useState("");
  const [name, setName] = useState("");
  const [city, setCity] = useState("");
  const [lead, setLead] = useState("10");
  const [enabled, setEnabled] = useState(true);
  const [texts, setTexts] = useState<Record<ReminderKind, string>>(DEFAULT_REMINDERS);

  useEffect(() => {
    if (!s) return;
    setKeyType(s.pix_key_type as PixKeyType);
    setPixKey(s.pix_key);
    setName(s.merchant_name);
    setCity(s.merchant_city);
    setLead(String(s.lead_days));
    setEnabled(s.reminders_enabled);
    setTexts({ before: s.reminder_before, due: s.reminder_due, after: s.reminder_after });
  }, [s]);

  const problem = pixKey.trim() ? pixKeyProblem(pixKey, keyType) : null;
  const save = useMutation({
    mutationFn: async () => {
      if (problem) throw new Error(problem);
      const { error } = await supabase
        .from("billing_settings")
        .update({
          pix_key_type: keyType,
          pix_key: pixKey.trim() ? normalizePixKey(pixKey, keyType) : "",
          merchant_name: name.trim() || "RSM MARKETING",
          merchant_city: city.trim() || "FORTALEZA",
          lead_days: Math.min(28, Math.max(1, Number(lead) || 10)),
          reminders_enabled: enabled,
          reminder_before: texts.before.trim() || DEFAULT_REMINDERS.before,
          reminder_due: texts.due.trim() || DEFAULT_REMINDERS.due,
          reminder_after: texts.after.trim() || DEFAULT_REMINDERS.after,
          updated_at: new Date().toISOString(),
        })
        .eq("id", 1);
      if (error) throw error;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["billing-settings"] });
      toast.success("Cobrança salva");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const labels: [ReminderKind, string][] = [
    ["before", "3 dias antes do vencimento"],
    ["due", "No dia do vencimento"],
    ["after", "2 dias depois do vencimento"],
  ];

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base">
          <QrCode className="h-4 w-4 text-primary" /> Pix e lembretes
        </CardTitle>
        <CardDescription>
          O QR Code e o Pix copia e cola de cada mensalidade saem desta chave, já com o valor e o identificador da cobrança.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        <fieldset disabled={!canEdit} className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label>Tipo de chave</Label>
            <Select value={keyType} onValueChange={(v) => setKeyType(v as PixKeyType)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PIX_KEY_TYPES.map((k) => (
                  <SelectItem key={k.value} value={k.value}>
                    {k.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Chave Pix</Label>
            <Input
              value={pixKey}
              placeholder={PIX_KEY_TYPES.find((k) => k.value === keyType)?.placeholder}
              onChange={(e) => setPixKey(e.target.value)}
              aria-invalid={!!problem}
            />
            {problem && <p className="text-xs text-destructive">{problem}</p>}
          </div>
          <div className="space-y-1.5">
            <Label>Nome do recebedor (como no banco)</Label>
            <Input value={name} maxLength={60} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label>Cidade</Label>
            <Input value={city} maxLength={30} onChange={(e) => setCity(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label>Gerar a cobrança quantos dias antes?</Label>
            <Input type="number" min={1} max={28} value={lead} onChange={(e) => setLead(e.target.value)} />
          </div>
          <label className="flex items-center justify-between gap-3 self-end rounded-md border p-2.5 text-sm">
            <span className="flex items-center gap-2">
              <BellRing className="h-4 w-4 text-muted-foreground" /> Lembretes automáticos por e-mail
            </span>
            <Switch checked={enabled} onCheckedChange={setEnabled} />
          </label>
        </fieldset>

        <fieldset disabled={!canEdit} className="space-y-3">
          <p className="text-xs text-muted-foreground">
            Use {"{nome}"}, {"{mes}"}, {"{valor}"}, {"{data}"} e {"{link}"}. O mesmo texto vai no e-mail automático e no botão
            de WhatsApp. Lembretes podem ser desligados por cliente no contrato.
          </p>
          {labels.map(([kind, label]) => (
            <div key={kind} className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label>{label}</Label>
                {texts[kind] !== DEFAULT_REMINDERS[kind] && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="h-7 gap-1 text-xs"
                    onClick={() => setTexts({ ...texts, [kind]: DEFAULT_REMINDERS[kind] })}
                  >
                    <RotateCcw className="h-3 w-3" /> Texto padrão
                  </Button>
                )}
              </div>
              <Textarea rows={3} value={texts[kind]} onChange={(e) => setTexts({ ...texts, [kind]: e.target.value })} />
            </div>
          ))}
        </fieldset>
        {canEdit && (
          <Button onClick={() => save.mutate()} disabled={save.isPending}>
            {save.isPending ? "Salvando..." : "Salvar"}
          </Button>
        )}
      </CardContent>
    </Card>
  );
}

type PlanRow = {
  key: string;
  name: string;
  amount: number;
  months: number;
  posts: number | null;
  videos: number | null;
  networks: string[];
  includes: string;
  active: boolean;
  sort_order: number;
  hours_per_month: number | null;
};

/** Planos com valor (para contrato de 3 meses) e o que cada um inclui. */
export function PlansCard({ canEdit }: { canEdit: boolean }) {
  const { data: plans = [] } = useFinancePlans();
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base">
          <Layers className="h-4 w-4 text-primary" /> Planos
        </CardTitle>
        <CardDescription>
          Ao escolher um plano no contrato, valor e duração vêm daqui. O valor pode ser ajustado em cada cliente.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-3 lg:grid-cols-3">
        {plans.map((p) => (
          <PlanEditor key={p.key} plan={p as PlanRow} canEdit={canEdit} />
        ))}
      </CardContent>
    </Card>
  );
}

function PlanEditor({ plan, canEdit }: { plan: PlanRow; canEdit: boolean }) {
  const qc = useQueryClient();
  const [form, setForm] = useState({
    amount: String(plan.amount),
    months: String(plan.months),
    posts: plan.posts?.toString() ?? "",
    videos: plan.videos?.toString() ?? "",
    networks: plan.networks.join(", "),
    includes: plan.includes,
    active: plan.active,
    hours: plan.hours_per_month?.toString().replace(".", ",") ?? "",
  });
  const num = (v: string) => (v.trim() === "" ? null : Math.max(0, Math.round(Number(v))));
  const save = useMutation({
    mutationFn: async () => {
      const amount = Number(form.amount.replace(",", "."));
      if (!Number.isFinite(amount) || amount < 0) throw new Error("Valor inválido");
      const { error } = await supabase
        .from("finance_plans")
        .update({
          amount,
          months: Math.min(36, Math.max(1, Number(form.months) || 3)),
          posts: num(form.posts),
          videos: num(form.videos),
          networks: form.networks
            .split(",")
            .map((n) => n.trim())
            .filter(Boolean),
          includes: form.includes.trim(),
          active: form.active,
          hours_per_month: form.hours.trim() === "" ? null : Math.max(0, Number(form.hours.replace(",", "."))),
          updated_at: new Date().toISOString(),
        })
        .eq("key", plan.key);
      if (error) throw error;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["finance-plans"] });
      toast.success(`Plano ${plan.name} salvo`);
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setForm({ ...form, [k]: e.target.value });

  return (
    <fieldset disabled={!canEdit} className="space-y-2.5 rounded-lg border p-3">
      <div className="flex items-center justify-between">
        <p className="font-semibold">{plan.name}</p>
        <span className="text-xs text-muted-foreground">{brl(plan.amount)}/mês</span>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div className="space-y-1">
          <Label className="text-xs">Valor (R$)</Label>
          <Input inputMode="decimal" value={form.amount} onChange={set("amount")} />
        </div>
        <div className="space-y-1">
          <Label className="text-xs">Meses de contrato</Label>
          <Input type="number" min={1} max={36} value={form.months} onChange={set("months")} />
        </div>
        <div className="space-y-1">
          <Label className="text-xs">Publicações/mês</Label>
          <Input type="number" min={0} value={form.posts} onChange={set("posts")} />
        </div>
        <div className="space-y-1">
          <Label className="text-xs">Vídeos/mês</Label>
          <Input type="number" min={0} value={form.videos} onChange={set("videos")} />
        </div>
      </div>
      <div className="space-y-1">
        <Label className="text-xs">Horas previstas por mês</Label>
        <Input inputMode="decimal" placeholder="ex.: 20" value={form.hours} onChange={set("hours")} />
      </div>
      <div className="space-y-1">
        <Label className="text-xs">Redes</Label>
        <Input value={form.networks} placeholder="Instagram, Facebook" onChange={set("networks")} />
      </div>
      <div className="space-y-1">
        <Label className="text-xs">Também inclui</Label>
        <Textarea rows={2} value={form.includes} onChange={set("includes")} />
      </div>
      <div className="flex items-center justify-between pt-1">
        <label className="flex items-center gap-2 text-xs">
          <Switch checked={form.active} onCheckedChange={(v) => setForm({ ...form, active: v })} /> Ativo
        </label>
        {canEdit && (
          <Button size="sm" variant="outline" onClick={() => save.mutate()} disabled={save.isPending}>
            Salvar
          </Button>
        )}
      </div>
    </fieldset>
  );
}
