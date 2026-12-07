// Tipos das tabelas do Tarefix (espelham supabase/migrations/001_estrutura.sql)

export type TomMensagens = 'zoeira' | 'neutro'

export type Empresa = {
  id: string
  nome: string
  logo_url: string | null
  horario_fechamento: string // 'HH:MM:SS'
  tom_mensagens: TomMensagens
  liberar_continuas_min: number // minutos antes do fechamento em que libera o check das tarefas do dia todo
  push_tipos?: Record<string, boolean> // quais notificações push estão ligadas
  ativo?: boolean // false = acesso suspenso pelo admin
  extrafix?: boolean // EXTRAFIX (plano de vendas) liberado pelo admin
  extrafix_ate?: string | null // até quando o Extrafix vale (assinatura anual); null = sem vencimento
  tarefix?: boolean // usa as tarefas (false = conta só Extrafix)
  tarefix_ate?: string | null // até quando o Tarefix vale (anual); null = sem vencimento
  pessoal?: Partial<ConfigPessoal> // lembretes do Meu dia
  clube?: boolean | null // Extrafix: tem clube de assinatura? (null = ainda não respondeu)
  clube_desconto_pct?: number | string | null // desconto do assinante nos extras (0 = paga cheio)
  clube_desconto_produtos_pct?: number | string | null // desconto do assinante nos produtos (null = sem desconto)
  extrafix_bonus_ativo?: boolean // bônus da meta do plano de vendas ligado
  extrafix_bonus_niveis?: unknown // [{ percentual, premio }]
  matriz_id?: string | null // unidade: aponta para a empresa principal do dono (null = é a principal)
  unidade_apps?: ('tarefix' | 'extrafix')[] | null // unidade comprada: os apps dela (null = antiga, todos os da principal)
  unidade_ate?: string | null // unidade comprada: até quando vale (anual); null = não vence
  criado_em: string
}

/** Lembretes do Meu dia (empresas.pessoal). */
export type ConfigPessoal = {
  antes_min: number // 0 = só na hora
  na_hora: boolean
  insistente: boolean // avisa de novo 30 e 60 min depois se não marcou
  manha: string | null // 'HH:MM' do resumo da manhã (null = desligado)
  noite: string | null // 'HH:MM' do resumo da noite (null = desligado)
  passar_para_amanha: boolean // avulsa não feita vai para o dia seguinte
}

export type Categoria = { id: string; empresa_id: string; nome: string; cor: string; ordem: number }

export type Dono = { id: string; empresa_id: string; nome: string; email: string }

export type Funcao = {
  id: string
  empresa_id: string
  nome: string
  descricao: string | null
  ativo: boolean
  criado_em: string
}

export type Colaborador = {
  id: string
  empresa_id: string
  funcao_id: string | null
  nome: string
  foto_url: string | null
  token_acesso: string
  pin_hash: string | null
  pin_tentativas: number
  pin_bloqueado_ate: string | null
  ativo: boolean
  eh_dono?: boolean // o "colaborador" do Meu dia do próprio dono
  dono_id?: string | null
  /** Fora do bônus das tarefas (ex.: só usa o plano de vendas). */
  sem_bonus?: boolean
  criado_em: string
}

export type TarefaModelo = {
  id: string
  empresa_id: string
  colaborador_id: string
  titulo: string
  descricao: string | null
  dias_semana: number[]
  exige_foto: boolean
  ativo: boolean
  ordem: number
  horario_inicio: string | null // 'HH:MM:SS' — "começar às"
  continua: boolean // vale o dia todo (fica fixa no topo)
  peso: number // 1..3
  horario_limite: string | null // 'HH:MM:SS' — "fazer até"
  tempo_estimado_min: number | null
  categoria_id?: string | null
  checklist?: string[]
  inicio?: string | null // só vale a partir deste dia
  fim?: string | null // só vale até este dia
  /** null = semanal; ver lib/tarefix/repeticao.ts (quinzenal, mensal por dia ou por posição). */
  repeticao?: unknown
  /** Dias depois do início em que a quinzenal/mensal continua na tela até ser feita (0 = só no dia). */
  prazo_dias?: number
  criado_em: string
}

export type TarefaAvulsa = {
  id: string
  empresa_id: string
  colaborador_id: string
  titulo: string
  descricao: string | null
  data: string | null // null = "Algum dia"
  exige_foto: boolean
  horario_inicio: string | null
  horario_limite: string | null
  tempo_estimado_min: number | null
  continua: boolean
  peso: number
  categoria_id?: string | null
  checklist?: string[]
  criado_em: string
}

export type Folga = { id: string; empresa_id: string; colaborador_id: string; data: string }

export type StatusTarefa = 'pendente' | 'feita' | 'reprovada' | 'adiada'
export type ItemChecklist = { t: string; f: boolean }

export type TarefaDia = {
  id: string
  empresa_id: string
  colaborador_id: string
  data: string
  origem: 'modelo' | 'avulsa'
  origem_id: string
  titulo: string
  descricao: string | null
  exige_foto: boolean
  ordem: number
  horario_inicio: string | null
  horario_limite: string | null
  tempo_estimado_min: number | null
  continua: boolean
  peso: number
  autoavaliacao: number | null // 1..5, só nas do dia todo
  observacao: string | null // escrita pelo colaborador (até 200)
  observacao_em: string | null
  status: StatusTarefa
  feita_em: string | null
  foto_path: string | null
  motivo_reprovacao: string | null
  reprovada_em: string | null
  categoria_id?: string | null
  checklist?: ItemChecklist[]
  ajustada?: boolean
  veio_de?: string | null
  /** Quinzenal/mensal: data da regra que gerou a linha. */
  ocorrencia?: string | null
  /** Último dia do prazo (só em tarefa com prazo). */
  prazo_ate?: string | null
  selo?: 'mes' | 'quinzena' | null
}

export type Extra = {
  id: string
  empresa_id: string
  colaborador_id: string
  data: string
  descricao: string
  foto_path: string | null
  status: 'pendente' | 'aprovada' | 'recusada'
  criado_em: string
}

export type NivelBonus = { percentual: number; premio: string }

export type BonusConfig = {
  id: string
  empresa_id: string
  ativo: boolean
  mostrar_para_colaborador: boolean
  niveis: NivelBonus[]
}

export type Aviso = {
  id: string
  empresa_id: string
  tipo: 'fechamento_dia' | 'extra_nova' | 'foto_enviada' | 'observacao' | 'geral'
  texto: string
  link: string | null
  chave: string | null
  lido: boolean
  criado_em: string
}

export type MesFechado = {
  id: string
  empresa_id: string
  colaborador_id: string
  ano_mes: string
  percentual_final: number
  extras_aprovadas: number
  bonus_atingido: NivelBonus | null
  fechado_em: string
}
