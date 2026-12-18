/** HTML do e-mail de aprovação (usado no servidor e na prévia da tela Marca). */
import { DEFAULT_BRAND, emailBrand, type Brand } from "@/lib/brand";

const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** E-mail simples e legível no celular: a mensagem, um botão grande e o link por extenso. */
export function approvalEmailHtml(message: string, link: string, clientName: string, brand: Brand = DEFAULT_BRAND) {
  const b = emailBrand(brand);
  const body = escapeHtml(message)
    .split("\n")
    .map((line) => (line.trim() ? `<p style="margin:0 0 12px">${line.replace(escapeHtml(link), `<a href="${escapeHtml(link)}" style="color:${b.accent}">${escapeHtml(link)}</a>`)}</p>` : ""))
    .join("");
  return `<!doctype html><html lang="pt-BR"><body style="margin:0;background:#f6f4fb;font-family:${b.font},Arial,Helvetica,sans-serif;color:#1f1b2d">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f6f4fb;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:16px;padding:28px 24px">
<tr><td style="font-size:13px;color:#6b6480;padding-bottom:16px">${b.name} · ${escapeHtml(clientName)}</td></tr>
<tr><td style="font-size:16px;line-height:1.5">${body}</td></tr>
<tr><td align="center" style="padding:12px 0 4px"><a href="${escapeHtml(link)}" style="display:inline-block;background:${b.accent};color:#ffffff;text-decoration:none;font-weight:bold;font-size:16px;padding:14px 28px;border-radius:12px">Ver e aprovar os conteúdos</a></td></tr>
<tr><td style="font-size:12px;color:#8a83a0;padding-top:20px">O link vale por 7 dias e não precisa de senha. Se não foi para você, pode ignorar este e-mail.</td></tr>
${b.footerHtml ? `<tr><td style="font-size:13px;color:#6b6480;padding-top:16px;border-top:1px solid #eee;margin-top:16px">${b.footerHtml}</td></tr>` : ""}
</table></td></tr></table></body></html>`;
}

