/* ============================================================================
 * MAPA DAS TELAS (só estrutura) — roda na página do painel do Agenda Serviço.
 *
 * Para que serve: descobrir COMO o painel guarda comandas finalizadas, pagamentos
 * e assinaturas, para a extensão conseguir ler tudo depois.
 *
 * O que faz, e só quando o mapa está LIGADO (tela "Mapear as telas"):
 *   - OBSERVA as informações que o próprio painel carrega enquanto o dono navega;
 *   - guarda apenas o FORMATO: nome de cada campo e o tipo do valor
 *     (<texto 12>, <tel>, <R$>, <data>...), e os valores de campos que são
 *     categorias (status, forma de pagamento, plano, serviço).
 *
 * O que NUNCA faz: não pede nada ao servidor por conta própria, não clica em
 * nada, não muda nada na página e não guarda nome, telefone, e-mail, documento,
 * observação ou cartão de ninguém.
 *
 * Desligado, este arquivo sai na primeira linha e não toca em nada.
 * ==========================================================================*/
(() => {
  'use strict'
  const LIGADO = '__demoi_mapa_ligado'
  const DADOS = '__demoi_mapa_dados'
  const ligado = () => { try { return localStorage.getItem(LIGADO) === '1' } catch { return false } }
  if (!ligado() || window.__demoiMapaFn) return

  const MAX_AMOSTRAS = 6        // formatos diferentes guardados por chamada
  const MAX_LINHAS = 420        // linhas por amostra
  const MAX_TOTAL = 1500000     // tamanho do mapa inteiro
  const MAX_TELAS = 40
  const IGNORAR = /getNotificacoes|getSessions|sessions\.ajax|logLive|aniversario\.ajax|subscribe\.ajax|token\.php/i
  // campos que são categorias: o valor pode aparecer no mapa
  const CATEG = /status|situac|tipo|forma|excluid|ativo|recorr|categoria|pago|pagamento|concluid|cancelad|finaliz|origem|modalidade|periodic|bandeira|metodo|etiqueta|confirmad|aceito|vencid|recusad|recebid|assinante|assinatura|encerrad|plano|servico|pacote|falt|compareceu|realizado|aspay|error|^type$/i
  // campos de pessoa: o valor nunca aparece, mesmo que pareça categoria
  const PESSOAL = /client|telefone|celular|fone|whats|mail|cpf|cnpj|document|endereco|bairro|cidade|cep|nasc|usuario|login|senha|token|hash|obs|descricao|contato|foto|imagem|link|chave|copia|qrcode|cartao|^nome$|^text$|^message$|^msg$/i
  // listas de escolha cujas opções podem aparecer (as outras só mostram quantas opções têm)
  const LISTA_OK = /forma|pagamento|servico|plano|status|tipo|profission|funcionario|mes|ano|periodo|filtro|ordem/i
  const RX_TEL = /\(?\d{2}\)?\s?\d{4,5}-?\d{4}/
  const RX_DOC = /\d{3}\.?\d{3}\.?\d{3}-?\d{2}|\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}|@/

  // ── tipo de um valor (nunca o valor) ──────────────────────────────────────
  function tipo(v) {
    if (v === null || v === undefined) return 'null'
    if (typeof v === 'boolean') return 'bool'
    if (typeof v === 'number') return 'num'
    const s = String(v).trim()
    if (s === '') return "''"
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return '<data aaaa-mm-dd>'
    if (/^\d{2}\/\d{2}\/\d{4}$/.test(s)) return '<data dd/mm/aaaa>'
    if (/^\d{2}\/\d{2}$/.test(s)) return '<data dd/mm>'
    if (/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(:\d{2})?/.test(s)) return '<data hora>'
    if (/^\d{2}:\d{2}(:\d{2})?$/.test(s)) return '<hora>'
    if (/^-?\d+$/.test(s)) return s.length > 6 ? `<int txt ${s.length}d>` : '<int txt>'
    if (/^-?\d+[.,]\d+$/.test(s)) return '<decimal txt>'
    if (/^R\$\s?[\d.,]+$/.test(s)) return '<R$>'
    if (/^\(?\d{2}\)?\s?\d{4,5}-?\d{4}$/.test(s)) return '<tel>'
    if (/<[a-zA-Z][^>]*>/.test(s)) return `<html ${s.length}>`
    if ((s[0] === '{' || s[0] === '[') && s.length > 2) return `<json txt ${s.length}>`
    return `<texto ${s.length}>`
  }
  // texto de uma célula: tamanho e o que tem dentro (telefone, valores, hora), nunca o texto
  function tipoTexto(bruto) {
    const s = String(bruto || '').replace(/\s+/g, ' ').trim()
    if (!s) return "''"
    const t = tipo(s)
    if (!t.startsWith('<texto')) return t
    const n = (rx) => (s.match(rx) || []).length
    const tel = n(/\(?\d{2}\)?\s?\d{4,5}-?\d{4}/g), rs = n(/R\$\s?[\d.,]+/g), hr = n(/\b\d{2}:\d{2}\b/g)
    return `<texto ${s.length}${tel ? ` +tel×${tel}` : ''}${rs ? ` +R$×${rs}` : ''}${hr ? ` +hora×${hr}` : ''}>`
  }
  // destes, só alguns podem mostrar TEXTO (status, forma, nome do serviço ou do plano);
  // nos outros (pago, excluído, assinante...) só aparece número curto ou sim/não
  const CATEG_TXT = /status|situac|^tipo|_tipo|tipo_|forma|origem|modalidade|periodic|bandeira|metodo|etiqueta|categoria|nome_(servico|plano|assinatura|pacote|produto)|servico_adicional|error/i
  const RX_NUM_CURTO = /^-?\d{1,6}([.,]\d+)?$|^(true|false|sim|nao|não|s|n)$/i
  const ehCateg = (chave) => CATEG.test(chave) && !PESSOAL.test(chave)
  function valorCateg(chave, v) {
    if (v === null || v === undefined || typeof v === 'object') return null
    const s = String(v)
    if (s.length > 40 || RX_TEL.test(s) || RX_DOC.test(s)) return null
    if (!CATEG_TXT.test(chave) && !RX_NUM_CURTO.test(s)) return null
    return s
  }

  // nome de campo aparece; chave que é um dado (nome de pessoa, telefone, frase) vira só o tipo
  const chaveSegura = (k) => (/^[A-Za-z_][\w-]{0,40}$/.test(k) || /^\d{1,6}$/.test(k) ? k : `<chave ${tipo(k)}>`)

  // ── formato de um JSON ────────────────────────────────────────────────────
  function arvore(v, nivel, out) {
    if (out.length >= MAX_LINHAS) return
    const pad = '  '.repeat(nivel)
    if (Array.isArray(v)) {
      const itens = v.slice(0, 600)
      if (!itens.length) return
      if (itens.every((x) => x && typeof x === 'object' && !Array.isArray(x))) {
        const chaves = new Map()
        for (const it of itens) for (const k0 of Object.keys(it)) { const k = chaveSegura(k0); if (!chaves.has(k)) chaves.set(k, []); chaves.get(k).push(it[k0]) }
        for (const [k, xs] of chaves) {
          if (out.length >= MAX_LINHAS) return
          const filhos = xs.filter((x) => x && typeof x === 'object')
          if (filhos.length) {
            const lista = Array.isArray(filhos[0])
            out.push(`${pad}${k}: ${lista ? 'lista' : 'obj'} (em ${filhos.length} de ${itens.length} itens)`)
            arvore(lista ? [].concat(...filhos.filter(Array.isArray)).slice(0, 600) : filhos, nivel + 1, out)
            continue
          }
          const tipos = new Map()
          for (const x of xs) tipos.set(tipo(x), (tipos.get(tipo(x)) || 0) + 1)
          let linha = `${pad}${k}: ` + [...tipos].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([t, n]) => `${t}×${n}`).join(', ')
          if (xs.length < itens.length) linha += ` (em ${xs.length} de ${itens.length})`
          if (ehCateg(k)) {
            const dist = new Map()
            for (const x of xs) { const c = valorCateg(k, x); if (c !== null) dist.set(c, (dist.get(c) || 0) + 1) }
            if (dist.size > 0 && dist.size <= 16) linha += '  valores: ' + [...dist].sort((a, b) => b[1] - a[1]).map(([a, n]) => `'${a}'×${n}`).join(', ')
            else if (dist.size > 16) linha += `  (${dist.size} valores diferentes)`
          }
          out.push(linha)
          const html = xs.filter((x) => typeof x === 'string' && tipo(x).startsWith('<html'))
          if (html.length) esqueleto(html.slice(0, 40).join('\n'), nivel + 2, out)
        }
        combinacoes(itens, pad, out)
      } else {
        const tipos = new Map()
        for (const x of itens) tipos.set(tipo(x), (tipos.get(tipo(x)) || 0) + 1)
        out.push(`${pad}itens: ` + [...tipos].slice(0, 5).map(([t, n]) => `${t}×${n}`).join(', '))
      }
      return
    }
    if (v && typeof v === 'object') {
      const ks = Object.keys(v)
      // muitos itens guardados por chave (um por cliente, por dia...): as chaves não entram
      if (ks.length > 12 && ks.every((k) => v[k] && typeof v[k] === 'object')) {
        out.push(`${pad}(${ks.length} itens guardados por chave ${chaveSegura(ks[0]) === ks[0] ? 'do tipo ' + tipo(ks[0]) : chaveSegura(ks[0])})`)
        arvore(ks.map((k) => v[k]), nivel, out)
        return
      }
      for (const k0 of ks) {
        if (out.length >= MAX_LINHAS) return
        const x = v[k0]
        const k = chaveSegura(k0)
        if (x && typeof x === 'object') {
          out.push(`${pad}${k}: ${Array.isArray(x) ? `lista[${x.length}]` : 'obj'}`)
          arvore(x, nivel + 1, out)
          continue
        }
        const t = tipo(x)
        const c = ehCateg(k) ? valorCateg(k, x) : null
        out.push(`${pad}${k}: ${t}${c !== null && x !== null && x !== '' ? `  = '${c}'` : ''}`)
        if (t.startsWith('<html')) esqueleto(String(x), nivel + 2, out)
        if (t.startsWith('<json txt')) { try { arvore(JSON.parse(x), nivel + 1, out) } catch { /* não era JSON */ } }
      }
    }
  }
  // como os campos de categoria aparecem juntos (ex.: pago=1 com forma=Pix)
  function combinacoes(itens, pad, out) {
    if (itens.length < 3) return
    const chaves = []
    for (const k of Object.keys(itens[0])) {
      if (!ehCateg(k)) continue
      const dist = new Set()
      for (const it of itens) { const c = valorCateg(k, it[k]); dist.add(c === null ? '∅' : c); if (dist.size > 6) break }
      if (dist.size >= 2 && dist.size <= 6) chaves.push(k)
      if (chaves.length >= 7) break
    }
    if (!chaves.length) return
    const cont = new Map()
    for (const it of itens) {
      const c = chaves.map((k) => { const x = valorCateg(k, it[k]); return `${k}=${x === null ? '∅' : x}` }).join(' ')
      cont.set(c, (cont.get(c) || 0) + 1)
    }
    out.push(`${pad}juntos:`)
    for (const [c, n] of [...cont].sort((a, b) => b[1] - a[1]).slice(0, 12)) out.push(`${pad}  ×${n}  ${c}`)
  }

  // ── formato de um HTML: só tags, classes, atributos e o nome das funções ──
  function argumento(a) {
    const cru = a.trim()
    const aspas = /^['"]/.test(cru)
    const s = cru.replace(/^['"]|['"]$/g, '')
    if (!aspas) return /^[A-Za-z_$][\w$.]{0,24}$/.test(s) ? s : tipo(s)   // variável do painel (this, selectDate...)
    if (/^[a-z_]{2,20}$/.test(s)) return s                                 // palavra de ação: agendar, agendado...
    return tipo(s)                                                        // qualquer outro texto: só o tipo
  }
  function assinatura(el) {
    const p = [el.tagName.toLowerCase()]
    const cls = (el.getAttribute('class') || '').split(/\s+/).filter(Boolean).slice(0, 6)
    if (cls.length) p[0] += '.' + cls.join('.')
    const id = el.getAttribute('id')
    if (id) p[0] += '#' + id.replace(/\d{3,}/g, 'N')
    const tp = el.getAttribute('type'); if (tp) p.push(`type=${tp}`)
    const nm = el.getAttribute('name'); if (nm) p.push(`name=${nm.replace(/\d{3,}/g, 'N')}`)
    for (const at of el.attributes) {
      if (!at.name.startsWith('data-')) continue
      const c = ehCateg(at.name) ? valorCateg(at.name, at.value) : null
      p.push(`${at.name}=${c !== null && c !== '' ? c : tipo(at.value)}`)
    }
    const oc = el.getAttribute('onclick')
    if (oc) {
      const m = oc.match(/^\s*([A-Za-z_$][\w$.]*)\s*\(([\s\S]*)\)/)
      p.push(m ? `onclick=${m[1]}(${m[2].split(',').map(argumento).join(', ')})` : 'onclick=<código>')
    }
    return p.join(' ')
  }
  const TAG_SIMPLES = /^(br|i|b|u|em|svg|path|g|strong|small|span|hr|circle|rect|line|polyline)$/
  function esqueletoDe(raiz, nivel, out, limite) {
    const pad = '  '.repeat(nivel)
    const cont = new Map()
    for (const el of raiz.querySelectorAll('*')) {
      const tag = el.tagName.toLowerCase()
      if (tag === 'script' || tag === 'style') continue
      if (TAG_SIMPLES.test(tag) && !el.getAttribute('onclick') && ![...el.attributes].some((a) => a.name.startsWith('data-'))) continue
      let a = assinatura(el)
      if (tag === 'th' && el.closest('thead')) {
        const t = (el.textContent || '').replace(/\s+/g, ' ').trim()
        if (t && t.length <= 30 && !/\d{3,}/.test(t)) a += ` "${t}"`
      }
      cont.set(a, (cont.get(a) || 0) + 1)
    }
    let i = 0
    for (const [a, n] of cont) {
      if (i++ >= limite || out.length >= MAX_LINHAS) { out.push(`${pad}... +${cont.size - limite} formas de tag`); break }
      out.push(`${pad}${n > 1 ? `x${n} ` : ''}${a.slice(0, 230)}`)
    }
  }
  function esqueleto(html, nivel, out) {
    try { esqueletoDe(new DOMParser().parseFromString(String(html), 'text/html').body, nivel, out, 90) } catch { /* html estranho */ }
  }

  // ── o mapa guardado ───────────────────────────────────────────────────────
  let mapa = null
  function carregar() {
    try { mapa = JSON.parse(localStorage.getItem(DADOS) || 'null') } catch { mapa = null }
    if (!mapa || mapa.v !== 1) mapa = { v: 1, desde: new Date().toISOString(), chamadas: {}, telas: {}, cheio: false }
  }
  let tSalvar = null
  function salvarJa() {
    tSalvar = null
    if (!ligado()) return
    try {
      const txt = JSON.stringify(mapa)
      if (txt.length > MAX_TOTAL) { mapa.cheio = true; return }
      localStorage.setItem(DADOS, txt)
    } catch { /* sem espaço: fica só na memória */ }
  }
  const salvar = () => { if (!tSalvar) tSalvar = setTimeout(salvarJa, 300) }

  function parametros(corpo) {
    try {
      if (corpo === null || corpo === undefined || corpo === '') return ''
      let pares = null
      if (typeof corpo === 'string') {
        const s = corpo.trim()
        if (s[0] === '{' || s[0] === '[') { const o = []; arvore(JSON.parse(s), 0, o); return 'json { ' + o.slice(0, 30).join('; ') + ' }' }
        pares = [...new URLSearchParams(s)]
      } else if (typeof FormData !== 'undefined' && corpo instanceof FormData) pares = [...corpo.entries()]
      else if (typeof URLSearchParams !== 'undefined' && corpo instanceof URLSearchParams) pares = [...corpo]
      if (!pares) return '<corpo de outro tipo>'
      return pares.slice(0, 40).map(([k, v]) => {
        const c = ehCateg(k) && typeof v === 'string' ? valorCateg(k, v) : null
        return `${k}=${typeof v === 'string' ? (c !== null && /^[\w-]{1,20}$/.test(c) && !/^\d{5,}$/.test(c) ? c : tipo(v)) : '<arquivo>'}`
      }).join(', ')
    } catch { return '<corpo ilegível>' }
  }

  function anotar(metodo, url, corpo, resp, status) {
    if (!ligado() || !mapa || mapa.cheio) return
    let u
    try { u = new URL(url, location.href) } catch { return }
    const chave = `${metodo} ${u.pathname}`
    const c = mapa.chamadas[chave] || (mapa.chamadas[chave] = { n: 0, envia: [], amostras: [] })
    c.n++
    const envia = [[...u.searchParams].length ? 'na URL: ' + parametros(u.search.slice(1)) : '', parametros(corpo)].filter(Boolean).join(' | ')
    if (envia && !c.envia.includes(envia) && c.envia.length < 4) c.envia.push(envia)
    const out = []
    if (status && status !== 200) out.push(`(resposta ${status})`)
    let dado = resp
    if (typeof resp === 'string') { try { dado = JSON.parse(resp) } catch { dado = resp } }
    if (dado && typeof dado === 'object') {
      out.push(Array.isArray(dado) ? `JSON lista[${dado.length}]` : 'JSON obj')
      arvore(dado, 1, out)
    } else if (typeof dado === 'string' && /<[a-zA-Z][^>]*>/.test(dado)) {
      out.push(`HTML ${dado.length}`)
      esqueleto(dado, 1, out)
    } else out.push(`texto: ${tipo(dado)}`)
    const txt = out.slice(0, MAX_LINHAS).join('\n')
    if (!c.amostras.includes(txt) && c.amostras.length < MAX_AMOSTRAS) c.amostras.push(txt)
    salvar()
    marcarTela()
  }

  // ── formato da tela aberta (tabelas, campos e janela aberta) ──────────────
  const curto = (el) => { const t = (el.textContent || '').replace(/\s+/g, ' ').trim(); return t && t.length <= 24 && /^[\p{L} .+/&-]+$/u.test(t) ? t : '' }
  function tela() {
    const out = []
    const modal = document.querySelector('.modal.show, dialog[open]')
    const abas = [...document.querySelectorAll('.nav-tabs .active, [role="tab"][aria-selected="true"]')].map(curto).filter(Boolean).slice(0, 3)
    const chave = location.pathname + (modal ? ` | janela ${modal.id || 'sem id'}` : '') + (abas.length ? ` | aba ${abas.join('/')}` : '')
    const raiz = modal || document.body
    if (!raiz) return null
    const formas = new Map()
    for (const tb of [...raiz.querySelectorAll('table')].slice(0, 40)) {
      const cab = [...tb.querySelectorAll('thead th')].map((th) => (th.textContent || '').replace(/\s+/g, ' ').trim())
        .map((t) => (t.length <= 30 && !/\d{3,}/.test(t) ? t : tipoTexto(t)))
      const linhas = new Map()
      for (const tr of tb.querySelectorAll('tbody tr')) {
        const a = assinatura(tr)
        if (!linhas.has(a)) {
          linhas.set(a, { n: 0, cel: [...tr.children].slice(0, 14).map((td) => {
            const dentro = [...td.querySelectorAll('input, select, button, [class]')].slice(0, 5).map((e) => assinatura(e).split(' ')[0]).join(' ')
            return tipoTexto(td.innerText !== undefined ? td.innerText : td.textContent) + (dentro ? ` {${dentro.slice(0, 120)}}` : '')
          }) })
        }
        linhas.get(a).n++
      }
      const bloco = [`cabeçalho: [${cab.join(' | ')}]`]
      for (const [a, l] of [...linhas].slice(0, 14)) { bloco.push(`  x${l.n} ${a.slice(0, 230)}`); bloco.push(`      células: ${l.cel.join(' ; ').slice(0, 700)}`) }
      const b = bloco.join('\n')
      formas.set(b, (formas.get(b) || 0) + 1)
    }
    out.push(`tabelas: ${[...formas.values()].reduce((a, b) => a + b, 0)}`)
    for (const [b, n] of [...formas].slice(0, 10)) { out.push(`  tabela${n > 1 ? ` (x${n} iguais)` : ''}:`); for (const l of b.split('\n')) out.push('    ' + l) }
    const campos = new Map()
    for (const el of raiz.querySelectorAll('input, select, textarea')) {
      if (el.closest('tbody')) continue
      let a = assinatura(el)
      if (el.tagName === 'SELECT') {
        const ops = [...el.options]
        a += ` opções=${ops.length}`
        if (ops.length <= 12 && LISTA_OK.test((el.id || '') + ' ' + (el.name || '')) && !PESSOAL.test((el.id || '') + ' ' + (el.name || ''))) a += ' [' + ops.map((o) => curto(o) || tipoTexto(o.textContent)).join(' | ') + ']'
      } else if (el.type !== 'hidden' && el.type !== 'checkbox' && el.type !== 'radio') a += ` valor:${tipo(el.value)}`
      campos.set(a, (campos.get(a) || 0) + 1)
    }
    out.push(`campos fora de tabela: ${campos.size}`)
    for (const [a, n] of [...campos].slice(0, 70)) out.push(`  ${n > 1 ? `x${n} ` : ''}${a.slice(0, 230)}`)
    if (modal) {
      out.push('janela aberta:')   // só a forma: um rótulo pode ser o nome de um cliente, então nenhum texto entra
      const o = []; esqueletoDe(modal, 1, o, 110); out.push(...o)
    }
    return { chave, texto: out.join('\n') }
  }
  let tTela = null
  function guardarTela() {
    tTela = null
    if (!ligado() || !mapa) return
    try {
      const t = tela()
      if (!t) return
      if (!(t.chave in mapa.telas) && Object.keys(mapa.telas).length >= MAX_TELAS) return
      mapa.telas[t.chave] = t.texto
      salvar()
    } catch { /* tela estranha: fica sem */ }
  }
  const marcarTela = () => { if (!tTela) tTela = setTimeout(guardarTela, 1500) }

  function texto() {
    try { guardarTela() } catch { /* segue */ }
    const out = ['=== MAPA DO AGENDA SERVIÇO (só estrutura, sem dados de clientes) ===',
      `desde: ${mapa.desde}`, `tipos de chamada: ${Object.keys(mapa.chamadas).length}`, `telas: ${Object.keys(mapa.telas).length}`,
      mapa.cheio ? 'ATENÇÃO: o mapa encheu e parou de anotar.' : '', '']
    for (const [chave, c] of Object.entries(mapa.chamadas)) {
      out.push('─'.repeat(70), `${chave}   (${c.n} vez${c.n > 1 ? 'es' : ''})`)
      for (const e of c.envia) out.push(`  envia: ${e}`)
      c.amostras.forEach((a, i) => { out.push(`  formato ${i + 1}:`); for (const l of a.split('\n')) out.push('    ' + l) })
    }
    for (const [chave, t] of Object.entries(mapa.telas)) {
      out.push('═'.repeat(70), `TELA ${chave}`)
      for (const l of t.split('\n')) out.push('  ' + l)
    }
    return out.filter((l) => l !== null).join('\n')
  }

  // ── observadores (só leem o que o painel já pediu) ────────────────────────
  function interessa(url) {
    try {
      if (!ligado()) return false
      const u = new URL(url, location.href)
      return u.origin === location.origin && u.pathname.includes('/painel-adm/') && /\.php$/.test(u.pathname) && !IGNORAR.test(u.pathname)
    } catch { return false }
  }
  carregar()
  const limpar = () => { mapa = { v: 1, desde: new Date().toISOString(), chamadas: {}, telas: {}, cheio: false } }
  window.__demoiMapaFn = { texto, limpar, tela: guardarTela, resumo: () => ({ chamadas: Object.keys(mapa.chamadas).length, telas: Object.keys(mapa.telas).length, cheio: !!mapa.cheio }) }

  const XO = XMLHttpRequest.prototype.open
  const XS = XMLHttpRequest.prototype.send
  XMLHttpRequest.prototype.open = function (metodo, url) {
    try { this.__demoiMapa = { m: String(metodo || 'GET').toUpperCase(), u: String(url || '') } } catch { /* segue */ }
    return XO.apply(this, arguments)
  }
  XMLHttpRequest.prototype.send = function (corpo) {
    try {
      const i = this.__demoiMapa
      if (i && interessa(i.u)) {
        this.addEventListener('loadend', () => {
          try {
            let r = null
            if (this.responseType === '' || this.responseType === 'text') r = this.responseText
            else if (this.responseType === 'json') r = this.response
            else return
            anotar(i.m, i.u, corpo, r, this.status)
          } catch { /* nunca atrapalha o painel */ }
        })
      }
    } catch { /* nunca atrapalha o painel */ }
    return XS.apply(this, arguments)
  }
  const F = window.fetch
  if (typeof F === 'function') {
    window.fetch = function (entrada, opc) {
      const p = F.apply(this, arguments)
      try {
        const url = typeof entrada === 'string' ? entrada : (entrada && entrada.url) || String(entrada)
        const metodo = String((opc && opc.method) || (entrada && entrada.method) || 'GET').toUpperCase()
        if (interessa(url)) {
          p.then((r) => {
            try { r.clone().text().then((t) => { try { anotar(metodo, url, opc && opc.body, t, r.status) } catch { /* segue */ } }, () => {}) } catch { /* segue */ }
          }, () => {})
        }
      } catch { /* nunca atrapalha o painel */ }
      return p
    }
  }
  addEventListener('pagehide', () => { try { guardarTela(); if (tSalvar) clearTimeout(tSalvar); salvarJa() } catch { /* segue */ } })
  addEventListener('load', () => marcarTela())
  addEventListener('click', () => marcarTela(), true)
})()
