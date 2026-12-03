import { useEffect, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Loader2, Mail, MessageCircle } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { greetingName, whatsappNumber, whatsappUrl } from "@/lib/approval-message";
import { DEFAULT_REPORT_MESSAGE, fillReportMessage, highlightLine, reportMonthLabel, type ClientReport } from "@/lib/client-report";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

/** "Enviar para o cliente" do relatório (Lote 12): e-mail (Resend) ou WhatsApp (wa.me), com a mensagem editável. */
export function SendReportDialog({
  report,
  link,
  onClose,
  onSent,
}: {
  report: ClientReport;
  link: string;
  onClose: () => void;
  onSent: () => void;
}) {
  const { hasRole, session } = useAuth();
  const isAdmin = hasRole("administrator");
  const info = useQuery({
    queryKey: ["report-send-info", report.client_id],
    queryFn: async () => {
      const [{ data: c, error }, { data: st }] = await Promise.all([
        supabase.from("clients").select("id, name, responsible, email, whatsapp, phone").eq("id", report.client_id).single(),
        supabase.from("client_portal_settings").select("report_message").eq("client_id", report.client_id).maybeSingle(),
      ]);
      if (error) throw error;
      return { client: c, template: st?.report_message ?? null };
    },
  });
  const [highlight, setHighlight] = useState(highlightLine(report.data));
  const [message, setMessage] = useState("");
  const [saveDefault, setSaveDefault] = useState(false);
  const [to, setTo] = useState("");
  useEffect(() => {
    if (!info.data) return;
    const c = info.data.client;
    setMessage(
      fillReportMessage(info.data.template, {
        nome: greetingName(c.responsible || c.name),
        mes: reportMonthLabel(report.report_month, false),
        destaque: highlight,
        link,
      }),
    );
    // A mensagem é montada uma vez; depois disso o texto é da Rafa.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [info.data]);

  /** Guarda a mensagem como modelo do cliente (troca link, nome e destaque pelos campos). */
  const persistTemplate = async () => {
    if (!saveDefault || !info.data) return;
    const c = info.data.client;
    const template = message
      .replace(link, "{link}")
      .replace(highlight, "{destaque}")
      .replace(greetingName(c.responsible || c.name), "{nome}")
      .replace(reportMonthLabel(report.report_month, false), "{mes}");
    await supabase.from("client_portal_settings").upsert({ client_id: report.client_id, report_message: template }, { onConflict: "client_id" });
  };

  const email = useMutation({
    mutationFn: async () => {
      const res = await fetch("/api/reports/send-email", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${session?.access_token ?? ""}` },
        body: JSON.stringify({ reportId: report.id, message, link, to: isAdmin && to.trim() ? to.trim() : undefined }),
      });
      const body = (await res.json().catch(() => ({}))) as { error?: string; to?: string };
      if (!res.ok) throw new Error(body.error || "Não foi possível enviar o e-mail.");
      const { error } = await supabase.rpc("log_client_report_sent", { _id: report.id, _channel: "email" });
      if (error) throw error;
      await persistTemplate();
      return body.to;
    },
    onSuccess: (dest) => {
      toast.success(`Relatório enviado para ${dest}`);
      onSent();
      onClose();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const whatsapp = async () => {
    const c = info.data?.client;
    window.open(whatsappUrl(c?.whatsapp || c?.phone, message), "_blank", "noopener");
    const { error } = await supabase.rpc("log_client_report_sent", { _id: report.id, _channel: "whatsapp" });
    if (error) return toast.error(error.message);
    await persistTemplate();
    toast.success("Envio pelo WhatsApp registrado");
    onSent();
    onClose();
  };

  const c = info.data?.client;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Enviar relatório de {reportMonthLabel(report.report_month, false)}</DialogTitle>
          <DialogDescription>Revise a mensagem. O envio e a abertura do link ficam registrados.</DialogDescription>
        </DialogHeader>
        {info.isLoading ? (
          <Loader2 className="mx-auto my-6 h-5 w-5 animate-spin" />
        ) : (
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="destaque">Destaque em 1 linha</Label>
              <Input
                id="destaque"
                value={highlight}
                onChange={(e) => {
                  const v = e.target.value;
                  setMessage((m) => m.replace(highlight, v));
                  setHighlight(v);
                }}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="mensagem">Mensagem</Label>
              <Textarea id="mensagem" rows={8} value={message} onChange={(e) => setMessage(e.target.value)} />
              <div className="flex items-center gap-2 pt-1">
                <Checkbox id="padrao" checked={saveDefault} onCheckedChange={(v) => setSaveDefault(v === true)} />
                <Label htmlFor="padrao" className="text-sm font-normal">
                  Usar este texto como padrão para {c?.name ?? "este cliente"}
                </Label>
              </div>
              {!info.data?.template && (
                <button
                  type="button"
                  className="text-xs text-muted-foreground underline"
                  onClick={() =>
                    setMessage(
                      fillReportMessage(DEFAULT_REPORT_MESSAGE, {
                        nome: greetingName(c?.responsible || c?.name),
                        mes: reportMonthLabel(report.report_month, false),
                        destaque: highlight,
                        link,
                      }),
                    )
                  }
                >
                  Voltar ao texto padrão
                </button>
              )}
            </div>
            {isAdmin && (
              <div className="space-y-1.5">
                <Label htmlFor="para">Outro e-mail (opcional, teste)</Label>
                <Input id="para" type="email" placeholder={c?.email ?? "e-mail do cadastro"} value={to} onChange={(e) => setTo(e.target.value)} />
              </div>
            )}
            <div className="grid gap-2 sm:grid-cols-2">
              <Button className="min-h-11" onClick={() => email.mutate()} disabled={email.isPending || !message.includes(link) || (!c?.email && !to.trim())}>
                {email.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Mail className="mr-2 h-4 w-4" />}
                Enviar por e-mail
              </Button>
              <Button variant="outline" className="min-h-11" onClick={() => void whatsapp()} disabled={!message.includes(link)}>
                <MessageCircle className="mr-2 h-4 w-4" /> Abrir no WhatsApp
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              {c?.email ? `E-mail: ${c.email}` : "Cliente sem e-mail no cadastro."} ·{" "}
              {whatsappNumber(c?.whatsapp || c?.phone) ? `WhatsApp: ${c?.whatsapp || c?.phone}` : "Sem WhatsApp no cadastro (o WhatsApp abre para escolher o contato)."}
              {!message.includes(link) && " · A mensagem precisa ter o link do relatório."}
            </p>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
