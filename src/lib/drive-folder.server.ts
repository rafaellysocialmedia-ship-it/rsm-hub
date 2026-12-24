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
  // O Apps Script responde com um redirecionamento para o resultado; o fetch segue sozinho.
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify({ ...input, secret: process.env.DRIVE_SCRIPT_SECRET }),
    redirect: "follow",
  });
  const text = await res.text();
  try {
    return JSON.parse(text) as DriveScriptResult;
  } catch {
    return { ok: false, error: "bad_response", detail: `HTTP ${res.status}` } as DriveScriptResult;
  }
}
