import { createFileRoute } from "@tanstack/react-router";
import { approvalEmailHtml, sendResendEmail, supabaseAs } from "@/lib/approval-email.server";
import { brandClientOrigin, getBrandSettings } from "@/lib/brand.server";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

/**
 * Envia o e-mail "Conteúdos de <mês>" para o cliente (Lote 8).
 * Só equipe. O destinatário é o e-mail do cadastro; outro endereço só para administrador (teste).
 */
export const Route = createFileRoute("/api/approval/send-email")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const token = (request.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
        if (!token) return json({ error: "Entre novamente." }, 401);
        let body: { clientId?: string; subject?: string; message?: string; link?: string; to?: string };
        try {
          body = await request.json();
        } catch {
          return json({ error: "Pedido inválido." }, 400);
        }
        const { clientId, message, link } = body;
        if (!clientId || !message || !link || message.length > 4000) return json({ error: "Pedido inválido." }, 400);

        const sb = supabaseAs(token);
        const { data: u } = await sb.auth.getUser();
        if (!u.user) return json({ error: "Entre novamente." }, 401);
        const [{ data: isAdmin }, { data: isTeam }] = await Promise.all([
          sb.rpc("has_role", { _user_id: u.user.id, _role: "administrator" }),
          sb.rpc("has_role", { _user_id: u.user.id, _role: "team" }),
        ]);
        if (!isAdmin && !isTeam) return json({ error: "Área exclusiva da equipe." }, 403);
        // Lote 16: precisa de "Aprovações: editar" e estar atribuído ao cliente
        if (!isAdmin) {
          const { data: allowed } = await sb.rpc("rsm_gate" as never, { _areas: "aprovacoes", _cid: clientId, _need: 2 } as never);
          if (!allowed) return json({ error: "Seu perfil não envia links de aprovação deste cliente." }, 403);
        }

        const { data: client } = await sb.from("clients").select("name, email").eq("id", clientId).maybeSingle();
        if (!client) return json({ error: "Cliente não encontrado." }, 404);
        const override = body.to?.trim();
        if (override && !isAdmin) return json({ error: "Só administrador envia para outro endereço." }, 403);
        const to = override || client.email?.trim();
        if (!to || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) return json({ error: "Cliente sem e-mail no cadastro." }, 400);

        const origin = new URL(request.url).origin;
        const brand = await getBrandSettings();
        const allowed = [origin, "https://app.rsmmarketing.com.br", brandClientOrigin(brand, origin)];
        if (!allowed.some((o) => link.startsWith(`${o}/review/`))) {
          return json({ error: "Link inválido." }, 400);
        }
        const r = await sendResendEmail({
          to,
          subject: body.subject?.slice(0, 150) || "Conteúdos prontos para sua aprovação 💜✨",
          html: approvalEmailHtml(message, link, client.name, brand),
          text: message,
        });
        if (!r.ok) {
          if (r.error === "missing_key") return json({ error: "E-mail ainda não configurado (falta a chave do Resend)." }, 503);
          console.error("[approval-email]", r.error, "detail" in r ? r.detail : "");
          return json({ error: "O serviço de e-mail recusou o envio. Tente de novo ou use o WhatsApp." }, 502);
        }
        return json({ ok: true, to });
      },
    },
  },
});
