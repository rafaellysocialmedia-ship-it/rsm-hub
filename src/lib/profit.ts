/** Lucro por cliente (Lote 14): tipos e formatação do relatório. */
export type ProfitClientRow = {
  month: string;
  client_id: string;
  name: string;
  internal: boolean;
  active: boolean;
  hours: number;
  /** Lote 15c: horas lançadas com o cliente congelado e entregas continuando. */
  negotiation_hours?: number;
  planned_hours: number | null;
  revenue: number;
  hour_cost: number;
  direct: number;
  fixed_share: number;
  profit: number;
  margin: number | null;
  no_rate: boolean;
};

export type ProfitAgencyRow = {
  month: string;
  revenue: number;
  hour_cost: number;
  direct: number;
  fixed: number;
  profit: number;
  margin: number | null;
  total_hours: number;
  billable_hours: number;
  internal_hours: number;
  utilization: number | null;
  avg_hour_cost: number | null;
};

export type ProfitReport = {
  first_month: string;
  last_month: string;
  margin_alert_pct: number;
  missing_rates: string[];
  clients: ProfitClientRow[];
  agency: ProfitAgencyRow[];
};

export const brl = (v: number | null | undefined) =>
  Number(v ?? 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export const pct = (v: number | null | undefined) =>
  v == null ? "—" : `${Number(v).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;

const MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
export const monthShort = (iso: string) => `${MONTHS[Number(iso.slice(5, 7)) - 1]}/${iso.slice(2, 4)}`;
export const monthLong = (iso: string) =>
  new Date(iso.slice(0, 7) + "-15T12:00:00").toLocaleDateString("pt-BR", { month: "long", year: "numeric" });

export const COST_CATEGORIES: Record<string, string> = {
  freelancer: "Freelancer",
  stock: "Banco de imagens",
  tool: "Ferramenta só do cliente",
  other: "Outro",
};
