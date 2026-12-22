/* ============================================================================
 * FONTE "PAINEL" — único arquivo que conhece a tela do Agenda Serviço.
 *
 * Roda DENTRO da aba do painel já aberta e logada (injetado pela extensão),
 * então usa a sessão de quem estiver logado. Não pede nem guarda senha, e
 * trocar de usuário no painel não exige mudar nada aqui.
 *
 * QUANDO O AGENDA SERVIÇO LIBERAR A API: escreva um `fonte-api.js` que defina
 * `globalThis.FonteAgenda` com os MESMOS métodos abaixo e injete ele no lugar
 * deste. Regras (regras.js) e fluxo (fluxo.js) não mudam.
 *
 *   verificar()                         → { ok, motivo? }
 *   conexaoDuplicada()                  → boolean
 *   lerAgenda(dia 'YYYY-MM-DD')         → { dia, barbeiros:[{ nome, horarios:[
 *                                            { hora, estado, nome?, telefone?, servico?, fim? }] }] }
 *                                          estado: livre | ocupado | bloqueado | desconhecido
 *   prepararAgendamento(pedido, checar) → { duracoes:{ SERVIÇO: min }, catalogo:[...], sessao }
 *   confirmarAgendamento(sessao, pedido, checar) → { clicou:true }  (clica UMA vez)
 *   desistir(sessao)                    → fecha o formulário sem salvar
 *   lerAgendamento(dia, barbeiro, hora, catalogo) → { ok, servicos, texto }  (só leitura)
 *   textoDoHorario(dia, barbeiro, hora) → texto da tela nesse horário (sem clicar)
 *   planoAtivo(telefone)                → { conferido, ativo, achados }  (Assinatura > Contratos)
 *   diagnosticar()                      → texto pra suporte
 *
 * SEGURANÇA: todo clique passa por `clicar()`, que recusa qualquer coisa com
 * cara de Bloquear, Encaixe, Editar, Excluir ou "Atualizar a página".
 *
 * A estrutura da tela foi descrita, não inspecionada. Os leitores procuram a
 * FORMA (hora no começo do bloco, botão "Agendar", lista "Adicionar serviço")
 * em vez de classes. Se algo não for achado, o pedido para ANTES de agendar e o
 * botão "Diagnóstico da agenda" mostra como a página está montada.
 * ==========================================================================*/
