import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, FlaskConical, Loader2, MessageCircle, Trash2, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  addBusinessDays,
  deadlineLabel,
  fillMessage,
  greetingName,
  monthName,
  monthStart,
  reviewUrl,
  whatsappNumber,
  whatsappUrl,
} from "@/lib/approval-message";

const MAX_APPROVERS = 6;

export const PILOT_MESSAGE =
  "Oi, {nome}! Estou testando um jeito novo de aprovar conteúdos e queria muito a sua ajuda 💜✨\n" +
  "São {quantidade} posts de {mes} do @rafaellysocialmedia. Abre o link, olha cada post e aprova ou pede ajuste como se fosse cliente: {link}\n" +
  "No final tem 3 perguntinhas rápidas. Consegue fazer até {prazo}?\n" +
  "Obrigada!";

type Report = {
  opened: number;
  people: { person: string; decisions: number; approved: number; changes: number; opened_at: string | null; minutes: number | null }[];
  avg_minutes: number | null;
  posts: number;
  changes: number;
  ease_avg: number | null;
  surveys: number;
  would_use: { sim: number; talvez: number; nao: number };
  doubts: number;
  responses: { person: string; had_doubt: boolean | null; doubt_text: string | null; ease: number | null; would_use: string | null; at: string }[];
  feedback: { person: string; post: string; feedback: string | null; at: string }[];
};

const minutesLabel = (m: number | null | undefined) =>
  m == null ? "—" : m < 1 ? "< 1 min" : m < 60 ? `${Math.round(m)} min` : `${(m / 60).toFixed(1).replace(".", ",")} h`;
const WOULD_USE: Record<string, string> = { sim: "Sim", talvez: "Talvez", nao: "Não" };

/** Piloto interno (Lote 9): aprovadores de teste, link do mês e relatório. Só aparece no cliente interno. */
export function PilotPanel({ clientId }: { clientId: string }) {
  const client = useQuery({
    queryKey: ["client-internal", clientId],
    queryFn: async () => {
      const { data, error } = await supabase.from("clients").select("id, is_internal").eq("id", clientId).single();
      if (error) throw error;
      return data;
    },
  });
  if (!client.data?.is_internal) return null;
  return (
    <section className="space-y-4 rounded-xl border border-violet-300 bg-violet-50/60 p-4 dark:bg-violet-950/20" aria-labelledby="pilot-title">
      <header className="flex items-start gap-2">
        <FlaskConical className="mt-0.5 h-5 w-5 text-violet-700" aria-hidden />
        <div>
          <h3 id="pilot-title" className="text-base font-semibold">Piloto do portal de aprovação</h3>
          <p className="text-sm text-muted-foreground">
            Cliente interno: cada pessoa aprova ou pede ajuste em todos os posts pelo link, sem mudar a etapa do post.
            Fora do faturamento, das cobranças e do saldo de posts.
          </p>
        </div>
      </header>
      <PilotSender clientId={clientId} />
      <PilotReport clientId={clientId} />
    </section>
  );
}

