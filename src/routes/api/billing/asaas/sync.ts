import { createFileRoute } from "@tanstack/react-router";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { supabaseAs } from "@/lib/approval-email.server";
import { asaasConfigured, createCustomer, createPayment, deletePayment, updatePayment, AsaasError } from "@/lib/asaas.server";

type CreateItem = {
  charge_id: string; amount: number; due_date: string; description: string; competence: string | null;
  client_id: string; name: string; cnpj: string | null; email: string | null; phone: string | null; customer_id: string | null;
};
type UpdateItem = { charge_id: string; payment_id: string; amount: number; due_date: string; description: string };
type CancelItem = { charge_id: string; payment_id: string };
type Work = { enabled: boolean; create?: CreateItem[]; update?: UpdateItem[]; cancel?: CancelItem[] };

// O Asaas não aceita vencimento no passado: cobrança vencida vai com vencimento hoje (a data original fica no app).
const todayBR = () => new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);
const asaasDue = (d: string) => (d < todayBR() ? todayBR() : d);

const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { "Content-Type": "application/json" } });
const rpc = (fn: string, args: Record<string, unknown>) => supabaseAdmin.rpc(fn as never, args as never);

/** Rodada do Asaas: cria as cobranças liberadas, atualiza valor/vencimento e cancela as canceladas no app. */
export const Route = createFileRoute("/api/billing/asaas/sync")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const body = (await request.json().catch(() => ({}))) as { key?: string };
        let allowed = false;
        if (body.key) {
          const { data } = await rpc("asaas_check_key", { _key: body.key });
          allowed = !!data;
        } else {
          // administração pelo botão "Gerar agora"
          const token = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
          if (token) {
            const sb = supabaseAs(token);
            const { data: u } = await sb.auth.getUser(token);
            if (u.user) {
              const { data: admin } = await sb.rpc("has_role", { _user_id: u.user.id, _role: "administrator" });
              allowed = !!admin;
            }
          }
        }
        if (!allowed) return new Response("Forbidden", { status: 403 });
        if (!asaasConfigured()) return json({ skipped: "not_configured" });

        const { data, error } = await rpc("asaas_work", { _limit: 20 });
        if (error) return json({ error: error.message }, 500);
        const work = data as unknown as Work;
        if (!work?.enabled) return json({ skipped: "disabled" });

        const out = { created: 0, updated: 0, cancelled: 0, issues: [] as string[] };
        for (const it of work.create ?? []) {
          try {
            let customer = it.customer_id;
            if (!customer) {
              customer = await createCustomer({ name: it.name, cnpj: it.cnpj, email: it.email, phone: it.phone, clientId: it.client_id });
              await rpc("asaas_save_customer", { _client_id: it.client_id, _customer_id: customer });
            }
            const p = await createPayment({ customer, value: Number(it.amount), dueDate: asaasDue(it.due_date), description: it.description, chargeId: it.charge_id });
            await rpc("asaas_link_charge", {
              _charge_id: it.charge_id, _payment_id: p.id, _invoice_url: p.invoiceUrl ?? null,
              _amount: Number(it.amount), _due: it.due_date, _status: p.status ?? "PENDING",
            });
            out.created++;
          } catch (e) {
            const msg = (e as Error).message;
            await rpc("asaas_issue", { _charge_id: it.charge_id, _message: msg });
            out.issues.push(`${it.name}: ${msg}`);
          }
        }
        for (const it of work.update ?? []) {
          try {
            await updatePayment(it.payment_id, { value: Number(it.amount), dueDate: asaasDue(it.due_date), description: it.description });
            await rpc("asaas_mark_remote", { _charge_id: it.charge_id, _amount: Number(it.amount), _due: it.due_date, _cancelled: false, _error: null });
            out.updated++;
          } catch (e) {
            await rpc("asaas_mark_remote", { _charge_id: it.charge_id, _amount: null, _due: null, _cancelled: false, _error: (e as Error).message });
          }
        }
        for (const it of work.cancel ?? []) {
          try {
            await deletePayment(it.payment_id);
            await rpc("asaas_mark_remote", { _charge_id: it.charge_id, _amount: null, _due: null, _cancelled: true, _error: null });
            out.cancelled++;
          } catch (e) {
            const gone = e instanceof AsaasError && e.status === 404;
            await rpc("asaas_mark_remote", { _charge_id: it.charge_id, _amount: null, _due: null, _cancelled: gone, _error: gone ? null : (e as Error).message });
          }
        }
        return json(out);
      },
    },
  },
});
