import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Clock, Loader2, MessageCircle, Send, XCircle } from "lucide-react";
import { toast } from "sonner";

import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { useBillingSettings } from "@/hooks/use-finance";
import { DEFAULT_BOOKING_URL, WA_TEMPLATES, type WaTemplateName } from "@/lib/whatsapp-templates";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

type Status = {
  configured: boolean;
  error?: string;
  phone?: { display_phone_number?: string; verified_name?: string; quality_rating?: string; name_status?: string };
  templates?: { name: string; status: string; category: string }[];
};

const STATUS_LABEL: Record<string, { label: string; tone: "ok" | "wait" | "bad" }> = {
  APPROVED: { label: "Aprovado", tone: "ok" },
  PENDING: { label: "Em análise", tone: "wait" },
  IN_APPEAL: { label: "Em recurso", tone: "wait" },
  REJECTED: { label: "Recusado", tone: "bad" },
  PAUSED: { label: "Pausado", tone: "bad" },
  DISABLED: { label: "Desativado", tone: "bad" },
};

const byNameOf = (s?: Status) => new Map((s?.templates ?? []).map((t) => [t.name, t.status]));

/** Configurações › Financeiro: WhatsApp oficial do RSM (situação, modelos, chave das cobranças e teste). */
export function WhatsAppSettingsCard({ canEdit, isAdmin }: { canEdit: boolean; isAdmin: boolean }) {
  const qc = useQueryClient();
  const { session } = useAuth();
  const { data: settings } = useBillingSettings();
  const headers = { "Content-Type": "application/json", Authorization: `Bearer ${session?.access_token ?? ""}` };

  const status = useQuery({
    queryKey: ["whatsapp-status"],
    enabled: isAdmin && !!session,
    staleTime: 60_000,
    queryFn: async () => {
      const r = await fetch("/api/whatsapp/status", { headers });
      return (await r.json()) as Status;
    },
  });

  const [enabled, setEnabled] = useState(false);
  useEffect(() => {
    if (settings) setEnabled(!!(settings as { whatsapp_enabled?: boolean }).whatsapp_enabled);
  }, [settings]);
  const toggle = useMutation({
    mutationFn: async (v: boolean) => {
      const { error } = await supabase.from("billing_settings").update({ whatsapp_enabled: v } as never).eq("id", 1);
      if (error) throw error;
      return v;
    },
    onSuccess: (v) => {
      setEnabled(v);
      void qc.invalidateQueries({ queryKey: ["billing-settings"] });
      toast.success(v ? "Cobranças pelo WhatsApp ligadas 💜" : "Cobranças pelo WhatsApp desligadas");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const waSettings = useQuery({
    queryKey: ["whatsapp-settings"],
    queryFn: async () => {
      const { data } = await supabase.from("whatsapp_settings" as never).select("booking_url, meeting_reminders_enabled").eq("id", 1).maybeSingle();
      return (data as { booking_url: string | null; meeting_reminders_enabled: boolean } | null) ?? null;
    },
  });
  const [booking, setBooking] = useState(DEFAULT_BOOKING_URL);
  useEffect(() => {
    if (waSettings.data?.booking_url) setBooking(waSettings.data.booking_url);
  }, [waSettings.data]);
  const saveWa = useMutation({
    mutationFn: async (patch: { booking_url?: string; meeting_reminders_enabled?: boolean }) => {
      if (patch.booking_url !== undefined && !/^https:\/\/\S+$/.test(patch.booking_url)) throw new Error("Cole um link começando com https://");
      const { error } = await supabase.from("whatsapp_settings" as never).update({ ...patch, updated_at: new Date().toISOString() } as never).eq("id", 1);
      if (error) throw error;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["whatsapp-settings"] });
      toast.success("WhatsApp salvo");
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const meetingApproved = byNameOf(status.data).get("rsm_reuniao_lembrete") === "APPROVED";

  const [to, setTo] = useState("");
  const [tpl, setTpl] = useState<WaTemplateName>("rsm_cobranca_dia");
  const test = useMutation({
    mutationFn: async () => {
      const r = await fetch("/api/whatsapp/status", { method: "POST", headers, body: JSON.stringify({ to, template: tpl }) });
      const b = (await r.json().catch(() => ({}))) as { error?: string };
      if (!r.ok) throw new Error(b.error || "Não foi possível enviar.");
    },
    onSuccess: () => toast.success("Mensagem de teste enviada. Confira o WhatsApp 💜"),
    onError: (e: Error) => toast.error(e.message),
  });

  const s = status.data;
  const byName = new Map((s?.templates ?? []).map((t) => [t.name, t.status]));
  const allApproved = (Object.keys(WA_TEMPLATES) as WaTemplateName[]).filter((n) => n.startsWith("rsm_cobranca")).every((n) => byName.get(n) === "APPROVED");

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base">
          <MessageCircle className="h-4 w-4 text-emerald-600" /> WhatsApp do RSM
        </CardTitle>
        <CardDescription>Lembretes e avisos saem pelo número oficial do RSM, com os modelos aprovados pela Meta.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        {!isAdmin ? (
          <p className="text-muted-foreground">Só administradoras veem a situação do WhatsApp.</p>
        ) : status.isLoading ? (
          <p className="flex items-center gap-2 text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Conferindo…</p>
        ) : !s?.configured ? (
          <p className="rounded-md border border-dashed p-3 text-muted-foreground">
            O WhatsApp ainda não está configurado no servidor. Falta registrar o número na Meta e colocar o token no Cloudflare.
          </p>
        ) : (
          <>
            {s.error ? (
              <p role="alert" className="rounded-md border border-destructive/40 bg-destructive/5 p-2 text-xs text-destructive">{s.error}</p>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium">{s.phone?.verified_name ?? "Número do RSM"}</span>
                <span className="text-muted-foreground">{s.phone?.display_phone_number}</span>
                {s.phone?.quality_rating && (
                  <span className="rounded-full bg-muted px-2 py-0.5 text-xs">Qualidade: {s.phone.quality_rating === "GREEN" ? "boa" : s.phone.quality_rating === "YELLOW" ? "média" : s.phone.quality_rating === "RED" ? "baixa" : s.phone.quality_rating}</span>
                )}
              </div>
            )}
            <ul className="divide-y rounded-md border">
              {(Object.keys(WA_TEMPLATES) as WaTemplateName[]).map((n) => {
                const st = byName.get(n);
                const info = st ? (STATUS_LABEL[st] ?? { label: st, tone: "wait" as const }) : { label: "Não cadastrado", tone: "bad" as const };
                const Icon = info.tone === "ok" ? CheckCircle2 : info.tone === "wait" ? Clock : XCircle;
                return (
                  <li key={n} className="flex items-center justify-between gap-2 px-3 py-2">
                    <span>{WA_TEMPLATES[n].label}</span>
                    <span className={`flex items-center gap-1 text-xs ${info.tone === "ok" ? "text-emerald-700 dark:text-emerald-400" : info.tone === "wait" ? "text-amber-700 dark:text-amber-400" : "text-muted-foreground"}`}>
                      <Icon className="h-3.5 w-3.5" /> {info.label}
                    </span>
                  </li>
                );
              })}
            </ul>
          </>
        )}

        <label className="flex items-center justify-between gap-3 rounded-md border p-2.5">
          <span>
            <span className="block font-medium">Cobranças pelo WhatsApp</span>
            <span className="text-xs text-muted-foreground">
              Vale para os clientes marcados com “WhatsApp” ou “E-mail e WhatsApp” na ficha. Mesmos dias dos e-mails.
            </span>
          </span>
          <Switch
            checked={enabled}
            disabled={!canEdit || toggle.isPending || (!enabled && isAdmin && (!s?.configured || !allApproved))}
            onCheckedChange={(v) => toggle.mutate(v)}
            aria-label="Cobranças pelo WhatsApp"
          />
        </label>
        {isAdmin && s?.configured && !allApproved && !enabled && (
          <p className="text-xs text-muted-foreground">A chave libera quando os 3 modelos de cobrança estiverem aprovados pela Meta.</p>
        )}

        {isAdmin && (
          <div className="space-y-3 rounded-md border p-3">
            <p className="font-medium">Reuniões de acompanhamento</p>
            <div className="space-y-1.5">
              <Label htmlFor="wa-booking">Link de agendamento</Label>
              <div className="flex flex-col gap-2 sm:flex-row">
                <Input id="wa-booking" value={booking} onChange={(e) => setBooking(e.target.value)} />
                <Button
                  variant="outline"
                  onClick={() => saveWa.mutate({ booking_url: booking.trim() })}
                  disabled={saveWa.isPending || booking.trim() === (waSettings.data?.booking_url ?? "")}
                >
                  Salvar link
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">Vai no convite “Convidar pelo WhatsApp” (ficha do cliente › Reuniões e Retenção).</p>
            </div>
            <label className="flex items-center justify-between gap-3">
              <span>
                <span className="block">Lembrete no dia anterior</span>
                <span className="text-xs text-muted-foreground">Para reuniões agendadas com horário e link, de clientes que recebem pelo WhatsApp.</span>
              </span>
              <Switch
                checked={!!waSettings.data?.meeting_reminders_enabled}
                disabled={saveWa.isPending || (!waSettings.data?.meeting_reminders_enabled && (!s?.configured || !meetingApproved))}
                onCheckedChange={(v) => saveWa.mutate({ meeting_reminders_enabled: v })}
                aria-label="Lembrete de reunião no dia anterior"
              />
            </label>
          </div>
        )}

        {isAdmin && s?.configured && (
          <div className="space-y-2 rounded-md border p-3">
            <Label>Enviar um teste</Label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Input value={to} onChange={(e) => setTo(e.target.value)} placeholder="(88) 9 0000-0000" className="sm:max-w-[180px]" />
              <Select value={tpl} onValueChange={(v) => setTpl(v as WaTemplateName)}>
                <SelectTrigger className="sm:max-w-[220px]"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {(Object.keys(WA_TEMPLATES) as WaTemplateName[]).map((n) => (
                    <SelectItem key={n} value={n}>{WA_TEMPLATES[n].label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button onClick={() => test.mutate()} disabled={!to.trim() || test.isPending}>
                {test.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />} Enviar teste
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">Vai com valores de exemplo (nome “Ana”, link de exemplo). Use o seu próprio número.</p>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
