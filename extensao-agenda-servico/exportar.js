/* ============================================================================
 * TELA "Levar os agendamentos para o painel novo" — aberta dentro do popup.
 *
 * Não lê nada por conta própria: acha a aba da Agenda já aberta, injeta lá os
 * módulos (agenda/regras.js, agenda/fonte-painel.js, agenda/exportar.js) e
 * chama a exportação. Ela roda NA ABA do painel, então continua mesmo se este
 * popup fechar; o andamento chega por chrome.storage.
 * ==========================================================================*/
const $ = (id) => document.getElementById(id)
const R = globalThis.RegrasAgenda
const ARQUIVOS = ['agenda/regras.js', 'agenda/fonte-painel.js', 'agenda/exportar.js']
const DIAS_PADRAO = 60
// a mesma tela serve às duas páginas: exportar.html (só os horários futuros) e completo.html (ler tudo)
const COMPLETO = document.body.dataset.modo === 'completo'
const FORMATOS = ['demoi-agendamentos-futuros', 'demoi-agenda-servico-completo']
const nomeDoArquivo = (a) => (a.formato === 'demoi-agenda-servico-completo'
  ? `agenda-servico-completo-${a.de}-a-${a.ate}.json` : `agendamentos-futuros-${a.de}-a-${a.ate}.json`)

const msg = (texto, classe = 'muted') => { const el = $('msg'); el.textContent = texto; el.className = 'msg ' + classe }
const dm = (dia) => `${dia.slice(8, 10)}/${dia.slice(5, 7)}`
function somarDias(dia, n) {
  const [a, m, d] = dia.split('-').map(Number)
  const dt = new Date(Date.UTC(a, m - 1, d))
  dt.setUTCDate(dt.getUTCDate() + n)
  return dt.toISOString().slice(0, 10)
}

