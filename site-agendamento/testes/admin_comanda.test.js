// Painel no navegador (060): comanda numa tela só e clube em vaga a mais. Roda num banco só dele (PGDATABASE).
// Clientes de mentira 35 99999-0860 a 0863.
const { chromium } = require('playwright');
const m = require('./mock.js');
const OUT = (process.env.OUT || require('os').tmpdir()) + '/';
const ARQ = require('path').join(__dirname, '..', 'admin', 'index.html');
const HOST = 'https://painel.test/', PIN = 'TROQUE-ESTA-SENHA';
const R = []; let page; const erros = [];
async function passo(nome, fn) {
  try { await page.$$eval('.toast', (els) => els.forEach((e) => e.remove())).catch(() => {}); await fn(); R.push(['ok', nome]); } catch (e) {
    R.push(['FALHA', nome, String(e.message || e).split('\n')[0].slice(0, 700)]);
    try { await page.screenshot({ path: OUT + 'falha-cm-' + R.length + '.png' }); } catch { /* sem foto */ }
    for (let i = 0; i < 4 && await page.$('.ov'); i++) { await page.keyboard.press('Escape'); await page.waitForTimeout(150); }
  }
}
const ate = async (fn, arg, txt) => page.waitForFunction(fn, arg, { timeout: 5000 }).catch(() => { throw new Error('não apareceu: ' + txt); });
const toast = (re) => ate((s) => { const e = [...document.querySelectorAll('.toast')].find((x) => new RegExp(s).test(x.textContent.replace(/\s+/g, ' '))); if (e) e.remove(); return !!e; }, re.source, 'toast ' + re);
const texto = (sel) => page.$eval(sel, (e) => e.textContent.replace(/\s+/g, ' ').trim());
const tem = (sel, re, txt) => ate(([s, r]) => { const e = document.querySelector(s); return !!e && new RegExp(r).test(e.textContent.replace(/\s+/g, ' ')); }, [sel, re.source], txt || re.source);
const fechaTudo = async () => { for (let i = 0; i < 4 && await page.$('.ov'); i++) { await page.keyboard.press('Escape'); await page.waitForTimeout(150); } };

