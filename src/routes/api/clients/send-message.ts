import { createFileRoute } from "@tanstack/react-router";
import { sendResendEmail, supabaseAs } from "@/lib/approval-email.server";
import { getBrandSettings } from "@/lib/brand.server";
import { DEFAULT_BRAND, emailBrand, type Brand } from "@/lib/brand";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function messageHtml(message: string, clientName: string, brand: Brand) {
  const b = emailBrand(brand);
  const linkify = (line: string) => line.replace(/(https?:\/\/[^\s<]+)/g, `<a href="$1" style="color:${b.accent}">$1</a>`);
  const body = esc(message)
    .split("\n")
    .map((l) => (l.trim() ? `<p style="margin:0 0 12px">${linkify(l)}</p>` : ""))
    .join("");
  return `<!doctype html><html lang="pt-BR"><body style="margin:0;background:#F7F3FB;font-family:${b.font},Arial,Helvetica,sans-serif;color:#1F1530">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F7F3FB;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:16px;padding:28px 24px">
<tr><td style="font-size:13px;color:#6b6480;padding-bottom:16px">${b.name} · ${esc(clientName)}</td></tr>
<tr><td style="font-size:16px;line-height:1.5">${body}</td></tr>
${b.footerHtml ? `<tr><td style="font-size:13px;color:#6b6480;padding-top:16px">${b.footerHtml}</td></tr>` : ""}
</table></td></tr></table></body></html>`;
}

const SUBJECT = {
  welcome: (b: Brand) =>
    `Boas-vindas à ${b.agency_name === DEFAULT_BRAND.agency_name ? "RSM" : b.agency_name} 💜✨`,
  farewell: (_b: Brand) => "Obrigada pela confiança 💜✨",
} as const;

/** Lote 15: e-mail de boas-vindas ou de despedida para o cliente. Só equipe. */
export const Route = createFileRoute("/api/clients/send-message")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const token = (request.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
        if (!token) return json({ error: "Entre novamente." }, 401);
        let body: { clientId?: string; kind?: "welcome" | "farewell"; message?: string; to?: string };
        try {
          body = await request.json();
        } catch {
          return json({ error: "Pedido inválido." }, 400);
        }
        const { clientId, kind, message } = body;
        if (!clientId || !message || message.length > 4000 || (kind !== "welcome" && kind !== "farewell"))
          return json({ error: "Pedido inválido." }, 400);
        const sb = supabaseAs(token);
        const { data: u } = await sb.auth.getUser();
        if (!u.user) return json({ error: "Entre novamente." }, 401);
        const [{ data: isAdmin }, { data: isTeam }] = await Promise.all([
          sb.rpc("has_role", { _user_id: u.user.id, _role: "administrator" }),
          sb.rpc("has_role", { _user_id: u.user.id, _role: "team" }),
        ]);
        if (!isAdmin && !isTeam) return json({ error: "Área exclusiva da equipe." }, 403);
        // Lote 16: despedida faz parte do encerramento (só admin); boas-vindas exige "Clientes: editar" no cliente
        if (!isAdmin) {
          if (kind === "farewell") return json({ error: "Só o administrador envia a mensagem de despedida." }, 403);
          const { data: allowed } = await sb.rpc("rsm_gate" as never, { _areas: "clientes|aprovacoes", _cid: clientId, _need: 2 } as never);
          if (!allowed) return json({ error: "Seu perfil não envia mensagens para este cliente." }, 403);
        }
        const { data: client } = await sb.from("clients").select("name, email").eq("id", clientId).maybeSingle();
        if (!client) return json({ error: "Cliente não encontrado." }, 404);
        const to = (body.to?.trim() || client.email?.trim()) ?? "";
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) return json({ error: "Informe um e-mail válido." }, 400);
        const brand = await getBrandSettings();
        const r = await sendResendEmail({ to, subject: SUBJECT[kind](brand), html: messageHtml(message, client.name, brand), text: message });
        if (!r.ok) {
          if (r.error === "missing_key") return json({ error: "E-mail ainda não configurado (falta a chave do Resend)." }, 503);
          return json({ error: "O serviço de e-mail recusou o envio. Use o WhatsApp." }, 502);
        }
        return json({ ok: true, to });
      },
    },
  },
});
