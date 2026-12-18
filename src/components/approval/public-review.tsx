import { BrandTheme, useBrand } from "@/hooks/use-brand";
import { whatsappNumber } from "@/lib/approval-message";
import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Clock, Loader2, MessageSquareWarning, ShieldAlert } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { InstagramPreview } from "@/components/posts/instagram-preview";
import { ClientLogo } from "@/components/clients/client-logo";
import { monthName } from "@/lib/approval-message";
import { cn } from "@/lib/utils";

type FileRef = { storage_path: string; mime_type: string | null; file_name: string | null };
type LinkPost = {
  id: string;
  title: string;
  caption: string | null;
  hashtags: string | null;
  format: string | null;
  scheduled_date: string | null;
  scheduled_time: string | null;
  updated_at: string;
  files: FileRef[];
};
type Decided = { post_id: string; title: string; decision: string; actor_name: string | null; at: string };
type ReviewData = {
  state: "ok" | "invalid" | "revoked" | "expired" | "updated" | "login_required";
  kind?: "post" | "month";
  month?: string | null;
  expires_at?: string;
  client?: { id?: string; name: string; logo?: string | null };
  permissions?: { approve: boolean; request_changes: boolean };
  posts?: LinkPost[];
  decided?: Decided[];
};

const NAME_KEY = "rsm:aprovacao:nome";
const VISITOR_KEY = "rsm:aprovacao:visitante";

type LinkMeta = {
  pilot: boolean;
  handle?: string | null;
  mine?: { post_id: string; decision: "approved" | "changes_requested" }[];
  survey_done?: boolean;
};

/** Identificador anônimo deste navegador (só para contar quem abriu o link do piloto). */
function visitorId() {
  try {
    let v = localStorage.getItem(VISITOR_KEY);
    if (!v) {
      v = crypto.randomUUID().replace(/-/g, "");
      localStorage.setItem(VISITOR_KEY, v);
    }
    return v;
  } catch {
    return null;
  }
}

function readName() {
  try {
    return localStorage.getItem(NAME_KEY) ?? "";
  } catch {
    return "";
  }
}
function saveName(v: string) {
  try {
    localStorage.setItem(NAME_KEY, v);
  } catch {
    /* navegador sem armazenamento: o nome vale só nesta visita */
  }
}

function friendlyError(message: string) {
  if (message.includes("link_expired")) return "Este link venceu. Peça um link novo para a equipe.";
  if (message.includes("link_revoked")) return "Este link foi desativado pela equipe. Peça um link novo.";
  if (message.includes("link_updated")) return "Este conteúdo foi atualizado depois do envio. Peça o link da versão nova.";
  if (message.includes("link_login_required")) return "Para aprovar, entre com o seu acesso ao portal.";
  if (message.includes("link_invalid")) return "Link inválido.";
  return message || "Não foi possível registrar agora. Tente de novo.";
}

const dateLabel = (p: LinkPost) =>
  p.scheduled_date
    ? new Date(p.scheduled_date + "T12:00:00").toLocaleDateString("pt-BR", {
        weekday: "short",
        day: "2-digit",
        month: "2-digit",
      }) + (p.scheduled_time ? ` · ${p.scheduled_time.slice(0, 5)}` : "")
    : "Data a definir";

/**
 * Página pública do link de aprovação (Lote 8). Abre sem login: o token basta.
 * Pensada primeiro para o celular.
 */
