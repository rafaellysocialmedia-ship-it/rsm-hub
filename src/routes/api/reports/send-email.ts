import { createFileRoute } from "@tanstack/react-router";
import { sendResendEmail, supabaseAs } from "@/lib/approval-email.server";
import { brandClientOrigin, getBrandSettings } from "@/lib/brand.server";
import { emailBrand, type Brand } from "@/lib/brand";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const MONTHS = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

/** E-mail do relatório: a mensagem, um botão "Ver relatório" e o link por extenso (cores da marca). */
function reportEmailHtml(message: string, link: string, clientName: string, brand: Brand) {
  const b = emailBrand(brand);
  const body = escapeHtml(message)
    .split("\n")
    .map((line) =>
      line.trim()
        ? `<p style="margin:0 0 12px">${line.replace(escapeHtml(link), `<a href="${escapeHtml(link)}" style="color:${b.accent}">${escapeHtml(link)}</a>`)}</p>`
        : "",
    )
    .join("");
  return `<!doctype html><html lang="pt-BR"><body style="margin:0;background:#F7F3FB;font-family:${b.font},Arial,Helvetica,sans-serif;color:#1F1530">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F7F3FB;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:16px;padding:28px 24px">
<tr><td style="font-size:13px;color:#6b6480;padding-bottom:16px">${b.name} · ${escapeHtml(clientName)}</td></tr>
<tr><td style="font-size:16px;line-height:1.5">${body}</td></tr>
<tr><td align="center" style="padding:12px 0 4px"><a href="${escapeHtml(link)}" style="display:inline-block;background:${b.accent};color:#ffffff;text-decoration:none;font-weight:bold;font-size:16px;padding:14px 28px;border-radius:12px">Ver relatório</a></td></tr>
<tr><td style="font-size:12px;color:#8a83a0;padding-top:20px">O link vale por 90 dias e não precisa de senha. Na página há o botão "Baixar PDF".</td></tr>
${b.footerHtml ? `<tr><td style="font-size:13px;color:#6b6480;padding-top:16px">${b.footerHtml}</td></tr>` : ""}
</table></td></tr></table></body></html>`;
}

/** Envia o relatório mensal por e-mail (Lote 12). Só equipe; outro destinatário só para administrador (teste). */
export const Route = createFileRoute("/api/reports/send-email")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const token = (request.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
        if (!token) return json({ error: "Entre novamente." }, 401);
        let body: { reportId?: string; message?: string; link?: string; to?: string };
        try {
          body = await request.json();
        } catch {
          return json({ error: "Pedido inválido." }, 400);
        }
        const { reportId, message, link } = body;
        if (!reportId || !message || !link || message.length > 4000) return json({ error: "Pedido inválido." }, 400);

        const sb = supabaseAs(token);
        const { data: u } = await sb.auth.getUser();
        if (!u.user) return json({ error: "Entre novamente." }, 401);
        const [{ data: isAdmin }, { data: isTeam }] = await Promise.all([
          sb.rpc("has_role", { _user_id: u.user.id, _role: "administrator" }),
          sb.rpc("has_role", { _user_id: u.user.id, _role: "team" }),
        ]);
        if (!isAdmin && !isTeam) return json({ error: "Área exclusiva da equipe." }, 403);
        // Lote 16: enviar relatório é ação crítica, só do administrador
        if (!isAdmin) return json({ error: "Só o administrador envia o relatório. Deixe o rascunho pronto e revisado." }, 403);

        const { data: report } = await sb.from("client_reports").select("id, client_id, report_month, status").eq("id", reportId).maybeSingle();
        if (!report) return json({ error: "Relatório não encontrado." }, 404);
        if (report.status === "draft") return json({ error: "Marque o relatório como revisado antes de enviar." }, 400);
        const { data: client } = await sb.from("clients").select("name, email").eq("id", report.client_id).maybeSingle();
        if (!client) return json({ error: "Cliente não encontrado." }, 404);
        const override = body.to?.trim();
        if (override && !isAdmin) return json({ error: "Só administrador envia para outro endereço." }, 403);
        const to = override || client.email?.trim();
        if (!to || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) return json({ error: "Cliente sem e-mail no cadastro." }, 400);

        const origin = new URL(request.url).origin;
        const brand = await getBrandSettings();
        const allowed = [origin, "https://app.rsmmarketing.com.br", brandClientOrigin(brand, origin)];
        if (!allowed.some((o) => link.startsWith(`${o}/relatorio/`))) {
          return json({ error: "Link inválido." }, 400);
        }
        const month = MONTHS[Number(report.report_month.slice(5, 7)) - 1] ?? "";
        const r = await sendResendEmail({
          to,
          subject: `Seu relatório de ${month} está pronto 💜✨`,
          html: reportEmailHtml(message, link, client.name, brand),
          text: message,
        });
        if (!r.ok) {
          if (r.error === "missing_key") return json({ error: "E-mail ainda não configurado (falta a chave do Resend)." }, 503);
          console.error("[report-email]", r.error, "detail" in r ? r.detail : "");
          return json({ error: "O serviço de e-mail recusou o envio. Tente de novo ou use o WhatsApp." }, 502);
        }
        return json({ ok: true, to });
      },
    },
  },
});
