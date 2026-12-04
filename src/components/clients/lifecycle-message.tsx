import { useEffect, useState } from "react";
import { Mail, MessageCircle } from "lucide-react";
import { toast } from "sonner";

import { supabase } from "@/integrations/supabase/client";
import { whatsappUrl } from "@/lib/approval-message";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

/** Mensagem editável para o cliente (boas-vindas ou despedida), por e-mail ou WhatsApp. */
export function LifecycleMessageDialog({
  open,
  onOpenChange,
  kind,
  clientId,
  initialText,
  email,
  phone,
  onSent,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  kind: "welcome" | "farewell";
  clientId: string;
  initialText: string;
  email: string | null;
  phone: string | null;
  onSent: () => void;
}) {
  const [text, setText] = useState(initialText);
  const [to, setTo] = useState(email ?? "");
  const [sending, setSending] = useState(false);
  useEffect(() => {
    if (open) {
      setText(initialText);
      setTo(email ?? "");
    }
  }, [open, initialText, email]);

  const sendEmail = async () => {
    setSending(true);
    try {
      const { data } = await supabase.auth.getSession();
      const res = await fetch("/api/clients/send-message", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session?.access_token ?? ""}` },
        body: JSON.stringify({ clientId, kind, message: text, to }),
      });
      const r = (await res.json().catch(() => ({}))) as { error?: string; to?: string };
      if (!res.ok) throw new Error(r.error ?? "Não foi possível enviar.");
      toast.success(`E-mail enviado para ${r.to}`);
      onSent();
      onOpenChange(false);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setSending(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{kind === "welcome" ? "Mensagem de boas-vindas" : "Mensagem de despedida"}</DialogTitle>
          <DialogDescription>Edite à vontade antes de enviar. Ao enviar, o item do checklist é marcado.</DialogDescription>
        </DialogHeader>
        <Textarea rows={8} value={text} onChange={(e) => setText(e.target.value)} />
        <div className="space-y-1.5">
          <Label>E-mail do cliente</Label>
          <Input value={to} onChange={(e) => setTo(e.target.value)} placeholder="cliente@email.com" />
        </div>
        <DialogFooter className="gap-2 sm:gap-2">
          <Button
            variant="outline"
            className="gap-1.5"
            onClick={() => {
              window.open(whatsappUrl(phone, text), "_blank", "noopener");
              onSent();
              onOpenChange(false);
            }}
          >
            <MessageCircle className="h-4 w-4 text-emerald-600" /> Abrir no WhatsApp
          </Button>
          <Button className="gap-1.5" disabled={sending || !to.trim()} onClick={() => void sendEmail()}>
            <Mail className="h-4 w-4" /> {sending ? "Enviando..." : "Enviar por e-mail"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