export function PublicReview({ token }: { token: string }) {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["public-review", token],
    retry: 1,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("public_review", { _token: token });
      if (error) throw error;
      return data as unknown as ReviewData;
    },
  });
  const [name, setName] = useState("");
  const [nameDraft, setNameDraft] = useState("");
  useEffect(() => {
    const saved = readName();
    setName(saved);
    setNameDraft(saved);
  }, []);
  // Decisões desta visita (para o resumo final).
  const [session, setSession] = useState<Record<string, "approved" | "changes_requested">>({});
  const [confirmAll, setConfirmAll] = useState(false);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkError, setBulkError] = useState<string | null>(null);

  const data = q.data;
  const ok = data?.state === "ok";
  // Modo piloto (cliente interno), @ do Instagram e decisões já feitas por esta pessoa.
  const meta = useQuery({
    queryKey: ["public-review-meta", token, name],
    enabled: ok,
    queryFn: async () => {
      const { data: m, error } = await supabase.rpc("public_link_meta", { _token: token, _name: name || undefined });
      if (error) throw error;
      return m as unknown as LinkMeta;
    },
  });
  const pilot = !!meta.data?.pilot;
  useEffect(() => {
    if (!pilot) return;
    const v = visitorId();
    // O cliente do Supabase só envia a chamada quando ela é aguardada (then).
    if (v) void supabase.rpc("public_link_open", { _token: token, _visitor: v, _name: name || undefined }).then(() => undefined);
  }, [pilot, token, name]);
  useEffect(() => {
    const mine = meta.data?.mine;
    if (!pilot || !mine?.length) return;
    setSession((s) => ({ ...Object.fromEntries(mine.map((d) => [d.post_id, d.decision])), ...s }));
  }, [pilot, meta.data]);
  const [surveySent, setSurveySent] = useState(false);
  const posts = useMemo(() => data?.posts ?? [], [data]);
  const pending = posts.filter((p) => !session[p.id]);
  const paths = useMemo(() => posts.flatMap((p) => p.files.map((f) => f.storage_path)), [posts]);
  const media = useQuery({
    queryKey: ["public-review-media", token, paths],
    enabled: paths.length > 0,
    staleTime: 30 * 60 * 1000,
    queryFn: async () => {
      const { data: signed, error } = await supabase.storage.from("post-files").createSignedUrls(paths, 3600);
      if (error) throw error;
      return new Map((signed ?? []).map((s, i) => [paths[i], s.signedUrl ?? null]));
    },
  });

  if (q.isLoading) {
    return (
      <Shell>
        <div className="flex items-center justify-center gap-2 py-20 text-muted-foreground">
          <Loader2 className="h-5 w-5 animate-spin" /> Carregando conteúdos…
        </div>
      </Shell>
    );
  }
  if (q.error || !data) {
    return (
      <Shell>
        <StateCard
          icon={ShieldAlert}
          title="Não foi possível abrir"
          text="Verifique sua conexão e tente de novo. Se continuar, peça um link novo para a equipe."
          action={<Button onClick={() => q.refetch()}>Tentar de novo</Button>}
        />
      </Shell>
    );
  }
  if (data.state !== "ok") {
    const map: Record<string, { title: string; text: string }> = {
      expired: { title: "Este link venceu", text: "Os links de aprovação valem por alguns dias. Peça um link novo para a equipe." },
      revoked: { title: "Este link foi desativado", text: "A equipe desativou este link. Peça um link novo." },
      updated: { title: "Este conteúdo mudou", text: "A equipe atualizou o post depois do envio. Peça o link da versão nova." },
      login_required: { title: "Entre para aprovar", text: "Esta conta pede login para aprovar. Entre com o seu acesso ao portal." },
      invalid: { title: "Link inválido", text: "Confira se o link foi copiado inteiro ou peça um novo para a equipe." },
    };
    const m = map[data.state] ?? map.invalid;
    return (
      <Shell client={data.client}>
        <StateCard
          icon={Clock}
          title={m.title}
          text={m.text}
          action={
            data.state === "login_required" ? (
              <Button asChild className="h-12">
                <a href={`/auth?next=${encodeURIComponent(`/review/${token}`)}`}>Entrar</a>
              </Button>
            ) : undefined
          }
        />
      </Shell>
    );
  }

  const approvedNow = Object.values(session).filter((d) => d === "approved").length;
  const changesNow = Object.values(session).filter((d) => d === "changes_requested").length;
  const earlier = (data.decided ?? []).filter((d) => !session[d.post_id]);
  const approvedTotal = approvedNow + earlier.filter((d) => d.decision === "approved").length;
  const changesTotal = changesNow + earlier.filter((d) => d.decision === "changes_requested").length;
  const finished = pending.length === 0 && approvedTotal + changesTotal > 0;
  const title =
    data.kind === "month" && data.month
      ? `Conteúdos de ${monthName(data.month)}`
      : "Conteúdo para aprovação";

  if (finished) {
    return (
      <Shell client={data.client}>
        <div className="mx-auto max-w-md space-y-5 py-10 text-center">
          <div className="text-5xl" aria-hidden>
            💜
          </div>
          <h1 className="text-2xl font-semibold">Pronto! Obrigada 💜✨</h1>
          <p className="text-muted-foreground">Suas respostas foram enviadas para a equipe.</p>
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-xl border bg-card p-4">
              <p className="text-3xl font-semibold text-emerald-600">{approvedTotal}</p>
              <p className="text-sm text-muted-foreground">aprovado{approvedTotal === 1 ? "" : "s"}</p>
            </div>
            <div className="rounded-xl border bg-card p-4">
              <p className="text-3xl font-semibold text-red-600">{changesTotal}</p>
              <p className="text-sm text-muted-foreground">com ajuste</p>
            </div>
          </div>
          {changesTotal > 0 && !pilot && (
            <p className="text-sm text-muted-foreground">
              A equipe vai ajustar e te enviar a nova versão para aprovar.
            </p>
          )}
        </div>
        {pilot && !meta.data?.survey_done && !surveySent && (
          <PilotSurvey token={token} name={name} onDone={() => setSurveySent(true)} />
        )}
        {pilot && (surveySent || meta.data?.survey_done) && (
          <p className="mx-auto max-w-md pb-10 text-center text-sm text-muted-foreground">
            Obrigada pelas respostas! Elas ajudam a deixar a aprovação mais simples 💜
          </p>
        )}
      </Shell>
    );
  }

  if (!name) {
    return (
      <Shell client={data.client}>
        <form
          className="mx-auto max-w-md space-y-4 py-8"
          onSubmit={(e) => {
            e.preventDefault();
            const v = nameDraft.trim();
            if (v.length < 2) return;
            saveName(v);
            setName(v);
          }}
        >
          <h1 className="text-xl font-semibold">{title}</h1>
          <p className="text-muted-foreground">
            {posts.length} post{posts.length === 1 ? "" : "s"} aguardando a sua aprovação. Antes de começar, qual é o
            seu nome? Ele fica registrado junto com cada decisão.
          </p>
          <label className="block space-y-1.5">
            <span className="text-sm font-medium">Seu nome</span>
            <Input
              value={nameDraft}
              onChange={(e) => setNameDraft(e.target.value)}
              autoComplete="name"
              className="h-12 text-base"
              placeholder="Ex.: Maria Souza"
              autoFocus
            />
          </label>
          <Button type="submit" className="h-12 w-full text-base" disabled={nameDraft.trim().length < 2}>
            Ver os conteúdos
          </Button>
        </form>
      </Shell>
    );
  }

  const approveAll = async () => {
    setBulkBusy(true);
    setBulkError(null);
    const { data: n, error } = await supabase.rpc("public_approve_all", {
      _token: token,
      _name: name,
      _items: pending.map((p) => ({ id: p.id, updated_at: p.updated_at })),
    });
    setBulkBusy(false);
    setConfirmAll(false);
    if (error) {
      setBulkError(friendlyError(error.message));
      void qc.invalidateQueries({ queryKey: ["public-review", token] });
      return;
    }
    if (typeof n === "number") {
      setSession((s) => ({ ...s, ...Object.fromEntries(pending.map((p) => [p.id, "approved" as const])) }));
    }
  };

  return (
    <Shell client={data.client}>
      <div className="space-y-1 pb-4">
        <h1 className="text-xl font-semibold sm:text-2xl">{title}</h1>
        <p className="text-sm text-muted-foreground">
          {pending.length} para aprovar · decisões em nome de <strong className="text-foreground">{name}</strong>{" "}
          <button
            type="button"
            className="underline underline-offset-2"
            onClick={() => {
              setName("");
              setSession({});
            }}
          >
            trocar
          </button>
        </p>
      </div>
      {posts.length === 0 && (
        <StateCard
          icon={CheckCircle2}
          title="Nada pendente por aqui"
          text="Não há conteúdos aguardando a sua aprovação neste link."
        />
      )}
      <ol className="space-y-5 pb-28">
        {posts.map((p, i) => (
          <PostCard
            key={p.id}
            index={i + 1}
            total={posts.length}
            post={p}
            token={token}
            name={name}
            client={{ ...data.client!, handle: meta.data?.handle ?? null }}
            permissions={data.permissions ?? { approve: true, request_changes: true }}
            urls={media.data}
            decided={session[p.id]}
            onDecided={(d) => setSession((s) => ({ ...s, [p.id]: d }))}
            onStale={() => qc.invalidateQueries({ queryKey: ["public-review", token] })}
          />
        ))}
      </ol>
      {pending.length > 0 && (data.permissions?.approve ?? true) && (
        <div className="fixed inset-x-0 bottom-0 z-20 border-t bg-background/95 p-3 pb-[max(.75rem,env(safe-area-inset-bottom))] backdrop-blur">
          <div className="mx-auto max-w-xl">
            {bulkError && <p className="mb-2 text-sm text-destructive">{bulkError}</p>}
            <Button className="h-12 w-full text-base" onClick={() => setConfirmAll(true)} disabled={bulkBusy}>
              Aprovar todos os restantes ({pending.length})
            </Button>
          </div>
        </div>
      )}
      <AlertDialog open={confirmAll} onOpenChange={setConfirmAll}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Aprovar {pending.length} post{pending.length === 1 ? "" : "s"}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Todos os conteúdos ainda sem resposta serão aprovados em nome de {name}.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="h-11">Voltar</AlertDialogCancel>
            <AlertDialogAction className="h-11" onClick={(e) => { e.preventDefault(); void approveAll(); }} disabled={bulkBusy}>
              {bulkBusy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Aprovar {pending.length}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Shell>
  );
}

