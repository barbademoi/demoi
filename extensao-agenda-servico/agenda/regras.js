/* ============================================================================
 * REGRAS DO TESTE DE AGENDAMENTO — funções puras, sem tela e sem rede.
 *
 * Valem igual pra leitura pelo painel e pra futura API: quem troca de fonte
 * não precisa mexer aqui.
 * ==========================================================================*/
;(function () {
  const FECHAMENTO = '19:00'
  const LIMITE_CLUBE = 2
  const DIAS_CLUBE = 7
  const SERVICOS_CLUBE = ['CABELO CLUBE', 'BARBA CLUBE', 'CABELO + BARBA CLUBE']

  const semAcento = (t) => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '')
  // Nome de serviço comparável: sem acento, maiúsculo, espaços únicos, "+" com
  // espaço dos dois lados ("CABELO+BARBA" = "CABELO + BARBA").
  // O painel tem nomes com "-" na frente ("-CORTE DE CABELO"): o traço não conta.
  const normServico = (t) => semAcento(t).toUpperCase().replace(/\s*\+\s*/g, ' + ').replace(/\s+/g, ' ').trim().replace(/^[-–\s]+/, '')
  // Texto com vários serviços ("-CORTE DE CABELO + -BARBA"): tira hífen e
  // espaço da frente de cada nome, não só do começo.
  const normServicoTexto = (t) => normServico(t).replace(/(^|[\s,;|/])[-–]+(?=\S)/g, '$1')
  const normNome = (t) => semAcento(t).toLowerCase().replace(/\s+/g, ' ').trim()

  /**
   * Chave de telefone: DDD + 8 últimos números. Assim o cadastro antigo sem o 9
   * (11 8888-7777) bate com o novo (11 98888-7777). Tira o 55 do país.
   * Devolve null quando não há número suficiente pra comparar.
   */
  function chaveTelefone(tel) {
    let d = String(tel || '').replace(/\D/g, '')
    if (d.length >= 12 && d.startsWith('55')) d = d.slice(2)
    if (d.startsWith('0')) d = d.replace(/^0+/, '')
    if (d.length < 10) return null
    return d.slice(0, 2) + d.slice(-8)
  }
  const mesmoTelefone = (a, b) => {
    const ka = chaveTelefone(a)
    return !!ka && ka === chaveTelefone(b)
  }

  function paraMin(hhmm) {
    const m = String(hhmm || '').match(/(\d{1,2})\s*[:h]\s*(\d{2})/)
    if (!m) return null
    const h = Number(m[1]), mi = Number(m[2])
    if (h > 23 || mi > 59) return null
    return h * 60 + mi
  }
  const paraHora = (min) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`

  /** "30 min", "1h", "1h30", "01:30", "90" → minutos. */
  function duracaoEmMin(texto) {
    const t = semAcento(texto).toLowerCase()
    let m = t.match(/(\d{1,2}):(\d{2})/)
    if (m) return Number(m[1]) * 60 + Number(m[2])
    m = t.match(/(\d+)\s*h(?:oras?)?\s*(\d+)?\s*(?:m|min)?/)
    if (m) return Number(m[1]) * 60 + (m[2] ? Number(m[2]) : 0)
    m = t.match(/(\d+)\s*(?:m\b|min)/)
    if (m) return Number(m[1])
    return null
  }

  const ehClube = (servico) => SERVICOS_CLUBE.includes(normServico(servico))
  // O texto do agendamento na agenda pode trazer mais de um serviço junto.
  const textoTemClube = (texto) => {
    const t = normServico(texto)
    return SERVICOS_CLUBE.some((s) => t.includes(s))
  }

  /**
   * Cabe? Todo horário da coluna entre o início e o fim precisa estar LIVRE, e o
   * fim não pode passar das 19h. Horário que deveria existir e não aparece
   * (escondido por um bloco maior) conta como ocupado — na dúvida, não cabe.
   *
   * horarios: [{ hora:'HH:MM', estado:'livre'|'ocupado'|'bloqueado'|'desconhecido', fim? }]
   */
  function cabe(horarios, inicio, duracaoMin, fechamento = FECHAMENTO) {
    const ini = paraMin(inicio)
    if (ini == null) return { ok: false, motivo: 'Horário inválido.' }
    if (!(duracaoMin > 0)) return { ok: false, motivo: 'Duração do serviço não lida.' }
    const fim = ini + duracaoMin
    const fecha = paraMin(fechamento)
    if (fim > fecha) {
      return { ok: false, motivo: `Termina às ${paraHora(fim)}, depois do fechamento às ${fechamento}.` }
    }
    const lista = (horarios || [])
      .map((h) => ({ ...h, min: paraMin(h.hora), fimMin: paraMin(h.fim) }))
      .filter((h) => h.min != null)
      .sort((a, b) => a.min - b.min)
    const doInicio = lista.find((h) => h.min === ini)
    if (!doInicio) return { ok: false, motivo: `O horário ${inicio} não aparece na agenda desse barbeiro.` }
    if (doInicio.estado !== 'livre') {
      return { ok: false, motivo: `O horário ${inicio} não está livre (${rotuloEstado(doInicio)}).` }
    }
    // Qualquer marcação que comece antes e ainda esteja rolando no início.
    for (const h of lista) {
      if (h.min < ini && h.estado !== 'livre' && h.fimMin != null && h.fimMin > ini) {
        return { ok: false, motivo: `Invade ${rotuloEstado(h)} das ${h.hora}.` }
      }
    }
    for (const h of lista) {
      if (h.min > ini && h.min < fim && h.estado !== 'livre') {
        return { ok: false, motivo: `Invade ${rotuloEstado(h)} das ${h.hora}.` }
      }
    }
    // Passo da grade (menor intervalo entre horários). Se falta algum horário
    // dentro do intervalo pedido, não dá pra afirmar que está livre.
    const passo = passoDaGrade(lista)
    if (passo) {
      for (let t = ini + passo; t < fim; t += passo) {
        if (!lista.some((h) => h.min === t)) {
          return { ok: false, motivo: `O horário ${paraHora(t)} não aparece na agenda; não dá pra garantir que está livre.` }
        }
      }
    }
    return { ok: true, fim: paraHora(fim) }
  }

  function passoDaGrade(lista) {
    let passo = null
    for (let i = 1; i < lista.length; i++) {
      const d = lista[i].min - lista[i - 1].min
      if (d > 0 && (passo == null || d < passo)) passo = d
    }
    return passo
  }

  function rotuloEstado(h) {
    if (h.estado === 'ocupado') return 'horário ocupado'
    if (h.estado === 'bloqueado') return h.nome ? `bloqueio "${h.nome}"` : 'bloqueio'
    return 'horário que não consegui ler'
  }

  /**
   * Conta os agendamentos do clube nesse telefone. Um atendimento longo pode
   * aparecer em vários horários seguidos da mesma coluna: conta uma vez só.
   * agendas: [{ dia, barbeiros:[{ nome, horarios:[...] }] }]
   */
  // Cada agendamento conta uma vez. No painel cada um tem o seu número
  // (idAgendamento). Só junta linhas SEGUIDAS com o MESMO número (um
  // agendamento que ocupa várias linhas). Agendamentos seguidos com números
  // diferentes contam separado (antes eram juntados e o terceiro passava).
  function contarClube(agendas, telefone) {
    const achados = []
    for (const ag of agendas || []) {
      for (const b of ag.barbeiros || []) {
        let anterior = null
        const ordenados = (b.horarios || []).slice().sort((x, y) => (paraMin(x.hora) || 0) - (paraMin(y.hora) || 0))
        for (const h of ordenados) {
          if (!(h.estado === 'ocupado' && mesmoTelefone(h.telefone, telefone) && textoTemClube(h.servico))) { anterior = null; continue }
          const mesmo = anterior && h.idAgendamento && anterior.idAgendamento === h.idAgendamento
          if (!mesmo) achados.push({ dia: ag.dia, barbeiro: b.nome, hora: h.hora, servico: h.servico })
          anterior = h
        }
      }
    }
    return achados
  }

  /** Lista na tela == lista pedida? (sem ordem, sem repetição, nada a mais) */
  function mesmosServicos(naTela, pedidos) {
    const a = (naTela || []).map(normServico).filter(Boolean).sort()
    const b = (pedidos || []).map(normServico).filter(Boolean).sort()
    return a.length === b.length && a.every((x, i) => x === b[i])
  }

  /** Datas YYYY-MM-DD de hoje (BR) até hoje + n - 1. */
  function proximosDias(hojeIso, n) {
    const [y, m, d] = hojeIso.split('-').map(Number)
    const out = []
    for (let i = 0; i < n; i++) {
      const dt = new Date(Date.UTC(y, m - 1, d + i))
      out.push(dt.toISOString().slice(0, 10))
    }
    return out
  }

  function agoraBR() {
    const p = Object.fromEntries(
      new Intl.DateTimeFormat('en-CA', {
        timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
      }).formatToParts(new Date()).map((x) => [x.type, x.value]),
    )
    return { dia: `${p.year}-${p.month}-${p.day}`, hora: `${p.hour}:${p.minute}` }
  }

  const api = {
    FECHAMENTO, LIMITE_CLUBE, DIAS_CLUBE, SERVICOS_CLUBE,
    semAcento, normServico, normServicoTexto, normNome, chaveTelefone, mesmoTelefone,
    paraMin, paraHora, duracaoEmMin, ehClube, textoTemClube,
    cabe, contarClube, mesmosServicos, proximosDias, agoraBR,
  }
  globalThis.RegrasAgenda = api
  if (typeof module !== 'undefined') module.exports = api
})()
