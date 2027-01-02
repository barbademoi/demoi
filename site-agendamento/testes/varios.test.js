// Site e painel no navegador (067): mais horários do clube para um assinante (ficha no painel e "para quem é" no site). Tudo inventado.
const { chromium } = require('playwright');
const m = require('./mock.js');
const OUT = (process.env.OUT || require('os').tmpdir()) + '/';
const ARQ = require('path').join(__dirname, '..', 'admin', 'index.html');
const HOST = 'https://painel.test/', PIN = 'TROQUE-ESTA-SENHA';
const R = []; const erros = []; let page;
async function passo(nome, fn) {
  try { await fn(); R.push(['ok', nome]); } catch (e) { R.push(['FALHA', nome, String(e.message || e).split('\n')[0].slice(0, 500)]); await page.screenshot({ path: OUT + 'falha-va-' + R.length + '.png' }).catch(() => {}); }
}
// foto limpa, sem os recados e com a animação terminada
const foto = async (n) => { await page.evaluate(() => document.querySelectorAll('.toast').forEach((e) => { e.style.display = 'none'; })); await page.waitForTimeout(450); await page.screenshot({ path: OUT + n + '.png' }); };
const exige = (c, t) => { if (!c) throw new Error(t); };
(async () => {
  const q = async (s, p) => (await m.pool.query(s, p)).rows;
  const B = (await q('select barbearia_id from ag_config limit 1'))[0].barbearia_id;
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, locale: 'pt-BR', deviceScaleFactor: 2 });
  page = await ctx.newPage(); page.setDefaultTimeout(6000);
  page.on('pageerror', (e) => erros.push('pageerror: ' + e.message));
  await m.rotear(page); await m.servir(page, HOST, ARQ); await page.goto(HOST);
  await page.evaluate(() => localStorage.setItem('demoi_push_dica', '1'));
  await page.fill('#pin', PIN); await page.click('#btnEntrar'); await page.waitForSelector('#app:not([hidden])');
  const toast = (t) => page.waitForSelector('.toast:has-text("' + t + '")');
  const site = require('path').join(__dirname, '..', 'app', 'index.html'), painel = page;
  await q("update ag_config set site_ordem = 'profissional'");   // 067; o dia primeiro (069) vem depois
  const DAVI = (await q("select id from ag_barbeiros where nome = 'Davi'"))[0].id;
  const nomes = async () => (await q("select cliente_nome n from ag_agendamentos where cliente_chave = ag_chave('11970680001') and status = 'confirmado' order by criado_em")).map((x) => x.n);
  await q("insert into ag_assinantes(barbearia_id, nome, telefone, telefone_chave, status) values ($1, 'Jorge Exemplo', '11970680001', ag_chave('11970680001'), 'ativo')", [B]);
  await q("update ag_config set clube_limite = 2, site_max_por_telefone = 5, clube_limite_por = 'pessoa'");
  const sctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, locale: 'pt-BR', deviceScaleFactor: 2 });
  const noSite = async () => { if (page !== painel) await page.close(); page = await sctx.newPage(); page.setDefaultTimeout(8000); page.on('pageerror', (e) => erros.push('site: ' + e.message)); await m.rotear(page); await m.servir(page, 'https://agendar.test/', site); await page.goto('https://agendar.test/'); };
  const tela = (id) => page.waitForFunction((i) => document.querySelector('.screen.active').id === i, id);
  const bt = async () => { await page.waitForFunction(() => !document.querySelector('#btn').disabled); await page.click('#btn'); };
  const ateConfirmar = async () => { await tela('scrServico'); await page.evaluate((d) => { S.servico = SERVICOS.find((x) => x.nome === 'Cabelo Clube'); S.barbeiro = BARBEIROS.find((x) => x.id === d); go('scrBarbeiro'); }, DAVI);
    await bt(); await tela('scrHorario'); for (let i = 0; i < 6 && !(await page.$('#horarios .hora:not(.off), #horarios [data-h]')); i++) { await page.waitForTimeout(400); } await page.waitForSelector('#horarios [data-h]'); await page.click('#horarios [data-h]'); await bt(); await tela('scrConfirmar'); };
  await passo('ficha: começa na regra geral e libera para 3 pessoas', async () => {
    await page.evaluate(() => { location.hash = '#clube'; }); await page.waitForTimeout(300); await page.evaluate(() => abrirFicha('1170680001')); await page.waitForSelector('#fLi'); exige(/Até 2 \(regra geral\)/.test(await page.textContent('#fichaBox')), 'sem a regra geral');
    await page.click('#fLi'); await page.waitForSelector('#liP .on[data-n="1"]'); await page.fill('#liN', '0'); await page.click('#liOk'); await page.waitForFunction(() => /1 a 30/.test(document.querySelector('#liE').textContent));
    await page.click('#liP [data-n="3"]'); exige((await page.textContent('#liE')) === '', 'o erro ficou na tela'); exige((await page.inputValue('#liN')) === '6' && /Jorge/.test(await page.textContent('#liR')), await page.textContent('#liR')); await foto('va-liberar'); await page.click('#liOk'); await toast('até 6 horários'); await page.waitForSelector('#fichaBox .tag:has-text("Liberado")');
    await page.$eval('#fLi', (e) => e.scrollIntoView({ block: 'center' })); await foto('va-ficha');
  });
  await passo('site: precisa dizer para quem é; filho entra com o nome dele', async () => {
    await noSite(); await page.fill('#tel', '11970680001'); await bt(); await ateConfirmar(); await page.waitForSelector('#paraOps .op'); await bt(); await page.waitForFunction(() => /para quem/.test(document.querySelector('#confErr').textContent)); exige((await nomes()).length === 0, 'marcou');
    await page.click('#paraOps [data-p="+"]'); await bt(); await page.waitForFunction(() => /nome de quem vem/.test(document.querySelector('#confErr').textContent));
    await page.fill('#paraNome', 'Pedro'); await foto('va-site'); await bt(); await tela('scrSucesso'); exige(/O horário de Pedro está confirmado/.test(await page.textContent('#okMsg')), await page.textContent('#okMsg')); exige((await nomes()).join() === 'Pedro (Jorge)', (await nomes()).join()); await foto('va-ok');
  });
  await passo('site: marca de novo; Pedro fica lembrado, e o titular marca no nome dele', async () => {
    await bt(); await ateConfirmar(); await page.waitForSelector('#paraOps [data-p="Pedro"]'); exige(!(await page.$('#paraOps .sel')), 'já veio escolhido'); await foto('va-site2'); await page.click('#paraOps [data-p=""]'); await bt(); await tela('scrSucesso');
    await bt(); await ateConfirmar(); await page.click('#paraOps [data-p="Pedro"]'); await bt(); await tela('scrSucesso'); exige((await nomes()).join() === 'Pedro (Jorge),Jorge Exemplo,Pedro (Jorge)', (await nomes()).join());
  });
  await passo('site: assinante sem liberação não vê a pergunta', async () => {
    await q("insert into ag_assinantes(barbearia_id, nome, telefone, telefone_chave, status) values ($1, 'Comum Exemplo', '11970680002', ag_chave('11970680002'), 'ativo')", [B]);
    await page.evaluate(() => localStorage.clear()); await noSite(); await page.fill('#tel', '11970680002'); await bt(); await ateConfirmar(); exige(!(await page.isVisible('#paraWrap')), 'perguntou'); await bt(); await tela('scrSucesso');
  });
  await passo('ficha: volta para a regra geral', async () => {
    await page.close(); page = painel; await page.click('#fLi'); await page.click('#liP [data-n="1"]'); await page.click('#liOk'); await toast('regra geral'); exige((await q("select limite_clube l from ag_assinantes where nome = 'Jorge Exemplo'"))[0].l === null, 'não voltou');
  });
  await passo('ficha (068): marca o cartão do AS Pay, aparece na lista e no filtro, e a regra fica em Mensagens', async () => {
    const tem = async () => (await q("select cartao_la l from ag_assinantes where nome = 'Jorge Exemplo'"))[0].l;
    await q("update ag_assinantes set valor = 80, cobranca = 'manual' where nome = 'Jorge Exemplo'"); await page.evaluate(() => fichaAssinante());
    await page.waitForSelector('#fCl'); await page.click('#fCl'); await toast('Marcado: cartão cadastrado'); exige(await tem(), 'não gravou');
    await page.waitForFunction(() => /Tirar a marca/.test(document.querySelector('#fCl').textContent)); await page.$eval('#fCl', (e) => e.scrollIntoView({ block: 'center' })); await foto('va-cartao-ficha');
    await page.click('#fVolta'); await page.waitForSelector('#cbTabs [data-a="contratos"]'); await page.click('#cbTabs [data-a="contratos"]'); await page.waitForSelector('#aS [data-s="cartao_la"] b'); await page.click('#aS [data-s="cartao_la"]');
    await page.waitForFunction(() => document.querySelectorAll('#aL [data-a]').length === 1 && /Jorge[^]*Cartão no AS Pay/.test(document.querySelector('#aL').textContent)); await foto('va-cartao-lista');
    await page.click('#cbTabs [data-a="msgs"]'); await page.waitForSelector('#cmC'); exige(await page.isChecked('#cmC'), 'a regra veio desligada');
    await page.$eval('#cmC', (e) => e.scrollIntoView({ block: 'center' })); await foto('va-cartao-msgs');
    await page.uncheck('#cmC'); await page.fill('#cmH', '10:00'); await page.click('#cmOk'); await toast('Mensagens do clube salvas'); exige((await q('select cobranca_pula_cartao p from ag_wa_config'))[0].p === false, 'não desligou');
    await page.evaluate(() => abrirFicha('1170680001')); await page.waitForSelector('#fCl'); await page.click('#fCl'); await toast('Marca tirada'); exige(!(await tem()), 'não tirou');
  });
  // 069: primeiro o dia, depois quem tem vaga; mais dias para quem não é do clube
  await q("update ag_config set site_ordem = 'dia', dias_a_frente = 8, dias_avulso = 0, fila_ativa = true, clube_limite = 9, site_max_por_telefone = 0");
  const CAI = (await q("select id from ag_barbeiros where nome = 'Caique'"))[0].id, RAN = (await q("select id from ag_barbeiros where nome = 'Rangel'"))[0].id;
  const CORTE = (await q("select id from ag_servicos where nome = 'Corte de cabelo'"))[0].id;
  const DIA = (await q("select min(d)::date::text d from generate_series(ag_hoje() + 2, ag_hoje() + 8, interval '1 day') d where extract(dow from d) between 2 and 5"))[0].d;
  const LOT = (await q("select min(d)::date::text d from generate_series($1::date + 1, $1::date + 6, interval '1 day') d where extract(dow from d) between 2 and 5 and d::date <= ag_hoje() + 8", [DIA]))[0].d;
  // Caique lotado (bloqueio parcial do expediente inteiro menos 10 min), Rangel de folga, no DIA; no LOT, todo mundo lotado
  await q("insert into ag_bloqueios(barbearia_id, barbeiro_id, data, inicio, fim, motivo) values ($1, $2, $3, '00:00', '10:00', 'x'), ($1, $2, $3, '10:00', '23:59', 'x'), ($1, $4, $3, '00:00', '23:59', 'Folga'), ($1, null, $5, '00:00', '10:00', 'x'), ($1, null, $5, '10:00', '23:59', 'x')", [B, CAI, DIA, RAN, LOT]);
  const esquece = async () => { await noSite(); await page.evaluate(() => localStorage.clear()); };
  const noDia = async (fone) => { await esquece(); await page.reload(); await page.waitForSelector('#tel', { state: 'visible' }); await page.fill('#tel', fone); await bt(); await tela('scrServico'); };
  const cartao = (id) => page.$eval('#barbLista .barber[data-id="' + id + '"]', (e) => e.className + '|' + e.textContent);
  const avulsos = () => page.evaluate((c) => { S.servico = SERVICOS.find((x) => x.id === c); render(); }, CORTE);
  await passo('dia primeiro: escolhe o dia e vê quem tem vaga, quem esgotou e quem não atende', async () => {
    await noDia('11970690077'); await avulsos(); await bt(); await tela('scrBarbeiro');
    exige(/Dia e profissional/.test(await page.textContent('#passoTxt')) && await page.isDisabled('#btn') && !(await page.$('#barbLista .barber')), 'não pediu o dia primeiro'); await foto('dp-1-dia');
    exige((await page.$$('#dpDias .dia')).length <= 9, 'mais dias do que o liberado');
    await page.click('#dpDias .dia[data-d="' + DIA + '"]'); await page.waitForSelector('#barbLista .barber');
    exige(/A partir de \d\d:\d\d|1 horário/.test(await cartao(DAVI)), 'Davi: ' + await cartao(DAVI));
    exige(/esg/.test(await cartao(CAI)) && /Esgotado/.test(await cartao(CAI)) && /Fila de espera/.test(await cartao(CAI)), 'Caique: ' + await cartao(CAI));
    exige(/fora/.test(await cartao(RAN)) && /Não atende/.test(await cartao(RAN)) && !/Fila/.test(await cartao(RAN)), 'Rangel: ' + await cartao(RAN));
    const ord = await page.$$eval('#barbLista .barber', (e) => e.map((x) => /fora/.test(x.className) ? 2 : /esg/.test(x.className) ? 1 : 0)); exige(ord.join() === [...ord].sort().join(), 'ordem ' + ord);
    await page.click('#barbLista .barber[data-id="' + CAI + '"] b'); exige(await page.isDisabled('#btn'), 'deixou escolher quem está esgotado'); await foto('dp-2-prof');
  });
  await passo('dia primeiro: fila do esgotado já vem com o dia e o profissional, e volta para a mesma tela', async () => {
    await page.click('#barbLista [data-fila="' + CAI + '"]'); await tela('scrFila');
    exige((await page.$eval('#filaDias .sel', (e) => e.dataset.d)) === DIA && (await page.$eval('#filaBarbs .sel', (e) => e.dataset.b)) === CAI, 'fila sem o dia ou o profissional');
    await page.click('#back'); await tela('scrBarbeiro'); await page.waitForSelector('#barbLista .barber.esg');
  });
  await passo('dia primeiro: dia todo lotado oferece a fila do dia', async () => {
    await page.click('#dpDias .dia[data-d="' + LOT + '"]'); await page.waitForSelector('#barbLista .dplot .btn'); exige(!(await page.$('#barbLista .barber:not(.esg):not(.fora)')), 'alguém com vaga'); await foto('dp-3-lotado');
    await page.click('#barbLista .dplot .btn'); await tela('scrFila'); exige((await page.$eval('#filaBarbs .sel', (e) => e.dataset.b)) === '', 'fila com profissional'); await page.click('#back'); await tela('scrBarbeiro');
  });
  await passo('dia primeiro: escolhe o profissional, o horário e agenda nesse dia; trocar de dia solta quem não tem vaga', async () => {
    await page.click('#dpDias .dia[data-d="' + DIA + '"]'); await page.click('#barbLista .barber[data-id="' + DAVI + '"]');
    await page.click('#dpDias .dia[data-d="' + LOT + '"]'); await page.waitForSelector('#barbLista .dplot'); exige(await page.isDisabled('#btn'), 'seguiu com quem não tem vaga');
    await page.click('#dpDias .dia[data-d="' + DIA + '"]'); await page.click('#barbLista .barber[data-id="' + DAVI + '"]'); await bt(); await tela('scrHorario');
    exige(!(await page.isVisible('#dias')) && /com Davi/.test(await page.textContent('#horSub')), 'horário: ' + await page.textContent('#horSub')); await page.waitForSelector('#horarios .hr'); await foto('dp-4-hora');
    await page.click('#back'); await tela('scrBarbeiro'); await page.waitForSelector('#barbLista .barber.sel'); await bt(); await tela('scrHorario');
    await page.click('#horarios .hr'); await bt(); await tela('scrConfirmar'); await page.fill('#nome', 'Davi Teste'); await bt(); await tela('scrSucesso');
    const a = await q("select data::text d, barbeiro_id b from ag_agendamentos where cliente_chave = ag_chave('11970690077')"); exige(a.length === 1 && a[0].d === DIA && a[0].b === DAVI, JSON.stringify(a));
  });
  await passo('dia primeiro: o aviso de vaga já abre o dia, o profissional e o horário', async () => {
    const h = (await m.rpc('ag_horarios_site', { p_barbearia: B, p_barbeiro: DAVI, p_data: DIA, p_duracao: 30, p_avulso: true })).map((x) => String(x).slice(0, 5))[2];
    await esquece(); await page.goto('https://agendar.test/?vaga=' + DIA + '&prof=' + DAVI + '&hora=' + h + '&serv=' + CORTE); await page.waitForSelector('#tel', { state: 'visible' }); await page.fill('#tel', '11970690078'); await bt(); await tela('scrServico'); await bt(); await tela('scrBarbeiro');
    await page.waitForSelector('#barbLista .barber.sel[data-id="' + DAVI + '"]'); await bt(); await tela('scrHorario'); await page.waitForSelector('#horarios .hr.sel'); exige((await page.$eval('#horarios .hr.sel', (e) => e.dataset.h)) === h, 'horário errado');
  });
  await passo('mais dias: o painel libera 45 dias para avulsos; o clube continua com 8', async () => {
    await q("insert into ag_assinantes(barbearia_id, nome, telefone, telefone_chave, status) values ($1, 'Dia Clube', '11970690088', ag_chave('11970690088'), 'ativo')", [B]);
    await painel.reload(); await painel.waitForSelector('#app:not([hidden])'); await painel.evaluate(() => { location.hash = '#config'; }); await painel.waitForSelector('#gDa');
    exige((await painel.inputValue('#gDa')) === '0' && await painel.isChecked('#gOd'), 'como começa'); await painel.fill('#gDa', '45'); await painel.$eval('#gDa', (e) => e.scrollIntoView({ block: 'center' })); await painel.waitForTimeout(300); await painel.screenshot({ path: OUT + 'dp-5-config.png' });
    await painel.evaluate(() => { const b = [...document.querySelectorAll('#main button')].find((x) => /^Salvar configura/i.test(x.textContent.trim())) || document.querySelector('#gOk'); b.click(); });
    for (let i = 0; i < 20 && (await q('select dias_avulso n from ag_config'))[0].n !== 45; i++) await painel.waitForTimeout(200);
    exige((await q('select dias_avulso n, site_ordem o, dias_a_frente f from ag_config'))[0].n === 45, 'não salvou');
    const ult = () => page.$$eval('#dpDias .dia', (e) => e[e.length - 1].dataset.d), dif = async (d) => (await q('select ($1::date - ag_hoje())::int n', [d]))[0].n;
    await noDia('11970690079'); await avulsos(); await bt(); await tela('scrBarbeiro'); const la = await ult(); exige((await dif(la)) > 40, 'avulso até ' + la);
    await page.click('#dpDias .dia[data-d="' + la + '"]'); await page.waitForSelector('#barbLista .barber:not(.esg):not(.fora)');
    await noDia('11970690088'); await page.evaluate(() => { S.servico = SERVICOS.find((x) => x.nome === 'Cabelo Clube'); render(); }); await bt(); await tela('scrBarbeiro'); exige((await dif(await ult())) <= 8, 'clube até ' + await ult());
  });
  // 070: luz do WhatsApp na Agenda e faixa quando cai
  const daLuz = async (st, mais) => { await q("update ag_wa_config set instancia = 'x', token = 'y', ligado = true, modo_teste = false, status_conexao = $1, status_em = now(), caiu_em = case when $1 = 'conectado' then null else now() end" + (mais || '') + " where barbearia_id = $2", [st, B]); await painel.evaluate(() => waLuzBuscar()); };
  await passo('luz do WhatsApp: verde na Agenda; se cair, faixa vermelha em todas as telas; volta sozinha', async () => {
    page = painel; await painel.evaluate(() => { location.hash = '#agenda'; }); await painel.waitForSelector('#waLuz', { state: 'attached' });
    await daLuz('conectado'); await painel.waitForSelector('#waLuz[data-e="conectado"]', { state: 'visible' }); exige(!(await painel.isVisible('#waFora')), 'faixa sem ter caído'); await painel.evaluate(() => scrollTo(0, 0)); await foto('luz-1-ok');
    await daLuz('desconectado'); await painel.waitForSelector('#waFora', { state: 'visible' }); exige(/WhatsApp desconectado/.test(await painel.textContent('#waFora')) && !(await painel.isVisible('#waLuz')), await painel.textContent('#waFora')); await foto('luz-2-caiu');
    await painel.evaluate(() => { location.hash = '#clube'; }); await painel.waitForTimeout(400); exige(await painel.isVisible('#waFora'), 'sumiu em outra tela');
    await painel.click('#waFb'); await painel.waitForFunction(() => location.hash === '#whatsapp');
    await daLuz('conectado'); await painel.waitForSelector('#waFora', { state: 'hidden' });
  });
  R.forEach((r) => console.log(r[0] === 'ok' ? '  ok ' + r[1] : 'FALHA ' + r[1] + ' => ' + r[2]));
  if (erros.length) console.log('erros: ' + erros.join(' | '));
  console.log('RESULTADO: ' + R.filter((r) => r[0] === 'ok').length + ' ok / ' + (R.filter((r) => r[0] !== 'ok').length + erros.length) + ' falhas');
  await browser.close(); await m.pool.end(); process.exit(0);
})().catch((e) => { console.log('ERRO GERAL', e); process.exit(1); });
