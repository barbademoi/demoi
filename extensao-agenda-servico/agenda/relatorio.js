/* ============================================================================
 * LER O RELATÓRIO DO AGENDA SERVIÇO (abas Total, Produtos e Assinaturas)
 *
 * Só olha o que já está na tela: não clica em nada, não muda a data, não chama
 * nenhum endereço. Quem abre as abas é a pessoa; cada tabela que aparece é
 * lida e marcada no aviso do canto. No fim sai um arquivo só com nomes de
 * profissionais, planos, produtos e valores: NENHUM cliente.
 *
 * Confere antes de deixar baixar: a soma dos profissionais tem de dar a coluna
 * "Casa", as três abas têm de ser do mesmo período e concordar entre si.
 * Se aparecer "Existem conexões diferentes abertas", para na hora.
 * ==========================================================================*/
;(function () {
  if (globalThis.BMRelatorio) return
  const VERSAO = '1.17.0'
  const ABAS = ['total', 'produtos', 'assinaturas']
  const ROTULO = { total: 'Total', produtos: 'Produtos', assinaturas: 'Assinaturas' }
  const limpo = (t) => String(t == null ? '' : t).replace(/\s+/g, ' ').trim()

  // "R$ 1.234,50" → 123450 (centavos). null = não é dinheiro.
  function centavos(t) {
    const m = limpo(t).match(/(-)?\s*R\$\s*(-)?\s*([\d.]+),(\d{2})(?!\d)/)
    if (!m) return null
    const v = Number(m[3].replace(/\./g, '')) * 100 + Number(m[4])
    return m[1] || m[2] ? -v : v
  }
  const reais = (c) => (c / 100).toFixed(2)
  const br = (c) => 'R$ ' + (c / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  // "71 (46h45min)" → { qtd: 71, minutos: 2805 }
  function usos(t) {
    const m = limpo(t).match(/^(\d+)\s*\((\d+)h(\d{1,2})min\)$/)
    return m ? { qtd: Number(m[1]), minutos: Number(m[2]) * 60 + Number(m[3]) } : null
  }
  const celulas = (tr) => (tr ? [...tr.querySelectorAll('td')].map((td) => limpo(td.textContent)) : [])
  function erro(msg) { throw new Error(msg) }
  // uma linha de dinheiro, conferindo que os profissionais somam a "Casa" (a última coluna)
  function linhaDinheiro(tabela, seletor, n, nome) {
    const c = celulas(tabela.querySelector(seletor)).map(centavos)
    if (c.length !== n || c.some((x) => x === null)) erro(`não reconheci a linha "${nome}"`)
    const casa = c.pop()
    const soma = c.reduce((a, b) => a + b, 0)
    if (Math.abs(soma - casa) > 5) erro(`na linha "${nome}", os profissionais somam ${br(soma)} e a Casa mostra ${br(casa)}`)
    c.casa = casa
    return c
  }

  // qual aba é esta tabela (null = nenhuma das três, ou ainda carregando)
  function tipoDa(tabela) {
    if (tabela.querySelector('tr#totalCTotalTable')) return 'total'
    if (tabela.querySelector('tr#produtoTotalC')) return 'produtos'
    if (tabela.querySelector('tr#assinaturaTotalC')) return 'assinaturas'
    return null
  }
  // os rótulos das linhas ficam fora da tabela, na mesma ordem delas
  function caixaDosRotulos(tabela, seletor) {
    for (let el = tabela.parentElement; el; el = el.parentElement) if (el.querySelector(seletor)) return el
    return null
  }

  function lerTabela(tabela) {
    const tipo = tipoDa(tabela)
    if (!tipo) return null
    const nomes = [...tabela.querySelectorAll('thead th')].map((th) => limpo(th.textContent))
    const n = nomes.length
    if (n < 2 || !/^casa$/i.test(nomes[n - 1])) erro('não reconheci as colunas (a última devia ser "Casa")')
    const profs = nomes.slice(0, -1)
    if (profs.some((x) => !x)) erro('há uma coluna sem o nome do profissional')
    if (tipo === 'total') {
      const s = linhaDinheiro(tabela, 'tr#servicoTotalTable', n, 'Serviços')
      const p = linhaDinheiro(tabela, 'tr#produtoTotalTable', n, 'Produtos')
      const a = linhaDinheiro(tabela, 'tr#assinaturaTotalTable', n, 'Assinaturas')
      const c = linhaDinheiro(tabela, 'tr#totalCTotalTable', n, 'Total comissões')
      return { tipo, profs, total: profs.map((nome, i) => ({ nome, servicos: s[i], produtos: p[i], clube: a[i], comissoes: c[i] })) }
    }
    if (tipo === 'produtos') {
      const caixa = caixaDosRotulos(tabela, '.infoTableProduto.infoProduto')
      const rot = caixa ? [...caixa.querySelectorAll('.infoTableProduto.infoProduto')].map((x) => limpo(x.textContent)) : []
      const linhas = [...tabela.querySelectorAll('tr.produtoNameProduto')]
      if (rot.length !== linhas.length) erro('os nomes dos produtos não batem com as linhas da tabela')
      const fat = linhaDinheiro(tabela, 'tr#produtoFaturamentoB', n, 'Faturamento de produtos')
      linhaDinheiro(tabela, 'tr#produtoTotalC', n, 'Comissão de produtos')
      const soma = profs.map(() => 0)
      const produtos = []
      linhas.forEach((tr, i) => {
        const c = celulas(tr)
        if (c.length !== n || !rot[i]) erro('não reconheci uma linha de produto')
        c.slice(0, -1).forEach((t, j) => {
          const m = t.match(/^(\d+)\s*\(/), v = centavos(t)
          if (!m || v === null) erro(`não reconheci a venda de "${rot[i]}"`)
          soma[j] += v
          if (Number(m[1]) > 0 || v !== 0) produtos.push({ nome: profs[j], produto: rot[i], qtd: Number(m[1]), valor: v })
        })
      })
      const dif = profs.findIndex((_, j) => Math.abs(soma[j] - fat[j]) > 5)
      if (dif >= 0) erro(`os produtos de ${profs[dif]} somam ${br(soma[dif])} e o total mostra ${br(fat[dif])}`)
      return { tipo, profs, produtos, fat }
    }
    const v = linhaDinheiro(tabela, 'tr#assinaturaFaturamentoB', n, 'Faturamento das assinaturas')
    const c = linhaDinheiro(tabela, 'tr#assinaturaTotalC', n, 'Comissão das assinaturas')
    const caixa = caixaDosRotulos(tabela, '.infoAssinatura.toggleButton')
    let min = profs.map(() => 0)   // minutos de clube de cada profissional, somando os planos (null = não deu para ler; o resto vale)
    const detalhe = []             // minutos de cada profissional em cada plano: o painel usa como base nos dias seguintes
    const planos = [...tabela.querySelectorAll('tr.assinaturaNameAssinatura[id]')].map((tr) => {
      const r = caixa && [...caixa.querySelectorAll('.infoAssinatura.toggleButton')].find((x) => x.getAttribute('data-id') === tr.id)
      const cs = celulas(tr)
      const u = usos(cs[cs.length - 1])
      const cada = cs.slice(0, -1).map(usos)
      if (cs.length !== n || !u) erro('não reconheci a linha de um plano')
      if (cada.some((x) => !x) || cada.reduce((s, x) => s + x.minutos, 0) !== u.minutos) min = null
      const nome = limpo(r ? r.textContent : '') || 'Plano ' + tr.id
      if (min) cada.forEach((x, i) => { min[i] += x.minutos; if (x.minutos > 0) detalhe.push({ nome: profs[i], plano: nome, qtd: x.qtd, minutos: x.minutos }) })
      return { nome, qtd: u.qtd, minutos: u.minutos }
    })
    return { tipo, profs, casa: v.casa, partes: profs.map((nome, i) => ({ nome, valor: v[i], comissao: c[i], ...(min ? { minutos: min[i] } : {}) })), planos, detalhe: min ? detalhe : [] }
  }

  const visivel = (el) => !!(el && el.getClientRects().length)
  const conexaoDuplicada = () => {
    const t = [...document.querySelectorAll('.swal2-popup, .modal, [role=dialog], .modal-body')].filter(visivel).map((x) => x.textContent).join(' ')
    return /exist\w*\s+conex\S+\s+diferentes/i.test(t) || /exist\w*\s+conex\S+\s+diferentes\s+abertas/i.test(document.body.innerText || '')
  }
  function periodo() {
    const de = (document.querySelector('#data_inicio') || {}).value || '', ate = (document.querySelector('#data_fim') || {}).value || ''
    return /^\d{4}-\d{2}-\d{2}$/.test(de) && /^\d{4}-\d{2}-\d{2}$/.test(ate) && de <= ate ? { de, ate } : null
  }
  const profDesmarcado = () => [...document.querySelectorAll('input.check_funcionario')].some((x) => !x.checked)

  // o que falta ou não bate entre as abas lidas ('' = pronto)
  function conferir(l) {
    const falta = ABAS.filter((a) => !l[a])
    if (falta.length) return 'Falta abrir: ' + falta.map((a) => ROTULO[a]).join(' e ') + '.'
    if (ABAS.some((a) => l[a].de !== l.total.de || l[a].ate !== l.total.ate)) {
      const fora = ABAS.filter((a) => a !== 'total' && (l[a].de !== l.total.de || l[a].ate !== l.total.ate)).map((a) => ROTULO[a])
      return `As abas são de períodos diferentes. Abra de novo: ${fora.join(' e ')}${fora.length === 2 ? '' : ' (ou Total)'}.`
    }
    const nomes = l.total.d.profs.join('|')
    if (ABAS.some((a) => l[a].d.profs.join('|') !== nomes)) return 'As abas mostram profissionais diferentes. Marque todos os profissionais e abra as três abas de novo.'
    const j = l.total.d.total.findIndex((t, i) => Math.abs(t.clube - l.assinaturas.d.partes[i].valor) > 5)
    if (j >= 0) return `As abas Total e Assinaturas não concordam (${l.total.d.profs[j]}): algo foi finalizado entre uma e outra. Abra as duas de novo.`
    const k = l.total.d.total.findIndex((t, i) => Math.abs(t.produtos - l.produtos.d.fat[i]) > 5)
    if (k >= 0) return `As abas Total e Produtos não concordam (${l.total.d.profs[k]}): algo foi vendido entre uma e outra. Abra as duas de novo.`
    return ''
  }

  function montar(l) {
    const t = l.total.d, a = l.assinaturas.d
    return {
      formato: 'demoi-relatorio-agenda-servico', versao: 1, extensao: VERSAO,
      lido_em: new Date(Math.min(...ABAS.map((x) => l[x].quando))).toISOString(),
      de: l.total.de, ate: l.total.ate, tem: { total: true, produtos: true, assinaturas: true },
      total: t.total.map((x) => ({ nome: x.nome, servicos: reais(x.servicos), produtos: reais(x.produtos), clube: reais(x.clube), comissoes: reais(x.comissoes) })),
      partes: a.partes.map((x) => ({ nome: x.nome, valor: reais(x.valor), comissao: reais(x.comissao), ...(x.minutos == null ? {} : { minutos: x.minutos }) })),
      casa: { clube: reais(a.casa) },   // a coluna Casa: a soma dos profissionais pode ter 1 centavo de arredondamento
      planos: a.planos, detalhe: a.detalhe,
      produtos: l.produtos.d.produtos.map((x) => ({ nome: x.nome, produto: x.produto, qtd: x.qtd, valor: reais(x.valor) })),
    }
  }
  const nomeDoArquivo = (x) => `relatorio-agenda-servico-${x.de}-a-${x.ate}.json`

  // ── o aviso no canto da página ────────────────────────────────────────────
  let aviso = null, obs = null, timer = null, lidas = {}, vistas = new WeakMap(), ultimoErro = '', arquivo = null, parou = false
  function desenhar() {
    if (!aviso) {
      const host = document.createElement('div')
      host.id = 'demoi-ler-relatorio'
      host.style.cssText = 'position:fixed;right:16px;bottom:16px;z-index:2147483647'
      aviso = host.attachShadow({ mode: 'open' })
      aviso.innerHTML = `<style>
        .c{width:290px;background:#0F1117;color:#EEF0F6;border:2px solid #D4A85A;border-radius:14px;padding:14px;font:13px/1.45 system-ui,sans-serif;box-shadow:0 10px 30px rgba(0,0,0,.5)}
        b.t{display:block;font-size:14px;margin-bottom:6px} .l{display:flex;gap:8px;padding:3px 0} .l i{font-style:normal;width:18px}
        .m{margin-top:8px;color:#C9CCDA} .m.e{color:#F87171} .m.ok{color:#22C55E}
        button{font:700 13px system-ui,sans-serif;border:0;border-radius:10px;padding:9px;margin-top:10px;cursor:pointer;width:100%}
        #b{background:#D4A85A;color:#0F1117} #f{background:#1E2028;color:#EEF0F6} [hidden]{display:none}</style>
        <div class="c"><b class="t">Lendo o Relatório</b><div id="p"></div><div id="abas"></div><div class="m" id="m"></div>
        <button id="b" type="button" hidden>Baixar o arquivo</button><button id="f" type="button">Fechar</button></div>`
      aviso.getElementById('b').addEventListener('click', baixar)
      aviso.getElementById('f').addEventListener('click', parar)
      document.body.appendChild(host)
    }
    const dm = (d) => d.slice(8, 10) + '/' + d.slice(5, 7)
    const x = ABAS.map((a) => lidas[a]).find(Boolean)
    aviso.getElementById('p').textContent = x ? `De ${dm(x.de)} a ${dm(x.ate)}` : 'Clique em cada aba do Relatório:'
    const box = aviso.getElementById('abas')
    box.textContent = ''
    for (const a of ABAS) {
      const d = document.createElement('div'), i = document.createElement('i')
      d.className = 'l'; i.textContent = lidas[a] ? '✅' : '⬜'
      d.append(i, document.createTextNode(ROTULO[a])); box.appendChild(d)
    }
    const m = aviso.getElementById('m'), falta = conferir(lidas)
    const texto = ultimoErro || falta || 'Pronto. Baixe o arquivo e abra no painel novo, em "Trazer do Agenda Serviço".'
    m.textContent = texto
    m.className = 'm ' + (ultimoErro ? 'e' : falta ? '' : 'ok')
    arquivo = ultimoErro || falta ? null : montar(lidas)
    aviso.getElementById('b').hidden = !arquivo
    guardar(texto)
  }
  function guardar(texto) {
    try {
      const s = globalThis.chrome && chrome.storage && chrome.storage.local
      if (s) {
        s.set({ agRelStatus: { texto, pronto: !!arquivo, abas: ABAS.filter((a) => lidas[a]), quando: Date.now(), parou } })
        if (arquivo) s.set({ agRelResultado: arquivo })
      }
    } catch { /* a extensão foi recarregada: o aviso na página continua funcionando */ }
  }
  function baixar() {
    if (!arquivo) return
    const url = URL.createObjectURL(new Blob([JSON.stringify(arquivo)], { type: 'application/json' }))
    const a = document.createElement('a')
    a.href = url; a.download = nomeDoArquivo(arquivo)
    document.body.appendChild(a); a.click(); a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 60000)
  }
  function olhar() {
    timer = null
    if (parou) return
    if (conexaoDuplicada()) {
      ultimoErro = 'Parei: apareceu "Existem conexões diferentes abertas". Não cliquei em nada. Feche as outras abas ou aparelhos do painel, recarregue esta aba e comece de novo.'
      if (obs) obs.disconnect()
      lidas = {}; parou = true; desenhar(); return
    }
    let mudou = false
    for (const tabela of document.querySelectorAll('table')) {
      if (!visivel(tabela)) continue
      let tipo = null
      try { tipo = tipoDa(tabela) } catch { continue }
      if (!tipo) continue
      const marca = tabela.textContent
      if (vistas.get(tabela) === marca) continue      // a mesma tabela, já lida
      vistas.set(tabela, marca)
      mudou = true
      try {
        const p = periodo()
        if (!p) erro('não achei as datas do Relatório')
        if (profDesmarcado()) erro('há profissional desmarcado no filtro. Marque todos e abra a aba de novo')
        lidas[tipo] = { ...p, quando: Date.now(), d: lerTabela(tabela) }
        ultimoErro = ''
      } catch (e) {
        delete lidas[tipo]
        ultimoErro = `Aba ${ROTULO[tipo]}: ${(e && e.message) || e}.`
      }
    }
    if (mudou) desenhar()
  }
  // espera a tela sossegar antes de ler (as tabelas chegam aos pedaços)
  const agendar = () => { if (!parou) { clearTimeout(timer); timer = setTimeout(olhar, 350) } }

  function comecar() {
    if (!/\/pages\/relatorio\//.test(location.pathname)) return { ok: false, motivo: 'Esta aba não está no Relatório.' }
    parar()
    parou = false; lidas = {}; vistas = new WeakMap(); ultimoErro = ''; arquivo = null
    desenhar()
    obs = new MutationObserver(agendar)
    obs.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style'] })
    olhar()
    return { ok: true }
  }
  function parar() {
    if (obs) obs.disconnect()
    clearTimeout(timer)
    obs = null; parou = true
    const h = document.getElementById('demoi-ler-relatorio')
    if (h) h.remove()
    aviso = null
  }

  globalThis.BMRelatorio = { VERSAO, comecar, parar, lerTabela, conferir, montar, centavos, usos, estado: () => ({ lidas: Object.keys(lidas), ultimoErro, arquivo }) }
})()