// ── Aba do painel: usa a que já está aberta. Nunca abre outra. ─────────────
async function abaDoPainel() {
  let abas = []
  try { abas = await chrome.tabs.query({ url: 'https://agendas.link/painel-adm/*' }) } catch { abas = [] }
  abas = abas.filter((a) => /\/pages\/agenda\//.test(a.url || ''))
  if (abas.length === 0) {
    const [ativa] = await chrome.tabs.query({ active: true, currentWindow: true })
    if (ativa && /^https:\/\/agendas\.link\/painel-adm\/.*\/pages\/agenda\//.test(ativa.url || '')) abas = [ativa]
  }
  if (abas.length === 0) return { erro: 'Não achei a aba da Agenda. Abra agendas.link/painel-adm/…/agenda/agenda.php, logado, e volte aqui.' }
  if (abas.length > 1) return { erro: `Há ${abas.length} abas da Agenda abertas. Deixe só uma (duas abas causam "conexões diferentes").` }
  return { aba: abas[0] }
}

// A exportação está rodando na aba? (não injeta nada: só olha a marca)
async function rodandoNaAba(tabId) {
  try {
    const [r] = await chrome.scripting.executeScript({ target: { tabId }, func: () => !!globalThis.__bmExpRodando })
    return !!r?.result
  } catch { return false }
}

function mostrarStatus(s, rodando) {
  if (!s) return
  const ativo = !!s.rodando && rodando
  $('exportar').disabled = ativo
  $('parar').hidden = !ativo
  $('barra').hidden = !ativo
  if (ativo && s.total) $('barraFill').style.width = Math.round((100 * (s.feito || 0)) / s.total) + '%'
  if (s.rodando && !rodando) {
    msg('A leitura foi interrompida (a aba da Agenda foi fechada ou recarregada?). Exporte de novo.', 'err')
  } else {
    msg(s.texto + (s.segundos ? `\nLevou ${s.segundos} segundos.` : ''), s.classe || 'muted')
  }
  const dias = s.pronto ? s.dias || [] : []
  $('detDias').hidden = !dias.length
  const corpo = $('dias')
  corpo.textContent = ''
  for (const d of dias) {
    const tr = document.createElement('tr')
    const cel = (t, cls) => { const td = document.createElement('td'); td.textContent = t; if (cls) td.className = cls; tr.appendChild(td) }
    cel(dm(d.dia))
    if (COMPLETO) cel(String(d.comandas || 0), 'n')
    cel(String(d.agendamentos), 'n')
    cel(String(d.bloqueios), 'n')
    cel(d.erro ? 'NÃO LIDO' : d.fechado ? 'fechado' : '', d.erro ? 'err' : 'muted')
    corpo.appendChild(tr)
  }
  const avisos = s.pronto ? s.avisos || [] : []
  $('detAvisos').hidden = !avisos.length
  const box = $('avisos')
  box.textContent = ''
  for (const a of avisos) {
    const div = document.createElement('div')
    div.className = 'aviso'
    div.textContent = `${dm(a.dia)} ${a.hora} · ${a.profissional}: ${a.texto}`
    box.appendChild(div)
  }
}

async function atualizar() {
  const { agExpStatus, agExpResultado } = await chrome.storage.local.get(['agExpStatus', 'agExpResultado'])
  const { aba } = await abaDoPainel()
  const rodando = aba ? await rodandoNaAba(aba.id) : false
  mostrarStatus(agExpStatus, rodando)
  const tem = !!(agExpResultado && FORMATOS.includes(agExpResultado.formato))
  $('baixar').hidden = !tem || rodando
  $('apagar').hidden = !tem || rodando
  // a conferência sem nomes só existe na tela "Ler tudo" e só com um arquivo dela
  if ($('conferencia')) {
    $('conferencia').hidden = !tem || rodando || agExpResultado.formato !== 'demoi-agenda-servico-completo'
    if ($('conferencia').hidden) $('msgConf').hidden = true
  }
}

$('exportar').addEventListener('click', async () => {
  const de = $('de').value, ate = $('ate').value
  if (!de || !ate) { msg('Escolha o primeiro e o último dia.', 'err'); return }
  $('exportar').disabled = true
  $('baixar').hidden = true
  $('apagar').hidden = true
  if ($('conferencia')) { $('conferencia').hidden = true; $('msgConf').hidden = true }
  $('detDias').hidden = true
  $('detAvisos').hidden = true
  msg('Começando…')
  try {
    const { aba, erro } = await abaDoPainel()
    if (erro) { msg(erro, 'err'); $('exportar').disabled = false; return }
    await chrome.storage.local.set({ agExpStatus: { texto: 'Começando…', classe: 'muted', quando: Date.now(), rodando: true, feito: 0, total: 1 } })
    await chrome.scripting.executeScript({ target: { tabId: aba.id }, files: ARQUIVOS })
    $('parar').hidden = false
    $('barra').hidden = false
    const [r] = await chrome.scripting.executeScript({
      target: { tabId: aba.id },
      func: (o) => globalThis.BMExportaAgenda.exportar(o),
      args: [{ de, ate, lerServicos: $('lerServicos').checked, completo: COMPLETO,
        clube: COMPLETO ? $('lerClube').checked : false, produtos: COMPLETO ? $('lerProdutos').checked : false,
        // a lista de contratos só é lida se o dono marcar: sem ela, o clube vem só pelas cobranças
        contratos: COMPLETO ? !!($('lerClube').checked && $('lerContratos') && $('lerContratos').checked) : false }],
    })
    if (r?.result && !r.result.ok && r.result.motivo && !/parado|conexão duplicada/.test(r.result.motivo)) {
      const { agExpStatus } = await chrome.storage.local.get('agExpStatus')
      if (!agExpStatus || agExpStatus.rodando) await chrome.storage.local.set({ agExpStatus: { texto: r.result.motivo, classe: 'err', quando: Date.now(), rodando: false } })
    }
  } catch (e) {
    await chrome.storage.local.set({ agExpStatus: { texto: 'Não consegui rodar na aba da Agenda: ' + (e?.message || e), classe: 'err', quando: Date.now(), rodando: false } })
  } finally {
    await atualizar()
  }
})

$('parar').addEventListener('click', async () => {
  await chrome.storage.local.set({ agExpParar: Date.now() })
  msg('Parando no fim desta leitura…')
})

$('baixar').addEventListener('click', async () => {
  const { agExpResultado } = await chrome.storage.local.get('agExpResultado')
  if (!agExpResultado) { msg('Não há arquivo guardado. Exporte de novo.', 'err'); return }
  const url = URL.createObjectURL(new Blob([JSON.stringify(agExpResultado)], { type: 'application/json' }))
  const a = document.createElement('a')
  a.href = url
  a.download = nomeDoArquivo(agExpResultado)
  document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60000)
})

if ($('conferencia')) $('conferencia').addEventListener('click', async () => {
  const el = $('msgConf')
  const dizer = (t, c) => { el.hidden = false; el.textContent = t; el.className = 'msg ' + c }
  try {
    const { agExpResultado } = await chrome.storage.local.get('agExpResultado')
    if (!agExpResultado) { dizer('Não há arquivo guardado. Leia de novo.', 'err'); return }
    const texto = globalThis.BMConferencia.montar(agExpResultado)
    const nome = globalThis.BMConferencia.nome(agExpResultado)
    const url = URL.createObjectURL(new Blob([texto], { type: 'text/plain;charset=utf-8' }))
    const a = document.createElement('a')
    a.href = url; a.download = nome
    document.body.appendChild(a); a.click(); a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 60000)
    dizer(`Baixado: ${nome}. Não tem nome, telefone nem observação de cliente: pode enviar na conversa.`, 'ok')
  } catch (e) { dizer((e && e.message) || String(e), 'err') }
})

$('apagar').addEventListener('click', async () => {
  await chrome.storage.local.remove('agExpResultado')
  $('baixar').hidden = true
  $('apagar').hidden = true
  msg('Arquivo apagado da extensão. O que você já baixou continua na pasta de downloads.')
})

chrome.storage.onChanged.addListener((mud, area) => {
  if (area === 'local' && (mud.agExpStatus || mud.agExpResultado)) atualizar()
})

;(async () => {
  const hoje = R.agoraBR().dia
  $('de').value = COMPLETO ? somarDias(hoje, -7) : hoje
  if (!COMPLETO) { $('de').min = hoje; $('ate').min = hoje }
  $('ate').value = somarDias(hoje, DIAS_PADRAO)
  const { aba, erro } = await abaDoPainel()
  const el = $('aba')
  if (erro) { el.textContent = erro; el.className = 'msg err' } else { el.textContent = 'Aba da Agenda encontrada.'; el.className = 'msg ok'; void aba }
  await atualizar()
})()
