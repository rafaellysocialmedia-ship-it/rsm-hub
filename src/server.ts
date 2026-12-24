import "./lib/error-capture";

import { consumeLastCapturedError } from "./lib/error-capture";
import { renderErrorPage } from "./lib/error-page";

type ServerEntry = {
  fetch: (request: Request, env: unknown, ctx: unknown) => Promise<Response> | Response;
};

let serverEntryPromise: Promise<ServerEntry> | undefined;

async function getServerEntry(): Promise<ServerEntry> {
  if (!serverEntryPromise) {
    serverEntryPromise = import("@tanstack/react-start/server-entry").then(
      (m) => (m.default ?? m) as ServerEntry,
    );
  }
  return serverEntryPromise;
}

// h3 swallows in-handler throws into a normal 500 Response with body
// {"unhandled":true,"message":"HTTPError"} — try/catch alone never fires for those.
async function normalizeCatastrophicSsrResponse(response: Response): Promise<Response> {
  if (response.status < 500) return response;
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) return response;

  const body = await response.clone().text();
  if (!body.includes('"unhandled":true') || !body.includes('"message":"HTTPError"')) {
    return response;
  }

  console.error(consumeLastCapturedError() ?? new Error(`h3 swallowed SSR error: ${body}`));
  return new Response(renderErrorPage(), {
    status: 500,
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}

const CLIENT_PATHS = /^\/(review|relatorio|pagar)\/|^\/portal(\/|$)/;

/**
 * Lote 17: com o domínio do portal ligado em Configurações › Marca, os links do
 * cliente abertos no endereço do app vão para o domínio do portal (links antigos
 * continuam funcionando).
 */
async function portalRedirect(request: Request) {
  if (request.method !== "GET") return null;
  const url = new URL(request.url);
  if (url.hostname !== "app.rsmmarketing.com.br" || !CLIENT_PATHS.test(url.pathname)) return null;
  try {
    const { getBrandSettings } = await import("@/lib/brand.server");
    const { cleanDomain } = await import("@/lib/brand");
    const brand = await getBrandSettings();
    const domain = cleanDomain(brand.portal_domain);
    if (!brand.portal_domain_active || !domain || domain === url.hostname) return null;
    // 302 (não 301): se o domínio for desligado, o navegador não guarda o desvio.
    return Response.redirect(`https://${domain}${url.pathname}${url.search}`, 302);
  } catch {
    return null;
  }
}

/**
 * Arquivo de /assets/ que chegou até aqui não existe nesta versão (por exemplo, pedido
 * no meio de uma publicação). Sem isso, a resposta era a página do app (HTML) com
 * "guardar por 1 ano", e o navegador ficava travado em "Carregando…" até limpar o cache.
 * Um 404 sem cache faz o navegador buscar de novo no próximo carregamento.
 */
function missingAsset(request: Request) {
  const { pathname } = new URL(request.url);
  if (!pathname.startsWith("/assets/")) return null;
  return new Response("Arquivo não encontrado", {
    status: 404,
    headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
  });
}

export default {
  async fetch(request: Request, env: unknown, ctx: unknown) {
    try {
      const missing = missingAsset(request);
      if (missing) return missing;
      const redirect = await portalRedirect(request);
      if (redirect) return redirect;
      const handler = await getServerEntry();
      const response = await handler.fetch(request, env, ctx);
      return await normalizeCatastrophicSsrResponse(response);
    } catch (error) {
      console.error(error);
      return new Response(renderErrorPage(), {
        status: 500,
        headers: { "content-type": "text/html; charset=utf-8" },
      });
    }
  },
};
