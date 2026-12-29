// Painel no navegador (055): "Deixar igual ao Agenda Serviço" no arquivo completo: prévia com as listas, trazer, desfazer e a opção desligada.
// Fica fora do admin.test.js para rodar ao mesmo tempo (PGDATABASE = um banco só dele). Clientes de mentira 35 99999-0980 a 0988.
const { chromium } = require('playwright');
const m = require('./mock.js');
const OUT = (process.env.OUT || require('os').tmpdir()) + '/';
const ARQ = require('path').join(__dirname, '..', 'admin', 'index.html');
const HOST = 'https://painel.test/', PIN = 'TROQUE-ESTA-SENHA';
const R = []; let page; const erros = [];
async function passo(nome, fn) {
  try { await page.$$eval('.toast', (els) => els.forEach((e) => e.remove())).catch(() => {}); await fn(); R.push(['ok', nome]); } catch (e) {
    R.push(['FALHA', nome, String(e.message || e).split('\n')[0].slice(0, 700)]);
    try { await page.screenshot({ path: OUT + 'falha-igual-' + R.length + '.png' }); } catch { /* sem foto */ }
    for (let i = 0; i < 3 && await page.$('.ov'); i++) { await page.keyboard.press('Escape'); await page.waitForTimeout(150); }
  }
}
const ate = async (fn, arg, txt) => page.waitForFunction(fn, arg, { timeout: 7000 }).catch(() => { throw new Error('não apareceu: ' + txt); });
const toast = (re) => ate((s) => { const e = [...document.querySelectorAll('.toast')].find((x) => new RegExp(s).test(x.textContent)); if (e) e.remove(); return !!e; }, re.source, 'toast ' + re);
const texto = (sel) => page.$eval(sel, (e) => e.textContent.replace(/\s+/g, ' ').trim());

