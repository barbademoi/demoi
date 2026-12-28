// Painel no navegador (058): vender assinatura pela comanda (dono e equipe, com e sem telefone, com link de pagamento).
// Roda num banco só dele (PGDATABASE). Clientes de mentira 35 99999-0890 a 0894. InfinitePay de mentira: nada sai daqui.
const { chromium } = require('playwright');
const m = require('./mock.js');
const OUT = (process.env.OUT || require('os').tmpdir()) + '/';
const ARQ = require('path').join(__dirname, '..', 'admin', 'index.html');
const HOST = 'https://painel.test/', PIN = 'TROQUE-ESTA-SENHA';
const R = []; let page; const erros = [];
async function passo(nome, fn) {
  try { await page.$$eval('.toast', (els) => els.forEach((e) => e.remove())).catch(() => {}); await fn(); R.push(['ok', nome]); } catch (e) {
    R.push(['FALHA', nome, String(e.message || e).split('\n')[0].slice(0, 700)]);
    try { await page.screenshot({ path: OUT + 'falha-vp-' + R.length + '.png' }); } catch { /* sem foto */ }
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
  const DAVI = await id('ag_barbeiros', 'Davi'), CAIQUE = await id('ag_barbeiros', 'Caique');
  const CARTAO = await id('ag_formas_pagamento', 'Cartão Crédito');
  // horários de mentira para daqui a alguns dias (a próxima quarta), cada um com o que está à venda hoje
  const DIA = (await q("select to_char(d, 'YYYY-MM-DD') d from generate_series(ag_hoje() + 1, ag_hoje() + 7, '1 day') d where extract(dow from d) = 3"))[0].d;
  const cria = async (nome, tel, barb, h, status, servs) => (await q(`with a as (insert into ag_agendamentos(barbearia_id, barbeiro_id, cliente_nome, cliente_telefone, cliente_chave, data, inicio, fim, duracao_min, status, origem)
      values ('${B}', $1, $2, $3::text, case when $3::text = '' then 'sem:' || gen_random_uuid() else ag_chave($3::text) end, $4::date, $5::time, $5::time + interval '1 hour', 60, $6, 'painel') returning id),
    i as (insert into ag_agendamento_servicos(agendamento_id, servico_id, nome, duracao_min, preco, tipo, is_clube) select a.id, s.id, s.nome, s.duracao_min, s.preco, case when s.is_adicional then 'adicional' else 'principal' end, s.is_clube
      from a, ag_servicos s where s.barbearia_id = '${B}' and s.nome = any($7::text[]))
    select id from a`, [barb, nome, tel, DIA, h, status, servs]))[0].id;
  const UM = await cria('Vp Um', '35999990890', DAVI, '09:00', 'confirmado', ['Corte de cabelo', 'Pezinho / acabamento']);
  const DOIS = await cria('Vp Dois', '', DAVI, '10:00', 'confirmado', ['Barba']);
  const TRES = await cria('Vp Três', '35999990892', CAIQUE, '10:00', 'confirmado', ['Corte de cabelo']);
  const QUATRO = await cria('Vp Quatro', '35999990893', DAVI, '14:00', 'confirmado', ['Corte de cabelo']);
  const FEITO = await cria('Vp Feito', '35999990894', DAVI, '15:00', 'concluido', ['Corte de cabelo']);
  await q("update ag_servicos set desconto_clube = 10 where nome = 'Pezinho / acabamento'");
  await q("insert into ag_pag_config(barbearia_id, infinitetag, ativo) values ($1, 'loja-de-mentira', true) on conflict (barbearia_id) do update set infinitetag = excluded.infinitetag, ativo = true", [B]);
  const { criarHandler } = await import('../supabase/functions/ag-pagamento/logica.ts');
  const links = [];
  m.funcao('ag-pagamento', criarHandler({ rpc: (fn, args) => m.rpcComo('service_role', fn, args), funcaoUrl: 'https://pibuakgjfphxlhvcilwv.supabase.co/functions/v1/ag-pagamento',
    buscar: async (u, o) => { links.push(JSON.parse(o.body)); return Response.json({ url: 'https://checkout.infinitepay.io/de-mentira' }); }, log: () => {} }));

  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: +(process.env.DPR || 1) });
  page = await ctx.newPage(); page.setDefaultTimeout(5000);
  page.on('pageerror', (e) => erros.push('pageerror: ' + e.message));
  page.on('console', (c) => { if (c.type() === 'error' && !/status of 404/.test(c.text())) erros.push('console: ' + c.text()); });
  await m.rotear(page); await m.servir(page, HOST, ARQ); await page.goto(HOST);
  await page.evaluate(() => localStorage.setItem('demoi_push_dica', '1'));
  await page.fill('#pin', PIN); await page.click('#btnEntrar'); await page.waitForSelector('#app:not([hidden]) .dbar');
  const dia = async () => { await fechaTudo(); await page.$eval('#dPick', (el, v) => { el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); }, DIA); await ate((d) => typeof AG !== 'undefined' && AG.dia && AG.dia.data === d, DIA, 'dia'); };
  const abre = async (a) => { await fechaTudo(); await page.evaluate((x) => abrirAg(AG.dia.agendamentos.find((y) => y.id === x)), a); await page.waitForSelector('.ov .agcli'); };
  const contrato = async (tel) => (await q("select s.nome, s.valor::float v, s.cobranca c, s.dia_vencimento d, p.nome pl, s.status st, (select b.nome from ag_plano_vendas x join ag_barbeiros b on b.id = x.barbeiro_id where x.assinante_id = s.id) vend from ag_assinantes s join ag_planos p on p.id = s.plano_id where s.telefone_chave = ag_chave($1) and not s.excluido", [tel]))[0];
  const itens = async (a) => (await q("select string_agg(nome || ' ' || preco::float, ', ' order by nome) t from ag_agendamento_servicos where agendamento_id = $1", [a]))[0].t;
  await dia();

  await passo('comanda de quem não tem plano: "Vender assinatura" abre com o plano, os dados do cliente e a troca do serviço já prontos', async () => {
    await abre(UM); await page.waitForSelector('[data-a="vpl"]', { state: 'visible' }); await page.click('[data-a="vpl"]'); await page.waitForSelector('#vpPl');
    if (!/Cabelo \(ilimitado\)/.test(await texto('.vpo.on'))) throw new Error('plano: ' + await texto('.vpo.on'));
    if (await page.inputValue('#vpN') !== 'Vp Um' || await page.inputValue('#vpT') !== '(35) 99999-0890') throw new Error('dados do cliente');
    if (await page.inputValue('#vpQ') !== DAVI) throw new Error('vendedor deveria vir com o profissional da comanda');
    if (await page.$eval('#vpS', (e) => e.selectedOptions[0].textContent) !== 'Cabelo Clube') throw new Error('serviço do plano');
    if ((await page.$$('[data-sai]')).length !== 1 || !(await page.isChecked('[data-sai]'))) throw new Error('o corte deveria sair e o adicional ficar');
    const t = await texto('#vpTo'); if (!/→ R\$ [\d,]+/.test(t)) throw new Error(t);
    if (!/Vender e receber R\$ 79,90/.test(await texto('#vpOk'))) throw new Error(await texto('#vpOk'));
    await page.screenshot({ path: OUT + 'vp-1.png' }); await page.$eval('#vpOk', (e) => e.scrollIntoView()); await page.screenshot({ path: OUT + 'vp-2.png' });
  });
  await passo('trocar o plano troca o preço e o serviço; tirar a marca avisa do serviço em dobro', async () => {
    await page.click('.vpo:has-text("Cabelo + Barba (ilimitado)")'); await tem('#vpOk', /129,90/);
    if (await page.inputValue('#vpN') !== 'Vp Um' || !(await page.isChecked('[data-sai]'))) throw new Error('perdeu o que estava preenchido');
    await page.uncheck('[data-sai]'); if (!(await page.isVisible('#vpAv'))) throw new Error('sem o aviso'); await page.check('[data-sai]'); if (await page.isVisible('#vpAv')) throw new Error('aviso ficou');
    await page.click('.vpo:has-text("Cabelo (ilimitado)")'); await tem('#vpOk', /79,90/);
  });
  await passo('sem escolher quem cobra os próximos meses, não vende', async () => {
    await page.click('#vpOk'); await tem('#vpE', /Escolha quem cobra/); if (await contrato('35999990890')) throw new Error('vendeu');
  });
  await passo('vender recebendo no cartão: contrato, mensalidade recebida com taxa, vendedor e a comanda já no plano', async () => {
    await page.fill('#vpN', 'Vp Um da Silva'); await page.selectOption('#vpF', CARTAO); await tem('#vpTx', /Taxa dessa forma/); await page.selectOption('#vpQ', CAIQUE);
    await page.click('#vpC [data-v="manual"]'); await page.fill('#vpD', '10'); await page.click('#vpOk'); await toast(/Assinatura vendida: Cabelo \(ilimitado\), R\$ 79,90 recebido \(Cartão Crédito\)/);
    await page.waitForSelector('#agPlB'); await tem('#agPlB', /Cabelo \(ilimitado\).*Vence dia 10\//); if (await page.isVisible('[data-a="vpl"]')) throw new Error('o botão deveria sumir');
    const c = await contrato('35999990890'); if (JSON.stringify(c) !== JSON.stringify({ nome: 'Vp Um da Silva', v: 79.9, c: 'manual', d: 10, pl: 'Cabelo (ilimitado)', st: 'ativo', vend: 'Caique' })) throw new Error(JSON.stringify(c));
    const r = (await q("select valor::float v, forma_nome f, taxa_valor::float > 0 t from ag_clube_receb where assinante_chave = ag_chave('35999990890')")); if (r.length !== 1 || r[0].v !== 79.9 || r[0].f !== 'Cartão Crédito' || !r[0].t) throw new Error(JSON.stringify(r));
    const pz = (await q("select round(preco * 0.9, 2)::float p from ag_servicos where nome = 'Pezinho / acabamento'"))[0].p;
    if (await itens(UM) !== 'Cabelo Clube 0, Pezinho / acabamento ' + pz) throw new Error(await itens(UM));
    await page.screenshot({ path: OUT + 'vp-3-comanda.png' });
  });
  await passo('comanda sem telefone: pede o número, vende em aberto e guarda o número na comanda', async () => {
    await abre(DOIS); await page.click('[data-a="vpl"]'); await page.waitForSelector('#vpPl');
    if (!/Barba \(ilimitado\)/.test(await texto('.vpo.on'))) throw new Error('plano: ' + await texto('.vpo.on'));
    if (!(await page.$eval('#vpC [data-v="manual"]', (e) => e.classList.contains('on')))) throw new Error('deveria lembrar a última escolha');
    await page.click('#vpR [data-v="depois"]'); await page.uncheck('#vpU'); if (await page.$('#vpS')) throw new Error('a troca deveria sumir');
    await page.click('#vpOk'); await tem('#vpE', /Telefone inválido/); await page.fill('#vpT', '35999990891'); await page.click('#vpC [data-v="agenda_servico"]');
    if (await page.inputValue('#vpT') !== '(35) 99999-0891') throw new Error('perdeu o telefone');
    await page.click('#vpOk'); await toast(/Assinatura vendida: Barba \(ilimitado\), R\$ 84,90 em aberto/); await tem('.agcli', /99999-0891/);
    if (await itens(DOIS) !== 'Barba ' + (await q("select preco::float p from ag_servicos where nome = 'Barba'"))[0].p) throw new Error(await itens(DOIS));
    if ((await q("select count(*)::int n from ag_clube_receb where assinante_chave = ag_chave('35999990891')"))[0].n) throw new Error('recebeu sem receber');
  });
  await passo('"Mandar link" vende, gera o link da mensalidade e deixa a cobrança com a barbearia', async () => {
    await abre(TRES); await page.click('[data-a="vpl"]'); await page.waitForSelector('#vpR [data-v="link"]'); await page.click('#vpR [data-v="link"]');
    if (!(await page.$eval('#vpC [data-v="manual"]', (e) => e.classList.contains('on')))) throw new Error('com o link, quem cobra é a barbearia');
    await page.click('#vpOk'); await page.waitForSelector('#lpU'); if (!/de-mentira/.test(await page.inputValue('#lpU')) || !/79,90/.test(await texto('.lkval'))) throw new Error('link');
    if (links.length !== 1 || (await contrato('35999990892')).c !== 'manual') throw new Error('contrato');
  });
  await passo('atendimento finalizado: vende sem mexer nele, e quem já tem plano não vê o botão', async () => {
    const antes = await itens(FEITO); await abre(FEITO); await page.click('[data-a="vpl"]'); await page.waitForSelector('#vpPl');
    if (await page.$('#vpU') || !/já foi finalizado/.test(await texto('#vpB'))) throw new Error('não deveria trocar serviço');
    await page.click('#vpOk'); await toast(/Assinatura vendida/); if (await itens(FEITO) !== antes) throw new Error('mexeu na comanda');
    await abre(UM); await page.waitForSelector('#agPlB'); if (await page.isVisible('[data-a="vpl"]')) throw new Error('quem tem plano vê o botão');
  });
  await passo('equipe: sem o acesso não aparece; com "Vender assinatura" vende só no nome dele e pelo preço do plano', async () => {
    const cria2 = async (perms) => { const r = await page.evaluate((x) => adm('usuario_salvar', x), { nome: 'Davi', login: 'davivp', senha: 'tesoura1', barbeiro_id: DAVI, ativo: true, perms }); return r; };
    let r = await cria2({ agendar: true, finalizar: true }); if (!r.ok) throw new Error(JSON.stringify(r));
    const entra = async () => { await page.evaluate(() => { localStorage.removeItem('demoi_adm_pin'); sessionStorage.removeItem('demoi_adm_pin'); }); await page.goto(HOST + '?e' + Math.random()); await page.waitForSelector('#login:not([hidden])');
      await page.click('#lQuem [data-q="equipe"]'); await page.fill('#lUsu', 'davivp'); await page.fill('#pin', 'tesoura1'); await page.click('#btnEntrar'); await page.waitForSelector('#app:not([hidden]) .dbar'); await dia(); };
    await entra(); await abre(QUATRO); await page.waitForTimeout(500); if (await page.$('[data-a="vpl"]')) throw new Error('apareceu sem o acesso');
    await q("update ag_usuarios set perms = perms || '{\"vender_plano\":true}' where nome = 'Davi'"); await entra(); await abre(QUATRO); await page.click('[data-a="vpl"]'); await page.waitForSelector('#vpPl');
    if (await page.$('#vpV')) throw new Error('não deveria mudar o valor');
    const op = await page.$$eval('#vpQ option', (e) => e.map((x) => x.textContent)); if (op.join('|') !== 'Ninguém (ou não sei)|Davi') throw new Error(op.join('|'));
    const no = await page.evaluate((x) => adm('comanda_vender_plano', { id: x, plano_id: D.planos.find((p) => p.ativo).id, valor: '1.00' }), QUATRO); if (no.motivo !== 'permissao') throw new Error(JSON.stringify(no));
    await page.click('#vpC [data-v="manual"]'); await page.click('#vpOk'); await toast(/Assinatura vendida/);
    const c = await contrato('35999990893'); if (!c || c.vend !== 'Davi' || c.v !== 79.9) throw new Error(JSON.stringify(c));
  });
  await passo('acesso da equipe: a ficha do profissional tem "Vender assinatura pela comanda"', async () => {
    if (!(await page.evaluate(() => PERMS.some((p) => p[0] === 'vender_plano')))) throw new Error('sem a opção');
  });
  await passo('cabe no celular, nos dois temas', async () => {
    await page.evaluate(() => { localStorage.removeItem('demoi_adm_pin'); }); await page.setViewportSize({ width: 390, height: 844 }); await page.goto(HOST + '?c1'); await page.waitForSelector('#login:not([hidden])');
    await page.click('#lQuem [data-q="dono"]').catch(() => {}); await page.fill('#pin', PIN); await page.click('#btnEntrar'); await page.waitForSelector('#app:not([hidden]) .dbar'); await dia();
    await q("update ag_agendamentos set cliente_telefone = '', cliente_chave = 'sem:x' where id = $1", [DOIS]); await dia(); await page.evaluate(() => carregarDia()); await abre(DOIS); await page.click('[data-a="vpl"]'); await page.waitForSelector('#vpPl');
    const l = await page.evaluate(() => { const s = document.querySelector('.ov:last-of-type .sheet'); return Math.max(document.documentElement.scrollWidth - innerWidth, s.scrollWidth - s.clientWidth); }); if (l > 0) throw new Error('passou ' + l + ' px');
    await page.screenshot({ path: OUT + 'vp-4-celular.png' }); await page.$eval('#vpOk', (e) => e.scrollIntoView()); await page.screenshot({ path: OUT + 'vp-5-celular.png' });
    await page.evaluate(() => trocarTema()); await page.screenshot({ path: OUT + 'vp-6-claro.png' }); await page.$eval('#vpPl', (e) => e.scrollIntoView()); await page.screenshot({ path: OUT + 'vp-7-claro.png' });
  });
  R.forEach((r) => console.log(r[0], r[1], r[2] || ''));
  console.log('erros de página:', erros.length ? erros.slice(0, 4).join(' | ') : 0);
  console.log('RESULTADO: ' + R.filter((r) => r[0] === 'ok').length + ' ok / ' + (R.filter((r) => r[0] !== 'ok').length + (erros.length ? 1 : 0)) + ' falhas');
  await browser.close(); await m.pool.end(); process.exit(R.some((r) => r[0] !== 'ok') || erros.length ? 1 : 0);
})();
