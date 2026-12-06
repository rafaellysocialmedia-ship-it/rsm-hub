import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { MessageSquarePlus, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { supabase } from "@/integrations/supabase/client";
import { useFinanceAccess } from "@/hooks/use-finance";
import { brl } from "@/lib/billing";
import { dateBR, todayFortalezaISO } from "@/lib/client-lifecycle";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";

type FreezeEvent = {
  id: string;
  client_id: string;
  freeze_id: string | null;
  kind: string;
  happened_on: string;
  text: string;
  amount: number | null;
  created_at: string;
};

const KIND: Record<string, { label: string; tone: string; manual?: boolean }> = {
  proposal: { label: "Proposta feita", tone: "bg-sky-500", manual: true },
  client_reply: { label: "Resposta do cliente", tone: "bg-violet-500", manual: true },
  agreement: { label: "Acordo", tone: "bg-emerald-500", manual: true },
  note: { label: "Observação", tone: "bg-zinc-400", manual: true },
  frozen: { label: "Congelado", tone: "bg-sky-600" },
  postponed: { label: "Revisão adiada", tone: "bg-amber-500" },
  reactivated: { label: "Reativado", tone: "bg-emerald-600" },
  renegotiated: { label: "Renegociado", tone: "bg-emerald-600" },
  closed: { label: "Encerrado", tone: "bg-red-500" },
};

/** Linha do tempo da negociação (aba Financeiro da ficha). */
export function NegotiationTimeline({ clientId, freezeId }: { clientId: string; freezeId: string | null }) {
  const qc = useQueryClient();
  const access = useFinanceAccess();
  const [kind, setKind] = useState("proposal");
  const [date, setDate] = useState(todayFortalezaISO());
  const [text, setText] = useState("");
  const [amount, setAmount] = useState("");
  const q = useQuery({
    queryKey: ["client-freeze-events", clientId],
    enabled: access.canView,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("client_freeze_events")
        .select("*")
        .eq("client_id", clientId)
        .order("happened_on", { ascending: false })
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as FreezeEvent[];
    },
  });
  const refresh = () => void qc.invalidateQueries({ queryKey: ["client-freeze-events", clientId] });
  const add = useMutation({
    mutationFn: async () => {
      if (text.trim().length < 2) throw new Error("Escreva o que aconteceu.");
      const value = amount ? Number(amount.replace(",", ".")) : null;
      if (value != null && !Number.isFinite(value)) throw new Error("Valor inválido.");
      const { error } = await supabase.from("client_freeze_events").insert({
        client_id: clientId,
        freeze_id: freezeId,
        kind,
        happened_on: date,
        text: text.trim(),
        amount: value,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      refresh();
      setText("");
      setAmount("");
      toast.success("Registro adicionado");
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("client_freeze_events").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: refresh,
    onError: (e: Error) => toast.error(e.message),
  });

  if (!access.canView) return null;
  const events = q.data ?? [];
  if (!freezeId && events.length === 0) return null;

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base">Linha do tempo da negociação</CardTitle>
        <CardDescription>Propostas, respostas do cliente, acordos e observações, com data.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {access.canEdit && (
          <div className="grid gap-2 rounded-lg border p-3 sm:grid-cols-[170px_140px_1fr_110px_auto] sm:items-end">
            <div className="grid gap-1">
              <Label className="text-xs">Tipo</Label>
              <Select value={kind} onValueChange={setKind}>
                <SelectTrigger aria-label="Tipo de registro">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(KIND)
                    .filter(([, v]) => v.manual)
                    .map(([k, v]) => (
                      <SelectItem key={k} value={k}>
                        {v.label}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-1">
              <Label htmlFor="ev-date" className="text-xs">
                Data
              </Label>
              <Input id="ev-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            </div>
            <div className="grid gap-1">
              <Label htmlFor="ev-text" className="text-xs">
                O que aconteceu
              </Label>
              <Textarea id="ev-text" rows={1} className="min-h-9" maxLength={2000} value={text} onChange={(e) => setText(e.target.value)} />
            </div>
            <div className="grid gap-1">
              <Label htmlFor="ev-amount" className="text-xs">
                Valor (opcional)
              </Label>
              <Input id="ev-amount" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
            </div>
            <Button className="gap-1.5" disabled={add.isPending} onClick={() => add.mutate()}>
              <MessageSquarePlus className="h-4 w-4" aria-hidden /> Registrar
            </Button>
          </div>
        )}
        {events.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nenhum registro ainda.</p>
        ) : (
          <ol className="relative space-y-3 border-l pl-5">
            {events.map((e) => {
              const k = KIND[e.kind] ?? KIND.note;
              return (
                <li key={e.id} className="relative">
                  <span className={cn("absolute -left-[1.6rem] top-1.5 h-2.5 w-2.5 rounded-full ring-4 ring-background", k.tone)} aria-hidden />
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className="text-sm">
                      <span className="font-medium">{k.label}</span>
                      <span className="text-muted-foreground"> · {dateBR(e.happened_on)}</span>
                      {e.amount != null && <span className="font-medium"> · {brl(Number(e.amount))}</span>}
                    </p>
                    {access.canEdit && k.manual && (
                      <Button size="icon" variant="ghost" className="h-7 w-7" aria-label="Apagar registro" onClick={() => remove.mutate(e.id)}>
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    )}
                  </div>
                  {e.text && <p className="whitespace-pre-wrap text-sm text-muted-foreground">{e.text}</p>}
                </li>
              );
            })}
          </ol>
        )}
      </CardContent>
    </Card>
  );
}
