// "Mapa das telas" da extensão (mapa-hook.js) numa página DE MENTIRA com endereços iguais aos do
// painel do Agenda Serviço. Nada sai para a internet: tudo é atendido pelo teste.
// Confere que o mapa: (1) guarda só o formato, nunca nome, telefone, documento ou observação;
// (2) não pede nada ao servidor por conta própria; (3) não atrapalha as chamadas do painel;
// (4) desligado, não instala nada.
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const EXT = path.join(__dirname, '..', '..', 'extensao-agenda-servico');
const HOOK = fs.readFileSync(path.join(EXT, 'mapa-hook.js'), 'utf8');
const BASE = 'https://agendas.link';
const AGENDA = BASE + '/painel-adm/public/pages/agenda/agenda.php';
const ASSIN = BASE + '/painel-adm/public/pages/assinatura/assinatura.php';
const R = [];
const chk = (nome, cond, info) => R.push([cond ? 'ok' : 'FALHA', nome, cond ? '' : JSON.stringify(info)]);

// Dados de mentira. Tudo o que é "de pessoa" tem que sumir do mapa.
const PESSOAIS = ['Fulano', 'Beltrana', 'Sicrano', '90000', '0932', '123.456', '789-09', 'gosta de caf', 'fulano@', 'Saulo', 'REUNIAO', '4111', 'Rua das'];
const linha = (cls, acao, extra, celulas) => `<tr class="${cls} transition-all!" ${extra || ''} onclick="toggleModalAgendar(this, '20', '09:00:10', '2030-03-04', '${acao}'${acao === 'agendar' ? '' : ", '9001'"})">`
  + `<th scope="row">09:00</th>${(celulas || []).map((c) => `<td>${c}</td>`).join('')}</tr>`;
const GRADE = `<div class="nameEmployee">Saulo</div><table class="table"><thead><tr><th>Hora</th><th>Cliente</th><th>Serviço</th><th>Valor</th></tr></thead><tbody>`
  + linha('', 'agendar') + linha('', 'agendar') + linha('', 'agendar')
  + linha('agendado', 'agendado', '', ['Fulano Um (11)90000-0932', '-CORTE DE CABELO', 'R$ 40,00 R$ 40,00'])
  + linha('agendado', 'agendado', '', ['Beltrana Dois (11)90000-0933', 'CABELO CLUBE', 'R$ 0,00 R$ 0,00'])
  + linha('finalizado', 'finalizado', 'data-pago="1" data-cliente="Sicrano Tres"', ['Sicrano Tres (11)90000-0934', '2 serviços', 'R$ 55,00 R$ 55,00 <input class="numberComanda" value="12">'])
  + `<tr class="blocked" data-idbloqueio="501" onclick="toggleModalAgendar(this, '20', '12:00:10', '2030-03-04', 'desbloqueio', '501', '12:00', '14:00', 'Saulo', 'REUNIAO')"><th scope="row">12:00</th><td>REUNIAO</td></tr>`
  + `</tbody></table>`;
const PAGINA = (titulo, corpo) => `<!doctype html><html><head><meta charset="utf-8"><title>${titulo}</title></head><body>${corpo}</body></html>`;
const PAG_AGENDA = PAGINA('AGENDA SERVIÇO', `<input type="date" id="selectDate" value="2030-03-04">
  <select id="formaPg" name="forma"><option>Dinheiro</option><option>Pix</option><option>Cartão Crédito</option></select>
  <select id="selCliente" name="cliente"><option>Fulano Um</option><option>Beltrana Dois</option></select>
  <select id="quem"><option>Sicrano Tres</option><option>Fulano Um</option></select>
  ${GRADE}
  <div class="modal fade" id="modalAgendar"><label>Nome</label><input name="cliente" id="cliente-agenda" value="Fulano Um">
    <label>Telefone</label><input name="telefone" value="(11)90000-0932"><label>Fulano Um</label>
    <button class="btn" onclick="finalizarComanda(this, '9001', 'Fulano Um')">Finalizar</button></div>`);
