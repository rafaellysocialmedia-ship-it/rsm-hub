import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Check, Copy, Loader2, Scale, Sparkles, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { generateCaptions, type CaptionMode, type CaptionOption } from "@/lib/ai-content.functions";

/** Texto da legenda (sem HTML) para mandar à IA. */
export function htmlToText(html: string | null | undefined) {
  if (!html) return "";
  return html
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|h\d)>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Texto simples → HTML do editor (um parágrafo por linha). */
export function textToHtml(text: string) {
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return text
    .split(/\n/)
    .map((l) => (l.trim() ? `<p>${esc(l)}</p>` : "<p></p>"))
    .join("");
}

type Props = {
  clientId: string | null | undefined;
  theme: string | null | undefined;
  headline: string | null | undefined;
  format: string | null | undefined;
  briefing: string;
  currentCaption: string | null | undefined;
  currentCta: string | null | undefined;
  disabled?: boolean;
  wide: boolean;
  onApply: (o: CaptionOption) => void;
  onClose: () => void;
};

export function AiCaptionPanel(p: Props) {
  const run = useServerFn(generateCaptions);
  const [extra, setExtra] = useState("");
  const [options, setOptions] = useState<CaptionOption[]>([]);
  const [lawyer, setLawyer] = useState(false);
  const [busy, setBusy] = useState<CaptionMode | null>(null);
  const [picked, setPicked] = useState<number | null>(null);

  const go = async (mode: CaptionMode) => {
    if (!p.clientId) return toast.error("Escolha o cliente do post primeiro.");
    const base =
      mode === "new"
        ? undefined
        : picked !== null && options[picked]
          ? options[picked]
          : { caption: htmlToText(p.currentCaption), cta: p.currentCta ?? "", hashtags: "" };
    if (mode !== "new" && !base?.caption) return toast.error("Gere ou escreva uma legenda antes de ajustar.");
    if (mode === "new" && !p.theme?.trim() && !p.headline?.trim() && !extra.trim())
      return toast.error("Preencha o tema do post ou escreva um briefing aqui.");
    setBusy(mode);
    try {
      const r = await run({
        data: {
          clientId: p.clientId,
          theme: p.theme || p.headline || extra,
          headline: p.headline || undefined,
          format: p.format || undefined,
          briefing: [p.briefing, extra].filter(Boolean).join("\n"),
          mode,
          base,
        },
      });
      setOptions(r.options);
      setLawyer(r.lawyer);
      setPicked(null);
    } catch (e) {
      toast.error((e as Error).message || "Não foi possível gerar agora.");
    } finally {
      setBusy(null);
    }
  };

  return (
    <aside
      aria-label="Assistente de IA"
      className={cn(
        "flex min-h-0 flex-col overflow-y-auto bg-muted/30",
        p.wide ? "w-[400px] shrink-0 border-l border-border" : "flex-1",
      )}
    >
      <div className="flex items-center justify-between border-b border-border px-4 py-3">
        <h3 className="flex items-center gap-1.5 text-sm font-semibold">
          <Sparkles className="h-4 w-4 text-brand-accent" /> IA · legenda
        </h3>
        <Button size="icon" variant="ghost" aria-label="Fechar IA" onClick={p.onClose}>
          <X className="h-4 w-4" />
        </Button>
      </div>
      <div className="space-y-3 p-4">
        <p className="text-xs text-muted-foreground">
          Usa o tema, o título e a estratégia do cliente (tom de voz, pilares, CTAs). Você sempre revisa antes de salvar.
        </p>
        <div>
          <Label htmlFor="ia-briefing" className="text-xs">Briefing extra (opcional)</Label>
          <Textarea
            id="ia-briefing"
            rows={3}
            value={extra}
            onChange={(e) => setExtra(e.target.value)}
            placeholder="Ex.: base no artigo do blog sobre inventário; público: famílias"
          />
        </div>
        <Button className="w-full" disabled={!!busy || p.disabled} onClick={() => void go("new")}>
          {busy === "new" ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Sparkles className="mr-1.5 h-4 w-4" />}
          Gerar 3 legendas
        </Button>
        <div className="grid grid-cols-3 gap-1.5">
          {(
            [
              ["shorter", "Mais curta"],
              ["formal", "Mais formal"],
              ["lighter", "Mais leve"],
            ] as const
          ).map(([m, label]) => (
            <Button key={m} size="sm" variant="outline" disabled={!!busy || p.disabled} onClick={() => void go(m)}>
              {busy === m && <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />}
              {label}
            </Button>
          ))}
        </div>
        <p className="text-[11px] text-muted-foreground">
          Os ajustes partem da opção marcada abaixo ou, se nenhuma estiver marcada, da legenda do post.
        </p>
        {lawyer && (
          <p className="flex items-start gap-1.5 rounded-md border border-border bg-card p-2 text-xs">
            <Scale className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand-accent" />
            Cliente advogado: gerado seguindo o Provimento 205/2021 da OAB. Confira no checklist da Revisão interna.
          </p>
        )}
        {options.map((o, i) => (
          <div
            key={i}
            className={cn(
              "space-y-2 rounded-lg border bg-card p-3 text-sm",
              picked === i ? "border-brand-accent ring-1 ring-brand-accent" : "border-border",
            )}
          >
            <div className="flex items-center justify-between">
              <button type="button" className="text-xs font-semibold" onClick={() => setPicked(picked === i ? null : i)}>
                <Badge variant={picked === i ? "default" : "secondary"}>Opção {i + 1}</Badge>
              </button>
              <div className="flex gap-1">
                <Button
                  size="icon"
                  variant="ghost"
                  aria-label="Copiar"
                  onClick={() => void navigator.clipboard.writeText([o.caption, o.cta, o.hashtags].filter(Boolean).join("\n\n")).then(() => toast.success("Copiado"))}
                >
                  <Copy className="h-3.5 w-3.5" />
                </Button>
                <Button size="sm" variant="secondary" disabled={p.disabled} onClick={() => { p.onApply(o); toast.success("Legenda aplicada no post. Revise e salve."); }}>
                  <Check className="mr-1 h-3.5 w-3.5" /> Usar
                </Button>
              </div>
            </div>
            <p className="whitespace-pre-wrap">{o.caption}</p>
            {o.cta && <p className="text-xs"><span className="font-medium">CTA:</span> {o.cta}</p>}
            {o.hashtags && <p className="text-xs text-muted-foreground">{o.hashtags}</p>}
          </div>
        ))}
      </div>
    </aside>
  );
}
