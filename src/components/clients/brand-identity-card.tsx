import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ImagePlus } from "lucide-react";
import { toast } from "sonner";

import { supabase } from "@/integrations/supabase/client";
import { ClientLogo } from "@/components/clients/client-logo";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

const KEYS = ["identity_colors", "identity_fonts", "identity_references"] as const;

/** Identidade visual (aba Estratégia): cores, fontes, logo e referências. */
export function BrandIdentityCard({
  clientId,
  clientName,
  logoPath,
  canEdit,
}: {
  clientId: string;
  clientName: string;
  logoPath: string | null;
  canEdit: boolean;
}) {
  const qc = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);
  const [form, setForm] = useState<Record<string, string>>({});
  const [dirty, setDirty] = useState(false);
  const [uploading, setUploading] = useState(false);
  const q = useQuery({
    queryKey: ["client-strategy", clientId],
    queryFn: async () => {
      const { data, error } = await supabase.from("client_strategies").select("fields").eq("client_id", clientId).maybeSingle();
      if (error) throw error;
      return (data?.fields ?? {}) as Record<string, string>;
    },
  });
  useEffect(() => {
    if (q.data && !dirty) setForm(Object.fromEntries(KEYS.map((k) => [k, q.data[k] ?? ""])));
  }, [q.data, dirty]);

  const save = useMutation({
    mutationFn: async () => {
      const current = await supabase.from("client_strategies").select("fields").eq("client_id", clientId).maybeSingle();
      if (current.error) throw current.error;
      const fields = { ...((current.data?.fields ?? {}) as Record<string, string>), ...form };
      const { error } = await supabase
        .from("client_strategies")
        .upsert({ client_id: clientId, fields, updated_at: new Date().toISOString() }, { onConflict: "client_id" });
      if (error) throw error;
    },
    onSuccess: () => {
      setDirty(false);
      void qc.invalidateQueries({ queryKey: ["client-strategy", clientId] });
      void qc.invalidateQueries({ queryKey: ["client-onboarding-checklist", clientId] });
      toast.success("Identidade visual salva");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  async function upload(file: File) {
    setUploading(true);
    try {
      const path = `${crypto.randomUUID()}.${file.name.split(".").pop()}`;
      const up = await supabase.storage.from("client-logos").upload(path, file, { cacheControl: "3600", upsert: false });
      if (up.error) throw up.error;
      const { error } = await supabase.from("clients").update({ logo_url: path }).eq("id", clientId);
      if (error) throw error;
      for (const k of ["clients", "management-clients", "client-onboarding-checklist"]) void qc.invalidateQueries({ queryKey: [k] });
      toast.success("Logo atualizada");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setUploading(false);
    }
  }

  const colors = (form.identity_colors ?? "").match(/#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b/g) ?? [];
  const set = (k: string, v: string) => {
    setForm((f) => ({ ...f, [k]: v }));
    setDirty(true);
  };

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-2">
        <div>
          <CardTitle className="text-base">Identidade visual</CardTitle>
          <CardDescription>Cores, fontes, logo e referências que a equipe usa na produção.</CardDescription>
        </div>
        {canEdit && (
          <Button size="sm" disabled={!dirty || save.isPending} onClick={() => save.mutate()}>
            Salvar identidade
          </Button>
        )}
      </CardHeader>
      <CardContent className="grid gap-4 md:grid-cols-[auto_1fr]">
        <div className="flex flex-col items-center gap-2">
          <ClientLogo path={logoPath} name={clientName} className="h-20 w-20" />
          {canEdit && (
            <>
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => e.target.files?.[0] && void upload(e.target.files[0])}
              />
              <Button size="sm" variant="outline" className="gap-1.5" disabled={uploading} onClick={() => fileRef.current?.click()}>
                <ImagePlus className="h-3.5 w-3.5" /> {logoPath ? "Trocar logo" : "Enviar logo"}
              </Button>
            </>
          )}
        </div>
        <div className="grid gap-3">
          <div className="grid gap-1.5">
            <Label htmlFor="id-colors">Cores</Label>
            <Input
              id="id-colors"
              placeholder="#6B3FA0 roxo, #F4E9FF lilás…"
              disabled={!canEdit}
              value={form.identity_colors ?? ""}
              onChange={(e) => set("identity_colors", e.target.value)}
            />
            {colors.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {colors.map((c, i) => (
                  <span key={i} className="flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs">
                    <span className="h-3 w-3 rounded-full border" style={{ background: c }} /> {c}
                  </span>
                ))}
              </div>
            )}
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="id-fonts">Fontes</Label>
            <Input
              id="id-fonts"
              placeholder="Ex.: Playfair Display (títulos), Montserrat (textos)"
              disabled={!canEdit}
              value={form.identity_fonts ?? ""}
              onChange={(e) => set("identity_fonts", e.target.value)}
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="id-refs">Referências visuais</Label>
            <Textarea
              id="id-refs"
              rows={3}
              placeholder="Perfis, links de Pinterest, o que gosta e o que não gosta…"
              disabled={!canEdit}
              value={form.identity_references ?? ""}
              onChange={(e) => set("identity_references", e.target.value)}
            />
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
