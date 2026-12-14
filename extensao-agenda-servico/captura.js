/* ============================================================================
 * CAPTURA GENÉRICA — tira uma "foto em texto" de QUALQUER tela do Agenda
 * Serviço, pra mostrar pro Claude como aquela tela funciona (comissão,
 * horários, regras, planos, serviços…).
 *
 * Diferente do extrator (que só sabe ler o relatório) e do diagnóstico (que
 * descreve a montagem do relatório), este é propositalmente GENÉRICO: não
 * procura nada específico, só descreve o que está na tela de um jeito legível —
 * títulos, campos com seus valores, tabelas, valores em R$, botões/abas e o
 * texto corrido.
 *
 * Roda DENTRO da aba já logada (via chrome.scripting), então não pede senha e
 * não manda nada pra lugar nenhum: só devolve o texto pro popup copiar. NÃO
 * clica, NÃO envia, NÃO altera nada na página — é só leitura.
 *
 * Precisa ser autocontida: o chrome.scripting serializa a função e a roda na
 * página, então ela não pode referenciar nada de fora daqui.
 * ==========================================================================*/
function capturarTelaGenerica() {
  const MAX_TEXTO = 6000 // teto do texto corrido no fim; o resto é estruturado

  const corta = (s, n) => {
    const t = String(s == null ? '' : s).replace(/\s+/g, ' ').trim()
    return t.length > n ? t.slice(0, n) + '…' : t
  }
  // Visível de verdade: descarta o que está escondido (aba fechada, display:none).
  const visivel = (el) => {
    if (!el) return false
    try {
      if (el.offsetParent === null && getComputedStyle(el).position !== 'fixed') return false
    } catch { return false }
    return true
  }
  const L = []
  const p = (s) => L.push(s == null ? '' : s)

  p('=== CAPTURA DA TELA (Agenda Serviço) ===')
  p('url: ' + corta(location.href, 200))
  p('título da aba: ' + corta(document.title, 120))

  // ── Menu/página ativa: ajuda a saber QUAL tela é ──
  try {
    const ativo = document.querySelector(
      '.nav-link.active, .nav-item.active > a, .menu .active, li.active > a, a.active',
    )
    if (ativo && visivel(ativo)) p('tela (menu ativo): ' + corta(ativo.textContent, 60))
  } catch { /* best-effort */ }

  // ── 1. Títulos na tela ──
  const heads = Array.from(document.querySelectorAll('h1,h2,h3,h4,h5,h6')).filter(visivel)
  if (heads.length) {
    p('')
    p('# TÍTULOS')
    heads.slice(0, 40).forEach((h) => {
      const t = corta(h.textContent, 90)
      if (t) p('  ' + h.tagName.toLowerCase() + ': ' + t)
    })
  }

  // ── 2. Campos (configurações e valores) — o mais importante pra regras ──
  // Rótulo + valor atual de cada input/select/textarea. É daqui que eu entendo
  // percentuais de comissão, durações, horários, flags de regra, etc.
  const campos = Array.from(document.querySelectorAll('input, select, textarea')).filter(visivel)
  const linhasCampo = []
  campos.forEach((el) => {
    const tag = el.tagName.toLowerCase()
    const type = (el.getAttribute('type') || '').toLowerCase()
    if (type === 'hidden') return

    let rotulo = ''
    try {
      if (el.id) {
        const lab = document.querySelector('label[for="' + CSS.escape(el.id) + '"]')
        if (lab) rotulo = lab.textContent
      }
    } catch { /* id com caractere estranho */ }
    if (!rotulo) { const lab = el.closest('label'); if (lab) rotulo = lab.textContent }
    if (!rotulo) rotulo = el.getAttribute('aria-label') || el.getAttribute('placeholder') || el.getAttribute('name') || '(sem rótulo)'

    let valor
    if (tag === 'select') {
      const op = el.options && el.selectedIndex >= 0 ? el.options[el.selectedIndex] : null
      valor = op ? op.textContent : el.value
    } else if (type === 'checkbox' || type === 'radio') {
      valor = el.checked ? 'SIM (marcado)' : 'não'
    } else {
      valor = el.value
    }
    const tipo = type || tag
    linhasCampo.push('  • ' + corta(rotulo, 45) + ' = ' + corta(valor, 70) + '  [' + tipo + ']')
  })
  if (linhasCampo.length) {
    p('')
    p('# CAMPOS / CONFIGURAÇÕES NA TELA (' + linhasCampo.length + ')')
    linhasCampo.slice(0, 140).forEach((l) => p(l))
  }

  // ── 3. Tabelas (linha a linha, legível) ──
  const tabelas = Array.from(document.querySelectorAll('table')).filter(visivel)
  if (tabelas.length) {
    p('')
    p('# TABELAS (' + tabelas.length + ')')
    tabelas.slice(0, 8).forEach((t, i) => {
      const trs = Array.from(t.querySelectorAll('tr')).filter(visivel)
      p('  Tabela ' + (i + 1) + ' — ' + trs.length + ' linha(s):')
      trs.slice(0, 40).forEach((tr) => {
        const cels = Array.from(tr.querySelectorAll('th, td')).map((c) => corta(c.textContent, 28))
        if (cels.some((c) => c)) p('    | ' + cels.join(' | '))
      })
      if (trs.length > 40) p('    … (+' + (trs.length - 40) + ' linhas)')
    })
  }

  // ── 4. Valores em R$ com o contexto em volta (comissão, preços, planos) ──
  const reais = Array.from(document.querySelectorAll('*')).filter(
    (el) => el.children.length === 0 && /R\$\s*[\d.,]+/.test(el.textContent || '') && visivel(el),
  )
  if (reais.length) {
    p('')
    p('# VALORES EM R$ (' + reais.length + ')')
    const vistos = new Set()
    reais.slice(0, 80).forEach((el) => {
      const avo = el.parentElement
      const ctx = corta(avo ? avo.textContent : el.textContent, 90)
      if (ctx && !vistos.has(ctx)) { vistos.add(ctx); p('  ' + ctx) }
    })
  }

  // ── 5. Botões e abas visíveis (pra eu entender as ações/estrutura da tela) ──
  const botoes = Array.from(
    document.querySelectorAll('button, a[role="tab"], [data-toggle="tab"], [data-bs-toggle="tab"], .nav-link, .btn'),
  ).filter(visivel)
  const rotulosBtn = Array.from(
    new Set(botoes.map((b) => corta(b.textContent, 30)).filter((t) => t && t.length < 30)),
  )
  if (rotulosBtn.length) {
    p('')
    p('# BOTÕES / ABAS VISÍVEIS')
    p('  ' + rotulosBtn.slice(0, 50).join('  ·  '))
  }

  // ── 6. Texto corrido da área principal (resumo, com teto) ──
  let main = document.querySelector('main, .content-wrapper, .content, #content, .container-fluid') || document.body
  const txt = corta(main.innerText || main.textContent || '', MAX_TEXTO)
  if (txt) {
    p('')
    p('# TEXTO DA TELA (resumo)')
    p(txt)
  }

  p('')
  p('=== FIM DA CAPTURA ===')
  return L.join('\n')
}