function PilotSender({ clientId }: { clientId: string }) {
  const qc = useQueryClient();
  const approvers = useQuery({
    queryKey: ["client-approvers", clientId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("client_approvers")
        .select("id, name, whatsapp")
        .eq("client_id", clientId)
        .order("created_at");
      if (error) throw error;
      return data ?? [];
    },
  });
  const reviewCount = useQuery({
    queryKey: ["pilot-review-count", clientId],
    queryFn: async () => {
      const { data, error } = await supabase.from("posts").select("id, scheduled_date").eq("client_id", clientId).eq("status", "review");
      if (error) throw error;
      return data ?? [];
    },
  });
  const [month, setMonth] = useState(monthStart());
  const count = (reviewCount.data ?? []).filter((p) => !p.scheduled_date || monthStart(p.scheduled_date) === month).length;
  const [link, setLink] = useState<{ id: string; url: string; month: string } | null>(null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");

  const add = useMutation({
    mutationFn: async () => {
      const { error } = await supabase
        .from("client_approvers")
        .insert({ client_id: clientId, name: name.trim(), whatsapp: phone.trim() || null });
      if (error) throw error;
    },
    onSuccess: () => {
      setName("");
      setPhone("");
      void qc.invalidateQueries({ queryKey: ["client-approvers", clientId] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("client_approvers").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["client-approvers", clientId] }),
    onError: (e: Error) => toast.error(e.message),
  });
  const create = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.rpc("create_month_link", { _client_id: clientId, _month: month, _days: 14 });
      if (error) throw error;
      const d = data as unknown as { token: string; id: string };
      return { id: d.id, url: reviewUrl(d.token), month };
    },
    onSuccess: (l) => {
      setLink(l);
      void qc.invalidateQueries({ queryKey: ["month-links", clientId] });
      toast.success("Link do mês criado (vale 14 dias)");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const messageFor = (person: string) =>
    fillMessage(PILOT_MESSAGE, {
      nome: greetingName(person),
      mes: monthName(link?.month ?? month),
      quantidade: count,
      link: link?.url ?? "",
      prazo: deadlineLabel(addBusinessDays(new Date(), 2)),
    });

  const sendTo = (a: { name: string; whatsapp: string | null }) => {
    if (!link) return;
    const msg = messageFor(a.name);
    window.open(whatsappUrl(a.whatsapp, msg), "_blank", "noopener,noreferrer");
    void supabase
      .rpc("log_approval_send", {
        _client_id: clientId,
        _month: link.month,
        _link_id: link.id,
        _channel: "whatsapp",
        _recipient: `${a.name} · ${whatsappNumber(a.whatsapp) ?? "sem número"}`,
        _message: msg,
        _kind: "send",
      })
      .then(({ error }) => error && toast.error(`Não consegui registrar o envio: ${error.message}`));
  };

  const list = approvers.data ?? [];
  const months = [monthStart(), monthStart(new Date(new Date().getFullYear(), new Date().getMonth() + 1, 1))];

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className="space-y-3 rounded-lg border bg-card p-4">
        <p className="text-sm font-semibold">
          Aprovadores de teste <span className="font-normal text-muted-foreground">({list.length}/{MAX_APPROVERS})</span>
        </p>
        {list.length === 0 && <p className="text-sm text-muted-foreground">Cadastre até 6 pessoas para receber o link.</p>}
        <ul className="divide-y">
          {list.map((a) => (
            <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
              <span>
                <strong>{a.name}</strong>
                <span className="block text-xs text-muted-foreground">
                  {whatsappNumber(a.whatsapp) ? `+${whatsappNumber(a.whatsapp)}` : "sem WhatsApp"}
                </span>
              </span>
              <span className="flex gap-1">
                <Button
                  size="sm"
                  className="min-h-10 bg-[#25D366] text-white hover:bg-[#1ebe5a]"
                  disabled={!link}
                  title={link ? "Abrir o WhatsApp com a mensagem pronta" : "Gere o link do mês primeiro"}
                  onClick={() => sendTo(a)}
                >
                  <MessageCircle className="mr-1.5 h-4 w-4" /> Enviar
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  className="min-h-10"
                  aria-label={`Remover ${a.name}`}
                  disabled={remove.isPending}
                  onClick={() => remove.mutate(a.id)}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </span>
            </li>
          ))}
        </ul>
        {list.length < MAX_APPROVERS && (
          <form
            className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]"
            onSubmit={(e) => {
              e.preventDefault();
              if (name.trim().length >= 2) add.mutate();
            }}
          >
            <div>
              <Label htmlFor="approver-name" className="sr-only">Nome</Label>
              <Input id="approver-name" placeholder="Nome" value={name} onChange={(e) => setName(e.target.value)} className="min-h-10" />
            </div>
            <div>
              <Label htmlFor="approver-phone" className="sr-only">WhatsApp</Label>
              <Input id="approver-phone" placeholder="WhatsApp com DDD" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} className="min-h-10" />
            </div>
            <Button type="submit" variant="outline" className="min-h-10" disabled={add.isPending || name.trim().length < 2}>
              <UserPlus className="mr-1.5 h-4 w-4" /> Adicionar
            </Button>
          </form>
        )}
      </div>

      <div className="space-y-3 rounded-lg border bg-card p-4">
        <p className="text-sm font-semibold">Link do mês</p>
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Mês do link"
            className="min-h-10 rounded-md border bg-card px-3 text-sm"
            value={month}
            onChange={(e) => {
              setMonth(e.target.value);
              setLink(null);
            }}
          >
            {months.map((m) => (
              <option key={m} value={m}>
                {monthName(m).replace(/^./, (x) => x.toUpperCase())}
              </option>
            ))}
          </select>
          <span className="text-sm text-muted-foreground">{count} post{count === 1 ? "" : "s"} em Aprovação do cliente</span>
        </div>
        {link ? (
          <div className="space-y-2">
            <div className="flex gap-2">
              <Input readOnly value={link.url} className="min-h-10 font-mono text-xs" aria-label="Link do mês" onFocus={(e) => e.target.select()} />
              <Button
                variant="outline"
                className="min-h-10"
                onClick={() => {
                  void navigator.clipboard.writeText(link.url);
                  toast.success("Link copiado");
                }}
              >
                <Copy className="mr-1.5 h-4 w-4" /> Copiar
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">Vale 14 dias. Use “Enviar” ao lado de cada pessoa para abrir o WhatsApp com a mensagem pronta.</p>
          </div>
        ) : (
          <Button className="min-h-10" disabled={create.isPending || count === 0} onClick={() => create.mutate()}>
            {create.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Gerar link do mês
          </Button>
        )}
      </div>
    </div>
  );
}

