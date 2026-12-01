import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

/** URL e chave pública do Supabase no servidor (com o valor do build como reserva). */
export function supabaseEnv() {
  const url = process.env.SUPABASE_URL || import.meta.env.VITE_SUPABASE_URL;
  const key = process.env.SUPABASE_PUBLISHABLE_KEY || import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw new Error("Supabase não configurado no servidor.");
  return { url: url as string, key: key as string };
}

export function supabaseAs(token?: string) {
  const { url, key } = supabaseEnv();
  return createClient<Database>(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: token ? { headers: { Authorization: `Bearer ${token}` } } : undefined,
  });
}

const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** E-mail simples e legível no celular: a mensagem, um botão grande e o link por extenso. */
export function approvalEmailHtml(message: string, link: string, clientName: string) {
  const body = escapeHtml(message)
    .split("\n")
    .map((line) => (line.trim() ? `<p style="margin:0 0 12px">${line.replace(escapeHtml(link), `<a href="${escapeHtml(link)}" style="color:#7c3aed">${escapeHtml(link)}</a>`)}</p>` : ""))
    .join("");
  return `<!doctype html><html lang="pt-BR"><body style="margin:0;background:#f6f4fb;font-family:Arial,Helvetica,sans-serif;color:#1f1b2d">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f6f4fb;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:16px;padding:28px 24px">
<tr><td style="font-size:13px;color:#6b6480;padding-bottom:16px">RSM Marketing · ${escapeHtml(clientName)}</td></tr>
<tr><td style="font-size:16px;line-height:1.5">${body}</td></tr>
<tr><td align="center" style="padding:12px 0 4px"><a href="${escapeHtml(link)}" style="display:inline-block;background:#7c3aed;color:#ffffff;text-decoration:none;font-weight:bold;font-size:16px;padding:14px 28px;border-radius:12px">Ver e aprovar os conteúdos</a></td></tr>
<tr><td style="font-size:12px;color:#8a83a0;padding-top:20px">O link vale por 7 dias e não precisa de senha. Se não foi para você, pode ignorar este e-mail.</td></tr>
</table></td></tr></table></body></html>`;
}

export async function sendResendEmail(opts: { to: string; subject: string; html: string; text: string; replyTo?: string }) {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) return { ok: false as const, error: "missing_key" };
  const from = process.env.RESEND_FROM || "RSM Marketing <aprovacao@rsmmarketing.com.br>";
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from,
      to: [opts.to],
      subject: opts.subject,
      html: opts.html,
      text: opts.text,
      reply_to: opts.replyTo || process.env.RESEND_REPLY_TO || undefined,
    }),
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    return { ok: false as const, error: `resend_${res.status}`, detail: detail.slice(0, 300) };
  }
  const data = (await res.json().catch(() => ({}))) as { id?: string };
  return { ok: true as const, id: data.id };
}
