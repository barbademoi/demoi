/* ============================================================================
 * CONFERÊNCIA SEM DADOS DE CLIENTES
 *
 * Recebe o arquivo do "Ler tudo" (que tem nome e telefone dos clientes) e monta
 * outro, só com o que é preciso para conferir o Relatório do painel novo:
 *   - comandas finalizadas: número de lá, dia, hora, profissional, serviços,
 *     produtos, valores e formas de pagamento;
 *   - horários que já passaram e ficaram em aberto lá: dia, hora, profissional;
 *   - cobranças do clube: vencimento, dia do pagamento, valor e situação.
 * NÃO leva nome, telefone nem observação de cliente. Os campos são escolhidos um
 * a um (o que não está na lista não vai) e, antes de entregar, confere que nenhum
 * nome ou telefone do arquivo original aparece no texto; se aparecer, não gera.
 * Não lê nada do Agenda Serviço: só usa o arquivo já lido.
 * ==========================================================================*/
;(function () {
  const FORMATO_ORIGEM = 'demoi-agenda-servico-completo'
  const FORA = '(texto retirado)'
  const plano = (t) => String(t == null ? '' : t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
  const num = (v) => { const n = Number(v); return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0 }
  const dia = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? String(v) : null)
  const hora = (v) => (/^\d{2}:\d{2}$/.test(String(v || '')) ? String(v) : null)
  const reg = (v) => (/^\d{1,12}$/.test(String(v == null ? '' : v)) ? String(v) : null)
  const lista = (x) => (Array.isArray(x) ? x.filter((i) => i && typeof i === 'object') : [])

  /** Os nomes (com sobrenome) e os telefones de clientes que estão no arquivo original. */
  function pessoasDe(a) {
    const nomes = new Set(), fones = new Set()
    const clube = (a && a.clube) || {}
    const todos = [...lista(a && a.comandas), ...lista(a && a.agendamentos), ...lista(a && a.nao_finalizados)].map((x) => [x.cliente, x.telefone])
      .concat([...lista(clube.contratos), ...lista(clube.cobrancas)].map((x) => [x.nome, x.telefone]))
    for (const [n, t] of todos) {
      const p = plano(n)
      if (p.includes(' ') && p.length >= 5) nomes.add(p)
      const d = String(t || '').replace(/\D/g, '')
      if (d.length >= 8) fones.add(d.slice(-8))
    }
    return { nomes, fones }
  }

  /** Texto livre (nome de serviço, produto, plano, forma de pagamento): sai se tiver nome ou telefone de cliente. */
  function limpador(pessoas) {
    return (t) => {
      const s = String(t == null ? '' : t).replace(/\s+/g, ' ').trim().slice(0, 80)
      const p = ` ${plano(s)} `
      if (/\d{8,}/.test(s.replace(/[\s().+-]/g, ''))) return FORA
      for (const n of pessoas.nomes) if (p.includes(` ${n} `)) return FORA
      return s
    }
  }

  function montar(a) {
    if (!a || a.formato !== FORMATO_ORIGEM) throw new Error('A conferência precisa de uma leitura feita em "Ler tudo".')
    const pessoas = pessoasDe(a)
    const txt = limpador(pessoas)
    const prof = (v) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, 40)
    const clube = a.clube || {}
    const futuros = {}
    for (const x of lista(a.agendamentos)) {
      if (!dia(x.dia)) continue
      const d = (futuros[x.dia] = futuros[x.dia] || {}), p = prof(x.profissional)
      d[p] = (d[p] || 0) + 1
    }
    const c = {
      formato: 'demoi-conferencia', versao: 1,
      gerado_em: /^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/.test(String(a.gerado_em || '')) ? a.gerado_em : null,
      de: dia(a.de), ate: dia(a.ate), hoje: dia(a.hoje), completo: a.completo === true,
      dias: lista(a.dias).map((d) => ({ dia: dia(d.dia), fechado: !!d.fechado, nao_lido: !!d.erro })).filter((d) => d.dia),
      comandas: lista(a.comandas).map((x) => ({
        id: reg(x.id), dia: dia(x.dia), hora: hora(x.hora), ate: hora(x.ate), prof: prof(x.profissional), lida: x.lida === true,
        serv: lista(x.servicos).map((s) => [txt(s.nome), num(s.valor), num(s.desconto)]),
        prod: lista(x.produtos).map((p) => [txt(p.nome), Math.round(num(p.qtd)) || 1, num(p.valor), num(p.desconto)]),
        pag: lista(x.pagamentos).map((p) => [txt(p.forma), num(p.valor)]),
        total: num(x.total), sinal: num(x.sinal), assinaturas: Math.round(num(x.assinaturas)) || 0,
      })),
      nao_finalizados: lista(a.nao_finalizados).map((x) => ({ id: reg(x.id), dia: dia(x.dia), hora: hora(x.hora), prof: prof(x.profissional), serv: txt(x.servico_texto) })),
      marcados: futuros,
      clube: clube.lido ? {
        lido: true, so_cobrancas: !!clube.so_cobrancas,
        cobrancas: lista(clube.cobrancas).map((x) => ({
          id: reg(x.id), plano: txt(x.plano), venc: dia(x.vencimento), valor: num(x.valor), pago: x.pago === true, pago_em: dia(x.pago_em),
          vencida: x.vencida === true, excluida: x.excluida === true, recusada: x.recusada === true, online: x.online === true, pix: x.pix === true,
        })),
      } : { lido: false },
    }
    const texto = JSON.stringify(c)
    // última conferência: nenhum nome completo nem telefone de cliente pode estar no texto (os nomes dos
    // profissionais ficam: são os da equipe, e um deles pode ser cliente também)
    const profs = new Set(c.comandas.concat(c.nao_finalizados).map((x) => plano(x.prof)))
    const p = ` ${plano(texto)} `
    for (const n of pessoas.nomes) if (!profs.has(n) && p.includes(` ${n} `)) throw new Error('Achei um dado de cliente no resumo e não gerei o arquivo.')
    const corridos = texto.match(/\d{8,}/g) || []
    for (const d of corridos) if (d.length >= 10 && pessoas.fones.has(d.slice(-8))) throw new Error('Achei um telefone no resumo e não gerei o arquivo.')
    return texto
  }

  const nome = (a) => `conferencia-sem-nomes-${a.de}-a-${a.ate}.txt`
  const api = { montar, nome, pessoasDe }
  globalThis.BMConferencia = api
  if (typeof module !== 'undefined') module.exports = api
})()
