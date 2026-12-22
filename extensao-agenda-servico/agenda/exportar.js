/* ============================================================================
 * EXPORTAR OS AGENDAMENTOS FUTUROS — roda na aba do painel do Agenda Serviço,
 * então continua mesmo se o popup fechar. SÓ LÊ:
 *   1ª passada: troca o dia no campo de data e lê a agenda de cada dia
 *               (horários marcados e bloqueios). Não clica em nenhum horário.
 *   2ª passada: só nos horários que mostram "2 serviços" (ou sem serviço), abre
 *               o agendamento para ler os serviços e fecha. Usa a mesma leitura
 *               do teste de agendamento (FonteAgenda.lerAgendamento), que só
 *               clica em linha de agendamento e nunca em Editar, Excluir,
 *               Bloquear ou Encaixe.
 * Se aparecer "Existem conexões diferentes abertas", para tudo na hora.
 * No fim volta a agenda para o dia em que ela estava e baixa o arquivo.
 *
 * O arquivo (JSON) é aberto no painel novo: Cadastros › Trazer do Agenda Serviço.
 *
 * Guarda em chrome.storage.local:
 *   agExpStatus     { texto, classe, quando, rodando, feito, total, fim? }
 *   agExpResultado  o arquivo pronto (para "Baixar de novo")
 *   agExpParar      timestamp (botão "Parar")
 * ==========================================================================*/
