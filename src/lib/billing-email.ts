/** E-mail de lembrete de mensalidade: mensagem, valor/vencimento em destaque e botão para pagar. */
import { DEFAULT_BRAND, emailBrand, type Brand } from "@/lib/brand";

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function billingEmailHtml(opts: {
  message: string;
  link: string;
  clientName: string;
  amount: string;
  dueDate: string;
  brand?: Brand;
}) {
  const b = emailBrand(opts.brand ?? DEFAULT_BRAND);
  const link = esc(opts.link);
  const body = esc(opts.message)
    .split("\n")
    .filter((l) => l.trim())
    .map((l) => `<p style="margin:0 0 12px">${l.replace(link, `<a href="${link}" style="color:${b.accent}">${link}</a>`)}</p>`)
    .join("");
  return `<!doctype html><html lang="pt-BR"><body style="margin:0;background:#f5f1f8;font-family:${b.font},Arial,Helvetica,sans-serif;color:#1f1b2d">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f5f1f8;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:16px;overflow:hidden">
<tr><td style="background:${b.base};color:#ffffff;padding:18px 24px;font-size:14px;font-weight:bold;letter-spacing:.3px">${b.name} <span style="font-weight:normal;opacity:.8">· ${esc(opts.clientName)}</span></td></tr>
<tr><td style="padding:24px 24px 4px;font-size:16px;line-height:1.5">${body}</td></tr>
<tr><td style="padding:4px 24px 8px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f5f1f8;border-radius:12px">
<tr><td style="padding:14px 16px;font-size:13px;color:#6b6480">Valor<br><span style="font-size:20px;font-weight:bold;color:${b.base}">${esc(opts.amount)}</span></td>
<td style="padding:14px 16px;font-size:13px;color:#6b6480;text-align:right">Vencimento<br><span style="font-size:20px;font-weight:bold;color:${b.base}">${esc(opts.dueDate)}</span></td></tr></table></td></tr>
<tr><td align="center" style="padding:16px 24px 4px"><a href="${link}" style="display:inline-block;background:${b.accent};color:#ffffff;text-decoration:none;font-weight:bold;font-size:16px;padding:14px 28px;border-radius:12px">Pagar com Pix</a></td></tr>
<tr><td style="font-size:12px;color:#8a83a0;padding:18px 24px 24px">No link você encontra o QR Code e o Pix copia e cola. Depois de pagar, toque em "Já paguei" e envie o comprovante.</td></tr>
${b.footerHtml ? `<tr><td style="font-size:13px;color:#6b6480;padding:0 24px 24px">${b.footerHtml}</td></tr>` : ""}
</table></td></tr></table></body></html>`;
}