(async () => {
  const q = async (sql, p) => (await m.pool.query(sql, p)).rows;
  const B = (await q('select barbearia_id from ag_config limit 1'))[0].barbearia_id;
  const id = async (t, n) => (await q(`select id from ${t} where nome = $1 and barbearia_id = $2`, [n, B]))[0].id;
  const DAVI = await id('ag_barbeiros', 'Davi'), CORTE = await id('ag_servicos', 'Corte de cabelo'), SOBR = await id('ag_servicos', 'Sobrancelha'), CLUBE = await id('ag_servicos', 'Cabelo Clube');
  const DIA = (await q("select to_char(d, 'YYYY-MM-DD') d from generate_series(ag_hoje() + 1, ag_hoje() + 7, '1 day') d where extract(dow from d) = 3"))[0].d;
  const PLANO = await id('ag_planos', 'Cabelo (ilimitado)');
  await q("insert into ag_produtos(barbearia_id, nome, preco, estoque, ativo) values ($1, 'Pomada Cm', 35, 9, true), ($1, 'Pente Cm', 10, 9, true)", [B]);
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: +(process.env.DPR || 1), hasTouch: true });
  page = await ctx.newPage(); page.setDefaultTimeout(5000);
  page.on('pageerror', (e) => erros.push('pageerror: ' + e.message));
  page.on('console', (c) => { if (c.type() === 'error' && !/status of 404/.test(c.text())) erros.push('console: ' + c.text()); });
  await m.rotear(page); await m.servir(page, HOST, ARQ); await page.goto(HOST);
  await page.evaluate(() => localStorage.setItem('demoi_push_dica', '1'));
  await page.fill('#pin', PIN); await page.click('#btnEntrar'); await page.waitForSelector('#app:not([hidden]) .dbar');
  const dia = async () => { await fechaTudo(); await page.$eval('#dPick', (el, v) => { el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); }, DIA); await ate((d) => typeof AG !== 'undefined' && AG.dia && AG.dia.data === d, DIA, 'dia'); await page.evaluate(() => carregarDia()); };
  const abre = async (a) => { await fechaTudo(); await page.evaluate((x) => abrirAg(AG.dia.agendamentos.find((y) => y.id === x)), a); await page.waitForSelector('.ov .agcli'); };
  const novo = async (nome, tel, h, servs) => { const r = await page.evaluate((d) => adm('agendar', d), { barbeiro_id: DAVI, data: DIA, inicio: h, servicos: servs, cliente_nome: nome, cliente_telefone: tel, obs: '' }); if (!r.ok) throw new Error(JSON.stringify(r)); await page.evaluate(() => carregarDia()); return r.id || (await q("select id from ag_agendamentos where cliente_nome = $1 order by criado_em desc limit 1", [nome]))[0].id; };
  const topo = () => page.$eval('.ov:last-of-type .sh h2', (e) => e.textContent), bt = (i) => page.click(`.ov:last-of-type [data-i="${i}"]`);
  const ag = async (a) => (await q("select to_char(inicio,'HH24:MI') i, status, total::float t, desconto::float d, clube_vaga v, (select string_agg(x.nome, '+' order by x.nome) from ag_agendamento_servicos x where x.agendamento_id = a.id) s, (select coalesce(sum(p.valor), 0)::float from ag_pagamentos p where p.agendamento_id = a.id) pg, (select count(*)::int from ag_vendas_produtos p where p.agendamento_id = a.id) pr from ag_agendamentos a where id = $1", [a]))[0];
  const passa = () => page.evaluate(() => { const s = document.querySelector('.ov:last-of-type .sheet'); return Math.max(document.documentElement.scrollWidth - innerWidth, s.scrollWidth - s.clientWidth); });
  await dia();
  const UM = await novo('Cm Um', '35999990860', '09:00', [CORTE]);

  await passo('comanda: tudo numa tela só, sem passar para outra; cabe no celular nos dois temas', async () => {
    await abre(UM);
    for (const s of ['#cSv .cml', '#cDesc', '#cTot', '#cPg select', '#cAddPg', '#cRec', '#cAddPr', '[data-a="srv"]', '[data-a="cli"]', '[data-a="tempo"]', '[data-a="obs"]', '[data-a="rem"]', '[data-a="falta"]', '[data-a="canc"]', '.cma.wa', '#cOk']) if (!(await page.isVisible('.ov ' + s))) throw new Error('faltou ' + s);
    if (await page.$('.ov [data-a="fin"]')) throw new Error('o botão da segunda tela continuou');
    if (!/Finalizar comanda · R\$ 40,00/.test((await texto('#cOk')).replace(/\u00a0/g, ' '))) throw new Error(await texto('#cOk'));
    await page.waitForTimeout(350); const r = await page.$eval('#cOk', (e) => { const b = e.getBoundingClientRect(); return b.bottom <= innerHeight && b.top > 0; }); if (!r) throw new Error('o Finalizar não fica à vista');
    if (await passa() > 0) throw new Error('passou da largura'); await page.waitForTimeout(250); await page.screenshot({ path: OUT + 'cm-1.png' });
    await page.evaluate(() => trocarTema()); await page.waitForTimeout(400); await page.screenshot({ path: OUT + 'cm-1-claro.png' }); await page.evaluate(() => trocarTema());
  });
  await passo('comanda: produto e serviço a mais em toques; o que foi lançado continua depois de salvar os serviços', async () => {
    await page.click('#cAddPr'); await page.fill('#esB', 'pomada'); if ((await page.$$('#esL .pk')).length !== 1) throw new Error('a busca não filtrou');
    await page.click('#esL .pkb'); await page.click('#esL .pkb'); await page.screenshot({ path: OUT + 'cm-2-produtos.png' }); await page.click('#esOk');
    await tem('#cTot', /110,00/); await page.fill('#cDesc', '10'); await tem('#cTot', /100,00/);
    await page.click('.ov [data-a="srv"]'); await page.click(`#esL [data-s="${SOBR}"]`); await page.click('#esOk');
    if (!(await page.isVisible('#cSrvAv'))) throw new Error('não avisou que os serviços mudaram');
    await page.waitForTimeout(200); await page.screenshot({ path: OUT + 'cm-3-lancada.png', fullPage: true });
    await page.click('#cSrvOk'); await toast(/Serviços atualizados/); await ate(() => document.querySelectorAll('.ov').length === 1 && document.querySelectorAll('#cSv .cml').length === 2, null, 'reabrir');
    if (await page.isVisible('#cSrvAv') || await page.inputValue('#cDesc') !== '10,00' || await page.inputValue('#cPr [data-pq]') !== '2') throw new Error('perdeu o produto ou o desconto');
    if ((await ag(UM)).s !== 'Corte de cabelo+Sobrancelha') throw new Error(JSON.stringify(await ag(UM)));
  });
  await passo('comanda: fechar com serviço trocado e não salvo pergunta; "Voltar" fica, "Sair sem salvar" não grava', async () => {
    await page.click('#cSv [data-sx="1"]'); await page.keyboard.press('Escape'); if (await topo() !== 'Serviços alterados') throw new Error(await topo());
    await bt(2); await page.waitForTimeout(150); if (!(await page.isVisible('#cSrvAv'))) throw new Error('fechou');
    await page.click('.ov .cmac [data-a="rem"]'); await toast(/Salve os serviços alterados antes/);
    await page.keyboard.press('Escape'); await bt(1); await ate(() => !document.querySelector('.ov'), null, 'fechar'); if ((await ag(UM)).s !== 'Corte de cabelo+Sobrancelha') throw new Error('gravou');
  });
  await passo('comanda: dividir o pagamento e finalizar dali mesmo; horário de outro dia pergunta antes', async () => {
    await abre(UM); await page.fill('#cDesc', '5'); await page.click('#cAddPg'); await page.fill('#cPg [data-pv="0"]', '20'); await page.fill('#cPg [data-pv="1"]', '1'); await tem('#cFalta', /Falta/);
    await page.click('#cAddPr'); await page.click('#esL .pkb:has-text("Pente Cm")'); await page.click('#esOk');
    const tot = await page.$eval('#cTot', (e) => +e.textContent.replace(/[^\d,]/g, '').replace(',', '.')); await page.fill('#cPg [data-pv="1"]', String(tot - 20).replace('.', ',')); await tem('#cFalta', /confere/);
    await page.click('#cOk'); await ate(() => document.querySelectorAll('.ov').length === 2, null, 'pergunta'); if (await topo() !== 'Finalizar antes do dia') throw new Error(await topo());
    await bt(1); if ((await ag(UM)).status !== 'confirmado') throw new Error('finalizou sem confirmar');
    await page.waitForTimeout(150); await page.click('#cOk'); await ate(() => document.querySelectorAll('.ov').length === 2, null, 'pergunta'); await bt(0); await toast(/finalizado/);
    const a = await ag(UM); if (a.status !== 'concluido' || a.t !== tot || a.pg !== tot || a.d !== 5 || a.pr !== 1) throw new Error(JSON.stringify(a));
    await abre(UM); await page.waitForTimeout(200); await page.screenshot({ path: OUT + 'cm-4-feita.png' });
  });
  await passo('comanda: WhatsApp abre numa folha própria com as mensagens prontas', async () => {
    await page.click('.ov .cma.wa'); await page.waitForSelector('.ov:last-of-type a[href*="wa.me"]'); if (await page.$('.ov:last-of-type #cOk')) throw new Error('folha errada');
  });

  // assinante e vaga a mais
  await q("insert into ag_assinantes(barbearia_id, nome, telefone, telefone_chave, plano_id, valor, status, dia_vencimento) values ($1, 'Cm Clube', '35999990861', ag_chave('35999990861'), $2, 79.9, 'ativo', 10)", [B, PLANO]);
  const rv = await page.evaluate((d) => adm('vaga_salvar', d), { barbeiro_id: DAVI, data: DIA, inicio: '19:00', fim: '20:30', visivel: 'avulso' });
  await passo('vaga a mais: tocar mostra agendar, editar e excluir; marcar avulso nela não pergunta nem sinaliza', async () => {
    await page.setViewportSize({ width: 1280, height: 900 }); await fechaTudo(); await page.click('button:has-text("Todos")'); if (!rv.ok) throw new Error(JSON.stringify(rv)); await fechaTudo(); await page.evaluate(() => carregarDia());
    await page.click(`.slot.vaga[data-b="${DAVI}"][data-livre="19:00"]`); await page.waitForSelector('#vgAg'); await page.waitForTimeout(200); await page.screenshot({ path: OUT + 'cm-5-vaga.png' });
    await fechaTudo(); const a = await novo('Cm Avulso', '35999990862', '19:45', [CORTE]); if ((await ag(a)).v) throw new Error('sinalizou avulso'); await q('delete from ag_agendamentos where id = $1', [a]); await page.evaluate(() => carregarDia());
  });
  let CL = null;
  await passo('clube na vaga a mais: pergunta uma vez; "Voltar" não marca; "Marcar" marca e a agenda e a comanda sinalizam', async () => {
    await page.click(`.slot.vaga[data-b="${DAVI}"][data-livre="19:00"]`); await page.click('#vgAg'); await page.waitForSelector('#fTel'); await page.fill('#fTel', '35999990861'); await page.waitForTimeout(600);
    if (!(await page.inputValue('#fNome'))) await page.fill('#fNome', 'Cm Clube');
    await page.check(`#fServs input[data-s="${CLUBE}"]`); await page.click('#fOk'); await ate(() => document.querySelectorAll('.ov').length === 2, null, 'pergunta');
    if (await topo() !== 'Clube na vaga a mais') throw new Error(await topo()); await page.waitForTimeout(200); await page.screenshot({ path: OUT + 'cm-6-pergunta.png' });
    await bt(1); await page.waitForTimeout(200); if ((await q("select count(*)::int n from ag_agendamentos where cliente_nome = 'Cm Clube'"))[0].n) throw new Error('marcou');
    await page.click('#fOk'); await ate(() => document.querySelectorAll('.ov').length === 2, null, 'pergunta de novo'); await bt(0); await toast(/Agendado/);
    CL = (await q("select id from ag_agendamentos where cliente_nome = 'Cm Clube'"))[0].id; if (!(await ag(CL)).v) throw new Error('sem a marca no banco');
    await page.waitForSelector(`#agCols [data-ag="${CL}"] .tag.vgc`); await abre(CL); await page.waitForSelector('.ov .cmtg .tag.vgc'); await page.waitForTimeout(300); await page.screenshot({ path: OUT + 'cm-7-clube.png' });
    if (await page.isVisible('#cPgO')) throw new Error('pagamento aparece sem cobrança');
  });
  await passo('clube na vaga a mais: remarcar para fora tira o sinal; remarcar de volta pergunta', async () => {
    const vai = async (h) => { await abre(CL); await page.click('.ov .cmac [data-a="rem"]'); await page.waitForSelector('#rH'); await page.$eval('#rH', (e, v) => { if (e.tagName === 'SELECT' && ![...e.options].some((o) => o.value === v)) e.add(new Option(v, v)); e.value = v; e.dispatchEvent(new Event('change', { bubbles: true })); }, h); await page.click('.ov:last-of-type .btn:not(.sec):not(.ghost)'); };
    await vai('10:00'); await toast(/[Rr]emarcado/); let a = await ag(CL); if (a.i !== '10:00' || a.v) throw new Error(JSON.stringify(a));
    await vai('19:15'); await ate(() => [...document.querySelectorAll('.ov .sh h2')].some((e) => e.textContent === 'Clube na vaga a mais'), null, 'pergunta'); await bt(0); await toast(/[Rr]emarcado/); a = await ag(CL); if (a.i !== '19:15' || !a.v) throw new Error(JSON.stringify(a));
  });
  await passo('clube na vaga a mais: com a opção desligada não pergunta, mas sinaliza', async () => {
    await q('update ag_agendamentos set status = $2 where id = $1', [CL, 'cancelado']); await page.goto(HOST + '#config'); await page.waitForSelector('#gCv', { state: 'attached' });
    await page.$eval('#gCv', (e) => { if (!e.checked) throw new Error('deveria vir ligada'); e.click(); }); await page.$eval('#gOk', (e) => e.click()); await toast(/[Ss]alv/);
    if ((await q('select clube_vaga_perguntar p from ag_config'))[0].p !== false) throw new Error('não salvou');
    await page.goto(HOST + '#agenda'); await page.waitForSelector('#agCols .colb'); await dia();
    if (!(await page.evaluate((d) => clubeNaVaga(d), { barbeiro_id: DAVI, data: DIA, inicio: '19:00', servicos: [CLUBE] })) || await page.$('.ov')) throw new Error('perguntou');
    const a = await novo('Cm Clube', '35999990861', '19:00', [CLUBE]); if (!(await ag(a)).v) throw new Error('não sinalizou');
  });
  await passo('equipe que só agenda: vê a comanda sem a parte de receber e troca o serviço como antes', async () => {
    const r = await page.evaluate((x) => adm('usuario_salvar', x), { nome: 'Davi', login: 'davicm', senha: 'tesoura1', barbeiro_id: DAVI, ativo: true, perms: { agendar: true, finalizar: false } }); if (!r.ok) throw new Error(JSON.stringify(r));
    const a = await novo('Cm Equipe', '35999990863', '11:00', [CORTE]);
    await page.evaluate(() => { localStorage.removeItem('demoi_adm_pin'); sessionStorage.removeItem('demoi_adm_pin'); }); await page.goto(HOST + '?e1'); await page.waitForSelector('#login:not([hidden])');
    await page.click('#lQuem [data-q="equipe"]'); await page.fill('#lUsu', 'davicm'); await page.fill('#pin', 'tesoura1'); await page.click('#btnEntrar'); await page.waitForSelector('#app:not([hidden]) .dbar'); await dia();
    await abre(a); if (await page.$('#cOk') || await page.$('#cDesc') || !/40,00/.test(await texto('.ov .tot'))) throw new Error('parte de receber');
    await page.click('.ov [data-a="srv"]'); await page.check(`#esL input[data-s="${SOBR}"]`); await page.click('#esOk'); await toast(/Serviços atualizados/);
  });
  R.forEach((r) => console.log(r[0], r[1], r[2] || ''));
  console.log('erros de página:', erros.length ? erros.slice(0, 4).join(' | ') : 0);
  console.log('RESULTADO: ' + R.filter((r) => r[0] === 'ok').length + ' ok / ' + (R.filter((r) => r[0] !== 'ok').length + (erros.length ? 1 : 0)) + ' falhas');
  await browser.close(); await m.pool.end(); process.exit(R.some((r) => r[0] !== 'ok') || erros.length ? 1 : 0);
})();