function PilotReport({ clientId }: { clientId: string }) {
  const q = useQuery({
    queryKey: ["pilot-report", clientId],
    refetchInterval: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("pilot_report", { _client_id: clientId });
      if (error) throw error;
      return data as unknown as Report;
    },
  });
  const r = q.data;
  if (!r) return null;
  const tiles = [
    { label: "Pessoas que abriram o link", value: String(r.opened) },
    { label: "Tempo médio até a 1ª decisão", value: minutesLabel(r.avg_minutes), hint: "da abertura do link" },
    { label: "Pedidos de ajuste por post", value: r.posts ? (r.changes / r.posts).toFixed(1).replace(".", ",") : "—" },
    { label: "Nota média de facilidade", value: r.ease_avg != null ? `${String(r.ease_avg).replace(".", ",")}/10` : "—", hint: `${r.surveys} resposta${r.surveys === 1 ? "" : "s"}` },
  ];
  return (
    <div className="space-y-4 rounded-lg border bg-card p-4">
      <p className="text-sm font-semibold">Relatório do piloto</p>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {tiles.map((t) => (
          <div key={t.label} className="rounded-lg border p-3">
            <p className="text-xs text-muted-foreground">{t.label}</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums">{t.value}</p>
            {t.hint && <p className="text-xs text-muted-foreground">{t.hint}</p>}
          </div>
        ))}
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[480px] text-sm">
          <caption className="pb-2 text-left text-xs font-medium text-muted-foreground">Decisões por pessoa</caption>
          <thead>
            <tr className="text-left text-xs text-muted-foreground">
              <th className="py-1.5 pr-3 font-medium">Pessoa</th>
              <th className="py-1.5 pr-3 text-right font-medium">Decisões</th>
              <th className="py-1.5 pr-3 text-right font-medium">Aprovou</th>
              <th className="py-1.5 pr-3 text-right font-medium">Pediu ajuste</th>
              <th className="py-1.5 pr-3 text-right font-medium">Até decidir</th>
            </tr>
          </thead>
          <tbody>
            {r.people.length === 0 && (
              <tr className="border-t">
                <td colSpan={5} className="py-3 text-muted-foreground">Ninguém decidiu ainda.</td>
              </tr>
            )}
            {r.people.map((p) => (
              <tr key={p.person} className="border-t">
                <td className="py-2 pr-3 font-medium">{p.person}</td>
                <td className="py-2 pr-3 text-right tabular-nums">{p.decisions}</td>
                <td className="py-2 pr-3 text-right tabular-nums">{p.approved}</td>
                <td className="py-2 pr-3 text-right tabular-nums">{p.changes}</td>
                <td className="py-2 pr-3 text-right tabular-nums">{minutesLabel(p.minutes)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="space-y-2">
          <p className="text-xs font-medium text-muted-foreground">
            Usaria em vez do WhatsApp: Sim {r.would_use.sim} · Talvez {r.would_use.talvez} · Não {r.would_use.nao} · ficou em dúvida: {r.doubts}
          </p>
          <p className="text-sm font-medium">Respostas abertas</p>
          {r.responses.filter((x) => x.doubt_text).length === 0 && <p className="text-sm text-muted-foreground">Nenhuma resposta escrita ainda.</p>}
          <ul className="space-y-2">
            {r.responses
              .filter((x) => x.doubt_text)
              .map((x) => (
                <li key={x.person + x.at} className="rounded-md bg-muted/50 p-2 text-sm">
                  <p>“{x.doubt_text}”</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {x.person} · dúvida: {x.had_doubt == null ? "—" : x.had_doubt ? "sim" : "não"} · nota {x.ease ?? "—"} · usaria: {x.would_use ? WOULD_USE[x.would_use] : "—"}
                  </p>
                </li>
              ))}
          </ul>
        </div>
        <div className="space-y-2">
          <p className="text-sm font-medium">Ajustes pedidos</p>
          {r.feedback.length === 0 && <p className="text-sm text-muted-foreground">Nenhum ajuste pedido ainda.</p>}
          <ul className="space-y-2">
            {r.feedback.map((f) => (
              <li key={f.person + f.at} className="rounded-md bg-muted/50 p-2 text-sm">
                <p>“{f.feedback}”</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {f.person} · {f.post}
                </p>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
