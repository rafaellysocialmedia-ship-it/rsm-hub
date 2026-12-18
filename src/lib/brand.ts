/**
 * Marca da agência (Lote 17). Tudo o que o cliente vê — login, portal, links de
 * aprovação e do mês, relatório, e-mails e mensagens — lê daqui. O app interno
 * da equipe continua com a identidade RSM.
 */

export type Brand = {
  agency_name: string;
  logo_light_url: string | null;
  logo_dark_url: string | null;
  favicon_url: string | null;
  color_base: string;
  color_accent: string;
  font_family: string;
  email_signature: string | null;
  whatsapp_support: string | null;
  portal_domain: string | null;
  portal_domain_active: boolean;
};

/** Configuração completa (só admin e servidor): inclui remetente e resposta. */
export type BrandSettings = Brand & {
  email_from_name: string;
  email_from_address: string;
  email_reply_to: string | null;
};

/** A marca RSM de hoje. Sem configuração salva, tudo fica exatamente assim. */
export const DEFAULT_BRAND: Brand = {
  agency_name: "RSM Marketing",
  logo_light_url: null,
  logo_dark_url: null,
  favicon_url: null,
  color_base: "#42145D",
  color_accent: "#9100E6",
  font_family: "Poppins",
  email_signature: null,
  whatsapp_support: null,
  portal_domain: "portal.rsmmarketing.com.br",
  portal_domain_active: false,
};

export const DEFAULT_LOGO_LIGHT = "/rsm-logo.png";
export const DEFAULT_LOGO_DARK = "/rsm-logo-white.png";
export const DEFAULT_FAVICON = "/favicon.svg?v=calendar-20261019";
export const APP_ORIGIN = "https://app.rsmmarketing.com.br";

export const BRAND_FONTS = [
  "Poppins",
  "Inter",
  "Montserrat",
  "Roboto",
  "Open Sans",
  "Lato",
  "Nunito",
  "Raleway",
  "DM Sans",
  "Playfair Display",
] as const;

export function normalizeBrand(raw: Partial<Brand> | null | undefined): Brand {
  const b = { ...DEFAULT_BRAND, ...(raw ?? {}) } as Brand;
  const hex = (v: string, fb: string) => (/^#[0-9a-f]{6}$/i.test(v ?? "") ? v.toUpperCase() : fb);
  return {
    ...b,
    agency_name: b.agency_name?.trim() || DEFAULT_BRAND.agency_name,
    color_base: hex(b.color_base, DEFAULT_BRAND.color_base),
    color_accent: hex(b.color_accent, DEFAULT_BRAND.color_accent),
    font_family: b.font_family?.trim() || DEFAULT_BRAND.font_family,
    portal_domain_active: !!b.portal_domain_active && !!cleanDomain(b.portal_domain),
  };
}

/** "https://Portal.x.com/" → "portal.x.com" */
export function cleanDomain(v: string | null | undefined) {
  const d = (v ?? "").trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "");
  return /^[a-z0-9.-]+\.[a-z]{2,}$/.test(d) ? d : "";
}

/** Endereço base dos links do cliente (aprovação, relatório, pagamento, portal). */
export function clientOrigin(brand: Brand, fallback: string) {
  const d = cleanDomain(brand.portal_domain);
  return brand.portal_domain_active && d ? `https://${d}` : fallback.replace(/\/$/, "");
}

export function logoLight(brand: Brand) {
  return brand.logo_light_url || DEFAULT_LOGO_LIGHT;
}
export function logoDark(brand: Brand) {
  return brand.logo_dark_url || DEFAULT_LOGO_DARK;
}

/** Caminho relativo vira absoluto (e-mails precisam do endereço completo). */
export function absoluteUrl(url: string, origin = APP_ORIGIN) {
  return /^https?:\/\//.test(url) ? url : `${origin.replace(/\/$/, "")}${url.startsWith("/") ? "" : "/"}${url}`;
}

export function fontStack(font: string) {
  return `"${font.replace(/"/g, "")}", ui-sans-serif, system-ui, sans-serif`;
}

