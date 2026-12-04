import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Circle, PartyPopper, Send } from "lucide-react";
import { toast } from "sonner";

import { supabase } from "@/integrations/supabase/client";
import {
  onboardingDone,
  useLifecycleSettings,
  useOnboardingState,
  useSaveOnboarding,
} from "@/hooks/use-client-lifecycle";
import { DEFAULT_WELCOME, fillLifecycleMessage, ONBOARDING_ITEMS } from "@/lib/client-lifecycle";
import { LifecycleMessageDialog } from "@/components/clients/lifecycle-message";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { cn } from "@/lib/utils";

/** Checklist "Onboarding" do cliente novo. Fica na ficha até tudo estar concluído. */
export function OnboardingChecklistCard({
  client,
}: {
  client: { id: string; name: string; responsible: string | null; email: string | null; whatsapp: string | null; phone: string | null };
}) {
  const qc = useQueryClient();
  const state = useOnboardingState(client.id);
  const save = useSaveOnboarding(client.id);
  const settings = useLifecycleSettings();
  const [welcomeOpen, setWelcomeOpen] = useState(false);
  const s = state.data;
  const done = ONBOARDING_ITEMS.filter((i) => onboardingDone(s, i.key)).length;
  const all = done === ONBOARDING_ITEMS.length;

  const finish = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("clients").update({ onboarding_open: false }).eq("id", client.id);
      if (error) throw error;
      await save.mutateAsync({ completed_at: new Date().toISOString() });
    },
    onSuccess: () => {
      for (const k of ["clients", "management-clients"]) void qc.invalidateQueries({ queryKey: [k] });
      toast.success("Onboarding concluído 💜");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const toggle = (key: string, value: boolean) => save.mutate({ items: { ...(s?.manual ?? {}), [key]: value } });

  return (
    <Card className="border-violet-500/30">
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-2 pb-2">
        <div>
          <CardTitle className="text-base">Onboarding</CardTitle>
          <CardDescription>
            {done} de {ONBOARDING_ITEMS.length} concluídos. Itens com ✓ automático marcam sozinhos.
          </CardDescription>
        </div>
        <div className="flex gap-2">
          <Button size="sm" variant="outline" className="gap-1.5" onClick={() => setWelcomeOpen(true)}>
            <Send className="h-3.5 w-3.5" /> Boas-vindas
          </Button>
          {all && (
            <Button size="sm" className="gap-1.5" disabled={finish.isPending} onClick={() => finish.mutate()}>
              <PartyPopper className="h-3.5 w-3.5" /> Concluir onboarding
            </Button>
          )}
        </div>
      </CardHeader>
      <CardContent>
        <div className="mb-3 h-1.5 overflow-hidden rounded-full bg-muted">
          <div className="h-full rounded-full bg-violet-500 transition-all" style={{ width: `${(done / ONBOARDING_ITEMS.length) * 100}%` }} />
        </div>
        <ul className="grid gap-2 sm:grid-cols-2">
          {ONBOARDING_ITEMS.map((item) => {
            const ok = onboardingDone(s, item.key);
            const auto = !!s?.auto[item.key];
            const manualOnly = item.key === "contract" || item.key === "approver";
            return (
              <li key={item.key} className={cn("flex items-start gap-2 rounded-lg border p-2.5 text-sm", ok && "bg-muted/40")}>
                {auto && !manualOnly ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-label="Conferido automaticamente" />
                ) : manualOnly || !auto ? (
                  <Checkbox
                    className="mt-0.5"
                    checked={ok}
                    disabled={item.key === "approver" && !s?.auto.approver_registered}
                    onCheckedChange={(v) => toggle(item.key, !!v)}
                    aria-label={item.label}
                  />
                ) : (
                  <Circle className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                )}
                <span>
                  <span className={cn("font-medium", ok && "text-muted-foreground line-through")}>{item.label}</span>
                  <span className="block text-xs text-muted-foreground">{item.hint}</span>
                </span>
              </li>
            );
          })}
        </ul>
      </CardContent>
      <LifecycleMessageDialog
        open={welcomeOpen}
        onOpenChange={setWelcomeOpen}
        kind="welcome"
        clientId={client.id}
        email={client.email}
        phone={client.whatsapp || client.phone}
        initialText={fillLifecycleMessage(settings.data?.welcome_message ?? DEFAULT_WELCOME, {
          nome: client.responsible || client.name,
          link: `${typeof window !== "undefined" ? window.location.origin : "https://app.rsmmarketing.com.br"}/portal`,
        })}
        onSent={() => save.mutate({ welcome_sent_at: new Date().toISOString() })}
      />
    </Card>
  );
}
