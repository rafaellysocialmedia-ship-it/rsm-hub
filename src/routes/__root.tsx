import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  useRouterState,
  HeadContent,
  Scripts,
} from "@tanstack/react-router";
import { type ReactNode, useEffect } from "react";

import appCss from "../styles.css?url";
import { ThemeProvider } from "@/components/theme-provider";
import { AuthProvider } from "@/hooks/use-auth";
import { Toaster } from "@/components/ui/sonner";

const BRAND_NAME = "RSM Gestão de Marketing";
const LEGACY_BRAND_NAME = "Social Media Hub";

function BrandTitleSync() {
  const pathname = useRouterState({ select: (state) => state.location.pathname });

  useEffect(() => {
    const syncTitle = () => {
      if (document.title.includes(LEGACY_BRAND_NAME)) {
        document.title = document.title.replaceAll(LEGACY_BRAND_NAME, BRAND_NAME);
      }
    };

    syncTitle();
    const titleElement = document.querySelector("title");
    if (!titleElement) return;

    const observer = new MutationObserver(syncTitle);
    observer.observe(titleElement, { childList: true, subtree: true, characterData: true });
    return () => observer.disconnect();
  }, [pathname]);

  return null;
}

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold">Página não encontrada</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          O conteúdo que você procura não existe ou foi movido.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Voltar ao início
          </Link>
        </div>
      </div>
    </div>
  );
}

/** Arquivo de uma versão anterior do app que não existe mais (atualização no meio do uso). */
function isStaleChunkError(error: unknown) {
  const msg = String((error as Error)?.message ?? error ?? "");
  return /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module/i.test(msg);
}

/** Recarrega a página uma vez (no máximo a cada 30 s) para pegar a versão nova. */
function reloadOnce() {
  if (typeof window === "undefined") return false;
  const KEY = "rsm:reload-after-update";
  try {
    const last = Number(sessionStorage.getItem(KEY) ?? 0);
    if (Date.now() - last < 30_000) return false;
    sessionStorage.setItem(KEY, String(Date.now()));
  } catch {
    /* sem sessionStorage: recarrega mesmo assim */
  }
  window.location.reload();
  return true;
}

function ErrorComponent({ error, reset }: { error: Error; reset: () => void }) {
  console.error(error);
  const router = useRouter();
  // Atualização do app no meio do uso: recarrega sozinho em vez de mostrar erro.
  useEffect(() => {
    if (isStaleChunkError(error)) reloadOnce();
  }, [error]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight">Algo deu errado</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Tente novamente em instantes ou volte para a página inicial.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90"
          >
            Tentar novamente
          </button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium hover:bg-accent"
          >
            Início
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: BRAND_NAME },
      { name: "description", content: "Centralize toda a gestão de clientes de social media em um único sistema." },
      { name: "theme-color", content: "#42145d" },
      { property: "og:title", content: BRAND_NAME },
      { property: "og:description", content: "Centralize toda a gestão de clientes de social media em um único sistema." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "twitter:title", content: BRAND_NAME },
      { name: "twitter:description", content: "Centralize toda a gestão de clientes de social media em um único sistema." },
      { property: "og:image", content: "https://rsmmarketing.com.br/rsm-logo.png" },
      { name: "twitter:image", content: "https://rsmmarketing.com.br/rsm-logo.png" },
    ],
    links: [
      { rel: "icon", href: "/favicon.svg?v=calendar-20261019", type: "image/svg+xml" },
      { rel: "stylesheet", href: appCss },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Poppins:wght@400;500;600;700&display=swap",
      },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="pt-BR" suppressHydrationWarning>
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

/**
 * Depois de uma atualização do app, uma aba aberta antes dela pede arquivos que
 * não existem mais e a tela fica parada carregando. Nesse caso recarrega a
 * página uma vez, sozinha, em vez de a pessoa precisar atualizar.
 */
function ReloadOnStaleAssets() {
  useEffect(() => {
    const onPreloadError = (event: Event) => {
      event.preventDefault();
      reloadOnce();
    };
    const onRejection = (event: PromiseRejectionEvent) => {
      if (isStaleChunkError(event.reason)) reloadOnce();
    };
    window.addEventListener("vite:preloadError", onPreloadError);
    window.addEventListener("unhandledrejection", onRejection);
    return () => {
      window.removeEventListener("vite:preloadError", onPreloadError);
      window.removeEventListener("unhandledrejection", onRejection);
    };
  }, []);
  return null;
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();

  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider defaultTheme="dark">
        <AuthProvider>
          <BrandTitleSync />
          <ReloadOnStaleAssets />
          <Outlet />
          <Toaster richColors position="bottom-right" closeButton duration={5000} />
        </AuthProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}
