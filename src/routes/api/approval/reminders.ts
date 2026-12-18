import { createFileRoute } from "@tanstack/react-router";
import { approvalEmailHtml, sendResendEmail, supabaseAs } from "@/lib/approval-email.server";
import { brandClientOrigin, getBrandSettings } from "@/lib/brand.server";
import { addBusinessDays, deadlineLabel, DEFAULT_REMINDER_MESSAGE, fillMessage, greetingName, monthName } from "@/lib/approval-message";

type Due = {
  send_id: string;
  client_id: string;
  client_name: string;
  responsible: string | null;
  email: string;
  month: string;
  pending: number;
  token: string;
  link_id: string;
};

/**
 * Chamado pelo banco (pg_cron + pg_net) de hora em hora, com a chave guardada no banco.
 * Envia o lembrete de 48 h por e-mail para cada cliente sem resposta.
 */
export const Route = createFileRoute("/api/approval/reminders")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        let key = "";
        try {
          key = String(((await request.json()) as { key?: string }).key ?? "");
        } catch {
          /* corpo inválido */
        }
        if (key.length < 20) return new Response("Forbidden", { status: 403 });
        if (!process.env.RESEND_API_KEY) return new Response(JSON.stringify({ sent: 0, skipped: "missing_key" }), { status: 200 });
        const sb = supabaseAs();
        const { data, error } = await sb.rpc("due_client_reminders", { _key: key });
        if (error) return new Response("Forbidden", { status: 403 });
        const brand = await getBrandSettings();
        const origin = brandClientOrigin(brand, "https://app.rsmmarketing.com.br");
        let sent = 0;
        for (const d of (data as unknown as Due[]) ?? []) {
          const link = `${origin}/review/${d.token}`;
          const message = fillMessage(DEFAULT_REMINDER_MESSAGE, {
            nome: greetingName(d.responsible || d.client_name),
            mes: monthName(d.month),
            quantidade: d.pending,
            link,
            prazo: deadlineLabel(addBusinessDays(new Date(), 1)),
          });
          const r = await sendResendEmail({
            to: d.email,
            subject: `Lembrete: conteúdos de ${monthName(d.month)} aguardando sua aprovação 💜✨`,
            html: approvalEmailHtml(message, link, d.client_name, brand),
            text: message,
          });
          if (r.ok) {
            await sb.rpc("log_client_reminder", { _key: key, _send_id: d.send_id, _link_id: d.link_id, _recipient: d.email });
            sent++;
          } else {
            console.error("[approval-reminder]", d.client_id, r.error);
          }
        }
        return new Response(JSON.stringify({ sent }), { status: 200, headers: { "Content-Type": "application/json" } });
      },
    },
  },
});
