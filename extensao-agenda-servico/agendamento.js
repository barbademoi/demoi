/* ============================================================================
 * TELA "Teste de agendamento" — aberta dentro do popup.
 *
 * Não lê nem agenda nada por conta própria: acha a aba da Agenda já aberta,
 * injeta lá os módulos (agenda/regras.js, agenda/fonte-painel.js,
 * agenda/fluxo.js) e chama o fluxo. O teste roda NA ABA do painel, então
 * continua mesmo se este popup fechar; o andamento chega por chrome.storage.
 * ==========================================================================*/
const $ = (id) => document.getElementById(id)
const R = globalThis.RegrasAgenda
const ARQUIVOS = ['agenda/regras.js', 'agenda/fonte-painel.js', 'agenda/fluxo.js']

const msg = (id, texto, classe = 'muted') => { const el = $(id); el.textContent = texto; el.className = 'msg ' + classe }
const mascarar = (t) => String(t || '').replace(/\d(?=(?:\D*\d){4})/g, '•')

// ── Aba do painel: usa a que já está aberta. Nunca abre outra. ─────────────
async function abaDoPainel() {
  let abas = []
  try { abas = await chrome.tabs.query({ url: 'https://agendas.link/painel-adm/*' }) } catch { abas = [] }
  abas = abas.filter((a) => /\/pages\/agenda\//.test(a.url || ''))
  if (abas.length === 0) {
    // Sem acesso ao site liberado, a busca acima volta vazia; a aba ativa
    // ainda é visível pelo activeTab do clique no ícone.
    const [ativa] = await chrome.tabs.query({ active: true, currentWindow: true })
    if (ativa && /^https:\/\/agendas\.link\/painel-adm\/.*\/pages\/agenda\//.test(ativa.url || '')) abas = [ativa]
  }
  if (abas.length === 0) return { erro: 'Não achei a aba da Agenda. Abra agendas.link/painel-adm/…/agenda/agenda.php, logado, e volte aqui.' }
  if (abas.length > 1) return { erro: `Há ${abas.length} abas da Agenda abertas. Deixe só uma (duas abas causam "conexões diferentes").` }
  return { aba: abas[0] }
}

async function injetar(tabId) {
  await chrome.scripting.executeScript({ target: { tabId }, files: ARQUIVOS })
}
async function chamar(tabId, func, args = []) {
  await injetar(tabId)
  const [r] = await chrome.scripting.executeScript({ target: { tabId }, func, args })
  return r?.result
}

const hojeBR = () => R.agoraBR().dia

// ── Ler agenda ─────────────────────────────────────────────────────────────
$('ler').addEventListener('click', async () => {
  const dia = $('lerDia').value
  if (!dia) { msg('lerMsg', 'Escolha o dia.', 'err'); return }
  $('ler').disabled = true
  $('agenda').innerHTML = ''
  msg('lerMsg', 'Lendo a agenda no painel…')
  try {
    const { aba, erro } = await abaDoPainel()
    if (erro) { msg('lerMsg', erro, 'err'); return }
    const r = await chamar(aba.id, (d) => globalThis.BMTesteAgenda.lerAgenda(d), [dia])
    if (!r?.ok) { msg('lerMsg', r?.motivo || 'Não consegui ler a agenda.', 'err'); return }
    msg('lerMsg', `${r.dia} · ${r.barbeiros.length} barbeiro(s)`, 'ok')
    mostrarAgenda(r)
    await chrome.storage.local.set({ agTesteUltimaAgenda: { dia: r.dia, barbeiros: r.barbeiros.map((b) => b.nome) } })
    sugerirBarbeiros(r.barbeiros.map((b) => b.nome))
    await aprenderServicos(r.barbeiros.flatMap((b) => b.horarios.filter((h) => h.estado === 'ocupado' && h.servico).map((h) => h.servico)))
    $('agDia').value = r.dia
  } catch (e) {
    msg('lerMsg', 'Não consegui ler a página: ' + (e?.message || e), 'err')
  } finally {
    $('ler').disabled = false
  }
})

function mostrarAgenda(r) {
  const box = $('agenda')
  box.innerHTML = ''
  for (const b of r.barbeiros) {
    const div = document.createElement('div')
    div.className = 'barb'
    const t = document.createElement('b')
    t.textContent = b.nome
    div.appendChild(t)
    const grupo = (rotulo, lista, fmt) => {
      const p = document.createElement('div')
      p.className = 'item'
      p.textContent = `${rotulo} (${lista.length}): ` + (lista.length ? lista.map(fmt).join(rotulo === 'Livres' ? ', ' : ' · ') : '—')
      div.appendChild(p)
    }
    const livres = b.horarios.filter((h) => h.estado === 'livre')
    const ocup = b.horarios.filter((h) => h.estado === 'ocupado')
    const bloq = b.horarios.filter((h) => h.estado === 'bloqueado')
    const outros = b.horarios.filter((h) => h.estado === 'desconhecido')
    grupo('Livres', livres, (h) => h.hora)
    grupo('Ocupados', ocup, (h) => `${h.hora} ${h.nome || ''} ${mascarar(h.telefone)} ${h.servico ? '— ' + h.servico : ''}`.replace(/\s+/g, ' '))
    grupo('Bloqueados', bloq, (h) => `${h.hora}${h.nome ? ' ' + h.nome : ''}`)
    if (outros.length) grupo('Não reconhecidos (contam como ocupados)', outros, (h) => `${h.hora} ${h.nome}`)
    box.appendChild(div)
  }
}

// Sugestões do campo Serviço: os do clube + os que já apareceram no painel
// (nos agendamentos lidos e na lista "Adicionar serviço"). O campo aceita
// qualquer nome digitado; a lista é só atalho.
async function aprenderServicos(nomes) {
  const { agTesteServicos = [] } = await chrome.storage.local.get('agTesteServicos')
  const vistos = new Set(agTesteServicos.map(R.normServico))
  for (const n of nomes) {
    const t = String(n || '').replace(/\s+/g, ' ').trim()
    if (t && t.length <= 60 && !vistos.has(R.normServico(t))) { agTesteServicos.push(t); vistos.add(R.normServico(t)) }
  }
  await chrome.storage.local.set({ agTesteServicos: agTesteServicos.slice(-300) })
  sugerirServicos(agTesteServicos)
}
function sugerirServicos(lista) {
  const dl = $('listaServicos')
  dl.innerHTML = ''
  const vistos = new Set()
  for (const n of [...R.SERVICOS_CLUBE, ...lista.slice().sort((a, b) => a.localeCompare(b, 'pt-BR'))]) {
    const k = R.normServico(n)
    if (vistos.has(k)) continue
    vistos.add(k)
    const o = document.createElement('option'); o.value = n; dl.appendChild(o)
  }
}

function sugerirBarbeiros(nomes) {
  const dl = $('listaBarbeiros')
  dl.innerHTML = ''
  for (const n of nomes) { const o = document.createElement('option'); o.value = n; dl.appendChild(o) }
}

// ── Agendar teste ──────────────────────────────────────────────────────────
$('agendar').addEventListener('click', async () => {
  const pedido = {
    criadoEm: Date.now(), // o prazo de 2 minutos conta daqui
    dia: $('agDia').value,
    hora: $('agHora').value,
    barbeiro: $('agBarbeiro').value.trim(),
    servico: $('agServico').value.trim(),
    adicional: $('agAdicional').value.trim(),
    nome: $('agNome').value.trim(),
    telefone: $('agTelefone').value.trim(),
  }
  if (!pedido.dia || !pedido.hora || !pedido.barbeiro || !pedido.servico || !pedido.nome || !pedido.telefone) {
    msg('agMsg', 'Preencha dia, horário, barbeiro, serviço, nome e telefone.', 'err')
    return
  }
  await chrome.storage.local.set({ agTesteForm: { ...pedido, criadoEm: undefined } })
  $('agendar').disabled = true
  $('parar').hidden = false
  msg('agMsg', 'Começando… (pode fechar o popup: o teste continua na aba do painel)')
  try {
    const { aba, erro } = await abaDoPainel()
    if (erro) { await registrarFalhaLocal(pedido, erro); msg('agMsg', erro, 'err'); return }
    await chamar(aba.id, (p) => globalThis.BMTesteAgenda.agendarTeste(p), [pedido])
  } catch (e) {
    const m = 'Não consegui rodar na aba do painel: ' + (e?.message || e)
    await registrarFalhaLocal(pedido, m)
    msg('agMsg', m, 'err')
  } finally {
    $('agendar').disabled = false
    $('parar').hidden = true
    carregarHistorico()
  }
})

// Falha antes de chegar na aba também entra no histórico.
async function registrarFalhaLocal(pedido, motivo) {
  const { agTesteHistorico = [] } = await chrome.storage.local.get('agTesteHistorico')
  const { criadoEm, ...p } = pedido
  agTesteHistorico.unshift({ quando: new Date().toISOString(), pedido: p, resultado: 'Cancelado', motivo,
    etapa: 'achar a aba do painel', detalhes: '', segundos: Math.round((Date.now() - criadoEm) / 100) / 10, clicouAgendar: false })
  await chrome.storage.local.set({ agTesteHistorico: agTesteHistorico.slice(0, 200) })
}

$('parar').addEventListener('click', async () => {
  await chrome.storage.local.set({ agTesteParar: Date.now() })
  msg('agMsg', 'Pedido de parada enviado. Se o Agendar já foi clicado, ele só confere o resultado.', 'muted')
})

// Andamento vindo da aba do painel.
chrome.storage.onChanged.addListener((mud) => {
  if (mud.agTesteStatus?.newValue) {
    const s = mud.agTesteStatus.newValue
    msg('agMsg', s.texto, s.classe || 'muted')
    if (s.fim) carregarHistorico()
  }
  if (mud.agTesteHistorico) carregarHistorico()
  if (mud.agTesteServicos?.newValue) sugerirServicos(mud.agTesteServicos.newValue)
})

// ── Telefones de teste ─────────────────────────────────────────────────────
$('salvarTel').addEventListener('click', async () => {
  const linhas = $('telefones').value.split('\n').map((s) => s.trim()).filter(Boolean)
  const invalidos = linhas.filter((t) => !R.chaveTelefone(t))
  if (invalidos.length) { msg('telMsg', 'Sem DDD + número: ' + invalidos.join(', '), 'err'); return }
  await chrome.storage.local.set({ agTesteTelefones: linhas })
  msg('telMsg', `✓ ${linhas.length} telefone(s) de teste salvos.`, 'ok')
})

// ── Histórico ──────────────────────────────────────────────────────────────
function linhaHistorico(h) {
  const p = h.pedido || {}
  const quando = new Date(h.quando).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })
  const pedido = `${p.dia} ${p.hora} · ${p.barbeiro} · ${p.servico}${p.adicional ? ' + ' + p.adicional : ''} · ${p.nome} · ${p.telefone}`
  return `${quando} | ${h.resultado} | ${h.segundos}s\n  Pedido: ${pedido}`
    + (h.motivo ? `\n  Motivo: ${h.motivo}` : '')
    + (h.detalhes ? `\n  Detalhes: ${h.detalhes}` : '')
    + (h.painel ? `\n  No painel: ${h.painel}` : '')
    + `\n  Etapa: ${h.etapa} · clicou em Agendar: ${h.clicouAgendar ? 'sim' : 'não'}`
}

