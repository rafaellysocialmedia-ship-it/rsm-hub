import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Clock3, Hourglass } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { SendToClientButton } from "./send-to-client-dialog";
import { monthName } from "@/lib/approval-message";

type Waiting = { clientId: string; clientName: string; month: string; pending: number; hours: number };
type Expiring = { clientId: string; clientName: string; month: string | null; expiresAt: string };

/**
 * Destaque no Início (Lote 8): clientes sem resposta há 48 h e links que vencem amanhã.
 * Só aparece quando há algo a fazer.
 */
export function ApprovalFollowUps() {
  const q = useQuery({
    queryKey: ["approval-waiting"],
    refetchInterval: 5 * 60 * 1000,
    queryFn: async () => {
      const now = Date.now();
      const since = new Date(now - 10 * 86400000).toISOString();
      const [{ data: sends, error }, { data: links, error: e2 }] = await Promise.all([
        supabase
          .from("approval_sends")
          .select("client_id, month, post_ids, sent_at, kind")
          .gte("sent_at", since)
          .order("sent_at", { ascending: false }),
        supabase
          .from("approval_links")
          .select("client_id, month, expires_at")
          .eq("kind", "month")
          .is("revoked_at", null)
          .gt("expires_at", new Date(now).toISOString())
          .lt("expires_at", new Date(now + 48 * 3600000).toISOString()),
      ]);
      if (error) throw error;
      if (e2) throw e2;
      // Último envio de cada cliente/mês.
      const latest = new Map<string, NonNullable<typeof sends>[number]>();
      for (const s of sends ?? []) {
        const k = `${s.client_id}|${s.month}`;
        if (!latest.has(k)) latest.set(k, s);
      }
      const old = [...latest.values()].filter((s) => now - new Date(s.sent_at).getTime() >= 48 * 3600000);
      const ids = [...new Set(old.flatMap((s) => s.post_ids))];
      const clientIds = [...new Set([...old.map((s) => s.client_id), ...(links ?? []).map((l) => l.client_id!).filter(Boolean)])];
      const [{ data: posts }, { data: clients }] = await Promise.all([
        ids.length
          ? supabase.from("posts").select("id, status").in("id", ids)
          : Promise.resolve({ data: [] as { id: string; status: string }[] }),
        clientIds.length
          ? supabase.from("clients").select("id, name").in("id", clientIds)
          : Promise.resolve({ data: [] as { id: string; name: string }[] }),
      ]);
      const inReview = new Set((posts ?? []).filter((p) => p.status === "review").map((p) => p.id));
      const nameOf = new Map((clients ?? []).map((c) => [c.id, c.name]));
      const waiting: Waiting[] = old
        .map((s) => ({
          clientId: s.client_id,
          clientName: nameOf.get(s.client_id) ?? "Cliente",
          month: s.month,
          pending: s.post_ids.filter((id) => inReview.has(id)).length,
          hours: Math.floor((now - new Date(s.sent_at).getTime()) / 3600000),
        }))
        .filter((w) => w.pending > 0);
      // Vence amanhã (data local).
      const tomorrow = new Date();
      tomorrow.setDate(tomorrow.getDate() + 1);
      const expiring: Expiring[] = [];
      const seen = new Set<string>();
      for (const l of links ?? []) {
        if (!l.client_id || new Date(l.expires_at).toDateString() !== tomorrow.toDateString()) continue;
        const k = `${l.client_id}|${l.month}`;
        if (seen.has(k)) continue;
        seen.add(k);
        expiring.push({ clientId: l.client_id, clientName: nameOf.get(l.client_id) ?? "Cliente", month: l.month, expiresAt: l.expires_at });
      }
      return { waiting, expiring };
    },
  });
  const w = q.data?.waiting ?? [];
  const x = q.data?.expiring ?? [];
  if (!w.length && !x.length) return null;
  return (
    <section aria-label="Aprovações aguardando o cliente" className="mb-3 rounded-xl border border-amber-300 bg-amber-50 p-4 dark:bg-amber-950/30">
      {w.length > 0 && (
        <>
          <h2 className="flex items-center gap-2 text-base font-semibold text-amber-900 dark:text-amber-200">
            <Clock3 className="h-4 w-4" aria-hidden /> Cliente sem resposta há 48 h
          </h2>
          <ul className="mt-2 divide-y divide-amber-200">
            {w.map((i) => (
              <li key={`${i.clientId}${i.month}`} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                <span>
                  <Link to="/clientes/$clientId" params={{ clientId: i.clientId }} search={{ tab: "approvals" }} className="font-medium underline-offset-2 hover:underline">
                    {i.clientName}
                  </Link>{" "}
                  · {i.pending} post{i.pending === 1 ? "" : "s"} de {monthName(i.month)} · enviado há {i.hours >= 72 ? `${Math.floor(i.hours / 24)} dias` : `${i.hours} h`}
                </span>
                <SendToClientButton clientId={i.clientId} reminder size="sm" variant="outline" />
              </li>
            ))}
          </ul>
        </>
      )}
      {x.length > 0 && (
        <>
          <h2 className={`flex items-center gap-2 text-base font-semibold text-amber-900 dark:text-amber-200 ${w.length ? "mt-3" : ""}`}>
            <Hourglass className="h-4 w-4" aria-hidden /> Link vence amanhã
          </h2>
          <ul className="mt-2 divide-y divide-amber-200">
            {x.map((i) => (
              <li key={`${i.clientId}${i.month}`} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                <span>
                  <strong>{i.clientName}</strong> · conteúdos de {i.month ? monthName(i.month) : "—"} · vence{" "}
                  {new Date(i.expiresAt).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}
                </span>
                <Button asChild size="sm" variant="ghost" className="min-h-9">
                  <Link to="/clientes/$clientId" params={{ clientId: i.clientId }} search={{ tab: "approvals" }}>
                    Ver aprovações
                  </Link>
                </Button>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
