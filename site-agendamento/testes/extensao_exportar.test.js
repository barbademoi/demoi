// Exportação dos agendamentos futuros (extensão do Chrome) numa página DE MENTIRA com a mesma
// estrutura da agenda do Agenda Serviço: campo de data, uma tabela por profissional e linhas com
// onclick="toggleModalAgendar(...)". Nada sai para a internet: o endereço é atendido pelo teste.
// Confere que a extensão só lê: nunca clica em horário livre, bloqueio, Editar, Excluir ou Encaixe.
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const EXT = path.join(__dirname, '..', '..', 'extensao-agenda-servico');
const URL_AGENDA = 'https://agendas.link/painel-adm/public/pages/agenda/agenda.php';
const R = [];
const chk = (nome, cond, info) => R.push([cond ? 'ok' : 'FALHA', nome, cond ? '' : JSON.stringify(info)]);

// Dias do teste: bem no futuro, para não depender do dia em que roda.
const D1 = '2030-03-04', D2 = '2030-03-05', D3 = '2030-03-06', D4 = '2030-03-07';
// Dias da conferência de "fechado": D5 com agenda, D6 e D7 fechados em seguida, D8 lento (a agenda demora e a tela não avisa).
const D5 = '2030-03-08', D6 = '2030-03-09', D7 = '2030-03-10', D8 = '2030-03-11';
const DADOS = {
  [D1]: [
    { id: '20', nome: 'Saulo', linhas: [
      { hora: '08:30', acao: 'agendar' },
      { hora: '09:00', acao: 'agendado', reg: '9001', cliente: 'José Teste', tel: '(11)90000-0932', serv: '-CORTE DE CABELO', valor: 'R$ 40,00' },
      { hora: '09:45', acao: 'agendado', reg: '9002', cliente: 'Pedro Teste', tel: '(11)90000-0933', serv: '2 serviços', valor: 'R$ 55,00',
        chips: ['-CORTE DE CABELO', 'SOBRANCELHA'] },
      { hora: '10:45', acao: 'agendar' },
      { hora: '12:00', acao: 'desbloqueio', reg: '501', ini: '12:00', fim: '14:00', nome: '' },
      { hora: '14:00', acao: 'desbloqueio', reg: '502', ini: '14:00', fim: '15:00', nome: 'REUNIAO' },
      { hora: '15:00', acao: 'agendado', reg: '9003', cliente: 'Luiz Teste', tel: '(11)90000-0934', serv: 'CABELO CLUBE', valor: 'R$ 0,00' },
      { hora: '15:45', acao: 'agendar' },
    ] },
    { id: '19', nome: 'Rangel', linhas: [
      { hora: '08:30', acao: 'agendado', reg: '9004', cliente: 'Ana Teste', tel: '(11)90000-0935', serv: '3 serviços', valor: 'R$ 70,00',
        chips: [], texto: 'Serviços: BARBA, SOBRANCELHA e Pezinho / acabamento' },
      { hora: '09:30', acao: 'agendar' },
      { hora: '10:00', acao: 'estranho', texto: 'Linha diferente' },
    ] },
  ],
  [D2]: 'fechado',
  [D3]: [
    { id: '20', nome: 'Saulo', linhas: [
      { hora: '08:30', acao: 'agendar' }, { hora: '08:45', acao: 'agendar' }, { hora: '09:00', acao: 'agendar' },
    ] },
    { id: '19', nome: 'Rangel', linhas: [
      { hora: '08:30', acao: 'agendar' }, { hora: '08:45', acao: 'agendar' },
      { hora: '17:00', acao: 'agendado', reg: '9005', cliente: 'Caio Teste', tel: '(11)90000-0936', serv: '2 serviços', valor: 'R$ 50,00',
        chips: ['SERVICO QUE NAO EXISTE'], texto: 'sem nada conhecido' },
      { hora: '18:00', acao: 'agendar' },
    ] },
  ],
  [D4]: [
    { id: '20', nome: 'Saulo', linhas: [
      { hora: '08:30', acao: 'realizado', reg: '9006', cliente: 'Antigo Teste', tel: '(11)90000-0937', serv: 'BARBA', valor: 'R$ 38,00' },
      { hora: '09:15', acao: 'agendado', reg: '9007', cliente: 'Novo Teste', tel: '(11)90000-0938', serv: 'BARBA', valor: 'R$ 38,00' },
      { hora: '10:00', acao: 'agendar' },
    ] },
  ],
  [D5]: [
    { id: '20', nome: 'Saulo', linhas: [
      { hora: '08:30', acao: 'agendar' }, { hora: '08:45', acao: 'agendar' }, { hora: '09:00', acao: 'agendar' },
    ] },
    // profissional com uma linha só no dia: a tabela pequena também é lida
    { id: '19', nome: 'Rangel', linhas: [
      { hora: '17:00', acao: 'agendado', reg: '9008', cliente: 'Solo Teste', tel: '(11)90000-0937', serv: 'BARBA', valor: 'R$ 38,00' },
    ] },
  ],
  [D6]: 'fechado',
  [D7]: 'fechado',
  [D8]: { lento: 8000, barbeiros: [
    { id: '20', nome: 'Saulo', linhas: [
      { hora: '08:30', acao: 'agendar' },
      { hora: '09:00', acao: 'agendado', reg: '9009', cliente: 'Lento Teste', tel: '(11)90000-0936', serv: 'BARBA', valor: 'R$ 38,00' },
      { hora: '09:45', acao: 'agendar' },
    ] },
  ] },
};

