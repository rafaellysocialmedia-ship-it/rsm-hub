import { createFileRoute } from "@tanstack/react-router";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { asaasConfigured, pixQrCode } from "@/lib/asaas.server";

const json = (b: unknown, s = 200) =>
  new Response(JSON.stringify(b), { status: s, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

/** Pix do Asaas para a página pública de pagamento (pelo token do link). */
export const Route = createFileRoute("/api/billing/asaas/pix")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const token = new URL(request.url).searchParams.get("token") ?? "";
        if (!/^[A-Za-z0-9_-]{16,128}$/.test(token)) return json({ error: "invalid" }, 400);
        if (!asaasConfigured()) return json({ available: false });
        const { data } = await supabaseAdmin.rpc("asaas_payment_by_token" as never, { _token: token } as never);
        const link = data as unknown as { payment_id: string; invoice_url: string | null } | null;
        if (!link?.payment_id) return json({ available: false });
        try {
          const pix = await pixQrCode(link.payment_id);
          return json({ available: true, ...pix, invoiceUrl: link.invoice_url });
        } catch {
          return json({ available: true, image: null, payload: null, invoiceUrl: link.invoice_url });
        }
      },
    },
  },
});
