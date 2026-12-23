import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarCheck, CheckCircle2, Clock, History, ImagePlus, Loader2, Maximize2, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { SOCIAL_NETWORKS, type Post } from "@/lib/posts";
import { sanitizeHtml } from "@/lib/sanitize";
import { fmtMinutes } from "@/lib/time-tracking";
import { contractNetworks, FORMAT_MINUTES, matchPlan, plainToHtml, QUICK_FORMATS } from "@/lib/quick-post";
import { refreshPostViews } from "./post-workspace";

type EligibleClient = { id: string; name: string; networks: string[]; source: "plano" | "contas" | "padrao" };

/** Clientes que podem receber post: ativos, sem cancelamento, sem congelamento aberto e sem encerramento concluído. */
export function useEligibleClients(enabled: boolean) {
  return useQuery({
    queryKey: ["quick-post-clients"],
    enabled,
    staleTime: 60_000,
    queryFn: async (): Promise<EligibleClient[]> => {
      const [clients, freezes, exits, plans, accounts] = await Promise.all([
        supabase.from("clients").select("id, name, trade_name, plan, status, churned").eq("status", "active").order("name"),
        supabase.from("client_freezes").select("client_id").eq("status", "open"),
        supabase.from("client_exits").select("client_id").eq("status", "closed"),
        supabase.from("finance_plans").select("key, name, networks"),
        supabase.from("client_accounts").select("client_id, category, platform"),
      ]);
      if (clients.error) throw clients.error;
      const frozen = new Set((freezes.data ?? []).map((r) => r.client_id as string));
      const ended = new Set((exits.data ?? []).map((r) => r.client_id as string));
      const planList = (plans.data ?? []) as { key: string; name: string; networks: string[] | null }[];
      const known = new Set<string>(SOCIAL_NETWORKS);
      return (clients.data ?? [])
        .filter((c) => !c.churned && !frozen.has(c.id) && !ended.has(c.id))
        .map((c) => {
          const plan = matchPlan(c.plan, planList);
          const acc = (accounts.data ?? [])
            .filter((a) => a.client_id === c.id && /rede/i.test(a.category ?? "") && known.has(a.platform ?? ""))
            .map((a) => a.platform as string);
          const net = contractNetworks(plan?.networks, acc);
          return { id: c.id, name: c.trade_name || c.name, ...net };
        });
    },
  });
}

const todayLocal = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

type Props = {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  initial?: Partial<Post>;
  /** Abre o editor completo com o que já foi preenchido. */
  onOpenFullEditor: (init: Partial<Post>) => void;
};

