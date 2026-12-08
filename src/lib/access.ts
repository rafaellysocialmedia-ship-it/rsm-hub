/**
 * Lote 16: papéis × áreas. O banco é a fonte das regras (políticas e funções);
 * aqui fica só o espelho para o menu e as telas.
 */
export const ACCESS_AREAS = [
  { key: "inicio", label: "Início" },
  { key: "clientes", label: "Clientes" },
  { key: "conteudo", label: "Conteúdo" },
  { key: "aprovacoes", label: "Aprovações" },
  { key: "tarefas", label: "Tarefas" },
  { key: "reunioes", label: "Reuniões" },
  { key: "resultados", label: "Resultados" },
  { key: "relatorios", label: "Relatórios" },
  { key: "trafego", label: "Tráfego" },
  { key: "comercial", label: "Comercial", sensitive: true },
  { key: "financeiro", label: "Financeiro", sensitive: true },
  { key: "retencao", label: "Saídas e congelados", sensitive: true },
  { key: "acessos", label: "Acessos e senhas", sensitive: true },
  { key: "configuracoes", label: "Configurações", sensitive: true },
] as const;

export type AccessArea = (typeof ACCESS_AREAS)[number]["key"];
export type AccessLevel = 0 | 1 | 2;

export const LEVEL_LABEL: Record<AccessLevel, string> = { 0: "Nenhum", 1: "Ver", 2: "Editar" };

export const AREA_HINT: Partial<Record<AccessArea, string>> = {
  relatorios: "Editar = preparar o rascunho. Enviar relatório é sempre só do administrador.",
  financeiro: "Financeiro inteiro, valores de plano e contrato, margem, custo/hora, pró-labore e lucro por cliente.",
  retencao: "Motivo de saída, negociação de congelados e a aba Retenção.",
  acessos: "Senhas dos clientes atribuídos. Cada senha vista fica registrada.",
  configuracoes: "Equipe, permissões e ajustes do sistema.",
};

/** Mesmo mapeamento de rsm_private.module_area no banco. */
export function moduleArea(module: string): AccessArea {
  if (module.startsWith("finance")) return "financeiro";
  if (module.startsWith("commercial")) return "comercial";
  if (module.startsWith("retention")) return "retencao";
  if (module.startsWith("social.approvals")) return "aprovacoes";
  if (module.startsWith("social.analytics")) return "resultados";
  if (module.startsWith("social.reports")) return "relatorios";
  if (module.startsWith("social")) return "conteudo";
  if (module.startsWith("traffic")) return "trafego";
  if (module.startsWith("workspace.tasks")) return "tarefas";
  if (module.startsWith("workspace.meetings")) return "reunioes";
  if (module.startsWith("workspace.clients") || module.startsWith("management.clients")) return "clientes";
  if (module.startsWith("workspace.vault")) return "acessos";
  if (module.startsWith("workspace.library")) return "conteudo";
  if (module.startsWith("workspace.profile")) return "inicio";
  if (module.startsWith("workspace.dashboard") || module === "workspace" || module.startsWith("academy")) return "inicio";
  return "configuracoes";
}

export type MyAccess = {
  is_admin: boolean;
  is_staff: boolean;
  active: boolean;
  freelancer: boolean;
  see_all_clients: boolean;
  roles: string[];
  areas: Record<AccessArea, AccessLevel>;
};
