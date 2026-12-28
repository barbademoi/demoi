// Painel no navegador (053): o arquivo do Relatório lido no Agenda Serviço, a divisão do clube por plano e o plano sem comissão.
// Fica fora do admin.test.js para rodar ao mesmo tempo (PGDATABASE = um banco só dele). Tudo em maio/2016, com clientes de mentira.
const { chromium } = require('playwright');
const m = require('./mock.js');
const OUT = (process.env.OUT || require('os').tmpdir()) + '/';
const ARQ = require('path').join(__dirname, '..', 'admin', 'index.html');
const HOST = 'https://painel.test/', PIN = 'TROQUE-ESTA-SENHA';
const R = []; let page; const erros = [];
async function passo(nome, fn) {
  try { await page.$$eval('.toast', (els) => els.forEach((e) => e.remove())).catch(() => {}); await fn(); R.push(['ok', nome]); } catch (e) {
    R.push(['FALHA', nome, String(e.message || e).split('\n')[0].slice(0, 700)]);
    try { await page.screenshot({ path: OUT + 'falha-rel-' + R.length + '.png' }); } catch { /* sem foto */ }
    for (let i = 0; i < 3 && await page.$('.ov'); i++) { await page.keyboard.press('Escape'); await page.waitForTimeout(150); }
  }
}
const ate = async (fn, arg, txt) => page.waitForFunction(fn, arg, { timeout: 7000 }).catch(() => { throw new Error('não apareceu: ' + txt); });
const toast = (re) => ate((s) => { const e = [...document.querySelectorAll('.toast')].find((x) => new RegExp(s).test(x.textContent)); if (e) e.remove(); return !!e; }, re.source, 'toast ' + re);
const texto = (sel) => page.$eval(sel, (e) => e.textContent.replace(/\s+/g, ' ').trim());

