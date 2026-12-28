// Painel no navegador (056): a tela BarberMeta (comparar, ligar, atualizar, histórico, desligar), o aviso de meta e "Quem vendeu o plano".
// Roda num banco só dele (PGDATABASE). BarberMeta de mentira (stub_barbermeta.sql), clientes de mentira 35 99999-0870 a 0879.
const { chromium } = require('playwright');
const m = require('./mock.js');
const OUT = (process.env.OUT || require('os').tmpdir()) + '/';
const ARQ = require('path').join(__dirname, '..', 'admin', 'index.html');
const HOST = 'https://painel.test/', PIN = 'TROQUE-ESTA-SENHA';
const R = []; let page; const erros = [];
async function passo(nome, fn) {
  try { await page.$$eval('.toast', (els) => els.forEach((e) => e.remove())).catch(() => {}); await fn(); R.push(['ok', nome]); } catch (e) {
    R.push(['FALHA', nome, String(e.message || e).split('\n')[0].slice(0, 700)]);
    try { await page.screenshot({ path: OUT + 'falha-bm-' + R.length + '.png' }); } catch { /* sem foto */ }
    for (let i = 0; i < 3 && await page.$('.ov'); i++) { await page.keyboard.press('Escape'); await page.waitForTimeout(150); }
  }
}
const ate = async (fn, arg, txt) => page.waitForFunction(fn, arg, { timeout: 9000 }).catch(() => { throw new Error('não apareceu: ' + txt); });
const toast = (re) => ate((s) => { const e = [...document.querySelectorAll('.toast')].find((x) => new RegExp(s).test(x.textContent)); if (e) e.remove(); return !!e; }, re.source, 'toast ' + re);
const texto = (sel) => page.$eval(sel, (e) => e.textContent.replace(/\s+/g, ' ').trim());
const tem = (sel, re, txt) => ate(([s, r]) => { const e = document.querySelector(s); return !!e && new RegExp(r).test(e.textContent.replace(/\s+/g, ' ')); }, [sel, re.source], txt || re.source);

