/* ============================================================================
 * TELA "Mapear as telas do Agenda Serviço" — aberta dentro do popup.
 *
 * Liga e desliga o mapa (mapa-hook.js) na aba do painel que já está aberta e
 * baixa o resultado. O mapa tem só o formato das informações (campos e tipos),
 * sem dados de clientes. Nunca abre outra aba e não pede nada ao servidor.
 * ==========================================================================*/
const $ = (id) => document.getElementById(id)
const LIGADO = '__demoi_mapa_ligado'
const DADOS = '__demoi_mapa_dados'
const msg = (texto, classe = 'muted') => { const el = $('msg'); el.textContent = texto; el.className = 'msg ' + classe }

// Aba do painel: a que já está aberta, em qualquer tela dele. Nunca abre outra.
async function abaDoPainel() {
  let abas = []
  try { abas = await chrome.tabs.query({ url: 'https://agendas.link/painel-adm/*' }) } catch { abas = [] }
  if (abas.length === 0) return { erro: 'Não achei a aba do Agenda Serviço. Abra o painel (agendas.link/painel-adm), logado, e volte aqui.' }
  if (abas.length > 1) return { erro: `Há ${abas.length} abas do Agenda Serviço abertas. Deixe só uma (duas abas causam "conexões diferentes").` }
  return { aba: abas[0] }
}
const naAba = async (tabId, func, args = []) => {
  const [r] = await chrome.scripting.executeScript({ target: { tabId }, world: 'MAIN', func, args })
  return r?.result
}

async function estado() {
  const { aba, erro } = await abaDoPainel()
  const el = $('aba')
  if (erro) {
    el.textContent = erro; el.className = 'msg err'
    for (const b of ['ligar', 'baixar', 'ver', 'desligar']) $(b).disabled = true
    return null
  }
  el.textContent = 'Aba do Agenda Serviço encontrada.'; el.className = 'msg ok'
  let s = null
  try {
    s = await naAba(aba.id, (LIG, DAD) => {
      const ligado = localStorage.getItem(LIG) === '1'
      let chamadas = 0, telas = 0, cheio = false
      try { const m = JSON.parse(localStorage.getItem(DAD) || 'null'); if (m) { chamadas = Object.keys(m.chamadas || {}).length; telas = Object.keys(m.telas || {}).length; cheio = !!m.cheio } } catch { /* sem mapa */ }
      if (window.__demoiMapaFn) { const r = window.__demoiMapaFn.resumo(); chamadas = Math.max(chamadas, r.chamadas); telas = Math.max(telas, r.telas); cheio = cheio || r.cheio }
      return { ligado, chamadas, telas, cheio, instalado: !!window.__demoiMapaFn }
    }, [LIGADO, DADOS])
  } catch { s = null }
  if (!s) { $('estado').textContent = 'Não consegui falar com a aba. Recarregue a página do Agenda Serviço e tente de novo.'; $('estado').className = 'msg err'; return null }
  $('ligar').disabled = s.ligado
  $('ligar').textContent = s.ligado ? 'Mapa ligado' : 'Ligar o mapa'
  for (const b of ['baixar', 'ver', 'desligar']) $(b).disabled = !s.ligado && !s.chamadas && !s.telas
  $('estado').textContent = s.ligado
    ? `Ligado. Já anotou ${s.chamadas} tipo(s) de informação e ${s.telas} tela(s).` + (s.cheio ? '\nO mapa encheu: baixe e mande assim mesmo.' : '')
    : 'Desligado.'
  $('estado').className = 'msg ' + (s.ligado ? 'ok' : 'muted')
  return { aba, s }
}

$('ligar').addEventListener('click', async () => {
  const { aba, erro } = await abaDoPainel()
  if (erro) { msg(erro, 'err'); return }
  try {
    await naAba(aba.id, (LIG) => { localStorage.setItem(LIG, '1') }, [LIGADO])
    // instala já nesta página; nas próximas telas do painel ele entra sozinho
    await chrome.scripting.executeScript({ target: { tabId: aba.id }, world: 'MAIN', files: ['mapa-hook.js'] })
    msg('Mapa ligado. Agora faça o passo 2 no Agenda Serviço e depois volte aqui.', 'ok')
  } catch (e) { msg('Não consegui ligar: ' + (e?.message || e), 'err') }
  await estado()
})

async function lerMapa() {
  const { aba, erro } = await abaDoPainel()
  if (erro) { msg(erro, 'err'); return null }
  try {
    const t = await naAba(aba.id, () => (window.__demoiMapaFn ? window.__demoiMapaFn.texto() : null))
    if (!t) { msg('O mapa está desligado nesta página. Ligue o mapa e navegue de novo.', 'err'); return null }
    return t
  } catch (e) { msg('Não consegui ler o mapa: ' + (e?.message || e), 'err'); return null }
}

$('ver').addEventListener('click', async () => {
  const t = await lerMapa()
  if (!t) return
  $('texto').hidden = false
  $('texto').value = t
  msg(`${t.length} caracteres. Confira: não deve aparecer nome nem telefone de cliente.`)
})

$('baixar').addEventListener('click', async () => {
  const t = await lerMapa()
  if (!t) return
  const url = URL.createObjectURL(new Blob([t], { type: 'text/plain;charset=utf-8' }))
  const a = document.createElement('a')
  const d = new Date()
  const z = (n) => String(n).padStart(2, '0')
  a.href = url
  a.download = `mapa-agenda-servico-${d.getFullYear()}${z(d.getMonth() + 1)}${z(d.getDate())}-${z(d.getHours())}${z(d.getMinutes())}.txt`
  document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60000)
  msg('Mapa baixado. Anexe o arquivo na conversa com o Claude e depois toque em "Desligar e apagar o mapa".', 'ok')
})

$('desligar').addEventListener('click', async () => {
  const { aba, erro } = await abaDoPainel()
  if (erro) { msg(erro, 'err'); return }
  try {
    await naAba(aba.id, (LIG, DAD) => {
      localStorage.removeItem(LIG); localStorage.removeItem(DAD)
      if (window.__demoiMapaFn && window.__demoiMapaFn.limpar) window.__demoiMapaFn.limpar()
    }, [LIGADO, DADOS])
    $('texto').hidden = true
    msg('Mapa desligado e apagado do navegador. O arquivo que você baixou continua na pasta de downloads.')
  } catch (e) { msg('Não consegui desligar: ' + (e?.message || e), 'err') }
  await estado()
})

estado()
setInterval(estado, 3000)