export function googleFontHref(font: string) {
  return `https://fonts.googleapis.com/css2?family=${encodeURIComponent(font).replace(/%20/g, "+")}:wght@400;500;600;700&display=swap`;
}

// ---------------------------------------------------------------------------
// Contraste (WCAG). Texto comum precisa de 4,5:1.

function channel(c: number) {
  const s = c / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}
function luminance(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  return 0.2126 * channel((n >> 16) & 255) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255);
}
export function contrastRatio(a: string, b: string) {
  const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
}

/** Escurece a cor aos poucos até ter contraste suficiente com o branco. */
export function darkenUntilReadable(hex: string, against = "#FFFFFF", min = 4.5) {
  let n = parseInt(hex.slice(1), 16);
  let [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  for (let i = 0; i < 40 && contrastRatio(toHex(r, g, b), against) < min; i++) {
    r = Math.round(r * 0.92);
    g = Math.round(g * 0.92);
    b = Math.round(b * 0.92);
  }
  return toHex(r, g, b);
}
function toHex(r: number, g: number, b: number) {
  return `#${[r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("")}`.toUpperCase();
}

export type ContrastIssue = { where: string; ratio: number; suggestion: string; field: "color_base" | "color_accent" };

/** Combinações em que a marca aparece: texto branco sobre as cores e cor sobre branco. */
export function contrastIssues(brand: Pick<Brand, "color_base" | "color_accent">): ContrastIssue[] {
  const out: ContrastIssue[] = [];
  const base = contrastRatio(brand.color_base, "#FFFFFF");
  if (base < 4.5)
    out.push({
      where: "Texto branco sobre a cor base (cabeçalhos, botões e título dos e-mails)",
      ratio: base,
      suggestion: darkenUntilReadable(brand.color_base),
      field: "color_base",
    });
  const accent = contrastRatio(brand.color_accent, "#FFFFFF");
  if (accent < 4.5)
    out.push({
      where: "Texto branco sobre a cor de destaque e links em fundo branco",
      ratio: accent,
      suggestion: darkenUntilReadable(brand.color_accent),
      field: "color_accent",
    });
  return out;
}

// ---------------------------------------------------------------------------
// E-mails

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Variáveis prontas para montar os e-mails com a marca. */
export function emailBrand(brand: Brand) {
  const appUrl = ((typeof process !== "undefined" && process.env?.APP_URL) || APP_ORIGIN).replace(/\/$/, "");
  const whats = (brand.whatsapp_support ?? "").replace(/\D/g, "");
  const waNumber = whats ? (whats.length <= 11 ? `55${whats}` : whats) : "";
  const signature = (brand.email_signature ?? "").trim();
  return {
    name: esc(brand.agency_name),
    base: brand.color_base,
    accent: brand.color_accent,
    font: esc(fontStack(brand.font_family)).replace(/&quot;/g, "'"),
    logoDark: esc(absoluteUrl(logoDark(brand), appUrl)),
    /** Assinatura e WhatsApp do atendimento no rodapé (só quando preenchidos). */
    footerHtml:
      (signature ? `<p style="margin:0 0 8px;white-space:pre-line">${esc(signature)}</p>` : "") +
      (waNumber
        ? `<p style="margin:0"><a href="https://wa.me/${waNumber}" style="color:${brand.color_accent}">Falar no WhatsApp</a></p>`
        : ""),
    footerText: [signature, waNumber ? `WhatsApp: https://wa.me/${waNumber}` : ""].filter(Boolean).join("\n"),
  };
}

/**
 * No navegador: endereço para os links do cliente, com a marca guardada pelo
 * useBrand(). Sem marca guardada, usa o endereço atual.
 */
export function currentClientOrigin() {
  if (typeof window === "undefined") return APP_ORIGIN;
  try {
    const raw = localStorage.getItem("rsm:brand");
    if (raw) return clientOrigin(normalizeBrand(JSON.parse(raw)), window.location.origin);
  } catch {
    /* sem armazenamento */
  }
  return window.location.origin;
}
