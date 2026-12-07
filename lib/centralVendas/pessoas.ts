import { avaliarAcesso } from '@/lib/assinatura/acesso'

/**
 * ABA ACESSOS da Demôi Fire: uma pessoa = um login (o mesmo nos 3 apps).
 * Junta a conta do Auth, a linha do BarberMeta (usuarios), a empresa do
 * Tarefix/Extrafix (donos → empresas) e a marca de mentorado. Lógica pura:
 * quem lê o banco é lib/centralVendas/acessos.ts.
 */

export type App = 'barbermeta' | 'tarefix' | 'extrafix'
export const APPS: readonly App[] = ['barbermeta', 'tarefix', 'extrafix']
export const NOME_APP: Record<App, string> = { barbermeta: 'BarberMeta', tarefix: 'Tarefix', extrafix: 'Extrafix' }

/** sem = nunca teve (ou foi tirado); vence = acaba em até 30 dias (ou está na tolerância). */
export type EstadoApp = 'sem' | 'ativo' | 'vence' | 'vencido' | 'suspenso'

export type AcessoApp = {
  estado: EstadoApp
  /** Último dia (AAAA-MM-DD); null = sem prazo. */
  ate: string | null
  /** "sem prazo", "até 12/03/2027", "venceu 01/12", "suspenso"... */
  rotulo: string
}

export type ContaAuth = { id: string; email: string; nome: string | null; criado_em: string; ultimo_login: string | null; ultimo_uso: string | null; tarefix_only: boolean }
export type LinhaUsuario = {
  id: string
  email: string
  barbearia_id: string | null
  tipo_acesso: string | null
  status_assinatura: string | null
  valido_ate: string | null
  plus_manual: boolean | null
  plus_manual_ate: string | null
  origem: string | null
  whatsapp: string | null
}
export type LinhaDono = { id: string; empresa_id: string; nome: string; email: string }
export type LinhaEmpresa = { id: string; nome: string; ativo: boolean | null; tarefix: boolean | null; tarefix_ate: string | null; extrafix: boolean | null; extrafix_ate: string | null; matriz_id: string | null }
export type LinhaPessoa = { email: string; mentorado: boolean; nota: string | null }

export type Pessoa = {
  id: string
  email: string
  nome: string
  whatsapp: string | null
  criadoEm: string
  ultimoUso: string | null
  mentorado: boolean
  nota: string | null
  /** Nome da barbearia (BarberMeta) ou da empresa (Tarefix). */
  negocio: string | null
  barbermeta: AcessoApp & { tipo: 'vitalicio' | 'anual' | 'mensal' | null; plus: boolean; origem: string | null; temConta: boolean }
  tarefix: AcessoApp
  extrafix: AcessoApp
  /** Empresa onde moram os produtos do Tarefix/Extrafix (a principal). */
  empresa: { id: string; nome: string; ativo: boolean } | null
}

const DIA = 86_400_000
const diaUTC = (d: string) => Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10)))
const diasAte = (ate: string, hoje: string) => Math.round((diaUTC(ate) - diaUTC(hoje)) / DIA)
const somar = (d: string, n: number) => new Date(diaUTC(d) + n * DIA).toISOString().slice(0, 10)
/** Dia (AAAA-MM-DD) no fuso de São Paulo. */
export const diaSP = (d: Date) => new Date(d.getTime() - 3 * 3600_000).toISOString().slice(0, 10)
const br = (d: string, ano = true) => (ano ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : `${d.slice(8, 10)}/${d.slice(5, 7)}`)

/** Janela em que o acesso aparece como "vence" (renovação aberta). */
export const JANELA_VENCE_DIAS = 30
/** O Tarefix ainda roda 3 dias depois de vencer (igual ao app). */
const TOLERANCIA_TAREFIX = 3

const SEM: AcessoApp = { estado: 'sem', ate: null, rotulo: 'sem acesso' }

