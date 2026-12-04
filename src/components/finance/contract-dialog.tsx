import { useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { useClientServices, useFinanceClients, useFinancePlans, usePaymentMethods } from "@/hooks/use-finance";
import { SERVICE_CATALOG } from "@/lib/client-master";
import {
  CONTRACT_STATUS_META,
  PERIODICITY_OPTIONS,
  todayISO,
  type ContractStatus,
  type FinanceContract,
  type Periodicity,
} from "@/lib/finance-core";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export function ContractDialog({
  open,
  onOpenChange,
  contract,
  fixedClientId,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  contract?: FinanceContract | null;
  fixedClientId?: string;
}) {
  const qc = useQueryClient();
  const { user } = useAuth();
  const { data: clients = [] } = useFinanceClients();

  const [clientId, setClientId] = useState(fixedClientId ?? "");
  const [number, setNumber] = useState("");
  const [serviceKey, setServiceKey] = useState("none");
  const [amount, setAmount] = useState("");
  const [periodicity, setPeriodicity] = useState<Periodicity>("monthly");
  const [startDate, setStartDate] = useState(todayISO());
  const [endDate, setEndDate] = useState("");
  const [dueDay, setDueDay] = useState("10");
  const [status, setStatus] = useState<ContractStatus>("active");
  const [notes, setNotes] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [planKey, setPlanKey] = useState("none");
  const [duration, setDuration] = useState("3");
  const [autoRenew, setAutoRenew] = useState(false);
  const [methodId, setMethodId] = useState("none");
  const [reminders, setReminders] = useState(true);
  const { data: plans = [] } = useFinancePlans();
  const { data: methods = [] } = usePaymentMethods(true);

  const { data: services = [] } = useClientServices(clientId || null);

  useEffect(() => {
    if (!open) return;
    setFile(null);
    if (contract) {
      setClientId(contract.client_id);
      setNumber(contract.contract_number ?? "");
      setServiceKey(contract.service_key ?? "none");
      setAmount(String(contract.amount ?? ""));
      setPeriodicity(contract.periodicity);
      setStartDate(contract.start_date ?? todayISO());
      setEndDate(contract.end_date ?? "");
      setDueDay(String(contract.due_day ?? 10));
      setStatus(contract.status);
      setNotes(contract.notes ?? "");
      setPlanKey(contract.plan_key ?? "none");
      setDuration(String(contract.duration_months ?? 3));
      setAutoRenew(!!contract.auto_renew);
      setMethodId(contract.payment_method_id ?? "none");
      setReminders(contract.reminders_enabled ?? true);
    } else {
      setClientId(fixedClientId ?? "");
      setNumber("");
      setServiceKey("none");
      setAmount("");
      setPeriodicity("monthly");
      setStartDate(todayISO());
      setEndDate("");
      setDueDay("10");
      setStatus("active");
      setNotes("");
      setPlanKey("none");
      setDuration("3");
      setAutoRenew(false);
      setMethodId("none");
      setReminders(true);
    }
  }, [open, contract, fixedClientId]);

  /** Término = início + duração − 1 dia (ex.: 10/12 + 3 meses → 09/03). */
  const endFrom = (start: string, months: string) => {
    const m = Number(months);
    if (!start || !m) return "";
    const d = new Date(start + "T12:00:00");
    d.setMonth(d.getMonth() + m);
    d.setDate(d.getDate() - 1);
    return d.toLocaleDateString("en-CA");
  };
  const choosePlan = (key: string) => {
    setPlanKey(key);
    const plan = plans.find((p) => p.key === key);
    if (!plan) return;
    setAmount(String(plan.amount));
    setDuration(String(plan.months));
    setPeriodicity("monthly");
    setEndDate(endFrom(startDate, String(plan.months)));
  };
  const selectedPlan = plans.find((p) => p.key === planKey);

  const save = useMutation({
    mutationFn: async () => {
      if (!clientId) throw new Error("Selecione o cliente");
      const value = Number(amount.replace(",", "."));
      if (!Number.isFinite(value) || value < 0) throw new Error("Informe um valor válido");

      let storagePath = contract?.storage_path ?? null;
      let fileName = contract?.file_name ?? null;
      if (file) {
        const path = `${clientId}/contracts/${Date.now()}-${file.name}`;
        const { error: upErr } = await supabase.storage
          .from("client-contracts")
          .upload(path, file, { upsert: false });
        if (upErr) throw upErr;
        storagePath = path;
        fileName = file.name;
      }

      const payload = {
        client_id: clientId,
        contract_number: number.trim() || null,
        service_key: serviceKey === "none" ? null : serviceKey,
        service_label:
          serviceKey === "none"
            ? null
            : SERVICE_CATALOG.find((s) => s.key === serviceKey)?.label ?? serviceKey,
        amount: value,
        periodicity,
        start_date: startDate || null,
        end_date: endDate || null,
        due_day: Number(dueDay) || null,
        status,
        notes: notes.trim() || null,
        storage_path: storagePath,
        file_name: fileName,
        plan_key: planKey === "none" ? null : planKey,
        duration_months: Number(duration) || 3,
        auto_renew: autoRenew,
        payment_method_id: methodId === "none" ? null : methodId,
        reminders_enabled: reminders,
      };

      if (contract) {
        const { error } = await supabase
          .from("finance_contracts")
          .update(payload)
          .eq("id", contract.id);
        if (error) throw error;
      } else {
        const { error } = await supabase
          .from("finance_contracts")
          .insert({ ...payload, created_by: user?.id ?? null });
        if (error) throw error;
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["finance-contracts"] });
      qc.invalidateQueries({ queryKey: ["finance-history"] });
      toast.success(contract ? "Contrato atualizado" : "Contrato criado");
      onOpenChange(false);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>{contract ? "Editar contrato" : "Novo contrato"}</DialogTitle>
        </DialogHeader>

        <div className="grid max-h-[70vh] gap-4 overflow-y-auto pr-1 sm:grid-cols-2">
          <div className="space-y-1.5 sm:col-span-2">
            <Label>Plano</Label>
            <Select value={planKey} onValueChange={choosePlan}>
              <SelectTrigger><SelectValue placeholder="Selecione..." /></SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Sem plano (valor livre)</SelectItem>
                {plans.filter((p) => p.active || p.key === planKey).map((p) => (
                  <SelectItem key={p.key} value={p.key}>
                    {p.name} · {Number(p.amount).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {selectedPlan && (
              <p className="text-[11px] text-muted-foreground">
                {[
                  selectedPlan.posts != null && `${selectedPlan.posts} publicações`,
                  selectedPlan.videos != null && `${selectedPlan.videos} vídeos`,
                  selectedPlan.networks.length > 0 && selectedPlan.networks.join(" e "),
                  selectedPlan.includes,
                ]
                  .filter(Boolean)
                  .join(" · ") || "Defina o que o plano inclui em Configurações › Financeiro."}{" "}
                O valor pode ser ajustado para este cliente.
              </p>
            )}
          </div>
          <div className="space-y-1.5">
            <Label>Cliente</Label>
            <Select value={clientId} onValueChange={setClientId} disabled={!!fixedClientId}>
              <SelectTrigger><SelectValue placeholder="Selecione..." /></SelectTrigger>
              <SelectContent>
                {clients.map((c) => (
                  <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Número do contrato</Label>
            <Input value={number} onChange={(e) => setNumber(e.target.value)} placeholder="CT-2026-001" />
          </div>

          <div className="space-y-1.5">
            <Label>Serviço</Label>
            <Select value={serviceKey} onValueChange={setServiceKey}>
              <SelectTrigger><SelectValue placeholder="Selecione..." /></SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Sem serviço vinculado</SelectItem>
                {(services.length
                  ? services.map((s) => ({ key: s.service_key, label: s.label ?? s.service_key }))
                  : SERVICE_CATALOG
                ).map((s) => (
                  <SelectItem key={s.key} value={s.key}>
                    {SERVICE_CATALOG.find((c) => c.key === s.key)?.label ?? s.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Valor (R$)</Label>
            <Input value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" />
          </div>

          <div className="space-y-1.5">
            <Label>Periodicidade</Label>
            <Select value={periodicity} onValueChange={(v) => setPeriodicity(v as Periodicity)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {PERIODICITY_OPTIONS.map((p) => (
                  <SelectItem key={p.value} value={p.value}>{p.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Dia de vencimento</Label>
            <Input type="number" min={1} max={31} value={dueDay} onChange={(e) => setDueDay(e.target.value)} />
          </div>

          <div className="space-y-1.5">
            <Label>Início</Label>
            <Input
              type="date"
              value={startDate}
              onChange={(e) => {
                setStartDate(e.target.value);
                setEndDate(endFrom(e.target.value, duration));
              }}
            />
          </div>
          <div className="space-y-1.5">
            <Label>Duração (meses)</Label>
            <Input
              type="number"
              min={1}
              max={60}
              value={duration}
              onChange={(e) => {
                setDuration(e.target.value);
                setEndDate(endFrom(startDate, e.target.value));
              }}
            />
          </div>
          <div className="space-y-1.5">
            <Label>Término</Label>
            <Input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
          </div>

          <div className="space-y-1.5">
            <Label>Forma de pagamento preferida</Label>
            <Select value={methodId} onValueChange={setMethodId}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Não definida</SelectItem>
                {methods.map((m) => (
                  <SelectItem key={m.id} value={m.id}>{m.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex flex-col justify-end gap-3 pb-1">
            <label className="flex items-center justify-between gap-3 text-sm">
              Renovar automaticamente
              <Switch checked={autoRenew} onCheckedChange={setAutoRenew} />
            </label>
            <label className="flex items-center justify-between gap-3 text-sm">
              Lembretes de pagamento
              <Switch checked={reminders} onCheckedChange={setReminders} />
            </label>
          </div>

          <div className="space-y-1.5">
            <Label>Status</Label>
            <Select value={status} onValueChange={(v) => setStatus(v as ContractStatus)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {(Object.keys(CONTRACT_STATUS_META) as ContractStatus[]).map((s) => (
                  <SelectItem key={s} value={s}>{CONTRACT_STATUS_META[s].label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Arquivo do contrato</Label>
            <Input type="file" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
            {contract?.file_name && !file && (
              <p className="text-[11px] text-muted-foreground">Atual: {contract.file_name}</p>
            )}
          </div>

          <div className="space-y-1.5 sm:col-span-2">
            <Label>Observações</Label>
            <Textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </div>
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button onClick={() => save.mutate()} disabled={save.isPending}>
            {save.isPending ? "Salvando..." : contract ? "Salvar contrato" : "Criar contrato"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