;(function () {
  const R = globalThis.RegrasAgenda
  const store = typeof chrome !== 'undefined' && chrome.storage ? chrome.storage.local : null
  const MAX_DIAS = 120
  const RX_VARIOS = /^\d+\s+servi[cç]os?$/i
  const esperar = (ms) => new Promise((r) => setTimeout(r, ms))

  const status = (texto, classe = 'muted', extra = {}) =>
    (store ? store.set({ agExpStatus: { texto, classe, quando: Date.now(), ...extra } }).catch(() => {}) : Promise.resolve())

  function fonte() {
    if (!globalThis.FonteAgenda) throw new Error('Módulo da agenda não carregou.')
    return globalThis.FonteAgenda
  }

  // ── Datas (sempre no calendário, sem fuso) ───────────────────────────────
  const paraData = (dia) => { const [a, m, d] = dia.split('-').map(Number); return new Date(Date.UTC(a, m - 1, d)) }
  const paraDia = (dt) => dt.toISOString().slice(0, 10)
  const somarDias = (dia, n) => { const d = paraData(dia); d.setUTCDate(d.getUTCDate() + n); return paraDia(d) }
  const diasEntre = (de, ate) => Math.round((paraData(ate) - paraData(de)) / 86400000)
  const dm = (dia) => `${dia.slice(8, 10)}/${dia.slice(5, 7)}`
  function listaDeDias(de, ate) {
    const out = []
    for (let d = de; d <= ate; d = somarDias(d, 1)) out.push(d)
    return out
  }

  // ── Pedaços que não dependem da página (testáveis sozinhos) ──────────────
  const limpo = (t) => String(t == null ? '' : t).replace(/\s+/g, ' ').trim()
  const semHifen = (t) => limpo(t).replace(/^[-–\s]+/, '')

  /** Os serviços de um texto livre, pelos nomes do catálogo (o mais comprido primeiro). */
  function servicosDoTexto(texto, catalogo) {
    let t = ' ' + R.normServico(String(texto || '').replace(/\n/g, ' ')) + ' '
    const nomes = [...new Set((catalogo || []).map((n) => limpo(n)).filter(Boolean))]
      .map((n) => ({ nome: n, k: R.normServico(n) })).filter((x) => x.k.length >= 3)
      .sort((a, b) => b.k.length - a.k.length)
    const achados = []
    for (const x of nomes) {
      const i = t.indexOf(x.k)
      if (i < 0) continue
      achados.push({ nome: x.nome, i })
      t = t.slice(0, i) + ' '.repeat(x.k.length) + t.slice(i + x.k.length)
    }
    return achados.sort((a, b) => a.i - b.i).map((a) => a.nome)
  }

  /**
   * Transforma a leitura de um dia (FonteAgenda.lerAgenda) em linhas do arquivo.
   * agora = { dia, hora } de Brasília: o que já passou não entra.
   * → { agendamentos, bloqueios, avisos }
   */
  function extrairDoDia(leitura, agora) {
    const agendamentos = []
    const bloqueios = []
    const avisos = []
    const blocosVistos = new Set()
    for (const b of leitura.barbeiros || []) {
      const hs = (b.horarios || []).slice().sort((x, y) => R.paraMin(x.hora) - R.paraMin(y.hora))
      hs.forEach((h, i) => {
        const prox = hs.slice(i + 1).find((x) => R.paraMin(x.hora) > R.paraMin(h.hora))
        const oc = h.onclick || null
        if (h.estado === 'ocupado') {
          if (oc && oc.acao === 'realizado') return                       // já atendido
          if (agora && (leitura.dia < agora.dia || (leitura.dia === agora.dia && R.paraMin(h.hora) <= R.paraMin(agora.hora)))) return
          const texto = semHifen(h.servico)
          const varios = !texto || RX_VARIOS.test(texto)
          agendamentos.push({
            id: h.idAgendamento ? String(h.idAgendamento) : null,
            dia: leitura.dia, hora: h.hora, ate: prox ? prox.hora : null,
            profissional: limpo(b.nome), cliente: limpo(h.nome), telefone: limpo(h.telefone),
            servicos: varios ? [] : [texto], servico_texto: texto,
          })
        } else if (h.estado === 'bloqueado') {
          const ini = (oc && oc.inicio) || h.hora
          const fim = (oc && oc.fim) || h.fim || (prox ? prox.hora : null)
          const id = oc && oc.idRegistro ? String(oc.idRegistro) : null
          const chave = id ? `id:${id}` : `${b.nome}|${ini}|${fim}`
          if (blocosVistos.has(chave)) return                              // o mesmo bloqueio em várias linhas
          blocosVistos.add(chave)
          if (!fim || R.paraMin(fim) <= R.paraMin(ini)) {
            avisos.push({ dia: leitura.dia, hora: h.hora, profissional: limpo(b.nome), texto: 'bloqueio sem hora de fim (não entrou no arquivo)' })
            return
          }
          bloqueios.push({ id, dia: leitura.dia, hora: ini, fim, profissional: limpo(b.nome), nome: limpo(h.nome) })
        } else if (h.estado === 'desconhecido') {
          avisos.push({ dia: leitura.dia, hora: h.hora, profissional: limpo(b.nome), texto: 'linha que não reconheci: ' + limpo(h.nome).slice(0, 60) })
        }
      })
    }
    return { agendamentos, bloqueios, avisos }
  }

  function montarArquivo(de, ate, dias, agendamentos, bloqueios, avisos, parou) {
    const naoLidos = agendamentos.filter((a) => !a.servicos.length).length
    return {
      formato: 'demoi-agendamentos-futuros', versao: 1,
      gerado_em: new Date().toISOString(), de, ate,
      completo: !parou && !dias.some((d) => d.erro),
      resumo: {
        dias: dias.length, dias_com_agenda: dias.filter((d) => !d.fechado && !d.erro).length,
        dias_fechados: dias.filter((d) => d.fechado).length, dias_nao_lidos: dias.filter((d) => d.erro).map((d) => d.dia),
        agendamentos: agendamentos.length, bloqueios: bloqueios.length, servicos_nao_lidos: naoLidos,
        linhas_nao_reconhecidas: avisos.length,
        profissionais: [...new Set(agendamentos.map((a) => a.profissional))].sort(),
      },
      dias, avisos, agendamentos, bloqueios,
    }
  }

  // ── Página ───────────────────────────────────────────────────────────────
  const telaFechada = () => Array.from(document.querySelectorAll('h1, h2, h3, h4, h5, h6, p, div'))
    .some((el) => el.children.length === 0 && el.offsetParent !== null && /sem hor[aá]rios para esta data/i.test(el.textContent || ''))
  // há linhas da agenda na tela agora? (fora de janelas)
  const temLinhasNaTela = () => Array.from(document.querySelectorAll('tr[onclick*="toggleModal"]'))
    .some((tr) => tr.offsetParent !== null && !tr.closest('.modal, [role=dialog]'))
  const diaNaTela = () => { const c = document.getElementById('selectDate') || document.querySelector('input[type=date]'); return c && /^\d{4}-\d{2}-\d{2}$/.test(c.value || '') ? c.value : null }

  function baixar(arquivo) {
    const nome = `agendamentos-futuros-${arquivo.de}-a-${arquivo.ate}.json`
    const url = URL.createObjectURL(new Blob([JSON.stringify(arquivo)], { type: 'application/json' }))
    const a = document.createElement('a')
    a.href = url; a.download = nome; a.style.display = 'none'
    document.body.appendChild(a); a.click(); a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 60000)
    return nome
  }

  class Parou extends Error {}
  // a agenda do painel é uma tabela por profissional, com o número dele em cada linha
  const temTabela = (leitura) => !!leitura && (leitura.barbeiros || []).some((b) => b.idBarbeiro && (b.horarios || []).length)

  /**
   * opts = { de, ate, lerServicos (padrão true), baixar (padrão true) }
   * → { ok, motivo?, resumo?, nome? }
   */
  async function exportar(opts) {
    if (globalThis.__bmTesteRodando) return { ok: false, motivo: 'Há um teste de agendamento rodando nesta aba. Espere ele terminar.' }
    if (globalThis.__bmExpRodando) return { ok: false, motivo: 'A exportação já está rodando nesta aba.' }
    const F = fonte()
    const agora = R.agoraBR()
    const de = opts && opts.de, ate = opts && opts.ate
    const rxDia = /^\d{4}-\d{2}-\d{2}$/
    if (!rxDia.test(de || '') || !rxDia.test(ate || '')) return { ok: false, motivo: 'Escolha o primeiro e o último dia.' }
    if (de < agora.dia) return { ok: false, motivo: 'O primeiro dia não pode ser antes de hoje.' }
    if (ate < de) return { ok: false, motivo: 'O último dia vem antes do primeiro.' }
    if (diasEntre(de, ate) + 1 > MAX_DIAS) return { ok: false, motivo: `No máximo ${MAX_DIAS} dias por vez.` }
    const v = F.verificar()
    if (!v.ok) return { ok: false, motivo: v.motivo }

    globalThis.__bmExpRodando = true
    const inicio = Date.now()
    let pararEm = 0
    const pararListener = (mud) => { if (mud.agExpParar) pararEm = mud.agExpParar.newValue || 0 }
    chrome.storage.onChanged.addListener(pararListener)
    const checar = () => {
      if (F.conexaoDuplicada()) throw Object.assign(new Error('Apareceu "Existem conexões diferentes abertas".'), { codigo: 'conexao_duplicada' })
      if (pararEm > inicio) throw new Parou('Parado por você.')
    }

    const diaOriginal = diaNaTela()
    const dias = listaDeDias(de, ate)
    const resumoDias = []
    const agendamentos = []
    const bloqueios = []
    const avisos = []
    let parou = false
    let erroFinal = null
    let janelaAberta = false

    try {
      await store.remove('agExpResultado').catch(() => {})
      const { agTesteServicos = [] } = await store.get('agTesteServicos')
      const catalogo = new Set(agTesteServicos.map(limpo).filter(Boolean))

      // um dia com agenda → as linhas do arquivo e o resumo do dia
      const guardar = (dia, leitura) => {
        const x = extrairDoDia(leitura, agora)
        for (const a of x.agendamentos) { agendamentos.push(a); if (a.servicos.length) catalogo.add(a.servicos[0]) }
        bloqueios.push(...x.bloqueios)
        avisos.push(...x.avisos)
        return { dia, agendamentos: x.agendamentos.length, bloqueios: x.bloqueios.length, fechado: false }
      }
      const naoLido = (dia, erro) => ({ dia, agendamentos: 0, bloqueios: 0, fechado: false, erro })
      // lê um dia → { leitura } ou { erro }
      const lerUmDia = async (dia) => {
        let leitura = null
        try {
          leitura = await F.lerAgenda(dia)
          if (!temTabela(leitura)) {                       // vazio: fechado de verdade ou a tela ainda carregando?
            await esperar(1500)
            leitura = await F.recarregarDia(dia)
          }
        } catch (e) {
          if (e && e.codigo === 'conexao_duplicada') throw e
          return { erro: (e && e.message) || String(e) }
        }
        if (!leitura) return { erro: 'não consegui ler' }
        if (temTabela(leitura) && leitura.linhasFora > 0) return { erro: `${leitura.linhasFora} linha(s) da agenda ficaram fora da leitura` }
        return { leitura }
      }

      // 1ª passada: a agenda de cada dia
      let diaAberto = null          // um dia desta exportação que mostrou agenda
      const aConferir = []          // posições em resumoDias: "fechado" que a tela não provou
      for (let i = 0; i < dias.length; i++) {
        const dia = dias[i]
        checar()
        await status(`Lendo ${dm(dia)} (dia ${i + 1} de ${dias.length})…`, 'muted', { rodando: true, feito: i, total: dias.length })
        const antesTinha = temLinhasNaTela()
        const r = await lerUmDia(dia)
        if (r.erro) { resumoDias.push(naoLido(dia, r.erro)); continue }
        if (!temTabela(r.leitura)) {
          if (!telaFechada()) { resumoDias.push(naoLido(dia, 'a agenda não apareceu')); continue }
          // "Sem horários para esta data": só prova que o dia está fechado quando as linhas do dia
          // anterior sumiram. Se a tela já estava assim, o aviso pode ser o do dia anterior com a
          // agenda nova ainda chegando: esses são conferidos depois, vindo de um dia com agenda.
          resumoDias.push({ dia, agendamentos: 0, bloqueios: 0, fechado: true })
          if (!antesTinha) aConferir.push(resumoDias.length - 1)
          continue
        }
        diaAberto = dia
        resumoDias.push(guardar(dia, r.leitura))
        await esperar(250)
      }

      // confere os "fechados" sem prova: abre um dia com agenda e volta para o dia
      for (let k = 0; k < aConferir.length; k++) {
        const i = aConferir[k]
        const dia = resumoDias[i].dia
        checar()
        await status(`Conferindo ${dm(dia)}, que apareceu como fechado (${k + 1} de ${aConferir.length})…`, 'muted',
          { rodando: true, feito: dias.length, total: dias.length })
        const semProva = 'não consegui confirmar se o dia está fechado'
        if (!diaAberto) { resumoDias[i] = naoLido(dia, semProva); continue }
        let aberto = false
        try { aberto = temTabela(await F.lerAgenda(diaAberto)) } catch (e) { if (e && e.codigo === 'conexao_duplicada') throw e }
        if (!aberto) { resumoDias[i] = naoLido(dia, semProva); continue }
        const r = await lerUmDia(dia)
        if (r.erro) resumoDias[i] = naoLido(dia, r.erro)
        else if (temTabela(r.leitura)) resumoDias[i] = guardar(dia, r.leitura)   // tinha agenda: o aviso era do dia anterior
        else if (!telaFechada()) resumoDias[i] = naoLido(dia, 'a agenda não apareceu')
      }

      // 2ª passada: os serviços de quem tem mais de um
      const pendentes = agendamentos.filter((a) => !a.servicos.length)
      if (pendentes.length && (!opts || opts.lerServicos !== false)) {
        const nomes = [...catalogo]
        let feitos = 0
        let diaLido = null
        for (const a of pendentes) {
          checar()
          await status(`Lendo os serviços de quem tem mais de um (${feitos + 1} de ${pendentes.length})…`, 'muted',
            { rodando: true, feito: feitos, total: pendentes.length })
          try {
            if (diaLido !== a.dia) { await F.lerAgenda(a.dia); diaLido = a.dia }
            // com o número do agendamento: se o horário mudou de dono no meio, não abre o de outro cliente
            let r = await F.lerAgendamento(a.dia, a.profissional, a.hora, nomes, a.id)
            if (r && !r.ok) {                               // a tela foi redesenhada: relê o dia e tenta mais uma vez
              await F.recarregarDia(a.dia)
              r = await F.lerAgendamento(a.dia, a.profissional, a.hora, nomes, a.id)
            }
            if (r && r.ok) {
              let s = (r.servicos || []).map(limpo).filter(Boolean)
              if (!s.length) s = servicosDoTexto(r.texto, nomes)
              if (s.length && s.length <= 6) a.servicos = s
              if (r.fechou === false) { janelaAberta = true; break }
            }
          } catch (e) {
            if (e && e.codigo === 'conexao_duplicada') throw e
            // este fica sem os serviços lidos; o painel novo mostra para conferir
          }
          feitos++
          await esperar(200)
        }
      }
    } catch (e) {
      parou = true
      erroFinal = e
    }

    // volta a agenda para o dia em que estava (se der)
    let naoVoltou = false
    try {
      if (diaOriginal && !janelaAberta && !(erroFinal && erroFinal.codigo) && !F.conexaoDuplicada()) await F.lerAgenda(diaOriginal)
    } catch { naoVoltou = true /* fica no dia em que parou */ }
    chrome.storage.onChanged.removeListener(pararListener)
    globalThis.__bmExpRodando = false

    if (erroFinal && erroFinal.codigo === 'conexao_duplicada') {
      await status('Parei: apareceu "Existem conexões diferentes abertas". Não cliquei em nada. Feche as outras abas ou aparelhos do painel, recarregue esta aba e exporte de novo.',
        'err', { rodando: false, fim: Date.now() })
      return { ok: false, motivo: 'conexão duplicada' }
    }
    if (erroFinal && !(erroFinal instanceof Parou)) {
      await status('Não consegui terminar: ' + (erroFinal.message || erroFinal), 'err', { rodando: false, fim: Date.now() })
      return { ok: false, motivo: erroFinal.message || String(erroFinal) }
    }
    if (erroFinal instanceof Parou && !agendamentos.length) {
      await status('Parado. Nenhum arquivo foi gerado.', 'muted', { rodando: false, fim: Date.now() })
      return { ok: false, motivo: 'parado' }
    }

    const arquivo = montarArquivo(de, ate, resumoDias, agendamentos, bloqueios, avisos, parou)
    let guardou = true
    try { await store.set({ agExpResultado: arquivo }) } catch { guardou = false }
    let nome = null
    if (!opts || opts.baixar !== false) { try { nome = baixar(arquivo) } catch { nome = null } }
    const r = arquivo.resumo
    const linhas = [
      parou ? 'Parado antes do fim: o arquivo tem só os dias lidos.' : 'Pronto.',
      `${r.agendamentos} horário(s) marcado(s) e ${r.bloqueios} bloqueio(s), de ${dm(de)} a ${dm(ate)}.`,
      `${r.dias_com_agenda} dia(s) com agenda, ${r.dias_fechados} fechado(s).`,
    ]
    if (r.dias_nao_lidos.length) linhas.push(`ATENÇÃO: não consegui ler ${r.dias_nao_lidos.length} dia(s): ${r.dias_nao_lidos.map(dm).join(', ')}. Exporte de novo.`)
    if (r.servicos_nao_lidos) linhas.push(`${r.servicos_nao_lidos} horário(s) com mais de um serviço ficaram sem os serviços lidos (o painel novo avisa para conferir).`)
    if (avisos.length) linhas.push(`ATENÇÃO: ${avisos.length} linha(s) da agenda NÃO entraram no arquivo porque não reconheci (veja a lista abaixo). Confira esses horários à mão.`)
    if (janelaAberta) linhas.push('ATENÇÃO: um agendamento ficou aberto na tela do painel. Feche a janela à mão, sem mudar nada. Parei de abrir os outros.')
    if (naoVoltou) linhas.push('A agenda do painel ficou em outro dia: escolha de novo o dia que você quer ver.')
    linhas.push(nome ? `Arquivo baixado: ${nome}` : 'Toque em "Baixar o arquivo".')
    await status(linhas.join('\n'), r.dias_nao_lidos.length || janelaAberta || avisos.length ? 'err' : 'ok',
      { rodando: false, fim: Date.now(), pronto: true, guardou, resumo: r, dias: resumoDias, avisos: avisos.slice(0, 40), segundos: Math.round((Date.now() - inicio) / 1000) })
    return { ok: true, resumo: r, nome, guardou }
  }

  const api = { exportar, rodando: () => !!globalThis.__bmExpRodando, extrairDoDia, servicosDoTexto, montarArquivo, listaDeDias }
  globalThis.BMExportaAgenda = api
  if (typeof module !== 'undefined') module.exports = api
})()
