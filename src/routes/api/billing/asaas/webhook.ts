import { createFileRoute } from "@tanstack/react-router";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

type Hook = { id?: string; event?: string; payment?: { id?: string; value?: number; netValue?: number; paymentDate?: string; clientPaymentDate?: string; confirmedDate?: string } };

function sameToken(a: string, b: string) {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

/** Aviso do Asaas (configurado no painel do Asaas com o token ASAAS_WEBHOOK_TOKEN). */
export const Route = createFileRoute("/api/billing/asaas/webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const expected = process.env.ASAAS_WEBHOOK_TOKEN ?? "";
        const got = request.headers.get("asaas-access-token") ?? "";
        if (!expected || !sameToken(got, expected)) return new Response("Forbidden", { status: 403 });
        const body = (await request.json().catch(() => null)) as Hook | null;
        if (!body?.event) return new Response("ok");
        const p = body.payment ?? {};
        const paid = p.clientPaymentDate || p.paymentDate || p.confirmedDate || null;
        const eventId = body.id || `${body.event}:${p.id ?? "?"}:${paid ?? ""}`;
        const { error } = await supabaseAdmin.rpc("asaas_payment_event" as never, {
          _event_id: eventId,
          _event: body.event,
          _payment_id: p.id ?? null,
          _value: typeof p.value === "number" ? p.value : null,
          _paid_date: paid ? paid.slice(0, 10) : null,
          _payload: body,
        } as never);
        // erro no banco: 500 para o Asaas tentar de novo
        if (error) return new Response("retry", { status: 500 });
        return new Response("ok");
      },
    },
  },
});
