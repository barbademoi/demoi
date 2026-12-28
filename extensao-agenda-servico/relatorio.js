/* ============================================================================
 * TELA "Ler o Relatório" — aberta dentro do popup.
 * Acha a aba do painel que está no Relatório, liga nela a leitura
 * (agenda/relatorio.js) e mostra o andamento. Nunca abre outra aba.
 * ==========================================================================*/
const $ = (id) => document.getElementById(id)
const dizer = (id, texto, classe = 'muted') => { const el = $(id); el.textContent = texto; el.className = 'msg ' + classe }

async function abaDoRelatorio() {
  let abas = []
  try { abas = await chrome.tabs.query({ url: 'https://agendas.link/painel-adm/*' }) } catch { abas = [] }
  if (!abas.length) return { erro: 'Não achei o painel do Agenda Serviço aberto. Abra, entre com o seu login, vá em Relatório e volte aqui.' }
  if (abas.length > 1) return { erro: `Há ${abas.length} abas do painel abertas. Deixe só uma (duas abas causam "conexões diferentes").` }
  if (!/\/pages\/relatorio\//.test(abas[0].url || '')) return { erro: 'O painel está aberto em outra tela. Nessa mesma aba, clique em Relatório e volte aqui.' }
  return { aba: abas[0] }
}

async function atualizar() {
  const { aba, erro } = await abaDoRelatorio()
  dizer('aba', erro || 'Aba do Relatório encontrada.', erro ? 'err' : 'ok')
  $('comecar').disabled = !aba
  const { agRelStatus, agRelResultado } = await chrome.storage.local.get(['agRelStatus', 'agRelResultado'])
  if (agRelStatus && agRelStatus.texto) dizer('msg', agRelStatus.texto, agRelStatus.pronto ? 'ok' : agRelStatus.parou ? 'err' : 'muted')
  const tem = !!(agRelResultado && agRelResultado.formato === 'demoi-relatorio-agenda-servico')
  $('baixar').hidden = !tem
  $('apagar').hidden = !tem
}

$('comecar').addEventListener('click', async () => {
  $('comecar').disabled = true
  try {
    const { aba, erro } = await abaDoRelatorio()
    if (erro) { dizer('aba', erro, 'err'); return }
    await chrome.storage.local.remove('agRelStatus')
    await chrome.scripting.executeScript({ target: { tabId: aba.id }, files: ['agenda/relatorio.js'] })
    const [r] = await chrome.scripting.executeScript({ target: { tabId: aba.id }, func: () => globalThis.BMRelatorio.comecar() })
    if (!r || !r.result || !r.result.ok) { dizer('msg', (r && r.result && r.result.motivo) || 'Não consegui começar. Recarregue a aba do Relatório e tente de novo.', 'err'); return }
    dizer('msg', 'Leitura ligada. Agora clique nas abas Produtos, Assinaturas e Total na página do Relatório.', 'ok')
  } catch (e) {
    dizer('msg', 'Não consegui ler esta aba: ' + ((e && e.message) || e), 'err')
  } finally { $('comecar').disabled = false }
})

$('baixar').addEventListener('click', async () => {
  const { agRelResultado: x } = await chrome.storage.local.get('agRelResultado')
  if (!x) { dizer('msg', 'Não há arquivo guardado. Leia de novo.', 'err'); return }
  const url = URL.createObjectURL(new Blob([JSON.stringify(x)], { type: 'application/json' }))
  const a = document.createElement('a')
  a.href = url
  a.download = `relatorio-agenda-servico-${x.de}-a-${x.ate}.json`
  document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60000)
})

$('apagar').addEventListener('click', async () => {
  await chrome.storage.local.remove(['agRelResultado', 'agRelStatus'])
  dizer('msg', 'Arquivo apagado da extensão.')
  atualizar()
})

chrome.storage.onChanged.addListener(() => { atualizar() })
atualizar()