;(function () {
  const R = globalThis.RegrasAgenda

  class ErroFonte extends Error {
    constructor(msg, codigo) { super(msg); this.codigo = codigo || 'fonte' }
  }

  const PROIBIDO = /bloque|encaix|editar|excluir|deletar|apagar|atualizar a p|recarregar/i
  const RX_HORA = /^\s*(\d{1,2}):(\d{2})(?:\s*(?:-|–|às|as|até|ate|a)\s*(\d{1,2}):(\d{2}))?/
  const RX_TEL = /(?:\+?55\s*)?\(?\d{2}\)?[\s.-]*9?[\s.-]*\d{4}[\s.-]*\d{4}/

  const esperar = (ms) => new Promise((r) => setTimeout(r, ms))
  const txt = (el) => (el?.innerText ?? el?.textContent ?? '').replace(/\s+/g, ' ').trim()
  const norm = (t) => R.semAcento(t).toLowerCase().replace(/\s+/g, ' ').trim()

  function visivel(el) {
    if (!el || !el.isConnected) return false
    if (!(el.offsetWidth || el.offsetHeight || el.getClientRects().length)) return false
    const s = getComputedStyle(el)
    return s.visibility !== 'hidden' && s.display !== 'none' && Number(s.opacity) !== 0
  }

  // ── "Existem conexões diferentes abertas" ────────────────────────────────
  function conexaoDuplicada() {
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      if (/conex(o|õ)es diferentes abertas/i.test(n.nodeValue) && visivel(n.parentElement)) return true
    }
    return false
  }
  function checarConexao() {
    if (conexaoDuplicada()) throw new ErroFonte('Apareceu "Existem conexões diferentes abertas".', 'conexao_duplicada')
  }

  async function esperarAte(fn, timeout = 5000, passo = 150) {
    const fim = Date.now() + timeout
    for (;;) {
      checarConexao()
      const v = fn()
      if (v) return v
      if (Date.now() > fim) return null
      await esperar(passo)
    }
  }

  // Espera a página parar de mudar (fim do carregamento por AJAX).
  async function esperarQuieto(quieto = 700, max = 10000) {
    let ultima = Date.now()
    const obs = new MutationObserver(() => { ultima = Date.now() })
    obs.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true })
    const ini = Date.now()
    try {
      while (Date.now() - ultima < quieto && Date.now() - ini < max) {
        checarConexao()
        await esperar(100)
      }
    } finally { obs.disconnect() }
  }

  // ── Clique com trava de segurança ────────────────────────────────────────
  function rotulo(el) {
    if (!el) return ''
    return [txt(el).slice(0, 60), el.getAttribute('title'), el.getAttribute('aria-label'),
      el.getAttribute('data-original-title'), el.getAttribute('value'), el.getAttribute('name')]
      .filter(Boolean).join(' ')
  }
  function clicar(el, oQue) {
    if (!el) throw new ErroFonte(`Não achei ${oQue}.`)
    const alvos = [el]
    const botao = el.closest('button, a, [role=button], label')
    if (botao && botao !== el && txt(botao).length < 40) alvos.push(botao)
    for (const a of alvos) {
      const r = rotulo(a)
      if (PROIBIDO.test(r)) throw new ErroFonte(`Clique recusado por segurança em ${oQue} ("${r.slice(0, 40)}").`, 'seguranca')
    }
    checarConexao()
    el.scrollIntoView({ block: 'center', inline: 'center' })
    el.click()
  }

  // Valor em campo controlado por jQuery/React/máscara: setter nativo + eventos.
  function preencher(input, valor) {
    const proto = input instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
    const set = Object.getOwnPropertyDescriptor(proto, 'value').set
    input.focus()
    set.call(input, valor)
    for (const tipo of ['input', 'keyup', 'change']) {
      const ev = tipo === 'keyup' ? new KeyboardEvent('keyup', { bubbles: true, key: 'Process' }) : new Event(tipo, { bubbles: true })
      input.dispatchEvent(ev)
    }
    input.dispatchEvent(new Event('blur', { bubbles: true }))
  }

  // ── Campo de data ────────────────────────────────────────────────────────
  function campoData() {
    const ins = Array.from(document.querySelectorAll('input')).filter((i) => visivel(i) && !i.closest('.modal, [role=dialog]'))
    return ins.find((i) => i.type === 'date')
      || ins.find((i) => /^\d{2}\/\d{2}\/\d{4}$/.test(i.value) || /^\d{4}-\d{2}-\d{2}$/.test(i.value))
      || ins.find((i) => /data|date/i.test(`${i.id} ${i.name} ${i.className} ${i.placeholder}`))
      || null
  }
  function valorParaCampo(input, dia) {
    const [y, m, d] = dia.split('-')
    return input.type === 'date' || /^\d{4}-/.test(input.value) ? dia : `${d}/${m}/${y}`
  }
  function diaDoCampo(input) {
    const v = input?.value || ''
    let m = v.match(/^(\d{4})-(\d{2})-(\d{2})/)
    if (m) return `${m[1]}-${m[2]}-${m[3]}`
    m = v.match(/^(\d{2})\/(\d{2})\/(\d{4})/)
    if (m) return `${m[3]}-${m[2]}-${m[1]}`
    return null
  }

  // Datas que as linhas da agenda trazem no onclick. É a prova de qual dia o
  // painel está MOSTRANDO — o campo de data muda na hora, mas a agenda chega
  // depois (no teste real, o campo dizia 14 e as linhas ainda eram do dia 16).
  function diasNasLinhas() {
    const dias = new Set()
    for (const tr of document.querySelectorAll('tr[onclick*="toggleModal"]')) {
      const oc = lerOnclick(tr)
      if (oc?.dia) dias.add(oc.dia)
    }
    return dias
  }
  function carregando() {
    const s = document.querySelector('.blurAllReload')
    return !!(s && visivel(s))
  }

  async function definirData(dia, forcar = false) {
    const campo = campoData()
    if (!campo) throw new ErroFonte('Não achei o campo de data da agenda.')
    const mostrando = () => { const d = diasNasLinhas(); return d.size === 1 && d.has(dia) }
    if (diaDoCampo(campo) === dia && !forcar && mostrando() && !carregando()) return
    if (diaDoCampo(campo) !== dia || forcar) preencher(campo, valorParaCampo(campo, dia))
    await esperar(400)
    if (diaDoCampo(campoData()) !== dia) throw new ErroFonte(`O painel não aceitou o dia ${dia} no campo de data.`)
    // Espera a agenda do dia chegar de verdade: linhas com a data pedida e sem
    // o "carregando". Dia sem nenhuma linha (fechado) também vale, desde que
    // as linhas do dia anterior tenham sumido.
    const ok = await esperarAte(() => !carregando() && (mostrando() || diasNasLinhas().size === 0), 20000, 200)
    if (!ok) {
      const vistos = [...diasNasLinhas()].join(', ') || 'nenhum'
      throw new ErroFonte(`O painel não mostrou a agenda de ${dia} (as linhas ainda são de ${vistos}).`)
    }
    await esperarQuieto(500, 5000)
    if (!(mostrando() || diasNasLinhas().size === 0)) throw new ErroFonte(`A agenda mudou de dia enquanto eu lia (${[...diasNasLinhas()].join(', ')}).`)
  }

  function assinaturaAgenda() {
    return encontrarHorarios().map((h) => txt(h.slot)).join('|').slice(0, 5000)
  }

  // ── Leitura da agenda ────────────────────────────────────────────────────
  // Cada horário da agenda começa com a hora. O "bloco do horário" é o maior
  // ancestral que contém UMA hora só.
  function encontrarHorarios() {
    const nos = []
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
    let anteriorTexto = ''
    let anteriorEraHora = false
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      const v = n.nodeValue
      if (!v || !v.trim()) continue
      const pai = n.parentElement
      const m = v.match(RX_HORA)
      const ehHora = !!m && !!pai && !pai.closest('script, style, select, option, input, textarea, .modal, [role=dialog], nav, header')
        && visivel(pai)
      if (ehHora) {
        // "09:00" "-" "10:00" em nós separados: o segundo é o FIM do primeiro,
        // não um horário livre.
        if (anteriorEraHora && /(-|–|às|as|até|ate|\ba)\s*$/i.test(anteriorTexto) && nos.length) {
          nos[nos.length - 1].fim = `${m[1].padStart(2, '0')}:${m[2]}`
        } else {
          nos.push({ no: n, hora: `${m[1].padStart(2, '0')}:${m[2]}`, fim: m[3] ? `${m[3].padStart(2, '0')}:${m[4]}` : null })
        }
        anteriorEraHora = true
        anteriorTexto = ''
      } else {
        if (/^\s*(-|–|às|as|até|ate|a)\s*$/i.test(v)) { anteriorTexto = v; continue }
        anteriorEraHora = false
        anteriorTexto = v
      }
    }
    const conta = (el) => { let c = 0; for (const x of nos) if (el.contains(x.no)) c++; return c }
    for (const x of nos) {
      let slot = x.no.parentElement
      while (slot.parentElement && slot.parentElement !== document.body && conta(slot.parentElement) === 1) slot = slot.parentElement
      x.slot = slot
    }
    return nos
  }

  function ehRosa(el) {
    for (let e = el, i = 0; e && i < 3; e = e.firstElementChild, i++) {
      const m = getComputedStyle(e).backgroundColor.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?/)
      if (!m) continue
      const [r, g, b, a] = [Number(m[1]), Number(m[2]), Number(m[3]), m[4] == null ? 1 : Number(m[4])]
      if (a < 0.2) continue
      if (r > 150 && r - g > 20 && r - b > 5 && b >= g - 10) return true
    }
    return false
  }

  function classificar(x) {
    const linhas = (x.slot.innerText || '').split('\n').map((s) => s.replace(/\s+/g, ' ').trim()).filter(Boolean)
    // Tira a hora (e o fim) do texto.
    let fim = x.fim || null
    for (const l of linhas) {
      const m = l.match(RX_HORA)
      if (m && m[3] && !fim) fim = `${m[3].padStart(2, '0')}:${m[4]}`
    }
    const resto = linhas.map((l) => l.replace(RX_HORA, '').trim()).filter((l) => l && !/^(-|–|às|até)$/i.test(l))
    const juntos = resto.join(' ')
    const classes = [x.slot, ...x.slot.querySelectorAll('*')].map((e) => String(e.className?.baseVal ?? e.className ?? '')).join(' ')
    // Cuidado: o painel usa Tailwind, e "block" lá é só display:block.
    // Bloqueio é "bloq…", "indispon…" ou o ícone de cadeado.
    const rosa = ehRosa(x.slot) || /\bbg-(pink|rose)-/.test(classes)
    const marcaBloqueio = /bloq|indispon|\bfa-lock\b|\bbi-lock/i.test(classes)
    const acao = x.acao || ''
    const base = { hora: x.hora, fim }

    const tel = juntos.match(RX_TEL)
    if (tel) {
      const semTel = resto.map((l) => l.replace(RX_TEL, '').trim()).filter(Boolean)
      let nome = semTel[0] || ''
      let servico = semTel.slice(1).join(' | ')
      if (resto.length === 1) {
        const [antes, depois] = juntos.split(tel[0])
        nome = (antes || '').trim()
        servico = (depois || '').trim()
      }
      servico = servico.replace(/\|?\s*R\$\s*[\d.,]+/g, '').replace(/[\s|]+$/, '').trim()
      return { ...base, estado: 'ocupado', nome: nome.replace(/[-–|•]+$/, '').trim(), telefone: tel[0].trim(), servico }
    }
    if (!juntos || /^(livre|dispon[ií]vel|\+|agendar)$/i.test(juntos)) {
      if (rosa || marcaBloqueio) return { ...base, estado: 'bloqueado', nome: '' }
      // Na tabela do painel, a linha livre chama toggleModalAgendar(..., 'agendar').
      // Linha vazia com outra ação não dá pra afirmar que está livre.
      if (acao && acao !== 'agendar') return { ...base, estado: 'desconhecido', nome: `(ação ${acao})` }
      return { ...base, estado: 'livre' }
    }
    if (rosa || marcaBloqueio || /bloque|almo|avulso|folga|indispon|fechad|ausen/i.test(juntos)) {
      return { ...base, estado: 'bloqueado', nome: juntos.replace(/bloqueado:?/i, '').trim() || juntos }
    }
    // Tem texto, sem telefone e sem cara de bloqueio: não é livre, e não dá pra
    // dizer o que é. Na conta de "cabe", isso conta como ocupado.
    return { ...base, estado: 'desconhecido', nome: juntos }
  }

  function nomeDoCabecalho(col, slots) {
    // 1) Texto da coluna que não pertence a nenhum horário.
    const w = document.createTreeWalker(col, NodeFilter.SHOW_TEXT)
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      const t = n.nodeValue.replace(/\s+/g, ' ').trim()
      if (!t || !/[a-zA-ZÀ-ÿ]/.test(t) || t.length > 40) continue
      if (slots.some((s) => s.contains(n))) continue
      if (!visivel(n.parentElement)) continue
      return t
    }
    // 2) O texto visível logo acima da coluna, alinhado com ela.
    const r = slots[0].getBoundingClientRect()
    const meio = (r.left + r.right) / 2
    let melhor = null
    for (const el of document.querySelectorAll('th, td, div, span, h1, h2, h3, h4, h5, h6, p, strong, b')) {
      if (el.children.length) continue
      const t = txt(el)
      if (!t || !/[a-zA-ZÀ-ÿ]/.test(t) || t.length > 40 || RX_HORA.test(t) || !visivel(el)) continue
      const e = el.getBoundingClientRect()
      if (e.bottom > r.top + 2 || meio < e.left || meio > e.right) continue
      if (!melhor || e.bottom > melhor.b) melhor = { t, b: e.bottom }
    }
    return melhor?.t || ''
  }

  // Agrupa os horários em colunas (uma por barbeiro).
  function agruparColunas(nos) {
    const grupos = new Map()
    const add = (chave, x, nomeFn) => {
      if (!grupos.has(chave)) grupos.set(chave, { nomeFn, itens: [] })
      grupos.get(chave).itens.push(x)
    }
    const slotsDe = (el) => nos.filter((x) => el.contains(x.slot))
    const horasUnicas = (lista) => new Set(lista.map((x) => x.hora)).size === lista.length

    for (const x of nos) {
      const td = x.slot.closest('td, th')
      if (td) {
        const tabela = td.closest('table')
        const idx = td.cellIndex
        add(`t:${idx}:${[...document.querySelectorAll('table')].indexOf(tabela)}`, x, () => {
          const cab = tabela.querySelector('thead tr') || tabela.querySelector('tr')
          return txt(cab?.children[idx]) || ''
        })
        continue
      }
      let col = x.slot
      while (col.parentElement && col.parentElement !== document.body && horasUnicas(slotsDe(col.parentElement))) col = col.parentElement
      add(col, x, () => nomeDoCabecalho(col, slotsDe(col).map((s) => s.slot)))
    }

    let colunas = [...grupos.values()]
    // Se cada horário virou uma coluna, as linhas são por HORA (não por
    // barbeiro). Aí as colunas saem da posição na tela.
    if (colunas.length > 1 && colunas.every((c) => c.itens.length === 1)) {
      const porX = []
      for (const x of nos) {
        const r = x.slot.getBoundingClientRect()
        let g = porX.find((p) => Math.abs(p.x - r.left) < 10)
        if (!g) { g = { x: r.left, itens: [] }; porX.push(g) }
        g.itens.push(x)
      }
      porX.sort((a, b) => a.x - b.x)
      colunas = porX.map((g) => ({ itens: g.itens, nomeFn: () => nomeDoCabecalho(document.body, g.itens.map((s) => s.slot)) }))
    }
    return colunas
  }

  // ── Layout real do painel (visto no diagnóstico de 14/12/2026) ───────────
  // Cada barbeiro é uma <table>. Cada horário é um <tr> com
  //   onclick="toggleModalAgendar(this, 'ID_BARBEIRO', 'HH:MM:SS', 'YYYY-MM-DD', 'agendar')"
  // e a hora no <th scope="row"> (junto de um checkbox de seleção, que NÃO é
  // tocado). Ler por aqui é mais seguro que pela forma do texto: o onclick
  // diz o barbeiro, a hora e o dia de cada linha.
  //
  // Ações vistas no painel (diagnóstico de 14/12/2026):
  //   'agendar'     → livre. Só esta abre o formulário de agendamento.
  //   'agendado'    → ocupado. 5º argumento = id do agendamento.
  //   'desbloqueio' → bloqueado. Argumentos: id do bloqueio, início, FIM,
  //                   barbeiro e NOME do bloqueio ('REUNIAO', '' …).
  //                   Clicar abriria o desbloqueio: NUNCA é clicada.
  // O tipo da linha manda; a cor (rosa = rgb(252,179,179)) é só conferência.
  function lerOnclick(tr) {
    const m = String(tr.getAttribute('onclick') || '').match(/toggleModal\w*\(\s*this\s*,(.*)\)/)
    if (!m) return null
    const a = [...m[1].matchAll(/'([^']*)'/g)].map((x) => x[1])
    const hm = (a[1] || '').match(/^(\d{1,2}):(\d{2})/)
    if (!hm || !/^\d{4}-\d{2}-\d{2}$/.test(a[2] || '')) return null
    const hhmm = (t) => { const x = String(t || '').match(/^(\d{1,2}):(\d{2})/); return x ? `${x[1].padStart(2, '0')}:${x[2]}` : null }
    return { idBarbeiro: a[0], hora: `${hm[1].padStart(2, '0')}:${hm[2]}`, dia: a[2], acao: a[3] || '',
      idRegistro: a[4] || null, inicio: hhmm(a[5]), fim: hhmm(a[6]), nomeBloqueio: (a[8] || '').trim() }
  }

  function classificarLinha(tr, hora, oc) {
    const h = classificar({ slot: tr, hora, acao: '' })
    const base = { hora, fim: h.fim || null }
    const acao = oc?.acao || ''
    if (acao === 'desbloqueio' || tr.classList.contains('blocked')) {
      return { ...base, estado: 'bloqueado', nome: oc?.nomeBloqueio || (h.estado === 'bloqueado' ? h.nome : '') || '', fim: oc?.fim || base.fim }
    }
    // 'realizado' = atendimento já feito (aparece em dia passado/hoje).
    if (acao === 'agendado' || acao === 'realizado' || tr.classList.contains('agendado')) {
      const idAgendamento = oc?.idRegistro || tr.getAttribute('idagendamento') || null
      if (h.estado === 'ocupado') return { ...h, idAgendamento, servico: (h.servico || '').replace(/^[-–\s]+/, '') }
      return { ...base, estado: 'ocupado', idAgendamento, nome: h.nome || '', telefone: null, servico: '' }
    }
    if (acao === 'agendar') {
      // Livre pelo tipo da linha — sem olhar cor (a linha livre tem cores de
      // hover que confundiam a leitura). Se houver texto de cliente, não é livre.
      const resto = (tr.innerText || '').replace(RX_HORA, '').replace(/\s+/g, ' ').trim()
      if (!resto) return { ...base, estado: 'livre' }
      if (h.estado === 'ocupado') return h
      return { ...base, estado: 'desconhecido', nome: resto.slice(0, 40) }
    }
    return { ...base, estado: 'desconhecido', nome: acao ? `(linha "${acao}")` : '(linha sem tipo)' }
  }
  function horaDoTh(th) {
    // Só o texto direto do <th>: dentro da linha pode haver outras horas
    // (início/fim do atendimento).
    for (const n of th.childNodes) {
      if (n.nodeType === 3) { const m = n.nodeValue.match(RX_HORA); if (m) return `${m[1].padStart(2, '0')}:${m[2]}` }
    }
    const m = txt(th).match(RX_HORA)
    return m ? `${m[1].padStart(2, '0')}:${m[2]}` : null
  }
  function tabelasDaAgenda() {
    return Array.from(document.querySelectorAll('table')).filter((t) => {
      if (!visivel(t) || t.closest('.modal, [role=dialog]')) return false
      const linhas = Array.from(t.querySelectorAll(':scope > tbody > tr, :scope > tr'))
      const comHora = linhas.filter((tr) => tr.querySelector(':scope > th, :scope > td') && horaDoTh(tr.querySelector(':scope > th, :scope > td')))
      // 3 linhas com hora, ou menos quando a linha é mesmo da agenda (profissional com 1 ou 2 horários no dia)
      return comHora.length >= 3 || comHora.some((tr) => tr.matches('tr[onclick]') && lerOnclick(tr))
    })
  }
  function nomeDaTabela(tabela, todas) {
    const thead = tabela.querySelector('thead')
    if (thead && /[a-zA-ZÀ-ÿ]{2}/.test(txt(thead)) && txt(thead).length <= 40) return txt(thead)
    let col = tabela
    while (col.parentElement && col.parentElement !== document.body && todas.filter((t) => col.parentElement.contains(t)).length === 1) col = col.parentElement
    const w = document.createTreeWalker(col, NodeFilter.SHOW_TEXT)
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      const t = n.nodeValue.replace(/\s+/g, ' ').trim()
      if (!t || !/[a-zA-ZÀ-ÿ]{2}/.test(t) || t.length > 40 || tabela.contains(n) || !visivel(n.parentElement)) continue
      return t
    }
    return ''
  }
  function lerPorTabelas(diaEsperado) {
    const tabelas = tabelasDaAgenda()
    if (!tabelas.length) return null
    const mapa = new Map()
    const lidas = new Set()
    const barbeiros = tabelas.map((tabela, i) => {
      const nome = nomeDaTabela(tabela, tabelas) || `Coluna ${i + 1}`
      let idBarbeiro = null
      const horarios = []
      for (const tr of tabela.querySelectorAll(':scope > tbody > tr, :scope > tr')) {
        const th = tr.querySelector(':scope > th, :scope > td')
        const hora = th && horaDoTh(th)
        if (!hora) continue
        lidas.add(tr)
        const oc = lerOnclick(tr)
        if (oc?.dia && diaEsperado && oc.dia !== diaEsperado) throw new ErroFonte(`A agenda na tela é de ${oc.dia}, não de ${diaEsperado}.`)
        if (oc?.idBarbeiro) idBarbeiro = idBarbeiro || oc.idBarbeiro
        const h = classificarLinha(tr, hora, oc)
        if (oc) { h.onclick = oc }
        horarios.push(h)
        mapa.set(`${R.normNome(nome)}|${hora}`, tr)
      }
      horarios.sort((a, b) => R.paraMin(a.hora) - R.paraMin(b.hora))
      return { nome, idBarbeiro, horarios }
    })
    // Linhas da agenda que estão na tela e ficaram fora de todas as tabelas lidas.
    // Quem exporta precisa saber: um horário marcado pode estar numa delas.
    let linhasFora = 0
    for (const tr of document.querySelectorAll('tr[onclick*="toggleModal"]')) {
      if (lidas.has(tr) || tr.closest('.modal, [role=dialog]') || !visivel(tr) || !lerOnclick(tr)) continue
      linhasFora++
    }
    return { barbeiros, mapa, linhasFora }
  }

  let ultimoMapa = new Map() // "barbeiro|hora" → elemento do horário
  let ultimaLeitura = null
  let ultimasLinhasFora = 0

  function lerAgendaAtual(diaEsperado) {
    const porTabela = lerPorTabelas(diaEsperado)
    ultimasLinhasFora = porTabela ? porTabela.linhasFora : 0
    if (porTabela) {
      ultimoMapa = porTabela.mapa
      return porTabela.barbeiros
    }
    const nos = encontrarHorarios()
    const colunas = agruparColunas(nos)
    const mapa = new Map()
    const barbeiros = colunas.map((c, i) => {
      const nome = (c.nomeFn() || `Coluna ${i + 1}`).trim()
      const horarios = c.itens.map((x) => {
        mapa.set(`${R.normNome(nome)}|${x.hora}`, x.slot)
        return classificar(x)
      }).sort((a, b) => R.paraMin(a.hora) - R.paraMin(b.hora))
      return { nome, horarios }
    })
    ultimoMapa = mapa
    return barbeiros
  }

  // O painel às vezes redesenha a agenda de outro dia logo depois da troca
  // (no teste real voltou sozinho para o dia 14). Então: troca, espera, confere
  // e, se o dia na tela não for o pedido, troca de novo (até 3 vezes).
  async function lerDia(dia, forcar) {
    let ultimoErro = null
    for (let tentativa = 1; tentativa <= 3; tentativa++) {
      checarConexao()
      try {
        await definirData(dia, forcar || tentativa > 1)
        await esperar(800)
        await esperarQuieto(400, 4000)
        const barbeiros = lerAgendaAtual(dia)
        const d = diasNasLinhas()
        if (d.size > 1 || (d.size === 1 && !d.has(dia))) throw new ErroFonte(`A agenda mudou de dia enquanto eu lia (${[...d].join(', ')}).`)
        ultimaLeitura = { dia, barbeiros }
        return { dia, barbeiros, linhasFora: ultimasLinhasFora }
      } catch (e) {
        if (!(e instanceof ErroFonte) || e.codigo !== 'fonte') throw e
        ultimoErro = e
        await esperar(1000)
      }
    }
    throw ultimoErro
  }

  async function lerAgenda(dia) { return lerDia(dia, false) }
  async function recarregarDia(dia) { return lerDia(dia, true) }

  function acharBarbeiro(barbeiros, nome) {
    const alvo = R.normNome(nome)
    const iguais = barbeiros.filter((b) => R.normNome(b.nome) === alvo)
    if (iguais.length === 1) return iguais[0]
    const parecidos = barbeiros.filter((b) => R.normNome(b.nome).includes(alvo) || alvo.includes(R.normNome(b.nome)))
    return parecidos.length === 1 ? parecidos[0] : null
  }

  function verificar() {
    if (!/agendas\.link$/.test(location.hostname)) return { ok: false, motivo: 'Esta aba não é o Agenda Serviço.' }
    if (!/\/agenda\//.test(location.pathname)) return { ok: false, motivo: 'Abra a tela da Agenda (agenda.php) nesta aba.' }
    if (conexaoDuplicada()) return { ok: false, motivo: 'Apareceu "Existem conexões diferentes abertas".', codigo: 'conexao_duplicada' }
    if (!campoData()) return { ok: false, motivo: 'Não achei o campo de data. A sessão está logada e na tela da agenda?' }
    return { ok: true }
  }

  // ── Formulário de agendamento ────────────────────────────────────────────
  function botaoAgendarVisivel() {
    return Array.from(document.querySelectorAll('button, a, input[type=submit], input[type=button], [role=button]'))
      .find((b) => visivel(b) && norm(txt(b) || b.value) === 'agendar') || null
  }
  function acharFormulario() {
    const botao = botaoAgendarVisivel()
    if (!botao) return null
    let raiz = botao.closest('.modal-content, .modal, [role=dialog], .swal2-popup, form')
    if (!raiz) {
      raiz = botao.parentElement
      while (raiz && raiz !== document.body && raiz.querySelectorAll('input').length < 2) raiz = raiz.parentElement
    }
    return raiz && raiz !== document.body ? { raiz, botao } : null
  }

  // O painel redesenha o formulário ao escolher um serviço: o elemento guardado
  // fica solto da página. Por isso cada passo busca o formulário de novo.
  function formAtual() {
    const f = acharFormulario()
    if (!f) throw new ErroFonte('O formulário fechou no meio do preenchimento.')
    return f
  }

  function rotuloDoCampo(input) {
    const partes = [input.name, input.id, input.placeholder, input.getAttribute('aria-label')]
    if (input.id) {
      const lab = document.querySelector(`label[for="${CSS.escape(input.id)}"]`)
      if (lab) partes.push(txt(lab))
    }
    const lab = input.closest('label')
    if (lab) partes.push(txt(lab))
    const anterior = input.previousElementSibling
    if (anterior && !anterior.matches('input')) partes.push(txt(anterior))
    const grupo = input.closest('.form-group, .input-group, .col, [class*=col-]')
    const labGrupo = grupo?.querySelector('label')
    if (labGrupo) partes.push(txt(labGrupo))
    return norm(partes.filter(Boolean).join(' '))
  }
  function campoTexto(raiz, rx, evitar) {
    return Array.from(raiz.querySelectorAll('input, textarea'))
      .filter((i) => visivel(i) && !/^(checkbox|radio|hidden|submit|button|date)$/i.test(i.type))
      .find((i) => { const r = rotuloDoCampo(i); return rx.test(r) && !(evitar && evitar.test(r)) }) || null
  }

  function interruptor(raiz, rxRotulo) {
    const rotulos = Array.from(raiz.querySelectorAll('label, span, div, p, small, strong'))
      .filter((el) => visivel(el) && rxRotulo.test(norm(txt(el))) && txt(el).length < 40)
    for (const r of rotulos) {
      const alvo = (r.matches('label') && r.control)
        || r.querySelector('input[type=checkbox]')
        || r.parentElement?.querySelector('input[type=checkbox]')
        || r.parentElement?.parentElement?.querySelector('input[type=checkbox]')
      if (alvo) return { input: alvo, rotulo: r }
      const sw = r.parentElement?.querySelector('[role=switch], [aria-checked]')
      if (sw) return { input: sw, rotulo: r }
    }
    return null
  }
  const ligado = (x) => x.input.matches('input') ? x.input.checked : x.input.getAttribute('aria-checked') === 'true'

  // Lista "Adicionar serviço"
  function acharLista() {
    // No painel a lista é um "bottom sheet" que fica no HTML o tempo todo:
    // aberto = classe "ativo". Sem olhar a classe, ele parecia sempre aberto.
    const sheet = document.getElementById('bottomSheetServicoAgendar')
    if (sheet) return sheet.classList.contains('ativo') && visivel(sheet) ? sheet : null
    const titulo = Array.from(document.querySelectorAll('h1, h2, h3, h4, h5, h6, div, span, p, strong, label'))
      .find((el) => visivel(el) && el.children.length <= 1 && norm(txt(el)) === 'adicionar servico')
    if (!titulo) return null
    let raiz = titulo.parentElement
    while (raiz && raiz !== document.body && !(raiz.querySelector('input') && /R\$/.test(raiz.textContent))) raiz = raiz.parentElement
    return raiz && raiz !== document.body ? raiz : null
  }

  // Linhas da lista: menor bloco que tem um preço (R$) e um nome.
  function linhasDaLista(lista) {
    const precos = Array.from(lista.querySelectorAll('*')).filter((el) => el.children.length === 0 && /R\$\s*\d/.test(el.textContent) && visivel(el))
    const linhas = []
    for (const p of precos) {
      let linha = p.parentElement
      while (linha && linha !== lista && !temNome(linha, p)) linha = linha.parentElement
      if (!linha || linha === lista) continue
      if (linhas.some((l) => l.el === linha)) continue
      const folhas = Array.from(linha.querySelectorAll('*')).filter((e) => e.children.length === 0 && visivel(e)).map(txt).filter(Boolean)
      const nome = folhas.find((t) => /[a-zA-ZÀ-ÿ]{2}/.test(t) && !/R\$/.test(t) && R.duracaoEmMin(t) == null)
      const durTxt = folhas.find((t) => !/R\$/.test(t) && R.duracaoEmMin(t) != null && t !== nome)
      linhas.push({ el: linha, nome: nome || '', duracao: durTxt ? R.duracaoEmMin(durTxt) : null })
    }
    return linhas
  }
  function temNome(el, preco) {
    return Array.from(el.querySelectorAll('*')).some((e) => e !== preco && e.children.length === 0
      && /[a-zA-ZÀ-ÿ]{2}/.test(e.textContent) && !/R\$/.test(e.textContent) && R.duracaoEmMin(e.textContent) == null)
  }

  function botaoMais(raiz) {
    return Array.from(raiz.querySelectorAll('button, a, [role=button], span, i'))
      .filter(visivel)
      .find((b) => txt(b) === '+'
        || /adicionar servi/i.test(`${b.title} ${b.getAttribute('aria-label') || ''}`)
        || (/(fa|bi|mdi|icon)-?plus/i.test(String(b.className)) && txt(b).length <= 2)) || null
  }

  // Serviços que estão no formulário agora (com base no catálogo lido da lista).
  // O texto do chip pode vir com duração/preço/"x" grudados: "CABELO - 30min ×".
  const RX_SOBRA_CHIP = /^[\s\-–|•()×x✕]*((\d[\d:,.]*\s*(min|h|m)?)|(R\$\s*[\d.,]+)|[\s\-–|•()×x✕])*$/i
  function nomeDoChip(texto, nomes) {
    const t = R.normServico(texto)
    let melhor = null
    for (const n of nomes) {
      if ((t === n || (t.startsWith(n) && RX_SOBRA_CHIP.test(t.slice(n.length)))) && (!melhor || n.length > melhor.length)) melhor = n
    }
    return melhor
  }

  function servicosNoFormulario(raiz, catalogo) {
    const nomes = catalogo.map(R.normServico)
    const lista = acharLista()
    const fora = (el) => !(lista && lista.contains(el)) && !el.closest('input, select, textarea, option')
    const achados = []
    for (const el of raiz.querySelectorAll('*')) {
      if (el.children.length !== 0 || !visivel(el) || !fora(el)) continue
      const n = nomeDoChip(txt(el), nomes)
      if (n) achados.push({ nome: n, el })
    }
    // Um serviço pré-marcado que não apareceu na lista não seria reconhecido
    // pelo nome. Os "irmãos" de um chip conhecido (mesma tag, mesmo pai) são
    // chips também: entram com o texto que tiverem, e aí não batem com o pedido.
    const vistos = new Set(achados.map((a) => a.el))
    for (const a of achados.slice()) {
      let chip = a.el
      while (chip.parentElement && chip.parentElement !== raiz && txt(chip.parentElement).length <= 80
        && chip.parentElement.querySelectorAll('input').length === 0) chip = chip.parentElement
      const pai = chip.parentElement
      if (!pai) continue
      for (const irmao of pai.children) {
        if (irmao === chip || irmao.tagName !== chip.tagName || !visivel(irmao) || !fora(irmao)) continue
        if ([...vistos].some((v) => irmao.contains(v))) continue
        if (irmao.querySelector('input, select, textarea')) continue
        const t = txt(irmao).replace(/[×✕]\s*$/, '').trim()
        if (!t || !/[a-zA-ZÀ-ÿ]{3}/.test(t) || t.length > 80) continue
        if (/^(servicos?|servico\(s\)|nome|telefone|recorrente|bloquear horario|agendar|adicionar servico|cliente)\s*:?$/.test(norm(t))) continue
        const folha = Array.from(irmao.querySelectorAll('*')).find((e) => e.children.length === 0 && /[a-zA-ZÀ-ÿ]{3}/.test(e.textContent)) || irmao
        vistos.add(folha)
        achados.push({ nome: nomeDoChip(t, nomes) || R.normServico(t), el: folha })
      }
    }
    return achados
  }

  function controleRemover(chip) {
    let no = chip
    for (let i = 0; i < 3 && no && no.parentElement; i++, no = no.parentElement) {
      if (txt(no.parentElement).length > 120) break
      const c = Array.from(no.parentElement.querySelectorAll('button, a, span, i, [role=button]')).find((b) => visivel(b) && (
        /^(×|x|✕|✖)$/i.test(txt(b))
        || /(close|remove|times|xmark|fa-x\b|btn-remove)/i.test(String(b.className))
        || /remover|tirar/i.test(`${b.title} ${b.getAttribute('aria-label') || ''}`)))
      if (c) return c
    }
    return null
  }

  // Detalhe para o histórico quando o "Remover" não aparece.
  function infoRemover(chip) {
    const sheet = document.getElementById('bottomSheetServicoAgendar')
    const rm = sheet && sheet.querySelector('.ag-remover')
    const st = rm ? getComputedStyle(rm) : null
    return [
      `clicado: <${chip.tagName.toLowerCase()} class="${String(chip.className).slice(0, 40)}">`,
      `lista aberta: ${!!acharLista()}`,
      sheet ? `lista class="${String(sheet.className).slice(0, 60)}"` : 'sem lista',
      rm ? `Remover: display=${st.display} visibility=${st.visibility} opacity=${st.opacity} tamanho=${rm.offsetWidth}x${rm.offsetHeight} class="${String(rm.className).slice(0, 40)}" pai="${String(rm.parentElement?.className || '').slice(0, 40)}"` : 'sem botão Remover',
    ].join(' · ')
  }

  async function fecharLista() {
    const lista = acharLista()
    if (!lista) return
    const fechar = lista.querySelector('[data-fechar-sheet]')
      || Array.from(lista.querySelectorAll('button, a, span, [role=button]')).find((b) => visivel(b) && (
        /^(×|fechar|voltar|cancelar)$/i.test(txt(b)) || /close/i.test(String(b.className)) || /fechar|close/i.test(b.getAttribute('aria-label') || '')))
    if (fechar) clicar(fechar, 'o botão de fechar a lista de serviços')
    await esperarAte(() => !acharLista(), 3000)
  }

  async function escolherServico(form, servico, checar) {
    checar()
    const mais = botaoMais(formAtual().raiz)
    clicar(mais, 'o botão "+" de adicionar serviço')
    const lista = await esperarAte(acharLista, 5000)
    if (!lista) throw new ErroFonte('A lista "Adicionar serviço" não abriu.')
    await esperarQuieto(400, 4000)

    const catalogo = linhasDaLista(lista).map((l) => l.nome).filter(Boolean)
    const busca = Array.from(lista.querySelectorAll('input')).find((i) => visivel(i) && !/checkbox|radio|hidden/.test(i.type))
    if (busca) { preencher(busca, servico); await esperar(250); await esperarQuieto(400, 4000) }

    const alvo = R.normServico(servico)
    const linhas = linhasDaLista(lista).filter((l) => R.normServico(l.nome) === alvo)
    if (linhas.length === 0) { await fecharLista(); throw new ErroFonte(`O serviço "${servico}" não está na lista desse barbeiro.`, 'recusado') }
    const durs = new Set(linhas.map((l) => l.duracao))
    if (durs.size > 1) { await fecharLista(); throw new ErroFonte(`A lista tem "${servico}" com durações diferentes; não sei qual escolher.`) }
    const duracao = linhas[0].duracao
    if (!(duracao > 0)) { await fecharLista(); throw new ErroFonte(`Não consegui ler a duração de "${servico}" na lista.`) }

    checar()
    clicar(linhas[0].el, `o serviço "${servico}" na lista`)
    await esperarAte(() => !acharLista(), 4000)
    if (acharLista()) await fecharLista()
    await esperarQuieto(400, 3000)
    return { duracao, catalogo: [...new Set([...catalogo, linhas[0].nome])] }
  }

  async function prepararAgendamento(pedido, checar = () => {}) {
    checar()
    if (acharFormulario()) throw new ErroFonte('Já existe um formulário aberto no painel. Feche ele e peça de novo.')
    const leitura = ultimaLeitura
    if (!leitura || leitura.dia !== pedido.dia) throw new ErroFonte('Agenda do dia não lida antes de abrir o formulário.')
    const barb = acharBarbeiro(leitura.barbeiros, pedido.barbeiro)
    if (!barb) throw new ErroFonte(`Não achei o barbeiro "${pedido.barbeiro}" na agenda.`, 'recusado')
    const h = barb.horarios.find((x) => x.hora === pedido.hora)
    if (!h || h.estado !== 'livre') throw new ErroFonte(`O horário ${pedido.hora} não está livre.`, 'recusado')
    const slot = ultimoMapa.get(`${R.normNome(barb.nome)}|${pedido.hora}`)
    if (!slot) throw new ErroFonte(`Não achei a linha do horário ${pedido.hora} na tela.`)
    const oc = slot.matches('tr') ? lerOnclick(slot) : null
    if (slot.matches('tr[onclick]')) {
      if (!oc) throw new ErroFonte('A linha do horário tem um clique que não reconheço. Não vou clicar.', 'seguranca')
      if (oc.acao !== 'agendar') throw new ErroFonte(`A linha das ${pedido.hora} abre "${oc.acao}", não "agendar". Não vou clicar.`, 'seguranca')
      if (oc.dia !== pedido.dia || oc.hora !== pedido.hora) {
        throw new ErroFonte(`A linha clicável é de ${oc.dia} ${oc.hora}, não de ${pedido.dia} ${pedido.hora}.`)
      }
      if (barb.idBarbeiro && oc.idBarbeiro !== barb.idBarbeiro) throw new ErroFonte('A linha é de outro barbeiro.')
    }

    clicar(slot, `o horário ${pedido.hora} de ${barb.nome}`)
    let form = await esperarAte(acharFormulario, 4000)
    if (!form) {
      // Alguns painéis escutam o clique só no texto da hora.
      const alvo = Array.from(slot.querySelectorAll('*')).find((e) => e.children.length === 0 && RX_HORA.test(e.textContent)) || slot
      for (const tipo of ['mousedown', 'mouseup']) alvo.dispatchEvent(new MouseEvent(tipo, { bubbles: true }))
      clicar(alvo, `o horário ${pedido.hora}`)
      form = await esperarAte(acharFormulario, 4000)
    }
    if (!form) throw new ErroFonte('O formulário de agendamento não abriu ao clicar no horário.')

    // Se o formulário mostra o nome de OUTRO barbeiro e não o escolhido, para.
    const tf = norm(txt(form.raiz))
    const outros = leitura.barbeiros.filter((b) => b !== barb && b.nome.length > 2 && tf.includes(norm(b.nome)))
    if (outros.length && !tf.includes(norm(barb.nome))) {
      const sessao = { form }
      await desistir(sessao)
      throw new ErroFonte(`O formulário abriu para ${outros[0].nome}, não para ${barb.nome}.`)
    }

    const sessao = { form, barbeiro: barb.nome, catalogo: [] }
    const duracoes = {}
    for (const s of pedido.servicos) {
      const r = await escolherServico(form, s, checar)
      duracoes[R.normServico(s)] = r.duracao
      sessao.catalogo = [...new Set([...sessao.catalogo, ...r.catalogo])]
    }

    // Tira o que veio marcado e não foi pedido (ex.: LIMPEZA DE PELE PROFUNDA).
    const pedidos = pedido.servicos.map(R.normServico)
    for (let volta = 0; volta < 5; volta++) {
      const agora = servicosNoFormulario(formAtual().raiz, sessao.catalogo)
      const contagem = {}
      const sobra = agora.find((c) => {
        contagem[c.nome] = (contagem[c.nome] || 0) + 1
        return !pedidos.includes(c.nome) || contagem[c.nome] > 1
      })
      if (!sobra) break
      checar()
      const x = controleRemover(sobra.el)
      if (x) {
        clicar(x, `o "x" do serviço ${sobra.nome}`)
      } else {
        // No painel, clicar no serviço abre a lista com o botão "Remover"
        // (remove o serviço do formulário ainda não salvo).
        // O clique vai no item inteiro (.agendar-item), não só no texto.
        const chip = sobra.el.closest('.agendar-item') || sobra.el.closest('button, a, [role=button], [onclick]') || sobra.el
        clicar(chip, `o serviço ${sobra.nome}`)
        const lista = await esperarAte(acharLista, 4000)
        // O botão "Remover" pode aparecer um pouco depois da lista abrir.
        const achaRemover = () => {
          const l = acharLista()
          return l && Array.from(l.querySelectorAll('.ag-remover, button, a, [role=button]'))
            .find((b) => visivel(b) && (b.matches('.ag-remover') || /^remover$/i.test(txt(b))))
        }
        const remover = lista ? await esperarAte(achaRemover, 3000, 150) : null
        if (!remover) {
          const info = infoRemover(chip)
          await fecharLista()
          throw new ErroFonte(`Não consegui tirar o serviço "${sobra.nome}" do formulário. [${info}]`)
        }
        clicar(remover, `"Remover" do serviço ${sobra.nome}`)
        await esperarAte(() => !acharLista(), 3000)
        if (acharLista()) await fecharLista()
      }
      await esperar(300)
      await esperarQuieto(400, 3000)
    }
    const naTela = servicosNoFormulario(formAtual().raiz, sessao.catalogo).map((c) => c.nome)
    if (!R.mesmosServicos(naTela, pedidos)) {
      throw new ErroFonte(`Serviços no formulário (${naTela.join(', ') || 'nenhum'}) não batem com o pedido (${pedidos.join(', ')}).`)
    }
    return { duracoes, catalogo: sessao.catalogo, sessao }
  }

  async function confirmarAgendamento(sessao, pedido, checar = () => {}) {
    if (!acharFormulario()) throw new ErroFonte('O formulário fechou antes de agendar.')
    let form = formAtual()
    checar()

    const tel = campoTexto(form.raiz, /telefone|celular|fone|whats/)
    const nome = campoTexto(form.raiz, /nome|cliente/, /telefone|celular|fone|whats|servi/)
    if (!tel) throw new ErroFonte('Não achei o campo Telefone.')
    if (!nome) throw new ErroFonte('Não achei o campo Nome.')
    // Telefone primeiro: se o painel completar o nome pelo cadastro, o nome
    // digitado depois prevalece.
    preencher(tel, pedido.telefone)
    await esperar(800)
    await esperarQuieto(400, 3000)
    preencher(nome, pedido.nome)
    await esperar(300)
    if (R.normNome(nome.value) !== R.normNome(pedido.nome)) throw new ErroFonte(`O campo Nome ficou "${nome.value}".`)
    if (!R.mesmoTelefone(tel.value, pedido.telefone)) throw new ErroFonte(`O campo Telefone ficou "${tel.value}".`)

    form = formAtual()
    const rec = interruptor(form.raiz, /^recorrente$/)
    if (!rec) throw new ErroFonte('Não achei o "Recorrente" pra conferir se está desligado.')
    if (ligado(rec)) {
      clicar(rec.input.matches('input') && !visivel(rec.input) ? rec.rotulo : rec.input, 'o "Recorrente" (pra desligar)')
      await esperar(300)
      if (ligado(rec)) throw new ErroFonte('O "Recorrente" continua ligado.')
    }
    const bloq = interruptor(form.raiz, /^bloquear horario$/)
    if (bloq && ligado(bloq)) throw new ErroFonte('"Bloquear horário" está marcado no formulário. Não vou mexer nele.')

    form = formAtual()
    const naTela = servicosNoFormulario(form.raiz, sessao.catalogo).map((c) => c.nome)
    if (!R.mesmosServicos(naTela, pedido.servicos)) throw new ErroFonte('Os serviços do formulário mudaram depois de preencher.')

    // Última checagem (prazo, parada, conexão) e UM clique.
    checar()
    checarConexao()
    const botao = form.botao
    if (PROIBIDO.test(rotulo(botao))) throw new ErroFonte('Botão Agendar com rótulo inesperado.', 'seguranca')
    botao.scrollIntoView({ block: 'center' })
    botao.click()
    return { clicou: true }
  }

  async function desistir(sessao) {
    await fecharLista().catch(() => {})
    const form = acharFormulario()
    if (!form) return true
    const caixa = form.raiz.closest('.modal') || form.raiz
    const fechar = Array.from(caixa.querySelectorAll('button, a, span, [role=button], [data-dismiss], [data-bs-dismiss]'))
      .find((b) => visivel(b) && (
        b.matches('[data-dismiss=modal], [data-bs-dismiss=modal], .close, .btn-close')
        || /^(×|fechar|cancelar)$/i.test(txt(b))
        || /fechar|close/i.test(b.getAttribute('aria-label') || '')))
    try {
      if (fechar) clicar(fechar, 'o botão de fechar o formulário')
      else document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    } catch { /* segurança recusou: deixa aberto */ }
    return !!(await esperarAte(() => !acharFormulario(), 3000))
  }

  // ── Agendamento aberto SÓ PRA LER (conferência depois do clique) ─────────
  // Clica numa linha 'agendado' (nunca 'agendar'/'desbloqueio'), lê o que
  // abriu e fecha pelo botão de fechar. Nunca clica em Editar, Excluir,
  // Cancelar, Salvar ou qualquer outro botão da janela.
  const RX_NAO_FECHAR = /cancel|desmarc|exclu|remov|edit|alter|finaliz|conclu|pag|comanda|encaix|bloq|whats|confirm|salv|agendar|reagend|atualiz|recarreg|lembr|enviar/i
  const SEL_JANELA = '.modal, [role=dialog], .swal2-popup, .ag-sheet, .offcanvas, .drawer'
  function janelasVisiveis() {
    return Array.from(document.querySelectorAll(SEL_JANELA)).filter((j) => visivel(j) && txt(j).length > 2
      && !(j.matches('.ag-sheet') && !j.classList.contains('ativo'))
      && !(j.matches('.modal') && !j.matches('.show, .in') && getComputedStyle(j).display !== 'block')
      && !j.closest('table') && !j.querySelector('table.agenda, tr[onclick*="toggleModal"]'))
  }
  function botaoFecharJanela(j) {
    return Array.from(j.querySelectorAll('button, a, span, i, [role=button], [data-dismiss], [data-bs-dismiss]')).find((b) => {
      if (!visivel(b)) return false
      const t = txt(b)
      const r = `${t} ${b.title || ''} ${b.getAttribute('aria-label') || ''}`
      if (RX_NAO_FECHAR.test(r)) return false
      return b.matches('[data-dismiss=modal], [data-bs-dismiss=modal], .btn-close, .close, [data-fechar-sheet]')
        || /^(×|x|✕|fechar|voltar)$/i.test(t)
        || /^(fechar|close)$/i.test((b.getAttribute('aria-label') || '').trim())
    }) || null
  }
  async function fecharJanela(j) {
    if (!j || !visivel(j)) return true
    const x = botaoFecharJanela(j)
    try {
      if (x) clicar(x, 'o botão de fechar a janela do agendamento')
      else document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    } catch { /* segurança recusou */ }
    return !!(await esperarAte(() => !visivel(j), 3000))
  }

  /**
   * Abre o agendamento do horário pedido só pra ler os serviços.
   * → { ok, servicos:[nomes], texto, fechou, motivo? }
   */
  async function lerAgendamento(dia, barbeiro, hora, catalogo, idEsperado) {
    checarConexao()
    const leitura = ultimaLeitura
    if (!leitura || leitura.dia !== dia) return { ok: false, motivo: 'agenda do dia não lida', servicos: [] }
    const barb = acharBarbeiro(leitura.barbeiros, barbeiro)
    if (!barb) return { ok: false, motivo: 'barbeiro não achado', servicos: [] }
    const linha = ultimoMapa.get(`${R.normNome(barb.nome)}|${hora}`)
    const oc = linha && linha.matches('tr[onclick]') ? lerOnclick(linha) : null
    if (!oc) return { ok: false, motivo: 'a linha do horário não é reconhecida', servicos: [] }
    if (!['agendado', 'realizado'].includes(oc.acao)) return { ok: false, motivo: `a linha abre "${oc.acao}", não um agendamento`, servicos: [] }
    if (oc.dia !== dia || oc.hora !== hora) return { ok: false, motivo: `a linha é de ${oc.dia} ${oc.hora}`, servicos: [] }
    if (barb.idBarbeiro && oc.idBarbeiro !== barb.idBarbeiro) return { ok: false, motivo: 'a linha é de outro barbeiro', servicos: [] }
    // Quem pede com o número do agendamento só abre se a linha ainda for dele
    // (alguém pode ter desmarcado e outro cliente entrado no mesmo horário).
    if (idEsperado != null && String(oc.idRegistro || linha.getAttribute('idagendamento') || '') !== String(idEsperado)) {
      return { ok: false, motivo: 'o horário agora é de outro agendamento', servicos: [] }
    }
    if (janelasVisiveis().length) return { ok: false, motivo: 'já havia uma janela aberta no painel', servicos: [] }

    clicar(linha, `o agendamento das ${hora} (só pra ler)`)
    const janela = await esperarAte(() => janelasVisiveis()[0], 5000)
    if (!janela) return { ok: false, motivo: 'o agendamento não abriu', servicos: [] }
    await esperar(400)
    await esperarQuieto(400, 4000)
    const atual = janelasVisiveis()[0] || janela
    const texto = (atual.innerText || '').replace(/\s+\n/g, '\n').trim()
    const servicos = [...new Set(servicosNoFormulario(atual, catalogo || []).map((s) => s.nome))]
    const fechou = await fecharJanela(atual)
    return { ok: true, servicos, texto, fechou }
  }

  /** Texto que está na tela, AGORA, no horário (sem clicar nem trocar o dia). */
  function textoDoHorario(dia, barbeiro, hora) {
    try {
      const mostrado = [...diasNasLinhas()].join(', ') || diaDoCampo(campoData()) || '?'
      const barbeiros = lerAgendaAtual(null)
      const barb = acharBarbeiro(barbeiros, barbeiro)
      if (!barb) return `dia na tela: ${mostrado}; barbeiro ${barbeiro} não aparece`
      const linha = ultimoMapa.get(`${R.normNome(barb.nome)}|${hora}`)
      if (!linha) return `dia na tela: ${mostrado}; ${barb.nome} ${hora} não aparece`
      const oc = linha.matches('tr[onclick]') ? lerOnclick(linha) : null
      const t = (linha.innerText || '').replace(/\s+/g, ' ').trim()
      return `dia na tela: ${mostrado}; ${barb.nome} ${hora}${oc ? ` (tipo "${oc.acao}")` : ''}: ${t || '(vazio)'}`
    } catch (e) {
      return `não consegui ler a tela: ${e.message}`
    }
  }

  // ── Assinatura > Contratos (só leitura) ──────────────────────────────────
  // Baixa a página de contratos com a sessão já logada (fetch, sem abrir aba
  // nem sair da agenda) e procura o telefone nos itens com data-status.
  const RX_STATUS_ATIVO = /^(ativo|ativa|active|1|true|sim|vigente|em dia|adimplente)$/
  const RX_SIM = /^(1|true|sim|s|yes|y)$/
  async function baixarPagina(url) {
    const r = await fetch(url, { credentials: 'include', redirect: 'follow', cache: 'no-store' })
    if (!r.ok) throw new ErroFonte(`a página ${new URL(url, location.href).pathname} respondeu ${r.status}`)
    const html = await r.text()
    return { url: r.url || url, doc: new DOMParser().parseFromString(html, 'text/html') }
  }
  function linkPorTexto(doc, rx, base) {
    for (const a of doc.querySelectorAll('a[href]')) {
      const t = (a.textContent || '').replace(/\s+/g, ' ').trim()
      const h = a.getAttribute('href') || ''
      if (!rx.test(t) || /^(#|javascript:)/i.test(h)) continue
      try { return new URL(h, base).href } catch { /* ignora */ }
    }
    return null
  }
  // "Contratos" pode vir com ícone, contador ("Contratos (12)") ou só no
  // endereço do link. Procura pelo texto e depois pelo endereço.
  function linkContratos(doc, base) {
    const exato = linkPorTexto(doc, /^contratos?$/i, base)
    if (exato) return exato
    for (const a of doc.querySelectorAll('a[href]')) {
      const t = (a.textContent || '').replace(/\s+/g, ' ').trim()
      const h = a.getAttribute('href') || ''
      if (/^(#|javascript:)/i.test(h)) continue
      if (/\bcontratos?\b/i.test(t) || /contrat/i.test(h)) { try { return new URL(h, base).href } catch { /* ignora */ } }
    }
    return null
  }
  function telefonesDoItem(el) {
    const tels = new Set()
    const texto = el.textContent || ''
    for (const m of texto.matchAll(/(?:\+?55\s*)?\(?\d{2}\)?[\s.-]*9?\s*\d{4}[\s.-]?\d{4}/g)) tels.add(m[0])
    for (const e of [el, ...el.querySelectorAll('*')]) {
      for (const at of e.attributes) {
        const d = at.value.replace(/\D/g, '')
        if (d.length >= 10 && d.length <= 13 && /tel|fone|phone|cel|whats|numero|contato/i.test(at.name + ' ' + at.value)) tels.add(at.value)
      }
    }
    return [...tels]
  }
  function contratosDoDoc(doc) {
    return Array.from(doc.querySelectorAll('[data-status]')).map((el) => ({
      status: norm(el.getAttribute('data-status') || ''),
      excluido: norm(el.getAttribute('data-excluido') ?? ''),
      telefones: telefonesDoItem(el),
      el,
    }))
  }
  function paginasSeguintes(doc, base, vistas) {
    const atual = new URL(base)
    const out = []
    for (const a of doc.querySelectorAll('a[href]')) {
      let u
      try { u = new URL(a.getAttribute('href'), base) } catch { continue }
      if (u.origin !== atual.origin || u.pathname !== atual.pathname) continue
      if (![...u.searchParams.keys()].some((k) => /^(page|pagina|pag|p|pg|offset|start)$/i.test(k))) continue
      u.hash = ''
      if (!vistas.has(u.href)) out.push(u.href)
    }
    return out
  }
  /** Lê todos os contratos. → { contratos, urls } (lança ErroFonte se não achar a página) */
  async function lerContratos() {
    const urls = []
    let url = linkContratos(document, location.href)
    if (!url) {
      const assin = linkPorTexto(document, /^assinaturas?$/i, location.href)
      if (!assin) throw new ErroFonte('não achei o link "Assinatura" no menu do painel')
      const p = await baixarPagina(assin)
      urls.push(p.url)
      if (contratosDoDoc(p.doc).length) return { contratos: contratosDoDoc(p.doc), urls, doc: p.doc }
      url = linkContratos(p.doc, p.url)
      if (!url) throw new ErroFonte('não achei "Contratos" dentro de Assinatura (use "Copiar diagnóstico de contratos")')
    }
    const vistas = new Set()
    const fila = [url]
    const contratos = []
    let primeiro = null
    while (fila.length && vistas.size < 30) {
      checarConexao()
      const u = fila.shift()
      if (vistas.has(u)) continue
      vistas.add(u)
      const p = await baixarPagina(u)
      urls.push(p.url)
      primeiro = primeiro || p.doc
      contratos.push(...contratosDoDoc(p.doc))
      fila.push(...paginasSeguintes(p.doc, p.url, vistas))
    }
    return { contratos, urls, doc: primeiro }
  }
  /**
   * O telefone tem contrato ativo e não excluído?
   * → { conferido, ativo, achados:[{status, excluido}], motivo? }
   */
  async function planoAtivo(telefone) {
    checarConexao()
    let r
    try { r = await lerContratos() } catch (e) {
      if (e?.codigo === 'conexao_duplicada') throw e
      return { conferido: false, ativo: false, achados: [], motivo: e.message }
    }
    checarConexao()
    if (!r.contratos.length) return { conferido: false, ativo: false, achados: [], motivo: 'a página de contratos não trouxe nenhum item com data-status' }
    const meus = r.contratos.filter((c) => c.telefones.some((t) => R.mesmoTelefone(t, telefone)))
    const achados = meus.map((c) => ({ status: c.status || '(vazio)', excluido: c.excluido || '(vazio)' }))
    const ativo = meus.some((c) => RX_STATUS_ATIVO.test(c.status) && !RX_SIM.test(c.excluido))
    return { conferido: true, ativo, achados, total: r.contratos.length }
  }

  async function diagnosticarContratos(telefone) {
    const mascara = (s) => String(s || '').replace(/\d{4,}/g, (d) => '•'.repeat(d.length - 2) + d.slice(-2))
    const corta = (s, n = 80) => { const t = mascara(String(s || '').replace(/\s+/g, ' ').trim()); return t.length > n ? t.slice(0, n) + '…' : t }
    const L = ['=== DIAGNÓSTICO DE CONTRATOS ===']
    L.push(`link "Assinatura" no menu: ${corta(linkPorTexto(document, /^assinaturas?$/i, location.href) || 'não achei', 120)}`)
    L.push(`link "Contratos" no menu: ${corta(linkContratos(document, location.href) || 'não achei', 120)}`)
    // Como a página de Assinatura está montada (links, abas, scripts).
    const descreverPagina = (doc, titulo) => {
      L.push('', titulo)
      const links = Array.from(doc.querySelectorAll('a')).map((a) => `"${corta(a.textContent, 40)}" → ${corta(a.getAttribute('href') || '(sem href)', 80)}${a.getAttribute('onclick') ? ' onclick=' + corta(a.getAttribute('onclick'), 60) : ''}${a.getAttribute('data-toggle') || a.getAttribute('data-bs-toggle') ? ' toggle=' + (a.getAttribute('data-toggle') || a.getAttribute('data-bs-toggle')) : ''}`)
        .filter((x) => !/"(agenda|as pay|relatório|caixa|notas fiscais|contabilidade digital novo|produtos|serviços|clientes|templates|mensalidades|horários bloqueados|funcionamento|profissionais|configurações|preferências|aparências|integrações)"/i.test(x))
      L.push(`  links (${links.length}): ${links.slice(0, 40).join(' ; ')}`)
      const botoes = Array.from(doc.querySelectorAll('button, [role=tab], [onclick], [data-tab], [data-target], [data-bs-target]'))
        .map((b) => `<${b.tagName.toLowerCase()}> "${corta(b.textContent, 30)}" id=${b.id} class=${corta(b.className, 40)} onclick=${corta(b.getAttribute('onclick'), 60)} alvo=${corta(b.getAttribute('data-target') || b.getAttribute('data-bs-target') || b.getAttribute('data-tab') || '', 30)}`)
      L.push(`  botões/abas (${botoes.length}): ${botoes.slice(0, 30).join(' ; ')}`)
      L.push(`  itens com data-status: ${doc.querySelectorAll('[data-status]').length}; com data-excluido: ${doc.querySelectorAll('[data-excluido]').length}`)
      const scripts = Array.from(doc.querySelectorAll('script')).map((x) => (x.getAttribute('src') || '') + ' ' + x.textContent).join(' ')
      const ends = [...new Set(scripts.match(/[\w./-]+\.php[\w?=&.-]*/gi) || [])]
      L.push(`  endereços .php nos scripts: ${ends.slice(0, 30).map((x) => corta(x, 80)).join(' ; ') || 'nenhum'}`)
      const tabelas = Array.from(doc.querySelectorAll('table')).map((t) => `${t.id || '(sem id)'} linhas=${t.querySelectorAll('tr').length}`)
      L.push(`  tabelas: ${tabelas.join(' ; ') || 'nenhuma'}`)
      L.push(`  texto: ${corta(doc.body?.textContent, 800)}`)
    }
    let r
    try { r = await lerContratos() } catch (e) {
      L.push('erro: ' + e.message)
      const assin = linkPorTexto(document, /^assinaturas?$/i, location.href)
      if (assin) {
        try { const p = await baixarPagina(assin); L.push(`página baixada: ${corta(new URL(p.url).pathname, 100)}`); descreverPagina(p.doc, 'PÁGINA ASSINATURA:') } catch (e2) { L.push('não baixei Assinatura: ' + e2.message) }
      }
      return L.join('\n')
    }
    L.push(`páginas lidas: ${r.urls.map((u) => corta(new URL(u).pathname + new URL(u).search, 100)).join(' | ')}`)
    L.push(`itens com data-status: ${r.contratos.length}`)
    const cont = (k) => { const o = {}; for (const c of r.contratos) o[c[k] || '(vazio)'] = (o[c[k] || '(vazio)'] || 0) + 1; return JSON.stringify(o) }
    L.push(`valores de data-status: ${cont('status')}`)
    L.push(`valores de data-excluido: ${cont('excluido')}`)
    L.push(`itens com telefone achado: ${r.contratos.filter((c) => c.telefones.length).length}`)
    for (const c of r.contratos.slice(0, 3)) L.push(`  exemplo: <${c.el.tagName.toLowerCase()}> ${corta(c.el.outerHTML, 700)}`)
    if (!r.contratos.length && r.doc) {
      const links = Array.from(r.doc.querySelectorAll('a[href]')).map((a) => `${corta(a.textContent, 30)} → ${corta(a.getAttribute('href'), 60)}`).filter((x) => /contrat|assinat|plano/i.test(x))
      L.push(`links sobre contratos na página: ${links.slice(0, 15).join(' ; ') || 'nenhum'}`)
      const scripts = Array.from(r.doc.querySelectorAll('script')).map((s) => s.src || s.textContent).join(' ')
      const ajax = [...new Set((scripts.match(/[\w./-]*(contrat|assinat)[\w./-]*\.php/gi) || []))]
      L.push(`endereços nos scripts: ${ajax.slice(0, 15).map((x) => corta(x, 80)).join(' ; ') || 'nenhum'}`)
      L.push(`texto da página: ${corta(r.doc.body?.textContent, 600)}`)
    }
    if (telefone) {
      const p = await planoAtivo(telefone)
      L.push('', `telefone pedido: ${corta(telefone)} → ${p.conferido ? (p.ativo ? 'PLANO ATIVO' : 'sem plano ativo') : 'não conferido: ' + p.motivo}`)
      if (p.achados.length) L.push(`  contratos desse telefone: ${JSON.stringify(p.achados)}`)
    }
    return L.join('\n')
  }

  /** Diagnóstico da janela do agendamento (abre um agendamento só pra ler). */
  async function diagnosticarAgendamento(dia, barbeiro, hora) {
    const mascara = (s) => String(s || '').replace(/\d{4,}/g, (d) => '•'.repeat(d.length - 2) + d.slice(-2))
    const corta = (s, n = 80) => { const t = mascara(String(s || '').replace(/\s+/g, ' ').trim()); return t.length > n ? t.slice(0, n) + '…' : t }
    const L = ['=== DIAGNÓSTICO DO AGENDAMENTO (só leitura) ===']
    if (!dia || !barbeiro || !hora) return L.concat('Preencha dia, barbeiro e horário de um agendamento de TESTE em "Agendar teste".').join('\n')
    try {
      await lerAgenda(dia)
      const r = await lerAgendamento(dia, barbeiro, hora, [])
      if (!r.ok) return L.concat(`Não abri: ${r.motivo}.`).join('\n')
      L.push(`texto da janela: ${corta(r.texto, 1500)}`)
      L.push(r.fechou ? 'Janela fechada sem mexer em nada.' : 'ATENÇÃO: a janela não fechou. Feche à mão, sem editar nem excluir.')
    } catch (e) { L.push('erro: ' + e.message) }
    return L.join('\n')
  }

  // ── Diagnóstico (estrutura, com telefones mascarados) ────────────────────
  /**
   * Diagnóstico do FORMULÁRIO: abre o formulário num horário livre, clica no
   * "+", descreve tudo o que apareceu e fecha sem agendar. Só clica numa linha
   * 'agendar', no "+" e em fechar. Nunca em Agendar, Bloquear, Encaixe,
   * Editar ou Excluir.
   */
  async function diagnosticarFormulario(dia, barbeiro, hora) {
    const mascara = (s) => String(s || '').replace(/\d{4,}/g, (d) => '•'.repeat(d.length - 2) + d.slice(-2))
    const corta = (s, n = 80) => { const t = mascara(String(s || '').replace(/\s+/g, ' ').trim()); return t.length > n ? t.slice(0, n) + '…' : t }
    const L = ['=== DIAGNÓSTICO DO FORMULÁRIO ===']
    checarConexao()
    if (dia) await definirData(dia)
    const barbeiros = lerAgendaAtual(dia || null)
    ultimaLeitura = { dia: dia || diaDoCampo(campoData()), barbeiros }
    let alvo = null
    for (const b of barbeiros) {
      if (barbeiro && R.normNome(b.nome) !== R.normNome(barbeiro)) continue
      const h = b.horarios.find((x) => x.estado === 'livre' && (!hora || x.hora === hora))
      if (h) { alvo = { b, h }; break }
    }
    if (!alvo) return L.concat('Não achei horário livre' + (barbeiro ? ` de ${barbeiro}` : '') + (hora ? ` às ${hora}` : '') + '.').join('\n')
    const linha = ultimoMapa.get(`${R.normNome(alvo.b.nome)}|${alvo.h.hora}`)
    const oc = linha && lerOnclick(linha)
    if (!linha || (linha.matches('tr[onclick]') && oc?.acao !== 'agendar')) return L.concat('A linha escolhida não é de agendar. Parei.').join('\n')
    L.push(`horário usado: ${alvo.b.nome} ${ultimaLeitura.dia} ${alvo.h.hora}`)

    // Tudo o que aparecer ou mudar depois do clique.
    const mudados = new Set()
    const obs = new MutationObserver((ms) => {
      for (const m of ms) {
        if (m.type === 'childList') m.addedNodes.forEach((n) => { if (n.nodeType === 1) mudados.add(n) })
        else if (m.target.nodeType === 1) mudados.add(m.target)
      }
    })
    obs.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'style', 'hidden', 'aria-hidden', 'open'] })
    const descreverEl = (el, titulo) => {
      L.push('', `${titulo}: [${el.tagName.toLowerCase()} id=${el.id} class=${corta(el.className, 70)}]`)
      for (const i of Array.from(el.querySelectorAll('input, select, textarea')).slice(0, 30)) {
        L.push(`    campo ${i.tagName.toLowerCase()} type=${i.type} id=${i.id} name=${i.name} placeholder="${corta(i.placeholder, 30)}" rótulo="${corta(rotuloDoCampo(i), 50)}" valor="${corta(i.value, 30)}" checked=${i.checked} visível=${visivel(i)}`)
      }
      for (const b of Array.from(el.querySelectorAll('button, a, [role=button], [onclick], label, [data-dismiss], [data-bs-dismiss]')).slice(0, 50)) {
        if (!visivel(b)) continue
        const dis = b.getAttribute('data-dismiss') || b.getAttribute('data-bs-dismiss')
        L.push(`    <${b.tagName.toLowerCase()}> "${corta(txt(b) || b.title || b.getAttribute('aria-label') || '', 40)}" class=${corta(b.className, 60)} onclick=${corta(b.getAttribute('onclick'), 70)}${dis ? ' dismiss=' + dis : ''}`)
      }
      L.push(`    texto: ${corta(txt(el), 800)}`)
      L.push(`    html: ${corta(el.outerHTML, 4000)}`)
    }
    const descrever = (titulo) => {
      const vis = [...mudados].filter((el) => el.isConnected && el !== document.body && el !== document.documentElement
        && visivel(el) && !el.closest('table') && txt(el).length > 2 && !el.querySelector('table'))
      const topo = vis.filter((el) => !vis.some((o) => o !== el && o.contains(el)))
      L.push('', `${titulo}: ${topo.length} bloco(s) apareceram/mudaram`)
      for (const el of topo.slice(0, 5)) {
        L.push(`  [${el.tagName.toLowerCase()} id=${el.id} class=${corta(el.className, 70)} position=${getComputedStyle(el).position}]`)
        for (const i of Array.from(el.querySelectorAll('input, select, textarea')).slice(0, 25)) {
          L.push(`    campo ${i.tagName.toLowerCase()} type=${i.type} id=${i.id} name=${i.name} placeholder="${corta(i.placeholder, 30)}" rótulo="${corta(rotuloDoCampo(i), 50)}" valor="${corta(i.value, 30)}" checked=${i.checked} visível=${visivel(i)}`)
        }
        for (const b of Array.from(el.querySelectorAll('button, a, [role=button], [onclick], label, i[class*=fa-], span[class*=icon]')).slice(0, 40)) {
          if (!visivel(b)) continue
          L.push(`    <${b.tagName.toLowerCase()}> "${corta(txt(b) || b.title || b.getAttribute('aria-label') || '', 40)}" class=${corta(b.className, 60)} onclick=${corta(b.getAttribute('onclick'), 70)}`)
        }
        L.push(`    texto: ${corta(txt(el), 600)}`)
        L.push(`    html: ${corta(el.outerHTML, 1500)}`)
      }
      mudados.clear()
      return topo
    }

    let abertos = []
    try {
      clicar(linha, `o horário ${alvo.h.hora}`)
      await esperar(1500)
      await esperarQuieto(600, 6000)
      abertos = descrever('depois de clicar no horário')
      const form = acharFormulario()
      L.push(`formulário reconhecido: ${!!form}` + (form ? ` (botão "${txt(form.botao)}")` : ''))
      if (form) descreverEl(form.raiz.closest('.modal') || form.raiz, 'FORMULÁRIO')
      const raiz = form?.raiz || abertos[0]
      const mais = raiz && botaoMais(raiz)
      L.push(`botão "+" reconhecido: ${!!mais}` + (mais ? ` <${mais.tagName.toLowerCase()} class=${corta(mais.className, 50)}>` : ''))
      if (mais) {
        clicar(mais, 'o botão "+"')
        await esperar(1200)
        await esperarQuieto(600, 5000)
        descrever('depois de clicar no "+"')
        const lista = acharLista()
        L.push(`lista "Adicionar serviço" reconhecida: ${!!lista}`)
        if (lista) for (const l of linhasDaLista(lista).slice(0, 15)) L.push(`  ${corta(l.nome, 40)} | duração=${l.duracao}`)
      }
    } catch (e) {
      L.push('erro: ' + e.message)
    } finally {
      obs.disconnect()
    }

    // Fecha sem agendar.
    await fecharLista().catch(() => {})
    let fechou = !acharFormulario()
    if (!fechou) fechou = await desistir({}).catch(() => false)
    if (!fechou || abertos.some((el) => el.isConnected && visivel(el))) {
      for (const el of abertos) {
        if (!el.isConnected || !visivel(el) || el === document.body || el.querySelector('table')) continue
        const x = Array.from(el.querySelectorAll('button, a, span, [role=button], [data-dismiss], [data-bs-dismiss]')).find((b) => visivel(b) && (
          b.matches('[data-dismiss=modal], [data-bs-dismiss=modal], .close, .btn-close') || /^(×|x|fechar|cancelar|voltar)$/i.test(txt(b)) || /fechar|close/i.test(b.getAttribute('aria-label') || '')))
        try { if (x) clicar(x, 'fechar') } catch { /* recusado */ }
      }
      await esperar(800)
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
      await esperar(500)
    }
    const aindaAberto = !!acharFormulario() || !!acharLista()
    L.push('', aindaAberto ? 'ATENÇÃO: não consegui fechar o formulário. Feche à mão no painel, SEM agendar.' : 'Formulário fechado sem agendar.')
    return L.join('\n')
  }

  function diagnosticar() {
    const mascara = (s) => String(s || '').replace(/\d{4,}/g, (d) => '•'.repeat(d.length - 2) + d.slice(-2))
    const corta = (s, n = 80) => { const t = mascara(String(s || '').replace(/\s+/g, ' ').trim()); return t.length > n ? t.slice(0, n) + '…' : t }
    const L = []
    L.push('=== DIAGNÓSTICO DA AGENDA ===', 'url: ' + location.pathname, 'conexão duplicada na tela: ' + conexaoDuplicada())
    const c = campoData()
    L.push(c ? `campo de data: type=${c.type} id=${c.id} name=${c.name} valor=${c.value}` : 'campo de data: NÃO ACHADO')
    const tabs = tabelasDaAgenda()
    L.push(`tabelas de agenda: ${tabs.length}` + (tabs.length ? ' (lendo por tabela)' : ' (lendo pela forma do texto)'))
    for (const t of tabs.slice(0, 10)) {
      const trs = Array.from(t.querySelectorAll(':scope > tbody > tr, :scope > tr'))
      const acoes = {}
      for (const tr of trs) { const a = lerOnclick(tr)?.acao || (tr.getAttribute('onclick') ? 'outro' : 'sem onclick'); acoes[a] = (acoes[a] || 0) + 1 }
      L.push(`  tabela "${corta(nomeDaTabela(t, tabs), 30)}" linhas=${trs.length} ações=${JSON.stringify(acoes)}`)
      const naoLivres = trs.filter((tr) => { const a = lerOnclick(tr)?.acao; return a !== 'agendar' || txt(tr).length > 6 }).slice(0, 3)
      for (const tr of naoLivres) {
        L.push(`     linha: class=${corta(tr.className, 60)} onclick=${corta(tr.getAttribute('onclick'), 90)}`)
        L.push(`       fundos: ${[tr, ...tr.querySelectorAll('th, td, div')].slice(0, 5).map((e) => getComputedStyle(e).backgroundColor).join(' ')}`)
        L.push(`       html: ${corta(tr.outerHTML, 260)}`)
      }
    }
    const nos = encontrarHorarios()
    L.push(`horários achados: ${nos.length}`)
    let barbeiros = []
    try { barbeiros = lerAgendaAtual() } catch (e) { L.push('erro lendo: ' + e.message) }
    L.push(`colunas: ${barbeiros.length}`)
    for (const b of barbeiros.slice(0, 10)) {
      const cont = {}
      for (const h of b.horarios) cont[h.estado] = (cont[h.estado] || 0) + 1
      L.push(`  [${corta(b.nome, 30)}] ${b.horarios.length} horários ${JSON.stringify(cont)}`)
      for (const h of b.horarios.filter((x) => x.estado !== 'livre').slice(0, 4)) {
        L.push(`     ${h.hora} ${h.estado}: ${corta([h.nome, h.telefone, h.servico].filter(Boolean).join(' / '), 70)}`)
      }
    }
    if (nos[0]) {
      const s = nos[0].slot
      L.push('', 'exemplo de horário:', `  tag=${s.tagName} class=${corta(s.className, 80)} fundo=${getComputedStyle(s).backgroundColor}`)
      L.push(`  pai: tag=${s.parentElement?.tagName} class=${corta(s.parentElement?.className, 80)} filhos=${s.parentElement?.children.length}`)
      L.push(`  html: ${corta(s.outerHTML, 300)}`)
    }
    const form = acharFormulario()
    L.push('', 'formulário aberto: ' + !!form)
    if (form) {
      for (const i of form.raiz.querySelectorAll('input, select, textarea')) {
        if (!visivel(i) && i.type !== 'checkbox') continue
        L.push(`  campo ${i.tagName.toLowerCase()} type=${i.type} rótulo="${corta(rotuloDoCampo(i), 50)}" checked=${i.checked}`)
      }
      for (const b of form.raiz.querySelectorAll('button, a, [role=button]')) {
        if (visivel(b)) L.push(`  botão "${corta(txt(b) || b.title || b.className, 40)}"`)
      }
      L.push(`  texto: ${corta(txt(form.raiz), 300)}`)
    }
    // Qualquer janela por cima da agenda, mesmo que não tenha sido reconhecida
    // como formulário: é isso que permite ajustar o reconhecimento.
    const sobrepostos = Array.from(document.querySelectorAll('body *')).filter((el) => {
      if (!visivel(el) || el.closest('table')) return false
      const st = getComputedStyle(el)
      const marca = /modal|dialog|swal|popup|drawer|offcanvas|overlay/i.test(String(el.className)) || el.getAttribute('role') === 'dialog'
      return (marca || st.position === 'fixed') && el.querySelector('input, button') && txt(el).length > 10
    }).filter((el, _, todos) => !todos.some((o) => o !== el && o.contains(el)))
    L.push('', `janelas por cima da agenda: ${sobrepostos.length}`)
    for (const el of sobrepostos.slice(0, 4)) {
      L.push(`  [${el.tagName.toLowerCase()} id=${el.id} class=${corta(el.className, 70)}]`)
      for (const i of Array.from(el.querySelectorAll('input, select, textarea')).slice(0, 20)) {
        if (!visivel(i) && i.type !== 'checkbox') continue
        L.push(`    campo ${i.tagName.toLowerCase()} type=${i.type} id=${i.id} name=${i.name} rótulo="${corta(rotuloDoCampo(i), 50)}" checked=${i.checked}`)
      }
      for (const b of Array.from(el.querySelectorAll('button, a, [role=button], [onclick]')).slice(0, 25)) {
        if (visivel(b)) L.push(`    clicável <${b.tagName.toLowerCase()}> "${corta(txt(b) || b.title || b.getAttribute('aria-label') || '', 40)}" class=${corta(b.className, 50)} onclick=${corta(b.getAttribute('onclick'), 60)}`)
      }
      L.push(`    texto: ${corta(txt(el), 400)}`)
    }
    const botoesAgendar = Array.from(document.querySelectorAll('button, a, input[type=submit], input[type=button], [role=button]'))
      .filter((b) => visivel(b) && /agend/i.test(txt(b) || b.value || ''))
    L.push(`botões visíveis com "agend": ${botoesAgendar.map((b) => '"' + corta(txt(b) || b.value, 30) + '"').join(', ') || 'nenhum'}`)

    const lista = acharLista()
    L.push('', 'lista "Adicionar serviço" aberta: ' + !!lista)
    if (lista) for (const l of linhasDaLista(lista).slice(0, 10)) L.push(`  ${corta(l.nome, 40)} | duração=${l.duracao}`)
    return L.join('\n')
  }

  globalThis.FonteAgenda = {
    nome: 'painel',
    ErroFonte,
    verificar,
    conexaoDuplicada,
    lerAgenda,
    recarregarDia,
    acharBarbeiro,
    prepararAgendamento,
    confirmarAgendamento,
    desistir,
    formularioAberto: () => !!acharFormulario(),
    diagnosticar,
    diagnosticarFormulario,
    lerAgendamento,
    textoDoHorario,
    planoAtivo,
    diagnosticarContratos,
    diagnosticarAgendamento,
  }
})()
