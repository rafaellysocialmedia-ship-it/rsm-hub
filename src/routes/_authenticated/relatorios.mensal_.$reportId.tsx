import { useBrand } from "@/hooks/use-brand";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, CheckCircle2, Copy, Download, ExternalLink, Loader2, RefreshCw, Save, Send, Sparkles } from "lucide-react";
import { useServerFn } from "@tanstack/react-start";
import { suggestReportComment } from "@/lib/ai-content.functions";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { ReportView, type ReportViewProps } from "@/components/reports/report-view";
import { SendReportDialog } from "@/components/reports/send-report-dialog";
import {
  REPORT_SECTIONS,
  REPORT_STATUS,
  reportMonthTitle,
  reportUrl,
  type ClientReport,
} from "@/lib/client-report";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";

/** Revisão do relatório mensal (Lote 12): prévia + comentário + próximo passo + seções + envio. */
export const Route = createFileRoute("/_authenticated/relatorios/mensal_/$reportId")({
  head: () => ({ meta: [{ title: "Revisar relatório · RSM Gestão de Marketing" }] }),
  component: ReviewReportPage,
});

function ReviewReportPage() {
  const { reportId } = Route.useParams();
  const qc = useQueryClient();
  const { hasRole } = useAuth();
  const canEdit = hasRole("administrator") || hasRole("team");

  const q = useQuery({
    queryKey: ["client-report", reportId],
    queryFn: async () => {
      const { data, error } = await supabase.from("client_reports").select("*").eq("id", reportId).single();
      if (error) throw error;
      return data as unknown as ClientReport;
    },
  });
  const r = q.data;
  const thumbs = useQuery({
    queryKey: ["client-report-thumbs", reportId],
    enabled: !!r,
    queryFn: async () => {
      const ids = (r!.data.top ?? []).map((t) => t.media_id);
      if (!ids.length) return {};
      const { data } = await supabase.from("instagram_media").select("id, thumbnail_url").in("id", ids);
      return Object.fromEntries((data ?? []).map((m) => [m.id, m.thumbnail_url]));
    },
  });
  const brand = useBrand();
  const ads = useQuery({
    queryKey: ["report-ads", r?.client_id, r?.report_month],
    enabled: !!r,
    queryFn: async () => {
      const { data } = await supabase.rpc("meta_ads_month" as never, { _client_id: r!.client_id, _month: r!.report_month } as never);
      return (data ?? null) as unknown as ReportViewProps["ads"];
    },
  });
  const agency = useQuery({
    queryKey: ["workspace-settings-public"],
    queryFn: async () => {
      const { data } = await supabase.from("workspace_settings").select("name, logo_url").eq("id", 1).maybeSingle();
      return { name: data?.name || "RSM Marketing", logo_url: data?.logo_url || null };
    },
  });
  const link = useQuery({
    queryKey: ["client-report-link", reportId],
    enabled: !!r && r.status !== "draft",
    queryFn: async () => {
      const { data, error } = await supabase.rpc("client_report_link", { _id: reportId });
      if (error) throw error;
      const d = data as unknown as { token: string; expires_at: string };
      return { ...d, url: reportUrl(d.token) };
    },
  });

  const [comment, setComment] = useState("");
  const [nextStep, setNextStep] = useState("");
  const [hidden, setHidden] = useState<string[]>([]);
  const [dirty, setDirty] = useState(false);
  const [sendOpen, setSendOpen] = useState(false);
  const suggestFn = useServerFn(suggestReportComment);
  const [suggesting, setSuggesting] = useState(false);
  const suggest = async () => {
    if ((comment.trim() || nextStep.trim()) && !window.confirm("Substituir o comentário e o próximo passo pela sugestão da IA? Você pode editar depois.")) return;
    setSuggesting(true);
    try {
      const r = await suggestFn({ data: { reportId } });
      setComment(r.comment);
      if (r.nextStep) setNextStep(r.nextStep);
      setDirty(true);
      toast.success("Sugestão pronta. Revise antes de salvar.");
    } catch (e) {
      toast.error((e as Error).message || "Não foi possível sugerir agora.");
    } finally {
      setSuggesting(false);
    }
  };
  useEffect(() => {
    if (r && !dirty) {
      setComment(r.comment);
      setNextStep(r.next_step);
      setHidden(r.hidden_sections ?? []);
    }
  }, [r, dirty]);
  const locked = r?.status === "sent" || !canEdit;
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["client-report", reportId] });
    void qc.invalidateQueries({ queryKey: ["client-reports"] });
  };

  const save = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc("save_client_report", { _id: reportId, _comment: comment, _next_step: nextStep, _hidden: hidden });
      if (error) throw error;
    },
    onSuccess: () => {
      setDirty(false);
      refresh();
      toast.success("Revisão salva");
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const review = useMutation({
    mutationFn: async () => {
      if (!comment.trim()) throw new Error("Escreva o comentário da social media antes de marcar como revisado.");
      const s = await supabase.rpc("save_client_report", { _id: reportId, _comment: comment, _next_step: nextStep, _hidden: hidden });
      if (s.error) throw s.error;
      const { error } = await supabase.rpc("mark_client_report_reviewed", { _id: reportId });
      if (error) throw error;
    },
    onSuccess: () => {
      setDirty(false);
      refresh();
      toast.success("Relatório revisado. Agora você pode enviar para o cliente.");
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const regenerate = useMutation({
    mutationFn: async () => {
      if (dirty) {
        const s = await supabase.rpc("save_client_report", { _id: reportId, _comment: comment, _next_step: nextStep, _hidden: hidden });
        if (s.error) throw s.error;
      }
      const { error } = await supabase.rpc("generate_client_report", { _client_id: r!.client_id, _month: r!.report_month });
      if (error) throw error;
    },
    onSuccess: () => {
      setDirty(false);
      refresh();
      void qc.invalidateQueries({ queryKey: ["client-report-thumbs", reportId] });
      toast.success("Números atualizados com a última importação");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const sectionsAvailable = useMemo(() => {
    if (!r) return [];
    const d = r.data;
    const ig = d.source === "instagram";
    return REPORT_SECTIONS.filter((s) => {
      if (s.key === "summary") return d.source !== "none";
      if (["top", "followers", "format"].includes(s.key)) return ig;
      if (s.key === "traffic") return !!d.traffic;
      return true;
    });
  }, [r]);

  if (q.isLoading) return <Skeleton className="m-6 h-96" />;
  if (q.error || !r) return <p className="p-6 text-sm text-muted-foreground">Relatório não encontrado.</p>;
  const st = REPORT_STATUS[r.status];

  return (
    <div className="mx-auto w-full max-w-7xl space-y-4 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <Link to="/relatorios/mensal" search={{ mes: r.report_month.slice(0, 7) }} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
            <ArrowLeft className="h-4 w-4" /> Relatório mensal
          </Link>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight">
            {r.data.client.name} · {reportMonthTitle(r.report_month)}
          </h1>
        </div>
        <Badge variant="outline" className={st.className}>
          {st.label}
        </Badge>
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="overflow-hidden rounded-2xl border bg-[#F7F3FB]">
          <ReportView
            data={r.data}
            comment={comment}
            nextStep={nextStep}
            hidden={hidden}
            thumbs={thumbs.data ?? {}}
            agency={agency.data}
            brand={brand}
            ads={ads.data ?? null}
            showHidden
            staff
          />
        </div>

        <aside className="space-y-4 lg:sticky lg:top-4 lg:self-start">
          <section className="space-y-3 rounded-xl border bg-card p-4">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="comentario">Comentário da sua social media *</Label>
                {!locked && (
                  <Button type="button" size="sm" variant="ghost" disabled={suggesting} onClick={() => void suggest()}>
                    {suggesting ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : <Sparkles className="mr-1 h-3.5 w-3.5 text-brand-accent" />}
                    Sugerir comentário
                  </Button>
                )}
              </div>
              <Textarea
                id="comentario"
                rows={6}
                disabled={locked}
                value={comment}
                onChange={(e) => {
                  setComment(e.target.value);
                  setDirty(true);
                }}
                placeholder="Ex.: Novembro foi o mês dos carrosséis: o post sobre o celular antigo levou a conta para fora da bolha…"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="proximo-passo">Próximo passo</Label>
              <Textarea
                id="proximo-passo"
                rows={3}
                disabled={locked}
                value={nextStep}
                onChange={(e) => {
                  setNextStep(e.target.value);
                  setDirty(true);
                }}
                placeholder="Ex.: Em janeiro vamos testar mais carrosséis."
              />
            </div>
            <fieldset className="space-y-2" disabled={locked}>
              <legend className="text-sm font-medium">Seções no envio</legend>
              {sectionsAvailable.map((s) => (
                <div key={s.key} className="flex items-center gap-2">
                  <Checkbox
                    id={`sec-${s.key}`}
                    checked={!hidden.includes(s.key)}
                    disabled={locked}
                    onCheckedChange={(v) => {
                      setHidden((h) => (v === true ? h.filter((x) => x !== s.key) : [...h, s.key]));
                      setDirty(true);
                    }}
                  />
                  <Label htmlFor={`sec-${s.key}`} className="text-sm font-normal">
                    {s.label}
                  </Label>
                </div>
              ))}
            </fieldset>
            {!locked && (
              <div className="flex flex-col gap-2 pt-1">
                {r.status === "draft" && (
                  <Button className="min-h-11" onClick={() => review.mutate()} disabled={review.isPending}>
                    {review.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <CheckCircle2 className="mr-2 h-4 w-4" />}
                    Marcar como revisado
                  </Button>
                )}
                <Button variant="outline" className="min-h-11" onClick={() => save.mutate()} disabled={!dirty || save.isPending}>
                  <Save className="mr-2 h-4 w-4" /> Salvar revisão
                </Button>
                <Button variant="ghost" className="min-h-11" onClick={() => regenerate.mutate()} disabled={regenerate.isPending}>
                  {regenerate.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RefreshCw className="mr-2 h-4 w-4" />}
                  Atualizar números
                </Button>
                <p className="text-xs text-muted-foreground">
                  Números gerados em {new Date(r.generated_at).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}. Atualizar volta o
                  relatório para rascunho.
                </p>
              </div>
            )}
          </section>

          {r.status !== "draft" && (
            <section className="space-y-3 rounded-xl border bg-card p-4">
              <h2 className="text-sm font-semibold">Envio</h2>
              {r.sent_at ? (
                <p className="text-sm text-muted-foreground">
                  Enviado em {new Date(r.sent_at).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}
                  {r.sent_channels.length ? ` (${r.sent_channels.map((c) => (c === "email" ? "e-mail" : c === "whatsapp" ? "WhatsApp" : "link")).join(", ")})` : ""}.{" "}
                  {r.first_opened_at
                    ? `Aberto pelo cliente ${r.open_count}× (1ª vez em ${new Date(r.first_opened_at).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}).`
                    : "O cliente ainda não abriu o link."}
                </p>
              ) : (
                <p className="text-sm text-muted-foreground">Revisado. Envie por e-mail ou WhatsApp; a data de envio e a abertura ficam registradas.</p>
              )}
              {!hasRole("administrator") ? (
                <p className="text-sm text-muted-foreground">O envio é feito pelo administrador.</p>
              ) : (
                <Button className="min-h-11 w-full" onClick={() => setSendOpen(true)} disabled={!link.data || dirty}>
                  <Send className="mr-2 h-4 w-4" /> {r.sent_at ? "Enviar de novo" : "Enviar para o cliente"}
                </Button>
              )}
              {dirty && <p className="text-xs text-muted-foreground">Salve a revisão antes de enviar.</p>}
              {link.data && (
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    className="min-h-10"
                    onClick={() => void navigator.clipboard.writeText(link.data!.url).then(() => toast.success("Link copiado"))}
                  >
                    <Copy className="mr-1.5 h-4 w-4" /> Copiar link
                  </Button>
                  <Button asChild variant="outline" size="sm" className="min-h-10">
                    <a href={link.data.url} target="_blank" rel="noreferrer">
                      <ExternalLink className="mr-1.5 h-4 w-4" /> Ver como o cliente
                    </a>
                  </Button>
                  <Button asChild variant="outline" size="sm" className="min-h-10">
                    <a href={`${link.data.url}?pdf=1`} target="_blank" rel="noreferrer">
                      <Download className="mr-1.5 h-4 w-4" /> Baixar PDF
                    </a>
                  </Button>
                </div>
              )}
              {link.data && <p className="text-xs text-muted-foreground">Link sem login, válido até {new Date(link.data.expires_at).toLocaleDateString("pt-BR")}.</p>}
            </section>
          )}
        </aside>
      </div>

      {sendOpen && link.data && <SendReportDialog report={r} link={link.data.url} onClose={() => setSendOpen(false)} onSent={refresh} />}
    </div>
  );
}