function porData(ate: string | null, hoje: string, tolerancia = 0): AcessoApp {
  if (!ate) return { estado: 'ativo', ate: null, rotulo: 'sem prazo' }
  const dias = diasAte(ate, hoje)
  if (somar(ate, tolerancia) < hoje) return { estado: 'vencido', ate, rotulo: `venceu ${br(ate, false)}` }
  if (dias < 0) return { estado: 'vence', ate, rotulo: `venceu ${br(ate, false)} (tolerância)` }
  if (dias <= JANELA_VENCE_DIAS) return { estado: 'vence', ate, rotulo: dias === 0 ? 'vence hoje' : `vence ${br(ate, false)}` }
  return { estado: 'ativo', ate, rotulo: `até ${br(ate)}` }
}

export function acessoTarefix(e: LinhaEmpresa | null, hoje: string): AcessoApp {
  if (!e || e.tarefix === false) return SEM
  if (e.ativo === false) return { estado: 'suspenso', ate: e.tarefix_ate, rotulo: 'suspenso' }
  return porData(e.tarefix_ate, hoje, TOLERANCIA_TAREFIX)
}

export function acessoExtrafix(e: LinhaEmpresa | null, hoje: string): AcessoApp {
  if (!e || e.extrafix !== true) return SEM
  if (e.ativo === false) return { estado: 'suspenso', ate: e.extrafix_ate, rotulo: 'suspenso' }
  return porData(e.extrafix_ate, hoje)
}

export function acessoBarberMeta(u: LinhaUsuario | null, agora: Date): Pessoa['barbermeta'] {
  if (!u) return { ...SEM, tipo: null, plus: false, origem: null, temConta: false }
  const plus = u.plus_manual === true && (!u.plus_manual_ate || new Date(u.plus_manual_ate) >= agora)
  const a = avaliarAcesso({ tipo_acesso: u.tipo_acesso, status_assinatura: u.status_assinatura, valido_ate: u.valido_ate }, agora)
  const base = { tipo: a.tipo, plus, origem: u.origem, temConta: true }
  if (a.estado === 'vitalicio') return { ...base, estado: 'ativo', ate: null, rotulo: 'vitalício' }
  const ate = a.validoAte ? diaSP(a.validoAte) : null
  if (!a.liberado) {
    // "tirar acesso" da Central grava cancelada + vencida: aparece como sem acesso
    return { ...base, estado: a.cancelada ? 'sem' : 'vencido', ate, rotulo: a.cancelada ? 'cancelado' : ate ? `venceu ${br(ate, false)}` : 'vencido' }
  }
  if (a.estado === 'carencia' || a.estado === 'avisar' || (a.diasParaVencer !== null && a.diasParaVencer <= JANELA_VENCE_DIAS)) {
    return { ...base, estado: 'vence', ate, rotulo: ate ? (a.estado === 'carencia' ? `venceu ${br(ate, false)} (carência)` : `vence ${br(ate, false)}`) : 'vence' }
  }
  const nome = a.tipo === 'anual' ? 'anual' : 'mensal'
  return { ...base, estado: 'ativo', ate, rotulo: ate ? `${nome} até ${br(ate)}` : nome }
}

/** Sem nome cadastrado: o começo do e-mail, com a primeira letra maiúscula. */
const doEmail = (email: string) => {
  const n = email.split('@')[0]
  return n.charAt(0).toUpperCase() + n.slice(1)
}

/** Ligado agora (ativo ou vencendo, ainda funciona). */
export const ligado = (a: AcessoApp) => a.estado === 'ativo' || a.estado === 'vence'

