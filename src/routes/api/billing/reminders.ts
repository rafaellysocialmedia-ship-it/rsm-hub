import { createFileRoute } from "@tanstack/react-router";
import { sendResendEmail, supabaseAs } from "@/lib/approval-email.server";
import { monthName } from "@/lib/approval-message";
import { brl, fillBillingMessage, payUrl, REMINDER_SUBJECT, type ReminderKind } from "@/lib/billing";
import { billingEmailHtml } from "@/lib/billing-email";
import { brandClientOrigin, getBrandSettings } from "@/lib/brand.server";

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
        if (!process.env.RESEND_API_KEY) return json({ sent: 0, skipped: "missing_key" });
        const sb = supabaseAs();
        const { data, error } = await sb.rpc("due_billing_reminders", { _key: key });
        if (error) return new Response("Forbidden", { status: 403 });
        const brand = await getBrandSettings();
        const origin = brandClientOrigin(brand, "https://app.rsmmarketing.com.br");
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
        return json({ sent });
      },
    },
  },
});
