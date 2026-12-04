import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Mail, MessageCircle, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { supabase } from "@/integrations/supabase/client";
import { whatsappUrl } from "@/lib/approval-message";
import { CONTACT_ROLES, useClientContacts, type ClientContact } from "@/hooks/use-client-lifecycle";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

type Draft = { id?: string; role: ClientContact["role"]; name: string; whatsapp: string; email: string; notes: string };
const blank: Draft = { role: "decision", name: "", whatsapp: "", email: "", notes: "" };

/** Aba Contatos: decisor, aprovadores, financeiro, com WhatsApp e e-mail. */
export function ClientContactsTab({
  clientId,
  canEdit,
  fallback,
}: {
  clientId: string;
  canEdit: boolean;
  fallback: { responsible: string | null; email: string | null; whatsapp: string | null; phone: string | null };
}) {
  const qc = useQueryClient();
  const contacts = useClientContacts(clientId);
  const [draft, setDraft] = useState<Draft | null>(null);
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["client-contacts", clientId] });
    void qc.invalidateQueries({ queryKey: ["client-onboarding-checklist", clientId] });
  };

  const save = useMutation({
    mutationFn: async (d: Draft) => {
      if (d.name.trim().length < 2) throw new Error("Informe o nome.");
      const row = {
        role: d.role,
        name: d.name.trim(),
        whatsapp: d.whatsapp.trim() || null,
        email: d.email.trim() || null,
        notes: d.notes.trim(),
      };
      const res = d.id
        ? await supabase.from("client_contacts").update(row).eq("id", d.id)
        : await supabase.from("client_contacts").insert({ ...row, client_id: clientId });
      if (res.error) throw res.error;
    },
    onSuccess: () => {
      refresh();
      setDraft(null);
      toast.success("Contato salvo");
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("client_contacts").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: refresh,
    onError: (e: Error) => toast.error(e.message),
  });

  const list = contacts.data ?? [];
  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-2">
        <div>
          <CardTitle className="text-base">Contatos</CardTitle>
          <CardDescription>Quem decide, quem aprova e quem cuida do financeiro.</CardDescription>
        </div>
        {canEdit && (
          <Button size="sm" className="gap-1.5" onClick={() => setDraft(blank)}>
            <Plus className="h-3.5 w-3.5" /> Adicionar contato
          </Button>
        )}
      </CardHeader>
      <CardContent className="grid gap-4">
        {(Object.keys(CONTACT_ROLES) as ClientContact["role"][]).map((role) => {
          const rows = list.filter((c) => c.role === role);
          if (!rows.length && role === "other") return null;
          return (
            <section key={role}>
              <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                {CONTACT_ROLES[role]}
                {role === "approver" ? "es" : ""}
              </h4>
              {rows.length === 0 ? (
                <p className="rounded-lg border border-dashed p-3 text-sm text-muted-foreground">
                  {role === "decision" && fallback.responsible
                    ? `Sem contato cadastrado. Responsável no cadastro: ${fallback.responsible}.`
                    : "Ninguém cadastrado."}
                </p>
              ) : (
                <ul className="grid gap-2 md:grid-cols-2">
                  {rows.map((c) => (
                    <li key={c.id} className="flex items-start justify-between gap-2 rounded-lg border p-3 text-sm">
                      <div className="min-w-0">
                        <p className="font-medium">{c.name}</p>
                        {c.whatsapp && <p className="text-muted-foreground">{c.whatsapp}</p>}
                        {c.email && <p className="truncate text-muted-foreground">{c.email}</p>}
                        {c.notes && <p className="mt-1 text-xs text-muted-foreground">{c.notes}</p>}
                      </div>
                      <div className="flex shrink-0 gap-1">
                        {c.whatsapp && (
                          <Button asChild size="icon" variant="ghost" className="h-8 w-8" aria-label="WhatsApp">
                            <a href={whatsappUrl(c.whatsapp, "")} target="_blank" rel="noreferrer">
                              <MessageCircle className="h-4 w-4" />
                            </a>
                          </Button>
                        )}
                        {c.email && (
                          <Button asChild size="icon" variant="ghost" className="h-8 w-8" aria-label="E-mail">
                            <a href={`mailto:${c.email}`}>
                              <Mail className="h-4 w-4" />
                            </a>
                          </Button>
                        )}
                        {canEdit && (
                          <>
                            <Button
                              size="icon"
                              variant="ghost"
                              className="h-8 w-8"
                              aria-label="Editar"
                              onClick={() =>
                                setDraft({ id: c.id, role: c.role, name: c.name, whatsapp: c.whatsapp ?? "", email: c.email ?? "", notes: c.notes })
                              }
                            >
                              <Pencil className="h-4 w-4" />
                            </Button>
                            <Button
                              size="icon"
                              variant="ghost"
                              className="h-8 w-8"
                              aria-label="Remover"
                              onClick={() => remove.mutate(c.id)}
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          );
        })}
      </CardContent>
      <Dialog open={!!draft} onOpenChange={(o) => !o && setDraft(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{draft?.id ? "Editar contato" : "Novo contato"}</DialogTitle>
          </DialogHeader>
          {draft && <ContactFields draft={draft} onChange={setDraft} />}
          <DialogFooter>
            <Button variant="outline" onClick={() => setDraft(null)}>
              Cancelar
            </Button>
            <Button disabled={save.isPending} onClick={() => draft && save.mutate(draft)}>
              Salvar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}

export function ContactFields({ draft, onChange, hideRole }: { draft: Draft; onChange: (d: Draft) => void; hideRole?: boolean }) {
  const set = (k: keyof Draft, v: string) => onChange({ ...draft, [k]: v });
  return (
    <div className="grid gap-3">
      <div className={hideRole ? "hidden" : "grid gap-1.5"}>
        <Label>Papel</Label>
        <Select value={draft.role} onValueChange={(v) => set("role", v)}>
          <SelectTrigger aria-label="Papel">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {Object.entries(CONTACT_ROLES).map(([k, v]) => (
              <SelectItem key={k} value={k}>
                {v}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="ct-name">Nome</Label>
        <Input id="ct-name" value={draft.name} maxLength={100} onChange={(e) => set("name", e.target.value)} />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="grid gap-1.5">
          <Label htmlFor="ct-wa">WhatsApp</Label>
          <Input id="ct-wa" value={draft.whatsapp} maxLength={30} onChange={(e) => set("whatsapp", e.target.value)} />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="ct-mail">E-mail</Label>
          <Input id="ct-mail" type="email" value={draft.email} maxLength={160} onChange={(e) => set("email", e.target.value)} />
        </div>
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="ct-notes">Observação</Label>
        <Textarea id="ct-notes" rows={2} maxLength={300} value={draft.notes} onChange={(e) => set("notes", e.target.value)} />
      </div>
    </div>
  );
}

export type { Draft as ContactDraft };
