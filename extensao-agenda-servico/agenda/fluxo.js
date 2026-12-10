/* ============================================================================
 * FLUXO DO TESTE DE AGENDAMENTO — roda na aba do painel, então continua mesmo
 * se o popup fechar. Fala com a agenda só por `FonteAgenda` (painel hoje, API
 * amanhã) e decide com `RegrasAgenda`.
 *
 * Resultados:
 *   Agendado        — clicou em Agendar e a agenda relida mostra tudo certo.
 *   Não confirmado  — clicou e não deu pra confirmar, OU apareceu "conexões
 *                     diferentes". Nunca tenta de novo sozinho.
 *   Recusado        — uma regra barrou (horário, duração, clube, telefone).
 *   Cancelado       — passou de 2 minutos, foi parado ou algo falhou ANTES de
 *                     clicar em Agendar. Nada foi marcado.
 *
 * Guarda em chrome.storage.local:
 *   agTesteStatus     { etapa, texto, classe, quando, fim? }  (o popup acompanha)
 *   agTesteHistorico  [ entradas ]  (mais nova primeiro, até 200)
 *   agTesteTelefones  [ telefones de teste ]  (cadastrados no popup)
 *   agTesteParar      timestamp  (botão "Parar")
 * ==========================================================================*/
;(function () {
  const R = globalThis.RegrasAgenda
  const PRAZO_MS = 2 * 60 * 1000
  const VERIFICAR_MS = 25000

  class Parada extends Error {
    constructor(resultado, motivo) { super(motivo); this.resultado = resultado }
  }

  const store = chrome.storage.local
  const status = (texto, classe = 'muted', extra = {}) =>
    store.set({ agTesteStatus: { texto, classe, quando: Date.now(), ...extra } }).catch(() => {})
  const horaAgora = () => new Date().toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo' })

  async function salvarHistorico(entrada) {
    const { agTesteHistorico = [] } = await store.get('agTesteHistorico')
    agTesteHistorico.unshift(entrada)
    await store.set({ agTesteHistorico: agTesteHistorico.slice(0, 200) })
  }

  // Serviços vistos no painel viram sugestão no campo "Serviço" do popup.
  async function guardarServicos(nomes) {
    const limpos = (nomes || []).map((n) => String(n || '').replace(/\s+/g, ' ').trim()).filter((n) => n && n.length <= 60)
    if (!limpos.length) return
    const { agTesteServicos = [] } = await store.get('agTesteServicos')
    const vistos = new Set(agTesteServicos.map(R.normServico))
    for (const n of limpos) if (!vistos.has(R.normServico(n))) { agTesteServicos.push(n); vistos.add(R.normServico(n)) }
    await store.set({ agTesteServicos: agTesteServicos.slice(-300) })
  }

  function fonte() {
    if (!globalThis.FonteAgenda) throw new Error('Módulo da agenda não carregou.')
    return globalThis.FonteAgenda
  }

  // ── Ler agenda ───────────────────────────────────────────────────────────
  async function lerAgenda(dia) {
    if (globalThis.__bmTesteRodando) return { ok: false, motivo: 'Há um teste de agendamento rodando nesta aba. Espere ele terminar.' }
    const F = fonte()
    const v = F.verificar()
    if (!v.ok) return { ok: false, motivo: v.motivo }
    try {
      const ag = await F.lerAgenda(dia)
      if (!ag.barbeiros.length) return { ok: false, motivo: 'Não achei horários na agenda desse dia. Use "Diagnóstico da agenda" e mande o texto.' }
      return { ok: true, ...ag }
    } catch (e) {
      return { ok: false, motivo: e.message }
    }
  }

  // ── Agendar teste ────────────────────────────────────────────────────────
  async function agendarTeste(pedido) {
    if (globalThis.__bmTesteRodando) return { resultado: 'Recusado', motivo: 'Já existe um teste rodando nesta aba.' }
    globalThis.__bmTesteRodando = true
    const inicio = Date.now()
    const criadoEm = pedido.criadoEm || inicio
    let etapa = 'conferir pedido'
    let clicou = false
    let sessao = null
    let resultado = 'Cancelado'
    let motivo = ''
    let detalhes = ''
    let painel = ''
    const F = fonte()
    const servicos = [pedido.servico, pedido.adicional].map((s) => String(s || '').trim()).filter(Boolean)

    const passo = (nome, texto) => { etapa = nome; status(texto || nome + '…', 'muted', { etapa: nome }) }

    // Chamada antes de cada passo até o clique em Agendar.
    const checar = () => {
      if (F.conexaoDuplicada()) throw Object.assign(new Error('Apareceu "Existem conexões diferentes abertas".'), { codigo: 'conexao_duplicada' })
      if (clicou) return
      if (Date.now() - criadoEm > PRAZO_MS) throw new Parada('Cancelado', 'O pedido passou de 2 minutos. Cancelado sem agendar.')
      if (globalThis.__bmTesteParar && globalThis.__bmTesteParar > criadoEm) throw new Parada('Cancelado', 'Parado por você antes de agendar.')
    }
    const pararListener = (mud) => { if (mud.agTesteParar) globalThis.__bmTesteParar = mud.agTesteParar.newValue }
    chrome.storage.onChanged.addListener(pararListener)

    try {
      // 1. Pedido e segurança
      if (!pedido.dia || !pedido.barbeiro || !pedido.hora || !pedido.servico || !pedido.nome || !pedido.telefone) {
        throw new Parada('Recusado', 'Preencha dia, barbeiro, horário, serviço, nome e telefone.')
      }
      if (servicos.length === 2 && R.normServico(servicos[0]) === R.normServico(servicos[1])) {
        throw new Parada('Recusado', 'O adicional é igual ao serviço.')
      }
      const { agTesteTelefones = [] } = await store.get('agTesteTelefones')
      if (!R.chaveTelefone(pedido.telefone)) throw new Parada('Recusado', 'Telefone inválido (precisa de DDD + número).')
      if (!agTesteTelefones.some((t) => R.mesmoTelefone(t, pedido.telefone))) {
        throw new Parada('Recusado', 'Esse telefone não está cadastrado como telefone de teste.')
      }
      const agora = R.agoraBR()
      if (pedido.dia < agora.dia || (pedido.dia === agora.dia && R.paraMin(pedido.hora) <= R.paraMin(agora.hora))) {
        throw new Parada('Recusado', 'Esse horário já passou.')
      }
      checar()

      passo('verificar painel', 'Conferindo a aba do painel…')
      const v = F.verificar()
      if (!v.ok) {
        if (v.codigo === 'conexao_duplicada') throw Object.assign(new Error(v.motivo), { codigo: 'conexao_duplicada' })
        throw new Parada('Cancelado', v.motivo)
      }
      if (F.formularioAberto()) throw new Parada('Cancelado', 'Já existe um formulário aberto no painel. Feche ele e peça de novo.')

      // 2a. Clube só para assinante ativo (Assinatura > Contratos). Sem exceção.
      if (servicos.some(R.ehClube)) {
        checar()
        passo('conferir plano', 'Conferindo o plano em Assinatura > Contratos…')
        if (typeof F.planoAtivo !== 'function') throw new Parada('Cancelado', 'Não consigo conferir o plano nesta versão. Nada foi marcado.')
        const p = await F.planoAtivo(pedido.telefone)
        if (!p.conferido) throw new Parada('Cancelado', `Não consegui conferir o plano em Assinatura > Contratos (${p.motivo}). Nada foi marcado.`)
        if (!p.ativo) {
          detalhes = p.achados.length
            ? `contratos desse número: ${p.achados.map((a) => `status=${a.status}, excluído=${a.excluido}`).join('; ')}`
            : `nenhum dos ${p.total} contratos tem esse número`
          throw new Parada('Recusado', 'Esse número não tem plano ativo')
        }
      }

      // 2b. Limite do clube (hoje + 6 dias, nesse telefone)
      if (servicos.some(R.ehClube)) {
        const dias = R.proximosDias(agora.dia, R.DIAS_CLUBE)
        const agendas = []
        for (const [i, d] of dias.entries()) {
          checar()
          passo('limite do clube', `Contando horários do clube (${i + 1}/${dias.length})…`)
          agendas.push(await F.lerAgenda(d))
        }
        const achados = R.contarClube(agendas, pedido.telefone)
        if (achados.length >= R.LIMITE_CLUBE) {
          detalhes = achados.map((a) => `${a.dia} ${a.hora} ${a.barbeiro} (${a.servico})`).join('; ')
          throw new Parada('Recusado', 'Você já tem 2 horários marcados')
        }
      }

      // 3. Agenda do dia, relida agora
      checar()
      passo('ler agenda do dia', 'Relendo a agenda do dia…')
      const ag = await F.lerAgenda(pedido.dia)
      const barb = F.acharBarbeiro(ag.barbeiros, pedido.barbeiro)
      if (!barb) throw new Parada('Recusado', `Não achei o barbeiro "${pedido.barbeiro}" na agenda de ${pedido.dia}.`)
      const h = barb.horarios.find((x) => x.hora === pedido.hora)
      if (!h) throw new Parada('Recusado', `O horário ${pedido.hora} não aparece na agenda de ${barb.nome}.`)
      if (h.estado !== 'livre') throw new Parada('Recusado', `O horário ${pedido.hora} de ${barb.nome} não está livre.`)

      // 4. Abre o formulário e lê a duração DESTE barbeiro
      checar()
      passo('abrir formulário e ler duração', 'Abrindo o formulário e lendo a duração dos serviços…')
      const prep = await F.prepararAgendamento({ ...pedido, servicos }, checar)
      sessao = prep.sessao
      guardarServicos(prep.catalogo).catch(() => {})
      const total = servicos.reduce((s, x) => s + (prep.duracoes[R.normServico(x)] || 0), 0)
      detalhes = `duração ${servicos.map((x) => `${x}=${prep.duracoes[R.normServico(x)]}min`).join(' + ')} = ${total}min`

      // 5. Cabe?
      checar()
      passo('conferir se cabe', `Conferindo se cabem ${total} minutos…`)
      const c = R.cabe(barb.horarios, pedido.hora, total)
      if (!c.ok) throw new Parada('Recusado', c.motivo)

      // 6. Preenche e clica UMA vez
      passo('preencher e agendar', 'Preenchendo o formulário…')
      const conf = await F.confirmarAgendamento(sessao, { ...pedido, servicos }, checar)
      clicou = !!conf.clicou
      if (!clicou) throw new Parada('Cancelado', 'O botão Agendar não foi clicado.')

      // 7. Depois do clique: só conferir
      passo('conferir resultado', 'Agendar clicado. Conferindo na agenda…')
      const conferido = await conferir(F, pedido, servicos, prep.catalogo, barb.nome)
      resultado = conferido.resultado
      motivo = conferido.motivo || ''
      if (conferido.painel) painel = conferido.painel
    } catch (e) {
      if (e && e.codigo === 'conexao_duplicada') {
        resultado = 'Não confirmado'
        motivo = `Existem conexões diferentes abertas — às ${horaAgora()}, na etapa "${etapa}". Parei sem clicar em nada.`
      } else if (clicou) {
        resultado = 'Não confirmado'
        motivo = `Depois de clicar em Agendar: ${e.message}`
      } else if (e instanceof Parada) {
        resultado = e.resultado
        motivo = e.message
      } else {
        resultado = 'Cancelado'
        motivo = `${e?.message || e} (etapa "${etapa}")`
      }
      // Fecha o formulário sem salvar — nunca com conexão duplicada na tela.
      if (!clicou && e?.codigo !== 'conexao_duplicada' && F.formularioAberto()) {
        await F.desistir(sessao).catch(() => {})
      }
    } finally {
      chrome.storage.onChanged.removeListener(pararListener)
      globalThis.__bmTesteRodando = false
    }

    // Todo "Não confirmado" guarda o que ficou na tela naquele horário (só lê).
    if (resultado === 'Não confirmado' && !painel && typeof F.textoDoHorario === 'function') {
      try { painel = F.textoDoHorario(pedido.dia, pedido.barbeiro, pedido.hora) } catch (e) { painel = 'não consegui ler: ' + e.message }
    }

    const segundos = Math.round((Date.now() - inicio) / 100) / 10
    const entrada = {
      quando: new Date(inicio).toISOString(),
      pedido: { dia: pedido.dia, barbeiro: pedido.barbeiro, hora: pedido.hora, servico: pedido.servico,
        adicional: pedido.adicional || '', nome: pedido.nome, telefone: pedido.telefone },
      resultado, motivo, etapa, detalhes, painel, segundos, clicouAgendar: clicou,
    }
    await salvarHistorico(entrada).catch(() => {})
    const classe = resultado === 'Agendado' ? 'ok' : 'err'
    await status(`${resultado}${motivo ? ' — ' + motivo : ''} (${segundos}s)`, classe, { fim: true, etapa })
    return entrada
  }

  // Relê a agenda até ver o horário ocupado (ou até o tempo acabar). Só lê.
  // Se horário, barbeiro, nome e telefone baterem mas os serviços não
  // aparecerem na linha, abre o agendamento SÓ PRA LER e compara a lista.
  //   → { resultado: 'Agendado' | 'Confira os serviços' | 'Não confirmado', motivo, painel? }
  async function conferir(F, pedido, servicos, catalogo, nomeBarbeiro) {
    const fim = Date.now() + VERIFICAR_MS
    let recarregou = false
    let ultimo = 'o horário continua livre na agenda'
    await esperarFormFechar(F, 10000)
    while (Date.now() < fim) {
      if (F.conexaoDuplicada()) throw Object.assign(new Error('conexões diferentes'), { codigo: 'conexao_duplicada' })
      const ag = (!recarregou && Date.now() > fim - VERIFICAR_MS / 2)
        ? (recarregou = true, await F.recarregarDia(pedido.dia))
        : await F.lerAgenda(pedido.dia)
      const b = F.acharBarbeiro(ag.barbeiros, nomeBarbeiro)
      const h = b?.horarios.find((x) => x.hora === pedido.hora)
      if (h && h.estado !== 'livre') {
        const erros = []
        if (h.estado !== 'ocupado') erros.push(`o horário aparece como ${h.estado}`)
        if (R.normNome(h.nome) !== R.normNome(pedido.nome)) erros.push(`nome na agenda: "${h.nome || '—'}"`)
        if (!R.mesmoTelefone(h.telefone, pedido.telefone)) erros.push(`telefone na agenda: "${h.telefone || '—'}"`)
        if (erros.length) { ultimo = erros.join('; ') } else {
          const linhaOk = servicosNaLinha(h.servico, servicos, catalogo)
          const base = `${b.nome} ${pedido.hora}, ${h.nome}`
          if (linhaOk.ok) return { resultado: 'Agendado', motivo: `Conferido na agenda: ${base}, ${servicos.join(' + ')}.` }
          // Os serviços não estão todos na linha: abre o agendamento só pra ler.
          let r = { ok: false, motivo: 'não sei abrir o agendamento nesta versão', servicos: [] }
          if (typeof F.lerAgendamento === 'function') {
            try { r = await F.lerAgendamento(pedido.dia, nomeBarbeiro, pedido.hora, catalogo) } catch (e) {
              if (e?.codigo === 'conexao_duplicada') throw e
              r = { ok: false, motivo: e.message, servicos: [] }
            }
          }
          const fechou = r.ok && !r.fechou ? ' ATENÇÃO: a janela do agendamento não fechou; feche à mão sem editar.' : ''
          if (r.ok && R.mesmosServicos(r.servicos, servicos)) {
            return { resultado: 'Agendado', motivo: `Conferido no agendamento aberto: ${base}, ${servicos.join(' + ')}.${fechou}` }
          }
          const visto = r.ok ? `no agendamento aberto: ${r.servicos.join(' + ') || 'nenhum serviço reconhecido'}` : `não consegui abrir o agendamento (${r.motivo})`
          return {
            resultado: 'Confira os serviços',
            motivo: `Horário, barbeiro, nome e telefone conferem, mas os serviços não: pedido ${servicos.join(' + ')}; na linha "${h.servico || '—'}"; ${visto}. Confira no painel.${fechou}`,
            painel: r.ok && r.texto ? `linha: ${h.servico || '—'} | agendamento aberto: ${r.texto.replace(/\s+/g, ' ').slice(0, 600)}` : '',
          }
        }
      }
      await new Promise((r) => setTimeout(r, 2000))
    }
    return { resultado: 'Não confirmado', motivo: `Não deu pra confirmar: ${ultimo}. Confira no painel e cancele à mão se precisar.` }
  }

  // Os serviços pedidos aparecem no texto da linha, e nenhum outro do catálogo?
  function servicosNaLinha(textoLinha, servicos, catalogo) {
    let texto = R.normServicoTexto(textoLinha)
    for (const s of servicos) {
      const n = R.normServico(s)
      if (!texto.includes(n)) return { ok: false }
      texto = texto.split(n).join(' | ')
    }
    const extras = (catalogo || []).map(R.normServico).filter((n) => n.length > 3 && texto.includes(n))
    return { ok: extras.length === 0 }
  }

  async function esperarFormFechar(F, ms) {
    const fim = Date.now() + ms
    while (Date.now() < fim && F.formularioAberto()) {
      if (F.conexaoDuplicada()) throw Object.assign(new Error('conexões diferentes'), { codigo: 'conexao_duplicada' })
      await new Promise((r) => setTimeout(r, 300))
    }
  }

  globalThis.BMTesteAgenda = {
    lerAgenda,
    agendarTeste,
    diagnosticar: () => fonte().diagnosticar(),
    diagnosticarFormulario: async (dia, barbeiro, hora) => {
      if (globalThis.__bmTesteRodando) return 'Há um teste rodando nesta aba. Espere ele terminar.'
      globalThis.__bmTesteRodando = true
      try { return await fonte().diagnosticarFormulario(dia, barbeiro, hora) } catch (e) { return 'Erro: ' + e.message } finally { globalThis.__bmTesteRodando = false }
    },
    rodando: () => !!globalThis.__bmTesteRodando,
  }
})()