const PAG_ASSIN = PAGINA('Assinatura', `<ul class="nav nav-tabs"><li><a class="nav-link active">Contratos</a></li><li><a class="nav-link">Vendas</a></li></ul>
  <table><thead><tr><th>Cliente</th><th>Plano</th><th>Status</th></tr></thead><tbody>
  <tr data-status="1" data-excluido="0"><td>Fulano Um</td><td>CABELO CLUBE</td><td>Ativo</td></tr>
  <tr data-status="0" data-excluido="1"><td>Beltrana Dois</td><td>BARBA CLUBE</td><td>Cancelado</td></tr></tbody></table>`);

const vendas = () => Array.from({ length: 30 }, (_, i) => ({
  id_venda_assinatura_pacote: String(700 + i), nome_cliente: ['Fulano Um', 'Beltrana Dois', 'Sicrano Tres'][i % 3] + ' ' + i,
  telefone: `(11)90000-09${String(40 + i).padStart(2, '0')}`, tipo: '1', status: i === 7 ? '0' : '1', dia_vencimento: String(1 + (i % 28)),
  valor: i % 2 ? '79' : '129', forma_pagamento: i % 3 === 0 ? '0' : '1', pago: i % 4 === 0 ? '0' : '1',
  nome_assinatura: i % 2 ? 'CABELO CLUBE' : 'CABELO + BARBA CLUBE', excluido: i === 7 ? '1' : '0', status_pagamento: i === 8 ? 'Cobrança recusada' : null,
  data_vencimento: '2030-03-' + String(1 + (i % 28)).padStart(2, '0'), link: 'https://exemplo.invalid/p/' + i, cartao: i % 5 ? null : '4111',
  assinante: ['Fulano Um', 'Beltrana Dois'][i % 2], recebido: i % 4 === 0 ? 0 : 1, vencido: 0,
}));
const RESPOSTAS = {
  'POST /painel-adm/app/ajax/getDadosAgenda.ajax.php': () => ({
    id_agendamento_cliente: '9001', numero_comanda: '12', descricao: null, data_agendamento: '2030-03-04', pix_pago: '0', confirmado: '1',
    id_cliente: '55', id_funcionario: '20', nome_cliente: 'Fulano Um', telefone: '(11)90000-0932', horario_inicio: '09:00:00', horario_fim: '09:45:00',
    id_servico: '110', nome_servico: '-CORTE DE CABELO', valor_servico: '40', valor_servico_feito: '40', desconto: '0', nome: 'Saulo', forma: 'Pix',
    descricao_cliente: 'gosta de café', CPF: '123.456.789-09', email: 'fulano@exemplo.invalid', endereco: 'Rua das Flores, 10', tipo_agendamento: '1', total: 40,
  }),
  'POST /painel-adm/public/pages/ajax/agenda/getComanda.ajax.php': () => ({
    error: 'false', text: 'Dados retornados com sucesso', data: [{
      origem: 'Origem: link principal', horario_inicio: '09:00', nome_cliente: 'Fulano Um', telefone: '(11)90000-0932', assinante: 1,
      dados_assinatura_pacote: [{ nome: 'CABELO CLUBE', metodo_pagamento: '2', cobrancas: [{ valor: '79', pago: '1', vencido: false, data_vencimento: '04/03' }] }],
      comanda: [{ id: '1', nome: '-CORTE DE CABELO', valor: 40, tipo: 'servico' }, { id: '2', nome: 'Pomada', valor: 35, tipo: 'produto' }],
    }],
  }),
  'POST /painel-adm/public/pages/ajax/assinatura_pacote/vendas.ajax.php': () => ({ error: false, data: vendas(), text: 'ok' }),
  'GET /painel-adm/public/pages/ajax/assinatura_pacote/contratos.ajax.php': () => ({ error: false, data: [
    { id_venda_assinatura_pacote: '700', nome_cliente: 'Fulano Um', telefone: '(11)90000-0932', status: '1', excluido: '0', nome_plano: 'CABELO CLUBE', cartao: null },
    { id_venda_assinatura_pacote: '701', nome_cliente: 'Beltrana Dois', telefone: '(11)90000-0933', status: '0', excluido: '1', nome_plano: 'BARBA CLUBE', cartao: '4111' }] }),
  'POST /painel-adm/public/pages/agenda/ajax/loads/adicionarAgendas.ajax.php': () => ({ 20: GRADE }),
  'POST /painel-adm/public/pages/template/ajax/getNotificacoes.ajax.php': () => ({ n: 3, nome_cliente: 'Fulano Um' }),
  'POST /painel-adm/public/pages/clientes/ajax/buscar.ajax.php': () => ({ lista: ['Fulano Um', 'Beltrana Dois'], tipo: 'resumo' }),
  'POST /painel-adm/x/json.ajax.php': () => ({ status: 'aberto', nome_cliente: 'Sicrano Tres' }),
  'GET /outra/coisa.php': () => ({ nome_cliente: 'Fulano Um' }),
  'GET /painel-adm/x/porchave.ajax.php': () => ({ ok: 1, 'Fulano Um': 5, '(11)90000-0932': { status: 'ativo' },
    clientes: Object.fromEntries(Array.from({ length: 14 }, (_, i) => ['Beltrana Dois ' + i, { status: i % 2 ? 'ativo' : 'parado', telefone: '(11)90000-0932' }])) }),
};