async function carregarHistorico() {
  const { agTesteHistorico = [] } = await chrome.storage.local.get('agTesteHistorico')
  const box = $('hist')
  box.innerHTML = ''
  if (!agTesteHistorico.length) { msg('histMsg', 'Nenhum teste ainda.'); return }
  msg('histMsg', `${agTesteHistorico.length} registro(s)`)
  for (const h of agTesteHistorico.slice(0, 20)) {
    const d = document.createElement('div')
    d.className = 'hist ' + (h.resultado === 'Agendado' ? 'ok' : (h.resultado === 'Não confirmado' || h.resultado === 'Confira os serviços') ? 'err' : 'item')
    d.style.whiteSpace = 'pre-wrap'
    d.textContent = linhaHistorico(h)
    box.appendChild(d)
  }
}

$('copiarHist').addEventListener('click', async () => {
  const { agTesteHistorico = [] } = await chrome.storage.local.get('agTesteHistorico')
  const texto = agTesteHistorico.map(linhaHistorico).join('\n\n') || 'Nenhum teste ainda.'
  try {
    await navigator.clipboard.writeText(texto)
    msg('histMsg', `✓ Copiado (${agTesteHistorico.length} registro(s)).`, 'ok')
  } catch {
    const caixa = $('histTexto'); caixa.value = texto; caixa.hidden = false; caixa.select()
    msg('histMsg', 'Não consegui copiar sozinho. Selecione o texto acima e copie.')
  }
})

