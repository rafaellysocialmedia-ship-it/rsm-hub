import { createFileRoute } from "@tanstack/react-router";
import { sendResendEmail, supabaseAs } from "@/lib/approval-email.server";
import { greetingName, monthName } from "@/lib/approval-message";
import { brl, fillBillingMessage, payUrl, REMINDER_SUBJECT, type ReminderKind } from "@/lib/billing";
import { billingEmailHtml } from "@/lib/billing-email";
import { brandClientOrigin, getBrandSettings } from "@/lib/brand.server";
import { BILLING_TEMPLATE, waNumber } from "@/lib/whatsapp-templates";
import { friendlyWaError, sendTemplate, waConfigured } from "@/lib/whatsapp.server";

type WaDue = {
  charge_id: string;
  kind: ReminderKind;
  client_name: string;
  responsible: string | null;
  phone: string;
  amount: number;
  due_date: string;
  competence: string | null;
  token: string;
};

type Due = {
  charge_id: string;
  kind: ReminderKind;
  client_name: string;
  responsible: string | null;
  email: string;
  amount: number;
  due_date: string;
  competence: string | null;
  token: string;
  template: string;
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

/**
 * Chamado pelo banco uma vez por dia (rsm-billing-daily), com a chave guardada no banco.
 * Envia os lembretes de 3 dias antes, do dia do vencimento e de 2 dias depois.
 */
export const Route = createFileRoute("/api/billing/reminders")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const body = (await request.json().catch(() => ({}))) as { key?: string };
        const key = String(body.key ?? "");
        if (key.length < 20) return new Response("Forbidden", { status: 403 });
        const sb = supabaseAs();
        const brand = await getBrandSettings();
        const origin = brandClientOrigin(brand, "https://app.rsmmarketing.com.br");
        const whatsapp = await sendWhatsAppReminders(sb, key, origin);
        const meetings = await sendMeetingReminders(sb, key);
        if (!process.env.RESEND_API_KEY) return json({ sent: 0, skipped: "missing_key", whatsapp, meetings });
        const { data, error } = await sb.rpc("due_billing_reminders", { _key: key });
        if (error) return new Response("Forbidden", { status: 403 });
        let sent = 0;
        for (const d of (data as unknown as Due[]) ?? []) {
          const link = payUrl(d.token, origin);
          const message = fillBillingMessage(d.template, d.kind, {
            nome: d.responsible || d.client_name,
            competence: d.competence,
            dueDate: d.due_date,
            amount: Number(d.amount),
            link,
          });
          const mes = monthName((d.competence ?? d.due_date).slice(0, 7) + "-01");
          const r = await sendResendEmail({
            to: d.email,
            subject: REMINDER_SUBJECT[d.kind](mes),
            html: billingEmailHtml({
              message,
              link,
              clientName: d.client_name,
              amount: brl(d.amount),
              dueDate: d.due_date.split("-").reverse().join("/"),
              brand,
            }),
            text: message,
          });
          if (r.ok) {
            await sb.rpc("log_billing_reminder", { _key: key, _charge_id: d.charge_id, _kind: d.kind, _recipient: d.email });
            sent++;
          } else {
            console.error("[billing-reminder]", d.charge_id, r.error);
          }
        }
        return json({ sent, whatsapp, meetings });
      },
    },
  },
});

/** Lembretes pelo WhatsApp do RSM (só para clientes com WhatsApp ou "os dois" e a chave geral ligada). */
async function sendWhatsAppReminders(sb: ReturnType<typeof supabaseAs>, key: string, origin: string) {
  if (!waConfigured()) return { sent: 0, skipped: "not_configured" };
  const { data, error } = await sb.rpc("due_billing_whatsapp" as never, { _key: key } as never);
  if (error) return { sent: 0, error: error.message };
  let sent = 0;
  const failed: string[] = [];
  for (const d of (data as unknown as WaDue[]) ?? []) {
    const to = waNumber(d.phone);
    if (!to) {
      failed.push(`${d.client_name}: número de WhatsApp inválido`);
      continue;
    }
    const link = payUrl(d.token, origin);
    const nome = greetingName(d.responsible || d.client_name);
    const mes = monthName((d.competence ?? d.due_date).slice(0, 7) + "-01");
    const valor = brl(d.amount);
    const data_ = `${d.due_date.slice(8, 10)}/${d.due_date.slice(5, 7)}`;
    const params =
      d.kind === "before" ? [nome, mes, valor, data_, link] : d.kind === "due" ? [nome, mes, valor, link] : [nome, mes, link];
    try {
      await sendTemplate(to, BILLING_TEMPLATE[d.kind], params);
      await sb.rpc("log_billing_whatsapp" as never, { _key: key, _charge_id: d.charge_id, _kind: d.kind, _recipient: to } as never);
      sent++;
    } catch (e) {
      console.error("[billing-whatsapp]", d.charge_id, friendlyWaError(e));
      failed.push(`${d.client_name}: ${friendlyWaError(e)}`);
    }
  }
  return { sent, failed };
}

type MeetingDue = {
  meeting_id: string;
  client_name: string;
  responsible: string | null;
  phone: string;
  meeting_date: string;
  meeting_time: string;
  meeting_url: string;
};

/** Lembrete do dia anterior das reuniões agendadas (com link), pelo WhatsApp do RSM. */
async function sendMeetingReminders(sb: ReturnType<typeof supabaseAs>, key: string) {
  if (!waConfigured()) return { sent: 0, skipped: "not_configured" };
  const { data, error } = await sb.rpc("due_meeting_whatsapp" as never, { _key: key } as never);
  if (error) return { sent: 0, error: error.message };
  let sent = 0;
  const failed: string[] = [];
  for (const m of (data as unknown as MeetingDue[]) ?? []) {
    const to = waNumber(m.phone);
    if (!to) {
      failed.push(`${m.client_name}: número de WhatsApp inválido`);
      continue;
    }
    const [h, min] = m.meeting_time.split(":");
    const hora = min && min !== "00" ? `${Number(h)}h${min}` : `${Number(h)}h`;
    const dia = `${m.meeting_date.slice(8, 10)}/${m.meeting_date.slice(5, 7)}`;
    try {
      await sendTemplate(to, "rsm_reuniao_lembrete", [greetingName(m.responsible || m.client_name), dia, hora, m.meeting_url]);
      await sb.rpc("log_meeting_whatsapp" as never, { _key: key, _meeting_id: m.meeting_id, _recipient: to } as never);
      sent++;
    } catch (e) {
      failed.push(`${m.client_name}: ${friendlyWaError(e)}`);
    }
  }
  return { sent, failed };
}
