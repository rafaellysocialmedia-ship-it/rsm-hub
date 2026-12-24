/** Tipo usado em client_digital_assets para a pasta do cliente no Google Drive. */
export const DRIVE_FOLDER_TYPE = "drive_folder";

export type DriveFolderCheck =
  | { ok: true; url: string; folderId: string }
  | { ok: false; error: string };

const FOLDER_PATH = /^\/drive\/(?:u\/\d+\/)?(?:mobile\/)?folders\/([A-Za-z0-9_-]{10,})\/?$/;

/**
 * Aceita só link de pasta do Google Drive (https://drive.google.com/drive/.../folders/ID)
 * e devolve o link limpo, sem "?usp=sharing" e sem o número da conta (/u/0/).
 */
export function checkDriveFolderUrl(raw: string): DriveFolderCheck {
  const text = raw.trim();
  if (!text) return { ok: false, error: "Cole o link da pasta do Drive." };
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return { ok: false, error: "Isso não parece um link. Copie o endereço da pasta no Drive e cole aqui." };
  }
  if (url.protocol !== "https:" || url.hostname !== "drive.google.com") {
    return { ok: false, error: "O link precisa ser do Google Drive (https://drive.google.com/...)." };
  }
  const match = url.pathname.match(FOLDER_PATH);
  if (!match) {
    return {
      ok: false,
      error: url.pathname.includes("/file/") || url.pathname.startsWith("/open")
        ? "Esse link é de um arquivo, não de uma pasta. Abra a pasta do cliente no Drive e copie o link dela."
        : "Esse link não é de uma pasta do Drive. O endereço deve ter /drive/folders/ no meio.",
    };
  }
  const folderId = match[1];
  // Pastas antigas compartilhadas podem precisar da resourcekey para abrir.
  const key = url.searchParams.get("resourcekey");
  const clean = `https://drive.google.com/drive/folders/${folderId}${key ? `?resourcekey=${encodeURIComponent(key)}` : ""}`;
  return { ok: true, url: clean, folderId };
}
