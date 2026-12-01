import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Mail, MessageCircle, Send } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  DEFAULT_REMINDER_MESSAGE,
  addBusinessDays,
  deadlineLabel,
  fillMessage,
  greetingName,
  monthName,
  monthStart,
  reviewUrl,
  whatsappNumber,
  whatsappUrl,
} from "@/lib/approval-message";

type ClientInfo = {
  id: string;
  name: string;
  responsible: string | null;
  email: string | null;
  whatsapp: string | null;
  phone: string | null;
};

/** Posts do cliente em Aprovação do cliente, agrupados por mês. */
function useReviewMonths(clientId: string, enabled: boolean) {
  return useQuery({
    queryKey: ["review-months", clientId],
    enabled,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("posts")
        .select("id, scheduled_date")
        .eq("client_id", clientId)
        .eq("status", "review");
      if (error) throw error;
      const by = new Map<string, number>();
      for (const p of data ?? []) {
        const m = monthStart(p.scheduled_date ?? new Date());
        by.set(m, (by.get(m) ?? 0) + 1);
      }
      return [...by.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([month, count]) => ({ month, count }));
    },
  });
}

/** Botão + janela "Enviar para o cliente" (Lote 8): e-mail (Resend) ou WhatsApp (wa.me). */
export function SendToClientButton({
  clientId,
  reminder = false,
  size = "default",
  variant = "default",
  label,
}: {
  clientId: string;
  reminder?: boolean;
  size?: "default" | "sm";
  variant?: "default" | "outline";
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button size={size} variant={variant} className="min-h-11" onClick={() => setOpen(true)}>
        {reminder ? <MessageCircle className="mr-2 h-4 w-4" /> : <Send className="mr-2 h-4 w-4" />}
        {label ?? (reminder ? "Lembrar pelo WhatsApp" : "Enviar para o cliente")}
      </Button>
      {open && <SendToClientDialog clientId={clientId} reminder={reminder} onClose={() => setOpen(false)} />}
    </>
  );
}

