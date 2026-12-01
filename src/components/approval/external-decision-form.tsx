import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { invalidateReviews } from "./review-dialog";
import type { Post } from "@/lib/posts";

const SOURCES = ["WhatsApp", "E-mail", "Reunião", "Outro"] as const;

/** Equipe registra uma decisão que o cliente deu por fora (Lote 8). Canal = equipe. */
export function ExternalDecisionForm({ post }: { post: Post }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [decision, setDecision] = useState<"approved" | "changes_requested">("approved");
  const [source, setSource] = useState<(typeof SOURCES)[number]>("WhatsApp");
  const [note, setNote] = useState("");
  const [feedback, setFeedback] = useState("");

  const save = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc("record_external_decision", {
        _post_id: post.id,
        _decision: decision,
        _source: source,
        _note: note.trim() || undefined,
        _feedback: decision === "changes_requested" ? feedback.trim() : undefined,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success(decision === "approved" ? "Aprovação registrada" : "Pedido de ajuste registrado");
      setOpen(false);
      invalidateReviews(qc);
      void qc.invalidateQueries({ queryKey: ["post-review-history", post.id] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (!open) {
    return (
      <Button variant="outline" className="min-h-11 w-full sm:w-auto" onClick={() => setOpen(true)}>
        Registrar aprovação recebida por fora
      </Button>
    );
  }
  return (
    <section className="space-y-3 rounded-lg border p-4" aria-label="Registrar decisão recebida por fora">
      <p className="text-sm font-medium">Registrar decisão recebida por fora</p>
      <div className="grid grid-cols-2 gap-2">
        {(["approved", "changes_requested"] as const).map((d) => (
          <Button
            key={d}
            type="button"
            variant={decision === d ? "default" : "outline"}
            className="min-h-11"
            aria-pressed={decision === d}
            onClick={() => setDecision(d)}
          >
            {d === "approved" ? "Aprovou" : "Pediu ajuste"}
          </Button>
        ))}
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="ext-source">Por onde chegou</Label>
        <select
          id="ext-source"
          className="min-h-11 w-full rounded-md border bg-card px-3 text-sm"
          value={source}
          onChange={(e) => setSource(e.target.value as (typeof SOURCES)[number])}
        >
          {SOURCES.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
      </div>
      {decision === "changes_requested" && (
        <div className="space-y-1.5">
          <Label htmlFor="ext-feedback">Ajuste pedido pelo cliente</Label>
          <Textarea id="ext-feedback" rows={3} value={feedback} onChange={(e) => setFeedback(e.target.value)} />
        </div>
      )}
      <div className="space-y-1.5">
        <Label htmlFor="ext-note">Observação (opcional)</Label>
        <Textarea
          id="ext-note"
          rows={2}
          placeholder="Ex.: aprovou por áudio no WhatsApp às 14h"
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
      </div>
      <div className="flex justify-end gap-2">
        <Button variant="ghost" className="min-h-11" onClick={() => setOpen(false)} disabled={save.isPending}>
          Cancelar
        </Button>
        <Button
          className="min-h-11"
          disabled={save.isPending || (decision === "changes_requested" && feedback.trim().length < 3)}
          onClick={() => save.mutate()}
        >
          Registrar
        </Button>
      </div>
    </section>
  );
}
