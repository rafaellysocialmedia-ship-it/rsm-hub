import { createFileRoute } from "@tanstack/react-router";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { supabaseAs } from "@/lib/approval-email.server";
import { decryptToken, encryptToken, IgError } from "@/lib/instagram.server";
import { fbListPages, fbPagesConfigured } from "@/lib/facebook-pages.server";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

/**
 * Depois do login do Facebook. POST { state } lista as Páginas (sem tokens);
 * POST { state, pageId } liga a Página escolhida ao cliente. Só quem iniciou o login pode concluir.
 */
export const Route = createFileRoute("/api/facebook/pages")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        if (!fbPagesConfigured()) return json({ error: "O app da Meta ainda não está configurado no servidor." }, 503);
        const token = (request.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
        if (!token) return json({ error: "Entre novamente." }, 401);
        const { data: u } = await supabaseAs(token).auth.getUser(token);
        if (!u?.user) return json({ error: "Entre novamente." }, 401);
        const { state, pageId } = (await request.json().catch(() => ({}))) as { state?: string; pageId?: string };
        if (!state) return json({ error: "Pedido inválido." }, 400);
        const { data: pend } = await supabaseAdmin.rpc("fb_pending_login" as never, { _state: state, _user: u.user.id } as never);
        const p = pend as unknown as { client_id: string; user_token_enc: string } | null;
        if (!p?.user_token_enc) return json({ error: "O login do Facebook expirou. Clique em conectar de novo." }, 410);
        try {
          const pages = await fbListPages(await decryptToken(p.user_token_enc));
          if (!pageId) return json({ pages: pages.map(({ token: _t, ...rest }) => rest) });
          const page = pages.find((x) => x.id === pageId);
          if (!page) return json({ error: "Página não encontrada nesta conta do Facebook." }, 404);
          if (!page.canPost) return json({ error: "Sua função nesta Página não permite publicar." }, 403);
          const { error } = await supabaseAdmin.rpc("fb_save_page" as never, {
            _state: state,
            _user: u.user.id,
            _page_id: page.id,
            _page_name: page.name,
            _picture: page.picture,
            _token_enc: await encryptToken(page.token),
          } as never);
          if (error) return json({ error: error.message }, 400);
          return json({ ok: true, clientId: p.client_id });
        } catch (e) {
          console.error("[facebook-pages]", e instanceof IgError ? `${e.code} ${e.message}` : e);
          return json({ error: "O Facebook não respondeu. Tente conectar de novo." }, 502);
        }
      },
    },
  },
});
