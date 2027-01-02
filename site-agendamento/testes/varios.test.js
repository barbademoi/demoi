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
  R.forEach((r) => console.log(r[0] === 'ok' ? '  ok ' + r[1] : 'FALHA ' + r[1] + ' => ' + r[2]));
  if (erros.length) console.log('erros: ' + erros.join(' | '));
  console.log('RESULTADO: ' + R.filter((r) => r[0] === 'ok').length + ' ok / ' + (R.filter((r) => r[0] !== 'ok').length + erros.length) + ' falhas');
  await browser.close(); await m.pool.end(); process.exit(0);
})().catch((e) => { console.log('ERRO GERAL', e); process.exit(1); });
