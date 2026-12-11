/* ============================================================================
 * PONTE — roda nas páginas do BarberMeta (content script).
 *
 * O BarberMeta não consegue falar direto com a extensão: para a página, ela
 * não existe. Esta ponte escuta duas mensagens da própria página e repassa:
 *
 *   { fonte:'barbermeta', tipo:'agenda-ping' }
 *     → responde { fonte:'bm-extensao', tipo:'agenda-pong', versao, temRelatorio }
 *       (é assim que o BarberMeta sabe que a extensão está instalada e se ela
 *       já aprendeu onde fica o relatório)
 *
 *   { fonte:'barbermeta', tipo:'agenda-atualizar', id, ciclo }
 *     → pede ao fundo para abrir o relatório, ler e devolver os números;
 *       responde { fonte:'bm-extensao', tipo:'agenda-resultado', id, ... }
 *
 * Não mexe no HTML da página: atributo a mais no <html> atrapalha o React.
 * ==========================================================================*/
;(() => {
  const versao = chrome.runtime.getManifest().version

  const responder = (dados) => window.postMessage({ fonte: 'bm-extensao', ...dados }, location.origin)

  window.addEventListener('message', (e) => {
    // Só a própria página do BarberMeta. Outra aba ou iframe não fala com a ponte.
    if (e.source !== window || e.origin !== location.origin) return
    const d = e.data
    if (!d || d.fonte !== 'barbermeta') return

    if (d.tipo === 'agenda-ping') {
      chrome.storage.local.get(['relatorioUrl'])
        .then(({ relatorioUrl }) => responder({ tipo: 'agenda-pong', versao, temRelatorio: Boolean(relatorioUrl) }))
        .catch(() => responder({ tipo: 'agenda-pong', versao, temRelatorio: false }))
      return
    }

    if (d.tipo === 'agenda-atualizar') {
      const id = d.id
      let resposta
      try {
        resposta = chrome.runtime.sendMessage({ tipo: 'atualizar', ciclo: d.ciclo || null })
      } catch (err) {
        // Extensão atualizada com a página aberta: o contexto antigo morreu.
        responder({ tipo: 'agenda-resultado', id, ok: false, motivo: 'recarregar', detalhe: String(err?.message || err) })
        return
      }
      resposta
        .then((r) => responder({ tipo: 'agenda-resultado', id, ...(r || { ok: false, motivo: 'sem_resposta' }) }))
        .catch((err) => responder({ tipo: 'agenda-resultado', id, ok: false, motivo: 'recarregar', detalhe: String(err?.message || err) }))
    }
  })
})()
