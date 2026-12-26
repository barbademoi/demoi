/*
 * Página "Assinantes sem cobrança" da extensão.
 *
 * Pede para a aba da Agenda (já aberta e logada) ler os contratos e as cobranças do clube e mostra aqui
 * os assinantes ativos que não têm cobrança cadastrada. Só lê. A lista fica guardada na extensão até o
 * dono apagar e nunca sai do computador dele.
 */
const $ = (id) => document.getElementById(id)
const ARQUIVOS = ['agenda/regras.js', 'agenda/fonte-painel.js', 'agenda/exportar.js']
const msg = (texto, classe = 'muted') => { const el = $('msg'); el.textContent = texto; el.className = 'msg ' + classe }
const dma = (dia) => (dia ? `${dia.slice(8, 10)}/${dia.slice(5, 7)}/${dia.slice(0, 4)}` : '')
const quando = (ms) => new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).format(new Date(ms))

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

const ultima = (x) => (x.ultima_cobranca ? `última cobrança em ${dma(x.ultima_cobranca)}${x.ultima_paga ? ' (paga)' : ' (não paga)'}` : 'nenhuma cobrança nos últimos meses')

// texto da lista, para copiar: uma pessoa por linha
function emTexto(r) {
  return r.sem_cobranca.map((x) => [x.nome, x.telefone, x.plano, x.desde ? 'desde ' + dma(x.desde) : '', ultima(x),
    x.mesmo_telefone_de ? 'mesmo telefone de ' + x.mesmo_telefone_de : ''].filter(Boolean).join(' · ')).join('\n')
}

// planilha (.csv) que o Excel abre em português; uma célula nunca começa como fórmula
function emCsv(r) {
  const cel = (v) => { let t = String(v == null ? '' : v); if (/^[=+\-@\t\r]/.test(t)) t = "'" + t; return '"' + t.replace(/"/g, '""') + '"' }
  const linhas = [['Nome', 'Telefone', 'Plano', 'Assinante desde', 'Última cobrança', 'Última cobrança paga', 'Mesmo telefone de']]
  for (const x of r.sem_cobranca) {
    linhas.push([x.nome, x.telefone, x.plano, dma(x.desde), dma(x.ultima_cobranca), x.ultima_cobranca ? (x.ultima_paga ? 'sim' : 'não') : '', x.mesmo_telefone_de || ''])
  }
  return '\uFEFF' + linhas.map((l) => l.map(cel).join(';')).join('\r\n')
}

function mostrar(r) {
  const tem = !!(r && r.ok && Array.isArray(r.sem_cobranca))
  for (const id of ['nums', 'lista', 'copiar', 'baixar', 'apagar']) $(id).hidden = !tem
  if (!tem) return
  $('nAtivos').textContent = r.ativos
  $('nCom').textContent = r.com_cobranca
  $('nSem').textContent = r.sem_cobranca.length
  const lista = $('lista')
  lista.textContent = ''
  for (const x of r.sem_cobranca) {
    const it = document.createElement('div'); it.className = 'it'
    const b = document.createElement('b'); b.textContent = x.nome || '(sem nome)'
    const a = document.createElement('small'); a.textContent = [x.telefone, x.plano, x.desde ? 'desde ' + dma(x.desde) : ''].filter(Boolean).join(' · ')
    const u = document.createElement('small'); u.textContent = ultima(x)
    it.append(b, a, u)
    if (x.mesmo_telefone_de) { const t = document.createElement('small'); t.className = 'tit'; t.textContent = 'Mesmo telefone de ' + x.mesmo_telefone_de + ' (tem cobrança)'; it.append(t) }
    lista.append(it)
  }
  const n = r.sem_cobranca.length
  $('copiar').hidden = $('baixar').hidden = n === 0
  msg(n ? `${n} assinante(s) ativo(s) sem cobrança cadastrada. Lido em ${quando(r.lido_em)}.`
    : `Todos os ${r.ativos} assinantes ativos têm cobrança cadastrada. Lido em ${quando(r.lido_em)}.`, 'ok')
}

async function guardado() {
  const { agClubeSemCob } = await chrome.storage.local.get('agClubeSemCob')
  return agClubeSemCob || null
}

$('ler').addEventListener('click', async () => {
  $('ler').disabled = true
  msg('Lendo os contratos e as cobranças…')
  try {
    const { aba, erro } = await abaDoPainel()
    if (erro) { msg(erro, 'err'); return }
    await chrome.scripting.executeScript({ target: { tabId: aba.id }, files: ARQUIVOS })
    const [r] = await chrome.scripting.executeScript({ target: { tabId: aba.id }, func: () => globalThis.BMExportaAgenda.semCobranca() })
    const res = r && r.result
    if (!res || !res.ok) { msg((res && res.motivo) || 'Não consegui ler o clube.', 'err'); return }
    mostrar(res)
  } catch (e) {
    msg('Não consegui rodar na aba da Agenda: ' + (e?.message || e), 'err')
  } finally {
    $('ler').disabled = false
  }
})

$('copiar').addEventListener('click', async () => {
  const r = await guardado()
  if (!r) { msg('Não há lista guardada. Leia de novo.', 'err'); return }
  try { await navigator.clipboard.writeText(emTexto(r)); msg('Lista copiada.', 'ok') } catch { msg('Não consegui copiar. Use "Baixar como planilha".', 'err') }
})

$('baixar').addEventListener('click', async () => {
  const r = await guardado()
  if (!r) { msg('Não há lista guardada. Leia de novo.', 'err'); return }
  const url = URL.createObjectURL(new Blob([emCsv(r)], { type: 'text/csv;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url
  a.download = `assinantes-sem-cobranca-${r.hoje}.csv`
  document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60000)
})

$('apagar').addEventListener('click', async () => {
  await chrome.storage.local.remove('agClubeSemCob')
  mostrar(null)
  msg('Lista apagada da extensão. O que você já baixou continua na pasta de downloads.')
})

;(async () => {
  const { erro } = await abaDoPainel()
  const el = $('aba')
  if (erro) { el.textContent = erro; el.className = 'msg err' } else { el.textContent = 'Aba da Agenda encontrada.'; el.className = 'msg ok' }
  mostrar(await guardado())
})()
