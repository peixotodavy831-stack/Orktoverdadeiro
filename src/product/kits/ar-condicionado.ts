/**
 * Kit pronto de catálogo para técnicos de ar-condicionado.
 *
 * Os preços são pontos de partida para o técnico ajustar, não tabela oficial.
 * A limpeza segue a faixa pública do GetNinjas (R$ 100 a R$ 450, média R$ 250,
 * consultada em 15/12/2026); os demais itens são estimativas e devem ser
 * revisados por quem vende o serviço.
 */
export const AR_CONDICIONADO_PROFESSION = 'Ar-condicionado';
export const AR_CONDICIONADO_CATEGORY = 'Ar-condicionado';

export interface CatalogKitItem {
  name: string;
  description: string;
  unitPrice: number;
  category: string;
}

export const arCondicionadoKit: readonly CatalogKitItem[] = [
  { name: 'Visita técnica e diagnóstico', description: 'Avaliação do aparelho no local e orçamento do reparo.', unitPrice: 80, category: AR_CONDICIONADO_CATEGORY },
  { name: 'Limpeza de split até 12.000 BTU', description: 'Higienização de filtros, serpentina, bandeja e dreno.', unitPrice: 180, category: AR_CONDICIONADO_CATEGORY },
  { name: 'Limpeza de split de 18.000 a 24.000 BTU', description: 'Higienização de filtros, serpentina, bandeja e dreno.', unitPrice: 250, category: AR_CONDICIONADO_CATEGORY },
  { name: 'Instalação de split até 12.000 BTU', description: 'Instalação padrão com até 3 metros de tubulação.', unitPrice: 450, category: AR_CONDICIONADO_CATEGORY },
  { name: 'Instalação de split de 18.000 a 24.000 BTU', description: 'Instalação padrão com até 3 metros de tubulação.', unitPrice: 600, category: AR_CONDICIONADO_CATEGORY },
  { name: 'Metro adicional de tubulação', description: 'Cada metro além do incluído na instalação padrão.', unitPrice: 90, category: AR_CONDICIONADO_CATEGORY },
  { name: 'Carga de gás', description: 'Recarga de gás refrigerante com teste de vazamento.', unitPrice: 250, category: AR_CONDICIONADO_CATEGORY },
  { name: 'Troca de capacitor', description: 'Peça e mão de obra para troca do capacitor.', unitPrice: 150, category: AR_CONDICIONADO_CATEGORY },
  { name: 'Desinstalação de split', description: 'Retirada do aparelho com recolhimento do gás.', unitPrice: 150, category: AR_CONDICIONADO_CATEGORY },
];

const normalized = (value: string) => value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

/** Itens do kit que ainda não existem no catálogo (comparação pelo nome, sem acento e sem caixa). */
export function missingKitItems(existingNames: readonly string[], kit: readonly CatalogKitItem[] = arCondicionadoKit): CatalogKitItem[] {
  const existing = new Set(existingNames.map(normalized));
  return kit.filter(item => !existing.has(normalized(item.name)));
}

/** Mostra a oferta do kit para quem é de ar-condicionado, ou para qualquer catálogo ainda vazio. */
export function shouldOfferKit(profession: string | undefined, existingNames: readonly string[]): boolean {
  if (missingKitItems(existingNames).length === 0) return false;
  if (existingNames.length === 0) return true;
  return normalized(profession || '').includes('ar-condicionado') || normalized(profession || '').includes('refrigera');
}
