import { useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { Check } from "lucide-react";
import { toast } from "sonner";

import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { useStaffMembers } from "@/hooks/use-staff";
import { useFinanceAccess, useFinancePlans, usePaymentMethods } from "@/hooks/use-finance";
import { LIFECYCLE_REFRESH } from "@/hooks/use-client-lifecycle";
import { todayFortalezaISO } from "@/lib/client-lifecycle";
import { ContactFields, type ContactDraft } from "@/components/clients/client-contacts-tab";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

const STEPS = ["Dados básicos", "Plano e contrato", "Contatos"];

/** "Adicionar cliente": assistente em 3 passos. O cliente nasce "Em onboarding". */
export function NewClientWizard({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { user } = useAuth();
  const finance = useFinanceAccess();
  const staff = useStaffMembers(open);
  const plans = useFinancePlans();
  const methods = usePaymentMethods(open && finance.canEditContracts);
  const [step, setStep] = useState(0);
  // Passo 1
  const [name, setName] = useState("");
  const [instagram, setInstagram] = useState("");
  const [segment, setSegment] = useState("");
  const [manager, setManager] = useState("none");
  const [startDate, setStartDate] = useState(todayFortalezaISO());
  // Passo 2
  const [planKey, setPlanKey] = useState("none");
  const [planText, setPlanText] = useState("");
  const [quota, setQuota] = useState("");
  const [amount, setAmount] = useState("");
  const [months, setMonths] = useState("3");
  const [dueDay, setDueDay] = useState("10");
  const [methodId, setMethodId] = useState("none");
  const [createContract, setCreateContract] = useState(true);
  const [notes, setNotes] = useState("");
  // Passo 3
  const [decision, setDecision] = useState<ContactDraft>({ role: "decision", name: "", whatsapp: "", email: "", notes: "" });
  const [approverSame, setApproverSame] = useState(true);
  const [approver, setApprover] = useState<ContactDraft>({ role: "approver", name: "", whatsapp: "", email: "", notes: "" });
  const [financeSame, setFinanceSame] = useState(true);
  const [fin, setFin] = useState<ContactDraft>({ role: "finance", name: "", whatsapp: "", email: "", notes: "" });

  useEffect(() => {
    if (!open) return;
    setStep(0);
    setName("");
    setInstagram("");
    setSegment("");
    setManager(user?.id ?? "none");
    setStartDate(todayFortalezaISO());
    setPlanKey("none");
    setPlanText("");
    setQuota("");
    setAmount("");
    setMonths("3");
    setDueDay("10");
    setMethodId("none");
    setCreateContract(true);
    setNotes("");
    setDecision({ role: "decision", name: "", whatsapp: "", email: "", notes: "" });
    setApproverSame(true);
    setApprover({ role: "approver", name: "", whatsapp: "", email: "", notes: "" });
    setFinanceSame(true);
    setFin({ role: "finance", name: "", whatsapp: "", email: "", notes: "" });
  }, [open, user?.id]);

  const plan = (plans.data ?? []).find((p) => p.key === planKey);
  const choosePlan = (key: string) => {
    setPlanKey(key);
    const p = (plans.data ?? []).find((x) => x.key === key);
    if (!p) return;
    setPlanText(p.name);
    setAmount(String(p.amount));
    setMonths(String(p.months));
    if (p.posts) setQuota(String(p.posts));
  };
  const endPreview = (() => {
    const d = new Date((startDate || todayFortalezaISO()) + "T12:00:00");
    d.setMonth(d.getMonth() + (Number(months) || 0));
    d.setDate(d.getDate() - 1);
    return d.toLocaleDateString("pt-BR");
  })();
  const handle = instagram.trim().replace(/^@/, "").replace(/^https?:\/\/(www\.)?instagram\.com\//i, "").replace(/\/.*$/, "");

  const validate = (s: number) => {
    if (s === 0) {
      if (name.trim().length < 2) return "Informe o nome do cliente.";
      if (handle && !/^[A-Za-z0-9._]{1,30}$/.test(handle)) return "O @ do Instagram tem caracteres inválidos.";
    }
    if (s === 1 && finance.canEditContracts && createContract) {
      const v = Number(amount.replace(",", "."));
      if (!Number.isFinite(v) || v <= 0) return "Informe a mensalidade, ou desmarque 'Criar contrato'.";
    }
    if (s === 2) {
      if (decision.name.trim().length < 2) return "Informe o nome de quem decide.";
      if (!approverSame && approver.name.trim().length < 2) return "Informe o nome do aprovador.";
      if (!financeSame && fin.name.trim().length < 2) return "Informe o nome do financeiro.";
    }
    return null;
  };

  const create = useMutation({
    mutationFn: async () => {
      for (const s of [0, 1, 2]) {
        const err = validate(s);
        if (err) {
          setStep(s);
          throw new Error(err);
        }
      }
      const { data: client, error } = await supabase
        .from("clients")
        .insert({
          name: name.trim(),
          instagram_handle: handle || null,
          segment: segment.trim() || null,
          account_manager_id: manager === "none" ? null : manager,
          start_date: startDate || null,
          plan: planText.trim() || plan?.name || null,
          monthly_post_quota: Number(quota) || null,
          responsible: decision.name.trim(),
          whatsapp: decision.whatsapp.trim() || null,
          email: decision.email.trim() || null,
          notes: notes.trim() || null,
          status: "active",
          onboarding_open: true,
          created_by: user?.id ?? null,
        })
        .select("id")
        .single();
      if (error) throw error;
      const id = client.id;

      const contacts = [decision, approverSame ? { ...decision, role: "approver" as const } : approver, financeSame ? { ...decision, role: "finance" as const } : fin].map(
        (c) => ({
          client_id: id,
          role: c.role,
          name: c.name.trim(),
          whatsapp: c.whatsapp.trim() || null,
          email: c.email.trim() || null,
          notes: c.notes.trim(),
          created_by: user?.id ?? null,
        }),
      );
      const problems: string[] = [];
      const ct = await supabase.from("client_contacts").insert(contacts);
      if (ct.error) problems.push(`contatos (${ct.error.message})`);
      const ob = await supabase.from("client_onboarding_checklist").insert({ client_id: id });
      if (ob.error) problems.push(`checklist (${ob.error.message})`);

      if (finance.canEditContracts && createContract) {
        const m = Number(months) || 3;
        const end = new Date(startDate + "T12:00:00");
        end.setMonth(end.getMonth() + m);
        end.setDate(end.getDate() - 1);
        const fc = await supabase.from("finance_contracts").insert({
          client_id: id,
          amount: Number(amount.replace(",", ".")),
          periodicity: "monthly",
          start_date: startDate,
          end_date: end.toLocaleDateString("en-CA"),
          due_day: Number(dueDay) || 10,
          status: "active",
          plan_key: planKey === "none" ? null : planKey,
          duration_months: m,
          payment_method_id: methodId === "none" ? null : methodId,
          reminders_enabled: true,
          created_by: user?.id ?? null,
        });
        if (fc.error) problems.push(`contrato (${fc.error.message})`);
      }
      return { id, problems };
    },
    onSuccess: ({ id, problems }) => {
      for (const k of [...LIFECYCLE_REFRESH, "finance-contracts"]) void qc.invalidateQueries({ queryKey: [k] });
      if (problems.length) toast.warning(`Cliente criado, mas faltou salvar: ${problems.join(", ")}.`);
      else toast.success("Cliente criado. O checklist de onboarding já está na ficha 💜");
      onOpenChange(false);
      void navigate({ to: "/clientes/$clientId", params: { clientId: id } });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const next = () => {
    const err = validate(step);
    if (err) return toast.error(err);
    setStep((s) => s + 1);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] max-w-xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Adicionar cliente</DialogTitle>
          <DialogDescription>Três passos rápidos. O resto entra no checklist de onboarding da ficha.</DialogDescription>
        </DialogHeader>
        <ol className="flex items-center gap-2" aria-label="Passos">
          {STEPS.map((label, i) => (
            <li key={label} className="flex flex-1 items-center gap-2">
              <span
                className={cn(
                  "flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-xs font-semibold",
                  i < step && "border-primary bg-primary text-primary-foreground",
                  i === step && "border-primary text-primary",
                )}
              >
                {i < step ? <Check className="h-3.5 w-3.5" /> : i + 1}
              </span>
              <span className={cn("truncate text-xs", i === step ? "font-medium" : "text-muted-foreground")}>{label}</span>
            </li>
          ))}
        </ol>

        {step === 0 && (
          <div className="grid gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="wz-name">Nome do cliente</Label>
              <Input id="wz-name" autoFocus value={name} maxLength={120} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Dra. Ana Souza Advocacia" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="grid gap-1.5">
                <Label htmlFor="wz-ig">@ do Instagram</Label>
                <Input id="wz-ig" value={instagram} onChange={(e) => setInstagram(e.target.value)} placeholder="@perfil" />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="wz-seg">Segmento</Label>
                <Input id="wz-seg" value={segment} onChange={(e) => setSegment(e.target.value)} placeholder="Ex.: Direito previdenciário" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="grid gap-1.5">
                <Label>Responsável na equipe</Label>
                <Select value={manager} onValueChange={setManager}>
                  <SelectTrigger aria-label="Responsável na equipe">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Sem responsável</SelectItem>
                    {(staff.data ?? []).map((s) => (
                      <SelectItem key={s.id} value={s.id}>
                        {s.name || s.email}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="wz-start">Início</Label>
                <Input id="wz-start" type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
              </div>
            </div>
          </div>
        )}

        {step === 1 && (
          <div className="grid gap-3">
            {(plans.data ?? []).length > 0 && (
              <div className="grid gap-1.5">
                <Label>Plano</Label>
                <Select value={planKey} onValueChange={choosePlan}>
                  <SelectTrigger aria-label="Plano">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Personalizado</SelectItem>
                    {(plans.data ?? [])
                      .filter((p) => p.active)
                      .map((p) => (
                        <SelectItem key={p.key} value={p.key}>
                          {p.name}
                          {finance.canViewContracts ? ` · R$ ${Number(p.amount).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}` : ""}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            <div className="grid grid-cols-2 gap-3">
              <div className="grid gap-1.5">
                <Label htmlFor="wz-plan">Nome do plano</Label>
                <Input id="wz-plan" value={planText} onChange={(e) => setPlanText(e.target.value)} placeholder="Ex.: Exclusive" />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="wz-quota">Posts por mês</Label>
                <Input id="wz-quota" inputMode="numeric" value={quota} onChange={(e) => setQuota(e.target.value.replace(/\D/g, ""))} />
              </div>
            </div>
            {finance.canEditContracts ? (
              <div className="grid gap-3 rounded-lg border p-3">
                <label className="flex items-center gap-2 text-sm font-medium">
                  <Checkbox checked={createContract} onCheckedChange={(v) => setCreateContract(!!v)} />
                  Criar contrato e cobrança recorrente
                </label>
                {createContract && (
                  <>
                    <div className="grid grid-cols-3 gap-3">
                      <div className="grid gap-1.5">
                        <Label htmlFor="wz-amount">Mensalidade (R$)</Label>
                        <Input id="wz-amount" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
                      </div>
                      <div className="grid gap-1.5">
                        <Label htmlFor="wz-months">Duração (meses)</Label>
                        <Input id="wz-months" inputMode="numeric" value={months} onChange={(e) => setMonths(e.target.value.replace(/\D/g, ""))} />
                      </div>
                      <div className="grid gap-1.5">
                        <Label htmlFor="wz-due">Vencimento (dia)</Label>
                        <Input id="wz-due" inputMode="numeric" value={dueDay} onChange={(e) => setDueDay(e.target.value.replace(/\D/g, "").slice(0, 2))} />
                      </div>
                    </div>
                    <div className="grid gap-1.5">
                      <Label>Forma de pagamento</Label>
                      <Select value={methodId} onValueChange={setMethodId}>
                        <SelectTrigger aria-label="Forma de pagamento">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="none">Definir depois</SelectItem>
                          {(methods.data ?? []).map((m) => (
                            <SelectItem key={m.id} value={m.id}>
                              {m.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Termina em {endPreview}. A primeira
                      cobrança é gerada 10 dias antes do vencimento.
                    </p>
                  </>
                )}
              </div>
            ) : (
              <p className="rounded-lg border border-dashed p-3 text-xs text-muted-foreground">
                Valores e contrato ficam com a administração.
              </p>
            )}
            <div className="grid gap-1.5">
              <Label htmlFor="wz-notes">Observações internas</Label>
              <Textarea id="wz-notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="grid gap-4">
            <section className="grid gap-2">
              <h4 className="text-sm font-semibold">Quem decide</h4>
              <ContactFields hideRole draft={decision} onChange={(d) => setDecision({ ...d, role: "decision" })} />
            </section>
            <section className="grid gap-2">
              <label className="flex items-center gap-2 text-sm">
                <Checkbox checked={approverSame} onCheckedChange={(v) => setApproverSame(!!v)} />
                Quem aprova os conteúdos é a mesma pessoa
              </label>
              {!approverSame && <ContactFields hideRole draft={approver} onChange={(d) => setApprover({ ...d, role: "approver" })} />}
            </section>
            <section className="grid gap-2">
              <label className="flex items-center gap-2 text-sm">
                <Checkbox checked={financeSame} onCheckedChange={(v) => setFinanceSame(!!v)} />
                Quem cuida do financeiro é a mesma pessoa
              </label>
              {!financeSame && <ContactFields hideRole draft={fin} onChange={(d) => setFin({ ...d, role: "finance" })} />}
            </section>
          </div>
        )}

        <DialogFooter className="gap-2 sm:justify-between">
          <Button variant="ghost" onClick={() => (step ? setStep(step - 1) : onOpenChange(false))}>
            {step ? "Voltar" : "Cancelar"}
          </Button>
          {step < 2 ? (
            <Button onClick={next}>Continuar</Button>
          ) : (
            <Button disabled={create.isPending} onClick={() => create.mutate()}>
              {create.isPending ? "Criando…" : "Criar cliente"}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