export function SendToClientDialog({
  clientId,
  reminder = false,
  onClose,
}: {
  clientId: string;
  reminder?: boolean;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const { hasRole, session } = useAuth();
  const isAdmin = hasRole("administrator");
  const client = useQuery({
    queryKey: ["send-client-info", clientId],
    queryFn: async () => {
      const [{ data: c, error }, { data: st }] = await Promise.all([
        supabase.from("clients").select("id, name, responsible, email, whatsapp, phone").eq("id", clientId).single(),
        supabase.from("client_portal_settings").select("approval_message").eq("client_id", clientId).maybeSingle(),
      ]);
      if (error) throw error;
      return { client: c as ClientInfo, template: st?.approval_message ?? null };
    },
  });
  const months = useReviewMonths(clientId, true);
  const [month, setMonth] = useState<string | null>(null);
  useEffect(() => {
    if (!month && months.data?.length) {
      const now = monthStart();
      setMonth((months.data.find((m) => m.month >= now) ?? months.data[0]).month);
    }
  }, [months.data, month]);
  const count = months.data?.find((m) => m.month === month)?.count ?? 0;

  // Um link novo por mês escolhido (vale 7 dias).
  const link = useQuery({
    queryKey: ["month-link", clientId, month],
    enabled: !!month && count > 0,
    staleTime: Infinity,
    gcTime: 0,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("create_month_link", { _client_id: clientId, _month: month! });
      if (error) throw error;
      const d = data as unknown as { token: string; id: string; expires_at: string };
      return { ...d, url: reviewUrl(d.token) };
    },
  });

  const filled = useMemo(() => {
    if (!client.data || !month || !link.data) return "";
    const c = client.data.client;
    return fillMessage(reminder ? DEFAULT_REMINDER_MESSAGE : client.data.template, {
      nome: greetingName(c.responsible || c.name),
      mes: monthName(month),
      quantidade: count,
      link: link.data.url,
      prazo: deadlineLabel(addBusinessDays(new Date(), reminder ? 1 : 2)),
    });
  }, [client.data, month, link.data, count, reminder]);
  const [message, setMessage] = useState("");
  useEffect(() => setMessage(filled), [filled]);
  const [testTo, setTestTo] = useState("");

  const c = client.data?.client;
  const phone = c?.whatsapp || c?.phone || null;
  const waNumber = whatsappNumber(phone);
  const ready = !!link.data && !!message.trim();

  const log = async (channel: "email" | "whatsapp", recipient: string | null) => {
    const { error } = await supabase.rpc("log_approval_send", {
      _client_id: clientId,
      _month: month!,
      _link_id: link.data!.id,
      _channel: channel,
      _recipient: recipient,
      _message: message,
      _kind: reminder ? "reminder" : "send",
    });
    if (error) toast.error(`Enviado, mas não consegui registrar: ${error.message}`);
    void qc.invalidateQueries({ queryKey: ["approval-metrics", clientId] });
    void qc.invalidateQueries({ queryKey: ["approval-waiting"] });
    void qc.invalidateQueries({ queryKey: ["month-links", clientId] });
  };

  const email = useMutation({
    mutationFn: async () => {
      const res = await fetch("/api/approval/send-email", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${session?.access_token ?? ""}` },
        body: JSON.stringify({
          clientId,
          link: link.data!.url,
          message,
          subject: reminder
            ? `Lembrete: conteúdos de ${monthName(month!)} aguardando sua aprovação 💜✨`
            : `Conteúdos de ${monthName(month!)} prontos para sua aprovação 💜✨`,
          to: isAdmin && testTo.trim() ? testTo.trim() : undefined,
        }),
      });
      const body = (await res.json().catch(() => ({}))) as { error?: string; to?: string };
      if (!res.ok) throw new Error(body.error || "Não foi possível enviar o e-mail.");
      return body.to ?? "";
    },
    onSuccess: async (to) => {
      await log("email", to);
      toast.success(`E-mail enviado para ${to} 💜`);
      onClose();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const openWhatsapp = () => {
    window.open(whatsappUrl(phone, message), "_blank", "noopener,noreferrer");
    void log("whatsapp", waNumber).then(() => toast.success("Envio pelo WhatsApp registrado"));
    onClose();
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{reminder ? "Lembrar o cliente" : "Enviar para o cliente"}</DialogTitle>
          <DialogDescription>
            {c?.name ?? "Cliente"} recebe o link “Conteúdos do mês”, sem senha, válido por 7 dias.
          </DialogDescription>
        </DialogHeader>
        {months.isLoading || client.isLoading ? (
          <div className="flex items-center gap-2 py-6 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Carregando…
          </div>
        ) : !months.data?.length ? (
          <p className="py-4 text-sm text-muted-foreground">Nenhum post em Aprovação do cliente para esta conta.</p>
        ) : (
          <div className="space-y-4">
            {months.data.length > 1 && (
              <div className="space-y-1.5">
                <Label htmlFor="send-month">Mês</Label>
                <select
                  id="send-month"
                  className="min-h-11 w-full rounded-md border bg-card px-3 text-sm"
                  value={month ?? ""}
                  onChange={(e) => setMonth(e.target.value)}
                >
                  {months.data.map((m) => (
                    <option key={m.month} value={m.month}>
                      {monthName(m.month).replace(/^./, (x) => x.toUpperCase())} · {m.count} post{m.count === 1 ? "" : "s"}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <p className="rounded-md bg-muted/50 px-3 py-2 text-sm">
              <strong>{count}</strong> post{count === 1 ? "" : "s"} de {month ? monthName(month) : "—"} aguardando aprovação.
            </p>
            <div className="space-y-1.5">
              <Label htmlFor="send-message">Mensagem</Label>
              {link.isLoading ? (
                <div className="flex items-center gap-2 text-sm text-muted-foreground">
                  <Loader2 className="h-4 w-4 animate-spin" /> Gerando o link…
                </div>
              ) : link.error ? (
                <p className="text-sm text-destructive">{(link.error as Error).message}</p>
              ) : (
                <Textarea id="send-message" rows={7} value={message} onChange={(e) => setMessage(e.target.value)} />
              )}
            </div>
            {isAdmin && (
              <div className="space-y-1.5">
                <Label htmlFor="send-test">Enviar e-mail para outro endereço (teste, só administrador)</Label>
                <Input id="send-test" type="email" placeholder={c?.email ?? "e-mail"} value={testTo} onChange={(e) => setTestTo(e.target.value)} />
              </div>
            )}
            <div className="grid gap-2 sm:grid-cols-2">
              <Button
                className="min-h-11"
                variant="outline"
                disabled={!ready || email.isPending || (!c?.email && !(isAdmin && testTo.trim()))}
                onClick={() => email.mutate()}
              >
                {email.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Mail className="mr-2 h-4 w-4" />}
                Enviar por e-mail
              </Button>
              <Button className="min-h-11 bg-[#25D366] text-white hover:bg-[#1ebe5a]" disabled={!ready} onClick={openWhatsapp}>
                <MessageCircle className="mr-2 h-4 w-4" />
                Enviar pelo WhatsApp
              </Button>
            </div>
            <div className="space-y-0.5 text-xs text-muted-foreground">
              <p>E-mail: {c?.email || "sem e-mail no cadastro"}</p>
              <p>WhatsApp: {waNumber ? `+${waNumber}` : "sem número no cadastro (o WhatsApp abre para você escolher o contato)"}</p>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
