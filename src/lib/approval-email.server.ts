import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { emailBrand, getBrandSettings, brandFrom } from "@/lib/brand.server";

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

export { approvalEmailHtml } from "@/lib/approval-email-html";

export async function sendResendEmail(opts: { to: string; subject: string; html: string; text: string; replyTo?: string }) {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) return { ok: false as const, error: "missing_key" };
  // Remetente e resposta vêm da tela Configurações › Marca.
  const brand = await getBrandSettings();
  const from = brandFrom(brand);
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from,
      to: [opts.to],
      subject: opts.subject,
      html: opts.html,
      text: (() => {
        const extra = emailBrand(brand).footerText;
        return extra && !opts.text.includes(extra) ? `${opts.text}\n\n${extra}` : opts.text;
      })(),
      reply_to: opts.replyTo || brand.email_reply_to || process.env.RESEND_REPLY_TO || undefined,
    }),
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    return { ok: false as const, error: `resend_${res.status}`, detail: detail.slice(0, 300) };
  }
  const data = (await res.json().catch(() => ({}))) as { id?: string };
  return { ok: true as const, id: data.id };
}