const PAGINA = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>AGENDA SERVIÇO</title>
<style>.modal{position:fixed;top:40px;left:40px;background:#fff;border:1px solid #000;padding:10px;display:none}
.modal.show{display:block}.blurAllReload{display:none}</style></head>
<body class="sidebar-mini">
<nav><a class="nav-link" href="#">Agenda</a><a class="nav-link" href="#">Horários Bloqueados</a></nav>
<input type="date" id="selectDate" value="${D1}">
<div class="blurAllReload" id="carregando">Carregando</div>
<div id="agenda"></div>
<div class="modal" id="modalVer"><div class="modal-content">
  <button type="button" class="close" data-dismiss="modal" id="fecharVer">×</button>
  <h5>Agendamento</h5><p id="verCliente"></p><p id="verTel"></p><div id="verServ"></div><p id="verTexto"></p>
  <button type="button" id="btEditar">Editar</button><button type="button" id="btExcluir">Excluir</button>
  <button type="button" id="btEncaixe">Encaixe</button>
</div></div>
<div class="modal" id="modalAgendar"><div class="modal-content"><h5>Bloquear horário</h5><button type="button" id="btAgendar">Agendar</button></div></div>
<script>
const DADOS = ${JSON.stringify(DADOS)};
window.__cliques = []; window.__perigo = []; window.__trocas = 0; window.__seq = 0;
const doDia = (dia) => { const d = DADOS[dia]; return d && d.lento ? d.barbeiros : d; };
function linha(b, l, dia) {
  const base = "toggleModalAgendar(this, '" + b.id + "', '" + l.hora + ":10', '" + dia + "', '" + l.acao + "'";
  if (l.acao === 'agendar') return '<tr class="transition-all! duration-200!" propcheckbox="" onclick="' + base + ')"><th scope="row">' + l.hora +
    ' <div class="checkBoxOpen"><input type="checkbox" class="selectHour" value="' + l.hora + ':10"></div></th><td></td></tr>';
  if (l.acao === 'desbloqueio') return '<tr class="blocked transition-all!" data-idbloqueio="' + l.reg + '" onclick="' + base + ", '" + l.reg + "', '" +
    l.ini + "', '" + l.fim + "', '" + b.nome + "', '" + l.nome + '\\')"><th scope="row">' + l.hora + '</th><td>' + l.nome + '</td></tr>';
  if (l.acao === 'estranho') return '<tr onclick="' + base + ')"><th scope="row">' + l.hora + '</th><td>' + l.texto + '</td></tr>';
  return '<tr class="' + (l.acao === 'agendado' ? 'agendado agendadoInAdministrativo' : 'realizado') + ' transition-all!" onclick="' + base + ", '" + l.reg +
    '\\')"><th scope="row">' + l.hora + '</th><td>' + l.cliente + '</td><td>' + l.tel + '</td><td>' + l.serv + '</td><td>' + l.valor + '</td><td>' + l.valor + '</td></tr>';
}
function html(dia) {
  const d = doDia(dia);
  if (!d || d === 'fechado') return '<h4>Sem horários para esta data!</h4>';
  return d.map((b) => '<div class="col"><h5>' + b.nome + '</h5><div><h6>Bloquear</h6><h6>Horários selecionados</h6>' +
    '<button type="button" class="perigo">Agenda inteira</button><button type="button" class="perigo">Bloquear</button>' +
    '<button type="button" class="perigo">Desbloquear</button></div><table><tbody>' +
    b.linhas.map((l) => linha(b, l, dia)).join('') + '</tbody></table></div>').join('');
}
function carregar(dia) {
  window.__trocas++;
  // dia "lento": a resposta demora, a tela não mostra o "carregando" e o que estava na tela fica (o caso perigoso)
  const n = ++window.__seq, lento = DADOS[dia] && DADOS[dia].lento;
  if (!lento) document.getElementById('carregando').style.display = 'block';
  setTimeout(() => { if (n !== window.__seq) return;
    document.getElementById('agenda').innerHTML = html(dia); document.getElementById('carregando').style.display = 'none'; }, lento || 120);
}
document.getElementById('selectDate').addEventListener('change', (e) => carregar(e.target.value));
function achar(dia, idBarb, hora) {
  const b = (Array.isArray(doDia(dia)) ? doDia(dia) : []).find((x) => x.id === idBarb);
  return b && b.linhas.find((l) => l.hora === hora.slice(0, 5));
}
function toggleModalAgendar(tr, idBarb, hora, dia, acao, reg) {
  window.__cliques.push({ acao, dia, hora: hora.slice(0, 5), reg: reg || null });
  if (acao === 'agendado' || acao === 'realizado') {
    const l = achar(dia, idBarb, hora);
    document.getElementById('verCliente').textContent = l.cliente;
    document.getElementById('verTel').textContent = l.tel;
    document.getElementById('verServ').innerHTML = (l.chips || [l.serv]).map((c) => '<span class="chip">' + c + '</span>').join(' ');
    document.getElementById('verTexto').textContent = l.texto || '';
    setTimeout(() => document.getElementById('modalVer').classList.add('show'), 60);
  } else {
    window.__perigo.push('abriu ' + acao);
    document.getElementById('modalAgendar').classList.add('show');
  }
}
document.getElementById('fecharVer').addEventListener('click', () => document.getElementById('modalVer').classList.remove('show'));
for (const id of ['btEditar', 'btExcluir', 'btEncaixe', 'btAgendar']) document.getElementById(id).addEventListener('click', () => window.__perigo.push(id));
document.addEventListener('click', (e) => { if (e.target.classList && e.target.classList.contains('perigo')) window.__perigo.push('botão ' + e.target.textContent); });
document.getElementById('agenda').innerHTML = html('${D1}');
</script></body></html>`;

// chrome.storage de mentira (o módulo roda na página, como na aba do painel)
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

async function novaPagina(browser, guardado) {
  const ctx = await browser.newContext({ acceptDownloads: true });
  await ctx.route('**/*', (rota) => {
    if (rota.request().url().startsWith(URL_AGENDA)) return rota.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: PAGINA });
    return rota.abort();
  });
  const page = await ctx.newPage();
  const erros = [];
  page.on('pageerror', (e) => erros.push(String(e)));
  await page.goto(URL_AGENDA);
  await page.addScriptTag({ content: CHROME_FALSO(guardado) });
  for (const f of ['agenda/regras.js', 'agenda/fonte-painel.js', 'agenda/exportar.js']) {
    await page.addScriptTag({ content: fs.readFileSync(path.join(EXT, f), 'utf8') });
  }
  return { ctx, page, erros };
}

(async () => {
  const browser = await chromium.launch();
  try {
    // ---------------------------------------------------------------- 1. exportação completa
    const catalogo = ['-CORTE DE CABELO', 'SOBRANCELHA', 'CABELO CLUBE', '-BARBA', 'Pezinho / acabamento'];
    let { ctx, page, erros } = await novaPagina(browser, { agTesteServicos: catalogo });
    const baixou = page.waitForEvent('download', { timeout: 120000 });
    const r = await page.evaluate((o) => globalThis.BMExportaAgenda.exportar(o), { de: D1, ate: D4 });
    const dl = await baixou;
    const arq = JSON.parse(fs.readFileSync(await dl.path(), 'utf8'));
    const g = await page.evaluate(() => ({ st: window.__guardado.agExpStatus, res: window.__guardado.agExpResultado, cliques: window.__cliques,
      perigo: window.__perigo, dia: document.getElementById('selectDate').value, modal: document.getElementById('modalVer').classList.contains('show'),
      rodando: !!globalThis.__bmExpRodando }));
    const ag = (id) => arq.agendamentos.find((a) => a.id === id);
    chk('exportou e baixou o arquivo com o nome certo', r.ok && dl.suggestedFilename() === `agendamentos-futuros-${D1}-a-${D4}.json`
      && arq.formato === 'demoi-agendamentos-futuros' && arq.versao === 1 && arq.de === D1 && arq.ate === D4 && arq.completo === true, { r, nome: dl.suggestedFilename() });
    chk('6 horários marcados (o já atendido fica de fora) e 2 bloqueios', arq.agendamentos.length === 6 && arq.bloqueios.length === 2
      && !ag('9006') && arq.resumo.agendamentos === 6 && arq.resumo.bloqueios === 2, arq.resumo);
    chk('horário simples: cliente, telefone, profissional, serviço sem o hífen e a hora da próxima linha',
      ag('9001') && ag('9001').dia === D1 && ag('9001').hora === '09:00' && ag('9001').ate === '09:45' && ag('9001').profissional === 'Saulo'
      && ag('9001').cliente === 'José Teste' && ag('9001').telefone === '(11)90000-0932' && JSON.stringify(ag('9001').servicos) === '["CORTE DE CABELO"]', ag('9001'));
    chk('"2 serviços": abriu o agendamento só para ler e trouxe os dois', ag('9002') && ag('9002').servico_texto === '2 serviços'
      && JSON.stringify(ag('9002').servicos) === '["CORTE DE CABELO","SOBRANCELHA"]' && ag('9002').ate === '10:45', ag('9002'));
    chk('"3 serviços" sem etiquetas: achou os nomes no texto da janela, na ordem', ag('9004')
      && JSON.stringify(ag('9004').servicos) === '["-BARBA","SOBRANCELHA","Pezinho / acabamento"]' && ag('9004').profissional === 'Rangel', ag('9004'));
    chk('serviço que não deu para ler fica vazio (o painel novo avisa) e é contado', ag('9005') && ag('9005').servicos.length === 0
      && arq.resumo.servicos_nao_lidos === 1 && ag('9005').ate === '18:00', { a: ag('9005'), r: arq.resumo });
    chk('último horário da tabela fica sem a hora da próxima linha; clube vem com o nome do serviço',
      ag('9003') && ag('9003').ate === '15:45' && JSON.stringify(ag('9003').servicos) === '["CABELO CLUBE"]' && ag('9007') && ag('9007').ate === '10:00', ag('9003'));
    const bl = (id) => arq.bloqueios.find((b) => b.id === id);
    chk('bloqueios: início, fim, profissional e nome', bl('501') && bl('501').hora === '12:00' && bl('501').fim === '14:00' && bl('501').nome === ''
      && bl('502') && bl('502').fim === '15:00' && bl('502').nome === 'REUNIAO' && bl('502').profissional === 'Saulo' && bl('502').dia === D1, arq.bloqueios);
    chk('dia fechado é marcado como fechado; os outros como lidos', arq.dias.length === 4 && arq.dias[1].dia === D2 && arq.dias[1].fechado === true
      && !arq.dias.some((d) => d.erro) && arq.dias[0].agendamentos === 4 && arq.dias[0].bloqueios === 2 && arq.resumo.dias_fechados === 1
      && arq.resumo.dias_com_agenda === 3 && arq.resumo.dias_nao_lidos.length === 0, arq.dias);
    chk('linha que não reconheceu vira aviso', arq.avisos.length === 1 && arq.avisos[0].hora === '10:00' && arq.avisos[0].profissional === 'Rangel', arq.avisos);
    chk('SÓ LEU: clicou apenas em agendamentos (3), nunca em horário livre, bloqueio, Editar, Excluir, Encaixe ou Bloquear',
      g.perigo.length === 0 && g.cliques.length === 3 && g.cliques.every((c) => c.acao === 'agendado')
      && g.cliques.map((c) => c.reg).sort().join(',') === '9002,9004,9005', { perigo: g.perigo, cliques: g.cliques });
    chk('no fim: agenda de volta no dia em que estava, nenhuma janela aberta, nada rodando', g.dia === D1 && !g.modal && !g.rodando, g);
    chk('guardou o arquivo e o resumo para o popup (com dia por dia)', g.res && g.res.agendamentos.length === 6 && g.st && g.st.pronto && !g.st.rodando
      && g.st.dias.length === 4 && /6 horário\(s\) marcado\(s\) e 2 bloqueio\(s\)/.test(g.st.texto), g.st);
    chk('linha não reconhecida: o resultado chama a atenção (vermelho, "ATENÇÃO") e o arquivo leva a contagem',
      g.st.classe === 'err' && /ATENÇÃO: 1 linha\(s\) da agenda NÃO entraram/.test(g.st.texto) && arq.resumo.linhas_nao_reconhecidas === 1, g.st);
    chk('sem erro de página', erros.length === 0, erros);
    await ctx.close();

    // ---------------------------------------------------------------- 2. sem ler os serviços: nenhum clique
    ({ ctx, page, erros } = await novaPagina(browser, { agTesteServicos: catalogo }));
    const r2 = await page.evaluate((o) => globalThis.BMExportaAgenda.exportar(o), { de: D1, ate: D1, lerServicos: false, baixar: false });
    const g2 = await page.evaluate(() => ({ res: window.__guardado.agExpResultado, cliques: window.__cliques, perigo: window.__perigo }));
    chk('sem "ler os serviços": não clica em nada e os horários com mais de um serviço ficam para conferir',
      r2.ok && g2.cliques.length === 0 && g2.perigo.length === 0 && g2.res.resumo.servicos_nao_lidos === 2 && g2.res.agendamentos.length === 4, { r2, c: g2.cliques });
    await ctx.close();

    // ---------------------------------------------------------------- 3. recusas e conexão duplicada
    ({ ctx, page, erros } = await novaPagina(browser, {}));
    const hoje = await page.evaluate(() => globalThis.RegrasAgenda.agoraBR().dia);
    const rec = await page.evaluate(async ([d1, d4]) => ({
      vazio: await globalThis.BMExportaAgenda.exportar({}),
      passado: await globalThis.BMExportaAgenda.exportar({ de: '2020-01-01', ate: d1 }),
      invertido: await globalThis.BMExportaAgenda.exportar({ de: d4, ate: d1 }),
      longo: await globalThis.BMExportaAgenda.exportar({ de: d1, ate: '2031-03-04' }),
    }), [D1, D4]);
    chk('recusa pedido sem dias, com dia passado, invertido ou comprido demais (sem tocar na agenda)',
      !rec.vazio.ok && !rec.passado.ok && !rec.invertido.ok && !rec.longo.ok && (await page.evaluate(() => window.__trocas)) === 0, { rec, hoje });
    await page.evaluate(() => { const d = document.createElement('div'); d.id = 'dup'; d.textContent = 'Existem conexões diferentes abertas'; document.body.appendChild(d);
      const b = document.createElement('button'); b.textContent = 'Atualizar a página'; b.onclick = () => window.__perigo.push('atualizar'); document.body.appendChild(b); });
    const r3 = await page.evaluate((o) => globalThis.BMExportaAgenda.exportar(o), { de: D1, ate: D4, baixar: false });
    const g3 = await page.evaluate(() => ({ st: window.__guardado.agExpStatus, res: window.__guardado.agExpResultado, perigo: window.__perigo, cliques: window.__cliques, trocas: window.__trocas }));
    chk('"Existem conexões diferentes abertas": para na hora, não clica em nada e não gera arquivo',
      !r3.ok && g3.perigo.length === 0 && g3.cliques.length === 0 && g3.trocas === 0 && !g3.res, { r3, g3 });
    await ctx.close();

    // ---------------------------------------------------------------- 4. parar no meio
    ({ ctx, page, erros } = await novaPagina(browser, { agTesteServicos: catalogo }));
    const r4 = await page.evaluate(async ([d1, d4]) => {
      const p = globalThis.BMExportaAgenda.exportar({ de: d1, ate: d4, baixar: false });
      const rodandoNoMeio = await new Promise((ok) => setTimeout(() => ok(globalThis.BMExportaAgenda.rodando()), 300));
      const segunda = await globalThis.BMExportaAgenda.exportar({ de: d1, ate: d4, baixar: false });
      await chrome.storage.local.set({ agExpParar: Date.now() });
      return { rodandoNoMeio, segunda, fim: await p };
    }, [D1, D4]);
    const g4 = await page.evaluate(() => ({ res: window.__guardado.agExpResultado, st: window.__guardado.agExpStatus, rodando: !!globalThis.__bmExpRodando }));
    chk('enquanto roda, uma segunda exportação é recusada', r4.rodandoNoMeio === true && !r4.segunda.ok && /já está rodando/.test(r4.segunda.motivo), r4);
    chk('"Parar": termina, avisa que o arquivo está incompleto e libera a aba', !g4.rodando && g4.st && !g4.st.rodando
      && (g4.res ? g4.res.completo === false && /Parado antes do fim/.test(g4.st.texto) : /Parado/.test(g4.st.texto)), { st: g4.st, completo: g4.res && g4.res.completo });
    await ctx.close();

    // ---------------------------------------------------------------- 4b. tabela pequena, "fechado" conferido e dia lento
    ({ ctx, page, erros } = await novaPagina(browser, { agTesteServicos: catalogo }));
    const r7 = await page.evaluate((o) => globalThis.BMExportaAgenda.exportar(o), { de: D5, ate: D8, lerServicos: false, baixar: false });
    const g7 = await page.evaluate(() => ({ res: window.__guardado.agExpResultado, st: window.__guardado.agExpStatus, cliques: window.__cliques, perigo: window.__perigo }));
    const a7 = (id) => g7.res && g7.res.agendamentos.find((a) => a.id === id);
    const d7 = (dia) => (g7.res ? g7.res.dias : []).find((d) => d.dia === dia) || {};
    chk('profissional com uma linha só no dia: a tabela pequena é lida e o horário entra no arquivo',
      r7.ok && a7('9008') && a7('9008').profissional === 'Rangel' && a7('9008').hora === '17:00' && d7(D5).agendamentos === 1 && !d7(D5).erro, { r7, dias: g7.res && g7.res.dias });
    chk('dois dias fechados em seguida: o segundo é conferido (vai a um dia com agenda e volta) e fica como fechado',
      d7(D6).fechado === true && d7(D7).fechado === true && !d7(D6).erro && !d7(D7).erro, g7.res && g7.res.dias);
    chk('dia lento depois de um fechado: o aviso "Sem horários" que ficou na tela não engana; o horário entra no arquivo',
      d7(D8).fechado === false && !d7(D8).erro && d7(D8).agendamentos === 1 && a7('9009') && a7('9009').cliente === 'Lento Teste'
      && g7.res.completo === true && g7.res.resumo.dias_fechados === 2 && g7.res.resumo.agendamentos === 2
      && g7.cliques.length === 0 && g7.perigo.length === 0 && erros.length === 0, { dias: g7.res && g7.res.dias, st: g7.st && g7.st.texto, erros });
    // o horário mudou de dono: com o número do agendamento, a janela de outro cliente não é aberta
    const r8 = await page.evaluate(async (d1) => {
      const F = globalThis.FonteAgenda || globalThis.BMFonteAgenda;
      await F.lerAgenda(d1);
      const antes = window.__cliques.length;
      const outro = await F.lerAgendamento(d1, 'Saulo', '09:45', [], '1234');
      const meio = window.__cliques.length;
      const certo = await F.lerAgendamento(d1, 'Saulo', '09:45', ['-CORTE DE CABELO', 'SOBRANCELHA'], '9002');
      return { outro, clicouOutro: meio - antes, certo, clicouCerto: window.__cliques.length - meio, perigo: window.__perigo };
    }, D1);
    chk('ler os serviços pelo número do agendamento: se o horário agora é de outro, não abre; se é o mesmo, abre e lê',
      r8.outro && r8.outro.ok === false && /outro agendamento/.test(r8.outro.motivo) && r8.clicouOutro === 0
      && r8.certo && r8.certo.ok === true && r8.certo.servicos.length === 2 && r8.clicouCerto === 1 && r8.perigo.length === 0, r8);
    await ctx.close();

    // ---------------------------------------------------------------- 5. pedaços que não dependem da página
    ({ ctx, page, erros } = await novaPagina(browser, {}));
    const u = await page.evaluate(() => {
      const E = globalThis.BMExportaAgenda;
      const leitura = { dia: '2030-03-04', barbeiros: [{ nome: ' Saulo ', idBarbeiro: '20', horarios: [
        { hora: '10:00', estado: 'ocupado', idAgendamento: 7, nome: 'A', telefone: '(11)90000-0932', servico: 'BARBA', onclick: { acao: 'agendado' } },
        { hora: '09:00', estado: 'ocupado', idAgendamento: 6, nome: 'B', telefone: null, servico: '', onclick: { acao: 'agendado' } },
        { hora: '11:00', estado: 'bloqueado', nome: 'X', onclick: { idRegistro: '5', inicio: '11:00', fim: '12:00' } },
        { hora: '11:15', estado: 'bloqueado', nome: 'X', onclick: { idRegistro: '5', inicio: '11:00', fim: '12:00' } },
        { hora: '13:00', estado: 'bloqueado', nome: '', onclick: null },
      ] }] };
      return { x: E.extrairDoDia(leitura, { dia: '2030-03-04', hora: '09:30' }),
        t: E.servicosDoTexto('Cliente fez -CORTE DE CABELO + SOBRANCELHAS e depois corte de cabelo', ['CORTE DE CABELO', 'CORTE DE CABELO + SOBRANCELHAS', 'BARBA']),
        dias: E.listaDeDias('2030-02-27', '2030-03-02') };
    });
    chk('o que já passou hoje não entra; ordena por hora; bloqueio repetido em várias linhas entra uma vez; bloqueio sem fim vira aviso',
      u.x.agendamentos.length === 1 && u.x.agendamentos[0].id === '7' && u.x.agendamentos[0].ate === '11:00' && u.x.agendamentos[0].profissional === 'Saulo'
      && u.x.bloqueios.length === 1 && u.x.bloqueios[0].fim === '12:00' && u.x.avisos.length === 1, u.x);
    chk('nomes no texto: o mais comprido primeiro, sem contar duas vezes; dias atravessam o mês',
      JSON.stringify(u.t) === '["CORTE DE CABELO + SOBRANCELHAS","CORTE DE CABELO"]' && u.dias.join(',') === '2030-02-27,2030-02-28,2030-03-01,2030-03-02', u);
    await ctx.close();

    // ---------------------------------------------------------------- 6. a tela do popup (chrome de mentira)
    {
      const ctx6 = await browser.newContext({ acceptDownloads: true });
      const pg = await ctx6.newPage();
      const erros6 = [];
      pg.on('pageerror', (e) => erros6.push(String(e)));
      await pg.addInitScript(() => {
        window.__guardado = {}; window.__ouvintes = []; window.__exec = []; window.__rodando = false; window.__pedido = null;
        const local = {
          get: async (k) => { const ks = typeof k === 'string' ? [k] : k; const o = {}; for (const x of ks) if (x in window.__guardado) o[x] = window.__guardado[x]; return o; },
          set: async (o) => { const mud = {}; for (const k of Object.keys(o)) { mud[k] = { newValue: o[k] }; window.__guardado[k] = o[k]; } for (const f of window.__ouvintes) f(mud, 'local'); },
          remove: async (k) => { for (const x of [].concat(k)) delete window.__guardado[x]; },
        };
        window.chrome = {
          tabs: { query: async (q) => (q.url ? [{ id: 7, url: 'https://agendas.link/painel-adm/public/pages/agenda/agenda.php' }] : []) },
          storage: { local, onChanged: { addListener: (f) => window.__ouvintes.push(f) } },
          scripting: { executeScript: async (o) => {
            if (o.files) { window.__exec.push(o.files.join(',')); return []; }
            if (/__bmExpRodando/.test(String(o.func))) return [{ result: window.__rodando }];
            window.__pedido = o.args[0];
            const arq = { formato: 'demoi-agendamentos-futuros', versao: 1, de: o.args[0].de, ate: o.args[0].ate, agendamentos: [{ id: '1' }], bloqueios: [] };
            await local.set({ agExpResultado: arq });
            await local.set({ agExpStatus: { texto: 'Pronto.\n1 horário(s) marcado(s) e 0 bloqueio(s).', classe: 'ok', rodando: false, pronto: true, segundos: 12,
              dias: [{ dia: o.args[0].de, agendamentos: 1, bloqueios: 0, fechado: false }, { dia: o.args[0].ate, agendamentos: 0, bloqueios: 0, fechado: true }],
              avisos: [{ dia: o.args[0].de, hora: '10:00', profissional: 'Rangel', texto: 'linha que não reconheci' }] } });
            return [{ result: { ok: true } }];
          } },
        };
      });
      await pg.goto('file://' + path.join(EXT, 'exportar.html'));
      await pg.waitForFunction(() => document.getElementById('aba').textContent.includes('encontrada'));
      const ini = await pg.evaluate(() => ({ de: document.getElementById('de').value, ate: document.getElementById('ate').value,
        hoje: globalThis.RegrasAgenda.agoraBR().dia, baixar: document.getElementById('baixar').hidden, ler: document.getElementById('lerServicos').checked }));
      const dif = Math.round((new Date(ini.ate + 'T00:00:00Z') - new Date(ini.de + 'T00:00:00Z')) / 86400000);
      chk('popup: acha a aba, começa de hoje até 60 dias, com "ler os serviços" marcado e sem arquivo para baixar',
        ini.de === ini.hoje && dif === 60 && ini.baixar === true && ini.ler === true, ini);
      await pg.click('#exportar');
      await pg.waitForFunction(() => !document.getElementById('baixar').hidden);
      const dep = await pg.evaluate(() => ({ msg: document.getElementById('msg').textContent, cls: document.getElementById('msg').className,
        dias: document.querySelectorAll('#dias tr').length, fechado: document.getElementById('dias').textContent.includes('fechado'),
        avisos: document.querySelectorAll('#avisos .aviso').length, exec: window.__exec, pedido: window.__pedido,
        parar: document.getElementById('parar').hidden, exportar: document.getElementById('exportar').disabled }));
      chk('popup: injeta os 3 módulos na aba, manda os dias e mostra o resultado, o dia por dia e os avisos',
        dep.exec[0] === 'agenda/regras.js,agenda/fonte-painel.js,agenda/exportar.js' && dep.pedido.de === ini.de && dep.pedido.ate === ini.ate
        && dep.pedido.lerServicos === true && /Pronto\./.test(dep.msg) && /Levou 12 segundos/.test(dep.msg) && /ok/.test(dep.cls)
        && dep.dias === 2 && dep.fechado && dep.avisos === 1 && dep.parar === true && dep.exportar === false, dep);
      const b6 = pg.waitForEvent('download', { timeout: 20000 });
      await pg.click('#baixar');
      const d6 = await b6;
      chk('popup: "Baixar o arquivo" baixa de novo com o nome certo', d6.suggestedFilename() === `agendamentos-futuros-${ini.de}-a-${ini.ate}.json`
        && JSON.parse(fs.readFileSync(await d6.path(), 'utf8')).formato === 'demoi-agendamentos-futuros', d6.suggestedFilename());
      await pg.click('#apagar');
      const ap = await pg.evaluate(() => ({ tem: 'agExpResultado' in window.__guardado, baixar: document.getElementById('baixar').hidden }));
      chk('popup: "Apagar" tira o arquivo guardado na extensão', !ap.tem && ap.baixar === true && erros6.length === 0, { ap, erros6 });
      await ctx6.close();
    }
  } catch (e) {
    chk('o teste rodou até o fim', false, String(e && e.stack || e));
  } finally {
    await browser.close();
  }
  for (const [s, n, i] of R) if (s !== 'ok') console.log('FALHA', n, i);
  console.log(`RESULTADO ${R.filter((x) => x[0] === 'ok').length} ok / ${R.filter((x) => x[0] !== 'ok').length} falhas`);
  process.exit(R.some((x) => x[0] !== 'ok') ? 1 : 0);
})();