// ── Diagnóstico ────────────────────────────────────────────────────────────
$('diag').addEventListener('click', async () => {
  msg('diagMsg', 'Lendo a estrutura da agenda…')
  try {
    const { aba, erro } = await abaDoPainel()
    if (erro) { msg('diagMsg', erro, 'err'); return }
    const texto = await chamar(aba.id, () => globalThis.BMTesteAgenda.diagnosticar())
    if (!texto) { msg('diagMsg', 'Não consegui ler a página.', 'err'); return }
    try {
      await navigator.clipboard.writeText(texto)
      msg('diagMsg', `✓ Diagnóstico copiado (${texto.length} caracteres).`, 'ok')
    } catch {
      const caixa = $('diagTexto'); caixa.value = texto; caixa.hidden = false; caixa.select()
      msg('diagMsg', 'Não consegui copiar sozinho. Selecione o texto acima e copie.')
    }
  } catch (e) {
    msg('diagMsg', 'Não consegui ler a página: ' + (e?.message || e), 'err')
  }
})

$('diagForm').addEventListener('click', async () => {
  msg('diagMsg', 'Abrindo o formulário no painel (fecha sem agendar)…')
  $('diagForm').disabled = true
  try {
    const { aba, erro } = await abaDoPainel()
    if (erro) { msg('diagMsg', erro, 'err'); return }
    const args = [$('agDia').value || null, $('agBarbeiro').value.trim() || null, $('agHora').value || null]
    const texto = await chamar(aba.id, (d, b, h) => globalThis.BMTesteAgenda.diagnosticarFormulario(d, b, h), args)
    if (!texto) { msg('diagMsg', 'Não consegui ler a página.', 'err'); return }
    const aviso = /ATENÇÃO/.test(texto) ? '\nATENÇÃO: feche o formulário à mão no painel, sem agendar.' : ''
    try {
      await navigator.clipboard.writeText(texto)
      msg('diagMsg', `✓ Diagnóstico do formulário copiado (${texto.length} caracteres).${aviso}`, aviso ? 'err' : 'ok')
    } catch {
      const caixa = $('diagTexto'); caixa.value = texto; caixa.hidden = false; caixa.select()
      msg('diagMsg', 'Não consegui copiar sozinho. Selecione o texto acima e copie.' + aviso)
    }
  } catch (e) {
    msg('diagMsg', 'Não consegui: ' + (e?.message || e), 'err')
  } finally {
    $('diagForm').disabled = false
  }
})

