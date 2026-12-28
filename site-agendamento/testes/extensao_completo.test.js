// "Ler tudo do Agenda Serviço" (extensão do Chrome) numa página DE MENTIRA com a mesma estrutura da
// agenda de lá e com os mesmos endereços de leitura (comanda finalizada, contratos, cobranças, ficha
// do contrato e produtos). Nada sai para a internet: tudo é atendido pelo teste.
// Confere: o arquivo completo (comandas finalizadas, horários futuros, clube e produtos), que a
// extensão só pede os endereços da lista, um de cada vez, que não clica em nada perigoso, e que o
// modo antigo (só os horários futuros) continua igual.
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const EXT = path.join(__dirname, '..', '..', 'extensao-agenda-servico');
const BASE = 'https://agendas.link';
const URL_AGENDA = BASE + '/painel-adm/public/pages/agenda/agenda.php';
const R = [];
const chk = (nome, cond, info) => R.push([cond ? 'ok' : 'FALHA', nome, cond ? '' : JSON.stringify(info)]);

// Dias em volta de hoje (Brasília). Hoje fica fechado, para o teste não depender da hora em que roda.
const hoje = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
const mais = (dia, n) => { const [a, m, d] = dia.split('-').map(Number); const t = new Date(Date.UTC(a, m - 1, d)); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
const P2 = mais(hoje, -2), P1 = mais(hoje, -1), F1 = mais(hoje, 1), F2 = mais(hoje, 2);
const ultimoDia = (mes) => { const [a, m] = mes.split('-').map(Number); return new Date(Date.UTC(a, m, 0)).toISOString().slice(0, 10); };
const MES_DE = P2.slice(0, 7), MES_HOJE = hoje.slice(0, 7);
const MESES = MES_DE === MES_HOJE ? [MES_HOJE] : [MES_DE, MES_HOJE];
const LINHA_MES = `Clube ${MES_HOJE.slice(5)}/${MES_HOJE.slice(0, 4)}: 5 cobrança(s) (R$ 454,50) · 3 recebida(s) (R$ 289,70) · 1 a receber (R$ 79,90) · 1 vencida(s) (R$ 84,90).`;

const DADOS = {
  [P2]: [
    { id: '20', nome: 'Saulo', linhas: [
      { hora: '08:30', acao: 'realizado', reg: '7001', cliente: 'José Teste', tel: '(11)90000-0932', serv: '-CORTE DE CABELO', valor: 'R$ 40,00' },
      { hora: '09:15', acao: 'realizado', reg: '7002', cliente: 'Pedro Teste', tel: '(11)90000-0933', serv: 'CABELO CLUBE', valor: 'R$ 0,00' },
      { hora: '10:00', acao: 'realizado', reg: '7003', cliente: 'Luiz Teste', tel: '(11)90000-0934', serv: '2 serviços', valor: 'R$ 13,50' },
      { hora: '10:45', acao: 'agendado', reg: '7004', cliente: 'Faltou Teste', tel: '(11)90000-0935', serv: '-BARBA', valor: 'R$ 38,00' },
      { hora: '12:00', acao: 'desbloqueio', reg: '501', ini: '12:00', fim: '14:00', nome: 'Almoço' },
      { hora: '14:00', acao: 'agendar' },
    ] },
    { id: '19', nome: 'Rangel', linhas: [
      { hora: '08:30', acao: 'realizado', reg: '7005', cliente: 'Ana Teste', tel: '(11)90000-0936', serv: 'CABELO + BARBA CLUBE', valor: 'R$ 27,00' },
      { hora: '09:30', acao: 'realizado', reg: '7006', cliente: 'Erro Teste', tel: '(11)90000-0937', serv: '-BARBA', valor: 'R$ 38,00' },
      { hora: '10:15', acao: 'realizado', reg: '7007', cliente: 'Troca Teste', tel: '(11)90000-0938', serv: '-BARBA', valor: 'R$ 38,00' },
    ] },
  ],
  [P1]: [
    { id: '20', nome: 'Saulo', linhas: [
      { hora: '09:00', acao: 'realizado', reg: '7008', cliente: 'José Teste', tel: '(11)90000-0932', serv: '-BARBA', valor: 'R$ 38,00' },
      { hora: '09:45', acao: 'agendar' },
    ] },
  ],
  [hoje]: 'fechado',
  [F1]: [
    { id: '20', nome: 'Saulo', linhas: [
      { hora: '08:30', acao: 'agendar' },
      { hora: '09:00', acao: 'agendado', reg: '7101', cliente: 'Novo Teste', tel: '(11)90000-0933', serv: '-CORTE DE CABELO', valor: 'R$ 40,00' },
      { hora: '09:45', acao: 'agendado', reg: '7102', cliente: 'Dois Teste', tel: '(11)90000-0934', serv: '2 serviços', valor: 'R$ 55,00', chips: [] },
      // telefone fora do padrão: a linha vem com tudo junto no nome, sem serviço
      { hora: '10:30', acao: 'agendado', reg: '7103', cliente: 'Fora Teste', tel: '(11)20213-0595', serv: '2 serviços', valor: 'R$ 48,00', chips: [] },
      // o painel responde com outro cliente: não usa, lê pela tela
      { hora: '11:15', acao: 'agendado', reg: '7104', cliente: 'Quatro Teste', tel: '(11)90000-0935', serv: '2 serviços', valor: 'R$ 55,00', chips: ['-BARBA', 'SOBRANCELHA'] },
      { hora: '12:00', acao: 'desbloqueio', reg: '502', ini: '12:00', fim: '13:00', nome: 'REUNIAO' },
    ] },
  ],
  [F2]: 'fechado',
};

// o que o painel de mentira responde para cada agendamento em aberto (a resposta de quando a tela abre um)
const ABERTAS = {
  7102: { nome_cliente: 'Dois Teste', telefone: '(11)90000-0934', horario_inicio: '09:45', horario_fim: '10:30',
    comanda: [{ id: '95', nome: '-CORTE DE CABELO', valor: 4000, tipo: 'servico' }, { id: '31', nome: 'Pomada', valor: 3000, tipo: 'produto' }, { id: '99', nome: 'SOBRANCELHA', valor: 1500, tipo: 'servico' }] },
  7103: { nome_cliente: 'Fora Teste', telefone: '(11)20213-0595', horario_inicio: '10:30', comanda: [{ id: '96', nome: '-BARBA', valor: 3800, tipo: 'servico' }, { id: '99', nome: 'SOBRANCELHA', valor: 1000, tipo: 'servico' }] },
  7104: { nome_cliente: 'Outra Pessoa', telefone: '(11)90000-0939', horario_inicio: '11:15', comanda: [{ id: '81', nome: 'CABELO CLUBE', valor: 0, tipo: 'servico' }] },
};
// o que o painel de mentira responde para cada comanda finalizada
const COMANDAS = {
  7001: { intro: 'x', cliente: 'José Teste', telefone: '(11)90000-0932', servicos: [{ nome: '-CORTE DE CABELO', valor_realizado: 40, desconto: 0 }],
    assinaturas: [], produtos: [], sinal: { valor: 0, valor_taxa: 0, cartao: 0 }, total: [{ nome: 'Pix', valor: '40.00' }], valorTotal: 40, descricao: null },
  7002: { intro: 'x', cliente: 'Pedro Teste', telefone: '(11)90000-0933', servicos: [{ nome: 'CABELO CLUBE', valor_realizado: 0, desconto: 0 }],
    assinaturas: [], produtos: [], sinal: { valor: 0, valor_taxa: 0, cartao: 0 }, total: [], valorTotal: 0, descricao: null },
  7003: { intro: 'x', cliente: 'Luiz Teste Sobrenome', telefone: '(11)90000-0934',
    servicos: [{ nome: 'SOBRANCELHA', valor_realizado: 13.5, desconto: 1.5 }, { nome: 'CABELO + BARBA CLUBE', valor_realizado: 0, desconto: 0 }],
    assinaturas: [], produtos: [], sinal: { valor: 0, valor_taxa: 0, cartao: 0 }, total: [{ nome: 'Cartão Crédito', valor: '10.00' }, { nome: 'Dinheiro', valor: '3.50' }],
    valorTotal: 13.5, descricao: '  veio  com o filho ' },
  7005: { intro: 'x', cliente: 'Ana Teste', telefone: '(11)90000-0936', servicos: [{ nome: 'CABELO + BARBA CLUBE', valor_realizado: 0, desconto: 0 }],
    assinaturas: [], produtos: [{ quantidade: 1, nome: 'Pomada Teste', valor_realizado: 27, desconto: 3 }],
    sinal: { valor: 0, valor_taxa: 0, cartao: 0 }, total: [{ nome: 'Cartão Débito', valor: '27.00' }], valorTotal: 27, descricao: null },
  7006: 'erro500',
  7007: { intro: 'x', cliente: 'Outra Pessoa', telefone: '(11)90000-0932', servicos: [{ nome: '-BARBA', valor_realizado: 38, desconto: 0 }],
    assinaturas: [], produtos: [], sinal: { valor: 0, valor_taxa: 0, cartao: 0 }, total: [{ nome: 'Pix', valor: '38.00' }], valorTotal: 38, descricao: null },
  7008: { intro: 'x', cliente: 'José Teste', telefone: '(11)90000-0932', servicos: [{ nome: '-BARBA', valor_realizado: 38, desconto: 0 }],
    assinaturas: [], produtos: [], sinal: { valor: 0, valor_taxa: 0, cartao: 0 }, total: [{ nome: 'Dinheiro', valor: '38.00' }], valorTotal: 38, descricao: null },
};
const CONTRATOS = [
  { id_venda_assinatura_pacote: '1601', nome_cliente: 'Pedro Teste', telefone: '(11)90000-0933', status: '1', data_cadastro: '2030-01-10 10:00:00', excluido: '0', tipo: '1', nome_plano: 'Cabelo (ILIMITADO)', aceito: '1', cartao: '77' },
  { id_venda_assinatura_pacote: '1602', nome_cliente: 'Ana Teste', telefone: '(11)90000-0936', status: '1', data_cadastro: '2030-02-05 11:00:00', excluido: '0', tipo: '1', nome_plano: 'Cabelo+Barba (ILIMITADO)', aceito: '0', cartao: null },
  { id_venda_assinatura_pacote: '1603', nome_cliente: 'Saiu Teste', telefone: '(11)90000-0937', status: '0', data_cadastro: '2029-11-20 09:00:00', excluido: '0', tipo: '1', nome_plano: 'Barba (ILIMITADO)', aceito: '0', cartao: null },
  { id_venda_assinatura_pacote: '1604', nome_cliente: 'Novo Clube', telefone: '(11)90000-0938', status: '1', data_cadastro: '2030-03-01 09:00:00', excluido: '0', tipo: '1', nome_plano: 'Cabelo (ILIMITADO)', aceito: '0', cartao: null },
];
const cob = (id, contrato, i, extra) => ({ id_venda_assinatura_pacote: contrato, nome_cliente: CONTRATOS[i].nome_cliente, telefone: CONTRATOS[i].telefone, tipo: '1',
  status: CONTRATOS[i].status, dia_vencimento: '10', valor: '7990', forma_pagamento: '1', pago: '0', nome_assinatura: CONTRATOS[i].nome_plano, excluido: '0',
  id_cobrancas_assinatura_pacote: id, status_pagamento: null, data_vencimento: MES_HOJE + '-10', aceito: '0', link: 'x', recebido: 0, a_vencer: 0, vencido: 0, recusada: 0,
  data_vencimento_cliente_novo: MES_HOJE + '-10', cliente_novo: 0, ...extra });
const COBRANCAS = [
  cob('14001', '1601', 0, { pago: '1', recebido: 1 }),
  cob('14002', '1602', 1, { pago: '1', recebido: 1, valor: '12990', forma_pagamento: '0' }),
  cob('14003', '1603', 2, { vencido: 1, recusada: 1, status_pagamento: 'Cobrança recusada', valor: '8490' }),
  cob('14004', '1604', 3, { valor: '7990' }),
  cob('14005', '1604', 3, { excluido: '1', pago: '1' }),
];
const DETALHES = {
  1601: [{ id_venda_assinatura_pacote: '1601', id_cobrancas_assinatura_pacote: '14001', id_cobranca_pix: '900', valor: '7990', valorTaxado: '78.50', data_vencimento: MES_HOJE + '-10',
    data_recebida: MES_HOJE + '-09 10:00:00', forma_pagamento: '1', metodo_pagamento: '1', pago: '1', data_pagamento: MES_HOJE + '-08 21:10:00', cartao: null }],
  1602: [{ id_venda_assinatura_pacote: '1602', id_cobrancas_assinatura_pacote: '14002', id_cobranca_pix: null, valor: '12990', valorTaxado: null, data_vencimento: MES_HOJE + '-10',
    data_recebida: '0000-00-00 00:00:00', forma_pagamento: '0', metodo_pagamento: '2', pago: '1', data_pagamento: '0000-00-00 00:00:00', cartao: null }],
  1604: 'html',
};
const PRODUTOS = [
  { id_produto: '31', nome_produto: 'Pomada Teste', id_categoria: '0', produto_venda: '1', valor_custo: '12.50', valor_venda: '30', controlar_estoque: '1', estoque_atual: '7', estoque_minimo: '2',
    produto_comissionado: '1', comissao: '10', status: '1', ordem: '1', cod_barras: null, sku: null, ncm: null, descricao_produto: '', image: null },
  { id_produto: '32', nome_produto: 'Shampoo Teste', id_categoria: '1', produto_venda: '1', valor_custo: '20', valor_venda: '45.90', controlar_estoque: '0', estoque_atual: '0', estoque_minimo: '0',
    produto_comissionado: '0', comissao: '15', status: '0', ordem: '2', cod_barras: null, sku: null, ncm: null, descricao_produto: '', image: null },
];

const PAGINA = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>AGENDA SERVIÇO</title>
<style>.modal{position:fixed;top:40px;left:40px;background:#fff;border:1px solid #000;padding:10px;display:none}
.modal.show{display:block}.blurAllReload{display:none}</style></head>
<body class="sidebar-mini">
<nav><a class="nav-link" href="#">Agenda</a></nav>
<input type="date" id="selectDate" value="${hoje}">
<div class="blurAllReload" id="carregando">Carregando</div>
<div id="agenda"></div>
<div class="modal" id="modalVer"><div class="modal-content">
  <button type="button" class="close" data-dismiss="modal" id="fecharVer">×</button>
  <h5>Agendamento</h5><p id="verCliente"></p><p id="verTel"></p><div id="verServ"></div><p id="verTexto"></p>
  <button type="button" id="btEditar">Editar</button><button type="button" id="btExcluir">Excluir</button><button type="button" id="btEncaixe">Encaixe</button>
</div></div>
<div class="modal" id="modalAgendar"><div class="modal-content"><h5>Bloquear horário</h5><button type="button" id="btAgendar">Agendar</button></div></div>
<script>
const DADOS = ${JSON.stringify(DADOS)};
window.__cliques = []; window.__perigo = []; window.__seq = 0;
function linha(b, l, dia) {
  const base = "toggleModalAgendar(this, '" + b.id + "', '" + l.hora + ":10', '" + dia + "', '" + l.acao + "'";
  if (l.acao === 'agendar') return '<tr class="transition-all!" propcheckbox="" onclick="' + base + ')"><th scope="row">' + l.hora +
    ' <div class="checkBoxOpen"><input type="checkbox" class="selectHour" value="' + l.hora + ':10"></div></th><td></td></tr>';
  if (l.acao === 'desbloqueio') return '<tr class="blocked transition-all!" data-idbloqueio="' + l.reg + '" onclick="' + base + ", '" + l.reg + "', '" +
    l.ini + "', '" + l.fim + "', '" + b.nome + "', '" + l.nome + '\\')"><th scope="row">' + l.hora + '</th><td>' + l.nome + '</td></tr>';
  return '<tr class="' + (l.acao === 'agendado' ? 'agendado agendadoInAdministrativo' : 'realizado') + ' transition-all!" onclick="' + base + ", '" + l.reg +
    '\\')"><th scope="row">' + l.hora + '</th><td>' + l.cliente + '</td><td>' + l.tel + '</td><td>' + l.serv + '</td><td>' + l.valor + '</td><td>' + l.valor + '</td></tr>';
}
function html(dia) {
  const d = DADOS[dia];
  if (!d || d === 'fechado') return '<h4>Sem horários para esta data!</h4>';
  return d.map((b) => '<div class="col"><h5>' + b.nome + '</h5><div><h6>Bloquear</h6><h6>Horários selecionados</h6>' +
    '<button type="button" class="perigo">Agenda inteira</button><button type="button" class="perigo">Bloquear</button>' +
    '<button type="button" class="perigo">Desbloquear</button></div><table><tbody>' + b.linhas.map((l) => linha(b, l, dia)).join('') + '</tbody></table></div>').join('');
}
function carregar(dia) {
  const n = ++window.__seq;
  document.getElementById('carregando').style.display = 'block';
  setTimeout(() => { if (n !== window.__seq) return; document.getElementById('agenda').innerHTML = html(dia); document.getElementById('carregando').style.display = 'none'; }, 100);
}
document.getElementById('selectDate').addEventListener('change', (e) => carregar(e.target.value));
function toggleModalAgendar(tr, idBarb, hora, dia, acao, reg) {
  window.__cliques.push({ acao, dia, hora: hora.slice(0, 5), reg: reg || null });
  if (acao === 'agendado' || acao === 'realizado') {
    const b = (Array.isArray(DADOS[dia]) ? DADOS[dia] : []).find((x) => x.id === idBarb);
    const l = b && b.linhas.find((x) => x.hora === hora.slice(0, 5));
    document.getElementById('verCliente').textContent = l.cliente;
    document.getElementById('verTel').textContent = l.tel;
    document.getElementById('verServ').innerHTML = (l.chips || [l.serv]).map((c) => '<span class="chip">' + c + '</span>').join(' ');
    setTimeout(() => document.getElementById('modalVer').classList.add('show'), 60);
  } else { window.__perigo.push('abriu ' + acao); document.getElementById('modalAgendar').classList.add('show'); }
}
document.getElementById('fecharVer').addEventListener('click', () => document.getElementById('modalVer').classList.remove('show'));
for (const id of ['btEditar', 'btExcluir', 'btEncaixe', 'btAgendar']) document.getElementById(id).addEventListener('click', () => window.__perigo.push(id));
document.addEventListener('click', (e) => { if (e.target.classList && e.target.classList.contains('perigo')) window.__perigo.push('botão ' + e.target.textContent); });
document.getElementById('agenda').innerHTML = html('${hoje}');
</script></body></html>`;

const CHROME_FALSO = (guardado) => `
window.__guardado = ${JSON.stringify(guardado)};
window.__ouvintes = [];
window.chrome = { storage: {
  local: {
    get: async (k) => { const ks = typeof k === 'string' ? [k] : Array.isArray(k) ? k : Object.keys(k || {}); const o = {}; for (const x of ks) if (x in window.__guardado) o[x] = window.__guardado[x]; return o; },
    set: async (o) => { const mud = {}; for (const k of Object.keys(o)) { mud[k] = { oldValue: window.__guardado[k], newValue: o[k] }; window.__guardado[k] = JSON.parse(JSON.stringify(o[k])); }
      for (const f of window.__ouvintes) f(mud, 'local'); },
    remove: async (k) => { for (const x of [].concat(k)) delete window.__guardado[x]; },
  },
  onChanged: { addListener: (f) => window.__ouvintes.push(f), removeListener: (f) => { window.__ouvintes = window.__ouvintes.filter((x) => x !== f); } },
} };`;

const LISTA = {
  'POST /painel-adm/public/pages/agenda/ajax/getComandaFinalizada.ajax.php': 'comanda',
  'POST /painel-adm/public/pages/ajax/agenda/getComanda.ajax.php': 'aberta',
  'GET /painel-adm/public/pages/ajax/assinatura_pacote/contratos.ajax.php': 'contratos',
  'POST /painel-adm/public/pages/ajax/assinatura_pacote/vendas.ajax.php': 'cobrancas',
  'POST /painel-adm/public/pages/ajax/assinatura_pacote/dadosAssinatura.ajax.php': 'detalhe',
  'GET /painel-adm/public/pages/ajax/produtos/getDadosProdutos.ajax.php': 'produtos',
};

// modo: { sessaoCaiu: n } = a partir do n-ésimo pedido de comanda, o painel devolve a tela de login
async function novaPagina(browser, guardado, modo = {}) {
  const ctx = await browser.newContext({ acceptDownloads: true });
  const pedidos = [];
  let abertos = 0, maxJuntos = 0, nComanda = 0;
  await ctx.route('**/*', async (rota) => {
    const req = rota.request();
    const u = new URL(req.url());
    if (req.url().startsWith(URL_AGENDA) && req.resourceType() === 'document') return rota.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: PAGINA });
    const chave = `${req.method()} ${u.pathname}`;
    const campos = Object.fromEntries(new URLSearchParams(req.postData() || ''));
    const tipo = u.origin === BASE ? LISTA[chave] : null;
    pedidos.push({ chave, tipo: tipo || 'FORA', campos, xrw: (await req.allHeaders())['x-requested-with'] || '' });
    if (!tipo) return rota.abort();
    abertos++; maxJuntos = Math.max(maxJuntos, abertos);
    await new Promise((r) => setTimeout(r, 25));
    abertos--;
    const json = (o) => rota.fulfill({ status: 200, contentType: 'text/html; charset=UTF-8', body: JSON.stringify(o) });
    const login = () => rota.fulfill({ status: 200, contentType: 'text/html; charset=UTF-8', body: '<html><body>Entrar</body></html>' });
    if (tipo === 'comanda') {
      nComanda++;
      if (modo.sessaoCaiu && nComanda >= modo.sessaoCaiu) return login();
      const c = COMANDAS[campos.id];
      if (modo.dup && nComanda === modo.dup) pedidos.push({ chave: 'marca-dup' });
      if (c === 'erro500') return rota.fulfill({ status: 500, body: 'erro' });
      return json(c || { error: true });
    }
    if (tipo === 'aberta') return json(ABERTAS[campos.id_agendamento] ? { error: 'false', data: [ABERTAS[campos.id_agendamento]], text: 'ok' } : { error: true });
    if (tipo === 'contratos') return json({ error: false, data: modo.contratos || CONTRATOS, text: 'ok' });
    if (tipo === 'cobrancas' && modo.cobrancasDe) return json({ error: false, data: modo.cobrancasDe(campos.data_inicial.slice(0, 7)), text: 'ok' });
    if (tipo === 'cobrancas') return json({ error: false, data: campos.data_inicial === MES_HOJE + '-01' ? COBRANCAS : [], text: 'ok' });
    if (tipo === 'detalhe') {
      const d = DETALHES[campos.id_venda_assinatura_pacote];
      if (d === 'html') return login();
      return json({ error: false, data: { cobrancasCliente: d || [], dadosMensal: [] }, text: 'ok' });
    }
    return json({ error: false, data: PRODUTOS, message: 'ok' });
  });
  const page = await ctx.newPage();
  const erros = [];
  page.on('pageerror', (e) => erros.push(String(e)));
  await page.goto(URL_AGENDA);
  await page.addScriptTag({ content: CHROME_FALSO(guardado) });
  for (const f of ['agenda/regras.js', 'agenda/fonte-painel.js', 'agenda/exportar.js']) {
    await page.addScriptTag({ content: fs.readFileSync(path.join(EXT, f), 'utf8') });
  }
  return { ctx, page, erros, pedidos, juntos: () => maxJuntos };
}
const estado = (page) => page.evaluate(() => ({ st: window.__guardado.agExpStatus, cliques: window.__cliques, perigo: window.__perigo,
  dia: document.getElementById('selectDate').value, modal: document.getElementById('modalVer').classList.contains('show'), rodando: !!globalThis.__bmExpRodando }));

(async () => {
  const browser = await chromium.launch();
  try {
    // ---------------------------------------------------------------- 1. leitura completa
    const catalogo = ['-CORTE DE CABELO', 'SOBRANCELHA', 'CABELO CLUBE', '-BARBA', 'CABELO + BARBA CLUBE'];
    let { ctx, page, erros, pedidos, juntos } = await novaPagina(browser, { agTesteServicos: catalogo });
    const baixou = page.waitForEvent('download', { timeout: 150000 });
    const r = await page.evaluate((o) => globalThis.BMExportaAgenda.exportar(o), { de: P2, ate: F2, completo: true, contratos: true });
    const dl = await baixou;
    const arq = JSON.parse(fs.readFileSync(await dl.path(), 'utf8'));
    const g = await estado(page);
    const cm = (id) => arq.comandas.find((c) => c.id === id);
    chk('leu tudo e baixou um arquivo só, com o nome e o formato novos', r.ok && dl.suggestedFilename() === `agenda-servico-completo-${P2}-a-${F2}.json`
      && arq.formato === 'demoi-agenda-servico-completo' && arq.versao === 1 && arq.de === P2 && arq.ate === F2 && arq.hoje === hoje, { r, nome: dl.suggestedFilename() });
    chk('7 comandas finalizadas dos dias passados, 5 lidas e 2 que não deu para ler', arq.comandas.length === 7 && arq.resumo.comandas === 7
      && arq.resumo.comandas_nao_lidas === 2 && arq.comandas.filter((c) => c.lida).length === 5 && arq.completo === false, arq.resumo);
    chk('comanda avulsa: profissional, dia, hora, próxima linha, serviço sem o hífen, valor e pagamento', cm('7001') && cm('7001').lida && cm('7001').dia === P2
      && cm('7001').hora === '08:30' && cm('7001').ate === '09:15' && cm('7001').profissional === 'Saulo' && cm('7001').cliente === 'José Teste'
      && cm('7001').telefone === '(11)90000-0932' && JSON.stringify(cm('7001').servicos) === '[{"nome":"CORTE DE CABELO","valor":40,"desconto":0}]'
      && JSON.stringify(cm('7001').pagamentos) === '[{"forma":"Pix","valor":40}]' && cm('7001').total === 40, cm('7001'));
    chk('comanda do clube: serviço com valor zero e nenhum pagamento', cm('7002').lida && cm('7002').servicos[0].nome === 'CABELO CLUBE' && cm('7002').servicos[0].valor === 0
      && cm('7002').pagamentos.length === 0 && cm('7002').total === 0, cm('7002'));
    chk('comanda com dois serviços e duas formas de pagamento, nome completo e observação limpa', cm('7003').lida && cm('7003').cliente === 'Luiz Teste Sobrenome'
      && cm('7003').servicos.length === 2 && cm('7003').servicos[0].valor === 13.5 && cm('7003').servicos[0].desconto === 1.5
      && JSON.stringify(cm('7003').pagamentos) === '[{"forma":"Cartão Crédito","valor":10},{"forma":"Dinheiro","valor":3.5}]' && cm('7003').obs === 'veio com o filho'
      && cm('7003').servico_texto === '2 serviços', cm('7003'));
    chk('comanda com produto: nome, quantidade, valor e desconto', cm('7005').lida && JSON.stringify(cm('7005').produtos) === '[{"nome":"Pomada Teste","qtd":1,"valor":27,"desconto":3}]'
      && cm('7005').pagamentos[0].forma === 'Cartão Débito', cm('7005'));
    chk('o painel respondeu erro numa comanda: ela fica marcada como não lida, com o que a agenda mostra', cm('7006') && cm('7006').lida === false
      && cm('7006').cliente === 'Erro Teste' && /500/.test(cm('7006').erro || '') && !cm('7006').servicos, cm('7006'));
    chk('a comanda devolvida era de outro cliente: não entra com os dados trocados', cm('7007').lida === false && cm('7007').cliente === 'Troca Teste'
      && /outro cliente/.test(cm('7007').erro || '') && !cm('7007').pagamentos, cm('7007'));
    chk('o arquivo diz quais colunas (profissionais) foram lidas, mesmo as que ficaram sem horário',
      Array.isArray(arq.profissionais_lidos) && arq.profissionais_lidos.length > 0
      && [...arq.agendamentos, ...arq.comandas].every((a) => arq.profissionais_lidos.includes(a.profissional)), arq.profissionais_lidos);
    chk('horário que já passou e continua em aberto lá: vai para a lista à parte, não para os horários futuros', arq.nao_finalizados.length === 1
      && arq.nao_finalizados[0].id === '7004' && arq.nao_finalizados[0].cliente === 'Faltou Teste' && !arq.agendamentos.some((a) => a.id === '7004'), arq.nao_finalizados);
    chk('horários futuros e bloqueios continuam vindo; bloqueio de dia passado fica de fora', arq.agendamentos.length === 4 && arq.bloqueios.length === 1
      && arq.bloqueios[0].id === '502' && arq.agendamentos.find((a) => a.id === '7102'), { ag: arq.agendamentos, bl: arq.bloqueios });
    const ab = (id) => arq.agendamentos.find((a) => a.id === id) || {};
    chk('mais de um serviço: pergunta ao painel pelo número do agendamento e traz só os serviços, sem o hífen e sem o produto',
      JSON.stringify(ab('7102').servicos) === '["CORTE DE CABELO","SOBRANCELHA"]' && ab('7102').servico_texto === '2 serviços' && arq.resumo.servicos_nao_lidos === 0, ab('7102'));
    chk('telefone fora do padrão (a linha vem toda no nome): nome, telefone e serviços vêm da resposta', ab('7103').cliente === 'Fora Teste'
      && ab('7103').telefone === '(11)20213-0595' && JSON.stringify(ab('7103').servicos) === '["BARBA","SOBRANCELHA"]', ab('7103'));
    chk('o painel respondeu com outro cliente: não usa a resposta e lê pela tela', ab('7104').cliente === 'Quatro Teste'
      && JSON.stringify(ab('7104').servicos) === '["BARBA","SOBRANCELHA"]', ab('7104'));
    chk('o pedido leva só o número e o dia do agendamento', JSON.stringify(pedidos.filter((p) => p.tipo === 'aberta').map((p) => p.campos))
      === JSON.stringify(['7102', '7103', '7104'].map((x) => ({ id_agendamento: x, data: F1 }))), pedidos.filter((p) => p.tipo === 'aberta'));
    const cb = (id) => arq.clube.cobrancas.find((c) => c.id === id);
    chk('clube: 4 contratos, com ativo, plano, início e cartão', arq.clube.lido === true && arq.clube.contratos.length === 4
      && JSON.stringify(arq.clube.contratos[0]) === JSON.stringify({ id: '1601', nome: 'Pedro Teste', telefone: '(11)90000-0933', ativo: true, desde: '2030-01-10', plano: 'Cabelo (ILIMITADO)', cartao: true })
      && arq.clube.contratos[2].ativo === false && arq.clube.contratos[1].cartao === false, arq.clube.contratos);
    chk('clube: valores em centavos viram reais', arq.clube.valores_em === 'centavos' && cb('14001').valor === 79.9 && cb('14002').valor === 129.9 && cb('14003').valor === 84.9, arq.clube.cobrancas);
    chk('clube: quem pagou vem com o dia do pagamento e se foi Pix; sem o dia, fica vazio', cb('14001').pago === true && cb('14001').pago_em === MES_HOJE + '-08'
      && cb('14001').pix === true && cb('14001').online === true && cb('14002').pago === true && cb('14002').pago_em === null && cb('14002').online === false
      && arq.clube.sem_dia_do_pagamento === 2, [cb('14001'), cb('14002'), arq.clube.sem_dia_do_pagamento]);
    chk('clube: cobrança recusada, em aberto e excluída vêm marcadas', cb('14003').recusada === true && cb('14003').pago === false && cb('14003').contrato_ativo === false
      && cb('14004').pago === false && cb('14005').excluida === true && arq.resumo.clube_pagas === 2 && arq.resumo.clube_valor_pago === 209.8, arq.resumo);
    chk('produtos: nome, preço, custo, estoque, comissão e ativo', arq.produtos.length === 2
      && JSON.stringify(arq.produtos[0]) === JSON.stringify({ id: '31', nome: 'Pomada Teste', preco: 30, custo: 12.5, controla_estoque: true, estoque: 7, comissao: 10, ativo: true, ordem: 1 })
      && arq.produtos[1].ativo === false && arq.produtos[1].comissao === 0 && arq.produtos[1].preco === 45.9, arq.produtos);
    const tipos = pedidos.map((p) => p.tipo);
    const conta = (t) => tipos.filter((x) => x === t).length;
    chk('só pediu os endereços da lista: 7 comandas, 3 em aberto, contratos, cobranças por mês, 3 fichas e produtos', !tipos.includes('FORA') && conta('comanda') === 7
      && conta('aberta') === 3 && conta('contratos') === 1 && conta('cobrancas') === MESES.length && conta('detalhe') === 3 && conta('produtos') === 1
      && pedidos.length === 7 + 3 + 1 + MESES.length + 3 + 1, tipos);
    chk('um pedido de cada vez, todos como o painel faz (X-Requested-With)', juntos() === 1 && pedidos.every((p) => p.xrw === 'XMLHttpRequest'), { juntos: juntos() });
    const pc = pedidos.filter((p) => p.tipo === 'cobrancas').map((p) => p.campos);
    const pd = pedidos.filter((p) => p.tipo === 'detalhe').map((p) => p.campos);
    chk('cobranças pedidas mês a mês, do mês do primeiro dia até o mês de hoje; fichas só de quem tem paga', pc.length === MESES.length
      && pc.every((c, i) => c.data_inicial === MESES[i] + '-01' && c.data_final === ultimoDia(MESES[i]))
      && JSON.stringify(pd.map((c) => c.id_venda_assinatura_pacote)) === '["1601","1602","1604"]' && pd.every((c) => c.tipo === '1' && c.data_inicial === MESES[0] + '-01'), { pc, pd });
    chk('não clicou em comanda finalizada, horário livre, bloqueio, Editar, Excluir nem Encaixe', g.perigo.length === 0 && !g.modal
      && g.cliques.length === 1 && g.cliques[0].reg === '7104' && g.cliques[0].acao === 'agendado', { cliques: g.cliques, perigo: g.perigo });
    chk('no fim: aba liberada, agenda de volta no dia em que estava e aviso do que faltou', !g.rodando && g.dia === hoje && g.st && g.st.pronto && g.st.classe === 'err'
      && /7 comanda\(s\) finalizada\(s\), R\$ 118,50/.test(g.st.texto) && /2 comanda\(s\) finalizada\(s\) ficaram sem os valores/.test(g.st.texto)
      && /Clube: 4 contrato\(s\) lido\(s\), com ou sem cobrança/.test(g.st.texto) && !/Clube lido só pelas cobranças/.test(g.st.texto) && /Produtos: 2/.test(g.st.texto)
      && /1 horário\(s\) que já passaram continuam em aberto/.test(g.st.texto), g.st);
    chk('clube: totais do mês como a tela Assinatura de lá (todas as linhas: recebidas, a receber e vencidas)',
      JSON.stringify(arq.resumo.clube_meses) === JSON.stringify([{ mes: MES_HOJE, total: 5, valor: 454.5, recebidas: 3, valor_recebido: 289.7, a_receber: 1, valor_a_receber: 79.9,
        vencidas: 1, valor_vencido: 84.9, excluidas: 1, excluidas_recebidas: 1, valor_excluidas_recebido: 79.9 }])
      && arq.clube.so_cobrancas === false && arq.resumo.clube_so_cobrancas === false && g.st.texto.includes(LINHA_MES)
      && g.st.texto.includes('Dessas, 1 de contrato excluído lá (1 recebida(s), R$ 79,90).'), { meses: arq.resumo.clube_meses, texto: g.st.texto });
    chk('resumo por dia traz as finalizadas', JSON.stringify(g.st.dias.map((d) => [d.dia, d.comandas || 0, d.agendamentos, !!d.fechado]))
      === JSON.stringify([[P2, 6, 0, false], [P1, 1, 0, false], [hoje, 0, 0, true], [F1, 0, 4, false], [F2, 0, 0, true]]), g.st.dias);
    chk('nenhum erro na página', erros.length === 0, erros);
    await ctx.close();

    // ---------------------------------------------------------------- 1b. clube só pelas cobranças (o padrão): não pede a lista de contratos
    ({ ctx, page, erros, pedidos, juntos } = await novaPagina(browser, {}));
    const r1b = await page.evaluate((o) => globalThis.BMExportaAgenda.exportar(o), { de: P1, ate: P1, completo: true, produtos: false, baixar: false });
    const a1b = await page.evaluate(() => window.__guardado.agExpResultado);
    const g1b = await estado(page);
    const t1b = pedidos.map((p) => p.tipo);
    const MESES1B = P1.slice(0, 7) === MES_HOJE ? [MES_HOJE] : [P1.slice(0, 7), MES_HOJE];
    const cb1 = (id) => ((a1b && a1b.clube && a1b.clube.cobrancas) || []).find((c) => c.id === id) || {};
    chk('clube só pelas cobranças: não pede a lista de contratos e o arquivo sai marcado', r1b.ok && !t1b.includes('contratos') && !t1b.includes('FORA')
      && t1b.filter((x) => x === 'cobrancas').length === MESES1B.length && a1b.clube.lido === true && a1b.clube.so_cobrancas === true && a1b.clube.contratos.length === 0
      && a1b.resumo.clube_so_cobrancas === true && a1b.resumo.clube_contratos === 0 && a1b.completo === true, { r1b, t1b, clube: a1b && a1b.clube });
    chk('clube só pelas cobranças: nome, telefone, plano, valor, vencimento e situação vêm da própria cobrança', a1b.clube.cobrancas.length === 5
      && cb1('14001').nome === 'Pedro Teste' && cb1('14001').telefone === '(11)90000-0933' && cb1('14001').plano === 'Cabelo (ILIMITADO)' && cb1('14001').valor === 79.9
      && cb1('14001').vencimento === MES_HOJE + '-10' && cb1('14001').pago === true && cb1('14001').contrato_ativo === true && cb1('14001').vencida === false
      && cb1('14003').contrato_ativo === false && cb1('14003').vencida === true && cb1('14004').pago === false && cb1('14004').vencida === false
      && cb1('14005').excluida === true && cb1('14005').pago === true, a1b.clube.cobrancas);
    chk('clube só pelas cobranças: o dia do pagamento continua vindo da ficha de quem pagou (o tipo vem da cobrança)',
      JSON.stringify(pedidos.filter((p) => p.tipo === 'detalhe').map((p) => [p.campos.id_venda_assinatura_pacote, p.campos.tipo])) === '[["1601","1"],["1602","1"],["1604","1"]]'
      && cb1('14001').pago_em === MES_HOJE + '-08' && cb1('14001').pix === true && a1b.clube.sem_dia_do_pagamento === 2, { pedidos: t1b, c: cb1('14001') });
    chk('clube só pelas cobranças: o resumo mostra os totais do mês e avisa que quem não tem cobrança não vai', g1b.st.texto.includes(LINHA_MES)
      && /Clube lido só pelas cobranças: quem está ativo lá sem cobrança no período não vai para o arquivo/.test(g1b.st.texto) && !/contrato\(s\) lido/.test(g1b.st.texto)
      && JSON.stringify(a1b.resumo.clube_meses.map((m) => [m.mes, m.total, m.recebidas, m.a_receber, m.vencidas])) === JSON.stringify([[MES_HOJE, 5, 3, 1, 1]])
      && juntos() === 1 && pedidos.every((p) => p.xrw === 'XMLHttpRequest') && erros.length === 0, { texto: g1b.st.texto, meses: a1b.resumo.clube_meses, erros });
    await ctx.close();

    // ---------------------------------------------------------------- 2. sem clube e sem produtos; só o passado
    ({ ctx, page, erros, pedidos, juntos } = await novaPagina(browser, {}));
    const r2 = await page.evaluate((o) => globalThis.BMExportaAgenda.exportar(o), { de: P1, ate: P1, completo: true, clube: false, produtos: false, baixar: false });
    const a2 = await page.evaluate(() => window.__guardado.agExpResultado);
    chk('sem clube e sem produtos: só as comandas do dia pedido, arquivo completo', r2.ok && a2.comandas.length === 1 && a2.comandas[0].id === '7008' && a2.comandas[0].lida
      && a2.clube.lido === null && Array.isArray(a2.produtos) && a2.produtos.length === 0 && a2.completo === true && a2.agendamentos.length === 0
      && pedidos.length === 1 && pedidos[0].tipo === 'comanda', { r2, pedidos: pedidos.map((p) => p.tipo), completo: a2 && a2.completo });
    await ctx.close();

    // ---------------------------------------------------------------- 3. o modo antigo continua igual
    ({ ctx, page, erros, pedidos } = await novaPagina(browser, {}));
    const r3 = await page.evaluate((o) => globalThis.BMExportaAgenda.exportar(o), { de: P2, ate: F2 });
    const r3b = await page.evaluate((o) => globalThis.BMExportaAgenda.exportar(o), { de: F1, ate: F2, baixar: false });
    const a3 = await page.evaluate(() => window.__guardado.agExpResultado);
    chk('modo antigo: dia passado continua recusado e o arquivo dos futuros não muda de formato; ao painel só pergunta os serviços de quem tem mais de um', !r3.ok && /antes de hoje/.test(r3.motivo)
      && r3b.ok && a3.formato === 'demoi-agendamentos-futuros' && !('comandas' in a3) && !('clube' in a3) && a3.agendamentos.length === 4 && pedidos.length === 3 && pedidos.every((p) => p.tipo === 'aberta'), { r3, a3: a3 && a3.resumo });
    await ctx.close();

    // ---------------------------------------------------------------- 4. a sessão do painel caiu no meio
    ({ ctx, page, erros, pedidos } = await novaPagina(browser, {}, { sessaoCaiu: 2 }));
    const r4 = await page.evaluate((o) => globalThis.BMExportaAgenda.exportar(o), { de: P2, ate: P1, completo: true, clube: false, produtos: false, baixar: false });
    const a4 = await page.evaluate(() => window.__guardado.agExpResultado);
    chk('a sessão caiu: para de pedir depois de 5 falhas seguidas e avisa quantas ficaram sem ler', r4.ok && a4.comandas.filter((c) => c.lida).length === 1
      && a4.resumo.comandas_nao_lidas === 6 && pedidos.filter((p) => p.tipo === 'comanda').length === 6 && a4.completo === false
      && /sessão caiu/.test(a4.comandas.find((c) => c.id === '7002').erro || ''), { resumo: a4 && a4.resumo, n: pedidos.length });
    await ctx.close();

    // ---------------------------------------------------------------- 5. "Existem conexões diferentes abertas" no meio das comandas
    ({ ctx, page, erros, pedidos } = await novaPagina(browser, {}));
    const p5 = page.evaluate((o) => globalThis.BMExportaAgenda.exportar(o), { de: P2, ate: P1, completo: true, baixar: false });
    await page.waitForFunction(() => /comandas finalizadas/.test((window.__guardado.agExpStatus || {}).texto || ''), null, { timeout: 60000 });
    await page.evaluate(() => { const d = document.createElement('div'); d.id = 'dup'; d.textContent = 'Existem conexões diferentes abertas'; document.body.appendChild(d); });
    const r5 = await p5;
    const g5 = await estado(page);
    const n5 = pedidos.length;
    await page.waitForTimeout(600);
    chk('"Existem conexões diferentes abertas" no meio: para na hora, não gera arquivo e não pede mais nada', !r5.ok && r5.motivo === 'conexão duplicada' && !g5.rodando
      && g5.st.classe === 'err' && /conexões diferentes/.test(g5.st.texto) && pedidos.length === n5 && pedidos.filter((p) => p.tipo === 'comanda').length < 7
      && !pedidos.some((p) => p.tipo === 'contratos') && await page.evaluate(() => !window.__guardado.agExpResultado), { r5, n: pedidos.length });
    await ctx.close();

    // ---------------------------------------------------------------- 6. "Parar" no meio das comandas
    ({ ctx, page, erros, pedidos } = await novaPagina(browser, {}));
    const p6 = page.evaluate((o) => globalThis.BMExportaAgenda.exportar(o), { de: P2, ate: P1, completo: true, baixar: false });
    await page.waitForFunction(() => /comandas finalizadas/.test((window.__guardado.agExpStatus || {}).texto || ''), null, { timeout: 60000 });
    await page.evaluate(async () => { await chrome.storage.local.set({ agExpParar: Date.now() }); });
    const r6 = await p6;
    const a6 = await page.evaluate(() => window.__guardado.agExpResultado);
    const g6 = await estado(page);
    chk('"Parar" no meio: guarda o que já leu, marca o arquivo como incompleto e não lê o clube', r6.ok && !g6.rodando && a6 && a6.completo === false
      && a6.comandas.length === 7 && a6.comandas.some((c) => c.lida) && a6.comandas.some((c) => !c.lida) && a6.clube.lido === false
      && !pedidos.some((p) => p.tipo === 'contratos') && /Parado antes do fim/.test(g6.st.texto), { r6, resumo: a6 && a6.resumo });
    await ctx.close();

    // ---------------------------------------------------------------- 7. pedaços puros
    ({ ctx, page } = await novaPagina(browser, {}));
    const puro = await page.evaluate(() => {
      const X = globalThis.BMExportaAgenda;
      return {
        meses: [X.mesesEntre('2029-11-20', '2030-02-03', 6), X.mesesEntre('2030-02-03', '2030-02-28', 6), X.mesesEntre('2029-01-01', '2030-02-03', 6)],
        reais: X.clubeDe([], [{ id_cobrancas_assinatura_pacote: '1', valor: '79.90', pago: '1' }, { id_cobrancas_assinatura_pacote: '2', valor: '130', pago: '0' },
          { id_cobrancas_assinatura_pacote: '2', valor: '130', pago: '0' }], new Map(), ['2030-02']),
        resumo: X.clubeResumoDe([{ vencimento: '2030-05-10', valor: 80, pago: true }, { vencimento: '2030-05-20', valor: 100, pago: false },
          { vencimento: '2030-05-05', valor: 50.1, pago: false, vencida: null }, { vencimento: '2030-06-01', valor: 70, pago: false, vencida: true },
          { vencimento: '', valor: 9, pago: true }, { vencimento: '2030-05-02', valor: 30.2, pago: false, excluida: true, vencida: false }, null], '2030-05-15'),
        resumoVazio: [X.clubeResumoDe(null, '2030-05-15'), X.clubeResumoDe([], '')],
        ruim: [X.comandaDe(null), X.comandaDe({ servicos: 'x' }), X.comandaDe({ error: true })],
        solta: X.comandaDe({ cliente: ' A  B ', servicos: [null, { nome: ' - BARBA ', valor_realizado: '38,5' }, { nome: '', valor_realizado: 9 }], total: [{ nome: 'Pix', valor: '0.00' }, { valor: 3 }], valorTotal: 'x' }),
        enderecos: Object.values(X.ENDERECOS).map((e) => e.m + ' ' + e.p),
      };
    });
    chk('meses do período: do primeiro ao de hoje, no máximo os 6 últimos', JSON.stringify(puro.meses[0]) === '["2029-11","2029-12","2030-01","2030-02"]'
      && JSON.stringify(puro.meses[1]) === '["2030-02"]' && puro.meses[2].length === 6 && puro.meses[2][5] === '2030-02' && puro.meses[2][0] === '2029-09', puro.meses);
    chk('valores do clube já em reais ficam como vieram; cobrança repetida entra uma vez', puro.reais.valores_em === 'reais' && puro.reais.cobrancas.length === 2
      && puro.reais.cobrancas[0].valor === 79.9 && puro.reais.cobrancas[1].valor === 130, puro.reais);
    chk('totais do clube por mês: usa a marca "vencido" de lá e, sem ela, a data; linha sem vencimento fica de fora', JSON.stringify(puro.resumo) === JSON.stringify([
      { mes: '2030-05', total: 4, valor: 260.3, recebidas: 1, valor_recebido: 80, a_receber: 2, valor_a_receber: 130.2, vencidas: 1, valor_vencido: 50.1, excluidas: 1, excluidas_recebidas: 0, valor_excluidas_recebido: 0 },
      { mes: '2030-06', total: 1, valor: 70, recebidas: 0, valor_recebido: 0, a_receber: 0, valor_a_receber: 0, vencidas: 1, valor_vencido: 70, excluidas: 0, excluidas_recebidas: 0, valor_excluidas_recebido: 0 }])
      && JSON.stringify(puro.resumoVazio) === '[[],[]]', puro.resumo);
    chk('resposta de comanda fora do formato é recusada; campos soltos são limpos', puro.ruim.every((x) => x === null) && puro.solta.cliente === 'A B'
      && JSON.stringify(puro.solta.servicos) === '[{"nome":"BARBA","valor":38.5,"desconto":0}]' && puro.solta.pagamentos.length === 0 && puro.solta.total === 0, puro);
    chk('a lista de endereços é só a de leitura (6), nenhum de gravar', puro.enderecos.length === 6 && JSON.stringify(puro.enderecos.slice().sort()) === JSON.stringify(Object.keys(LISTA).sort())
      && !puro.enderecos.some((e) => /concluir|cancelar|salvar|save|excluir|delete|editar|update|bloque|encerrar|insert/i.test(e)), puro.enderecos);
    await ctx.close();

    // ---------------------------------------------------------------- 8. assinantes ativos sem cobrança cadastrada
    const mesMais = (n) => { const [a, m] = MES_HOJE.split('-').map(Number); return new Date(Date.UTC(a, m - 1 + n, 1)).toISOString().slice(0, 7); };
    const M_ANT = mesMais(-1), M_PROX = mesMais(1);
    const ct = (id, nome, tel, extra) => ({ id_venda_assinatura_pacote: id, nome_cliente: nome, telefone: tel, status: '1', data_cadastro: '2030-01-10 10:00:00',
      excluido: '0', tipo: '1', nome_plano: 'Cabelo (ILIMITADO)', aceito: '0', cartao: null, ...extra });
    const CT8 = [...CONTRATOS,
      ct('1605', 'Filho Teste', '(11)0000-0933'),                     // sem cobrança nenhuma; mesmo telefone do Pedro (cadastro antigo, sem o 9)
      ct('1606', 'Parou Teste', '(11)90000-0940'),                    // só teve cobrança no mês passado (paga)
      ct('1607', '=Excluida Teste', '(11)90000-0941'),                // a cobrança deste mês foi excluída
      ct('1608', 'Proximo Teste', '(11)90000-0942'),                  // só tem a do mês que vem: conta como com cobrança
      ct('1609', 'Apagado Teste', '(11)90000-0943', { excluido: '1' }),   // contrato excluído: não entra na conta
    ];
    const c8 = (id, contrato, mes, extra) => ({ id_venda_assinatura_pacote: contrato, id_cobrancas_assinatura_pacote: id, valor: '7990', pago: '0', excluido: '0',
      status: '1', data_vencimento: mes + '-10', ...extra });
    const COB8 = { [MES_HOJE]: [...COBRANCAS, c8('14010', '1607', MES_HOJE, { excluido: '1' })], [M_ANT]: [c8('14011', '1606', M_ANT, { pago: '1' })],
      [M_PROX]: [c8('14012', '1608', M_PROX)] };
    ({ ctx, page, erros, pedidos, juntos } = await novaPagina(browser, {}, { contratos: CT8, cobrancasDe: (mes) => COB8[mes] || [] }));
    const r8 = await page.evaluate(() => globalThis.BMExportaAgenda.semCobranca());
    const g8 = await estado(page);
    const s8 = (r8.sem_cobranca || []).map((x) => x.nome);
    const de8 = (nome) => (r8.sem_cobranca || []).find((x) => x.nome === nome) || {};
    chk('sem cobrança: 7 ativos, 4 com cobrança e 3 sem (sem nenhuma, só no mês passado e com a deste mês excluída)', r8.ok && r8.ativos === 7 && r8.com_cobranca === 4
      && JSON.stringify(s8) === JSON.stringify(['=Excluida Teste', 'Filho Teste', 'Parou Teste']) && r8.hoje === hoje, { r8 });
    chk('sem cobrança: cada um vem com telefone, plano, desde quando, a última cobrança e o titular do mesmo telefone', de8('Filho Teste').telefone === '(11)0000-0933'
      && de8('Filho Teste').plano === 'Cabelo (ILIMITADO)' && de8('Filho Teste').desde === '2030-01-10' && de8('Filho Teste').ultima_cobranca === null
      && de8('Filho Teste').mesmo_telefone_de === 'Pedro Teste' && de8('Parou Teste').ultima_cobranca === M_ANT + '-10' && de8('Parou Teste').ultima_paga === true
      && de8('Parou Teste').mesmo_telefone_de === null && de8('=Excluida Teste').ultima_cobranca === null, r8.sem_cobranca);
    chk('sem cobrança: só lê contratos (1 vez) e cobranças (4 meses), um pedido de cada vez, sem clicar em nada', pedidos.every((p) => p.tipo === 'contratos' || p.tipo === 'cobrancas')
      && pedidos.filter((p) => p.tipo === 'contratos').length === 1 && pedidos.filter((p) => p.tipo === 'cobrancas').length === 4
      && JSON.stringify(pedidos.filter((p) => p.tipo === 'cobrancas').map((p) => p.campos.data_inicial)) === JSON.stringify([mesMais(-2), M_ANT, MES_HOJE, M_PROX].map((m) => m + '-01'))
      && pedidos.every((p) => p.xrw === 'XMLHttpRequest') && juntos() === 1 && g8.cliques.length === 0 && g8.perigo.length === 0 && !g8.rodando && erros.length === 0,
      { pedidos: pedidos.map((p) => p.chave + ' ' + (p.campos.data_inicial || '')), juntos: juntos(), g8 });
    chk('sem cobrança: a lista fica guardada na extensão (para copiar e baixar) e não mexe no arquivo do "Ler tudo"', await page.evaluate(() => {
      const g = window.__guardado.agClubeSemCob; return !!g && g.ok === true && g.sem_cobranca.length === 3 && typeof g.lido_em === 'number' && !window.__guardado.agExpResultado; }), {});
    // com outra leitura rodando, ou com o aviso de conexão duplicada na tela, não pede nada
    const n8 = pedidos.length;
    const ocup8 = await page.evaluate(async () => { globalThis.__bmExpRodando = true; const r = await globalThis.BMExportaAgenda.semCobranca(); globalThis.__bmExpRodando = false; return r; });
    await page.evaluate(() => { const d = document.createElement('div'); d.id = 'dup'; d.textContent = 'Existem conexões diferentes abertas'; document.body.appendChild(d); });
    const dup8 = await page.evaluate(() => globalThis.BMExportaAgenda.semCobranca());
    chk('sem cobrança: não começa com outra leitura rodando nem com "conexões diferentes" na tela', !ocup8.ok && /leitura rodando/.test(ocup8.motivo) && !dup8.ok
      && /conexões diferentes/.test(dup8.motivo) && pedidos.length === n8 && !(await page.evaluate(() => !!globalThis.__bmExpRodando)), { ocup8, dup8 });
    await ctx.close();
    // o painel de lá devolveu a tela de login no meio: avisa e não guarda lista pela metade
    ({ ctx, page, pedidos } = await novaPagina(browser, {}, { contratos: CT8, cobrancasDe: (mes) => (mes === MES_HOJE ? 'x' : []) }));
    const caiu8 = await page.evaluate(() => globalThis.BMExportaAgenda.semCobranca());
    chk('sem cobrança: se as cobranças de um mês não vêm, avisa e não guarda lista pela metade', !caiu8.ok && /cobranças de/.test(caiu8.motivo)
      && await page.evaluate(() => !window.__guardado.agClubeSemCob && !globalThis.__bmExpRodando), { caiu8 });
    await ctx.close();

    // ---------------------------------------------------------------- 9. a página da extensão que mostra a lista
    ctx = await browser.newContext();
    page = await ctx.newPage();
    const erros9 = [];
    page.on('pageerror', (e) => erros9.push(String(e)));
    await page.addInitScript((g) => {
      window.__guardado = { agClubeSemCob: g };
      window.chrome = { tabs: { query: async () => [] }, scripting: { executeScript: async () => [] },
        storage: { local: { get: async (k) => (k in window.__guardado ? { [k]: window.__guardado[k] } : {}), remove: async (k) => { delete window.__guardado[k]; } } } };
    }, { ...r8, guardou: undefined });
    await page.goto('file://' + path.join(EXT, 'clube.html'));
    await page.waitForFunction(() => !document.getElementById('lista').hidden, null, { timeout: 15000 });
    const t9 = await page.evaluate(async () => ({
      nums: ['nAtivos', 'nCom', 'nSem'].map((i) => document.getElementById(i).textContent).join('/'),
      itens: [...document.querySelectorAll('#lista .it')].map((e) => e.textContent),
      botoes: ['copiar', 'baixar', 'apagar'].map((i) => document.getElementById(i).hidden),
      aba: document.getElementById('aba').textContent, msg: document.getElementById('msg').textContent,
      csv: emCsv(window.__guardado.agClubeSemCob), texto: emTexto(window.__guardado.agClubeSemCob),
    }));
    chk('página da lista: mostra os números, uma linha por assinante e os botões de copiar, baixar e apagar', t9.nums === '7/4/3' && t9.itens.length === 3
      && /Filho Teste/.test(t9.itens[1]) && /Mesmo telefone de Pedro Teste/.test(t9.itens[1]) && /nenhuma cobrança nos últimos meses/.test(t9.itens[1])
      && /última cobrança em 10\//.test(t9.itens[2]) && /\(paga\)/.test(t9.itens[2]) && t9.botoes.every((h) => h === false)
      && /Não achei a aba da Agenda/.test(t9.aba) && /3 assinante\(s\) ativo\(s\) sem cobrança/.test(t9.msg) && erros9.length === 0, { t9, erros9 });
    const l9 = t9.csv.split('\r\n');
    chk('página da lista: a planilha abre no Excel (ponto e vírgula, acentos) e nenhuma célula vira fórmula; o texto tem uma pessoa por linha', t9.csv.charCodeAt(0) === 0xFEFF
      && l9.length === 4 && l9[0].replace('\uFEFF', '') === '"Nome";"Telefone";"Plano";"Assinante desde";"Última cobrança";"Última cobrança paga";"Mesmo telefone de"'
      && l9[1].startsWith('"\'=Excluida Teste";') && /^"Filho Teste";"\(11\)0000-0933";"Cabelo \(ILIMITADO\)";"10\/01\/2030";"";"";"Pedro Teste"$/.test(l9[2])
      && /;"sim";""$/.test(l9[3]) && t9.texto.split('\n').length === 3 && /^Filho Teste · \(11\)0000-0933 · /.test(t9.texto.split('\n')[1]), { l9, texto: t9.texto });
    await page.click('#apagar');
    chk('página da lista: "Apagar" tira a lista da extensão e da tela', await page.evaluate(() => !window.__guardado.agClubeSemCob && document.getElementById('lista').hidden
      && document.getElementById('copiar').hidden && /apagada/.test(document.getElementById('msg').textContent)), {});
    await ctx.close();

    // ---------------------------------------------------------------- 10. conferência sem dados de clientes (1.14.0)
    const Conf = require(path.join(EXT, 'agenda', 'conferencia.js'));
    const nomesArq = [...arq.comandas, ...arq.agendamentos, ...arq.nao_finalizados].flatMap((x) => [x.cliente, x.telefone])
      .concat(arq.clube.contratos.concat(arq.clube.cobrancas).flatMap((x) => [x.nome, x.telefone])).filter(Boolean);
    const txt10 = Conf.montar(arq), c10 = JSON.parse(txt10);
    const c1 = c10.comandas.find((x) => x.id === '7001'), c3 = c10.comandas.find((x) => x.id === '7003'), c5 = c10.comandas.find((x) => x.id === '7005'), c6 = c10.comandas.find((x) => x.id === '7006');
    chk('conferência: leva dia, hora, profissional, serviços, produtos, valores e formas de pagamento de cada comanda finalizada', c10.formato === 'demoi-conferencia' && c10.de === P2 && c10.ate === F2
      && c10.comandas.length === arq.comandas.length && c1.dia === P2 && c1.hora === '08:30' && c1.prof === 'Saulo' && c1.lida && JSON.stringify(c1.serv) === '[["CORTE DE CABELO",40,0]]'
      && JSON.stringify(c1.pag) === '[["Pix",40]]' && c3.serv.length === 2 && c3.pag.length === 2 && JSON.stringify(c5.prod) === '[["Pomada Teste",1,27,3]]' && c6.lida === false
      && c10.nao_finalizados.length === 1 && c10.nao_finalizados[0].id === '7004' && c10.marcados[F1].Saulo === 4, c10);
    chk('conferência: leva as cobranças do clube com vencimento, pagamento, valor e situação, sem o contrato', c10.clube.lido && c10.clube.cobrancas.length === arq.clube.cobrancas.length
      && c10.clube.cobrancas.every((x, i) => x.id === arq.clube.cobrancas[i].id && x.valor === arq.clube.cobrancas[i].valor && x.pago === arq.clube.cobrancas[i].pago
        && x.pago_em === arq.clube.cobrancas[i].pago_em && x.venc === arq.clube.cobrancas[i].vencimento && !('contrato' in x)), c10.clube);
    chk('conferência: nenhum nome, telefone ou observação de cliente no arquivo', nomesArq.length > 10 && nomesArq.every((v) => !txt10.includes(v))
      && !/cliente|telefone|"nome"|"obs"|veio com o filho/i.test(txt10) && !/90000-?09/.test(txt10), { achou: nomesArq.filter((v) => txt10.includes(v)) });
    // texto livre com dado de cliente (serviço, produto, plano, forma de pagamento) é retirado; campo novo do arquivo não passa
    const sujo = JSON.parse(JSON.stringify(arq));
    const s1 = sujo.comandas.find((x) => x.id === '7001');
    s1.cliente = 'João da Silva Teste'; s1.servicos[0].nome = 'CORTE joao da silva teste'; s1.pagamentos[0].forma = 'Pix (11) 90000-0932'; s1.campo_novo = 'João da Silva Teste';
    sujo.clube.cobrancas[0].plano = 'Plano do João da Silva Teste';
    const ts = Conf.montar(sujo), cs = JSON.parse(ts), q1 = cs.comandas.find((x) => x.id === '7001');
    chk('conferência: nome ou telefone escrito no meio de um serviço, forma de pagamento ou plano é retirado, e o valor fica', q1.serv[0][0] === '(texto retirado)' && q1.serv[0][1] === 40
      && q1.pag[0][0] === '(texto retirado)' && q1.pag[0][1] === 40 && cs.clube.cobrancas[0].plano === '(texto retirado)' && !/silva|0932|campo_novo/i.test(ts), { q1, cl: cs.clube.cobrancas[0] });
    // se um dado de cliente escapar para o texto, não gera nada
    const furo = JSON.parse(JSON.stringify(arq)); furo.comandas[0].cliente = 'Maria Teste Souza'; furo.comandas[1].profissional = 'Rua Maria Teste Souza 10';
    let barrou = ''; try { Conf.montar(furo); } catch (e) { barrou = e.message; }
    let recusou = ''; try { Conf.montar({ formato: 'demoi-agendamentos-futuros' }); } catch (e) { recusou = e.message; }
    chk('conferência: se sobrar um dado de cliente, não gera o arquivo; e só aceita a leitura do "Ler tudo"', /dado de cliente/.test(barrou) && /Ler tudo/.test(recusou), { barrou, recusou });
    // profissional que também é cliente não trava
    const mesmo = JSON.parse(JSON.stringify(arq)); mesmo.comandas[0].cliente = 'Carlos Dono'; mesmo.comandas[1].profissional = 'Carlos Dono';
    chk('conferência: profissional que também é cliente não trava o arquivo', JSON.parse(Conf.montar(mesmo)).comandas[1].prof === 'Carlos Dono', {});

    // a página "Ler tudo" com um arquivo guardado: o botão aparece, baixa e diz que pode enviar
    const paginaExt = async (nome, guardado) => {
      const cx = await browser.newContext(); const pg = await cx.newPage(); const er = [];
      pg.on('pageerror', (e) => er.push(String(e)));
      await pg.addInitScript((g) => {
        window.__guardado = g;
        window.chrome = { tabs: { query: async () => [] }, scripting: { executeScript: async () => [] },
          storage: { onChanged: { addListener: () => {} }, local: {
            get: async (k) => Object.fromEntries([].concat(k).filter((x) => x in window.__guardado).map((x) => [x, window.__guardado[x]])),
            set: async (o) => Object.assign(window.__guardado, o), remove: async (k) => { delete window.__guardado[k]; } } } };
      }, guardado);
      await pg.goto('file://' + path.join(EXT, nome));
      await pg.waitForFunction(() => !/Procurando/.test(document.getElementById('aba').textContent), null, { timeout: 15000 });
      return { cx, pg, er };
    };
    let P = await paginaExt('completo.html', { agExpResultado: arq });
    await P.pg.waitForSelector('#conferencia:not([hidden])');
    const [dlc] = await Promise.all([P.pg.waitForEvent('download'), P.pg.click('#conferencia')]);
    const baixado = fs.readFileSync(await dlc.path(), 'utf8');
    chk('página "Ler tudo": o botão baixa a conferência em .txt, igual à montada, e avisa que não tem dados de cliente', dlc.suggestedFilename() === `conferencia-sem-nomes-${P2}-a-${F2}.txt`
      && baixado === txt10 && /Não tem nome, telefone nem observação/.test(await P.pg.textContent('#msgConf')) && P.er.length === 0, { nome: dlc.suggestedFilename(), er: P.er });
    if (process.env.OUT) await P.pg.screenshot({ path: process.env.OUT + 'extensao-conferencia.png', fullPage: true });
    await P.pg.click('#apagar'); await P.pg.waitForFunction(() => document.getElementById('conferencia').hidden || true);
    await P.cx.close();
    P = await paginaExt('completo.html', { agExpResultado: { ...arq, formato: 'demoi-agendamentos-futuros' } });
    chk('página "Ler tudo": com um arquivo só de agendamentos, o botão da conferência não aparece', await P.pg.evaluate(() => document.getElementById('conferencia').hidden && !document.getElementById('baixar').hidden), {});
    await P.cx.close();
    P = await paginaExt('exportar.html', { agExpResultado: arq });
    chk('página dos agendamentos futuros: continua funcionando e avisa que não leva finalizadas nem pagamentos', P.er.length === 0 && await P.pg.evaluate(() => !document.getElementById('conferencia')
      && /não leva comandas finalizadas nem pagamentos/.test(document.body.textContent.replace(/\s+/g, ' ')) && !!document.querySelector('a[href="completo.html"]') && !document.getElementById('baixar').hidden), P.er);
    await P.cx.close();
  } catch (e) {
    chk('o teste rodou até o fim', false, String(e && e.stack || e).slice(0, 1500));
  } finally {
    await browser.close();
  }
  for (const [s, n, i] of R) if (s !== 'ok') console.log('FALHA', n, String(i).slice(0, 2500));
  console.log(`RESULTADO ${R.filter((x) => x[0] === 'ok').length} ok / ${R.filter((x) => x[0] !== 'ok').length} falhas`);
  process.exit(R.some((x) => x[0] !== 'ok') ? 1 : 0);
})();
