import type { Sugestao, Sugestoes } from '@/lib/tarefix/sugestoes'

/**
 * Tarefas que o dono já criou para alguém da equipe viram opção para os
 * outros: aparecem no "Sugestões" como o grupo "Da sua equipe", com o nome de
 * quem já faz. A mesma tarefa (mesmo título) em várias pessoas aparece uma vez
 * só. Arquivo sem dependências de servidor: o modal (cliente) usa o nome do grupo.
 */
export const GRUPO_EQUIPE = 'Da sua equipe'

export type ModeloDaEquipe = {
  id: string
  colaborador_id: string
  titulo: string
  descricao: string | null
  dias_semana: number[]
  horario_inicio: string | null
  horario_limite: string | null
  tempo_estimado_min: number | null
  continua: boolean | null
  peso: number | null
  exige_foto: boolean | null
  checklist?: string[] | null
  repeticao?: unknown
  prazo_dias?: number | null
  ativo?: boolean | null
}

const normalizar = (t: string) =>
  t
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()

/** "Pedro", "Pedro e Ana", "Pedro, Ana e Caio", "Pedro, Ana e mais 3". */
export function juntarNomes(nomes: string[]): string {
  if (nomes.length <= 1) return nomes[0] ?? ''
  if (nomes.length <= 3) return `${nomes.slice(0, -1).join(', ')} e ${nomes[nomes.length - 1]}`
  return `${nomes.slice(0, 2).join(', ')} e mais ${nomes.length - 2}`
}

/**
 * Monta os itens do grupo "Da sua equipe".
 * @param nomes id do colaborador → primeiro nome (só a equipe; o "Eu" do dono fica de fora)
 * @param atualId quem está sendo editado: as tarefas dele não entram
 */
export function grupoDaEquipe(modelos: ModeloDaEquipe[], nomes: Record<string, string>, atualId: string): Sugestao[] {
  const porTitulo = new Map<string, { item: Sugestao; quem: string[] }>()
  for (const m of modelos) {
    const nome = nomes[m.colaborador_id]
    if (!nome || m.colaborador_id === atualId || m.ativo === false || !m.titulo?.trim()) continue
    const chave = normalizar(m.titulo)
    const ja = porTitulo.get(chave)
    if (ja) {
      if (!ja.quem.includes(nome)) ja.quem.push(nome)
      continue
    }
    porTitulo.set(chave, {
      quem: [nome],
      item: {
        id: m.id,
        grupo: GRUPO_EQUIPE,
        titulo: m.titulo,
        descricao: m.descricao,
        dias_semana: m.dias_semana,
        horario_inicio: m.horario_inicio,
        horario_limite: m.horario_limite,
        tempo_estimado_min: m.tempo_estimado_min,
        continua: Boolean(m.continua),
        peso: m.peso || 1,
        exige_foto: Boolean(m.exige_foto),
        checklist: m.checklist ?? [],
        repeticao: m.repeticao ?? null,
        prazo_dias: m.prazo_dias ?? 0,
      },
    })
  }
  // as do dia todo primeiro, depois por horário (sem horário no fim), como nas outras sugestões
  return Array.from(porTitulo.values())
    .map(({ item, quem }) => ({ ...item, quem: juntarNomes(quem) }))
    .sort((a, b) => Number(b.continua) - Number(a.continua) || (a.horario_inicio ?? '99').localeCompare(b.horario_inicio ?? '99') || a.titulo.localeCompare(b.titulo, 'pt-BR'))
}

/** Põe o grupo "Da sua equipe" em primeiro lugar nas sugestões. */
export function comGrupoDaEquipe(s: Sugestoes, itens: Sugestao[]): Sugestoes {
  const resto = s.grupos.filter((g) => g.nome !== GRUPO_EQUIPE)
  if (itens.length === 0) return { ...s, grupos: resto }
  return { ...s, grupos: [{ nome: GRUPO_EQUIPE, itens }, ...resto], total: s.total + itens.length }
}
