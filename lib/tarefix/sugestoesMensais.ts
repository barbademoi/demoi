import type { Sugestao, Sugestoes } from '@/lib/tarefix/sugestoes'

/**
 * Sugestões prontas de tarefas QUINZENAIS e MENSAIS para a equipe da
 * barbearia (lista fixa). Aparecem junto das sugestões da barbearia de
 * referência, num grupo próprio. Ids com "rotina-" (como as do dono): a
 * cópia vem daqui, não do banco. A quinzenal começa na semana em que for
 * adicionada (acoes.ts troca a `base`).
 */
const SEG_A_SAB = [1, 2, 3, 4, 5, 6]
export const GRUPO_MENSAIS = 'Do mês e da quinzena'

const M = (id: string, titulo: string, o: Partial<Sugestao>): Sugestao => ({
  id: `rotina-mensal-${id}`,
  grupo: GRUPO_MENSAIS,
  titulo,
  descricao: null,
  dias_semana: SEG_A_SAB,
  horario_inicio: null,
  horario_limite: null,
  tempo_estimado_min: null,
  continua: false,
  peso: 1,
  exige_foto: false,
  checklist: [],
  prazo_dias: 2,
  ...o,
})

export const SUGESTOES_MENSAIS: Sugestao[] = [
  M('laminas', 'Afiar ou trocar as lâminas das máquinas', {
    repeticao: { tipo: 'quinzenal', base: '2026-01-05' },
    dias_semana: [1],
    tempo_estimado_min: 20,
    checklist: ['Máquinas de corte', 'Máquinas de acabamento', 'Lubrificar as lâminas'],
  }),
  M('toalhas', 'Conferir e repor o estoque de toalhas e capas', {
    repeticao: { tipo: 'mensal_dia', dias: [1, 15] },
    tempo_estimado_min: 15,
    checklist: ['Toalhas', 'Capas', 'Golas descartáveis', 'Avisar o que falta'],
  }),
  M('cadeiras', 'Limpeza profunda das cadeiras e lavatórios', {
    repeticao: { tipo: 'mensal_posicao', semana: 1, dia: 1 },
    tempo_estimado_min: 40,
    peso: 2,
    exige_foto: true,
    checklist: ['Estofado das cadeiras', 'Base e rodízios', 'Lavatórios e ralos', 'Espelhos e bancadas'],
  }),
  M('validade', 'Conferir a validade dos produtos', {
    repeticao: { tipo: 'mensal_dia', dias: [1] },
    prazo_dias: 4,
    tempo_estimado_min: 20,
    checklist: ['Pomadas e ceras', 'Shampoos e condicionadores', 'Loções e pós-barba', 'Produtos de venda'],
  }),
  M('ar', 'Limpar os filtros do ar-condicionado', {
    repeticao: { tipo: 'mensal_dia', dias: [15] },
    prazo_dias: 4,
    tempo_estimado_min: 20,
    exige_foto: true,
  }),
  M('inventario', 'Contar o estoque dos produtos de venda', {
    repeticao: { tipo: 'mensal_dia', dias: [-1] },
    tempo_estimado_min: 30,
    peso: 2,
    descricao: 'Anote quanto tem de cada produto e o que precisa comprar.',
  }),
  M('deposito', 'Organizar o depósito e tirar o que não usa', {
    repeticao: { tipo: 'mensal_posicao', semana: -1, dia: 5 },
    tempo_estimado_min: 30,
  }),
]

/** Junta o grupo das mensais às sugestões da barbearia de referência (ou cria a lista só com elas). */
export function comSugestoesMensais(s: Sugestoes | null): Sugestoes {
  const base = s ?? { origem: 'Tarefix', empresaId: '', grupos: [], total: 0 }
  const grupos = [...base.grupos.filter((g) => g.nome !== GRUPO_MENSAIS), { nome: GRUPO_MENSAIS, itens: SUGESTOES_MENSAIS }]
  return { ...base, grupos, total: base.total + SUGESTOES_MENSAIS.length }
}
