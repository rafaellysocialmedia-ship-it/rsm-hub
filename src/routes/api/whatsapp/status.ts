import { createFileRoute } from "@tanstack/react-router";
import { supabaseAs } from "@/lib/approval-email.server";
import { WA_TEMPLATES, waNumber, type WaTemplateName } from "@/lib/whatsapp-templates";
import { friendlyWaError, sendTemplate, waConfigured, waStatus } from "@/lib/whatsapp.server";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

async function isAdmin(request: Request) {
  const token = (request.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token) return false;
  const sb = supabaseAs(token);
  const { data: u } = await sb.auth.getUser(token);
  if (!u?.user) return false;
  const { data } = await sb.rpc("has_role", { _user_id: u.user.id, _role: "administrator" } as never);
  return data === true;
}

/**
 * GET: situação do WhatsApp do RSM (número, qualidade, modelos aprovados). Só administradora.
 * POST { to, template }: envia um modelo com valores de exemplo para um número (teste).
 */
export const Route = createFileRoute("/api/whatsapp/status")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        if (!(await isAdmin(request))) return json({ error: "Só administradoras." }, 403);
        if (!waConfigured()) return json({ configured: false });
        try {
          const s = await waStatus();
          return json({ configured: true, ...s });
        } catch (e) {
          return json({ configured: true, error: friendlyWaError(e) });
        }
      },
      POST: async ({ request }) => {
        if (!(await isAdmin(request))) return json({ error: "Só administradoras." }, 403);
        if (!waConfigured()) return json({ error: "O WhatsApp ainda não está configurado no servidor." }, 503);
        const { to, template } = (await request.json().catch(() => ({}))) as { to?: string; template?: string };
        const number = waNumber(to);
        if (!number) return json({ error: "Número de WhatsApp inválido." }, 400);
        const name = (template && template in WA_TEMPLATES ? template : "rsm_cobranca_dia") as WaTemplateName;
        try {
          const id = await sendTemplate(number, name, WA_TEMPLATES[name].example);
          return json({ ok: true, id });
        } catch (e) {
          return json({ error: friendlyWaError(e) }, 400);
        }
      },
    },
  },
});