function PostCard({
  index,
  total,
  post,
  token,
  name,
  client,
  permissions,
  urls,
  decided,
  onDecided,
  onStale,
}: {
  index: number;
  total: number;
  post: LinkPost;
  token: string;
  name: string;
  client: NonNullable<ReviewData["client"]> & { handle?: string | null };
  permissions: { approve: boolean; request_changes: boolean };
  urls?: Map<string, string | null>;
  decided?: "approved" | "changes_requested";
  onDecided: (d: "approved" | "changes_requested") => void;
  onStale: () => void;
}) {
  const [asking, setAsking] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const decide = async (decision: "approved" | "changes_requested") => {
    setBusy(true);
    setError(null);
    const { error } = await supabase.rpc("public_decide", {
      _token: token,
      _post_id: post.id,
      _decision: decision,
      _name: name,
      _feedback: decision === "changes_requested" ? reason : undefined,
      _expected_updated_at: post.updated_at,
    });
    setBusy(false);
    if (error) {
      setError(friendlyError(error.message));
      if (/atualizado|decidido/.test(error.message)) onStale();
      return;
    }
    onDecided(decision);
  };

  return (
    <li
      className={cn(
        "overflow-hidden rounded-2xl border bg-card shadow-sm",
        decided && "opacity-90",
      )}
      aria-label={`Post ${index} de ${total}: ${post.title}`}
    >
      <div className="flex items-start justify-between gap-3 border-b px-4 py-3">
        <div className="min-w-0">
          <p className="text-xs uppercase tracking-wide text-muted-foreground">
            {index}/{total} · {dateLabel(post)}
          </p>
          <h2 className="mt-0.5 font-semibold leading-snug">{post.title}</h2>
        </div>
        {decided && (
          <span
            className={cn(
              "shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold",
              decided === "approved" ? "bg-emerald-100 text-emerald-800" : "bg-red-100 text-red-800",
            )}
          >
            {decided === "approved" ? "Aprovado" : "Ajuste pedido"}
          </span>
        )}
      </div>
      {!decided && (
        <div className="bg-muted/30 px-3 py-4">
          <InstagramPreview
            identity={{ name: client.name, handle: client.handle ?? null, logo: client.logo ?? null }}
            format={post.format}
            caption={post.caption}
            hashtags={post.hashtags}
            media={post.files.map((f) => ({ url: urls?.get(f.storage_path) ?? null, mime: f.mime_type, name: f.file_name ?? undefined }))}
            scheduledDate={post.scheduled_date}
            scheduledTime={post.scheduled_time}
            allowKindSwitch={false}
          />
        </div>
      )}
      {!decided && (
        <div className="space-y-3 p-4">
          {error && (
            <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {error}
            </p>
          )}
          {asking ? (
            <div className="space-y-2">
              <label className="block space-y-1.5">
                <span className="text-sm font-medium">O que você gostaria de ajustar?</span>
                <Textarea
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  rows={3}
                  className="text-base"
                  placeholder="Ex.: trocar a foto da capa e deixar o texto mais curto."
                  autoFocus
                />
              </label>
              <div className="grid grid-cols-2 gap-2">
                <Button variant="outline" className="h-12" onClick={() => setAsking(false)} disabled={busy}>
                  Voltar
                </Button>
                <Button
                  variant="destructive"
                  className="h-12"
                  onClick={() => decide("changes_requested")}
                  disabled={busy || reason.trim().length < 3}
                >
                  {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  Enviar ajuste
                </Button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              {permissions.request_changes && (
                <Button variant="outline" className="h-12 text-base" onClick={() => setAsking(true)} disabled={busy}>
                  <MessageSquareWarning className="mr-2 h-4 w-4" />
                  Pedir ajuste
                </Button>
              )}
              {permissions.approve && (
                <Button
                  className={cn("h-12 text-base", !permissions.request_changes && "col-span-2")}
                  onClick={() => decide("approved")}
                  disabled={busy}
                >
                  {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <CheckCircle2 className="mr-2 h-4 w-4" />}
                  Aprovar
                </Button>
              )}
            </div>
          )}
        </div>
      )}
    </li>
  );
}

function Shell({ children, client }: { children: React.ReactNode; client?: ReviewData["client"] }) {
  const brand = useBrand();
  return (
    <div className="min-h-dvh bg-background">
      <BrandTheme brand={brand} />
      <header className="sticky top-0 z-10 border-b bg-background/95 backdrop-blur">
        <div className="mx-auto flex max-w-xl items-center gap-3 px-4 py-3">
          {client ? (
            <ClientLogo path={client.logo ?? null} name={client.name} className="h-9 w-9 rounded-full" />
          ) : null}
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold">{client?.name ?? "Aprovação de conteúdo"}</p>
            <p className="text-xs text-muted-foreground">{brand.agency_name} · aprovação de conteúdos</p>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-xl px-4 py-5">{children}</main>
      {brand.whatsapp_support && (
        <p className="pb-8 text-center text-xs text-muted-foreground">
          Dúvidas?{" "}
          <a className="font-medium text-primary underline" href={`https://wa.me/${whatsappNumber(brand.whatsapp_support)}`} target="_blank" rel="noreferrer">
            Falar com {brand.agency_name} no WhatsApp
          </a>
        </p>
      )}
    </div>
  );
}

function StateCard({
  icon: Icon,
  title,
  text,
  action,
}: {
  icon: typeof Clock;
  title: string;
  text: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="mx-auto max-w-md space-y-3 rounded-2xl border bg-card p-6 text-center">
      <Icon className="mx-auto h-8 w-8 text-muted-foreground" aria-hidden />
      <h1 className="text-lg font-semibold">{title}</h1>
      <p className="text-muted-foreground">{text}</p>
      {action}
    </div>
  );
}

/** Pesquisa rápida do piloto (só cliente interno). Todas as perguntas são opcionais. */
function PilotSurvey({ token, name, onDone }: { token: string; name: string; onDone: () => void }) {
  const [hadDoubt, setHadDoubt] = useState<boolean | null>(null);
  const [doubtText, setDoubtText] = useState("");
  const [ease, setEase] = useState<number | null>(null);
  const [wouldUse, setWouldUse] = useState<"sim" | "talvez" | "nao" | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const empty = hadDoubt === null && !doubtText.trim() && ease === null && wouldUse === null;

  const send = async () => {
    setBusy(true);
    setError(null);
    const { error } = await supabase.rpc("public_pilot_survey", {
      _token: token,
      _name: name,
      _had_doubt: hadDoubt,
      _doubt_text: doubtText.trim() || null,
      _ease: ease,
      _would_use: wouldUse,
    });
    setBusy(false);
    if (error) {
      setError(friendlyError(error.message));
      return;
    }
    onDone();
  };

  const chip = (active: boolean) =>
    cn(
      "min-h-11 rounded-xl border px-3 text-sm font-medium transition-colors",
      active ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:bg-muted",
    );

  return (
    <section aria-labelledby="pilot-survey" className="mx-auto max-w-md space-y-6 rounded-2xl border bg-card p-5 mb-10">
      <div>
        <h2 id="pilot-survey" className="text-lg font-semibold">3 perguntas rápidas (opcional)</h2>
        <p className="text-sm text-muted-foreground">Leva menos de 1 minuto e me ajuda muito.</p>
      </div>

      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">1. Em algum momento você ficou em dúvida sobre o que fazer?</legend>
        <div className="grid grid-cols-2 gap-2">
          <button type="button" className={chip(hadDoubt === true)} aria-pressed={hadDoubt === true} onClick={() => setHadDoubt(hadDoubt === true ? null : true)}>
            Sim
          </button>
          <button type="button" className={chip(hadDoubt === false)} aria-pressed={hadDoubt === false} onClick={() => setHadDoubt(hadDoubt === false ? null : false)}>
            Não
          </button>
        </div>
        <Textarea
          rows={2}
          className="text-base"
          aria-label="Conte onde ficou em dúvida"
          placeholder={hadDoubt ? "Onde você ficou em dúvida?" : "Quer comentar algo? (opcional)"}
          value={doubtText}
          onChange={(e) => setDoubtText(e.target.value)}
        />
      </fieldset>

      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">2. De 0 a 10, quão fácil foi?</legend>
        <div className="grid grid-cols-6 gap-1.5 sm:grid-cols-11">
          {Array.from({ length: 11 }, (_, n) => (
            <button
              key={n}
              type="button"
              className={cn(chip(ease === n), "px-0 tabular-nums")}
              aria-pressed={ease === n}
              aria-label={`Nota ${n}`}
              onClick={() => setEase(ease === n ? null : n)}
            >
              {n}
            </button>
          ))}
        </div>
        <div className="flex justify-between text-xs text-muted-foreground">
          <span>0 = muito difícil</span>
          <span>10 = muito fácil</span>
        </div>
      </fieldset>

      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">3. Você usaria isso em vez do WhatsApp?</legend>
        <div className="grid grid-cols-3 gap-2">
          {(
            [
              ["sim", "Sim"],
              ["talvez", "Talvez"],
              ["nao", "Não"],
            ] as const
          ).map(([v, label]) => (
            <button key={v} type="button" className={chip(wouldUse === v)} aria-pressed={wouldUse === v} onClick={() => setWouldUse(wouldUse === v ? null : v)}>
              {label}
            </button>
          ))}
        </div>
      </fieldset>

      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <Button className="h-12 w-full text-base" onClick={send} disabled={busy || empty}>
        {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
        Enviar respostas
      </Button>
    </section>
  );
}
