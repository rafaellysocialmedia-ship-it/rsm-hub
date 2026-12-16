// Arquivo leve (sem componentes) para as rotas de Conteúdo validarem a URL sem
// carregar a tela inteira no pacote inicial do app.
export type ViewMode = "calendar" | "list" | "kanban" | "timeline" | "table";

/** Abas da área Conteúdo: o Calendário reúne Mês/Semana/Dia, Lista e Timeline;
 *  o Quadro reúne Kanban e Tabela. */
export const POSTS_SECTIONS = {
  calendario: { title: "Calendário", path: "/conteudo/calendario", views: ["calendar", "list", "timeline"] as ViewMode[] },
  quadro: { title: "Quadro", path: "/conteudo/quadro", views: ["kanban", "table"] as ViewMode[] },
} as const;
export type PostsSection = keyof typeof POSTS_SECTIONS;

export function validatePostsSearch(section: PostsSection) {
  return (s: Record<string, unknown>): { view?: ViewMode } & Record<string, unknown> => ({
    ...s,
    view: (POSTS_SECTIONS[section].views as string[]).includes(String(s.view))
      ? (String(s.view) as ViewMode)
      : undefined,
  });
}