export function QuickPostDialog({ open, onOpenChange, initial, onOpenFullEditor }: Props) {
  const qc = useQueryClient();
  const { user } = useAuth();
  const clients = useEligibleClients(open);
  const [clientId, setClientId] = useState<string>("");
  const [networks, setNetworks] = useState<string[]>([]);
  const [format, setFormat] = useState<string>("Feed");
  const [date, setDate] = useState(todayLocal());
  const [time, setTime] = useState("18:00");
  const [title, setTitle] = useState("");
  const [caption, setCaption] = useState("");
  const [hashtags, setHashtags] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [schedule, setSchedule] = useState(true);
  const [minutes, setMinutes] = useState(FORMAT_MINUTES.Feed.minutes);
  const [logTime, setLogTime] = useState(true);
  const fileInput = useRef<HTMLInputElement>(null);

  // reabre limpo, com o que veio do calendário (cliente filtrado, dia clicado)
  useEffect(() => {
    if (!open) return;
    setClientId(initial?.client_id ?? "");
    setNetworks([]);
    setFormat(initial?.format && FORMAT_MINUTES[initial.format] ? initial.format : "Feed");
    setDate(initial?.scheduled_date ?? todayLocal());
    setTime(initial?.scheduled_time?.slice(0, 5) ?? "18:00");
    setTitle("");
    setCaption("");
    setHashtags("");
    setFiles([]);
    setSchedule(true);
    setLogTime(true);
  }, [open, initial]);

  // data passada = registro histórico de algo que já foi ao ar
  const past = !!date && date < todayLocal();
  const selected = useMemo(() => clients.data?.find((c) => c.id === clientId), [clients.data, clientId]);
  // ao escolher o cliente, traz as redes do contrato
  useEffect(() => {
    if (selected) setNetworks(selected.networks);
  }, [selected]);
  useEffect(() => {
    setMinutes(FORMAT_MINUTES[format]?.minutes ?? 60);
  }, [format]);
  // cliente pré-selecionado pelo filtro, mas que não pode receber post (congelado/encerrado): limpa
  useEffect(() => {
    if (clients.data && clientId && !clients.data.some((c) => c.id === clientId)) setClientId("");
  }, [clients.data, clientId]);

  const toggleNetwork = (n: string) => setNetworks((l) => (l.includes(n) ? l.filter((x) => x !== n) : [...l, n]));

  const save = useMutation({
    mutationFn: async () => {
      if (!clientId) throw new Error("Escolha o cliente.");
      if (!title.trim()) throw new Error("Dê um título ao post.");
      if (!networks.length) throw new Error("Marque ao menos uma rede.");
      if ((schedule || past) && (!date || !time)) throw new Error(past ? "Informe dia e horário em que foi ao ar." : "Informe dia e horário para agendar.");
      const target = past ? "published" : schedule ? "scheduled" : "production";
      // com arte anexada, o status final vem por último (anexar volta o post para edição)
      const status = files.length > 0 && target !== "production" ? "production" : target;
      const { data: post, error } = await supabase
        .from("posts")
        .insert({
          client_id: clientId,
          title: title.trim(),
          headline: title.trim(),
          caption: caption.trim() ? sanitizeHtml(plainToHtml(caption.trim())) : null,
          hashtags: hashtags.trim() || null,
          format,
          social_network: networks[0],
          social_networks: networks,
          scheduled_date: date || null,
          scheduled_time: time ? `${time}:00` : null,
          status,
          created_by: user?.id ?? null,
        })
        .select("*")
        .single();
      if (error) throw error;

      let version = post.updated_at as string;
      const failed: string[] = [];
      for (const file of files) {
        const path = `${post.id}/${Date.now()}-${file.name}`;
        const up = await supabase.storage.from("post-files").upload(path, file);
        if (up.error) {
          failed.push(file.name);
          continue;
        }
        const { data: saved, error: e2 } = await supabase.rpc("change_calendar_media", {
          _post_id: post.id,
          _expected_updated_at: version,
          _action: "attach",
          _file: { storage_path: path, file_name: file.name, mime_type: file.type, size_bytes: file.size },
        });
        if (e2) failed.push(file.name);
        else version = (saved as unknown as Post).updated_at;
      }

      // anexar mídia volta o post para edição; o agendamento vem por último
      let finalStatus = post.status as string;
      if (target !== "production" && files.length > 0) {
        const { data: saved, error: e3 } = await supabase.rpc("save_calendar_post", {
          _post_id: post.id,
          _expected_updated_at: version,
          _patch: { status: target },
        });
        if (e3)
          throw new Error(
            `Post criado, mas não foi possível marcar como ${past ? "Publicado" : "Agendado"}: ${e3.message}. Abra o post e ajuste o status.`,
          );
        finalStatus = (saved as unknown as Post).status;
      }

      let logged = false;
      if (logTime && minutes > 0 && user) {
        const conf = FORMAT_MINUTES[format];
        const { error: te } = await supabase.from("time_entries").insert({
          user_id: user.id,
          client_id: clientId,
          post_id: post.id,
          activity: conf?.activity ?? "design",
          minutes: Math.min(Math.round(minutes), 959),
          entry_date: past ? date : todayLocal(),
          source: "manual",
          note: `Registro automático · ${conf?.label ?? format}`,
        });
        logged = !te;
      }
      return { post, failed, logged, finalStatus };
    },
    onSuccess: ({ failed, logged, finalStatus }) => {
      const parts = [
        finalStatus === "published"
          ? "Publicação registrada no histórico"
          : finalStatus === "scheduled"
            ? "Post agendado"
            : schedule || past
              ? "Post salvo (confira o status)"
              : "Post salvo em Produção",
      ];
      if (logged) parts.push(`${fmtMinutes(minutes)} registradas`);
      toast.success(parts.join(" · "));
      if (failed.length) toast.error(`Não foi possível anexar: ${failed.join(", ")}. Anexe pelo editor.`);
      void refreshPostViews(qc);
      void qc.invalidateQueries({ queryKey: ["time-entries"] });
      onOpenChange(false);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const openFull = () => {
    onOpenChange(false);
    onOpenFullEditor({
      client_id: clientId || null,
      title: title || undefined,
      headline: title || null,
      caption: caption.trim() ? plainToHtml(caption.trim()) : null,
      hashtags: hashtags || null,
      format,
      social_network: networks[0] ?? null,
      social_networks: networks,
      scheduled_date: date || null,
      scheduled_time: time ? `${time}:00` : null,
    } as Partial<Post>);
  };

  const conf = FORMAT_MINUTES[format];

  return (
    <Dialog open={open} onOpenChange={(o) => !save.isPending && onOpenChange(o)}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Nova publicação</DialogTitle>
          <DialogDescription>
            Cliente, legenda, criativo e agendamento de uma vez. Para registrar algo que já foi ao ar, escolha a data passada.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="qp-cliente">Cliente</Label>
            <Select value={clientId} onValueChange={setClientId}>
              <SelectTrigger id="qp-cliente">
                <SelectValue placeholder={clients.isPending ? "Carregando…" : "Escolha o cliente"} />
              </SelectTrigger>
              <SelectContent>
                {(clients.data ?? []).map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">Só aparecem clientes ativos, sem congelamento e sem contrato encerrado.</p>
          </div>

          <div className="space-y-1.5">
            <Label>Redes</Label>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Redes do post">
              {SOCIAL_NETWORKS.filter((n) => networks.includes(n) || ["Instagram", "Facebook", "LinkedIn", "TikTok"].includes(n)).map((n) => (
                <button
                  key={n}
                  type="button"
                  aria-pressed={networks.includes(n)}
                  onClick={() => toggleNetwork(n)}
                  className={cn(
                    "min-h-8 rounded-full border px-3 text-xs transition-colors",
                    networks.includes(n) ? "border-primary bg-primary text-primary-foreground" : "border-border bg-background hover:bg-muted",
                  )}
                >
                  {n}
                </button>
              ))}
            </div>
            {selected && (
              <p className="text-xs text-muted-foreground">
                {selected.source === "plano"
                  ? "Redes do plano contratado."
                  : selected.source === "contas"
                    ? "O plano não lista redes: usei as contas cadastradas do cliente."
                    : "O plano não lista redes: deixei Instagram. Ajuste se precisar."}
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="qp-formato">Tipo de peça</Label>
              <Select value={format} onValueChange={setFormat}>
                <SelectTrigger id="qp-formato">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {QUICK_FORMATS.map((f) => (
                    <SelectItem key={f} value={f}>
                      {FORMAT_MINUTES[f].label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="qp-data">Dia</Label>
              <Input id="qp-data" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="qp-hora">Horário</Label>
              <Input id="qp-hora" type="time" value={time} onChange={(e) => setTime(e.target.value)} />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="qp-titulo">Título</Label>
            <Input id="qp-titulo" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Ex.: Conta bloqueada após um Pix?" />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="qp-legenda">Legenda</Label>
            <Textarea id="qp-legenda" rows={6} value={caption} onChange={(e) => setCaption(e.target.value)} placeholder="Cole ou escreva a legenda" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="qp-hashtags">Hashtags (opcional)</Label>
            <Input id="qp-hashtags" value={hashtags} onChange={(e) => setHashtags(e.target.value)} placeholder="#direito #advocacia" />
          </div>

          <div className="space-y-1.5">
            <Label>Criativo</Label>
            <input
              ref={fileInput}
              type="file"
              multiple
              accept="image/*,video/*"
              className="sr-only"
              aria-label="Escolher arquivos do criativo"
              onChange={(e) => {
                const l = Array.from(e.target.files ?? []);
                setFiles((f) => [...f, ...l]);
                e.target.value = "";
              }}
            />
            <Button type="button" variant="outline" className="w-full" onClick={() => fileInput.current?.click()}>
              <ImagePlus className="mr-1.5 h-4 w-4" /> Adicionar imagem ou vídeo
            </Button>
            {files.length > 0 && (
              <ul className="space-y-1 text-xs">
                {files.map((f, i) => (
                  <li key={`${f.name}-${i}`} className="flex items-center justify-between gap-2 rounded border px-2 py-1">
                    <span className="truncate">
                      {i + 1}. {f.name}
                    </span>
                    <button type="button" aria-label={`Remover ${f.name}`} onClick={() => setFiles((l) => l.filter((_, j) => j !== i))}>
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="space-y-3 rounded-lg border p-3">
            {past ? (
              <div className="flex items-start gap-2 text-sm">
                <History className="mt-0.5 h-4 w-4 shrink-0 text-brand-accent" />
                <div>
                  <p className="flex items-center gap-1.5 font-medium">
                    Registro de publicação já feita <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Data no passado: salva direto como <strong>Publicado</strong>, na data em que foi ao ar, sem aprovação nem
                    agendamento.
                  </p>
                </div>
              </div>
            ) : (
              <>
                <label className="flex items-center justify-between gap-3 text-sm">
                  <span className="flex items-center gap-1.5 font-medium">
                    <CalendarCheck className="h-4 w-4 text-brand-accent" /> Já salvar como Agendado
                  </span>
                  <Switch checked={schedule} onCheckedChange={setSchedule} aria-label="Já salvar como Agendado" />
                </label>
                {!schedule && <p className="text-xs text-muted-foreground">Fica em Produção para terminar depois.</p>}
              </>
            )}
            <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
              <label className="flex items-center gap-1.5 font-medium">
                <Switch checked={logTime} onCheckedChange={setLogTime} aria-label="Registrar tempo" />
                <Clock className="h-4 w-4 text-brand-accent" /> Registrar tempo
              </label>
              <div className="flex items-center gap-1.5">
                <Input
                  aria-label="Minutos"
                  type="number"
                  min={1}
                  max={959}
                  className="h-8 w-20"
                  value={minutes}
                  disabled={!logTime}
                  onChange={(e) => setMinutes(Number(e.target.value) || 0)}
                />
                <span className="text-xs text-muted-foreground">min · {conf?.label} = {fmtMinutes(minutes || 0)}</span>
              </div>
            </div>
          </div>
        </div>

        <DialogFooter className="gap-2 sm:justify-between">
          <Button type="button" variant="ghost" onClick={openFull} disabled={save.isPending}>
            <Maximize2 className="mr-1.5 h-4 w-4" /> Editor completo
          </Button>
          <Button type="button" onClick={() => save.mutate()} disabled={save.isPending}>
            {save.isPending && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}
            {past ? "Registrar como publicado" : schedule ? "Agendar" : "Salvar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