(async () => {
  const q = async (sql, p) => (await m.pool.query(sql, p)).rows;
  const B = (await q('select barbearia_id from ag_config limit 1'))[0].barbearia_id;
  const barb = async (n) => (await q('select id, barbeiro_ref ref from ag_barbeiros where nome = $1 and barbearia_id = $2', [n, B]))[0];
  const DAVI = await barb('Davi'), CAIQUE = await barb('Caique');
  await q(`do $$ declare v_m uuid; v_c uuid; v_a uuid; mm int := extract(month from ag_hoje()); aa int := extract(year from ag_hoje()); begin
    insert into metas(barbearia_id, mes, ano, meta_coletiva, meta_coletiva_bronze) values ('${B}', mm, aa, 90000, 80000) returning id into v_m;
    insert into metas_individuais(meta_id, barbeiro_id, bronze_comm, prata_comm) values (v_m, '${DAVI.ref}', 500, 900);
    insert into lancamentos(barbearia_id, barbeiro_id, mes, ano, valor_faturamento, valor_comissao, comissao_acumulada, numero_atendimentos) values ('${B}', '${DAVI.ref}', mm, aa, 777, 333, 333, 9);
    insert into campanha(barbearia_id, mes, ano) values ('${B}', mm, aa) returning id into v_c;
    insert into campanha_servicos(campanha_id, nome, pontos, conta_como_assinatura) values (v_c, 'Assinatura vendida', 100, true);
    insert into ag_agendamentos(barbearia_id, barbeiro_id, cliente_nome, cliente_telefone, cliente_chave, data, inicio, fim, duracao_min, status, origem)
    values ('${B}', '${DAVI.id}', 'Bm Um', '35999990870', ag_chave('35999990870'), ag_hoje(), '08:00', '08:45', 45, 'concluido', 'painel') returning id into v_a;
    insert into ag_agendamento_servicos(agendamento_id, nome, duracao_min, preco, tipo, is_clube, valor_final, comissao_pct, comissao_valor) values (v_a, 'Corte de cabelo', 45, 40, 'principal', false, 40, 50, 20);
  end $$`);
  const tick = async () => { await q("update ag_bm_config set ultimo_em = now() - interval '1 hour'"); return (await q('select ag_bm_tick() n'))[0].n; };

  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: +(process.env.DPR || 1) });
  page = await ctx.newPage(); page.setDefaultTimeout(9000);
  page.on('pageerror', (e) => erros.push('pageerror: ' + e.message));
  page.on('console', (c) => { if (c.type() === 'error' && !/status of 404/.test(c.text())) erros.push('console: ' + c.text()); });
  await m.rotear(page); await m.servir(page, HOST, ARQ); await page.goto(HOST);
  await page.fill('#pin', PIN); await page.click('#btnEntrar'); await page.waitForSelector('#app:not([hidden]) .dbar');
  const abrir = async () => { await page.goto(HOST + '#agenda'); await page.waitForSelector('#agCols'); await page.goto(HOST + '#barbermeta'); await page.waitForSelector('#bmSt'); };

  await passo('BarberMeta: nasce desligado e mostra o que muda, sem gravar nada', async () => {
    await abrir(); await page.waitForSelector('#bmCmp .bmtb'); await tem('#bmCmp', /Além dos números/);
    const t = await texto('#bmCmp'), s = await texto('#bmSt');
    if (!/Desligado/.test(s) || !(await page.$('#bmOn')) || await page.$('#bmAg')) throw new Error(s);
    if (!/DaviR\$ 40,00lá: R\$ 777,00R\$ 20,00lá: R\$ 333,001lá: 9/.test(t)) throw new Error(t);
    if (!/números? mudam? ao ligar/.test(t) || /Bm Um|99999/.test(t)) throw new Error(t);
    if ((await q('select count(*)::int n from ag_bm_config'))[0].n || (await q('select valor_comissao::float v from lancamentos'))[0].v !== 333) throw new Error('a comparação gravou');
    await page.screenshot({ path: OUT + 'bm-1-antes.png', fullPage: true });
  });
  await passo('BarberMeta: ligar pede confirmação, leva as escolhas e deixa a atualização pedida', async () => {
    await page.uncheck('#bm_clientes'); await tem('#bmCmp', /Visitas de clientes[^V]*não vai/);
    await page.click('#bmOn'); await page.waitForSelector('.ov'); if (!/Ligar o painel ao BarberMeta/.test(await texto('.ov'))) throw new Error(await texto('.ov'));
    await page.click('.ov button:has-text("Ligar")'); await toast(/^Ligado/); await tem('#bmSt', /Atualizando/);
    const c = (await q('select ligado, clientes, pontos, pedido_em is not null p from ag_bm_config'))[0];
    if (!c.ligado || c.clientes || !c.pontos || !c.p) throw new Error(JSON.stringify(c));
  });
  await passo('BarberMeta: a rotina roda, a tela percebe sozinha e os números ficam iguais', async () => {
    if ((await tick()) !== 1) throw new Error('não rodou');
    await tem('#bmSt', /Ligado.*última vez hoje às/); await tem('#bmCmp', /Números iguais/);
    const l = (await q('select valor_faturamento::float f, valor_comissao::float c, numero_atendimentos n from lancamentos where barbeiro_id = $1', [DAVI.ref]))[0];
    if (l.f !== 40 || l.c !== 20 || l.n !== 1) throw new Error(JSON.stringify(l));
    if (!/comissão R\$ 333,00 → R\$ 20,00/.test(await texto('#bmC'))) throw new Error('histórico sem o valor de antes');
    if ((await q('select count(*)::int n from bm2_visitas'))[0].n) throw new Error('levou visitas com a opção desmarcada');
    await page.screenshot({ path: OUT + 'bm-2-ligado.png', fullPage: true });
  });
  await passo('BarberMeta: mudar uma escolha com a ligação ligada salva na hora', async () => {
    await page.check('#bm_clientes'); await toast(/Escolha salva/); await tick(); await tem('#bmSt', /Ligado/);
    if ((await q("select count(*)::int n from bm2_visitas where cliente = 'Bm Um'"))[0].n !== 1) throw new Error('visita não foi');
  });
  await passo('Novo assinante: quem vendeu o plano vira ponto', async () => {
    await page.goto(HOST + '#clube'); await page.waitForSelector('#main .cbtabs');
    await page.evaluate(() => novoAssinante()); await page.click('#wN'); await page.fill('#wNo', 'Bm Sócio'); await page.fill('#wTe', '35999990871'); await page.selectOption('#wVd', { label: 'Caique' });
    await page.click('#wPp'); if (await page.inputValue('#wVd') !== CAIQUE.id) throw new Error('perdeu o vendedor ao trocar o plano');
    await page.click('#wN'); await page.waitForSelector('#wOk'); await page.click('[data-c="manual"]'); await page.click('#wOk'); await toast(/Assinante cadastrado/); await tick();
    const p = await q("select c.barbeiro_id b, c.quantidade n from controle_diario c join campanha_servicos s on s.id = c.servico_id where s.nome = 'Assinatura vendida'");
    if (p.length !== 1 || p[0].b !== CAIQUE.ref || p[0].n !== 1) throw new Error(JSON.stringify(p));
    if ((await q("select count(*)::int n from bm2_clube where nome = 'Bm Sócio' and telefone is null and status = 'ativo'"))[0].n !== 1) throw new Error('assinante não foi');
  });
  await passo('Editar contrato: mostra quem vendeu e troca', async () => {
    await page.evaluate(async () => { const r = await adm('assinante', { chave: '35' + '99990871' }); editarContrato(r.assinante); }); await page.waitForSelector('#eVdB:not([hidden])');
    if (await page.inputValue('#eVd') !== CAIQUE.id) throw new Error('não mostrou quem vendeu');
    await page.selectOption('#eVd', { label: 'Davi' }); await page.click('#eOk'); await toast(/Contrato salvo/); await tick();
    const p = await q("select c.barbeiro_id b from controle_diario c join campanha_servicos s on s.id = c.servico_id where s.nome = 'Assinatura vendida'");
    if (p.length !== 1 || p[0].b !== DAVI.ref) throw new Error(JSON.stringify(p));
  });
  await passo('Meta batida: o aviso aparece no painel e abre o Relatório', async () => {
    await q(`do $$ declare v_a uuid; begin insert into ag_agendamentos(barbearia_id, barbeiro_id, cliente_nome, cliente_telefone, cliente_chave, data, inicio, fim, duracao_min, status, origem)
      values ('${B}', '${DAVI.id}', 'Bm Dois', '35999990872', ag_chave('35999990872'), ag_hoje(), '09:00', '09:45', 45, 'concluido', 'painel') returning id into v_a;
      insert into ag_agendamento_servicos(agendamento_id, nome, duracao_min, preco, tipo, is_clube, valor_final, comissao_pct, comissao_valor) values (v_a, 'Corte de cabelo', 45, 1100, 'principal', false, 1100, 50, 550); end $$`);
    await page.goto(HOST + '#agenda'); await page.waitForSelector('#agCols'); await tick(); await page.evaluate(() => ntBuscar());
    await ate(() => [...document.querySelectorAll('.toast.aviso')].some((x) => /Davi chegou no Bronze de/.test(x.textContent) && /Faltam R\$ 330,00 para o Prata/.test(x.textContent)), null, 'aviso de meta');
    await page.click('.toast.aviso:has-text("chegou no Bronze")'); await page.waitForSelector('#rGo');
  });
  await passo('BarberMeta: erro aparece em português e desligar para tudo', async () => {
    await q("update barbearias set dia_fechamento = 5 where id = $1", [B]); await tick(); await abrir();
    await tem('#bmSt', /Não consegui atualizar.*não começa no dia 1/); await tem('#bmCp', /não começa no dia 1/);
    await q("update barbearias set dia_fechamento = 1 where id = $1", [B]);
    await page.click('#bmOff'); await page.click('.ov button:has-text("Desligar")'); await toast(/Desligado/); await tem('#bmSt', /Desligado/);
    if ((await tick()) !== 0) throw new Error('rodou desligado');
  });
  await passo('BarberMeta: cabe no celular, nos dois temas', async () => {
    await page.setViewportSize({ width: 390, height: 844 }); await abrir(); await page.waitForSelector('#bmCmp .bmtb');
    const l = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth); if (l > 0) throw new Error('passou ' + l + ' px');
    await page.screenshot({ path: OUT + 'bm-3-celular.png', fullPage: true });
    await page.evaluate(() => trocarTema()); await page.screenshot({ path: OUT + 'bm-4-claro.png', fullPage: true }); await page.evaluate(() => trocarTema());
  });
  await passo('Equipe: não vê a tela nem consegue chamar a ligação', async () => {
    const r = await page.evaluate(() => { const e = D.eu; D.eu = { papel: 'equipe', perms: { config: true, relatorios: true } }; const v = rotaOk('barbermeta'); D.eu = e; return v; });
    if (r) throw new Error('a rota abriu para a equipe');
  });
  R.forEach((r) => console.log(r[0], r[1], r[2] || ''));
  console.log('erros de página:', erros.length ? erros.slice(0, 4).join(' | ') : 0);
  console.log('RESULTADO: ' + R.filter((r) => r[0] === 'ok').length + ' ok / ' + (R.filter((r) => r[0] !== 'ok').length + (erros.length ? 1 : 0)) + ' falhas');
  await browser.close(); await m.pool.end(); process.exit(R.some((r) => r[0] !== 'ok') || erros.length ? 1 : 0);
})();
