/** Chamada ao Apps Script da Rafa que cria as pastas do cliente no Google Drive. */

export function driveScriptConfigured() {
  return !!process.env.DRIVE_SCRIPT_URL && !!process.env.DRIVE_SCRIPT_SECRET;
}

export type DriveScriptResult =
  | { ok: true; id: string; url: string; existed: boolean; created: number }
  | { ok: false; error: string; detail?: string };

export async function runDriveScript(input: { clientName: string; year: number; months: number[] }) {
  const url = process.env.DRIVE_SCRIPT_URL ?? "";
  if (!/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(url)) {
    return { ok: false, error: "bad_script_url" } as DriveScriptResult;
  }
  // O Apps Script responde ao POST com um redirecionamento (302) para o resultado,
  // que precisa ser buscado com GET. Fazemos isso à mão para não depender do fetch.
  const first = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify({ ...input, secret: process.env.DRIVE_SCRIPT_SECRET }),
    redirect: "manual",
  });
  let res = first;
  const location = first.headers.get("location");
  if (first.status >= 300 && first.status < 400 && location) {
    res = await fetch(location, { method: "GET", redirect: "follow" });
  }
  const text = await res.text();
  try {
    return JSON.parse(text) as DriveScriptResult;
  } catch {
    const login = /accounts\.google\.com|ServiceLogin|<title>[^<]*(Sign in|Fazer login)/i.test(text);
    return {
      ok: false,
      error: login ? "needs_public_access" : "bad_response",
      detail: `POST ${first.status} → ${res.status}${location ? " (redirecionado)" : ""}`,
    } as DriveScriptResult;
  }
}
