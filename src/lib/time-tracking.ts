/** Registro de horas (Lote 14): atividades, formatação e atividade sugerida automaticamente. */

export type Activity =
  | "planning"
  | "copy"
  | "design"
  | "video"
  | "recording"
  | "review"
  | "meeting"
  | "support"
  | "traffic"
  | "report"
  | "internal";

export const ACTIVITIES: { value: Activity; label: string }[] = [
  { value: "planning", label: "Planejamento" },
  { value: "copy", label: "Criação de texto" },
  { value: "design", label: "Design" },
  { value: "video", label: "Edição de vídeo" },
  { value: "recording", label: "Gravação" },
  { value: "review", label: "Revisão" },
  { value: "meeting", label: "Reunião" },
  { value: "support", label: "Atendimento/WhatsApp" },
  { value: "traffic", label: "Tráfego" },
  { value: "report", label: "Relatório" },
  { value: "internal", label: "Interno (sem cliente)" },
];

export const activityLabel = (a: string) => ACTIVITIES.find((x) => x.value === a)?.label ?? a;

export const DURATION_SHORTCUTS = [
  { minutes: 15, label: "15 min" },
  { minutes: 30, label: "30 min" },
  { minutes: 60, label: "1 h" },
  { minutes: 120, label: "2 h" },
];

/** 95 → "1h35", 30 → "30 min", 120 → "2h". */
export function fmtMinutes(min: number) {
  const m = Math.round(min);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  return r ? `${h}h${String(r).padStart(2, "0")}` : `${h}h`;
}

/** 7.5 → "7,5 h" */
export const fmtHours = (h: number | null | undefined) =>
  `${Number(h ?? 0).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} h`;

/** Cronômetro: segundos → "1:05:09" / "05:09". */
export function fmtElapsed(sec: number) {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${String(m).padStart(2, "0")}:${ss}`;
}

/** Atividade provável de um post, pelo formato e pela etapa. */
export function activityForPost(status: string | null | undefined, format: string | null | undefined): Activity {
  const f = (format ?? "").toLowerCase();
  const video = /reel|v[ií]deo|video|tiktok|short/.test(f);
  switch (status) {
    case "idea":
      return "planning";
    case "recording":
      return "recording";
    case "review":
    case "changes_requested":
      return "review";
    case "editing":
      return video ? "video" : "design";
    default:
      return video ? "video" : "design";
  }
}

/** Atividade provável de uma tarefa, pelas palavras do título. */
export function activityForTask(title: string | null | undefined): Activity {
  const t = (title ?? "").toLowerCase();
  if (/reuni|call|alinhamento/.test(t)) return "meeting";
  if (/legenda|roteiro|texto|copy|caption/.test(t)) return "copy";
  if (/edi[çc][ãa]o|editar|v[ií]deo|reels?/.test(t)) return "video";
  if (/grava/.test(t)) return "recording";
  if (/arte|design|criativo|carrossel|banner/.test(t)) return "design";
  if (/revis|ajuste|aprova/.test(t)) return "review";
  if (/an[úu]ncio|campanha|tr[áa]fego|ads/.test(t)) return "traffic";
  if (/relat[óo]rio|m[ée]tric/.test(t)) return "report";
  if (/whats|atendimento|responder|cliente pediu/.test(t)) return "support";
  return "planning";
}

/** Segunda-feira da semana de uma data (AAAA-MM-DD). */
export function weekStart(iso: string) {
  const d = new Date(iso + "T12:00:00");
  const day = (d.getDay() + 6) % 7;
  d.setDate(d.getDate() - day);
  return d.toLocaleDateString("en-CA");
}

export function addDaysISO(iso: string, n: number) {
  const d = new Date(iso + "T12:00:00");
  d.setDate(d.getDate() + n);
  return d.toLocaleDateString("en-CA");
}

export const todayFortaleza = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Fortaleza" });
