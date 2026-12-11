/* ============================================================================
 * FUNDO (service worker) — o "Atualizar do Agenda Serviço" pedido pelo
 * BarberMeta.
 *
 * Fluxo:
 *  1. A página do BarberMeta pede pela ponte (ponte.js).
 *  2. Aqui abrimos, numa aba em segundo plano, o endereço do relatório que a
 *     extensão aprendeu na primeira vez que o dono usou o ícone no relatório.
 *  3. O extrator roda dentro dessa aba, com o login que o dono já tem no
 *     Agenda Serviço neste navegador. Nenhuma senha passa por aqui.
 *  4. Os números voltam para a página do BarberMeta, que mostra para o dono
 *     conferir antes de salvar. A extensão não grava nada sozinha por este
 *     caminho.
 *
 * Se o Agenda Serviço pedir login, ou o relatório não aparecer, a aba fica
 * aberta na frente para o dono resolver, e o BarberMeta explica o que fazer.
 * ==========================================================================*/
importScripts('extrator.js')

const ESPERA_MAX_MS = 40000
const INTERVALO_MS = 1500

const dormir = (ms) => new Promise((r) => setTimeout(r, ms))

chrome.runtime.onMessage.addListener((msg, remetente, responder) => {
  if (msg?.tipo !== 'atualizar') return false
  // Só atende páginas do BarberMeta (a ponte só roda lá, mas conferir não custa).
  let origem = remetente.origin || ''
  if (!origem && remetente.url) { try { origem = new URL(remetente.url).origin } catch { /* fica vazio */ } }
  if (!/^https:\/\/([a-z0-9-]+\.)*barbermeta\.com\.br$/i.test(origem)) {
    responder({ ok: false, motivo: 'origem' })
    return false
  }
  atualizar(msg.ciclo).then(responder, (e) => responder({ ok: false, motivo: 'erro', detalhe: String(e?.message || e) }))
  return true // resposta assíncrona
})

async function atualizar(ciclo) {
  const { relatorioUrl } = await chrome.storage.local.get(['relatorioUrl'])
  if (!relatorioUrl) return { ok: false, motivo: 'sem_relatorio' }

  const endereco = ajustarPeriodo(relatorioUrl, ciclo)
  const aba = await chrome.tabs.create({ url: endereco, active: false })
  let deixarAberta = false
  let melhor = null
  let anterior = null

  try {
    const inicio = Date.now()
    while (Date.now() - inicio < ESPERA_MAX_MS) {
      await dormir(INTERVALO_MS)
      const t = await chrome.tabs.get(aba.id).catch(() => null)
      if (!t) return { ok: false, motivo: 'aba_fechada' }
      if (t.status !== 'complete') continue

      let pagina
      try {
        const [inj] = await chrome.scripting.executeScript({ target: { tabId: aba.id }, func: lerEstadoDaPagina })
        pagina = inj?.result
      } catch {
        // Ainda carregando, ou saiu do agendas.link (redirecionou para outro
        // lugar). Tenta de novo até o prazo.
        continue
      }
      if (pagina?.pedeLogin) {
        deixarAberta = true
        await chrome.tabs.update(aba.id, { active: true }).catch(() => {})
        return { ok: false, motivo: 'login' }
      }

      let leitura
      try {
        const [inj] = await chrome.scripting.executeScript({ target: { tabId: aba.id }, func: extrairAgendaServico })
        leitura = inj?.result
      } catch {
        continue
      }
      if (leitura?.ok && Array.isArray(leitura.barbeiros) && leitura.barbeiros.length > 0) {
        melhor = { ok: true, dados: leitura, periodo: pagina?.periodo || null }
        // A tabela por barbeiro chega depois dos cards (montada por
        // JavaScript). Só devolve quando ela já apareceu e a leitura parou de
        // mudar entre duas voltas: ler cedo traria só a comissão dos cards.
        const assinatura = JSON.stringify(leitura.barbeiros)
        const temDetalhe = leitura.barbeiros.some((b) => (b.servicos || 0) + (b.faturamento || 0) > 0)
        if (temDetalhe && assinatura === anterior) return melhor
        anterior = assinatura
      }
    }

    // Prazo acabou mas algo foi lido: devolve para o dono conferir.
    if (melhor) return melhor
    deixarAberta = true
    await chrome.tabs.update(aba.id, { active: true }).catch(() => {})
    return { ok: false, motivo: 'nao_achou' }
  } finally {
    if (!deixarAberta) chrome.tabs.remove(aba.id).catch(() => {})
  }
}

/**
 * Se o endereço guardado tiver exatamente duas datas (início e fim do
 * período), troca pelas do mês atual do BarberMeta. Sem isso, um endereço
 * aprendido em novembro traria novembro de novo em dezembro.
 * Com uma data só, ou nenhuma, não mexe: a página usa o período dela, e o
 * BarberMeta mostra o período lido para o dono conferir.
 */
function ajustarPeriodo(url, ciclo) {
  if (!ciclo?.inicioIso || !ciclo?.ateIso) return url
  const corte = url.indexOf('?')
  if (corte < 0) return url
  const base = url.slice(0, corte)
  const resto = url.slice(corte)
  const DATA = /(\d{4})-(\d{2})-(\d{2})|(\d{2})(\/|%2F)(\d{2})(\/|%2F)(\d{4})/gi
  const achadas = resto.match(DATA) || []
  if (achadas.length !== 2) return url
  const novas = [ciclo.inicioIso, ciclo.ateIso]
  let i = 0
  const trocado = resto.replace(DATA, (m, a, mes, dia, d2, s1, m2, s2, a2) => {
    const [ano, mm, dd] = novas[i++].split('-')
    if (a) return `${ano}-${mm}-${dd}`
    return `${dd}${s1}${mm}${s2}${ano}`
  })
  return base + trocado
}

/** Roda dentro da aba do Agenda Serviço: tela de login? qual período aparece? */
function lerEstadoDaPagina() {
  const pedeLogin = Boolean(document.querySelector('input[type="password"]'))
  const paraIso = (t) => {
    const br = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(t)
    if (br) return `${br[3]}-${br[2]}-${br[1]}`
    return /^\d{4}-\d{2}-\d{2}$/.test(t) ? t : null
  }
  const datas = []
  for (const el of Array.from(document.querySelectorAll('input'))) {
    const iso = paraIso(String(el.value || '').trim())
    if (iso) datas.push(iso)
  }
  let periodo = null
  if (datas.length >= 2) {
    const ordenadas = [...datas].sort()
    periodo = { inicio: ordenadas[0], fim: ordenadas[ordenadas.length - 1] }
  } else {
    const m = /(\d{2}\/\d{2}\/\d{4})\s*(?:a|até|ate|-|–)\s*(\d{2}\/\d{2}\/\d{4})/i.exec(document.body?.innerText || '')
    if (m) periodo = { inicio: paraIso(m[1]), fim: paraIso(m[2]) }
  }
  return { pedeLogin, periodo }
}