export function montarPessoas(
  d: { contas: ContaAuth[]; usuarios: LinhaUsuario[]; barbearias: { id: string; nome: string }[]; donos: LinhaDono[]; empresas: LinhaEmpresa[]; marcas: LinhaPessoa[]; whatsapps?: Record<string, string> },
  agora: Date,
): Pessoa[] {
  const hoje = diaSP(agora)
  const usuarioPor = new Map(d.usuarios.map((u) => [u.id, u]))
  const barbeariaPor = new Map(d.barbearias.map((b) => [b.id, b.nome]))
  const donoPor = new Map(d.donos.map((x) => [x.id, x]))
  const empresaPor = new Map(d.empresas.map((e) => [e.id, e]))
  const marcaPor = new Map(d.marcas.map((m) => [m.email.toLowerCase(), m]))
  return d.contas.map((c) => {
    const email = c.email.toLowerCase()
    const u = usuarioPor.get(c.id) ?? null
    const dono = donoPor.get(c.id) ?? null
    const daDono = dono ? empresaPor.get(dono.empresa_id) ?? null : null
    // produtos moram na principal
    const empresa = daDono?.matriz_id ? empresaPor.get(daDono.matriz_id) ?? daDono : daDono
    const marca = marcaPor.get(email)
    const barbearia = u?.barbearia_id ? barbeariaPor.get(u.barbearia_id) ?? null : null
    return {
      id: c.id,
      email,
      nome: (dono?.nome || c.nome || doEmail(email)).trim(),
      whatsapp: u?.whatsapp || d.whatsapps?.[email] || null,
      criadoEm: c.criado_em,
      ultimoUso: c.ultimo_uso ?? c.ultimo_login,
      mentorado: marca?.mentorado === true,
      nota: marca?.nota ?? null,
      negocio: empresa?.nome ?? (barbearia && !/^Barbearia \(cortesia\)$/.test(barbearia) ? barbearia : null),
      barbermeta: acessoBarberMeta(u, agora),
      tarefix: acessoTarefix(empresa, hoje),
      extrafix: acessoExtrafix(empresa, hoje),
      empresa: empresa ? { id: empresa.id, nome: empresa.nome, ativo: empresa.ativo !== false } : null,
    }
  })
}

// ── filtros da lista ────────────────────────────────────────────────────────

export const FILTROS = ['todos', 'mentorados', 'barbermeta', 'tarefix', 'extrafix', 'entraram', 'nunca', 'vencendo', 'sem'] as const
export type Filtro = (typeof FILTROS)[number]
export const ROTULO_FILTRO: Record<Filtro, string> = {
  todos: 'Todos',
  mentorados: 'Mentorados',
  barbermeta: 'BarberMeta',
  tarefix: 'Tarefix',
  extrafix: 'Extrafix',
  entraram: 'Usaram em 7 dias',
  nunca: 'Nunca entraram',
  vencendo: 'Vencendo',
  sem: 'Sem acesso',
}
export const ehFiltro = (v: unknown): v is Filtro => typeof v === 'string' && (FILTROS as readonly string[]).includes(v)

const algumApp = (p: Pessoa) => ligado(p.barbermeta) || ligado(p.tarefix) || ligado(p.extrafix)
const usouDesde = (p: Pessoa, agora: Date, dias: number) => Boolean(p.ultimoUso) && agora.getTime() - new Date(p.ultimoUso as string).getTime() <= dias * DIA

export function passaFiltro(p: Pessoa, f: Filtro, agora: Date): boolean {
  switch (f) {
    case 'todos':
      return true
    case 'mentorados':
      return p.mentorado
    case 'barbermeta':
    case 'tarefix':
    case 'extrafix':
      return ligado(p[f])
    case 'entraram':
      return usouDesde(p, agora, 7)
    case 'nunca':
      return !p.ultimoUso
    case 'vencendo':
      return p.barbermeta.estado === 'vence' || p.tarefix.estado === 'vence' || p.extrafix.estado === 'vence'
    case 'sem':
      return !algumApp(p)
  }
}

const semAcento = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

export function buscarPessoas(lista: Pessoa[], texto: string): Pessoa[] {
  const t = semAcento(texto.trim())
  if (!t) return lista
  const digitos = t.replace(/\D/g, '')
  return lista.filter((p) => {
    if (semAcento(`${p.nome} ${p.email} ${p.negocio ?? ''}`).includes(t)) return true
    return digitos.length >= 4 && (p.whatsapp ?? '').replace(/\D/g, '').includes(digitos)
  })
}