async function copiarDiag(botao, texto, rotulo) {
  if (!texto) { msg('diagMsg', 'Não consegui ler a página.', 'err'); return }
  const aviso = /ATENÇÃO/.test(texto) ? '\nATENÇÃO: feche a janela à mão no painel, sem editar nem excluir.' : ''
  try {
    await navigator.clipboard.writeText(texto)
    msg('diagMsg', `✓ ${rotulo} copiado (${texto.length} caracteres).${aviso}`, aviso ? 'err' : 'ok')
  } catch {
    const caixa = $('diagTexto'); caixa.value = texto; caixa.hidden = false; caixa.select()
    msg('diagMsg', 'Não consegui copiar sozinho. Selecione o texto acima e copie.' + aviso)
  }
}

$('diagContratos').addEventListener('click', async () => {
  msg('diagMsg', 'Lendo Assinatura > Contratos (só leitura)…')
  $('diagContratos').disabled = true
  try {
    const { aba, erro } = await abaDoPainel()
    if (erro) { msg('diagMsg', erro, 'err'); return }
    const texto = await chamar(aba.id, (t) => globalThis.FonteAgenda.diagnosticarContratos(t), [$('agTelefone').value.trim() || null])
    await copiarDiag($('diagContratos'), texto, 'Diagnóstico de contratos')
  } catch (e) {
    msg('diagMsg', 'Não consegui: ' + (e?.message || e), 'err')
  } finally { $('diagContratos').disabled = false }
})

