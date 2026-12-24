import { createFileRoute } from "@tanstack/react-router";
import { supabaseAs } from "@/lib/approval-email.server";
import { cleanFolderName, creativeMonths, DRIVE_FOLDER_TYPE } from "@/lib/drive-folder";
import { driveScriptConfigured, runDriveScript } from "@/lib/drive-folder.server";

const json = (b: unknown, s = 200) =>
  new Response(JSON.stringify(b), { status: s, headers: { "Content-Type": "application/json" } });

const MESSAGES: Record<string, string> = {
  unauthorized: "O segredo do script não confere com o do app. Confira o RSM_SECRET no Apps Script.",
  invalid_name: "Nome da pasta inválido.",
  invalid_period: "Período inválido.",
  bad_script_url: "O endereço do script no app está errado. Confira o DRIVE_SCRIPT_URL.",
  bad_response: "O script do Drive não respondeu como esperado. Confira se ele foi implantado como App da Web.",
  needs_public_access: "O Google pediu login para abrir o script. Na implantação, \"Quem pode acessar\" precisa ser \"Qualquer pessoa\".",
  script_error: "O script do Drive deu erro ao criar as pastas.",
};

/**
 * Cria (ou completa) as pastas do cliente no Drive pelo Apps Script e liga o link
 * ao cartão "Pasta no Drive". GET informa se a integração está configurada.
 * Só equipe com permissão de edição em Clientes para esse cliente.
 */
export const Route = createFileRoute("/api/drive/create-client-folder")({
  server: {
    handlers: {
      GET: async () => json({ configured: driveScriptConfigured() }),
      POST: async ({ request }) => {
        const token = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
        if (!token) return new Response("Unauthorized", { status: 401 });
        const sb = supabaseAs(token);
        const { data: u } = await sb.auth.getUser(token);
        if (!u.user) return new Response("Unauthorized", { status: 401 });

        const body = (await request.json().catch(() => ({}))) as { clientId?: string; folderName?: string };
        const clientId = String(body.clientId ?? "");
        const folderName = cleanFolderName(String(body.folderName ?? ""));
        if (!/^[0-9a-f-]{36}$/.test(clientId) || !folderName) return json({ error: "Dados inválidos." }, 400);

        const [{ data: admin }, { data: team }, { data: canEdit }] = await Promise.all([
          sb.rpc("has_role", { _user_id: u.user.id, _role: "administrator" }),
          sb.rpc("has_role", { _user_id: u.user.id, _role: "team" }),
          sb.rpc("rsm_gate" as never, { _areas: "clientes", _cid: clientId, _need: 2 } as never),
        ]);
        if (!(admin || team) || !canEdit) return json({ error: "Você não tem permissão para editar este cliente." }, 403);
        if (!driveScriptConfigured()) return json({ error: "A criação de pastas ainda não foi configurada." }, 503);

        const { data: client } = await sb.from("clients").select("id").eq("id", clientId).maybeSingle();
        if (!client) return json({ error: "Cliente não encontrado." }, 404);
        const { data: existing } = await sb
          .from("client_digital_assets")
          .select("id, url")
          .eq("client_id", clientId)
          .eq("asset_type", DRIVE_FOLDER_TYPE)
          .order("created_at", { ascending: true })
          .limit(1);
        if (existing?.[0]?.url) return json({ error: "Este cliente já tem uma pasta ligada." }, 409);

        let result;
        try {
          result = await runDriveScript({ clientName: folderName, ...creativeMonths() });
        } catch {
          return json({ error: "Não foi possível falar com o Google Drive agora. Tente de novo." }, 502);
        }
        if (!result.ok) {
          console.error("drive script", result.error, "detail" in result ? result.detail : "");
          const why = MESSAGES[result.error] ?? "Não foi possível criar as pastas.";
          return json({ error: "detail" in result && result.detail ? `${why} (${result.detail})` : why }, 502);
        }

        const row = existing?.[0];
        const save = row
          ? await sb.from("client_digital_assets").update({ url: result.url, visible_to_client: false, status: "active" } as never).eq("id", row.id)
          : await sb.from("client_digital_assets").insert({
              client_id: clientId,
              asset_type: DRIVE_FOLDER_TYPE,
              label: "Pasta no Drive",
              provider: "Google Drive",
              url: result.url,
              status: "active",
              visible_to_client: false,
              created_by: u.user.id,
            } as never);
        if (save.error) return json({ error: "As pastas foram criadas, mas o link não foi salvo. Cole o link manualmente.", url: result.url }, 500);
        return json({ ok: true, url: result.url, existed: result.existed, created: result.created });
      },
    },
  },
});
