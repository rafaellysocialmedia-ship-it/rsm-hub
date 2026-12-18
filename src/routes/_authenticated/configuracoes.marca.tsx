import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, ImageUp, Loader2, Lock, Palette, RotateCcw, Save, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { useBrandFont } from "@/hooks/use-brand";
import { BrandPreviews } from "@/components/brand/brand-previews";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  BRAND_FONTS,
  DEFAULT_BRAND,
  DEFAULT_LOGO_DARK,
  DEFAULT_LOGO_LIGHT,
  cleanDomain,
  contrastIssues,
  normalizeBrand,
  type Brand,
  type BrandSettings,
} from "@/lib/brand";

export const Route = createFileRoute("/_authenticated/configuracoes/marca")({
  head: () => ({ meta: [{ title: "Marca · Configurações · RSM Gestão de Marketing" }] }),
  component: BrandPage,
});

const DEFAULT_SETTINGS: BrandSettings = {
  ...DEFAULT_BRAND,
  email_from_name: "RSM Marketing",
  email_from_address: "contato@rsmmarketing.com.br",
  email_reply_to: "rafaellysocialmedia@gmail.com",
};

type FileField = "logo_light_url" | "logo_dark_url" | "favicon_url";

function BrandPage() {
  const { hasRole, loading } = useAuth();
  if (loading) return null;
  if (!hasRole("administrator")) {
    return (
      <div className="mx-auto max-w-md px-6 py-16 text-center">
        <Lock className="mx-auto h-8 w-8 text-muted-foreground" aria-hidden />
        <h1 className="mt-3 text-lg font-semibold">Só administradores</h1>
        <p className="mt-1 text-sm text-muted-foreground">A marca da agência é configurada pela administração.</p>
      </div>
    );
  }
  return <BrandEditor />;
}

