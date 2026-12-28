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
 * LER TUDO (opts.completo): o período pode começar no passado. Além dos horários
 * futuros e dos bloqueios, o arquivo leva:
 *   - as comandas já finalizadas (linhas "realizado"), com serviços, produtos,
 *     valores e formas de pagamento: a mesma informação que o painel carrega ao
 *     abrir uma comanda finalizada, pedida sem clicar em nada;
 *   - o clube: contratos e cobranças dos meses do período (quem pagou e quando);
 *   - o cadastro de produtos.
 * Esses pedidos são só de leitura, saem da própria aba logada do painel, um de
 * cada vez, e só para os endereços da lista ENDERECOS. Nenhum outro endereço do
 * painel é chamado.
 *
 * Guarda em chrome.storage.local:
 *   agExpStatus     { texto, classe, quando, rodando, feito, total, fim? }
 *   agExpResultado  o arquivo pronto (para "Baixar de novo")
 *   agExpParar      timestamp (botão "Parar")
 *
 * SERVIÇOS DE QUEM TEM MAIS DE UM (1.16.0): a linha da agenda só diz "2 serviços". A
 * extensão pergunta ao painel pelo número do agendamento (getComanda, a mesma leitura
 * que a tela faz ao abrir um horário), sem abrir nada. Se não responder, abre o
 * agendamento só para ler e fecha, como antes.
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
  function extrairDoDia(leitura, agora, completo) {
    const agendamentos = []
    const bloqueios = []
    const avisos = []
    const comandas = []          // só no modo completo: o que já foi atendido
    const naoFinalizados = []    // só no modo completo: horário que já passou e continua "agendado"
    const diaPassado = !!(completo && agora && leitura.dia < agora.dia)
    const blocosVistos = new Set()
    for (const b of leitura.barbeiros || []) {
      const hs = (b.horarios || []).slice().sort((x, y) => R.paraMin(x.hora) - R.paraMin(y.hora))
      hs.forEach((h, i) => {
        const prox = hs.slice(i + 1).find((x) => R.paraMin(x.hora) > R.paraMin(h.hora))
        const oc = h.onclick || null
        if (h.estado === 'ocupado') {
          const passou = !!(agora && (leitura.dia < agora.dia || (leitura.dia === agora.dia && R.paraMin(h.hora) <= R.paraMin(agora.hora))))
          const base = () => ({
            id: h.idAgendamento ? String(h.idAgendamento) : null,
            dia: leitura.dia, hora: h.hora, ate: prox ? prox.hora : null,
            profissional: limpo(b.nome), cliente: limpo(h.nome), telefone: limpo(h.telefone), servico_texto: semHifen(h.servico),
          })
          if (oc && oc.acao === 'realizado') {                             // já atendido
            if (completo) comandas.push({ ...base(), lida: false })
            return
          }
          const texto = semHifen(h.servico)
          const varios = !texto || RX_VARIOS.test(texto)
          if (passou) { if (completo) naoFinalizados.push({ ...base(), servicos: varios ? [] : [texto] }); return }
          agendamentos.push({
            id: h.idAgendamento ? String(h.idAgendamento) : null,
            dia: leitura.dia, hora: h.hora, ate: prox ? prox.hora : null,
            profissional: limpo(b.nome), cliente: limpo(h.nome), telefone: limpo(h.telefone),
            servicos: varios ? [] : [texto], servico_texto: texto,
          })
        } else if (h.estado === 'bloqueado') {
          if (diaPassado) return                                           // bloqueio de dia que já passou não interessa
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
    // as colunas lidas no dia (mesmo as que ficaram sem nenhuma linha): o painel precisa saber quem foi lido
    const colunas = (leitura.barbeiros || []).map((b) => limpo(b.nome)).filter(Boolean)
    return { agendamentos, bloqueios, avisos, comandas, naoFinalizados, colunas }
  }

  // ── LER TUDO: pedidos de leitura, só para estes endereços ────────────────
  const ENDERECOS = {
    comanda:   { m: 'POST', p: '/painel-adm/public/pages/agenda/ajax/getComandaFinalizada.ajax.php' },          // id
    aberta:    { m: 'POST', p: '/painel-adm/public/pages/ajax/agenda/getComanda.ajax.php' },                     // id_agendamento, data
    contratos: { m: 'GET',  p: '/painel-adm/public/pages/ajax/assinatura_pacote/contratos.ajax.php' },
    cobrancas: { m: 'POST', p: '/painel-adm/public/pages/ajax/assinatura_pacote/vendas.ajax.php' },             // data_inicial, data_final
    detalhe:   { m: 'POST', p: '/painel-adm/public/pages/ajax/assinatura_pacote/dadosAssinatura.ajax.php' },    // + id_venda_assinatura_pacote, tipo
    produtos:  { m: 'GET',  p: '/painel-adm/public/pages/ajax/produtos/getDadosProdutos.ajax.php' },
  }
  async function pedir(chave, campos) {
    const e = ENDERECOS[chave]
    if (!e) throw new Error('endereço fora da lista')
    if (location.origin !== 'https://agendas.link') throw new Error('esta aba não é a do painel')
    const init = { method: e.m, credentials: 'same-origin', cache: 'no-store',
      headers: { 'X-Requested-With': 'XMLHttpRequest', Accept: 'application/json, text/javascript, */*; q=0.01' } }
    if (e.m === 'POST') {
      init.headers['Content-Type'] = 'application/x-www-form-urlencoded; charset=UTF-8'
      init.body = new URLSearchParams(campos || {}).toString()
    }
    const resp = await fetch(location.origin + e.p, init)
    if (!resp.ok) throw new Error('o painel respondeu ' + resp.status)
    const texto = await resp.text()
    try { return JSON.parse(texto) } catch { throw new Error('o painel não devolveu os dados (a sessão caiu?)') }
  }
  const semErro = (j) => !!j && typeof j === 'object' && j.error !== true && j.error !== 'true'
  const numero = (v) => {
    const n = typeof v === 'number' ? v : parseFloat(String(v == null ? '' : v).replace(/\s/g, '').replace(',', '.'))
    return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0
  }
  const dataDe = (v) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v || '')); return m && m[1] > '2000' && m[2] !== '00' && m[3] !== '00' ? `${m[1]}-${m[2]}-${m[3]}` : null }
  const primeiraPalavra = (t) => (R.normServico(String(t || '')).split(' ')[0] || '')

  /** A resposta de uma comanda finalizada → os campos do arquivo (null se não tem a forma esperada). */
  function comandaDe(j) {
    if (!j || typeof j !== 'object' || !Array.isArray(j.servicos)) return null
    const lista = (x) => (Array.isArray(x) ? x.filter((i) => i && typeof i === 'object') : [])
    return {
      cliente: limpo(j.cliente), telefone: limpo(j.telefone),
      servicos: lista(j.servicos).map((s) => ({ nome: semHifen(s.nome), valor: numero(s.valor_realizado), desconto: numero(s.desconto) })).filter((s) => s.nome).slice(0, 12),
      produtos: lista(j.produtos).map((p) => ({ nome: limpo(p.nome), qtd: Math.min(Math.max(Math.round(numero(p.quantidade)) || 1, 1), 99),
        valor: numero(p.valor_realizado), desconto: numero(p.desconto) })).filter((p) => p.nome).slice(0, 20),
      pagamentos: lista(j.total).map((t) => ({ forma: limpo(t.nome), valor: numero(t.valor) })).filter((t) => t.forma && t.valor > 0).slice(0, 8),
      total: numero(j.valorTotal),
      sinal: j.sinal && typeof j.sinal === 'object' ? numero(j.sinal.valor) : 0,
      assinaturas: lista(j.assinaturas).length,
      obs: limpo(j.descricao).slice(0, 200),
    }
  }

  /** A resposta de um agendamento em aberto (a mesma que a tela pede ao abrir) → cliente, telefone, hora e serviços. */
  function abertaDe(j) {
    const x = j && typeof j === 'object' && Array.isArray(j.data) ? j.data[0] : null
    if (!x || typeof x !== 'object' || !Array.isArray(x.comanda)) return null
    const hora = String(x.horario_inicio || '').trim().slice(0, 5)
    return { cliente: limpo(x.nome_cliente), telefone: limpo(x.telefone), hora: /^\d{2}:\d{2}$/.test(hora) ? hora : '',
      servicos: [...new Set(x.comanda.filter((s) => s && typeof s === 'object' && String(s.tipo || 'servico') === 'servico')
        .map((s) => semHifen(s.nome)).filter(Boolean))].slice(0, 6) }
  }

  const ultimoDiaDoMes = (mes) => { const [a, m] = mes.split('-').map(Number); return paraDia(new Date(Date.UTC(a, m, 0))) }
  function mesesEntre(de, ate, max) {
    const out = []
    let [a, m] = de.slice(0, 7).split('-').map(Number)
    const fim = ate.slice(0, 7)
    for (;;) {
      const mes = `${a}-${String(m).padStart(2, '0')}`
      if (mes > fim) break
      out.push(mes)
      m++; if (m > 12) { m = 1; a++ }
    }
    return out.slice(-max)
  }

  /** As listas do clube (contratos, cobranças por mês e o detalhe de quem pagou) → o bloco "clube" do arquivo. */
  function clubeDe(contratos, cobrancas, detalhes, meses, soCobrancas) {
    const brutos = cobrancas.map((c) => String(c.valor == null ? '' : c.valor).trim()).filter(Boolean)
    const inteiros = brutos.length > 0 && brutos.every((v) => /^\d+$/.test(v))
    const ordenados = brutos.map(Number).filter(Number.isFinite).sort((x, y) => x - y)
    const mediana = ordenados.length ? ordenados[Math.floor(ordenados.length / 2)] : 0
    const centavos = inteiros && mediana >= 1000              // o painel de lá guarda o valor do clube em centavos
    const reais = (v) => (centavos ? Math.round(numero(v)) / 100 : numero(v))
    const sim = (v) => v === true || v === 1 || String(v) === '1'
    const vistos = new Set()
    return {
      lido: true, meses, valores_em: centavos ? 'centavos' : 'reais',
      // só as cobranças (recebidas, vencidas e a receber): a lista de contratos não foi lida, então quem está
      // ativo lá sem cobrança no período não vai para o arquivo
      so_cobrancas: !!soCobrancas,
      contratos: contratos.map((c) => ({
        id: String(c.id_venda_assinatura_pacote || ''), nome: limpo(c.nome_cliente), telefone: limpo(c.telefone),
        ativo: sim(c.status) && !sim(c.excluido), desde: dataDe(c.data_cadastro), plano: limpo(c.nome_plano),
        cartao: c.cartao != null && String(c.cartao) !== '' && String(c.cartao) !== '0',
      })).filter((c) => c.id),
      cobrancas: cobrancas.map((c) => {
        const id = String(c.id_cobrancas_assinatura_pacote || '')
        if (!id || vistos.has(id)) return null
        vistos.add(id)
        const d = detalhes.get(id) || {}
        return {
          id, contrato: String(c.id_venda_assinatura_pacote || ''), nome: limpo(c.nome_cliente), telefone: limpo(c.telefone),
          plano: limpo(c.nome_assinatura), vencimento: dataDe(c.data_vencimento), dia: Math.round(numero(c.dia_vencimento)) || null,
          valor: reais(c.valor), pago: sim(c.pago), excluida: sim(c.excluido), contrato_ativo: sim(c.status),
          vencida: c.vencido == null ? null : sim(c.vencido),               // a marca "vencido" da tela de lá, quando vem
          recusada: sim(c.recusada) || /recusad/i.test(String(c.status_pagamento || '')),
          situacao: limpo(c.status_pagamento).slice(0, 40),
          online: sim(c.forma_pagamento),                                   // 1 = cobrado pelo Agenda Serviço; 0 = baixa na barbearia
          pago_em: dataDe(d.data_pagamento) || dataDe(d.data_recebida),
          pix: d.id_cobranca_pix != null && String(d.id_cobranca_pix) !== '' && String(d.id_cobranca_pix) !== '0',
          metodo: d.metodo_pagamento == null ? null : String(d.metodo_pagamento),
        }
      }).filter(Boolean),
    }
  }

  /**
   * As cobranças do clube mês a mês (pelo vencimento), contadas como a tela "Assinatura" de lá conta: todas as linhas
   * da lista, separadas em recebidas, vencidas e a receber. Só números: serve para o dono conferir com a tela de lá.
   */
  function clubeResumoDe(cobrancas, hoje) {
    const porMes = new Map()
    const r2 = (v) => Math.round(v * 100) / 100
    for (const c of Array.isArray(cobrancas) ? cobrancas : []) {
      const mes = String((c && c.vencimento) || '').slice(0, 7)
      if (!/^\d{4}-\d{2}$/.test(mes)) continue
      let m = porMes.get(mes)
      if (!m) {
        m = { mes, total: 0, valor: 0, recebidas: 0, valor_recebido: 0, a_receber: 0, valor_a_receber: 0, vencidas: 0, valor_vencido: 0,
          excluidas: 0, excluidas_recebidas: 0, valor_excluidas_recebido: 0 }
        porMes.set(mes, m)
      }
      const v = Number(c.valor) || 0
      m.total++; m.valor += v
      if (c.pago) { m.recebidas++; m.valor_recebido += v }
      else if (c.vencida === true || (c.vencida == null && hoje && c.vencimento < hoje)) { m.vencidas++; m.valor_vencido += v }
      else { m.a_receber++; m.valor_a_receber += v }
      if (c.excluida) { m.excluidas++; if (c.pago) { m.excluidas_recebidas++; m.valor_excluidas_recebido += v } }
    }
    return [...porMes.values()].sort((x, y) => (x.mes < y.mes ? -1 : 1)).map((m) => ({ ...m, valor: r2(m.valor), valor_recebido: r2(m.valor_recebido),
      valor_a_receber: r2(m.valor_a_receber), valor_vencido: r2(m.valor_vencido), valor_excluidas_recebido: r2(m.valor_excluidas_recebido) }))
  }

  /** O cadastro de produtos do painel de lá → o bloco "produtos" do arquivo. */
  function produtosDe(lista) {
    const sim = (v) => String(v) === '1'
    return (Array.isArray(lista) ? lista : []).filter((p) => p && typeof p === 'object').map((p) => ({
      id: String(p.id_produto || ''), nome: limpo(p.nome_produto), preco: numero(p.valor_venda), custo: numero(p.valor_custo),
      controla_estoque: sim(p.controlar_estoque), estoque: Math.round(numero(p.estoque_atual)),
      comissao: sim(p.produto_comissionado) ? numero(p.comissao) : 0, ativo: sim(p.status), ordem: Math.round(numero(p.ordem)),
    })).filter((p) => p.nome).slice(0, 500)
  }

  /**
   * Assinantes ATIVOS que não têm cobrança cadastrada neste mês nem nos seguintes. No Agenda Serviço o dono deixava
   * assim os filhos e adicionais de um plano, que são cobrados junto com outro titular. Recebe as duas listas como
   * o painel de lá devolve (contratos e cobranças) e o dia de hoje (aaaa-mm-dd).
   */
  function semCobrancaDe(contratos, cobrancas, hoje) {
    const sim = (v) => v === true || v === 1 || String(v) === '1'
    const mesAtual = String(hoje || '').slice(0, 7)
    const porContrato = new Map()                     // contrato → { atual, ultima, paga }
    for (const c of Array.isArray(cobrancas) ? cobrancas : []) {
      if (!c || typeof c !== 'object' || sim(c.excluido)) continue
      const id = String(c.id_venda_assinatura_pacote || ''), venc = dataDe(c.data_vencimento)
      if (!id || !venc) continue
      const x = porContrato.get(id) || { atual: false, ultima: null, paga: false }
      if (venc.slice(0, 7) >= mesAtual) x.atual = true
      if (!x.ultima || venc > x.ultima) { x.ultima = venc; x.paga = sim(c.pago) }
      porContrato.set(id, x)
    }
    const de = (c) => porContrato.get(String(c.id_venda_assinatura_pacote)) || null
    const ativos = (Array.isArray(contratos) ? contratos : []).filter((c) => c && typeof c === 'object'
      && String(c.id_venda_assinatura_pacote || '') && sim(c.status) && !sim(c.excluido))
    const comCobranca = ativos.filter((c) => de(c) && de(c).atual)
    const titular = new Map()                         // telefone (DDD + 8 últimos) → nome de quem tem cobrança
    for (const c of comCobranca) { const k = R.chaveTelefone(c.telefone); if (k && !titular.has(k)) titular.set(k, limpo(c.nome_cliente)) }
    const lista = ativos.filter((c) => !(de(c) && de(c).atual)).map((c) => {
      const x = de(c)
      return { nome: limpo(c.nome_cliente), telefone: limpo(c.telefone), plano: limpo(c.nome_plano), desde: dataDe(c.data_cadastro),
        ultima_cobranca: x ? x.ultima : null, ultima_paga: x ? x.paga : null,
        mesmo_telefone_de: titular.get(R.chaveTelefone(c.telefone)) || null }
    }).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
    return { ativos: ativos.length, com_cobranca: comCobranca.length, sem_cobranca: lista }
  }

  /**
   * Lê os contratos do clube e as cobranças de 4 meses (dois para trás, este e o próximo) e guarda a lista de quem
   * está ativo sem cobrança. Só lê: usa os mesmos dois endereços de leitura do "Ler tudo", um pedido de cada vez.
   * → { ok, motivo?, hoje, meses, ativos, com_cobranca, sem_cobranca: [...] }
   */
  async function semCobranca() {
    if (globalThis.__bmTesteRodando) return { ok: false, motivo: 'Há um teste de agendamento rodando nesta aba. Espere ele terminar.' }
    if (globalThis.__bmExpRodando) return { ok: false, motivo: 'Há uma leitura rodando nesta aba. Espere ela terminar.' }
    const F = fonte()
    const v = F.verificar()
    if (!v.ok) return { ok: false, motivo: v.motivo }
    const DUP = 'Apareceu "Existem conexões diferentes abertas". Não cliquei em nada. Feche as outras abas ou aparelhos do painel, recarregue esta aba e tente de novo.'
    if (F.conexaoDuplicada()) return { ok: false, motivo: DUP }
    globalThis.__bmExpRodando = true
    try {
      const hoje = R.agoraBR().dia
      const mesMais = (n) => { const [a, m] = hoje.slice(0, 7).split('-').map(Number); return paraDia(new Date(Date.UTC(a, m - 1 + n, 1))).slice(0, 7) }
      const meses = [mesMais(-2), mesMais(-1), mesMais(0), mesMais(1)]
      const jc = await pedir('contratos')
      if (!semErro(jc) || !Array.isArray(jc.data)) throw new Error('a lista de contratos não veio')
      const cobr = []
      for (const mes of meses) {
        if (F.conexaoDuplicada()) return { ok: false, motivo: DUP }
        await esperar(200)
        const jv = await pedir('cobrancas', { data_inicial: `${mes}-01`, data_final: ultimoDiaDoMes(mes) })
        if (!semErro(jv) || !Array.isArray(jv.data)) throw new Error(`as cobranças de ${mes.slice(5)}/${mes.slice(0, 4)} não vieram`)
        cobr.push(...jv.data)
      }
      const r = { ok: true, lido_em: Date.now(), hoje, meses, ...semCobrancaDe(jc.data, cobr, hoje) }
      let guardou = true
      try { await store.set({ agClubeSemCob: r }) } catch { guardou = false }
      return { ...r, guardou }
    } catch (e) {
      return { ok: false, motivo: 'Não consegui ler o clube: ' + (e && e.message ? e.message : e) }
    } finally {
      globalThis.__bmExpRodando = false
    }
  }

  function montarArquivo(de, ate, dias, agendamentos, bloqueios, avisos, parou, tudo) {
    const naoLidos = agendamentos.filter((a) => !a.servicos.length).length
    const arquivo = montarBase(de, ate, dias, agendamentos, bloqueios, avisos, parou, naoLidos)
    if (!tudo) return arquivo
    const comandas = tudo.comandas || []
    const clube = tudo.clube || { lido: false }
    const produtos = tudo.produtos || null
    arquivo.formato = 'demoi-agenda-servico-completo'
    arquivo.hoje = tudo.hoje
    arquivo.completo = arquivo.completo && !comandas.some((c) => !c.lida) && clube.lido !== false && produtos !== null
    Object.assign(arquivo.resumo, {
      comandas: comandas.length, comandas_nao_lidas: comandas.filter((c) => !c.lida).length,
      comandas_valor: Math.round(comandas.reduce((s, c) => s + (c.lida ? (c.servicos || []).reduce((x, i) => x + i.valor, 0) + (c.produtos || []).reduce((x, i) => x + i.valor, 0) : 0), 0) * 100) / 100,
      nao_finalizados: (tudo.naoFinalizados || []).length,
      clube_contratos: (clube.contratos || []).length, clube_cobrancas: (clube.cobrancas || []).length,
      clube_pagas: (clube.cobrancas || []).filter((c) => c.pago && !c.excluida).length,
      clube_valor_pago: Math.round((clube.cobrancas || []).reduce((s, c) => s + (c.pago && !c.excluida ? c.valor : 0), 0) * 100) / 100,
      clube_so_cobrancas: !!clube.so_cobrancas, clube_meses: clubeResumoDe(clube.cobrancas || [], tudo.hoje),
      produtos: produtos ? produtos.length : 0,
      profissionais: [...new Set([...agendamentos, ...comandas].map((a) => a.profissional))].sort(),
    })
    arquivo.comandas = comandas
    arquivo.nao_finalizados = tudo.naoFinalizados || []
    arquivo.profissionais_lidos = tudo.colunas || []
    arquivo.clube = clube
    arquivo.produtos = produtos || []
    return arquivo
  }

  function montarBase(de, ate, dias, agendamentos, bloqueios, avisos, parou, naoLidos) {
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

  const nomeDoArquivo = (arquivo) => (arquivo.formato === 'demoi-agenda-servico-completo'
    ? `agenda-servico-completo-${arquivo.de}-a-${arquivo.ate}.json` : `agendamentos-futuros-${arquivo.de}-a-${arquivo.ate}.json`)
  function baixar(arquivo) {
    const nome = nomeDoArquivo(arquivo)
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
    const completo = !!(opts && opts.completo)
    if (!completo && de < agora.dia) return { ok: false, motivo: 'O primeiro dia não pode ser antes de hoje.' }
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
    const comandas = []
    const naoFinalizados = []
    const colunas = new Set()
    let clube = { lido: false }
    let produtos = null
    let parou = false
    let erroFinal = null
    let janelaAberta = false

    try {
      await store.remove('agExpResultado').catch(() => {})
      const { agTesteServicos = [] } = await store.get('agTesteServicos')
      const catalogo = new Set(agTesteServicos.map(limpo).filter(Boolean))

      // um dia com agenda → as linhas do arquivo e o resumo do dia
      const guardar = (dia, leitura) => {
        const x = extrairDoDia(leitura, agora, completo)
        for (const a of x.agendamentos) { agendamentos.push(a); if (a.servicos.length) catalogo.add(a.servicos[0]) }
        bloqueios.push(...x.bloqueios)
        avisos.push(...x.avisos)
        comandas.push(...x.comandas)
        naoFinalizados.push(...x.naoFinalizados)
        for (const c of x.colunas || []) colunas.add(c)
        const r = { dia, agendamentos: x.agendamentos.length, bloqueios: x.bloqueios.length, fechado: false }
        if (completo) r.comandas = x.comandas.length
        return r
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
      const pendentes = agendamentos.concat(naoFinalizados.filter((a) => a.dia === agora.dia)).filter((a) => !a.servicos.length)
      if (pendentes.length && (!opts || opts.lerServicos !== false)) {
        const nomes = [...catalogo]
        let feitos = 0
        let diaLido = null
        for (const a of pendentes) {
          checar()
          await status(`Lendo os serviços de quem tem mais de um (${feitos + 1} de ${pendentes.length})…`, 'muted',
            { rodando: true, feito: feitos, total: pendentes.length })
          // primeiro pergunta ao painel pelo número do agendamento (só leitura, sem abrir nada na tela)
          if (a.id) {
            try {
              const d = abertaDe(await pedir('aberta', { id_agendamento: a.id, data: a.dia }))
              const outro = d && ((d.hora && d.hora !== a.hora)
                || (a.telefone && d.cliente && a.cliente && primeiraPalavra(a.cliente) !== primeiraPalavra(d.cliente)))
              if (d && !outro && d.servicos.length) {
                a.servicos = d.servicos
                // telefone fora do padrão: a linha da agenda vem com tudo junto no nome
                if (!a.telefone && d.cliente) { a.cliente = d.cliente; a.telefone = d.telefone }
              }
            } catch (e) { /* não respondeu: tenta pela tela */ }
            if (a.servicos.length) { feitos++; await esperar(120); continue }
          }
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

      if (completo) {
        // 3ª passada: o que tem em cada comanda finalizada (um pedido de leitura por comanda, sem clicar)
        let falhas = 0
        for (let i = 0; i < comandas.length; i++) {
          const c = comandas[i]
          checar()
          if (!c.id) continue
          if (falhas >= 5) break                                 // o painel parou de responder: não insiste
          if (i % 5 === 0) await status(`Lendo as comandas finalizadas (${i + 1} de ${comandas.length})…`, 'muted', { rodando: true, feito: i, total: comandas.length })
          try {
            const d = comandaDe(await pedir('comanda', { id: c.id }))
            if (!d) throw new Error('resposta sem a comanda')
            // é a mesma pessoa que aparece na linha da agenda?
            if (c.cliente && d.cliente && primeiraPalavra(c.cliente) !== primeiraPalavra(d.cliente)) throw new Error('a comanda é de outro cliente')
            Object.assign(c, { cliente: d.cliente || c.cliente, telefone: d.telefone || c.telefone, servicos: d.servicos, produtos: d.produtos,
              pagamentos: d.pagamentos, total: d.total, sinal: d.sinal, assinaturas: d.assinaturas, obs: d.obs, lida: true })
            falhas = 0
          } catch (e) {
            c.erro = String((e && e.message) || e).slice(0, 80)
            falhas++
          }
          await esperar(120)
        }

        // o clube: as cobranças de cada mês do período (recebidas, vencidas e a receber) e o dia em que cada uma foi
        // paga. A lista de contratos só é lida se o dono pedir: ela traz quem está ativo lá sem cobrança cadastrada.
        if (!opts || opts.clube !== false) {
          try {
            checar()
            const lerContratos = !!(opts && opts.contratos === true)
            await status(lerContratos ? 'Lendo o clube (contratos e cobranças)…' : 'Lendo o clube (cobranças recebidas, vencidas e a receber)…',
              'muted', { rodando: true, feito: 0, total: 1 })
            const meses = mesesEntre(de < agora.dia ? de : agora.dia, agora.dia, 6)
            let contratos = []
            if (lerContratos) {
              const jc = await pedir('contratos')
              if (!semErro(jc) || !Array.isArray(jc.data)) throw new Error('a lista de contratos não veio')
              contratos = jc.data.filter((x) => x && typeof x === 'object')
            }
            const cobr = []
            for (const mes of meses) {
              checar()
              const jv = await pedir('cobrancas', { data_inicial: `${mes}-01`, data_final: ultimoDiaDoMes(mes) })
              if (!semErro(jv) || !Array.isArray(jv.data)) throw new Error(`as cobranças de ${mes.slice(5)}/${mes.slice(0, 4)} não vieram`)
              cobr.push(...jv.data.filter((x) => x && typeof x === 'object'))
              await esperar(200)
            }
            // o dia do pagamento só aparece na ficha de cada contrato: lê a de quem tem cobrança paga
            const detalhes = new Map()
            const tipoDe = new Map([...cobr, ...contratos].map((x) => [String(x.id_venda_assinatura_pacote), String(x.tipo == null ? '1' : x.tipo)]))
            const comPaga = [...new Set(cobr.filter((x) => String(x.pago) === '1').map((x) => String(x.id_venda_assinatura_pacote)))].filter(Boolean)
            let falhasDet = 0
            for (let i = 0; i < comPaga.length && falhasDet < 5; i++) {
              checar()
              if (i % 5 === 0) await status(`Lendo o dia de cada pagamento do clube (${i + 1} de ${comPaga.length})…`, 'muted', { rodando: true, feito: i, total: comPaga.length })
              try {
                const jd = await pedir('detalhe', { data_inicial: `${meses[0]}-01`, data_final: ultimoDiaDoMes(meses[meses.length - 1]),
                  id_venda_assinatura_pacote: comPaga[i], tipo: tipoDe.get(comPaga[i]) || '1' })
                const lista = semErro(jd) && jd.data && Array.isArray(jd.data.cobrancasCliente) ? jd.data.cobrancasCliente : null
                if (!lista) throw new Error('sem a ficha')
                for (const x of lista) if (x && x.id_cobrancas_assinatura_pacote != null) detalhes.set(String(x.id_cobrancas_assinatura_pacote), x)
                falhasDet = 0
              } catch { falhasDet++ }
              await esperar(120)
            }
            clube = clubeDe(contratos, cobr, detalhes, meses, !lerContratos)
            clube.sem_dia_do_pagamento = clube.cobrancas.filter((x) => x.pago && !x.pago_em).length
          } catch (e) {
            if (e && e.codigo === 'conexao_duplicada') throw e
            if (e instanceof Parou) throw e
            clube = { lido: false, erro: String((e && e.message) || e).slice(0, 120) }
          }
        } else clube = { lido: null }

        // o cadastro de produtos
        if (!opts || opts.produtos !== false) {
          try {
            checar()
            await status('Lendo o cadastro de produtos…', 'muted', { rodando: true, feito: 0, total: 1 })
            const jp = await pedir('produtos')
            if (!semErro(jp) || !Array.isArray(jp.data)) throw new Error('a lista de produtos não veio')
            produtos = produtosDe(jp.data)
          } catch (e) {
            if (e && e.codigo === 'conexao_duplicada') throw e
            if (e instanceof Parou) throw e
            produtos = null
            avisos.push({ dia: agora.dia, hora: '', profissional: 'Produtos', texto: 'não consegui ler o cadastro de produtos: ' + String((e && e.message) || e).slice(0, 80) })
          }
        } else produtos = []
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
    if (erroFinal instanceof Parou && !agendamentos.length && !comandas.some((c) => c.lida)) {
      await status('Parado. Nenhum arquivo foi gerado.', 'muted', { rodando: false, fim: Date.now() })
      return { ok: false, motivo: 'parado' }
    }

    const arquivo = montarArquivo(de, ate, resumoDias, agendamentos, bloqueios, avisos, parou,
      completo ? { comandas, naoFinalizados, clube, produtos, hoje: agora.dia, colunas: [...colunas].sort() } : null)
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
    if (completo) {
      const brl = (v) => 'R$ ' + Number(v || 0).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.')
      linhas.push(`${r.comandas} comanda(s) finalizada(s), ${brl(r.comandas_valor)} em serviços e produtos.`)
      if (r.comandas_nao_lidas) linhas.push(`ATENÇÃO: ${r.comandas_nao_lidas} comanda(s) finalizada(s) ficaram sem os valores lidos. Leia de novo.`)
      if (r.nao_finalizados) linhas.push(`${r.nao_finalizados} horário(s) que já passaram continuam em aberto no Agenda Serviço (não foram finalizados lá).`)
      if (clube.lido) {
        // os mesmos quatro números da tela "Assinatura" de lá, mês a mês, para conferir
        for (const m of r.clube_meses) {
          linhas.push(`Clube ${m.mes.slice(5)}/${m.mes.slice(0, 4)}: ${m.total} cobrança(s) (${brl(m.valor)}) · ${m.recebidas} recebida(s) (${brl(m.valor_recebido)}) · `
            + `${m.a_receber} a receber (${brl(m.valor_a_receber)}) · ${m.vencidas} vencida(s) (${brl(m.valor_vencido)}).`)
          if (m.excluidas) linhas.push(`  Dessas, ${m.excluidas} de contrato excluído lá (${m.excluidas_recebidas} recebida(s), ${brl(m.valor_excluidas_recebido)}).`)
        }
        linhas.push(clube.so_cobrancas ? 'Clube lido só pelas cobranças: quem está ativo lá sem cobrança no período não vai para o arquivo.'
          : `Clube: ${r.clube_contratos} contrato(s) lido(s), com ou sem cobrança.`)
      } else if (clube.lido === false) linhas.push(`ATENÇÃO: não consegui ler o clube${clube.erro ? ' (' + clube.erro + ')' : ''}. Leia de novo.`)
      if (clube.lido && clube.sem_dia_do_pagamento) linhas.push(`${clube.sem_dia_do_pagamento} mensalidade(s) paga(s) vieram sem o dia do pagamento: entram com o dia do vencimento.`)
      if (produtos) linhas.push(`Produtos: ${r.produtos} no cadastro.`)
    }
    if (r.dias_nao_lidos.length) linhas.push(`ATENÇÃO: não consegui ler ${r.dias_nao_lidos.length} dia(s): ${r.dias_nao_lidos.map(dm).join(', ')}. Exporte de novo.`)
    if (r.servicos_nao_lidos) linhas.push(`${r.servicos_nao_lidos} horário(s) com mais de um serviço ficaram sem os serviços lidos (o painel novo avisa para conferir).`)
    if (avisos.length) linhas.push(`ATENÇÃO: ${avisos.length} linha(s) da agenda NÃO entraram no arquivo porque não reconheci (veja a lista abaixo). Confira esses horários à mão.`)
    if (janelaAberta) linhas.push('ATENÇÃO: um agendamento ficou aberto na tela do painel. Feche a janela à mão, sem mudar nada. Parei de abrir os outros.')
    if (naoVoltou) linhas.push('A agenda do painel ficou em outro dia: escolha de novo o dia que você quer ver.')
    linhas.push(nome ? `Arquivo baixado: ${nome}` : 'Toque em "Baixar o arquivo".')
    const faltou = completo && (r.comandas_nao_lidas || clube.lido === false || produtos === null)
    await status(linhas.join('\n'), r.dias_nao_lidos.length || janelaAberta || avisos.length || faltou ? 'err' : 'ok',
      { rodando: false, fim: Date.now(), pronto: true, guardou, resumo: r, dias: resumoDias, avisos: avisos.slice(0, 40), segundos: Math.round((Date.now() - inicio) / 1000) })
    return { ok: true, resumo: r, nome, guardou }
  }

  const api = { exportar, rodando: () => !!globalThis.__bmExpRodando, extrairDoDia, servicosDoTexto, montarArquivo, listaDeDias,
    comandaDe, abertaDe, clubeDe, clubeResumoDe, produtosDe, mesesEntre, nomeDoArquivo, ENDERECOS, semCobranca, semCobrancaDe }
  globalThis.BMExportaAgenda = api
  if (typeof module !== 'undefined') module.exports = api
})()