(async () => {
  const q = async (sql, p) => (await m.pool.query(sql, p)).rows;
  const B = (await q('select barbearia_id from ag_config limit 1'))[0].barbearia_id;
  const um = async (t, nome) => (await q(`select id from ${t} where nome = $1 and barbearia_id = $2`, [nome, B]))[0].id;
  const DAVI = await um('ag_barbeiros', 'Davi'), CAIQUE = await um('ag_barbeiros', 'Caique');
  // Cabelo R$ 90: Davi 45 min, Caique 45 min · Cabelo + Barba R$ 210: Davi 60 min · total R$ 300 → Davi 255, Caique 45
  await q(`do $$ declare a uuid; r record; begin
    insert into ag_assinantes(barbearia_id, nome, telefone, telefone_chave, plano, plano_id, valor, status, desde, dia_vencimento, recorrencia, cobranca, excluido, importado)
    select '${B}', x.n, x.t, ag_chave(x.t), x.p, (select id from ag_planos where nome = x.p and barbearia_id = '${B}'), x.v, 'ativo', '2016-05-01', 5, 'mensal', 'agenda_servico', false, false
      from (values ('Rel Um', '35999990950', 'Cabelo (ilimitado)', 90), ('Rel Dois', '35999990951', 'Cabelo + Barba (ilimitado)', 210)) x(n, t, p, v);
    insert into ag_clube_receb(barbearia_id, data, valor, assinante_chave, forma_nome, descricao)
    values ('${B}', '2016-05-05', 90, ag_chave('35999990950'), 'Pix', 'rel'), ('${B}', '2016-05-05', 210, ag_chave('35999990951'), 'Pix', 'rel');
    for r in select * from (values ('${DAVI}'::uuid, 'Rel Um', '35999990950', 'Cabelo Clube', '09:00'::time), ('${DAVI}', 'Rel Dois', '35999990951', 'Cabelo + Barba Clube', '10:00'), ('${CAIQUE}', 'Rel Um', '35999990950', 'Cabelo Clube', '11:00')) x(b, n, t, s, h) loop
      insert into ag_agendamentos(barbearia_id, barbeiro_id, cliente_nome, cliente_telefone, cliente_chave, data, inicio, fim, duracao_min, is_clube, status, origem)
      values ('${B}', r.b, r.n, r.t, ag_chave(r.t), '2016-05-10', r.h, r.h + interval '45 min', 45, true, 'concluido', 'painel') returning id into a;
      insert into ag_agendamento_servicos(agendamento_id, servico_id, nome, duracao_min, preco, tipo, is_clube, valor_final)
      select a, s.id, s.nome, s.duracao_min, 0, 'principal', true, 0 from ag_servicos s where s.nome = r.s and s.barbearia_id = '${B}';
    end loop; end $$`);
  const arquivo = (extra = {}) => ({ name: 'relatorio-agenda-servico-2016-05-01-a-2016-05-31.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({
    formato: 'demoi-relatorio-agenda-servico', versao: 1, extensao: '1.15.1', lido_em: '2026-12-27T13:05:00Z', de: '2016-05-01', ate: '2016-05-31', tem: { total: true, produtos: true, assinaturas: true },
    total: [{ nome: 'Davi', servicos: '0.00', produtos: '57.00', clube: '200.00', comissoes: '111.40' }, { nome: 'Caíque', servicos: '0.00', produtos: '0.00', clube: '100.00', comissoes: '40.00' }],
    partes: [{ nome: 'Davi', valor: '200.00', comissao: '100.00', minutos: 90 }, { nome: 'Caíque', valor: '100.00', comissao: '40.00', minutos: 30 }], casa: { clube: '300.00' },
    planos: [{ nome: 'Cabelo (ILIMITADO)', qtd: 2, minutos: 120 }], produtos: [{ nome: 'Davi', produto: 'Pomada Rel (R$ 30,00)', qtd: 2, valor: '57.00' }], ...extra })) });

  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: +(process.env.DPR || 1) });
  page = await ctx.newPage(); page.setDefaultTimeout(8000);
  page.on('pageerror', (e) => erros.push('pageerror: ' + e.message));
  page.on('console', (c) => { if (c.type() === 'error' && !/status of 404/.test(c.text())) erros.push('console: ' + c.text()); });
  await m.rotear(page); await m.servir(page, HOST, ARQ); await page.goto(HOST);
  await page.fill('#pin', PIN); await page.click('#btnEntrar'); await page.waitForSelector('#app:not([hidden]) .dbar');
  const relatorio = async () => {
    await page.goto(HOST + '#agenda'); await page.waitForSelector('#agCols');
    await page.goto(HOST + '#relatorio'); await page.waitForSelector('#rGo');
    await page.evaluate(() => { const e = document.querySelector('#rC'); if (e) e.innerHTML = ''; });
    await page.fill('#rDe', '2016-05-01'); await page.fill('#rAte', '2016-05-31'); await page.click('#rGo'); await page.waitForSelector('#rC #rHoras');
  };
  const linha = (n) => page.evaluate((nome) => { const tr = [...document.querySelectorAll('#rC table.tb tr')].find((r) => r.cells.length >= 10 && r.cells[0].textContent.trim() === nome); return tr ? [7, 8, 9].map((i) => tr.cells[i].textContent.replace(/\s+/g, ' ').trim()) : null; }, n);
  const trazer = async (a) => { await page.goto(HOST + '#agenda'); await page.waitForSelector('#agCols'); await page.goto(HOST + '#trazer'); await page.waitForSelector('#trzBt'); await page.setInputFiles('#trzF', a); };

  await passo('Relatório: a divisão do clube é por plano, com a conta de cada plano', async () => {
    await relatorio();
    const d = await linha('Davi'), c = await linha('Caique');
    if (!/255,00/.test(d[0]) || !/45,00/.test(c[0])) throw new Error(JSON.stringify({ d, c }));
    const p = await texto('#rPlanos');
    if (!/Cabelo \+ Barba \(ilimitado\)R\$ 210,001 hR\$ 210,00/.test(p) || !/Cabelo \(ilimitado\)R\$ 90,001,5 hR\$ 60,00/.test(p)) throw new Error(p);
    if (await page.$('#rLido') || await page.$('#rVelho')) throw new Error('falou de leitura sem ter nenhuma');
    await page.locator('#rPlanos').scrollIntoViewIfNeeded(); await page.screenshot({ path: OUT + 'rel-planos.png' });
  });
  await passo('Trazer: o arquivo do Relatório mostra como fica, lá e aqui, e a venda que falta', async () => {
    await trazer(arquivo()); await page.waitForSelector('#relConf');
    const t = await texto('#relT');
    if (!/DaviR\$ 0,00igualR\$ 57,00igualR\$ 200,00igualR\$ 111,40igual/.test(t) || !/CaiqueR\$ 0,00igualR\$ 0,00igualR\$ 100,00igualR\$ 40,00igual/.test(t)) throw new Error(t);
    if (!/Davi · Pomada Rel ?2 unidades · R\$ 57,00/.test(await texto('#relProd')) || !(await page.isChecked('[data-rp="0"]'))) throw new Error(await texto('#relProd'));
    if (await page.$('#relNao') || await page.$('#trzK')) throw new Error('mostrou aviso ou prévia que não é desta tela');
    if ((await q('select count(*)::int n from ag_rel_as'))[0].n || (await q("select count(*)::int n from ag_vendas_produtos where nome = 'Pomada Rel'"))[0].n) throw new Error('a prévia gravou');
    await page.screenshot({ path: OUT + 'rel-previa.png', fullPage: true });
  });
  await passo('Trazer: desmarcar a venda refaz a prévia; marcar de novo também', async () => {
    await page.uncheck('[data-rp="0"]'); await ate(() => /lá R\$\s*57,00/.test(document.querySelector('#relT').textContent), null, 'produtos diferentes');
    await page.check('[data-rp="0"]'); await ate(() => !/lá R\$/.test(document.querySelector('#relT').textContent), null, 'tudo igual');
  });
  await passo('Trazer: "Usar no Relatório" grava, mostra na lista e o Relatório passa a usar a divisão de lá', async () => {
    await page.$eval('#relDia', (e) => { e.value = '2016-05-20'; e.dispatchEvent(new Event('change', { bubbles: true })); });
    await page.click('#relOk'); await page.click('.ov:last-of-type [data-i="0"]'); await toast(/o Relatório está atualizado/);
    if (!/já usa a divisão do clube de lá\. 1 venda de produto lançada em 20\/05 \(R\$ 57,00\)/.test(await texto('#relFim'))) throw new Error(await texto('#relFim'));
    await page.waitForSelector('#relLista .it'); const l = await texto('#relLista'); if (!/01\/05\/2016 a 31\/05\/2016 Em uso/.test(l) || !/1 venda de produto lançada/.test(l)) throw new Error(l);
    const v = (await q("select data::text, qtd, valor_final::float v, barbeiro_id from ag_vendas_produtos where nome = 'Pomada Rel'"))[0];
    if (v.data !== '2016-05-20' || v.qtd !== 2 || v.v !== 57 || v.barbeiro_id !== DAVI) throw new Error(JSON.stringify(v));
    await page.screenshot({ path: OUT + 'rel-pronto.png', fullPage: true });
    await page.click('#relVer'); await page.waitForSelector('#rC #rLido');
    const d = await linha('Davi'), c = await linha('Caique');
    if (!/200,00/.test(d[0]) || !/100,00/.test(d[1]) || !/111,40/.test(d[2]) || !/100,00/.test(c[0]) || !/40,00/.test(c[1])) throw new Error(JSON.stringify({ d, c }));
    if (!/são as do Relatório lido no Agenda Serviço em 27\/12 às 10:05/.test(await texto('#rLido'))) throw new Error(await texto('#rLido'));
    await page.locator('#rLido').scrollIntoViewIfNeeded(); await page.screenshot({ path: OUT + 'rel-lido.png' });
  });
  await passo('Relatório: conferência com o de lá ("Tudo igual"), horas de lá e a casa antes das taxas', async () => {
    await page.waitForSelector('#rConf'); const t = await texto('#rConf');
    if (!/Conferência com o Agenda Serviço Tudo igual/.test(t) || /lá R\$/.test(t) || !/lido lá em 27\/12 às 10:05/.test(t) || !/DaviR\$ 0,00igualR\$ 57,00igualR\$ 200,00igualR\$ 111,40igual/.test(t)) throw new Error(t);
    const h = await page.evaluate(() => [...document.querySelectorAll('#rC .kv')].slice(0, 2).map((x) => x.textContent.replace(/\s+/g, ' ')).join('|') + '|' + [...document.querySelectorAll('#rC table.tb tr')].filter((r) => r.cells.length >= 10).map((r) => r.cells[6].textContent.trim()).join(','));
    if (!/atendidas2 h\|.*R\$ 150,00\|/.test(h) || !/,0,5,/.test(h) || !/,1,5,/.test(h)) throw new Error(h);
    if (await page.$('#rAntes')) throw new Error('sem taxa no período não devia mostrar o valor antes das taxas');
    await q("update ag_clube_receb set taxa_valor = 3, taxa_pct = 1 where descricao = 'rel' and valor = 210"); await relatorio();
    if (!/antes das taxas: R\$ 205,60 \(é o que o Agenda Serviço mostra\)/.test(await texto('#rAntes'))) throw new Error(await texto('#rAntes'));
    await q("update ag_clube_receb set taxa_valor = 0, taxa_pct = 0 where descricao = 'rel'");
    await page.waitForSelector('#rConf'); await page.screenshot({ path: OUT + 'rel-conferencia.png', fullPage: true });
  });
  await passo('Relatório: atendimento finalizado depois da leitura aparece como diferença; período sem leitura não mostra o quadro', async () => {
    await q(`insert into ag_vendas_produtos(barbearia_id, venda_ref, barbeiro_id, data, nome, qtd, preco_unit, total, valor_final, comissao_pct, comissao_valor) values ($1, gen_random_uuid(), $2, '2016-05-21', 'Cera Rel', 1, 25, 25, 25, 20, 5)`, [B, CAIQUE]);
    await relatorio(); await page.waitForSelector('#rConf'); const t = await texto('#rConf');
    if (!/1 diferença/.test(t) || !/CaiqueR\$ 0,00igualR\$ 25,00lá R\$ 0,00/.test(t) || !/Caique · Cera Rel: lá 0 \(R\$ 0,00\), aqui 1 \(R\$ 25,00\)/.test(await texto('#rConfP'))) throw new Error(t);
    await q("delete from ag_vendas_produtos where nome = 'Cera Rel'");
    await page.fill('#rAte', '2016-05-30'); await page.click('#rGo'); await page.waitForSelector('#rC #rHoras'); await page.waitForSelector('#rPerto');
    if (await page.$('#rConf') || !/foi lido de 01\/05 a 31\/05/.test(await texto('#rPerto'))) throw new Error(await texto('#rPerto'));
    await page.click('#rPertoB'); await page.waitForSelector('#rConf'); if ((await page.inputValue('#rAte')) !== '2016-05-31') throw new Error('não foi para o período lido');
  });
  await passo('Lá entrou mais dinheiro do clube: o Relatório usa o valor de lá e diz quanto falta lançar', async () => {
    await q("update ag_config set clube_valor_por = 'pagamento'"); await q("update ag_clube_receb set valor = 150 where descricao = 'rel' and valor = 210"); await relatorio();
    if (!/ainda não foram lançados aqui em Clube/.test(await texto('#rFalta')) || !/R\$ 60,00/.test(await texto('#rFalta'))) throw new Error(await texto('#rLido'));
    const d = await linha('Davi'); if (!/200,00/.test(d[0]) || !/100,00/.test(d[1])) throw new Error(JSON.stringify(d));
    await page.waitForSelector('#rConf #relMais'); if (!/Lá já entrou R\$ 60,00 a mais do clube/.test(await texto('#relMais')) || !/Tudo igual/.test(await texto('#rConf'))) throw new Error(await texto('#rConf'));
    await q("update ag_clube_receb set valor = 210 where descricao = 'rel' and valor = 150");
  });
  await passo('Leitura velha: entrou mais uma mensalidade, o Relatório e a lista avisam; o arquivo antigo avisa que o valor é diferente', async () => {
    await q("insert into ag_clube_receb(barbearia_id, data, valor, forma_nome, descricao) values ($1, '2016-05-25', 60, 'Pix', 'rel2')", [B]);
    await relatorio(); if (!/não está sendo usado/.test(await texto('#rVelho')) || await page.$('#rLido')) throw new Error('não avisou no Relatório');
    await trazer(arquivo()); await page.waitForSelector('#relNao'); if (!/lá R\$ 300,00, aqui R\$ 360,00/.test(await texto('#relNao'))) throw new Error(await texto('#relNao'));
    if (await page.$('[data-rp]')) throw new Error('ofereceu lançar de novo a venda que já entrou');
    if (!/Já existe uma leitura deste período, de 27\/12 às 10:05/.test(await texto('#relAcao'))) throw new Error(await texto('#relAcao'));
    await page.waitForSelector('#relLista .tag.amar'); if (!/Fora de uso/.test(await texto('#relLista'))) throw new Error(await texto('#relLista'));
    await q("delete from ag_clube_receb where descricao = 'rel2'");
  });
  await passo('Tirar o Relatório lido: tira a venda e a divisão volta a ser por plano', async () => {
    await page.click('[data-rl="0"]'); const t = await texto('.ov:last-of-type'); if (!/a venda de produto que ele lançou sai do painel/.test(t)) throw new Error(t);
    await page.click('.ov:last-of-type [data-i="0"]'); await toast(/Tirei o Relatório lido/);
    await ate(() => !document.querySelector('#relLista .it'), null, 'lista vazia');
    if ((await q("select count(*)::int n from ag_vendas_produtos where nome = 'Pomada Rel'"))[0].n) throw new Error('a venda ficou');
    await relatorio(); const d = await linha('Davi'); if (!/255,00/.test(d[0])) throw new Error(JSON.stringify(d));
  });
  await passo('Leitura com as horas por plano (extensão 1.17): vale de base num período maior e quando entra outra mensalidade', async () => {
    // lida de 01 a 30/05: Davi 30 min no Cabelo e 60 no Cabelo + Barba; Caique 60 no Cabelo. Em 05/06, Caique atende mais um do Cabelo (45 min)
    await q(`do $$ declare a uuid; begin
      insert into ag_agendamentos(barbearia_id, barbeiro_id, cliente_nome, cliente_telefone, cliente_chave, data, inicio, fim, duracao_min, is_clube, status, origem)
      values ('${B}', '${CAIQUE}', 'Rel Um', '35999990950', ag_chave('35999990950'), '2016-06-05', '09:00', '09:45', 45, true, 'concluido', 'painel') returning id into a;
      insert into ag_agendamento_servicos(agendamento_id, servico_id, nome, duracao_min, preco, tipo, is_clube, valor_final)
      select a, s.id, s.nome, s.duracao_min, 0, 'principal', true, 0 from ag_servicos s where s.nome = 'Cabelo Clube' and s.barbearia_id = '${B}'; end $$`);
    await trazer(arquivo({ ate: '2016-05-30', total: [], produtos: [], detalhe: [{ nome: 'Davi', plano: 'CABELO (ILIMITADO)', qtd: 1, minutos: 30 }, { nome: 'Davi', plano: 'Cabelo+Barba (ILIMITADO)', qtd: 1, minutos: 60 }, { nome: 'Caíque', plano: 'Cabelo (ILIMITADO)', qtd: 2, minutos: 60 }] }));
    await page.waitForSelector('#relOk'); await page.click('#relOk'); await page.click('.ov:last-of-type [data-i="0"]'); await toast(/o Relatório está atualizado/);
    // Cabelo 90 ÷ 135 min: Davi 20 + 210 = 230, Caique 70
    await relatorio(); await page.fill('#rAte', '2016-06-10'); await page.click('#rGo'); await page.waitForSelector('#rC #rBase');
    if (!/Até 30\/05, as horas de cada profissional são as do Relatório lido no Agenda Serviço em 27\/12 às 10:05/.test(await texto('#rBase'))) throw new Error(await texto('#rBase'));
    const d = await linha('Davi'), c = await linha('Caique'); if (!/230,00/.test(d[0]) || !/70,00/.test(c[0])) throw new Error(JSON.stringify({ d, c }));
    if (!/Cabelo \(ilimitado\)R\$ 90,002,25 h/.test(await texto('#rPlanos'))) throw new Error(await texto('#rPlanos'));
    await page.locator('#rBase').scrollIntoViewIfNeeded(); await page.screenshot({ path: OUT + 'rel-base.png' });
    // no período da leitura, mais R$ 60 sem plano: divididos por todas as horas (150 min) → Davi 30 + 210 + 36, Caique 60 + 24
    await q("insert into ag_clube_receb(barbearia_id, data, valor, forma_nome, descricao) values ($1, '2016-05-25', 60, 'Pix', 'rel2')", [B]);
    await relatorio(); await page.fill('#rAte', '2016-05-30'); await page.click('#rGo'); await page.waitForSelector('#rC #rBase'); if (await page.$('#rVelho') || await page.$('#rLido')) throw new Error('avisou leitura velha');
    const d2 = await linha('Davi'), c2 = await linha('Caique'); if (!/276,00/.test(d2[0]) || !/84,00/.test(c2[0])) throw new Error(JSON.stringify({ d2, c2 }));
    await page.waitForSelector('#rConf #relBase'); if (!/As horas de lá valem, com o valor do clube daqui \(R\$ 360,00; na hora da leitura, lá era R\$ 300,00\)/.test(await texto('#relBase'))) throw new Error(await texto('#relBase'));
    await page.goto(HOST + '#trazer'); await page.waitForSelector('#relLista .it'); const l = await texto('#relLista'); if (!/Em uso/.test(l) || !/as horas dele valem também nos períodos maiores/.test(l) || /Fora de uso/.test(l)) throw new Error(l);
    await q("delete from ag_clube_receb where descricao = 'rel2'"); await q("delete from ag_rel_as where barbearia_id = $1", [B]); await q("delete from ag_agendamentos where barbearia_id = $1 and data = '2016-06-05' and cliente_nome = 'Rel Um'", [B]);
  });
  await passo('Arquivos errados: versão nova, vazio e profissional sem cadastro', async () => {
    await trazer({ ...arquivo({ versao: 2 }) }); await ate(() => /versão mais nova/.test(document.querySelector('#trzE').textContent), null, 'versão');
    await trazer(arquivo({ total: [], partes: [], produtos: [] })); await ate(() => /veio incompleto/.test(document.querySelector('#trzE').textContent), null, 'vazio');
    await trazer(arquivo({ partes: [{ nome: 'Fulano De Lá', valor: '300.00', comissao: '150.00' }], total: [], produtos: [] })); await page.waitForSelector('#relConf');
    if (!/Sem cadastro aqui: Fulano De Lá/.test(await texto('#relConf'))) throw new Error(await texto('#relConf'));
  });
  await passo('Plano: "recebe comissão neste plano" desmarcado tira a comissão e mantém a fatia', async () => {
    await page.goto(HOST + '#clube'); await page.waitForSelector('#cbTabs'); await page.click('#cbTabs >> text=Planos'); await page.click('.it:has-text("Cabelo + Barba (ilimitado)")');
    if (!(await page.isChecked('.ov #pC'))) throw new Error('devia nascer marcado');
    await page.uncheck('.ov #pC'); await page.click('.ov #pOk'); await toast(/Plano salvo/); await page.waitForSelector('.it:has-text("Sem comissão")');
    await relatorio(); const d = await linha('Davi');   // fatia 255: 45 com comissão de 50%
    if (!/255,00/.test(d[0]) || !/22,50/.test(d[1])) throw new Error(JSON.stringify(d));
    if (!/Sem comissão/.test(await texto('#rPlanos'))) throw new Error('sem a etiqueta na conta por plano');
    await q("update ag_planos set paga_comissao = true where barbearia_id = $1", [B]);
  });
  await passo('Configurações: "Divisão do valor do clube" troca para um valor-hora só e volta', async () => {
    await page.goto(HOST + '#config'); await page.waitForSelector('#gDv [data-v="plano"].on');
    await page.locator('#gDv').scrollIntoViewIfNeeded(); await page.screenshot({ path: OUT + 'rel-config.png' });
    await page.click('#gDv [data-v="unico"]'); await page.click('#gOk'); await toast(/Configurações salvas/);
    await relatorio(); const d = await linha('Davi');   // 300 × 105/150
    if (!/210,00/.test(d[0]) || await page.$('#rPlanos')) throw new Error(JSON.stringify(d));
    await page.goto(HOST + '#config'); await page.waitForSelector('#gDv [data-v="unico"].on'); await page.click('#gDv [data-v="plano"]'); await page.click('#gOk'); await toast(/Configurações salvas/);
    const c = (await q('select clube_divisao d, clube_partes_por p from ag_config where barbearia_id = $1', [B]))[0]; if (c.d !== 'plano' || c.p !== 'relatorio') throw new Error(JSON.stringify(c));
  });
  await passo('celular e tema claro: a prévia cabe na tela', async () => {
    await page.setViewportSize({ width: 390, height: 844 }); await trazer(arquivo()); await page.waitForSelector('#relConf');
    const s = await page.evaluate(() => document.documentElement.scrollWidth); if (s > 392) throw new Error('largura ' + s);
    await page.screenshot({ path: OUT + 'rel-celular.png', fullPage: true });
  });
  await ctx.close(); await browser.close();
  const rpcErros = m.LOG.filter((x) => x.erro || x.motivo === 'erro');
  for (const r of R) if (r[0] !== 'ok') console.log(r.join(' | '));
  if (erros.length) console.log('FALHA erros de página: ' + erros.slice(0, 5).join(' / '));
  if (rpcErros.length) console.log('FALHA erros no servidor: ' + JSON.stringify(rpcErros.slice(0, 3)));
  console.log(`RESULTADO ${R.filter((r) => r[0] === 'ok').length} ok / ${R.filter((r) => r[0] !== 'ok').length + (erros.length ? 1 : 0) + (rpcErros.length ? 1 : 0)} falhas`);
  await m.pool.end();
})().catch(async (e) => { console.error('ERRO GERAL', e); try { await m.pool.end(); } catch { /* já fechou */ } process.exit(1); });