function BrandEditor() {
  const qc = useQueryClient();
  const saved = useQuery({
    queryKey: ["agency-brand-settings"],
    queryFn: async () => {
      const { data, error } = await supabase.from("agency_brand").select("*").eq("id", 1).maybeSingle();
      if (error) throw error;
      return data;
    },
  });
  const [form, setForm] = useState<BrandSettings>(DEFAULT_SETTINGS);
  useEffect(() => {
    if (saved.data) {
      setForm({
        ...normalizeBrand(saved.data as Partial<Brand>),
        email_from_name: saved.data.email_from_name,
        email_from_address: saved.data.email_from_address,
        email_reply_to: saved.data.email_reply_to,
      });
    }
  }, [saved.data]);

  const set = <K extends keyof BrandSettings>(k: K, v: BrandSettings[K]) => setForm((f) => ({ ...f, [k]: v }));
  const preview = useMemo(() => normalizeBrand(form), [form]);
  useBrandFont(preview.font_family);
  const issues = contrastIssues(preview);
  const domain = cleanDomain(form.portal_domain);
  const emailOk = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(form.email_from_address.trim());
  const replyOk = !form.email_reply_to?.trim() || /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(form.email_reply_to.trim());
  const colorsOk = [form.color_base, form.color_accent].every((c) => /^#[0-9a-f]{6}$/i.test(c));
  const dirty = !!saved.data && JSON.stringify(form) !== JSON.stringify({
    ...normalizeBrand(saved.data as Partial<Brand>),
    email_from_name: saved.data.email_from_name,
    email_from_address: saved.data.email_from_address,
    email_reply_to: saved.data.email_reply_to,
  });

  const save = useMutation({
    mutationFn: async () => {
      const payload = {
        agency_name: form.agency_name.trim() || DEFAULT_BRAND.agency_name,
        logo_light_url: form.logo_light_url || null,
        logo_dark_url: form.logo_dark_url || null,
        favicon_url: form.favicon_url || null,
        color_base: form.color_base.toUpperCase(),
        color_accent: form.color_accent.toUpperCase(),
        font_family: form.font_family,
        email_signature: form.email_signature?.trim() || null,
        whatsapp_support: form.whatsapp_support?.trim() || null,
        email_from_name: form.email_from_name.trim() || DEFAULT_SETTINGS.email_from_name,
        email_from_address: form.email_from_address.trim(),
        email_reply_to: form.email_reply_to?.trim() || null,
        portal_domain: domain || null,
        portal_domain_active: !!domain && form.portal_domain_active,
      };
      const { error } = await supabase.from("agency_brand").update(payload).eq("id", 1);
      if (error) throw error;
    },
    onSuccess: async () => {
      try {
        localStorage.removeItem("rsm:brand");
      } catch {
        /* sem armazenamento */
      }
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["agency-brand-settings"] }),
        qc.invalidateQueries({ queryKey: ["public-brand"] }),
      ]);
      toast.success("Marca salva. Os e-mails passam a usar a nova marca em até 1 minuto.");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const resetVisual = () =>
    setForm((f) => ({
      ...f,
      agency_name: DEFAULT_BRAND.agency_name,
      logo_light_url: null,
      logo_dark_url: null,
      favicon_url: null,
      color_base: DEFAULT_BRAND.color_base,
      color_accent: DEFAULT_BRAND.color_accent,
      font_family: DEFAULT_BRAND.font_family,
    }));

  if (saved.isLoading) {
    return (
      <div className="flex justify-center py-16">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" aria-label="Carregando marca" />
      </div>
    );
  }
  if (saved.error || !saved.data) {
    return (
      <div className="mx-auto max-w-md px-6 py-16 text-center text-sm text-muted-foreground">
        Não foi possível carregar a marca. {saved.error ? (saved.error as Error).message : "A configuração ainda não existe no banco."}
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-7xl space-y-5 px-4 py-6 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
            <Palette className="h-6 w-6 text-primary" aria-hidden /> Marca da agência
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            O que o cliente vê: login, portal, links de aprovação e do mês, relatório (web e PDF), e-mails e mensagens.
            O app da equipe continua com a identidade RSM.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={resetVisual} className="gap-2">
            <RotateCcw className="h-4 w-4" aria-hidden /> Voltar ao padrão RSM
          </Button>
          <Button onClick={() => save.mutate()} disabled={!dirty || save.isPending || !emailOk || !replyOk || !colorsOk} className="gap-2">
            {save.isPending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Save className="h-4 w-4" aria-hidden />}
            Salvar marca
          </Button>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <div className="space-y-5">
          <Card>
            <CardHeader className="pb-3"><CardTitle className="text-base">Identidade</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              <Field label="Nome da agência" htmlFor="b-name">
                <Input id="b-name" value={form.agency_name} onChange={(e) => set("agency_name", e.target.value)} maxLength={60} />
              </Field>
              <div className="grid gap-3 sm:grid-cols-3">
                <ImageField label="Logo (fundo claro)" hint="PNG ou SVG" value={form.logo_light_url} fallback={DEFAULT_LOGO_LIGHT} field="logo_light_url" onChange={(v) => set("logo_light_url", v)} />
                <ImageField label="Logo (fundo escuro)" hint="Versão branca" dark={preview.color_base} value={form.logo_dark_url} fallback={DEFAULT_LOGO_DARK} field="logo_dark_url" onChange={(v) => set("logo_dark_url", v)} />
                <ImageField label="Ícone (favicon)" hint="Quadrado, 64 px+" value={form.favicon_url} fallback="/favicon.svg" field="favicon_url" onChange={(v) => set("favicon_url", v)} />
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                <ColorField label="Cor base" value={form.color_base} onChange={(v) => set("color_base", v)} />
                <ColorField label="Cor de destaque" value={form.color_accent} onChange={(v) => set("color_accent", v)} />
                <Field label="Fonte" htmlFor="b-font">
                  <Select value={form.font_family} onValueChange={(v) => set("font_family", v)}>
                    <SelectTrigger id="b-font"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {BRAND_FONTS.map((f) => (
                        <SelectItem key={f} value={f}>
                          <span style={{ fontFamily: `"${f}"` }}>{f}</span>
                          {f === "Poppins" ? " (padrão)" : ""}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
              </div>
              {issues.length > 0 && (
                <div role="alert" className="space-y-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-200">
                  <p className="flex items-center gap-2 font-medium"><AlertTriangle className="h-4 w-4" aria-hidden /> Combinação difícil de ler</p>
                  {issues.map((i) => (
                    <div key={i.field} className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs">
                        {i.where}: contraste {i.ratio.toFixed(1).replace(".", ",")}:1 (o mínimo é 4,5:1).
                      </p>
                      <Button size="sm" variant="outline" className="h-8 gap-2 bg-white text-xs dark:bg-transparent" onClick={() => set(i.field, i.suggestion)}>
                        <span className="h-3.5 w-3.5 rounded-sm border" style={{ background: i.suggestion }} aria-hidden />
                        Usar {i.suggestion}
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3"><CardTitle className="text-base">Atendimento e e-mails</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Nome do remetente" htmlFor="b-from-name">
                  <Input id="b-from-name" value={form.email_from_name} onChange={(e) => set("email_from_name", e.target.value)} />
                </Field>
                <Field label="E-mail do remetente" htmlFor="b-from" error={emailOk ? undefined : "E-mail inválido"} hint="Precisa ser do domínio verificado no Resend.">
                  <Input id="b-from" type="email" value={form.email_from_address} onChange={(e) => set("email_from_address", e.target.value)} />
                </Field>
                <Field label="Respostas do cliente vão para" htmlFor="b-reply" error={replyOk ? undefined : "E-mail inválido"}>
                  <Input id="b-reply" type="email" value={form.email_reply_to ?? ""} onChange={(e) => set("email_reply_to", e.target.value)} />
                </Field>
                <Field label="WhatsApp do atendimento" htmlFor="b-wa" hint="Aparece no link de aprovação e no rodapé dos e-mails.">
                  <Input id="b-wa" inputMode="tel" placeholder="(88) 9 0000-0000" value={form.whatsapp_support ?? ""} onChange={(e) => set("whatsapp_support", e.target.value)} />
                </Field>
              </div>
              <Field label="Assinatura dos e-mails" htmlFor="b-sign" hint="Vai no fim de todos os e-mails para clientes. Deixe vazio para não usar.">
                <Textarea id="b-sign" rows={3} value={form.email_signature ?? ""} onChange={(e) => set("email_signature", e.target.value)} placeholder={"Rafa · RSM Marketing\nSocial media e tráfego para advogados"} />
              </Field>
              <p className="rounded-md bg-muted/60 px-3 py-2 text-xs text-muted-foreground">
                Os e-mails saem como <strong className="text-foreground">{form.email_from_name || "—"} &lt;{form.email_from_address || "—"}&gt;</strong>
                {form.email_reply_to ? <> e as respostas caem em <strong className="text-foreground">{form.email_reply_to}</strong></> : null}.
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3"><CardTitle className="text-base">Domínio do portal</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              <Field label="Endereço do portal" htmlFor="b-domain" error={form.portal_domain && !domain ? "Use só o endereço, ex.: portal.suaagencia.com.br" : undefined}>
                <Input id="b-domain" value={form.portal_domain ?? ""} onChange={(e) => set("portal_domain", e.target.value)} placeholder="portal.rsmmarketing.com.br" />
              </Field>
              <div className="flex items-start justify-between gap-3 rounded-lg border p-3">
                <div>
                  <Label htmlFor="b-domain-on" className="text-sm font-medium">Usar este domínio nos links do cliente</Label>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    Ligue só depois que o endereço abrir o RSM Hub (DNS no Cloudflare). Links novos de aprovação, relatório,
                    pagamento e portal passam a usar o domínio; links antigos são levados para ele automaticamente.
                  </p>
                </div>
                <Switch id="b-domain-on" checked={form.portal_domain_active} disabled={!domain} onCheckedChange={(v) => set("portal_domain_active", v)} />
              </div>
            </CardContent>
          </Card>
        </div>

        <div className="lg:sticky lg:top-16 lg:self-start">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Prévia</CardTitle>
              <p className="text-xs text-muted-foreground">Mostra a marca antes de salvar.</p>
            </CardHeader>
            <CardContent>
              <BrandPreviews brand={preview} />
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}

function Field({ label, htmlFor, hint, error, children }: { label: string; htmlFor?: string; hint?: string; error?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={htmlFor} className="text-xs font-medium">{label}</Label>
      {children}
      {error ? <p className="text-xs text-destructive">{error}</p> : hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const id = `c-${label.replace(/\W+/g, "-")}`;
  const valid = /^#[0-9a-f]{6}$/i.test(value);
  return (
    <Field label={label} htmlFor={id} error={valid ? undefined : "Use o formato #RRGGBB"}>
      <div className="flex items-center gap-2">
        <input
          type="color"
          aria-label={`${label}: escolher`}
          value={valid ? value : "#000000"}
          onChange={(e) => onChange(e.target.value.toUpperCase())}
          className="h-10 w-12 shrink-0 cursor-pointer rounded-md border bg-background p-1"
        />
        <Input id={id} value={value} onChange={(e) => onChange(e.target.value.trim())} maxLength={7} className="font-mono uppercase" />
      </div>
    </Field>
  );
}

function ImageField({
  label,
  hint,
  value,
  fallback,
  field,
  dark,
  onChange,
}: {
  label: string;
  hint: string;
  value: string | null;
  fallback: string;
  field: FileField;
  /** Cor de fundo para mostrar o logo branco. */
  dark?: string;
  onChange: (v: string | null) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const upload = async (file: File) => {
    if (file.size > 2 * 1024 * 1024) return toast.error("Arquivo maior que 2 MB.");
    setBusy(true);
    try {
      const ext = (file.name.split(".").pop() || "png").toLowerCase().replace(/[^a-z0-9]/g, "");
      const path = `${field}-${Date.now()}.${ext}`;
      const { error } = await supabase.storage.from("agency-brand").upload(path, file, { upsert: false, contentType: file.type || undefined });
      if (error) throw error;
      onChange(supabase.storage.from("agency-brand").getPublicUrl(path).data.publicUrl);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-1.5">
      <Label className="text-xs font-medium">{label}</Label>
      <div className="flex h-20 items-center justify-center rounded-lg border bg-white p-2" style={dark ? { background: dark } : undefined}>
        <img src={value || fallback} alt="" className="max-h-full max-w-full object-contain" />
      </div>
      <div className="flex gap-1.5">
        <Button type="button" size="sm" variant="outline" className="h-8 flex-1 gap-1.5 text-xs" disabled={busy} onClick={() => input.current?.click()}>
          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <ImageUp className="h-3.5 w-3.5" aria-hidden />} Enviar
        </Button>
        {value && (
          <Button type="button" size="sm" variant="ghost" className="h-8 px-2" aria-label={`Voltar ${label} ao padrão RSM`} onClick={() => onChange(null)}>
            <Trash2 className="h-3.5 w-3.5" aria-hidden />
          </Button>
        )}
      </div>
      <p className="text-[11px] text-muted-foreground">{value ? "Arquivo próprio" : `Padrão RSM · ${hint}`}</p>
      <input
        ref={input}
        type="file"
        accept="image/png,image/jpeg,image/svg+xml,image/webp,image/x-icon"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void upload(f);
        }}
      />
    </div>
  );
}
