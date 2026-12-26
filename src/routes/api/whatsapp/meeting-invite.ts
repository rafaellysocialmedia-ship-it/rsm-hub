import { createFileRoute } from "@tanstack/react-router";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { supabaseAs } from "@/lib/approval-email.server";
import { greetingName } from "@/lib/approval-message";
import { DEFAULT_BOOKING_URL, waNumber } from "@/lib/whatsapp-templates";
import { friendlyWaError, sendTemplate, waConfigured } from "@/lib/whatsapp.server";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

/** POST { clientId, deadline }: convida o cliente a marcar a reunião de acompanhamento pelo WhatsApp do RSM. */
export const Route = createFileRoute("/api/whatsapp/meeting-invite")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        if (!waConfigured()) return json({ error: "O WhatsApp do RSM ainda não está configurado." }, 503);
        const token = (request.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
        if (!token) return json({ error: "Entre novamente." }, 401);
        const sb = supabaseAs(token);
        const { data: u } = await sb.auth.getUser(token);
        if (!u?.user) return json({ error: "Entre novamente." }, 401);
        const { clientId, deadline } = (await request.json().catch(() => ({}))) as { clientId?: string; deadline?: string };
        if (!clientId) return json({ error: "Pedido inválido." }, 400);
        // Só a equipe com acesso a reuniões deste cliente (as regras do banco decidem)
        const { data: ok } = await sb.rpc("rsm_gate" as never, { _areas: "reunioes", _cid: clientId, _need: 2 } as never);
        const [{ data: isAdmin }, { data: isTeam }] = await Promise.all([
          sb.rpc("has_role", { _user_id: u.user.id, _role: "administrator" } as never),
          sb.rpc("has_role", { _user_id: u.user.id, _role: "team" } as never),
        ]);
        if (!(isAdmin || isTeam) || ok !== true) return json({ error: "Sem permissão para convidar este cliente." }, 403);
        const { data: c } = await sb.from("clients").select("name, responsible, whatsapp").eq("id", clientId).maybeSingle();
        if (!c) return json({ error: "Cliente não encontrado." }, 404);
        const to = waNumber(c.whatsapp);
        if (!to) return json({ error: "O cliente não tem um WhatsApp válido na ficha." }, 400);
        const { data: st } = await sb.from("whatsapp_settings" as never).select("booking_url").eq("id", 1).maybeSingle();
        const link = (st as { booking_url?: string } | null)?.booking_url || DEFAULT_BOOKING_URL;
        const prazo = (deadline ?? "").trim().slice(0, 40) || "o fim da semana";
        try {
          await sendTemplate(to, "rsm_reuniao_convite", [greetingName(c.responsible || c.name), link, prazo]);
          await supabaseAdmin.from("client_timeline").insert({
            client_id: clientId,
            event_type: "meeting_invite_whatsapp",
            title: "Convite para reunião de acompanhamento enviado pelo WhatsApp",
            visibility: "internal",
          } as never);
          return json({ ok: true });
        } catch (e) {
          return json({ error: friendlyWaError(e) }, 400);
        }
      },
    },
  },
});