$('diagAgendamento').addEventListener('click', async () => {
  msg('diagMsg', 'Abrindo o agendamento só pra ler (fecha sem mexer)…')
  $('diagAgendamento').disabled = true
  try {
    const { aba, erro } = await abaDoPainel()
    if (erro) { msg('diagMsg', erro, 'err'); return }
    const args = [$('agDia').value || null, $('agBarbeiro').value.trim() || null, $('agHora').value || null]
    const texto = await chamar(aba.id, async (d, b, h) => {
      if (globalThis.BMTesteAgenda.rodando()) return 'Há um teste rodando nesta aba. Espere ele terminar.'
      return globalThis.FonteAgenda.diagnosticarAgendamento(d, b, h)
    }, args)
    await copiarDiag($('diagAgendamento'), texto, 'Diagnóstico do agendamento')
  } catch (e) {
    msg('diagMsg', 'Não consegui: ' + (e?.message || e), 'err')
  } finally { $('diagAgendamento').disabled = false }
})

// ── Início ─────────────────────────────────────────────────────────────────
;(async () => {
  try {
    $('lerDia').value = hojeBR()
    $('agDia').value = hojeBR()
    const { agTesteTelefones = [], agTesteForm, agTesteUltimaAgenda, agTesteStatus, agTesteServicos = [] } =
      await chrome.storage.local.get(['agTesteTelefones', 'agTesteForm', 'agTesteUltimaAgenda', 'agTesteStatus', 'agTesteServicos'])
    sugerirServicos(agTesteServicos)
    $('telefones').value = agTesteTelefones.join('\n')
    if (agTesteForm) {
      for (const [k, id] of [['barbeiro', 'agBarbeiro'], ['servico', 'agServico'], ['adicional', 'agAdicional'], ['nome', 'agNome'], ['telefone', 'agTelefone']]) {
        if (agTesteForm[k]) $(id).value = agTesteForm[k]
      }
    }
    if (agTesteUltimaAgenda) sugerirBarbeiros(agTesteUltimaAgenda.barbeiros || [])
    if (agTesteStatus && !agTesteStatus.fim && Date.now() - agTesteStatus.quando < 3 * 60 * 1000) {
      msg('agMsg', agTesteStatus.texto, agTesteStatus.classe)
    }
    carregarHistorico()
    const { aba, erro } = await abaDoPainel()
    msg('aba', erro || `✓ Aba do painel: ${aba.title || aba.url}`, erro ? 'err' : 'ok')
  } catch (e) {
    msg('aba', 'A tela não carregou direito: ' + (e?.message || e), 'err')
  }
})()