(async () => {
  const browser = await chromium.launch();
  try {
    const pedidos = [];
    let varia = 0;
    const novo = async (ligado) => {
      const ctx = await browser.newContext();
      await ctx.route(BASE + '/**', async (rota) => {
        const req = rota.request();
        const u = new URL(req.url());
        const chave = `${req.method()} ${u.pathname}`;
        if (req.resourceType() !== 'document') pedidos.push(chave);
        if (u.pathname.endsWith('/agenda.php')) return rota.fulfill({ contentType: 'text/html; charset=utf-8', body: PAG_AGENDA });
        if (u.pathname.endsWith('/assinatura.php')) return rota.fulfill({ contentType: 'text/html; charset=utf-8', body: PAG_ASSIN });
        if (u.pathname.endsWith('/falha.ajax.php')) return rota.fulfill({ status: 500, contentType: 'text/html', body: 'erro interno do servidor' });
        if (u.pathname.endsWith('/html.ajax.php')) return rota.fulfill({ contentType: 'text/html', body: GRADE });
        if (u.pathname.endsWith('/arquivo.ajax.php')) return rota.fulfill({ contentType: 'application/pdf', body: Buffer.from('%PDF-1.4 Fulano Um') });
        if (u.pathname.endsWith('/varia.ajax.php')) { varia++; return rota.fulfill({ contentType: 'text/html', body: JSON.stringify({ ['campo' + varia]: 1, status: 'x' + varia }) }); }
        const f = RESPOSTAS[chave];
        if (!f) return rota.fulfill({ status: 404, body: 'nada' });
        return rota.fulfill({ contentType: 'text/html; charset=UTF-8', body: JSON.stringify(f()) });
      });
      if (ligado) await ctx.addInitScript("try { localStorage.setItem('__demoi_mapa_ligado', '1') } catch (e) {}");
      await ctx.addInitScript({ content: HOOK });   // a extensão injeta este arquivo em toda tela do painel
      const pg = await ctx.newPage();
      const erros = [];
      pg.on('pageerror', (e) => erros.push(String(e)));
      return { ctx, pg, erros };
    };
    // chamadas iguais às do painel (jQuery usa XMLHttpRequest com corpo "a=b&c=d")
    const chamar = (pg, lista) => pg.evaluate(async (lst) => {
      const xhr = (metodo, url, corpo, tipoResp) => new Promise((ok) => {
        const x = new XMLHttpRequest();
        x.open(metodo, url);
        if (tipoResp) x.responseType = tipoResp;
        if (typeof corpo === 'string') x.setRequestHeader('Content-Type', 'application/x-www-form-urlencoded; charset=UTF-8');
        x.onloadend = () => ok({ status: x.status, corpo: tipoResp === 'json' ? JSON.stringify(x.response) : tipoResp === 'blob' ? 'blob:' + (x.response && x.response.size) : x.responseText });
        x.send(corpo === undefined ? null : corpo);
      });
      const saida = [];
      for (const c of lst) {
        if (c.via === 'fetch') {
          let corpo = c.corpo;
          if (c.form) { corpo = new FormData(); for (const [k, v] of Object.entries(c.form)) corpo.append(k, v); }
          const r = await fetch(c.url, { method: c.metodo, body: corpo });
          saida.push({ status: r.status, corpo: await r.text() });
        } else saida.push(await xhr(c.metodo, c.url, c.corpo, c.tipoResp));
      }
      return saida;
    }, lista);
    const P = '/painel-adm/public/pages';

    // ───────────────────────────── 1. ligado
    const a = await novo(true);
    await a.pg.goto(AGENDA);
    await a.pg.evaluate(() => { document.getElementById('modalAgendar').classList.add('show') });
    const antes = pedidos.length;
    const r1 = await chamar(a.pg, [
      { metodo: 'POST', url: '/painel-adm/app/ajax/getDadosAgenda.ajax.php', corpo: 'id=9001' },
      { metodo: 'POST', url: '/painel-adm/app/ajax/getDadosAgenda.ajax.php', corpo: 'id=9002' },
      { metodo: 'POST', url: P + '/ajax/agenda/getComanda.ajax.php', corpo: 'id_agendamento=9001&data=2030-03-04' },
      { metodo: 'POST', url: P + '/ajax/assinatura_pacote/vendas.ajax.php', corpo: 'data_inicial=2030-03-01&data_final=2030-03-31&cliente=Fulano+Um&tipo=resumo' },
      { via: 'fetch', metodo: 'GET', url: P + '/ajax/assinatura_pacote/contratos.ajax.php' },
      { metodo: 'POST', url: P + '/agenda/ajax/loads/adicionarAgendas.ajax.php?ids=20,19&data=2030-03-04&type=1' },
      { metodo: 'POST', url: P + '/template/ajax/getNotificacoes.ajax.php', corpo: 'x=1' },
      { via: 'fetch', metodo: 'POST', url: P + '/clientes/ajax/buscar.ajax.php', form: { cliente: 'Fulano Um', tipo: 'resumo' } },
      { metodo: 'POST', url: '/painel-adm/x/json.ajax.php', corpo: '{"cliente":"Fulano Um","status":"aberto"}', tipoResp: 'json' },
      { metodo: 'GET', url: '/painel-adm/x/arquivo.ajax.php', tipoResp: 'blob' },
      { metodo: 'GET', url: P + '/relatorio/falha.ajax.php?mes=2030-03' },
      { metodo: 'GET', url: '/painel-adm/x/html.ajax.php' },
      { metodo: 'GET', url: '/outra/coisa.php' },
      { metodo: 'GET', url: '/painel-adm/x/porchave.ajax.php' },
      ...Array.from({ length: 8 }, () => ({ metodo: 'GET', url: '/painel-adm/x/varia.ajax.php' })),
    ]);
    const feitos = pedidos.length - antes;
    chk('o painel recebe as respostas inteiras, como sem o mapa', r1.length === 22 && JSON.parse(r1[0].corpo).nome_cliente === 'Fulano Um'
      && JSON.parse(r1[3].corpo).data.length === 30 && JSON.parse(r1[4].corpo).data.length === 2 && JSON.parse(r1[7].corpo).tipo === 'resumo'
      && JSON.parse(r1[8].corpo).status === 'aberto' && /^blob:\d+/.test(r1[9].corpo) && r1[10].status === 500 && r1[10].corpo === 'erro interno do servidor'
      && r1[11].corpo.includes('nameEmployee') && a.erros.length === 0, { erros: a.erros, r: r1.map((x) => x.status) });
    chk('o mapa não pede nada por conta própria (22 pedidos do painel, 22 no servidor)', feitos === 22, feitos);
    await a.pg.waitForTimeout(1900);   // dá tempo de anotar a tela
    const texto = await a.pg.evaluate(() => window.__demoiMapaFn.texto());
    const guardado = await a.pg.evaluate(() => localStorage.getItem('__demoi_mapa_dados') || '');
    const vaza = (t) => PESSOAIS.filter((p) => t.includes(p));
    chk('nenhum nome, telefone, documento, e-mail, endereço, observação ou cartão no mapa', vaza(texto).length === 0 && vaza(guardado).length === 0 && guardado.length > 500,
      { texto: vaza(texto), guardado: vaza(guardado), tam: guardado.length });
    const bloco = (chave) => { const i = texto.indexOf(chave + '   ('); if (i < 0) return ''; const j = texto.indexOf('\n──', i); const k = texto.indexOf('\n══', i); const f = [j, k].filter((x) => x > 0).sort((x, y) => x - y)[0]; return texto.slice(i, f || undefined); };
    const dA = bloco('POST /painel-adm/app/ajax/getDadosAgenda.ajax.php');
    chk('comanda: campos com o tipo do valor e as categorias (forma, confirmado, serviço)', /\(2 vezes\)/.test(dA) && /envia: id=<int txt>/.test(dA)
      && /nome_cliente: <texto 9>\n/.test(dA) && /telefone: <tel>\n/.test(dA) && /forma: <texto 3>  = 'Pix'/.test(dA) && /confirmado: <int txt>  = '1'/.test(dA)
      && /nome_servico: <texto 16>  = '-CORTE DE CABELO'/.test(dA) && /valor_servico_feito: <int txt>  = '40'\n/.test(dA) && /descricao_cliente: <texto 13>\n/.test(dA) && /email: <texto 22>\n/.test(dA) && /descricao: null/.test(dA)
      && /nome: <texto 5>\n/.test(dA) && /CPF: <texto 14>\n/.test(dA) && /tipo_agendamento: <int txt>  = '1'/.test(dA) && (dA.match(/formato \d+:/g) || []).length === 1, dA);
    const dC = bloco('POST /painel-adm/public/pages/ajax/agenda/getComanda.ajax.php');
    chk('comanda: listas dentro de listas (itens, assinatura e cobranças)', /envia: id_agendamento=<int txt>, data=<data aaaa-mm-dd>/.test(dC)
      && /data: lista\[1\]/.test(dC) && /origem: <texto 22>×1  valores: 'Origem: link principal'×1/.test(dC) && /comanda: lista \(em 1 de 1 itens\)/.test(dC)
      && /tipo: <texto 7>×1, <texto 7>×1|tipo: <texto 7>×2  valores: 'servico'×1, 'produto'×1/.test(dC) && /cobrancas: lista/.test(dC)
      && /pago: <int txt>×1  valores: '1'×1/.test(dC) && /assinante: num×1  valores: '1'×1/.test(dC) && !/Pomada/.test(dC), dC);
    const dV = bloco('POST /painel-adm/public/pages/ajax/assinatura_pacote/vendas.ajax.php');
    chk('cobranças do clube: categorias, quantidades e como aparecem juntas', /data: lista\[30\]/.test(dV)
      && /envia: data_inicial=<data aaaa-mm-dd>, data_final=<data aaaa-mm-dd>, cliente=<texto 9>, tipo=resumo/.test(dV)
      && /pago: <int txt>×30  valores: '1'×22, '0'×8/.test(dV) && /forma_pagamento: <int txt>×30  valores: '1'×20, '0'×10/.test(dV)
      && /status_pagamento: null×29, <texto 17>×1  valores: 'Cobrança recusada'×1/.test(dV) && /nome_assinatura: .*valores: 'CABELO \+ BARBA CLUBE'×15, 'CABELO CLUBE'×15/.test(dV)
      && /cartao: null×24, <int txt>×6\n/.test(dV) && /assinante: <texto 9>×15, <texto 13>×15\n/.test(dV) && /link: <texto \d+>×\d+/.test(dV)
      && /juntos:\n\s+×\d+  /.test(dV) && /pago=1/.test(dV) && /status_pagamento=∅/.test(dV), dV);
    const dG = bloco('POST /painel-adm/public/pages/agenda/ajax/loads/adicionarAgendas.ajax.php');
    chk('grade do dia: formas de linha com a ação (agendar, agendado, finalizado, bloqueio) e sem textos', /na URL: ids=<decimal txt>, data=<data aaaa-mm-dd>, type=1/.test(dG)
      && /x3 tr\.transition-all! onclick=toggleModalAgendar\(this, <int txt>, <hora>, <data aaaa-mm-dd>, agendar\)/.test(dG)
      && /x2 tr\.agendado\.transition-all! onclick=toggleModalAgendar\(this, <int txt>, <hora>, <data aaaa-mm-dd>, agendado, <int txt>\)/.test(dG)
      && /tr\.finalizado\.transition-all! data-pago=1 data-cliente=<texto 12> onclick=toggleModalAgendar\(this, <int txt>, <hora>, <data aaaa-mm-dd>, finalizado, <int txt>\)/.test(dG)
      && /tr\.blocked data-idbloqueio=<int txt> onclick=toggleModalAgendar\(this, <int txt>, <hora>, <data aaaa-mm-dd>, desbloqueio, <int txt>, <hora>, <hora>, <texto 5>, <texto 7>\)/.test(dG)
      && /th "Cliente"/.test(dG) && /input\.numberComanda/.test(dG), dG);
    chk('contratos (fetch), resposta em JSON pronto, HTML puro e erro 500 entram; avisos, arquivo e endereço de fora não',
      /status: <int txt>×2  valores: '1'×1, '0'×1/.test(bloco('GET /painel-adm/public/pages/ajax/assinatura_pacote/contratos.ajax.php'))
      && /nome_plano: .*valores: 'CABELO CLUBE'×1, 'BARBA CLUBE'×1/.test(texto)
      && /status: <texto 6>  = 'aberto'/.test(bloco('POST /painel-adm/x/json.ajax.php')) && /envia: json \{ cliente: <texto 9>; status: <texto 6>  = 'aberto' \}/.test(texto)
      && /HTML \d+\n\s+div\.nameEmployee/.test(bloco('GET /painel-adm/x/html.ajax.php'))
      && /\(resposta 500\)\n\s+texto: <texto 24>/.test(bloco('GET /painel-adm/public/pages/relatorio/falha.ajax.php')) && /na URL: mes=<texto 7>/.test(texto)
      && /envia: cliente=<texto 9>, tipo=resumo/.test(bloco('POST /painel-adm/public/pages/clientes/ajax/buscar.ajax.php')) && /lista: lista\[2\]\n\s+itens: <texto 9>×1, <texto 13>×1/.test(texto)
      && !/getNotificacoes/.test(texto) && !/arquivo\.ajax/.test(texto) && !/outra\/coisa/.test(texto), texto.slice(0, 600));
    const dK = bloco('GET /painel-adm/x/porchave.ajax.php');
    chk('chave que é dado (nome ou telefone) não aparece; itens guardados por nome viram lista sem os nomes', /ok: num/.test(dK)
      && /<chave <texto 9>>: num/.test(dK) && /<chave <tel>>: obj\n\s+status: <texto 5>  = 'ativo'/.test(dK)
      && /clientes: obj\n\s+\(14 itens guardados por chave <chave <texto 15>>\)\n\s+status: <texto 6>×7, <texto 5>×7  valores: 'parado'×7, 'ativo'×7\n\s+telefone: <tel>×14/.test(dK), dK);
    const dVar = bloco('GET /painel-adm/x/varia.ajax.php');
    chk('formatos diferentes da mesma informação: guarda 6 e conta as 8 vezes', /\(8 vezes\)/.test(dVar) && (dVar.match(/formato \d+:/g) || []).length === 6
      && /status: <texto 2>  = 'x1'/.test(dVar), dVar);
    const tA = texto.slice(texto.indexOf('TELA /painel-adm/public/pages/agenda/agenda.php'));
    chk('tela com janela aberta: forma dos campos da janela, sem textos nem valores', /TELA \/painel-adm\/public\/pages\/agenda\/agenda\.php \| janela modalAgendar/.test(tA)
      && !/rótulos/.test(tA) && /x3 label\n/.test(tA)
      && /input#cliente-agenda name=cliente valor:<texto 9>/.test(tA) && /button\.btn onclick=finalizarComanda\(this, <int txt>, <texto 9>\)/.test(tA), tA.slice(0, 900));

    // ───────────────────────────── 2. o mapa atravessa as telas e guarda a tela anterior
    await a.pg.evaluate(() => { document.getElementById('modalAgendar').classList.remove('show') });
    await a.pg.goto(ASSIN);
    await a.pg.waitForTimeout(1900);
    const texto2 = await a.pg.evaluate(() => window.__demoiMapaFn.texto());
    const tG = texto2.slice(texto2.indexOf('TELA /painel-adm/public/pages/agenda/agenda.php\n'));
    chk('outra tela do painel: o mapa continua de onde parou', /getDadosAgenda\.ajax\.php {3}\(2 vezes\)/.test(texto2) && /vendas\.ajax\.php/.test(texto2) && vaza(texto2).length === 0, vaza(texto2));
    chk('tela da agenda (anotada ao sair): cabeçalho, formas de linha e tipos das células', /cabeçalho: \[Hora \| Cliente \| Serviço \| Valor\]/.test(tG)
      && /x3 tr\.transition-all! onclick=toggleModalAgendar\(this, <int txt>, <hora>, <data aaaa-mm-dd>, agendar\)/.test(tG)
      && /x1 tr\.finalizado\.transition-all! data-pago=1/.test(tG) && /células: <hora> ; <texto 27 \+tel×1> ; <texto 10> ; <texto 17 \+R\$×2> \{input\.numberComanda\}/.test(tG)
      && /select#formaPg name=forma opções=3 \[Dinheiro \| Pix \| Cartão Crédito\]/.test(tG) && /select#selCliente name=cliente opções=2\n/.test(tG) && /select#quem opções=2\n/.test(tG)
      && /input#selectDate type=date valor:<data aaaa-mm-dd>/.test(tG), tG.slice(0, 1500));
    chk('tela de assinatura: aba ativa e linhas com status e excluído', /TELA \/painel-adm\/public\/pages\/assinatura\/assinatura\.php \| aba Contratos/.test(texto2)
      && /cabeçalho: \[Cliente \| Plano \| Status\]/.test(texto2) && /x1 tr data-status=1 data-excluido=0/.test(texto2) && /x1 tr data-status=0 data-excluido=1/.test(texto2)
      && /células: <texto 9> ; <texto 12> ; <texto 5>/.test(texto2), texto2.slice(-900));

    // ───────────────────────────── 3. desligar no meio para de anotar
    await a.pg.evaluate(() => localStorage.removeItem('__demoi_mapa_ligado'));
    await chamar(a.pg, [{ metodo: 'POST', url: '/painel-adm/app/ajax/getDadosAgenda.ajax.php', corpo: 'id=9003' }]);
    await a.pg.waitForTimeout(500);
    const texto3 = await a.pg.evaluate(() => window.__demoiMapaFn.texto());
    chk('desligado no meio: a chamada seguinte não entra no mapa', /getDadosAgenda\.ajax\.php {3}\(2 vezes\)/.test(texto3), texto3.slice(0, 300));
    await a.pg.evaluate(() => { localStorage.removeItem('__demoi_mapa_dados'); window.__demoiMapaFn.limpar(); });
    const texto4 = await a.pg.evaluate(() => window.__demoiMapaFn.texto());
    chk('"Desligar e apagar": o mapa fica vazio', /tipos de chamada: 0/.test(texto4) && !/getDadosAgenda/.test(texto4)
      && await a.pg.evaluate(() => localStorage.getItem('__demoi_mapa_dados')) === null, texto4.slice(0, 300));
    chk('nenhum erro na página com o mapa ligado', a.erros.length === 0, a.erros);
    await a.ctx.close();

    // ───────────────────────────── 4. desligado: não instala nada
    const b = await novo(false);
    await b.pg.goto(AGENDA);
    const r4 = await chamar(b.pg, [{ metodo: 'POST', url: '/painel-adm/app/ajax/getDadosAgenda.ajax.php', corpo: 'id=9001' }, { via: 'fetch', metodo: 'GET', url: P + '/ajax/assinatura_pacote/contratos.ajax.php' }]);
    const d4 = await b.pg.evaluate(() => ({ fn: typeof window.__demoiMapaFn, envio: /native code/.test(XMLHttpRequest.prototype.send.toString()),
      abre: /native code/.test(XMLHttpRequest.prototype.open.toString()), busca: /native code/.test(window.fetch.toString()), dados: localStorage.getItem('__demoi_mapa_dados') }));
    chk('mapa desligado: nada é instalado na página e nada é guardado', d4.fn === 'undefined' && d4.envio && d4.abre && d4.busca && d4.dados === null
      && JSON.parse(r4[0].corpo).forma === 'Pix' && b.erros.length === 0, { d4, erros: b.erros });
    await b.ctx.close();

    // ───────────────────────────── 5. os arquivos da extensão
    const man = JSON.parse(fs.readFileSync(path.join(EXT, 'manifest.json'), 'utf8'));
    const cs = (man.content_scripts || [])[0] || {};
    chk('manifesto: o mapa entra só nas telas do painel do Agenda Serviço, antes da página, e a extensão não ganhou permissão nova',
      (man.content_scripts || []).length === 1 && JSON.stringify(cs.matches) === '["https://agendas.link/painel-adm/*"]' && JSON.stringify(cs.js) === '["mapa-hook.js"]'
      && cs.run_at === 'document_start' && cs.world === 'MAIN' && JSON.stringify(man.permissions) === '["activeTab","scripting","storage","clipboardWrite"]'
      && man.host_permissions.length === 3, man);
    const fonte = HOOK + fs.readFileSync(path.join(EXT, 'mapa.js'), 'utf8');
    chk('o código do mapa não faz pedido nenhum nem clica em nada', !/\.click\(|new XMLHttpRequest|XS\.call|\bF\(|fetch\(['"`]|sendBeacon|WebSocket|importScripts|\.submit\(/.test(HOOK)
      && !/chrome\.tabs\.create|window\.open|fetch\(|XMLHttpRequest/.test(fs.readFileSync(path.join(EXT, 'mapa.js'), 'utf8')) && fonte.length > 3000, null);
    chk('a tela do mapa está no menu da extensão', /href="mapa\.html"/.test(fs.readFileSync(path.join(EXT, 'popup.html'), 'utf8'))
      && /src="mapa\.js"/.test(fs.readFileSync(path.join(EXT, 'mapa.html'), 'utf8')), null);
  } catch (e) {
    chk('o teste rodou até o fim', false, String(e && e.stack || e));
  } finally {
    await browser.close();
  }
  for (const [s, n, i] of R) if (s !== 'ok') console.log('FALHA', n, String(i).slice(0, 2500));
  console.log(`RESULTADO ${R.filter((x) => x[0] === 'ok').length} ok / ${R.filter((x) => x[0] !== 'ok').length} falhas`);
  process.exit(R.some((x) => x[0] !== 'ok') ? 1 : 0);
})();
