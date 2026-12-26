import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Loader2, MessageCircle } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { WA_TEMPLATES } from "@/lib/whatsapp-templates";

/** Convida o cliente a marcar a reunião de acompanhamento pelo WhatsApp do RSM (com o link de agendamento). */
export function MeetingInviteButton({ clientId, clientName, size = "sm" }: { clientId: string; clientName: string; size?: "sm" | "default" }) {
  const { session } = useAuth();
  const [open, setOpen] = useState(false);
  const [deadline, setDeadline] = useState("sexta-feira");
  const send = useMutation({
    mutationFn: async () => {
      const r = await fetch("/api/whatsapp/meeting-invite", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${session?.access_token ?? ""}` },
        body: JSON.stringify({ clientId, deadline }),
      });
      const b = (await r.json().catch(() => ({}))) as { error?: string };
      if (!r.ok) throw new Error(b.error || "Não foi possível enviar o convite.");
    },
    onSuccess: () => {
      toast.success(`Convite enviado para ${clientName} 💜`);
      setOpen(false);
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const preview = WA_TEMPLATES.rsm_reuniao_convite.body
    .replace("{{1}}", "…")
    .replace("{{2}}", "[link de agendamento]")
    .replace("{{3}}", deadline || "…");
  return (
    <>
      <Button size={size} variant="outline" onClick={() => setOpen(true)}>
        <MessageCircle className="mr-2 h-4 w-4" /> Convidar pelo WhatsApp
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Convidar para a reunião de acompanhamento</DialogTitle>
            <DialogDescription>Sai pelo WhatsApp do RSM para o número da ficha de {clientName}.</DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="wa-deadline">Marcar até</Label>
            <Input id="wa-deadline" value={deadline} maxLength={40} onChange={(e) => setDeadline(e.target.value)} placeholder="sexta-feira" />
          </div>
          <p className="rounded-md bg-muted/60 p-3 text-sm">{preview}</p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>Cancelar</Button>
            <Button onClick={() => send.mutate()} disabled={send.isPending || !deadline.trim()}>
              {send.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Enviar convite
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
