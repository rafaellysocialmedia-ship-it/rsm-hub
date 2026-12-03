import { createFileRoute } from "@tanstack/react-router";
import { igConfigured } from "@/lib/instagram.server";

/** Só diz se o app do Instagram está configurado no servidor (sem revelar nenhum valor). */
export const Route = createFileRoute("/api/instagram/status")({
  server: {
    handlers: {
      GET: async () =>
        new Response(JSON.stringify({ configured: igConfigured() }), {
          headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
        }),
    },
  },
});