/** Quem usou por último primeiro; quem nunca entrou no fim (os mais novos antes). */
export function ordenarPessoas(lista: Pessoa[]): Pessoa[] {
  return [...lista].sort((a, b) => {
    if (a.ultimoUso && b.ultimoUso) return b.ultimoUso.localeCompare(a.ultimoUso)
    if (a.ultimoUso) return -1
    if (b.ultimoUso) return 1
    return b.criadoEm.localeCompare(a.criadoEm)
  })
}

export function contarPessoas(lista: Pessoa[], agora: Date) {
  const hoje = diaSP(agora)
  return {
    total: lista.length,
    hoje: lista.filter((p) => p.ultimoUso && diaSP(new Date(p.ultimoUso)) === hoje).length,
    semana: lista.filter((p) => usouDesde(p, agora, 7)).length,
    mentorados: lista.filter((p) => p.mentorado).length,
    barbermeta: lista.filter((p) => ligado(p.barbermeta)).length,
    tarefix: lista.filter((p) => ligado(p.tarefix)).length,
    extrafix: lista.filter((p) => ligado(p.extrafix)).length,
    vencendo: lista.filter((p) => passaFiltro(p, 'vencendo', agora)).length,
    nunca: lista.filter((p) => !p.ultimoUso).length,
  }
}

// ── validade e mensagem ─────────────────────────────────────────────────────

export type Validade = 'sem-prazo' | '1-ano'

/** +1 ano a partir da validade atual (se ainda vale) ou de hoje. AAAA-MM-DD. */
export function maisUmAno(atual: string | null, hoje: string): string {
  const base = atual && atual >= hoje ? atual : hoje
  const [a, m, d] = base.split('-').map(Number)
  const alvo = new Date(Date.UTC(a + 1, m - 1, d))
  // 29/02 → 28/02 do ano seguinte (não pula para março)
  if (alvo.getUTCMonth() !== m - 1) alvo.setUTCDate(0)
  return alvo.toISOString().slice(0, 10)
}

/** Fim do dia em São Paulo, em ISO (o último dia vale inteiro no BarberMeta). */
export const fimDoDiaSP = (dia: string) => new Date(`${dia}T23:59:59-03:00`).toISOString()

/** Onde cada app entra. */
export const ENTRADA: Record<App, string> = { barbermeta: '/login', tarefix: '/tarefix/entrar', extrafix: '/extrafix/entrar' }

/** Mensagem de WhatsApp com os acessos liberados. */
export function mensagemDeAcesso(d: { nome: string; email: string; senha: string | null; apps: App[]; origem: string }): string {
  const primeiro = d.nome.trim().split(/\s+/)[0] || ''
  const apps = APPS.filter((a) => d.apps.includes(a))
  const nomes = apps.map((a) => NOME_APP[a])
  const lista = nomes.length > 1 ? `${nomes.slice(0, -1).join(', ')} e ${nomes[nomes.length - 1]}` : nomes[0] ?? ''
  const linhas = [`Oi${primeiro ? `, ${primeiro}` : ''}! Liberei o seu acesso ao ${lista}.`, '']
  for (const a of apps) linhas.push(`${NOME_APP[a]}: ${d.origem}${ENTRADA[a]}`)
  linhas.push('', `E-mail: ${d.email}`)
  if (d.senha) linhas.push(`Senha provisória: ${d.senha}`, '', 'O login é o mesmo nos apps. Depois de entrar, troque a senha.')
  else linhas.push('Senha: a mesma que você já usa.')
  return linhas.join('\n')
}

/** Link do WhatsApp com o número (com DDI 55) ou só com o texto. */
export function linkWhats(numero: string | null, texto: string): string {
  const d = (numero ?? '').replace(/\D/g, '')
  const comDdi = d.length === 10 || d.length === 11 ? `55${d}` : d
  return `https://wa.me/${comDdi}?text=${encodeURIComponent(texto)}`
}