const dia = (n) => { const d = new Date(new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' }) + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const ONTEM = dia(-1), HOJE = dia(0), AMANHA = dia(1);
(async () => {
  const q = async (sql, p) => (await m.pool.query(sql, p)).rows;
  const B = (await q('select barbearia_id from ag_config limit 1'))[0].barbearia_id;
  const poe = async (nome, tel, barb, d, h, serv, extra = {}) => {
    const c = extra.criado || '3 hours';
    const id = (await q(`insert into ag_agendamentos(barbearia_id, barbeiro_id, cliente_nome, cliente_telefone, cliente_chave, data, inicio, fim, duracao_min, status, origem, total, criado_em, atualizado_em, concluido_em)
      select $1, b.id, $2, $3, ag_chave($3), $4::date, $5::time, $5::time + interval '30 min', 30, $6, $7, $8, now() - $9::interval, now() - $9::interval, case when $6 = 'concluido' then now() - $9::interval end
        from ag_barbeiros b where b.nome = $10 and b.barbearia_id = $1 returning id`, [B, nome, tel, d, h, extra.status || 'confirmado', extra.origem || 'painel', extra.total || 0, c, barb]))[0].id;
    await q("insert into ag_agendamento_servicos(agendamento_id, servico_id, nome, duracao_min, preco, tipo, is_clube, valor_final) select $1, s.id, s.nome, 30, coalesce($3, s.preco), 'principal', false, coalesce($3, s.preco) from ag_servicos s where s.nome = $2", [id, serv, extra.total || null]);
    if (extra.total) await q("insert into ag_pagamentos(barbearia_id, agendamento_id, data, forma_nome, valor, taxa_pct, taxa_valor) values ($1, $2, $3, 'Pix', $4, 0, 0)", [B, id, d, extra.total]);
    return id;
  };
  await q("select set_config('ag.fut', 'on', false)");
  await poe('Igual Um', '35999990980', 'Davi', AMANHA, '09:00', 'Barba');
  await poe('Igual Daqui', '35999990981', 'Davi', AMANHA, '10:00', 'Barba');
  await poe('Igual Só Aqui', '35999990983', 'Davi', AMANHA, '11:00', 'Barba');
  await poe('Igual Do Site', '35999990984', 'Davi', AMANHA, '12:00', 'Barba', { origem: 'site' });
  await poe('Igual Feita', '35999990985', 'Caique', ONTEM, '09:00', 'Barba', { status: 'concluido', total: 40 });
  await poe('Igual Sobra', '35999990986', 'Caique', ONTEM, '15:00', 'Barba', { status: 'concluido', total: 38 });
  const foto = async () => (await q("select cliente_nome n, data::text d, to_char(inicio, 'HH24:MI') h, status s, coalesce(total, 0)::float t from ag_agendamentos where cliente_nome like 'Igual %' order by 2, 3, 1")).map((x) => `${x.n}@${x.h}/${x.s}/${x.t}`).join(' · ');
  const antes = await foto();
  const ag = (id, d, hora, prof, cli, tel, servicos, texto1) => ({ id, dia: d, hora, ate: null, profissional: prof, cliente: cli, telefone: tel, servicos, servico_texto: texto1 || servicos.join(' + ') });
  const arquivo = (extra = {}) => ({ name: 'agenda-servico-completo-igual.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({
    formato: 'demoi-agenda-servico-completo', versao: 1, gerado_em: new Date(Date.now() - 60000).toISOString(), de: ONTEM, ate: AMANHA, hoje: HOJE, completo: true, resumo: { dias_nao_lidos: [] },
    dias: [ONTEM, HOJE, AMANHA].map((d) => ({ dia: d, fechado: false })), avisos: [], bloqueios: [], produtos: [], profissionais_lidos: ['Davi', 'Caíque'],
    agendamentos: [ag('IG1', AMANHA, '09:00', 'Davi', 'Igual Um', '(35) 99999-0980', ['Barba', 'Sobrancelha'], '2 serviços'), ag('IG2', AMANHA, '10:00', 'Davi', 'Igual De Lá', '(35) 99999-0982', ['Barba'])],
    nao_finalizados: [{ id: 'IG3', dia: HOJE, hora: '00:05', ate: null, profissional: 'Davi', cliente: 'Igual Hoje', telefone: '(35) 99999-0987', servico_texto: 'Barba' }],
    comandas: [{ id: 'IG4', dia: ONTEM, hora: '09:00', ate: null, profissional: 'Caíque', cliente: 'Igual Feita', telefone: '(35) 99999-0985', lida: true, servicos: [{ nome: 'Barba', valor: 38, desconto: 0 }],
      produtos: [], pagamentos: [{ forma: 'Pix', valor: 38 }], total: 38, sinal: 0, assinaturas: 0, obs: '' }],
    clube: { lido: true, contratos: [], cobrancas: [] }, ...extra })) });

  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: +(process.env.DPR || 1) });
  page = await ctx.newPage(); page.setDefaultTimeout(8000);
  page.on('pageerror', (e) => erros.push('pageerror: ' + e.message));
  page.on('console', (c) => { if (c.type() === 'error' && !/status of 404/.test(c.text())) erros.push('console: ' + c.text()); });
  await m.rotear(page); await m.servir(page, HOST, ARQ); await page.goto(HOST);
  await page.fill('#pin', PIN); await page.click('#btnEntrar'); await page.waitForSelector('#app:not([hidden]) .dbar');
  const pronta = () => page.waitForFunction(() => TRZ.prev && TRZ.prev.tudo && !TRZ.rod && document.querySelector('#trzCmd'));
  const abre = async (a) => { await page.goto(HOST + '#agenda'); await page.waitForSelector('#agCols'); await page.goto(HOST + '#trazer'); await page.waitForSelector('#trzBt'); await page.setInputFiles('#trzF', a || arquivo()); await pronta(); };

  await passo('a opção vem ligada e a prévia mostra quem sai, quem muda, quem fica e a comanda que só existe aqui, sem gravar', async () => {
    await abre();
    if (!(await page.isChecked('#trzEsp')) || await page.$('#trzSumCk')) throw new Error('devia vir ligada, sem a caixa antiga');
    const p = await page.evaluate(() => ({ ag: TRZ.prev.ag, s: TRZ.prev.tudo.sum, c: TRZ.prev.tudo.cmd }));
    if (p.ag.entram !== 2 || p.ag.trocados !== 1 || p.s.mao !== 1 || p.c.atualizadas !== 1 || p.c.entram) throw new Error(JSON.stringify(p));
    const sai = await texto('#trzSai'), tr = await texto('#trzTroca'), fi = await texto('#trzFica'), so = await texto('#trzSoAqui'), mu = await texto('#trzCmdMud');
    if (!/saem da agenda 1/.test(sai) || !/Igual Só Aqui/.test(sai) || /Do Site|Igual Um/.test(sai)) throw new Error('saem: ' + sai);
    if (!/Igual Um.*de Barba para Barba \+ Sobrancelha/.test(tr) || !/Igual De Lá.*no lugar de Igual Daqui · Barba/.test(tr)) throw new Error('trocas: ' + tr);
    if (!/Igual Do Site.*o cliente marcou pelo site/.test(fi)) throw new Error('ficam: ' + fi);
    if (!/Igual Sobra.*R\$ 38,00/.test(so) || /Igual Feita/.test(so)) throw new Error('só aqui: ' + so);
    if (!/Igual Feita.*de R\$ 40,00 para R\$ 38,00/.test(mu)) throw new Error('mudam: ' + mu);
    if (await foto() !== antes) throw new Error('a prévia gravou');
    await page.screenshot({ path: OUT + 'igual-previa.png', fullPage: true });
  });
  await passo('desligar pede para atualizar a prévia, fica guardado neste aparelho e volta ao jeito antigo; ligar de novo também', async () => {
    await page.uncheck('#trzEsp'); if (!(await page.isDisabled('#trzOk'))) throw new Error('deixou trazer sem atualizar');
    await page.click('#trzAt'); await pronta();
    let p = await page.evaluate(() => ({ ag: TRZ.prev.ag, c: TRZ.prev.tudo.cmd, g: localStorage.getItem('demoi_trz_igual') }));
    if (p.ag.entram || p.ag.ja_existe !== 1 || p.ag.ocupado !== 1 || p.c.ja_existe !== 1 || p.g !== '0') throw new Error(JSON.stringify(p));
    if (await page.$('#trzSai') || !/diferentes de lá/.test(await texto('#trzCmdConf'))) throw new Error('listas do jeito antigo');
    await abre(); if (await page.isChecked('#trzEsp')) throw new Error('não guardou a escolha');
    await page.check('#trzEsp'); await page.click('#trzAt'); await pronta();
    p = await page.evaluate(() => TRZ.prev.ag); if (p.entram !== 2) throw new Error(JSON.stringify(p));
  });
  await passo('"Trazer tudo" confirma, deixa igual ao de lá e não avisa ninguém', async () => {
    const w0 = (await q("select (select count(*) from ag_wa_saida)::int w, (select count(*) from ag_notificacoes)::int n, (select count(*) from ag_app_fila)::int a"))[0];
    await page.click('#trzOk'); await page.waitForSelector('.ov'); const c = await texto('.ov:last-of-type');
    if (!/1 horário marcado à mão que não está lá sai da agenda/.test(c) || !/1 horário fica igual ao que está lá/.test(c) || !/2 horários marcados entram/.test(c) || !/1 comanda que já veio fica igual/.test(c)) throw new Error(c);
    await page.click('.ov:last-of-type [data-i="0"]'); await toast(/está tudo no painel/); await page.waitForSelector('#trzFim');
    const f = await texto('#trzFim'); if (!/2 horários entraram/.test(f) || !/1 horário saiu da agenda \(não está mais lá ou mudou lá\)/.test(f) || !/1 horário ficou igual ao que está lá/.test(f)) throw new Error(f);
    const d = await foto();
    const certo = 'Igual Feita@09:00/concluido/38 · Igual Sobra@15:00/concluido/38 · Igual Hoje@00:05/confirmado/0 · Igual Um@09:00/confirmado/0 · Igual De Lá@10:00/confirmado/0 · Igual Do Site@12:00/confirmado/0';
    if (d !== certo) throw new Error(d);
    const s = (await q("select string_agg(i.nome, '+' order by i.nome) s from ag_agendamento_servicos i join ag_agendamentos a on a.id = i.agendamento_id where a.cliente_nome = 'Igual Um'"))[0].s; if (s !== 'Barba+Sobrancelha') throw new Error(s);
    const w1 = (await q("select (select count(*) from ag_wa_saida)::int w, (select count(*) from ag_notificacoes)::int n, (select count(*) from ag_app_fila)::int a"))[0]; if (JSON.stringify(w0) !== JSON.stringify(w1)) throw new Error('avisou: ' + JSON.stringify([w0, w1]));
    await page.screenshot({ path: OUT + 'igual-pronto.png', fullPage: true });
  });
  await passo('o mesmo arquivo de novo: nada para trazer', async () => {
    await abre(); if (!(await page.isDisabled('#trzOk')) || await page.$('#trzSai') || await page.$('#trzTroca') || await page.$('#trzCmdMud')) throw new Error(JSON.stringify(await page.evaluate(() => [TRZ.prev.ag, TRZ.prev.tudo.sum, TRZ.prev.tudo.cmd])));
  });
  await passo('desfazer devolve tudo como era', async () => {
    await page.waitForSelector('#trzLotes [data-lz]'); await page.click('#trzLotes [data-lz]'); await page.waitForSelector('.ov'); await page.click('.ov:last-of-type [data-i="0"]');
    await toast(/Voltaram 4 horários que tinham saído/); if (await foto() !== antes) throw new Error(await foto());
  });
  await passo('dia não lido: não tira o que só existe aqui; arquivo sem a hora da leitura: a opção nem aparece', async () => {
    await abre(arquivo({ dias: [{ dia: ONTEM }, { dia: HOJE, erro: 'não leu' }, { dia: AMANHA }] }));
    if (await page.$('#trzSai') || !/Nem todos os dias/.test(await texto('#trzSum')) || !(await page.$('#trzTroca'))) throw new Error('com dia não lido');
    await abre(arquivo({ gerado_em: null })); if (await page.$('#trzEsp') || await page.$('#trzTroca')) throw new Error('sem a hora da leitura');
  });
  await passo('celular: a prévia cabe na tela', async () => {
    await page.setViewportSize({ width: 390, height: 844 }); await abre(); const s = await page.evaluate(() => document.documentElement.scrollWidth); if (s > 392) throw new Error('largura ' + s);
    await page.screenshot({ path: OUT + 'igual-celular.png', fullPage: true });
  });

  // ---------------- 061: o arquivo de horários futuros também deixa igual
  const AG0 = [ag('IF1', AMANHA, '09:00', 'Davi', 'Igual Um', '(35) 99999-0980', ['Barba', 'Sobrancelha']), ag('IF2', AMANHA, '10:00', 'Davi', 'Igual De Lá', '(35) 99999-0982', ['Barba']),
    ag('IF3', AMANHA, '12:00', 'Davi', 'Igual Lá Também', '(35) 99999-0988', ['Barba'])];
  const futuro = (extra = {}) => ({ name: 'agendamentos-futuros-igual.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ formato: 'demoi-agendamentos-futuros', versao: 1,
    gerado_em: new Date(Date.now() - 60000).toISOString(), de: HOJE, ate: AMANHA, completo: true, resumo: { dias_nao_lidos: [] }, dias: [{ dia: HOJE }, { dia: AMANHA }], avisos: [], bloqueios: [], agendamentos: AG0, ...extra })) });
  const abreF = async (a) => { await page.goto(HOST + '#agenda'); await page.waitForSelector('#agCols'); await page.goto(HOST + '#trazer'); await page.waitForSelector('#trzBt'); await page.setInputFiles('#trzF', a || futuro());
    await page.waitForFunction(() => TRZ.prev && !TRZ.rod && document.querySelector('#trzIgual')); };
  await passo('061 horários futuros: outro cliente na mesma hora dá lugar ao de lá, e a prévia diz quem marcou pelo site', async () => {
    await page.setViewportSize({ width: 1280, height: 900 }); await abreF();
    if (!(await page.isChecked('#trzEsp'))) throw new Error('devia vir ligada');
    const p = await page.evaluate(() => ({ ag: TRZ.prev.ag, s: TRZ.prev.tudo.sum }));
    if (p.ag.entram !== 2 || p.ag.trocados !== 1 || p.ag.ocupado || p.s.mao !== 1) throw new Error(JSON.stringify(p));
    if (!/Igual Do Site.*lá está Igual Lá Também/.test(await texto('#trzSiteSai')) || !/Igual De Lá.*no lugar de Igual Daqui/.test(await texto('#trzTroca')) || !/Igual Só Aqui/.test(await texto('#trzSai'))) throw new Error('listas');
    if (await page.$('#trzSoAqui') || await page.$('#trzCmd') || await page.$('#trzClube') || await page.$('#trzProd') || !/Trazer para a agenda/.test(await texto('#trzOk')) || /comanda/.test(await texto('#trzArq'))) throw new Error('partes do arquivo completo');
    if (await foto() !== antes) throw new Error('a prévia gravou');
    await page.screenshot({ path: OUT + 'igual-futuros.png', fullPage: true });
  });
  await passo('061 horários futuros: desligada, volta ao jeito de antes (o ocupado fica de fora) e a opção continua na tela', async () => {
    await page.uncheck('#trzEsp'); await page.click('#trzAt'); await page.waitForFunction(() => TRZ.prev && !TRZ.rod && !TRZ.prev.tudo && document.querySelector('#trzIgual'));
    const a = await page.evaluate(() => TRZ.prev.ag); if (a.ocupado !== 2 || a.ja_existe !== 1 || a.entram) throw new Error(JSON.stringify(a));
    if (await page.isChecked('#trzEsp')) throw new Error('caixa'); await page.check('#trzEsp'); await page.click('#trzAt'); await page.waitForFunction(() => TRZ.prev && !TRZ.rod && TRZ.prev.tudo && document.querySelector('#trzSiteSai'));
  });
  await passo('061 horários futuros: traz, a agenda de amanhã fica como lá, ontem não muda, ninguém é avisado e o desfazer devolve tudo', async () => {
    const w = async () => JSON.stringify(await q("select (select count(*) from ag_wa_saida)::int w, (select count(*) from ag_notificacoes)::int n, (select count(*) from ag_app_fila)::int a")), w0 = await w();
    await page.click('#trzOk'); await page.waitForSelector('.ov'); await page.click('.ov:last-of-type [data-i="0"]'); await toast(/a agenda está como lá/); await page.waitForSelector('#trzFim');
    if (!/Igual Do Site/.test(await texto('#trzFimSite'))) throw new Error('quem avisar');
    const d = await foto(), certo = 'Igual Feita@09:00/concluido/40 · Igual Sobra@15:00/concluido/38 · Igual Um@09:00/confirmado/0 · Igual De Lá@10:00/confirmado/0 · Igual Lá Também@12:00/confirmado/0';
    if (d !== certo) throw new Error(d); if (await w() !== w0) throw new Error('avisou alguém');
    await abreF(); if (!(await page.isDisabled('#trzOk'))) throw new Error('de novo devia não ter nada'); 
    await page.waitForSelector('#trzLotes [data-lz]'); await page.click('#trzLotes [data-lz]'); await page.waitForSelector('.ov'); await page.click('.ov:last-of-type [data-i="0"]');
    await toast(/Voltaram 4 horários que tinham saído/); if (await foto() !== antes) throw new Error(await foto());
  });
  await passo('061 horários futuros: marcado aqui depois da leitura fica, e a lista diz por quê', async () => {
    await abreF(futuro({ gerado_em: new Date(Date.now() - 5 * 3600000).toISOString() }));
    const f = await texto('#trzFora'); if (!/Igual De Lá.*aqui está Igual Daqui, marcado ou alterado depois da leitura/.test(f)) throw new Error(f);
  });
  await ctx.close(); await browser.close();
  const rpcErros = m.LOG.filter((x) => x.erro || x.motivo === 'erro');
  for (const r of R) if (r[0] !== 'ok') console.log(r.join(' | '));
  if (erros.length) console.log('FALHA erros de página: ' + erros.slice(0, 5).join(' / '));
  if (rpcErros.length) console.log('FALHA erros no servidor: ' + JSON.stringify(rpcErros.slice(0, 3)));
  console.log(`RESULTADO ${R.filter((r) => r[0] === 'ok').length} ok / ${R.filter((r) => r[0] !== 'ok').length + (erros.length ? 1 : 0) + (rpcErros.length ? 1 : 0)} falhas`);
  await m.pool.end();
})().catch(async (e) => { console.error('ERRO GERAL', e); try { await m.pool.end(); } catch { /* já fechou */ } process.exit(1); });
