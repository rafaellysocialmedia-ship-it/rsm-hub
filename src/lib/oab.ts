/**
 * Regras de publicidade da advocacia (Provimento 205/2021 do Conselho Federal da OAB).
 * Usadas pela IA ao escrever para clientes advogados e, no Lote 20, pelo checklist da Revisão interna.
 */
export const OAB_RULES = [
  "Não prometer resultado nem garantir êxito (nada de \"garantido\", \"ganhe sua causa\", \"100%\").",
  "Não fazer captação de clientela nem oferta direta de serviços (nada de \"contrate\", \"fale com um advogado agora\", promoções).",
  "Não mencionar preços, honorários, valores, descontos, consulta grátis ou formas de pagamento.",
  "Sem ostentação (bens, padrão de vida, carros, viagens) e sem sensacionalismo.",
  "Não expor casos ou clientes sem autorização expressa; nunca identificar partes.",
  "Conteúdo informativo, sóbrio e educativo; CTA só para conteúdo (ler o artigo, salvar, comentar dúvida), nunca para contratar.",
] as const;

export function isLawyerSegment(segment: string | null | undefined) {
  return !!segment && /^advogad/i.test(segment.trim());
}
