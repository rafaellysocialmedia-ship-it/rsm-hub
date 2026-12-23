/** Criação rápida de publicação (calendário): tempo padrão por tipo de peça e redes do contrato. */
import type { Activity } from "@/lib/time-tracking";

/** Minutos registrados automaticamente por tipo de peça (pode ajustar no próprio post antes de salvar). */
export const FORMAT_MINUTES: Record<string, { minutes: number; activity: Activity; label: string }> = {
  Feed: { minutes: 60, activity: "design", label: "Post" },
  Carrossel: { minutes: 120, activity: "design", label: "Carrossel" },
  Reels: { minutes: 180, activity: "video", label: "Reels" },
  Story: { minutes: 20, activity: "design", label: "Story" },
  "Vídeo": { minutes: 180, activity: "video", label: "Vídeo" },
};

export const QUICK_FORMATS = ["Feed", "Carrossel", "Reels", "Story", "Vídeo"] as const;

const norm = (s: string | null | undefined) =>
  (s ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();

/** Plano do cliente (texto livre na ficha) → plano cadastrado no Financeiro, por chave ou nome. */
export function matchPlan<T extends { key: string; name: string }>(plan: string | null | undefined, plans: T[]): T | undefined {
  const p = norm(plan);
  if (!p) return undefined;
  return plans.find((x) => norm(x.key) === p || norm(x.name) === p) ?? plans.find((x) => p.startsWith(norm(x.key)) || norm(x.key).startsWith(p));
}

/** Redes que valem para o cliente: as do plano; se o plano não lista, as contas cadastradas; senão Instagram. */
export function contractNetworks(planNetworks: string[] | null | undefined, accountPlatforms: string[]): { networks: string[]; source: "plano" | "contas" | "padrao" } {
  const clean = (l: string[]) => [...new Set(l.map((s) => s.trim()).filter(Boolean))];
  const fromPlan = clean(planNetworks ?? []);
  if (fromPlan.length) return { networks: fromPlan, source: "plano" };
  const fromAccounts = clean(accountPlatforms);
  if (fromAccounts.length) return { networks: fromAccounts, source: "contas" };
  return { networks: ["Instagram"], source: "padrao" };
}

/** Texto simples → HTML do editor (um parágrafo por linha). */
export function plainToHtml(text: string) {
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return text
    .split(/\n/)
    .map((l) => (l.trim() ? `<p>${esc(l)}</p>` : "<p></p>"))
    .join("");
}
