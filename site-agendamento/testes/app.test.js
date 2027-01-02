// Teste de ponta a ponta do site do cliente contra o banco de teste local.
const { chromium } = require('playwright');
const m = require('./mock.js');
const OUT = (process.env.OUT || require('os').tmpdir()) + '/';
const ARQ = require('path').join(__dirname,'..','app','index.html');
const HOST = 'https://agendar.test/';
const B = '60cd4fbd-dc1b-45ba-97d1-052cb6c191c7';
const R = []; let page, erros = [];
const espera = ms => new Promise(r => setTimeout(r, ms));
async function passo(nome, fn){
  try{ await fn(); R.push(['ok', nome]); }
  catch(e){ R.push(['FALHA', nome, String(e.message||e).split('\n')[0].slice(0,300)]);
    try{ await page.screenshot({ path: OUT+'app-falha-'+R.length+'.png' }); }catch(_){} }
}
const tela = () => page.$eval('.screen.active', e => e.id);
async function naTela(id, ms=8000){ await page.waitForFunction(i => document.querySelector('.screen.active') && document.querySelector('.screen.active').id === i, id, { timeout: ms }); }
// plano vencido: o aviso grande (popup) abre por cima da tela do telefone ou de Meus horários
async function naAtraso(ms=8000){ await page.waitForSelector('#popAtr:not([hidden])', { state: 'visible', timeout: ms }); }
async function semAtraso(ms=8000){ await page.waitForSelector('#popAtr', { state: 'hidden', timeout: ms }); }
async function continuar(){ await page.waitForFunction(() => !document.querySelector('#btn').disabled, null, { timeout: 8000 }); await page.click('#btn'); }
// o carrossel de extras passa sem parar; com o mouse em cima ele espera (como uma pessoa no computador)
const EXTRA = id => `#carTrack .caritem:not([aria-hidden])[data-id="${id}"]`;
async function tocarExtra(id){ await page.waitForSelector('#addCar', { state: 'visible' }); await page.hover('#addCar .ch b'); await page.click(EXTRA(id)); }

(async () => {
  const q = async (sql, p) => (await m.pool.query(sql, p)).rows;
  { const { criarHandler } = await import('../supabase/functions/ag-foto/logica.ts');
    m.funcao('ag-foto', criarHandler({ rpc: (fn, args) => m.rpcComo('service_role', fn, args), log: () => {} })); }
  const id = async (t, nome) => (await q(`select id from ${t} where nome=$1`, [nome]))[0].id;
  const DAVI = await id('ag_barbeiros','Davi'), CAIQUE = await id('ag_barbeiros','Caique'), SAULO = await id('ag_barbeiros','Saulo'), RANGEL = await id('ag_barbeiros','Rangel');
  const CORTE = await id('ag_servicos','Corte de cabelo'), BARBA = await id('ag_servicos','Barba'), SOBR = await id('ag_servicos','Sobrancelha');
  const CABCLUBE = await id('ag_servicos','Cabelo Clube'), BARBACLUBE = await id('ag_servicos','Barba Clube');
  // cenário
  await q('insert into ag_barbeiro_servico(barbeiro_id,servico_id,faz) values($1,$2,false)', [DAVI, BARBA]);
  await q('insert into ag_barbeiro_servico(barbeiro_id,servico_id,preco,faz) values($1,$2,45,true)', [CAIQUE, CORTE]);
  await q('update ag_barbeiros set site=false where id=$1', [SAULO]);
  await q("insert into ag_bloqueios(barbearia_id,barbeiro_id,data,inicio,fim,motivo) select $1,$2,ag_hoje()+g,'00:00','23:59','Folga' from generate_series(0,1) g", [B, CAIQUE]);
  await q("insert into ag_bloqueios(barbearia_id,barbeiro_id,data,inicio,fim,motivo) select $1,$2,ag_hoje()+g,'00:00','23:59','Folga' from generate_series(0,20) g", [B, RANGEL]);
  const HOJE = (await q("select ag_hoje()::text d"))[0].d;
  // D0 = hoje, ou o próximo dia em que o Caique trabalha (domingo é fechado e não aparece na lista); a folga cobre hoje e amanhã
  const D0 = (await q(`select min(d)::date::text d from generate_series(ag_hoje(), ag_hoje() + 6, interval '1 day') d
                        where exists (select 1 from ag_horarios h where h.barbeiro_id = $1 and h.dow = extract(dow from d)::int)`, [CAIQUE]))[0].d;
  // D2 = 1º dia depois da folga do Caique em que ele trabalha (domingo é fechado: numa sexta, D2 é a segunda)
  const D2 = (await q(`select min(d)::date::text d from generate_series(ag_hoje() + 2, ag_hoje() + 9, interval '1 day') d
                        where exists (select 1 from ag_horarios h where h.barbeiro_id = $1 and h.dow = extract(dow from d)::int)`, [CAIQUE]))[0].d;

  await q("update ag_config set site_ordem = 'profissional'");   // os passos antigos: primeiro o profissional. O dia primeiro (069) é testado em varios.test.js
  const browser = await chromium.launch();
  const DPR = +(process.env.DPR || 1);
  // nos testes antigos o número é digitado toda vez: o site não lembra o celular (o bloco do app testa o lembrar)
  const novoCtx = async (o) => { const c = await browser.newContext(o);
    await c.addInitScript(() => { try { localStorage.setItem('demoi_lembrar', '0'); } catch (e) {} }); return c; };
  const ctx = await novoCtx({ viewport: { width: 390, height: 844 }, deviceScaleFactor: DPR });
  async function abrir(c = ctx){
    page = await c.newPage(); page.setDefaultTimeout(8000);
    page.on('pageerror', e => erros.push('pageerror: ' + e.message));
    page.on('console', c => { if (c.type() === 'error' && !/404/.test(c.text())) erros.push('console: ' + c.text()); });
    await m.rotear(page); await m.servir(page, HOST, ARQ); await page.goto(HOST);
  }

  await abrir();
  await passo('visual: abre em grafite; o cliente troca para prata e o aparelho lembra', async () => {
    const claro = () => page.evaluate(() => document.documentElement.classList.contains('claro'));
    if (await claro()) throw new Error('abriu em prata');
    await page.click('.media-top .tm'); if (!(await claro()) || await page.getAttribute('.media-top .tm', 'aria-label') !== 'Usar tema escuro') throw new Error('não trocou');
    await page.reload(); if (!(await claro())) throw new Error('esqueceu a escolha');
    await page.click('.media-top .tm'); if (await claro() || await page.evaluate(() => localStorage.getItem('demoi_tema')) !== 'escuro') throw new Error('não voltou para o grafite');
    await page.reload();
  });
  await passo('site: vídeo em looping, logo, fotos e Instagram no início', async () => {
    const fs = require('fs'), path = require('path');
    // todo arquivo de midia/ citado na página existe (no ar não pode dar 404)
    const html = fs.readFileSync(ARQ, 'utf8');
    const refs = [...new Set(html.match(/midia\/[a-z0-9-]+\.(?:jpg|png|webp|mp4|webm)/g) || [])];
    if (refs.length < 10) throw new Error('poucos arquivos citados: ' + refs.length);
    const faltam = refs.filter(r => !fs.existsSync(path.join(path.dirname(ARQ), r)));
    if (faltam.length) throw new Error('faltam: ' + faltam.join(', '));
    if (!(await page.evaluate(() => document.body.classList.contains('inicio')))) throw new Error('sem a classe inicio');
    await page.waitForFunction(() => { const v = document.querySelector('#heroVid'); return v && v.readyState >= 2 && !v.paused; }, null, { timeout: 10000 });
    const src = await page.$eval('#heroVid', v => v.currentSrc);
    if (!/\/midia\/hero\.(mp4|webm)$/.test(src)) throw new Error('vídeo: ' + src);
    const v = await page.$eval('#heroVid', v => ({ muted: v.muted, loop: v.loop, inline: v.playsInline }));
    if (!v.muted || !v.loop || !v.inline) throw new Error('vídeo sem muted/loop/playsinline ' + JSON.stringify(v));
    if (!(await page.$eval('.marca img', i => i.complete && i.naturalWidth))) throw new Error('logo não carregou');
    const fotos = await page.$$eval('#galeria figure:not([aria-hidden]) img', imgs => Promise.all(imgs.map(i => new Promise(r => { const x = new Image(); x.onload = () => r(x.naturalWidth); x.onerror = () => r(0); x.src = i.currentSrc || i.src; }))));
    if (fotos.length !== 4 || fotos.some(w => !w)) throw new Error('fotos: ' + JSON.stringify(fotos));
    await page.waitForFunction(() => !document.querySelector('#lkInsta').hidden, null, { timeout: 8000 });
    const ig = await page.$$eval('[data-rede="ig"]', a => a.map(x => x.getAttribute('href')));
    if (ig.length < 4 || ig.some(h => h !== 'https://www.instagram.com/demoibarbearia/')) throw new Error('Instagram: ' + ig.join(' '));
    if (!(await page.isVisible('#lkInsta')) || !(await page.isVisible('#ctaInsta'))) throw new Error('Instagram não aparece');
    if (!/@demoibarbearia/.test(await page.textContent('#ctaInsta'))) throw new Error('sem o @ no botão');
    if (await page.isVisible('#lkWa') || await page.isVisible('#ctaWa')) throw new Error('WhatsApp apareceu sem número cadastrado');
    if (await page.isVisible('.topo')) throw new Error('cabeçalho pequeno aparece no início');
    await espera(1300); await page.screenshot({ path: OUT + 'site-inicio.png' });
  });
  await passo('avulso: telefone e lista de serviços avulsos', async () => {
    await page.fill('#tel', '35999990101'); await continuar(); await naTela('scrServico');
    const ids = await page.$$eval('#servLista .card', e => e.map(x => x.dataset.id));
    if (!ids.includes(CORTE) || ids.includes(CABCLUBE)) throw new Error('lista errada ' + ids.length);
    const adds = await page.$$eval('#addLista .card', e => e.length); if (adds < 1) throw new Error('sem adicionais');
  });
  await passo('avulso: Barba → Davi não aparece (não faz) e Saulo fora do site', async () => {
    await page.click(`#servLista .card[data-id="${BARBA}"]`); await continuar(); await naTela('scrBarbeiro');
    const bs = await page.$$eval('#barbLista .barber', e => e.map(x => x.dataset.id));
    if (bs.includes(DAVI)) throw new Error('Davi aparece'); if (bs.includes(SAULO)) throw new Error('Saulo aparece');
    await page.click('#back'); await naTela('scrServico');
  });
  await passo('avulso: Corte + Sobrancelha com Caique mostra preço dele (R$ 55)', async () => {
    await page.click(`#servLista .card[data-id="${CORTE}"]`); await tocarExtra(SOBR);
    await continuar(); await naTela('scrBarbeiro');
    const bp = await page.$eval(`#barbLista .barber[data-id="${CAIQUE}"]`, e => e.textContent); if (!/55,00/.test(bp)) throw new Error(bp);
    const dv = await page.$eval(`#barbLista .barber[data-id="${DAVI}"]`, e => e.textContent); if (/R\$/.test(dv)) throw new Error('Davi com preço: ' + dv);
    await page.click(`#barbLista .barber[data-id="${CAIQUE}"]`);
  });
  await passo('avulso: pula hoje e amanhã (folga) e abre o 1º dia com horário', async () => {
    await continuar(); await naTela('scrHorario');
    await page.waitForSelector('#horarios .hr', { timeout: 8000 });
    const sel = await page.$eval('#dias .dia.sel', e => e.dataset.d); if (sel !== D2) throw new Error('dia escolhido ' + sel + ' (esperado ' + D2 + ')');
    const dias = await page.$$eval('#dias .dia', e => e.map(x => x.dataset.d)); if (dias.some(d => new Date(d + 'T12:00').getDay() === 0)) throw new Error('domingo na lista');
  });
  await passo('avulso: tocar no dia de folga (hoje, ou o próximo dia de trabalho) mostra "sem horários" + fila, sem pular sozinho', async () => {
    await page.click(`#dias .dia[data-d="${D0}"]`); await page.waitForSelector('#irFila');
    // aviso grande: sem horário nesse dia (com outro profissional ou ninguém), com a fila de espera
    await page.waitForSelector('#pop:not([hidden])', { timeout: 12000 });
    if (!/Sem horário/i.test(await page.textContent('#popT'))) throw new Error('aviso: ' + await page.textContent('#popT'));
    await page.click('#popB .btn:has-text("Escolher outro dia")'); await page.waitForSelector('#pop', { state: 'hidden' });
    const sel = await page.$eval('#dias .dia.sel', e => e.dataset.d); if (sel !== D0) throw new Error('pulou para ' + sel);
    await page.click(`#dias .dia[data-d="${D2}"]`); await page.waitForSelector('#horarios .hr');
  });
  await passo('avulso: confirma e agenda (R$ 55, 55 min)', async () => {
    { const g = await page.$$eval('#horarios > *', els => { let p = ''; const e = []; els.forEach(x => { if (x.className === 'per') p = x.textContent; else { const h = x.dataset.h, c = h < '12:00' ? 'Manhã' : h < '18:00' ? 'Tarde' : 'Noite'; if (c !== p) e.push(h + ' em ' + p); } }); return e; });
      if (g.length) throw new Error('período errado: ' + g);
      if (!/R\$/.test(await page.textContent('#fSum b')) || !(await page.isVisible('#fSum'))) throw new Error('o total não está à vista'); }
    await page.click('#horarios .hr'); await continuar(); await naTela('scrConfirmar');
    const tot = await page.textContent('#totalVal'); if (!/55,00/.test(tot)) throw new Error('total ' + tot);
    const res = await page.textContent('#resumo'); if (!/55 min/.test(res)) throw new Error('duração ' + res);
    await page.fill('#nome', 'Cliente Site'); await continuar(); await naTela('scrSucesso');
    const a = await q("select a.origem, a.cliente_nome, (select sum(preco) from ag_agendamento_servicos i where i.agendamento_id=a.id)::text t from ag_agendamentos a where cliente_chave=ag_chave('35999990101')");
    if (a.length !== 1 || a[0].origem !== 'site' || a[0].t !== '55.00') throw new Error(JSON.stringify(a));
    if (await page.isVisible('#okWa')) throw new Error('aviso do WhatsApp apareceu com o envio desligado');
  });
  await passo('site: no fim do agendamento, convite para o Instagram', async () => {
    if (!(await page.isVisible('#okInsta'))) throw new Error('sem o botão do Instagram no sucesso');
    const h = await page.getAttribute('#okInsta', 'href'); if (h !== 'https://www.instagram.com/demoibarbearia/') throw new Error(h);
  });
  await page.screenshot({ path: OUT+'app-sucesso.png' });
  await page.close();

  await q('update ag_config set wa_aviso_site = true');   // WhatsApp automático ligado: o site avisa
  await abrir();
  await passo('clube: assinante vê só o serviço do plano dele', async () => {
    await page.fill('#tel', '(35) 9 0000-0002'); await continuar(); await naTela('scrServico');
    const ids = await page.$$eval('#servLista .card', e => e.map(x => x.dataset.id));
    if (ids.length !== 1 || ids[0] !== CABCLUBE) throw new Error('lista ' + JSON.stringify(ids));
    const b = await page.textContent('#saud'); if (!/Clube/.test(b)) throw new Error('sem selo do clube');
  });
  await passo('clube: agenda Cabelo Clube com Davi (incluso, sem pedir nome)', async () => {
    await page.click(`#servLista .card[data-id="${CABCLUBE}"]`); await continuar(); await naTela('scrBarbeiro');
    await page.click(`#barbLista .barber[data-id="${DAVI}"]`); await continuar(); await naTela('scrHorario');
    await page.waitForSelector('#horarios .hr'); await page.click('#horarios .hr'); await continuar(); await naTela('scrConfirmar');
    if (await page.isVisible('#nome')) throw new Error('pediu nome do assinante');
    const tot = await page.textContent('#totalVal'); if (!/Incluso/.test(tot)) throw new Error(tot);
    await continuar(); await naTela('scrSucesso');
    await q('update ag_config set wa_aviso_site = false');
    if (!/responda SAIR/.test(await page.textContent('#okWa')) || !(await page.isVisible('#okWa'))) throw new Error('não avisou do WhatsApp');
    await page.screenshot({ path: OUT+'app-sucesso-wa.png' });
  });
  await passo('clube: 2º horário em outro dia passa', async () => {
    await continuar(); await naTela('scrServico'); // fazer outro
    await page.click(`#servLista .card[data-id="${CABCLUBE}"]`); await continuar(); await naTela('scrBarbeiro');
    await page.click(`#barbLista .barber[data-id="${DAVI}"]`); await continuar(); await naTela('scrHorario');
    await page.waitForSelector('#horarios .hr');
    const dias = await page.$$eval('#dias .dia', e => e.map(x => x.dataset.d)); const sel = await page.$eval('#dias .dia.sel', e => e.dataset.d);
    await page.click(`#dias .dia[data-d="${dias[dias.indexOf(sel) + 1]}"]`); await page.waitForSelector('#horarios .hr');
    await page.click('#horarios .hr'); await continuar(); await naTela('scrConfirmar'); await continuar(); await naTela('scrSucesso');
  });
  await passo('clube: 3º horário na semana é recusado com aviso', async () => {
    await continuar(); await naTela('scrServico');
    await page.click(`#servLista .card[data-id="${CABCLUBE}"]`); await continuar(); await naTela('scrBarbeiro');
    await page.click(`#barbLista .barber[data-id="${DAVI}"]`); await continuar(); await naTela('scrHorario');
    await page.waitForSelector('#horarios .hr'); await page.click('#horarios .hr:last-child'); await continuar(); await naTela('scrConfirmar');
    await page.click('#btn'); await page.waitForFunction(() => document.querySelector('#confErr').textContent.length > 3);
    const t = await page.textContent('#confErr'); if (!/Clube marcados/.test(t)) throw new Error(t);
    await page.waitForSelector('#pop:not([hidden])');
    if (!/Você já tem 2 horários marcados/.test(await page.textContent('#popT'))) throw new Error('aviso: ' + await page.textContent('#popT'));
    await page.click('#popB .btn:has-text("Entendi")'); await page.waitForSelector('#pop', { state: 'hidden' });
    const n = await q("select count(*)::int n from ag_agendamentos where cliente_chave=ag_chave('35900000002') and status='confirmado'"); if (n[0].n !== 2) throw new Error('n=' + n[0].n);
  });
  await passo('clube: com 2 horários marcados, o aviso grande aparece logo depois do telefone', async () => {
    await page.close(); await abrir();
    await page.fill('#tel', '35900000002'); await continuar();
    await page.waitForSelector('#pop:not([hidden])', { timeout: 8000 });
    const tt = await page.textContent('#popT'), x = await page.textContent('#popX');
    if (!/Você já tem 2 horários marcados/.test(tt) || !/Quando for atendido no mais próximo/.test(x)) throw new Error('aviso: ' + tt + ' / ' + x);
    await page.screenshot({ path: OUT+'app-clube-limite.png' });
    await page.click('#popB .btn:has-text("Entendi")'); await page.waitForSelector('#pop', { state: 'hidden' });
    if ((await page.evaluate(() => document.querySelector('.screen.active').id)) !== 'scrTel') throw new Error('saiu da tela do telefone');
  });
  await page.close();

  await abrir();
  await passo('fila: sem vaga → pergunta horário, serviço e profissional (e o nome)', async () => {
    await page.fill('#tel', '35999990202'); await continuar(); await naTela('scrServico');
    await page.click(`#servLista .card[data-id="${CORTE}"]`); await continuar(); await naTela('scrBarbeiro');
    await page.click(`#barbLista .barber[data-id="${RANGEL}"]`); await continuar(); await naTela('scrHorario');
    await page.waitForSelector('#irFila', { timeout: 12000 });
    // aviso grande: o Rangel não tem horário nos próximos dias; a fila dele fica a um toque
    await page.waitForSelector('#pop:not([hidden])', { timeout: 12000 });
    if (!/Sem horário/i.test(await page.textContent('#popT'))) throw new Error('aviso: ' + await page.textContent('#popT'));
    await page.screenshot({ path: OUT+'app-sem-horario-aviso.png' });
    await page.click('#popB .btn:has-text("fila")'); await naTela('scrFila');
    for (const s of ['#filaDias .dia', '#filaHoras .op', '#filaHoraCerta', '#filaServico', '#filaBarbs .pill', '#filaNome']) if (!(await page.isVisible(s))) throw new Error('faltou ' + s);
    const viu = await page.$eval('#dias .dia.sel', e => e.dataset.d), dsel = await page.$eval('#filaDias .dia.sel', e => e.dataset.d);
    if (dsel !== viu) throw new Error('o dia não veio marcado: ' + dsel + ' (estava vendo ' + viu + ')');
    if (!(await page.$('#filaDias .dia[data-d="qualquer"]'))) throw new Error('sem "Qualquer dia"');
    const serv = await page.$eval('#filaServico', e => e.value); if (serv !== CORTE) throw new Error('serviço não veio marcado: ' + serv);
    const bsel = await page.$eval('#filaBarbs .pill.sel', e => e.dataset.b); if (bsel !== RANGEL) throw new Error('profissional não veio marcado: ' + bsel);
    if (await page.$('#filaHoras .op.sel')) throw new Error('horário já veio marcado');
    await page.screenshot({ path: OUT+'app-fila-perguntas.png', fullPage: true });
    await page.fill('#filaNome', 'Quer Vaga');
    await page.click('#btn'); let e = await page.textContent('#filaErr'); if (!/horário/.test(e)) throw new Error('sem aviso de horário: ' + e);
    await page.click('#filaHoras .op[data-h="fim"]');
    if (!(await page.$('#filaHoras .op.sel[data-h="fim"]'))) throw new Error('fim da tarde não ficou marcado');
    await page.click('#filaBarbs .pill[data-b=""]');
    await page.click('#filaDias .dia[data-d="qualquer"]');
    if (!(await page.$('#filaDias .dia.sel[data-d="qualquer"]'))) throw new Error('"Qualquer dia" não ficou marcado');
    if (!(await page.$('#filaHoras .op.sel[data-h="fim"]'))) throw new Error('trocar o dia apagou o horário escolhido');
    await page.fill('#filaNome', ''); await page.click('#btn'); e = await page.textContent('#filaErr'); if (!/nome/.test(e)) throw new Error('sem aviso de nome: ' + e);
    await page.fill('#filaNome', 'Quer Vaga'); await page.click('#btn'); await naTela('scrFilaOk');
    const res = await page.textContent('#filaOkResumo'); if (!/Fim da tarde/.test(res) || !/Sem preferência/.test(res) || !/Qualquer dia/.test(res)) throw new Error('resumo: ' + res);
    const f = await q("select cliente_nome, servico_id, barbeiro_id, horario_desejado, to_char(hora_de,'HH24:MI') de, hora_ate, data from ag_fila_espera where cliente_chave=ag_chave('35999990202')");
    if (f.length !== 1 || f[0].cliente_nome !== 'Quer Vaga' || f[0].barbeiro_id !== null || f[0].servico_id !== CORTE || f[0].data !== null
        || !/^Fim da tarde/.test(f[0].horario_desejado) || f[0].de !== '17:00' || f[0].hora_ate !== null) throw new Error(JSON.stringify(f));
  });
  await page.screenshot({ path: OUT+'app-fila.png' });
  await passo('fila desligada no painel → aviso, sem entrar', async () => {
    await q('update ag_config set fila_ativa=false');
    try {
      await continuar(); await naTela('scrServico'); await page.click(`#servLista .card[data-id="${CORTE}"]`); await continuar();
      await page.click(`#barbLista .barber[data-id="${RANGEL}"]`); await continuar(); await naTela('scrHorario');
      await page.waitForFunction(() => /Sem horários/.test(document.querySelector('#horWrap').textContent), null, { timeout: 12000 });
      // o site guardou a config antiga (fila ligada): o servidor recusa e o site avisa
      await page.waitForSelector('#pop:not([hidden])', { timeout: 12000 });
      const temBotao = await page.$('#popB .btn:has-text("fila")');
      if (temBotao) { await temBotao.click(); await naTela('scrFila'); await page.click('#filaHoras .op[data-h="qualquer"]');
        await page.click('#btn'); await page.waitForFunction(() => /fechada/.test(document.querySelector('#filaErr').textContent), null, { timeout: 5000 }).catch(() => {});
        const t = await page.textContent('#filaErr'); if (!/fechada/.test(t)) throw new Error(t); }
    } finally { await q('update ag_config set fila_ativa=true'); }
  });
  await page.close();

  await q('update ag_servicos set sem_tempo = true, desconto_clube = 10 where id = $1', [SOBR]);
  await abrir();
  await passo('clube: Sobrancelha "sem tempo extra" e com desconto de membro', async () => {
    try {
      await page.fill('#tel', '35900000001'); await continuar(); await naTela('scrServico');
      const card = await page.textContent(`#addLista .card[data-id="${SOBR}"]`);
      if (!/sem tempo extra/.test(card) || !/membro −10%/.test(card) || !/9,00/.test(card)) throw new Error('cartão: ' + card);
      const principal = await page.$eval('#servLista .card', e => e.dataset.id);
      await page.click(`#servLista .card[data-id="${principal}"]`); await tocarExtra(SOBR); await continuar(); await naTela('scrBarbeiro');
      await page.click('#barbLista .barber'); await continuar(); await naTela('scrHorario');
      await page.waitForSelector('#horarios .hr', { timeout: 12000 }); await page.click('#horarios .hr'); await continuar(); await naTela('scrConfirmar');
      const dur = (await q('select duracao_min from ag_servicos where id = $1', [principal]))[0].duracao_min;
      const resumo = await page.textContent('#resumo'), total = await page.textContent('#totalVal');
      if (!resumo.includes('Duração' + dur + ' min')) throw new Error('resumo: ' + resumo);
      if (!/9,00/.test(total)) throw new Error('total: ' + total);
      await continuar(); await naTela('scrSucesso');
      const a = await q("select a.duracao_min, a.total::text t, s.preco::text p from ag_agendamentos a join ag_agendamento_servicos s on s.agendamento_id = a.id and s.servico_id = $1 where a.cliente_chave = ag_chave('35900000001') and a.status = 'confirmado'", [SOBR]);
      if (a.length !== 1 || a[0].duracao_min !== dur || Number(a[0].p) !== 9) throw new Error(JSON.stringify(a));
    } finally { await q('update ag_servicos set sem_tempo = false, desconto_clube = 0 where id = $1', [SOBR]); }
  });
  await page.close();

  await abrir();
  await passo('sem horário com o profissional: o aviso oferece outro profissional, que abre no mesmo dia', async () => {
    await page.fill('#tel', '35999990204'); await continuar(); await naTela('scrServico');
    await page.click(`#servLista .card[data-id="${CORTE}"]`); await continuar(); await naTela('scrBarbeiro');
    await page.click(`#barbLista .barber[data-id="${RANGEL}"]`); await continuar(); await naTela('scrHorario');
    await page.waitForSelector('#pop:not([hidden])', { timeout: 12000 });
    await page.click('#popB .btn:has-text("Escolher outro dia")'); await page.waitForSelector('#pop', { state: 'hidden' });
    await page.click(`#dias .dia[data-d="${D2}"]`);
    await page.waitForSelector('#popB .btn:has-text("Ver outro profissional")', { timeout: 12000 });
    const x = await page.textContent('#popX'); if (!/Rangel/.test(x) || !/Davi/.test(x)) throw new Error('aviso: ' + x);
    await page.screenshot({ path: OUT+'app-sem-horario-outro.png' });
    await page.click('#popB .btn:has-text("Ver outro profissional")'); await naTela('scrBarbeiro');
    if (await page.isVisible('#pop')) throw new Error('o aviso continuou aberto');
    const dv = await page.$eval(`#barbLista .barber[data-id="${DAVI}"] .bd`, e => e.className + ' | ' + e.textContent);
    if (!/\bok\b/.test(dv) || !/Tem horário/.test(dv)) throw new Error('Davi: ' + dv);
    const rg = await page.$eval(`#barbLista .barber[data-id="${RANGEL}"] .bd`, e => e.textContent); if (!/Sem horário/.test(rg)) throw new Error('Rangel: ' + rg);
    await page.click(`#barbLista .barber[data-id="${DAVI}"]`); await continuar(); await naTela('scrHorario');
    await page.waitForSelector('#horarios .hr', { timeout: 12000 });
    const sel = await page.$eval('#dias .dia.sel', e => e.dataset.d); if (sel !== D2) throw new Error('abriu em ' + sel + ', esperado ' + D2);
  });
  await page.close();

  await abrir();
  await passo('hoje sem vaga com ninguém (como à noite): o aviso oferece outro profissional no próximo dia com horário', async () => {
    // como à noite: hoje ninguém tem horário (todos bloqueados hoje), a qualquer hora em que o teste rodar
    const bls = await q("insert into ag_bloqueios(barbearia_id,barbeiro_id,data,inicio,fim,motivo) select $1, id, ag_hoje(), '00:00', '23:59', 'Teste noite' from ag_barbeiros where barbearia_id = $1 returning id", [B]);
    try {
      await page.fill('#tel', '35999990205'); await continuar(); await naTela('scrServico');
      await page.click(`#servLista .card[data-id="${CORTE}"]`); await continuar(); await naTela('scrBarbeiro');
      await page.click(`#barbLista .barber[data-id="${RANGEL}"]`); await continuar(); await naTela('scrHorario');
      await page.waitForSelector('#popB .btn:has-text("Ver outro profissional")', { timeout: 15000 });
      const x = await page.textContent('#popX'); if (!/Rangel/.test(x) || !/Davi/.test(x) || /hoje/.test(x)) throw new Error('aviso: ' + x);
      if (!(await page.$('#popB .btn:has-text("Entrar na fila de Rangel")'))) throw new Error('sem a fila do Rangel');
      await page.screenshot({ path: OUT+'app-sem-horario-noite.png' });
      await page.click('#popB .btn:has-text("Ver outro profissional")'); await naTela('scrBarbeiro');
      const dv = await page.$eval(`#barbLista .barber[data-id="${DAVI}"] .bd`, e => e.className + ' | ' + e.textContent);
      if (!/\bok\b/.test(dv) || !/Tem horário/.test(dv)) throw new Error('Davi: ' + dv);
      await page.click(`#barbLista .barber[data-id="${DAVI}"]`); await continuar(); await naTela('scrHorario');
      await page.waitForSelector('#horarios .hr', { timeout: 12000 });
      const sel = await page.$eval('#dias .dia.sel', e => e.dataset.d); if (!(sel > HOJE)) throw new Error('abriu em ' + sel);
    } finally { await q('delete from ag_bloqueios where id = any($1::uuid[])', [bls.map(x => x.id)]); }
  });
  await page.close();

  await abrir();
  await passo('fila pelo link "não achou o horário": horário certo, outro serviço e profissional', async () => {
    await page.fill('#tel', '35999990203'); await continuar(); await naTela('scrServico');
    await page.click(`#servLista .card[data-id="${CORTE}"]`); await continuar(); await naTela('scrBarbeiro');
    await page.click(`#barbLista .barber[data-id="${DAVI}"]`); await continuar(); await naTela('scrHorario');
    await page.waitForSelector('#horarios .hr', { timeout: 12000 }); await page.click('#irFila2'); await naTela('scrFila');
    const horas = await page.$$eval('#filaHoraCerta option', e => e.map(x => x.value).filter(Boolean));
    if (!horas.includes('08:30') || !horas.includes('18:30') || horas.includes('12:00') || horas.includes('19:00')) throw new Error('horários: ' + horas.join(','));
    await page.click('#filaHoras .op[data-h="manha"]'); await page.selectOption('#filaHoraCerta', '18:30');
    if (await page.$('#filaHoras .op.sel')) throw new Error('período continuou marcado');
    await page.selectOption('#filaServico', BARBA);
    const bs = await page.$$eval('#filaBarbs .pill', e => e.map(x => x.dataset.b)); if (bs.includes(DAVI)) throw new Error('Davi aparece para Barba (não faz)');
    const sel = await page.$eval('#filaBarbs .pill.sel', e => e.dataset.b); if (sel !== '') throw new Error('não voltou para sem preferência');
    await page.click(`#filaBarbs .pill[data-b="${CAIQUE}"]`);
    await page.fill('#filaNome', 'Quer Outro'); await page.click('#btn'); await naTela('scrFilaOk');
    const ok = await page.textContent('#filaOkMsg'); if (!/Caique/.test(ok)) throw new Error('mensagem: ' + ok);
    const f = await q("select servico_id, barbeiro_id, horario_desejado, to_char(hora_de,'HH24:MI') de, to_char(hora_ate,'HH24:MI') ate from ag_fila_espera where cliente_chave=ag_chave('35999990203')");
    if (f.length !== 1 || f[0].servico_id !== BARBA || f[0].barbeiro_id !== CAIQUE || f[0].horario_desejado !== '18:30' || f[0].de !== '18:30' || f[0].ate !== '18:30') throw new Error(JSON.stringify(f));
  });
  await page.screenshot({ path: OUT+'app-fila-ok.png' });
  await page.close();

  await abrir();
  await passo('fila: escolher outro dia (o pedido vai para o dia escolhido)', async () => {
    await page.fill('#tel', '35999990204'); await continuar(); await naTela('scrServico');
    await page.click(`#servLista .card[data-id="${CORTE}"]`); await continuar(); await naTela('scrBarbeiro');
    await page.click(`#barbLista .barber[data-id="${DAVI}"]`); await continuar(); await naTela('scrHorario');
    await page.waitForSelector('#horarios .hr', { timeout: 12000 }); await page.click('#irFila2'); await naTela('scrFila');
    const outro = await page.$eval('#filaDias .dia.sel + .dia', e => e.dataset.d);
    await page.click(`#filaDias .dia[data-d="${outro}"]`);
    const sel = await page.$eval('#filaDias .dia.sel', e => e.dataset.d); if (sel !== outro) throw new Error('dia marcado: ' + sel);
    if (await page.$eval('#filaDias', w => w.querySelectorAll('.dia.sel').length) !== 1) throw new Error('mais de um dia marcado');
    await page.click('#filaHoras .op[data-h="qualquer"]');
    await page.fill('#filaNome', 'Outro Dia'); await page.click('#btn'); await naTela('scrFilaOk');
    const f = await q("select data::text d from ag_fila_espera where cliente_chave=ag_chave('35999990204')");
    if (f.length !== 1 || f[0].d !== outro) throw new Error(JSON.stringify(f) + ' esperado ' + outro);
    const res = await page.textContent('#filaOkResumo'); if (/Qualquer dia/.test(res)) throw new Error('resumo: ' + res);
  });
  await page.close();
  // ---- mensalidade do clube em atraso (011): aviso, pagar agora ou pagar na barbearia ----
  const ctx2 = await novoCtx({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  const LINK = 'https://pagar.test/demoi-clube';
  await ctx2.route('https://pagar.test/**', r => r.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>Pagamento</title><h1>Pagamento</h1>' }));
  const adm = async (acao, d) => (await q("select ag_adm($1,'TROQUE-ESTA-SENHA',$2,$3::jsonb) r", [B, acao, JSON.stringify(d)]))[0].r;
  const PLANO2 = (await q("select plano_id from ag_assinantes where telefone_chave=ag_chave('35900000002')"))[0].plano_id;
  const DESDE = (await q("select (ag_mes(ag_hoje()) - interval '2 months')::date::text d"))[0].d;
  const DD = (await q("select extract(day from ag_hoje())::int d"))[0].d;
  const r0 = await adm('assinante_salvar', { novo: true, nome: 'Rui Atrasado', telefone: '35999990301', plano_id: PLANO2,
    cobranca: 'manual', forma_pagamento: 'pix', dia_vencimento: DD, desde: DESDE });
  await q('update ag_config set clube_link_pagamento=$1 where barbearia_id=$2', [LINK, B]);
  const VENC = (await q("select ag_atraso($1, ag_chave('35999990301'))->>'vencimento' v", [B]))[0].v || '';
  const ANO = (await q("select extract(year from ag_hoje())::int a"))[0].a;
  const vp = VENC.split('-'); const DIAV = vp.length === 3 ? vp[2] + '/' + vp[1] + (+vp[0] !== ANO ? '/' + vp[0] : '') : '?';
  const obsRui = async () => (await q("select obs from ag_agendamentos where cliente_chave=ag_chave('35999990301') and status='confirmado' order by criado_em")).map(x => x.obs);
  async function marcarClube(){
    await naTela('scrServico'); await page.click(`#servLista .card[data-id="${CABCLUBE}"]`); await continuar(); await naTela('scrBarbeiro');
    await page.click(`#barbLista .barber[data-id="${DAVI}"]`); await continuar(); await naTela('scrHorario');
    await page.waitForSelector('#horarios .hr', { timeout: 12000 }); await page.click('#horarios .hr'); await continuar(); await naTela('scrConfirmar');
  }

  await abrir(ctx2);
  await passo('atraso: assinante vê o aviso grande "Seu plano mensal venceu dia..." com Pagar agora e Pagar na barbearia', async () => {
    if (!r0 || !r0.ok) throw new Error('assinante de teste: ' + JSON.stringify(r0));
    await page.fill('#tel', '(35) 99999-0301'); await continuar(); await naAtraso();
    if (await tela() !== 'scrTel') throw new Error('o aviso deveria abrir por cima da tela do telefone: ' + await tela());
    const t = await page.textContent('#atrTitulo'); if (t !== 'Seu plano mensal venceu dia ' + DIAV) throw new Error('título: ' + t + ' (esperado ' + DIAV + ')');
    if ((await page.textContent('#atrK')) !== 'Plano vencido') throw new Error('selo: ' + await page.textContent('#atrK'));
    const href = await page.getAttribute('#atrPagar', 'href'); if (href !== LINK) throw new Error('link: ' + href);
    if (!(await page.isVisible('#atrPagar')) || !(await page.isVisible('#atrBarb'))) throw new Error('faltou um dos botões');
    if (!(await page.$eval('#atrBarb', e => e.classList.contains('sec')))) throw new Error('com o link, "Pagar na barbearia" deveria ser o botão de baixo');
    if (/R\$/.test(await page.textContent('#popAtr'))) throw new Error('mostrou valor no site');
    // é um aviso de verdade: o resto da página fica bloqueado e o foco já está num botão do aviso
    await page.waitForFunction(() => !!document.activeElement.closest('#popAtr'), null, { timeout: 2000 }).catch(() => {});
    const a11y = await page.evaluate(() => ({ inert: document.querySelector('.app').inert, foco: !!document.activeElement.closest('#popAtr'),
      papel: document.querySelector('#popAtr').getAttribute('role'), modal: document.querySelector('#popAtr').getAttribute('aria-modal'), trava: document.body.classList.contains('com-pop') }));
    if (!a11y.inert || !a11y.foco || a11y.papel !== 'dialog' || a11y.modal !== 'true' || !a11y.trava) throw new Error('aviso: ' + JSON.stringify(a11y));
    const box = await page.$eval('#popAtr .atrc', e => { const r = e.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height) }; });
    if (box.w < 340 || box.h < 380) throw new Error('aviso pequeno: ' + JSON.stringify(box));
    await espera(450); await page.screenshot({ path: OUT + 'site-atraso.png' });
    // o Tab não sai do aviso
    for (let i = 0; i < 6; i++) await page.keyboard.press('Tab');
    if (!(await page.evaluate(() => !!document.activeElement.closest('#popAtr')))) throw new Error('o foco saiu do aviso com Tab');
    // fechar (X, Esc ou tocar fora) volta para o telefone sem travar a página; "Continuar" abre o aviso de novo
    await page.click('#atrX'); await semAtraso();
    if (await tela() !== 'scrTel' || await page.evaluate(() => document.querySelector('.app').inert || document.body.classList.contains('com-pop'))) throw new Error('não voltou para o telefone');
    await continuar(); await naAtraso();
    await page.keyboard.press('Escape'); await semAtraso();
    const fv = await page.evaluate(() => document.activeElement && document.activeElement.id);
    if (fv !== 'btn') throw new Error('ao fechar, o foco deveria voltar para Continuar: ' + fv);
    await continuar(); await naAtraso();
    await page.mouse.click(6, 6); await semAtraso();
    await continuar(); await naAtraso();
  });
  await passo('atraso: "Pagar na barbearia" segue, Voltar volta ao aviso e o pedido chega com a escolha', async () => {
    await page.click('#atrBarb'); await naTela('scrServico'); await semAtraso();
    if (await page.evaluate(() => document.querySelector('.app').inert || document.body.classList.contains('com-pop'))) throw new Error('a página ficou travada');
    await page.click('#back'); await naTela('scrTel'); await naAtraso();
    // o Voltar some na tela do telefone: ao fechar o aviso, o foco vai para o botão do rodapé (não se perde)
    await page.keyboard.press('Escape'); await semAtraso();
    const fb = await page.evaluate(() => document.activeElement && document.activeElement.id);
    if (fb !== 'btn') throw new Error('foco depois de fechar o aviso reaberto pelo Voltar: ' + fb);
    await continuar(); await naAtraso();
    await page.click('#atrBarb'); await marcarClube();
    const res = await page.textContent('#resumo'); if (!/Mensalidade\s*Pagar na barbearia/.test(res)) throw new Error('resumo: ' + res);
    await espera(450); await page.screenshot({ path: OUT + 'site-atraso-confirmar.png' });
    await continuar(); await naTela('scrSucesso');
    const o = await obsRui(); if (o.length !== 1 || o[0] !== 'Mensalidade em atraso: vai pagar na barbearia') throw new Error(JSON.stringify(o));
  });
  await page.close();

  await abrir(ctx2);
  await passo('atraso: "Pagar agora" abre o link em outra aba e o cliente segue para o horário', async () => {
    await page.fill('#tel', '35999990301'); await continuar(); await naAtraso();
    const [pop] = await Promise.all([ctx2.waitForEvent('page'), page.click('#atrPagar')]);
    await pop.waitForLoadState(); const u = pop.url(); await pop.close();
    if (u !== LINK) throw new Error('abriu: ' + u);
    await semAtraso(); await marcarClube();
    const res = await page.textContent('#resumo'); if (!/Mensalidade\s*Pagar pelo link/.test(res)) throw new Error('resumo: ' + res);
    await continuar(); await naTela('scrSucesso');
    const o = await obsRui(); if (o.length !== 2 || o[1] !== 'Mensalidade em atraso: escolheu pagar pelo link') throw new Error(JSON.stringify(o));
  });
  await page.close();

  await abrir(ctx2);
  await passo('atraso: em Meus horários, "Agendar novo horário" também abre o aviso grande', async () => {
    const tok = (await q("select ag_cli_link_token(a) t from ag_agendamentos a where cliente_chave=ag_chave('35999990301') and status='confirmado' order by criado_em limit 1"))[0].t;
    await page.goto(HOST + '?h=' + tok); await naTela('scrCli');
    await continuar(); await naAtraso();
    if (await tela() !== 'scrCli') throw new Error('saiu de Meus horários: ' + await tela());
    await page.keyboard.press('Escape'); await semAtraso();
    if (await tela() !== 'scrCli') throw new Error('fechar deveria voltar para Meus horários');
    await espera(300);
    if (!(await page.evaluate(() => document.querySelector('#cliAviso').hidden))) throw new Error('erro falso em Meus horários: ' + await page.textContent('#cliAviso'));
    // o Rui já tem os 2 horários do clube: "Pagar na barbearia" fecha este aviso e mostra o do limite (um aviso por vez)
    await continuar(); await naAtraso();
    await page.click('#atrBarb'); await page.waitForSelector('#pop:not([hidden])');
    if (await page.isVisible('#popAtr')) throw new Error('os dois avisos ficaram abertos');
    if (!/Você já tem 2 horários marcados/.test(await page.textContent('#popT'))) throw new Error('aviso: ' + await page.textContent('#popT'));
    await page.click('#popB .btn:has-text("Entendi")'); await page.waitForSelector('#pop', { state: 'hidden' });
    if (await tela() !== 'scrCli' || await page.evaluate(() => document.body.classList.contains('com-pop') || document.querySelector('.app').inert)) throw new Error('a tela ficou travada');
    if (!(await page.evaluate(() => document.querySelector('#cliAviso').hidden))) throw new Error('erro falso depois do aviso do limite: ' + await page.textContent('#cliAviso'));
    await page.evaluate(() => cliTokenSalvar(null));   // o próximo passo usa o mesmo contexto: entra como visitante
  });
  await page.close();

  await abrir(ctx2);
  await passo('atraso: com o site travado só aparece "Pagar agora"; sem link, só o aviso', async () => {
    await q('update ag_config set atraso_site=false where barbearia_id=$1', [B]);
    try {
      await page.fill('#tel', '35999990301'); await continuar(); await naAtraso();
      if (await page.isVisible('#atrBarb')) throw new Error('mostrou Pagar na barbearia com o site travado');
      if (!(await page.isVisible('#atrPagar'))) throw new Error('sem Pagar agora');
      if (!/em dia/.test(await page.textContent('#atrSub'))) throw new Error('texto: ' + await page.textContent('#atrSub'));
      await espera(450); await page.screenshot({ path: OUT + 'site-atraso-travado.png' });
      const [pop] = await Promise.all([ctx2.waitForEvent('page'), page.click('#atrPagar')]); await pop.close();
      if (!(await page.isVisible('#popAtr')) || await tela() !== 'scrTel') throw new Error('saiu do aviso com o site travado');
      await page.close();
      // link que não é https (gravado direto no banco) não vira botão
      await q("update ag_config set clube_link_pagamento='javascript:alert(1)' where barbearia_id=$1", [B]);
      await abrir(ctx2);
      await page.fill('#tel', '35999990301'); await continuar(); await naAtraso();
      if (await page.isVisible('#atrPagar')) throw new Error('mostrou botão com link inválido');
      if (await page.getAttribute('#atrPagar', 'href')) throw new Error('href com link inválido');
      if (!/Fale com a barbearia/.test(await page.textContent('#atrNota'))) throw new Error('nota: ' + await page.textContent('#atrNota'));
      // sem como pagar pelo site (como o assinante que veio do Agenda Serviço): "Pagar na barbearia" vira o botão principal
      await q('update ag_config set atraso_site=true, clube_link_pagamento=null where barbearia_id=$1', [B]);
      await page.close(); await abrir(ctx2);
      await page.fill('#tel', '35999990301'); await continuar(); await naAtraso();
      if (await page.isVisible('#atrPagar') || await page.isVisible('#atrOnline')) throw new Error('mostrou Pagar sem ter como pagar');
      if (!(await page.isVisible('#atrBarb')) || await page.$eval('#atrBarb', e => e.classList.contains('sec'))) throw new Error('"Pagar na barbearia" deveria ser o botão principal');
      await espera(450); await page.screenshot({ path: OUT + 'site-atraso-sem-pagar.png' });
    } finally { await q('update ag_config set atraso_site=true, clube_link_pagamento=null where barbearia_id=$1', [B]); }
  });
  await page.close();
  await ctx2.close();

  // ---- pagamentos online pela InfinitePay (019), com uma InfinitePay de mentira ----
  const { criarHandler } = await import('../supabase/functions/ag-pagamento/logica.ts');
  const CHK = 'https://checkout.infinitepay.io/';
  const centavos = async kid => { const k = (await q('select valor from ag_checkouts where id::text=$1', [kid]))[0]; return k ? Math.round(Number(k.valor) * 100) : 0; };
  m.funcao('ag-pagamento', criarHandler({
    rpc: (fn, args) => m.rpcComo('service_role', fn, args), timeoutMs: 3000, log: () => {},
    funcaoUrl: 'https://pibuakgjfphxlhvcilwv.supabase.co/functions/v1/ag-pagamento',
    buscar: async (url, init) => {
      const c = JSON.parse(init.body);
      if (url.endsWith('/links')) return Response.json({ url: CHK + c.handle + '/' + c.order_nsu });
      if (url.endsWith('/payment_check')) { const v = await centavos(c.order_nsu);
        return Response.json({ success: true, paid: true, amount: v, paid_amount: v, installments: 1, capture_method: 'pix' }); }
      return new Response('?', { status: 404 });
    } }));
  const ctx3 = await novoCtx({ viewport: { width: 390, height: 844 }, deviceScaleFactor: DPR });
  await ctx3.route(CHK + '**', r => r.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>InfinitePay</title><h1>Checkout</h1>' }));
  let nTx = 0;
  // o site abre a página da InfinitePay na mesma aba; aqui o "cliente paga" e a InfinitePay o traz de volta
  async function pagarEVoltar(){
    await page.waitForURL(u => String(u).startsWith(CHK), { timeout: 10000 });
    const kid = page.url().split('/').pop(); nTx++;
    await page.goto(HOST + '?order_nsu=' + kid + '&transaction_nsu=TX' + nTx + '&slug=SL' + nTx + '&receipt_url=' + encodeURIComponent('https://recibo.test/' + nTx));
    await naTela('scrPago');
    await page.waitForFunction(() => /Pagamento confirmado|Bem-vindo/.test(document.querySelector('#pgTitulo').textContent), null, { timeout: 12000 });
    return kid;
  }
  const devido = async tel => (await q("select coalesce(sum((e->>'valor')::numeric),0)::numeric(10,2)::text v from jsonb_array_elements(ag_pag_itens($1, ag_chave($2))) e", [B, tel]))[0].v;
  const reais = v => 'R$ ' + Number(v).toFixed(2).replace('.', ',');
  const RC = await adm('pag_config_salvar', { infinitetag: '$demoi_teste', ativo: true, ao_marcar: true, atraso_online: true, venda_site: true, site_url: HOST });

  await passo('clube: quem já é assinante não vê os planos à venda; em "outro número" eles voltam', async () => {
    const c = await browser.newContext({ viewport: { width: 390, height: 844 } }), p = await c.newPage(); await m.rotear(p); await m.servir(p, HOST, ARQ);
    const abreCom = async tel => { await p.goto(HOST); await p.evaluate(t => localStorage.setItem('demoi_eu', JSON.stringify({ v: 1, tel: t, nome: 'Teste Site', t: Date.now() })), tel); await p.goto(HOST); await p.waitForFunction(() => VENDE && !conferindoClube, null, { timeout: 8000 }); };
    const ass = (await q("select telefone t from ag_assinantes where status='ativo' and not excluido and telefone is not null limit 1"))[0].t.replace(/\D/g, '');
    await abreCom(ass); if (await p.isVisible('#clubeVenda')) throw new Error('o assinante viu os planos');
    if (JSON.parse(await p.evaluate(() => localStorage.getItem('demoi_eu'))).clube !== 1) throw new Error('não guardou que é do clube');
    await p.click('#euTroca'); if (!(await p.isVisible('#clubeVenda'))) throw new Error('outro número deveria ver os planos');
    await p.click('#euVolta'); if (await p.isVisible('#clubeVenda')) throw new Error('voltou ao número e mostrou');
    await abreCom('35999990499'); if (!(await p.isVisible('#clubeVenda .plano'))) throw new Error('quem não é do clube deveria ver');
    await c.close();
  });
  await passo('fotos: o carrossel rola sozinho, para no arrasto e respeita quem pediu menos movimento', async () => {
    const c = await browser.newContext({ viewport: { width: 390, height: 844 } }), p = await c.newPage(); await m.rotear(p); await m.servir(p, HOST, ARQ); await p.goto(HOST);
    await p.$eval('#galeria', e => e.scrollIntoView({ block: 'center' })); const x = () => p.$eval('#galeria', e => e.scrollLeft);
    await p.waitForFunction(() => document.querySelector('#galeria').scrollLeft > 20, null, { timeout: 8000 });
    await p.$eval('#galeria', e => e.dispatchEvent(new Event('touchstart'))); await p.waitForTimeout(100); const a = await x(); await p.waitForTimeout(500); if (Math.abs(await x() - a) > 1.5) throw new Error('não parou no toque');
    await p.$eval('#galeria', e => { const g = e.children[4].offsetLeft - e.children[0].offsetLeft; e.dispatchEvent(new Event('touchend')); e.scrollLeft = g + 60; });
    await p.waitForFunction(() => { const e = document.querySelector('#galeria'); return e.scrollLeft < 150; }, null, { timeout: 4000 });
    if (await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)) throw new Error('a página passou da largura');
    await p.screenshot({ path: OUT + 'site-carrossel.png' }); await c.close();
    const c2 = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' }), p2 = await c2.newPage(); await m.rotear(p2); await m.servir(p2, HOST, ARQ); await p2.goto(HOST);
    if (await p2.$$eval('#galeria figure', e => e.length) !== 4) throw new Error('rolando com menos movimento'); await c2.close();
  });

  await abrir(ctx3);
  await passo('pagamento: Clube à venda no início; assinar e pagar o 1º mês pelo site', async () => {
    if (!RC || RC.ok === false || !RC.ativo) throw new Error('config: ' + JSON.stringify(RC));
    await page.waitForSelector('#clubeVenda .plano', { state: 'visible', timeout: 8000 });
    const nomes = await page.$$eval('#planos .plano .pn', e => e.map(x => x.textContent));
    if (nomes.includes('Pac. Cabelo e Barba CH')) throw new Error('plano só por link apareceu no site');
    const i = nomes.indexOf('Cabelo (ilimitado)'); if (i < 0) throw new Error('planos: ' + nomes.join(', '));
    await page.$eval('#clubeVenda', e => e.scrollIntoView({ block: 'center' })); await espera(600);
    await page.screenshot({ path: OUT + 'site-clube-venda.png' });
    await page.click(`#planos .plano[data-i="${i}"]`); await naTela('scrAssinar');
    const bt = (await page.textContent('#btn')).trim(); if (bt !== 'Assinar · R$ 79,90') throw new Error('botão: ' + bt);
    await page.click('#btn'); if (!/nome/.test(await page.textContent('#asErr'))) throw new Error('não pediu o nome');
    if (await tela() !== 'scrAssinar') throw new Error('saiu da tela sem o nome');
    await page.fill('#asNome', 'Bia Assinante'); await page.fill('#asTel', '35999990401');
    await espera(300); await page.screenshot({ path: OUT + 'site-assinar.png' });
    await page.click('#btn');
    const kid = await pagarEVoltar();
    const t = await page.textContent('#pgTitulo'); if (t !== 'Bem-vindo ao Clube!') throw new Error('título: ' + t);
    if (!/^Bia, seu 1º mês está pago/.test(await page.textContent('#pgSub'))) throw new Error('texto: ' + await page.textContent('#pgSub'));
    const s = await q("select status, cobranca from ag_assinantes where telefone_chave=ag_chave('35999990401') and not excluido");
    if (s.length !== 1 || s[0].status !== 'ativo' || s[0].cobranca !== 'manual') throw new Error('assinante: ' + JSON.stringify(s));
    const k = (await q('select status, efeito from ag_checkouts where id::text=$1', [kid]))[0];
    if (!k || k.status !== 'pago' || !k.efeito || k.efeito.primeira_paga !== true) throw new Error('pagamento: ' + JSON.stringify(k));
    if (/order_nsu/.test(page.url())) throw new Error('o endereço ficou com os dados do pagamento: ' + page.url());
    if ((await page.textContent('#btn')).trim() !== 'Agendar horário') throw new Error('botão: ' + await page.textContent('#btn'));
    await espera(400); await page.screenshot({ path: OUT + 'site-pago.png' });
    await page.click('#btn'); await naTela('scrServico', 10000);
    if (!/Clube/.test(await page.textContent('#saud'))) throw new Error('sem o selo do Clube');
    if (await page.$('#servPagar')) throw new Error('pediu a mensalidade logo depois de pagar');
    const ids = await page.$$eval('#servLista .card', e => e.map(x => x.dataset.id));
    if (ids.length !== 1 || ids[0] !== CABCLUBE) throw new Error('lista ' + JSON.stringify(ids));
  });
  await page.close();

  // contexto próprio: entrar pelo link de Meus horários não pode mudar os passos seguintes
  const ctxM = await novoCtx({ viewport: { width: 390, height: 844 }, deviceScaleFactor: DPR });
  await abrir(ctxM);
  await passo('atraso: na tela da mensalidade (Pagar em Meus horários), "Agendar horário" abre o aviso grande antes dos serviços', async () => {
    const tok = (await q("select ag_cli_link_token(a) t from ag_agendamentos a where cliente_chave=ag_chave('35999990301') and status='confirmado' order by criado_em limit 1"))[0].t;
    await page.goto(HOST + '?h=' + tok); await naTela('scrCli');
    await page.waitForSelector('#cliPagar'); await page.click('#cliPagar'); await naTela('scrMensal');
    const t = await page.textContent('#mnTitulo'); if (t !== 'Mensalidade vencida') throw new Error('título: ' + t);
    await page.click('#mnAgendar'); await naAtraso();
    if (await tela() !== 'scrMensal') throw new Error('abriu outra tela sem passar pelo aviso: ' + await tela());
    if (!(await page.isVisible('#atrOnline')) || !(await page.isVisible('#atrBarb'))) throw new Error('faltou Pagar agora ou Pagar na barbearia');
    await page.keyboard.press('Escape'); await semAtraso();
    if (await tela() !== 'scrMensal') throw new Error('fechar deveria voltar para a mensalidade: ' + await tela());
    // o botão fica desabilitado enquanto confere: ao fechar, o foco volta para ele (e não se perde)
    const fm = await page.evaluate(() => document.activeElement && document.activeElement.id);
    if (fm !== 'mnAgendar') throw new Error('foco depois de fechar: ' + fm);
  });
  await passo('atraso: "Agendar horário" na mensalidade confere de novo (paga com a tela aberta, segue para os serviços)', async () => {
    // daqui em diante o servidor responde como se a mensalidade tivesse sido paga (baixa no balcão ou link em outra aba)
    const RECON = 'https://pibuakgjfphxlhvcilwv.supabase.co/rest/v1/rpc/ag_reconhecer';
    let consultas = 0;
    await page.route(RECON, async route => {
      if (route.request().method() !== 'POST') return route.fallback();
      consultas++;
      const j = await m.rpc('ag_reconhecer', JSON.parse(route.request().postData() || '{}'));
      delete j.atraso; delete j.cobranca; j.no_limite = false;
      await route.fulfill({ status: 200, headers: { 'Access-Control-Allow-Origin': '*' }, contentType: 'application/json', body: JSON.stringify(j) });
    });
    if (await tela() !== 'scrMensal') throw new Error('fora da tela da mensalidade: ' + await tela());
    await page.click('#mnAgendar'); await naTela('scrServico'); await semAtraso();
    if (consultas !== 1) throw new Error('deveria conferir de novo uma vez: ' + consultas);
    await page.unroute(RECON);
  });
  await page.close(); await ctxM.close();

  await abrir(ctx3);
  await passo('pagamento: assinante em atraso paga a mensalidade no site e segue para o horário', async () => {
    const v = await devido('35999990301'); if (!(Number(v) > 0)) throw new Error('nada em aberto para o Rui: ' + v);
    await page.fill('#tel', '35999990301'); await continuar(); await naAtraso();
    if (await page.isVisible('#atrPagar')) throw new Error('mostrou o link fixo com o pagamento online ligado');
    if (!(await page.isVisible('#atrOnline')) || !(await page.isVisible('#atrBarb'))) throw new Error('faltou Pagar agora ou Pagar na barbearia');
    const bt = await page.textContent('#atrOnline'); if (bt !== 'Pagar agora · ' + reais(v)) throw new Error('botão: ' + bt + ' (esperado ' + reais(v) + ')');
    if (!/Pix ou no cartão/.test(await page.textContent('#atrSub'))) throw new Error('texto: ' + await page.textContent('#atrSub'));
    await espera(400); await page.screenshot({ path: OUT + 'site-atraso-online.png' });
    await page.click('#atrOnline');
    const kid = await pagarEVoltar();
    const t = await page.textContent('#pgTitulo'); if (t !== 'Pagamento confirmado!') throw new Error('título: ' + t);
    if (!/^Rui, sua mensalidade está paga/.test(await page.textContent('#pgSub'))) throw new Error('texto: ' + await page.textContent('#pgSub'));
    const atr = (await q("select ag_atraso($1, ag_chave('35999990301')) a", [B]))[0].a;
    if (atr) throw new Error('continua em atraso: ' + JSON.stringify(atr));
    const k = (await q('select tipo, status, valor::text v from ag_checkouts where id::text=$1', [kid]))[0];
    if (!k || k.tipo !== 'cobranca' || k.status !== 'pago' || k.v !== v) throw new Error('pagamento: ' + JSON.stringify(k));
    // o Rui já tem 2 horários do clube (passos do atraso): pago, o site avisa do limite em vez de abrir os serviços
    await page.click('#btn'); await page.waitForSelector('#pop:not([hidden])', { timeout: 10000 });
    if (!/Você já tem 2 horários marcados/.test(await page.textContent('#popT'))) throw new Error('aviso: ' + await page.textContent('#popT'));
    await page.click('#popB .btn:has-text("Entendi")'); await page.waitForSelector('#pop', { state: 'hidden' });
    if ((await page.evaluate(() => document.querySelector('.screen.active').id)) !== 'scrTel') throw new Error('saiu da tela do telefone');
    // atendido no mais próximo (aqui: um deles desmarcado), segue para o horário
    await q("update ag_agendamentos set status='cancelado' where id=(select id from ag_agendamentos where cliente_chave=ag_chave('35999990301') and status='confirmado' order by criado_em desc limit 1)");
    await continuar(); await naTela('scrServico', 10000);
    if (await page.$('#servPagar')) throw new Error('ainda pede a mensalidade');
  });
  await page.close();

  const D3 = (await q("select (ag_hoje()+3)::text d"))[0].d;
  const r402 = await adm('assinante_salvar', { novo: true, nome: 'Caio Mensal', telefone: '35999990402', plano_id: PLANO2,
    cobranca: 'manual', forma_pagamento: 'pix', dia_vencimento: +D3.slice(8, 10), desde: D3 });
  await abrir(ctx3);
  await passo('pagamento: mensalidade vencendo aparece na lista de serviços e abre a tela da mensalidade', async () => {
    if (!r402 || !r402.ok) throw new Error('assinante de teste: ' + JSON.stringify(r402));
    await page.fill('#tel', '35999990402'); await continuar(); await naTela('scrServico');
    await page.waitForSelector('#servPagar');
    const nota = await page.textContent('#saud .pagnota'); if (!/Mensalidade vence dia/.test(nota)) throw new Error('aviso: ' + nota);
    await espera(300); await page.screenshot({ path: OUT + 'site-servico-mensalidade.png' });
    await page.click('#servPagar'); await naTela('scrMensal');
    const t = await page.textContent('#mnTitulo'); if (t !== 'Sua mensalidade') throw new Error('título: ' + t);
    await page.click('#mnAgendar'); await naTela('scrServico');
  });
  await page.close();

  await abrir(ctx3);
  await passo('pagamento: link do aviso de cobrança (?pagar=1) leva direto à mensalidade e abre o pagamento', async () => {
    await page.goto(HOST + '?pagar=1');
    const h2 = await page.textContent('#scrTel .cartao h2'); if (h2 !== 'Pague sua mensalidade') throw new Error('título: ' + h2);
    const v = await devido('35999990402');
    await page.fill('#tel', '35999990402'); await continuar(); await naTela('scrMensal');
    const bt = await page.textContent('#mnPagar'); if (bt !== 'Pagar agora · ' + reais(v)) throw new Error('botão: ' + bt + ' (esperado ' + reais(v) + ')');
    if (!/^Caio, sua mensalidade vence dia/.test(await page.textContent('#mnSub'))) throw new Error('texto: ' + await page.textContent('#mnSub'));
    await espera(300); await page.screenshot({ path: OUT + 'site-mensal.png' });
    await page.click('#mnPagar');
    await page.waitForURL(u => String(u).startsWith(CHK), { timeout: 10000 });
    const kid = page.url().split('/').pop();
    const k = (await q('select tipo, status, origem, valor::text v from ag_checkouts where id::text=$1', [kid]))[0];
    if (!k || k.tipo !== 'cobranca' || k.status !== 'aberto' || k.origem !== 'site' || k.v !== v) throw new Error('link: ' + JSON.stringify(k));
  });
  await page.close();

  await abrir(ctx3);
  await passo('pagamento: avulso marca e já deixa o horário pago pelo site', async () => {
    await page.fill('#tel', '35999990403'); await continuar(); await naTela('scrServico');
    await page.click(`#servLista .card[data-id="${CORTE}"]`); await continuar(); await naTela('scrBarbeiro');
    await page.click(`#barbLista .barber[data-id="${CAIQUE}"]`); await continuar(); await naTela('scrHorario');
    await page.waitForSelector('#horarios .hr', { timeout: 12000 }); await page.click('#horarios .hr'); await continuar(); await naTela('scrConfirmar');
    await page.fill('#nome', 'Davi Pagante'); await continuar(); await naTela('scrSucesso');
    await page.waitForSelector('#okPagar', { state: 'visible' });
    const bt = await page.textContent('#okPagarBtn'); if (bt !== 'Pagar agora · R$ 45,00') throw new Error('botão: ' + bt);
    await espera(300); await page.screenshot({ path: OUT + 'site-sucesso-pagar.png' });
    await page.click('#okPagarBtn');
    await pagarEVoltar();
    if (!/^Davi, seu horário está pago/.test(await page.textContent('#pgSub'))) throw new Error('texto: ' + await page.textContent('#pgSub'));
    const res = await page.textContent('#pgResumo'); if (!/Horário/.test(res) || !/Caique/.test(res)) throw new Error('resumo: ' + res);
    if ((await page.textContent('#btn')).trim() !== 'Voltar ao início') throw new Error('botão: ' + await page.textContent('#btn'));
    const p = await q("select x.valor::text v, x.forma_nome f from ag_pagamentos x join ag_agendamentos a on a.id=x.agendamento_id where a.cliente_chave=ag_chave('35999990403') and x.checkout_id is not null");
    if (p.length !== 1 || p[0].v !== '45.00' || p[0].f !== 'InfinitePay Pix') throw new Error('pagamento na comanda: ' + JSON.stringify(p));
    await page.click('#btn'); await naTela('scrTel');
  });
  await page.close();

  await passo('pagamento: desligado no painel, o site esconde o Clube à venda e o aviso de pagar', async () => {
    const r = await adm('pag_config_salvar', { ativo: false }); if (!r || r.ok === false || r.ativo) throw new Error('config: ' + JSON.stringify(r));
    await abrir(ctx3); await espera(1200);
    if (await page.isVisible('#clubeVenda')) throw new Error('Clube à venda com o pagamento desligado');
    await page.fill('#tel', '35999990402'); await continuar(); await naTela('scrServico');
    if (await page.$('#servPagar')) throw new Error('aviso de pagar com o pagamento desligado');
    await page.close();
  });
  await ctx3.close();

  await passo('site: WhatsApp da barbearia vira botão; link inválido gravado no banco não aparece', async () => {
    try {
      await q("update ag_config set whatsapp='5535999990000' where barbearia_id=$1", [B]);
      await abrir();
      await page.waitForFunction(() => !document.querySelector('#lkWa').hidden, null, { timeout: 8000 });
      const was = await page.$$eval('[data-rede="wa"]', a => a.map(x => x.getAttribute('href')));
      const esperado = 'https://wa.me/5535999990000?text=' + encodeURIComponent('Olá! Vim pelo site de agendamento da Demôi.');
      if (was.length < 4 || was.some(h => h !== esperado)) throw new Error('WhatsApp: ' + was.join(' '));
      if (!(await page.isVisible('#lkWa')) || !(await page.isVisible('#ctaWa'))) throw new Error('WhatsApp não aparece');
      await espera(1300); await page.screenshot({ path: OUT + 'site-inicio-whatsapp.png' });
      await page.close();
      // valor ruim gravado direto no banco (sem passar pelo painel): o site ignora
      await q(`update ag_config set instagram='x"><img src=x onerror=alert(1)>', whatsapp='javascript:alert(1)' where barbearia_id=$1`, [B]);
      await abrir(); await espera(1200);
      const vis = await page.$$eval('[data-rede]', a => a.filter(x => !x.hidden).length);
      if (vis) throw new Error(vis + ' botão(ões) com link inválido');
      if (await page.$('img[src="x"]')) throw new Error('HTML do banco entrou na página');
      if (!(await page.evaluate(() => document.body.classList.contains('sem-redes')))) throw new Error('sem a classe sem-redes');
      await page.close();
      await q('update ag_config set instagram=null, whatsapp=null where barbearia_id=$1', [B]);
      await abrir(); await espera(1200);
      if (await page.$$eval('[data-rede]', a => a.filter(x => !x.hidden).length)) throw new Error('botão aparece sem nada cadastrado');
      await page.close();
    } finally { await q("update ag_config set instagram='demoibarbearia', whatsapp=null where barbearia_id=$1", [B]); }
  });
  await passo('site: Enter no telefone continua e o passo seguinte começa no topo', async () => {
    await abrir();
    await page.fill('#tel', '35999990188');
    await page.evaluate(() => window.scrollTo(0, 400));
    if (!(await page.evaluate(() => window.scrollY))) throw new Error('a página não rolou');
    await page.press('#tel', 'Enter'); await naTela('scrServico'); await espera(250);
    const y = await page.evaluate(() => window.scrollY); if (y !== 0) throw new Error('scrollY ' + y);
    if (await page.evaluate(() => document.body.classList.contains('inicio'))) throw new Error('ainda com a classe inicio');
    if (!(await page.isVisible('.topo'))) throw new Error('sem o cabeçalho com a logo');
    const pt = await page.textContent('#passoTxt'); if (pt !== 'Passo 1 de 4 · Serviço') throw new Error('passo: ' + pt);
    await page.close();
  });
  await passo('site: nomes do painel aparecem como texto e foto que não abre mostra a inicial', async () => {
    const antes = (await q('select apelido from ag_barbeiros where id=$1', [CAIQUE]))[0].apelido;
    try {
      await q("update ag_servicos set nome='Corte <i>x</i>' where id=$1", [CORTE]);
      await q("update ag_barbeiros set apelido='Caique <b>y</b>' where id=$1", [CAIQUE]);
      await abrir();
      await page.fill('#tel', '35999990189'); await continuar(); await naTela('scrServico');
      const card = await page.$eval(`#servLista .card[data-id="${CORTE}"] .tt b`, b => ({ t: b.textContent, tags: b.children.length }));
      if (card.t !== 'Corte <i>x</i>' || card.tags) throw new Error('serviço: ' + JSON.stringify(card));
      await page.click(`#servLista .card[data-id="${CORTE}"]`); await continuar(); await naTela('scrBarbeiro');
      const bb = await page.$eval(`#barbLista .barber[data-id="${CAIQUE}"] > b`, b => ({ t: b.textContent, tags: b.children.length }));
      if (bb.t !== 'Caique <b>y</b>' || bb.tags) throw new Error('profissional: ' + JSON.stringify(bb));
      await page.waitForFunction(() => !document.querySelector('#barbLista .av img'), null, { timeout: 8000 });
      const avs = await page.$$eval('#barbLista .av', a => a.map(x => x.textContent.trim()));
      if (!avs.length || avs.some(t => t.length !== 1)) throw new Error('iniciais: ' + JSON.stringify(avs));
      await espera(600); await page.screenshot({ path: OUT + 'site-profissional.png' });
      await page.close();
    } finally {
      await q("update ag_servicos set nome='Corte de cabelo' where id=$1", [CORTE]);
      await q('update ag_barbeiros set apelido=$2 where id=$1', [CAIQUE, antes]);
    }
  });
  await passo('site no computador: vídeo à esquerda e agendamento à direita', async () => {
    const pc = await novoCtx({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: DPR });
    try {
      await abrir(pc);
      await page.waitForFunction(() => { const v = document.querySelector('#heroVid'); return v && v.readyState >= 2; }, null, { timeout: 10000 });
      const r = await page.evaluate(() => { const m = document.querySelector('#media').getBoundingClientRect(), c = document.querySelector('.cartao').getBoundingClientRect(); return { mw: Math.round(m.width), ml: Math.round(m.left), cl: Math.round(c.left) }; });
      if (!(r.mw > 500 && r.ml === 0 && r.cl > r.mw)) throw new Error('layout: ' + JSON.stringify(r));
      await espera(1300); await page.screenshot({ path: OUT + 'site-pc-inicio.png' });
      await page.fill('#tel', '35999990188'); await continuar(); await naTela('scrServico');
      if (!(await page.isVisible('#media'))) throw new Error('vídeo sumiu no computador');
      if (await page.isVisible('.topo')) throw new Error('cabeçalho do celular aparece no computador');
      await espera(400); await page.screenshot({ path: OUT + 'site-pc-servico.png' });
      await page.close();
    } finally { await pc.close(); }
  });

  // ---------------------------------------------------------------- meus horários (área do cliente)
  {
    const TEL = '35999990601', TEL2 = '35999990602', CH2 = '3599990602';
    // WhatsApp "conectado" de mentira: o envio só fica anotado em net.pedidos
    await q('insert into ag_wa_config(barbearia_id) values ($1) on conflict (barbearia_id) do nothing', [B]);
    await q(`update ag_wa_config set provedor='omni', instancia='canal-site', token='tokensite123', client_token='pk_site',
             status_conexao='conectado', ligado=true, modo_teste=false, site_url='https://agendar.test/' where barbearia_id=$1`, [B]);
    const DUR = (await q('select ag_dur($1,$2) d', [DAVI, CORTE]))[0].d;
    const livres = async (data) => (await m.rpc('ag_horarios_livres', { p_barbearia: B, p_barbeiro: DAVI, p_data: data, p_duracao: DUR })).map(h => String(h).slice(0, 5));
    let DIA = null, SL = [];
    for (let k = 1; k <= 7 && !DIA; k++) { const d = (await q('select (ag_hoje()+$1::int)::text d', [k]))[0].d; const l = await livres(d); if (l.length >= 4) { DIA = d; SL = l; } }
    const marcar = async (tel, nome, h) => m.rpc('ag_agendar', { p_barbearia: B, p_barbeiro: DAVI, p_data: DIA, p_inicio: h, p_cliente_nome: nome,
      p_cliente_telefone: tel, p_servico_id: CORTE, p_adicional_id: null, p_pagamento: null });
    const codigo = async (tel) => ((await q(`select substring(body->>'message' from ': ([0-9]{6})') c from net.pedidos
      where body->>'phone' = '55' || $1 and body->>'message' like 'Seu código da %' order by id desc limit 1`, [tel]))[0] || {}).c;
    let AG1 = null, AG2 = null;
    // o ícone do WhatsApp fica dentro do campo: o número tem de começar depois dele
    const iconeLivre = (sel) => page.$eval(sel, i => {
      const s = i.parentElement.querySelector('svg'); if (!s) return 'sem o ícone do WhatsApp';
      const a = s.getBoundingClientRect(), b = i.getBoundingClientRect(), c = getComputedStyle(i);
      const texto = b.left + parseFloat(c.borderLeftWidth) + parseFloat(c.paddingLeft);
      return a.width > 0 && a.right + 4 <= texto ? '' : `o ícone vai até ${a.right.toFixed(1)}px e o número começa em ${texto.toFixed(1)}px`;
    });
    await passo('meus horários: entrar com o código que chega no WhatsApp', async () => {
      if (!DIA) throw new Error('sem dia livre para o Davi nos próximos 7 dias');
      const r = await marcar(TEL, 'Cliente Área', SL[0]); if (!r || !r.ok) throw new Error('agendar: ' + JSON.stringify(r)); AG1 = r.id;
      await abrir();
      await page.waitForSelector('#cliEntrada', { state: 'visible' });
      await page.screenshot({ path: OUT + 'site-inicio-meus-horarios.png' });
      let e = await iconeLivre('#tel'); if (e) throw new Error('início: ' + e);
      await page.click('#cliEntrada'); await naTela('scrCliEntrar');
      if (!/Receber código/.test(await page.textContent('#btn'))) throw new Error('botão: ' + await page.textContent('#btn'));
      await page.fill('#ceTel', TEL);
      e = await iconeLivre('#ceTel'); if (e) throw new Error('meus horários: ' + e);
      await page.screenshot({ path: OUT + 'site-meus-horarios-numero.png' });
      await continuar();
      await page.waitForSelector('#ceCodWrap', { state: 'visible' });
      if (!/0601/.test(await page.textContent('#ceEnviado'))) throw new Error('sem o número: ' + await page.textContent('#ceEnviado'));
      if (!(await page.isDisabled('#ceReenviar'))) throw new Error('reenviar deveria esperar');
      const cod = await codigo(TEL); if (!/^\d{6}$/.test(cod || '')) throw new Error('o código não saiu no WhatsApp');
      await page.screenshot({ path: OUT + 'site-meus-horarios-codigo.png' });
      const errado = String((+cod + 1) % 1000000).padStart(6, '0');
      await page.fill('#ceCod', errado);
      await page.waitForFunction(() => /Código errado/.test(document.querySelector('#ceErr').textContent));
      if (await tela() !== 'scrCliEntrar') throw new Error('entrou com o código errado');
      await page.fill('#ceCod', cod); await naTela('scrCli');
      const tok = await page.evaluate(() => localStorage.getItem('demoi_cli')); if (!/^C1\.[0-9a-f]{48}$/.test(tok || '')) throw new Error('token: ' + tok);
      await page.waitForSelector('#cliLista .ag');
      const cards = await page.$$eval('#cliLista .ag', a => a.map(x => ({ id: x.dataset.id, h: x.querySelector('.hora').textContent, d: x.querySelector('.det').textContent })));
      if (cards.length !== 1 || cards[0].id !== AG1 || !cards[0].h.startsWith(SL[0]) || !/Davi/.test(cards[0].d)) throw new Error(JSON.stringify(cards));
      if ((await page.textContent('#cliTitulo')) !== 'Olá, Cliente') throw new Error('título: ' + await page.textContent('#cliTitulo'));
      if (!(await page.$('#cliLista [data-ac="rem"]')) || !(await page.$('#cliLista [data-ac="des"]'))) throw new Error('sem Remarcar/Desmarcar');
      await espera(300); await page.screenshot({ path: OUT + 'site-meus-horarios.png', fullPage: true });
    });
    await passo('meus horários: remarcar para outro horário', async () => {
      await page.click('#cliLista [data-ac="rem"]'); await naTela('scrCliRem');
      await page.waitForSelector('#remHorWrap .hr');
      if (!(await page.$(`#remBarbs .pill.sel[data-b="${DAVI}"]`))) throw new Error('profissional atual não veio marcado');
      if (!(await page.$(`#remDias .dia.sel[data-d="${DIA}"]`))) throw new Error('o dia atual não veio marcado');
      const hs = await page.$$eval('#remHorWrap .hr', b => b.map(x => x.dataset.h));
      if (hs.includes(SL[0])) throw new Error('mostrou o próprio horário como opção');
      const novo = hs.includes(SL[2]) ? SL[2] : hs[0];
      if ((await page.isDisabled('#btn')) !== true) throw new Error('botão liberado sem escolher');
      await page.click(`#remHorWrap .hr[data-h="${novo}"]`);
      if (!/^Remarcar para .* às /.test(await page.textContent('#btn'))) throw new Error('botão: ' + await page.textContent('#btn'));
      await espera(200); await page.screenshot({ path: OUT + 'site-remarcar.png', fullPage: true });
      await continuar(); await naTela('scrCli');
      await page.waitForFunction(() => !document.querySelector('#cliAviso').hidden && /Pronto!/.test(document.querySelector('#cliAviso').textContent));
      const a = (await q("select to_char(inicio,'HH24:MI') h, remarcacoes_site n, status from ag_agendamentos where id=$1", [AG1]))[0];
      if (a.h !== novo || a.n !== 1 || a.status !== 'confirmado') throw new Error(JSON.stringify(a));
      await page.waitForFunction(h => { const c = document.querySelector('#cliLista .ag.dest .hora'); return c && c.textContent.startsWith(h); }, novo);
    });
    await passo('meus horários: desmarcar pede confirmação', async () => {
      await page.click('#cliLista [data-ac="des"]'); await page.waitForSelector('#cliLista .pergunta');
      await page.click('#cliLista [data-ac="manter"]'); await page.waitForSelector('#cliLista [data-ac="des"]');
      if ((await q('select status from ag_agendamentos where id=$1', [AG1]))[0].status !== 'confirmado') throw new Error('desmarcou sem confirmar');
      await page.click('#cliLista [data-ac="des"]'); await page.click('#cliLista [data-ac="sim"]');
      await page.waitForFunction(() => /desmarcado/.test(document.querySelector('#cliAviso').textContent));
      const a = (await q('select status, cancelado_por from ag_agendamentos where id=$1', [AG1]))[0];
      if (a.status !== 'cancelado' || a.cancelado_por !== 'cliente') throw new Error(JSON.stringify(a));
      await page.waitForFunction(() => /não tem horários marcados/.test(document.querySelector('#cliLista').textContent));
      await espera(200); await page.screenshot({ path: OUT + 'site-desmarcado.png' });
    });
    await passo('meus horários: aparelho conectado entra direto e "Agendar novo horário" já leva o número', async () => {
      await page.reload(); await page.waitForSelector('#cliEntrada', { state: 'visible' });
      await page.click('#cliEntrada'); await naTela('scrCli');
      await page.waitForFunction(() => !document.querySelector('#btn').disabled);
      await page.click('#btn'); await naTela('scrServico');
      if ((await page.inputValue('#tel')).replace(/\D/g, '') !== TEL) throw new Error('telefone: ' + await page.inputValue('#tel'));
      await page.click('#back'); await naTela('scrCli');
      await page.close();
    });
    await passo('meus horários: link da mensagem abre conectado, com o horário em destaque, e "Sair" desconecta', async () => {
      const r = await marcar(TEL2, 'Outro Cliente', SL[3]); if (!r || !r.ok) throw new Error('agendar: ' + JSON.stringify(r)); AG2 = r.id;
      const tok = (await q('select ag_cli_link_token(a) t from ag_agendamentos a where id=$1', [AG2]))[0].t;
      const c2 = await novoCtx({ viewport: { width: 390, height: 844 }, deviceScaleFactor: DPR });
      try {
        await abrir(c2); await page.goto(HOST + '?h=' + tok); await naTela('scrCli');
        await page.waitForSelector(`#cliLista .ag.dest[data-id="${AG2}"]`);
        if (/[?&]h=/.test(page.url())) throw new Error('o link ficou na barra: ' + page.url());
        if (!/^C1\./.test(await page.evaluate(() => localStorage.getItem('demoi_cli')) || '')) throw new Error('não guardou o aparelho');
        await page.click('#cliSair'); await naTela('scrTel');
        if (await page.evaluate(() => localStorage.getItem('demoi_cli'))) throw new Error('não apagou o aparelho');
        const n = (await q('select count(*)::int n from ag_cli_sessoes where chave=$1 and revogado_em is null', [CH2]))[0].n;
        if (n !== 0) throw new Error(n + ' sessão(ões) ainda valendo');
        await page.goto(HOST + '?h=' + 'A'.repeat(43)); await naTela('scrCliEntrar');
        if (!/link venceu/.test(await page.textContent('#ceErr'))) throw new Error('aviso: ' + await page.textContent('#ceErr'));
        await page.close();
      } finally { await c2.close(); }
    });
    await passo('meus horários: desligado no painel some do site', async () => {
      try {
        await q('update ag_config set cliente_area=false where barbearia_id=$1', [B]);
        await abrir(); await espera(1200);
        if (await page.isVisible('#cliEntrada')) throw new Error('a entrada aparece com a área desligada');
        await page.close();
      } finally { await q('update ag_config set cliente_area=true where barbearia_id=$1', [B]); }
    });
  }

  // ---------------------------------------------------------------- 025: crédito, "em aberto" e vagas para avulsos
  {
    const TEL = '35999990611', TELV = '35999990612';
    const DUR = (await q('select ag_dur($1,$2) d', [DAVI, CORTE]))[0].d;
    const PRECO = Number((await q('select ag_preco($1,$2) p', [DAVI, CORTE]))[0].p);
    const hs = async (data, avulso) => (await m.rpc('ag_horarios_site', { p_barbearia: B, p_barbeiro: DAVI, p_data: data, p_duracao: DUR, p_avulso: avulso })).map(h => String(h).slice(0, 5));
    let DIA = null;
    for (let k = 2; k <= 6 && !DIA; k++) { const d = (await q('select (ag_hoje()+$1::int)::text d', [k]))[0].d; if ((await hs(d, true)).length >= 4) DIA = d; }
    const reais = v => Number(v).toFixed(2).replace('.', ',');
    const ateHorarios = async (tel) => {
      await abrir();
      await page.fill('#tel', tel); await continuar(); await naTela('scrServico');
      await page.click(`#servLista .card[data-id="${CORTE}"]`); await continuar(); await naTela('scrBarbeiro');
      await page.click(`#barbLista .barber[data-id="${DAVI}"]`); await continuar(); await naTela('scrHorario');
      await page.waitForSelector('#horarios .hr', { timeout: 12000 });
      await page.click(`#dias .dia[data-d="${DIA}"]`);
      await page.waitForFunction(d => { const s = document.querySelector('#dias .dia.sel'); return s && s.dataset.d === d && document.querySelector('#horarios .hr'); }, DIA, { timeout: 12000 });
    };
    let CR1 = null, AGC = null;
    await passo('crédito: o site mostra o crédito e desconta no próximo horário', async () => {
      if (!DIA) throw new Error('sem dia livre para o Davi');
      if (!(PRECO > 30)) throw new Error('preço do corte: ' + PRECO);
      CR1 = (await q(`insert into ag_creditos(barbearia_id, cliente_chave, cliente_nome, cliente_telefone, valor, saldo, expira_em)
        values ($1, ag_chave($2), 'Cliente Crédito', $2, 30, 30, ag_hoje() + 7) returning id`, [B, TEL]))[0].id;
      await abrir();
      await page.fill('#tel', TEL); await continuar(); await naTela('scrServico');
      await page.waitForSelector('#saud .pagnota.cred', { timeout: 8000 });
      const nota = await page.textContent('#saud .pagnota.cred');
      if (!/R\$\s?30,00 de crédito/.test(nota) || !/Vale até/.test(nota)) throw new Error('aviso: ' + nota);
      await page.close();
      await ateHorarios(TEL);
      await page.click('#horarios .hr'); await continuar(); await naTela('scrConfirmar');
      const res = await page.textContent('#resumo'), tot = await page.textContent('#totalVal');
      if (!/Seu crédito/.test(res) || !/30,00/.test(res)) throw new Error('resumo: ' + res);
      if (!tot.includes(reais(PRECO - 30))) throw new Error('total: ' + tot + ' (esperado ' + reais(PRECO - 30) + ')');
      await espera(300); await page.screenshot({ path: OUT + 'site-credito.png', fullPage: true });
      await page.fill('#nome', 'Cliente Crédito'); await continuar(); await naTela('scrSucesso');
      const ok = await page.textContent('#scrSucesso'); if (!/Crédito usado/.test(ok)) throw new Error('sucesso: ' + ok.slice(0, 200));
      const a = await q("select id, credito_usado::text c, status from ag_agendamentos where cliente_chave=ag_chave($1) and status='confirmado'", [TEL]);
      if (a.length !== 1 || a[0].c !== '30.00') throw new Error(JSON.stringify(a));
      AGC = a[0].id;
      const c = (await q('select saldo::text s, status from ag_creditos where id=$1', [CR1]))[0];
      if (c.s !== '0.00' || c.status !== 'usado') throw new Error('crédito: ' + JSON.stringify(c));
      await page.close();
    });
    await passo('meus horários: mostra o que está em aberto e o crédito, com o botão Pagar', async () => {
      if (!AGC) throw new Error('sem o horário do passo anterior');
      const P = (await q(`insert into ag_agendamentos(barbearia_id, barbeiro_id, cliente_nome, cliente_telefone, cliente_chave, data, inicio, fim, duracao_min, status, origem, a_receber)
        values ($1, $2, 'Cliente Crédito', $3, ag_chave($3), ag_hoje() - 5, '07:00', '07:45', 45, 'concluido', 'painel', 25) returning id`, [B, DAVI, TEL]))[0].id;
      await q(`insert into ag_agendamento_servicos(agendamento_id, servico_id, nome, duracao_min, preco) values ($1, $2, 'Corte de cabelo', 45, 40)`, [P, CORTE]);
      await q(`insert into ag_creditos(barbearia_id, cliente_chave, cliente_nome, cliente_telefone, valor, saldo, expira_em)
        values ($1, ag_chave($2), 'Cliente Crédito', $2, 15, 15, ag_hoje() + 7)`, [B, TEL]);
      const antes = (await q('select ativo from ag_pag_config where barbearia_id=$1', [B]))[0];
      await q('update ag_pag_config set ativo=true where barbearia_id=$1', [B]);
      const c2 = await novoCtx({ viewport: { width: 390, height: 844 }, deviceScaleFactor: DPR });
      try {
        if (!(await q('select ag_pag_on($1) v', [B]))[0].v) throw new Error('pagamento online não ligou no banco de teste');
        const tok = (await q('select ag_cli_link_token(a) t from ag_agendamentos a where id=$1', [AGC]))[0].t;
        await abrir(c2); await page.goto(HOST + '?h=' + tok); await naTela('scrCli');
        await page.waitForSelector('#cliClube .pagnota.rec', { timeout: 8000 });
        const rec = await page.textContent('#cliClube .pagnota.rec');
        if (!/Em aberto: R\$\s?25,00/.test(rec)) throw new Error('em aberto: ' + rec);
        if (!(await page.$(`#cliClube [data-rec="${P}"]`))) throw new Error('sem o botão Pagar');
        const cred = await page.textContent('#cliClube .pagnota.cred');
        if (!/R\$\s?15,00 de crédito/.test(cred)) throw new Error('crédito: ' + cred);
        const tagc = await page.textContent(`#cliLista .ag[data-id="${AGC}"]`);
        if (!/Crédito R\$\s?30,00/.test(tagc)) throw new Error('cartão sem o crédito usado: ' + tagc.slice(0, 160));
        await espera(300); await page.screenshot({ path: OUT + 'site-em-aberto.png', fullPage: true });
        await page.close();
      } finally {
        await c2.close();
        await q('update ag_pag_config set ativo=$2 where barbearia_id=$1', [B, !!(antes && antes.ativo)]);
      }
    });
    await passo('vaga a mais "site para avulsos": aparece para avulso e não para o clube', async () => {
      if (!DIA) throw new Error('sem dia livre para o Davi');
      const fech = (await q("select max(fim) f from ag_janelas($1,$2,$3::date,'site')", [B, DAVI, DIA]))[0].f;
      const hm = n => String(Math.floor(n / 60)).padStart(2, '0') + ':' + String(n % 60).padStart(2, '0');
      if (!(fech > 0 && fech + 60 < 24 * 60)) throw new Error('fechamento: ' + fech);
      const V = (await q(`insert into ag_vagas(barbearia_id, barbeiro_id, data, inicio, fim, visivel, obs)
        values ($1, $2, $3::date, $4::time, $5::time, 'avulso', 'teste site') returning id`, [B, DAVI, DIA, hm(fech), hm(fech + 60)]))[0].id;
      try {
        const clube = await hs(DIA, false), avulso = await hs(DIA, true);
        if (clube.some(h => h >= hm(fech))) throw new Error('clube vê a vaga: ' + clube.slice(-4).join(' '));
        if (!avulso.includes(hm(fech)) || !avulso.includes(hm(fech + 15)) || avulso.includes(hm(fech + 30))) throw new Error('avulso: ' + avulso.slice(-6).join(' '));
        await ateHorarios(TELV);
        const tela = await page.$$eval('#horarios .hr', b => b.map(x => x.dataset.h));
        if (!tela.includes(hm(fech)) || !tela.includes(hm(fech + 15)) || tela.includes(hm(fech + 30))) throw new Error('na tela: ' + tela.slice(-6).join(' '));
        await page.close();
      } finally { await q('delete from ag_vagas where id=$1', [V]); }
    });
  }

  // ---------------------------------------------------------------- extras em carrossel e promoção (029)
  await abrir();
  await passo('extras: ao escolher o serviço, aparece "Gostaria de adicionar algum serviço extra?" em cima do Continuar e gira sozinho', async () => {
    await page.fill('#tel', '35999990160'); await continuar(); await naTela('scrServico');
    if (await page.isVisible('#addCar')) throw new Error('o carrossel apareceu antes de escolher o serviço');
    if (!(await page.isVisible('#addLista'))) throw new Error('sem a lista de extras antes de escolher');
    await page.click(`#servLista .card[data-id="${CORTE}"]`);
    await page.waitForSelector('#addCar', { state: 'visible' }); await espera(450);   // depois da animação de entrada
    if (!/Gostaria de adicionar algum serviço extra\?/.test(await page.textContent('#addCar'))) throw new Error('título: ' + await page.textContent('#addCar'));
    if (await page.isVisible('#addLista') || await page.isVisible('#addLbl')) throw new Error('a lista do fim da página continuou aparecendo');
    const car = await page.$eval('#addCar', e => { const r = e.getBoundingClientRect(); return { top: r.top, bottom: r.bottom }; });
    const btn = await page.$eval('#btn', e => { const r = e.getBoundingClientRect(); return { top: r.top, bottom: r.bottom }; });
    if (!(car.top >= 0 && car.bottom <= btn.top + 1 && btn.bottom <= 844)) throw new Error('posição: ' + JSON.stringify({ car, btn }));
    const ids = await page.$$eval('#carTrack .caritem:not([aria-hidden])', e => e.map(x => x.dataset.id)); if (!ids.includes(SOBR)) throw new Error('sem a sobrancelha: ' + ids.length);
    const t = await page.textContent(EXTRA(SOBR)); if (!/R\$ 10,00/.test(t)) throw new Error('extra: ' + t);
    // cards maiores: foto (ou fundo da marca) em cima, nome e preço embaixo
    const tam = await page.$eval(EXTRA(SOBR), e => { const r = e.getBoundingClientRect(), f = e.querySelector('.ft').getBoundingClientRect(); return { w: r.width, h: r.height, fh: f.height }; });
    if (!(tam.w >= 150 && tam.h >= 150 && tam.fh >= 70)) throw new Error('tamanho do card: ' + JSON.stringify(tam));
    // a lista se repete dos dois lados (para dar a volta sem emenda); as cópias não contam para o leitor de tela nem para o Tab
    const cop = await page.$$eval('#carTrack .caritem[aria-hidden="true"]', e => e.map(x => x.getAttribute('tabindex')));
    if (cop.length !== 2 * ids.length || cop.some(x => x !== '-1')) throw new Error('cópias: ' + JSON.stringify({ n: cop.length, ids: ids.length }));
    await page.mouse.move(2, 2);
    await page.screenshot({ path: OUT + 'site-extras.png' });
    // passa sozinho, devagar (uns 26 px por segundo)
    const x0 = await page.$eval('#carTrack', e => e.scrollLeft);
    await page.waitForFunction(x => { const d = document.querySelector('#carTrack').scrollLeft - x; return Math.abs(d) > 20; }, x0, { timeout: 9000 });
    const v = await page.evaluate(async () => { const tr = document.querySelector('#carTrack'), a = tr.scrollLeft, t0 = performance.now();
      await new Promise(r => setTimeout(r, 2000)); const set = CAR.set; let d = tr.scrollLeft - a; d = ((d % set) + set) % set;
      return d / ((performance.now() - t0) / 1000); });
    if (!(v > 12 && v < 45)) throw new Error('velocidade: ' + v.toFixed(1) + ' px/s');
  });
  await passo('extras: tocar adiciona e o carrossel continua passando; arrastar e a rodinha andam para o lado; tocar de novo tira; o X fecha', async () => {
    const it = EXTRA(SOBR);
    const pos = () => page.$eval('#carTrack', e => e.scrollLeft);
    const anda = (a, b) => page.evaluate(([a, b]) => { const s = CAR.set; return (((b - a) % s) + s) % s; }, [a, b]);   // quanto andou para a frente (dando a volta)
    await tocarExtra(SOBR); await page.waitForSelector(`#carTrack .caritem.sel:not([aria-hidden])[data-id="${SOBR}"]`);
    if (await page.getAttribute(it, 'aria-pressed') !== 'true' || !/Adicionado/.test(await page.textContent(it))) throw new Error('não marcou: ' + await page.textContent(it));
    const copias = await page.$$eval(`#carTrack .caritem[aria-hidden][data-id="${SOBR}"]`, e => e.map(x => x.classList.contains('sel')));
    if (copias.length !== 2 || copias.some(c => !c)) throw new Error('as cópias não ficaram marcadas: ' + JSON.stringify(copias));
    // com o mouse em cima, espera; o mouse sai e ele volta a passar
    const p0 = await pos(); await espera(1200);
    if (Math.abs((await pos()) - p0) > 2) throw new Error('andou com o mouse em cima');
    await page.mouse.move(2, 2); await espera(900); const p1 = await pos(); await espera(1600);
    const d1 = await anda(p1, await pos()); if (!(d1 > 15)) throw new Error('parou depois de escolher: ' + d1);
    // arrastar com o mouse para a esquerda anda para a frente, e não marca nem desmarca nada
    await page.hover('#addCar .ch b');
    const c = await page.$eval('#carTrack', tr => { const r = tr.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
    const a0 = await pos();
    await page.mouse.move(c.x, c.y); await page.mouse.down(); await page.mouse.move(c.x - 150, c.y, { steps: 8 }); await page.mouse.up();
    const da = await anda(a0, await pos());
    if (!(da > 110 && da < 190)) throw new Error('arrastar: ' + da);
    if (!(await page.isVisible(`#carTrack .caritem.sel:not([aria-hidden])[data-id="${SOBR}"]`))) throw new Error('o arrasto desmarcou o extra');
    // a rodinha do mouse em cima do carrossel anda para o lado (e não rola a página)
    await espera(400); const w0 = await pos(); const y0 = await page.evaluate(() => scrollY);
    await page.mouse.move(c.x, c.y); await page.mouse.wheel(0, 120); await espera(250);
    const dw = await anda(w0, await pos());
    if (!(dw > 80 && dw < 160) || (await page.evaluate(() => scrollY)) !== y0) throw new Error('rodinha: ' + dw);
    await page.click(it); await page.waitForSelector(`#carTrack .caritem:not([aria-hidden])[data-id="${SOBR}"]:not(.sel)`);
    await page.click(it); await page.waitForSelector(`#carTrack .caritem.sel:not([aria-hidden])[data-id="${SOBR}"]`);
    await page.click('#carX'); await page.waitForSelector('#addCar', { state: 'hidden' });
    if (!(await page.isVisible(`#addLista .card.sel[data-id="${SOBR}"]`))) throw new Error('a lista não voltou com o extra marcado');
    await continuar(); await naTela('scrBarbeiro');
    if (await page.isVisible('#addCar')) throw new Error('o carrossel apareceu fora da tela de serviços');
    await page.click('#back'); await naTela('scrServico');
    if (await page.isVisible('#addCar')) throw new Error('voltou a aparecer depois de fechar');
  });
  await page.close();

  // ---------------------------------------------------------------- fotos dos serviços (030)
  const FT = (n) => require('fs').readFileSync(require('path').join(__dirname, '..', 'app', 'midia', n)).toString('base64');
  const fadm = (acao, dados) => m.rpc('ag_adm', { p_barbearia: B, p_pin: 'TROQUE-ESTA-SENHA', p_acao: acao, p_dados: dados });
  const fc = await fadm('servico_foto_salvar', { id: CORTE, dados: FT('foto-salao.jpg') });
  const fs1 = await fadm('servico_foto_salvar', { id: SOBR, dados: FT('foto-produtos.jpg') });
  try {
    await abrir();
    await passo('fotos: o cartão do corte e o extra da sobrancelha mostram a foto (com a versão no endereço)', async () => {
      if (!fc.ok || !fs1.ok) throw new Error('salvar: ' + JSON.stringify([fc, fs1]));
      await page.fill('#tel', '35999990162'); await continuar(); await naTela('scrServico');
      const im = `#servLista .card[data-id="${CORTE}"] .thumb.ft img`;
      await page.waitForFunction(s => { const i = document.querySelector(s); return i && i.complete && i.naturalWidth > 0; }, im, { timeout: 8000 });
      const src = await page.getAttribute(im, 'src');
      if (!src.includes('/functions/v1/ag-foto?s=' + CORTE) || !src.endsWith('&v=' + fc.foto_v)) throw new Error('endereço: ' + src);
      if (await page.$(`#servLista .card[data-id="${BARBA}"] .thumb.ft`)) throw new Error('a barba (sem foto) ganhou foto');
      await page.click(`#servLista .card[data-id="${CORTE}"]`);
      if (!(await page.isVisible(`#servLista .card.sel[data-id="${CORTE}"] .thumb.ft .bd`))) throw new Error('sem o selinho de escolhido na foto');
      const ex = EXTRA(SOBR) + ' .ft img';
      await page.waitForFunction(s => { const i = document.querySelector(s); return i && i.complete && i.naturalWidth > 0; }, ex, { timeout: 8000 });
      await espera(500); await page.mouse.move(2, 2);
      await page.screenshot({ path: OUT + 'site-fotos.png' });
    });
    await passo('fotos: se a foto não abre, volta para o ícone', async () => {
      await page.$eval(`#servLista .card[data-id="${CORTE}"] .thumb.ft img`, i => { i.src = 'https://x/nao-existe.jpg'; });
      await page.waitForSelector(`#servLista .card[data-id="${CORTE}"] .thumb:not(.ft) svg`, { timeout: 5000 });
    });
    await page.close();
  } finally {
    await fadm('servico_foto_apagar', { id: CORTE }); await fadm('servico_foto_apagar', { id: SOBR });
  }

  await q("insert into ag_promocoes(barbearia_id, nome, ativo, dias, precos) values ($1, 'Promoção de segunda a quarta', true, '{1,2,3}', jsonb_build_object($2::text, 30))", [B, CORTE]);
  try {
    await abrir();
    await passo('promoção: o cartão do corte mostra −25%, R$ 30,00 de seg a qua e o preço normal R$ 40,00', async () => {
      await page.fill('#tel', '35999990161'); await continuar(); await naTela('scrServico');
      const t = await page.textContent(`#servLista .card[data-id="${CORTE}"]`);
      if (!/−25%\s*R\$ 30,00 · seg a qua/.test(t) || !/R\$ 40,00/.test(t)) throw new Error('cartão: ' + t);
      const b = await page.textContent(`#servLista .card[data-id="${BARBA}"]`); if (/promoção/.test(b)) throw new Error('barba com promoção: ' + b);
      await espera(450); await page.screenshot({ path: OUT + 'site-promo-servicos.png' });
    });
    await passo('promoção: só seg, ter e qua têm a marca −25%; no dia, no resumo e no banco o corte sai R$ 30,00', async () => {
      await page.click(`#servLista .card[data-id="${CORTE}"]`); await page.click('#carX').catch(() => {});
      await continuar(); await naTela('scrBarbeiro');
      await page.click(`#barbLista .barber[data-id="${DAVI}"]`); await continuar(); await naTela('scrHorario');
      await page.waitForSelector('#dias .dia');
      const marcas = await page.$$eval('#dias .dia', e => e.map(x => [x.dataset.d, x.querySelector('.pmd') ? x.querySelector('.pmd').textContent : '']));
      const errado = marcas.filter(([d, m]) => (m === '−25%') !== [1, 2, 3].includes(new Date(d + 'T12:00').getDay()));
      if (errado.length || !marcas.some(([, m]) => m)) throw new Error('marcas: ' + JSON.stringify(errado.length ? errado : marcas.slice(0, 6)));
      // de preferência um dia depois de hoje: no fim da tarde de uma seg, ter ou qua, hoje já não tem horário
      const hojeSP = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
      const dia = (marcas.find(([d, m]) => m && d > hojeSP) || marcas.find(([, m]) => m))[0];
      await page.click(`#dias .dia[data-d="${dia}"]`); await page.waitForSelector('#horarios .hr');
      const nota = await page.textContent('#pmNota'); if (!/Promoção neste dia: R\$ 30,00 em vez de R\$ 40,00 \(−25%\)/.test(nota)) throw new Error('nota: ' + nota);
      if (await page.$('#horarios .hr.pm')) throw new Error('marcou horários com ponto numa promoção do dia todo');
      await page.screenshot({ path: OUT + 'site-promo-dias.png' });
      await page.click('#horarios .hr'); await continuar(); await naTela('scrConfirmar');
      const res = await page.textContent('#resumo'); if (!/Promoção\s*− R\$ 10,00/.test(res)) throw new Error('resumo: ' + res);
      if (!/R\$ 30,00/.test(await page.textContent('#totalVal'))) throw new Error('total: ' + await page.textContent('#totalVal'));
      await page.fill('#nome', 'Cliente Promo'); await continuar(); await naTela('scrSucesso');
      const a = await q("select (select sum(preco) from ag_agendamento_servicos i where i.agendamento_id = a.id)::text t from ag_agendamentos a where cliente_chave = ag_chave('35999990161') and status = 'confirmado'");
      if (a.length !== 1 || a[0].t !== '30.00') throw new Error(JSON.stringify(a));
    });
    await passo('promoção: a conta do site é a mesma do banco (dia, horário, período e profissional)', async () => {
      await q(`insert into ag_promocoes(barbearia_id, nome, ativo, dias, hora_ini, hora_fim, data_ini, data_fim, barbeiros, precos)
               values ($1, 'Manhã do Caique', true, '{2,4}', '09:00', '12:00', ag_hoje() + 3, ag_hoje() + 12, array[$2::uuid], jsonb_build_object($3::text, 25))`, [B, CAIQUE, CORTE]);
      const lista = await m.rpc('ag_promos_site', { p_barbearia: B });
      await page.evaluate(l => { PROMOS = l; }, lista);
      const casos = [];
      for (const b of [DAVI, CAIQUE]) for (let k = 0; k < 16; k++) for (const h of ['08:45', '09:00', '11:45', '12:00']) casos.push({ b, k, h });
      const banco = (await q(`select ag_promo_preco($1, (c->>'b')::uuid, $2::uuid, ag_hoje() + (c->>'k')::int, (c->>'h')::time)::float8 v
                               from jsonb_array_elements($3::jsonb) with ordinality x(c, n) order by n`, [B, CORTE, JSON.stringify(casos)])).map(r => r.v);
      const site = await page.evaluate(([cs, sid, hoje]) => cs.map(c => { const d = new Date(hoje + 'T12:00'); d.setDate(d.getDate() + c.k); return promoPreco(c.b, sid, iso(d), c.h); }), [casos, CORTE, HOJE]);
      const dif = casos.filter((c, i) => (banco[i] == null ? null : banco[i]) !== (site[i] == null ? null : site[i]));
      if (dif.length) throw new Error('diferente em ' + dif.length + ': ' + JSON.stringify(dif.slice(0, 3)));
      if (!banco.some(v => v === 25) || !banco.some(v => v === 30) || !banco.some(v => v == null)) throw new Error('casos fracos: ' + JSON.stringify([...new Set(banco)]));
    });
    await page.close();
  } finally {
    await q('delete from ag_promocoes where barbearia_id = $1', [B]);
  }

  // ---------------------------------------------------------------- 034: lembrar este celular e app do cliente
  {
    const cr = require('crypto');
    const chavePub = () => cr.generateKeyPairSync('ec', { namedCurve: 'prime256v1' }).publicKey.export({ format: 'der', type: 'spki' }).subarray(-65).toString('base64url');
    const VAPID = chavePub(), P256 = chavePub(), AUTH = cr.randomBytes(16).toString('base64url');
    const T1 = '35999990701', T2 = '35999990702', T3 = '35999990703', T4 = '35999990704', T5 = '35999990705', T6 = '35999990706';
    const T7 = '35999990707', T8 = '35999990708', T9 = '35999990709';
    const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
    const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1';
    const INSTA = 'Mozilla/5.0 (Linux; Android 14; Pixel 8 Build/AP2A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.0.0 Mobile Safari/537.36 Instagram 360.0.0.38.109 Android';
    const CEL = { viewport: { width: 390, height: 844 }, deviceScaleFactor: DPR, isMobile: true, hasTouch: true };
    const lsEu = () => page.evaluate(() => JSON.parse(localStorage.getItem('demoi_eu') || 'null'));
    const btnTxt = async () => (await page.textContent('#btn')).trim();
    const sessao = async (tel) => (await q("select ag_cli_sessao_nova($1, ag_chave($2), 'codigo') t", [B, tel]))[0].t;
    const CONV = '.app-inst[data-lugar="tel"]';
    const temTexto = (sel, re) => page.waitForFunction(([s, r]) => { const e = document.querySelector(s); return !!e && new RegExp(r, 'i').test(e.textContent); }, [sel, re.source]);
    const estadoPronto = () => page.waitForFunction(() => typeof APP !== 'undefined' && !!APP.estado);
    // navegador de mentira com avisos (o serviço de push de verdade não existe aqui)
    const pushFalso = ({ P256, AUTH }) => {
      const st = { sub: null, reg: null, n: 0, unsubs: 0, msg: null };
      window.__push = st;
      const b64 = u8 => btoa(String.fromCharCode(...new Uint8Array(u8))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
      const buf = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)).buffer;
      const N = function(){ throw new Error('sem aviso do sistema neste teste'); };
      N.permission = 'default';
      function Sub(chave, endpoint){ this.endpoint = endpoint || 'https://fcm.googleapis.com/fcm/send/teste-site-' + (++st.n); this.options = { applicationServerKey: chave }; }
      const salvar = () => localStorage.setItem('__push', JSON.stringify({ n: st.n, perm: N.permission, reg: !!st.reg,
        sub: st.sub && { endpoint: st.sub.endpoint, chave: b64(st.sub.options.applicationServerKey) } }));
      Sub.prototype.toJSON = function(){ return { endpoint: this.endpoint, keys: { p256dh: P256, auth: AUTH } }; };
      Sub.prototype.getKey = function(){ return null; };
      Sub.prototype.unsubscribe = async function(){ st.unsubs++; if (st.sub === this) st.sub = null; salvar(); return true; };
      const pm = { getSubscription: async () => st.sub,
        subscribe: async o => { if (!o || o.userVisibleOnly !== true) throw new Error('userVisibleOnly'); st.chave = b64(o.applicationServerKey);
          st.sub = new Sub(new Uint8Array(o.applicationServerKey).buffer); salvar(); return st.sub; } };
      const novoReg = () => ({ scope: '/', pushManager: pm });
      const sw = { register: async (u, o) => { st.url = u; st.scope = o && o.scope; st.reg = st.reg || novoReg(); salvar(); return st.reg; },
        getRegistration: async () => st.reg || undefined, addEventListener: (t, f) => { if (t === 'message') st.msg = f; } };
      Object.defineProperty(sw, 'ready', { get: () => Promise.resolve(st.reg) });
      Object.defineProperty(navigator, 'serviceWorker', { value: sw, configurable: true });
      window.PushManager = function(){};
      N.requestPermission = async () => { N.permission = 'granted'; salvar(); return 'granted'; };
      window.Notification = N;
      try { const g = JSON.parse(localStorage.getItem('__push') || 'null');
        if (g){ st.n = g.n || 0; N.permission = g.perm || 'default'; if (g.reg) st.reg = novoReg(); if (g.sub) st.sub = new Sub(buf(g.sub.chave), g.sub.endpoint); }
      } catch (e) { /* começa do zero */ }
    };
    const ctxs = [];
    const contexto = async (o, push) => { const c = await browser.newContext(o); ctxs.push(c); if (push) await c.addInitScript(pushFalso, { P256, AUTH }); return c; };
    // um dia em que o Davi tem horário livre (para o cliente dos avisos e para o aviso de vaga)
    const DURc = (await q('select ag_dur($1,$2) d', [DAVI, CORTE]))[0].d;
    let DV = null, HV = [];
    for (let k = 1; k <= 12 && !DV; k++) {
      const d = (await q('select (ag_hoje()+$1::int)::text d', [k]))[0].d;
      const l = (await m.rpc('ag_horarios_livres', { p_barbearia: B, p_barbeiro: DAVI, p_data: d, p_duracao: DURc })).map(h => String(h).slice(0, 5));
      if (l.length >= 3) { DV = d; HV = l; }
    }
    const VAP0 = (await q('select vapid_publica v from ag_push_sistema where id = 1'))[0];
    await q('update ag_push_sistema set vapid_publica = $1 where id = 1', [VAPID]);
    // 034 e 035 testam o caminho de Meus horários (com o código): "sem código" (037) fica desligado até o bloco dele
    await q("update ag_app_config set modo = 'todos', convite_instalar = true, teste_telefones = '{}', sem_codigo = false where barbearia_id = $1", [B]);
    try {
      // ---- lembrar este celular (computador: sem convite do app no caminho)
      const ctxL = await contexto({ viewport: { width: 390, height: 844 }, deviceScaleFactor: DPR });
      await abrir(ctxL);
      await passo('lembrar: no início pede o número, com "Lembrar neste celular" já marcado', async () => {
        await page.waitForSelector('#tel', { state: 'visible' });
        if (await page.isVisible('#euBox')) throw new Error('mostrou "Olá" sem número lembrado');
        if (!(await page.isChecked('#lembrar'))) throw new Error('"Lembrar neste celular" veio desmarcado');
        if (await btnTxt() !== 'Continuar') throw new Error('botão: ' + await btnTxt());
      });
      await passo('lembrar: agendou como avulso, o celular guarda o número e o nome', async () => {
        await page.fill('#tel', T1); await continuar(); await naTela('scrServico');
        let eu = await lsEu(); if (!eu || eu.tel !== T1 || eu.nome !== '') throw new Error('depois do número: ' + JSON.stringify(eu));
        await page.click(`#servLista .card[data-id="${CORTE}"]`); await continuar(); await naTela('scrBarbeiro');
        await page.click(`#barbLista .barber[data-id="${DAVI}"]`); await continuar(); await naTela('scrHorario');
        await page.waitForSelector('#horarios .hr', { timeout: 12000 }); await page.click('#horarios .hr'); await continuar(); await naTela('scrConfirmar');
        await page.fill('#nome', 'Lia Lembrada'); await continuar(); await naTela('scrSucesso');
        eu = await lsEu(); if (!eu || eu.v !== 1 || eu.tel !== T1 || eu.nome !== 'Lia Lembrada' || !(Date.now() - eu.t < 120000)) throw new Error(JSON.stringify(eu));
      });
      await passo('lembrar: ao voltar aparece "Olá, Lia!", o número escondido e o botão "Agendar horário"', async () => {
        await page.goto(HOST); await page.waitForSelector('#euBox', { state: 'visible' });
        const t = await page.textContent('#euTitulo'); if (t !== 'Olá, Lia!') throw new Error('título: ' + t);
        const n = await page.textContent('#euNum'); if (n !== '(35) •••••-0701') throw new Error('número: ' + n);
        if (await page.isVisible('#telBox')) throw new Error('o campo do número continua aparecendo');
        if (await btnTxt() !== 'Agendar horário') throw new Error('botão: ' + await btnTxt());
        await espera(300); await page.screenshot({ path: OUT + 'site-lembrado.png' });
      });
      await passo('lembrar: agenda sem digitar o número e o nome já vem preenchido na confirmação', async () => {
        await continuar(); await naTela('scrServico');
        await page.click(`#servLista .card[data-id="${CORTE}"]`); await continuar(); await naTela('scrBarbeiro');
        await page.click(`#barbLista .barber[data-id="${DAVI}"]`); await continuar(); await naTela('scrHorario');
        await page.waitForSelector('#horarios .hr', { timeout: 12000 }); await page.click('#horarios .hr'); await continuar(); await naTela('scrConfirmar');
        if (await page.inputValue('#nome') !== 'Lia Lembrada') throw new Error('nome: ' + await page.inputValue('#nome'));
        const res = await page.textContent('#resumo'); if (!/WhatsApp/.test(res) || !/0701/.test(res)) throw new Error('o resumo não mostra o número: ' + res);
        await page.screenshot({ path: OUT + 'site-lembrado-confirmar.png' });
      });
      await passo('lembrar: "Marcar com outro número" troca só desta vez e o celular continua com o número dele', async () => {
        await page.goto(HOST); await page.waitForSelector('#euTroca', { state: 'visible' });
        if ((await page.textContent('#euTroca')).trim() !== 'Marcar com outro número') throw new Error('botão: ' + await page.textContent('#euTroca'));
        await page.click('#euTroca'); await page.waitForSelector('#tel', { state: 'visible' });
        if (await page.inputValue('#tel') !== '') throw new Error('campo: ' + await page.inputValue('#tel'));
        await page.waitForFunction(() => document.activeElement && document.activeElement.id === 'tel');
        let eu = await lsEu(); if (!eu || eu.tel !== T1) throw new Error('esqueceu o número do celular: ' + JSON.stringify(eu));
        if (await page.isVisible('#lembrar')) throw new Error('"Lembrar neste celular" apareceu para o outro número');
        if (!(await page.isVisible('#euVolta'))) throw new Error('sem o botão de voltar para o número lembrado');
        const v = (await page.textContent('#euVolta')).trim(); if (v !== 'Voltar para o número lembrado: (35) •••••-0701') throw new Error('voltar: ' + v);
        if (await btnTxt() !== 'Continuar') throw new Error('botão: ' + await btnTxt());
        await espera(300); await page.screenshot({ path: OUT + 'site-outro-numero.png' });
        // voltar: "Olá, Lia!" de novo (o nome que foi digitado para o outro número não fica)
        await page.evaluate(() => { document.querySelector('#nome').value = 'Ryan Outro'; document.querySelector('#filaNome').value = 'Ryan Outro'; });
        await page.click('#euVolta'); await page.waitForSelector('#euBox', { state: 'visible' });
        if (await page.inputValue('#nome') !== '' || await page.inputValue('#filaNome') !== '') throw new Error('o nome do outro número ficou: ' + await page.inputValue('#nome'));
        if (await page.textContent('#euTitulo') !== 'Olá, Lia!') throw new Error('título: ' + await page.textContent('#euTitulo'));
        if (await btnTxt() !== 'Agendar horário') throw new Error('botão: ' + await btnTxt());
        // marca com outro número: esse número não fica lembrado
        await page.click('#euTroca'); await page.fill('#tel', T2); await continuar(); await naTela('scrServico');
        eu = await lsEu(); if (!eu || eu.tel !== T1 || eu.nome !== 'Lia Lembrada') throw new Error('trocou o número lembrado: ' + JSON.stringify(eu));
        await page.goto(HOST); await page.waitForSelector('#euBox', { state: 'visible' });
        if (await page.textContent('#euNum') !== '(35) •••••-0701') throw new Error('número: ' + await page.textContent('#euNum'));
      });
      await passo('lembrar: "Não é você? Sair deste celular" esquece o número (sem login nem avisos, sem pergunta)', async () => {
        await page.click('#euSair'); await page.waitForSelector('#tel', { state: 'visible' });
        if (await page.isVisible('#pop')) throw new Error('perguntou sem ter login nem avisos');
        if (await lsEu()) throw new Error('o número continuou guardado');
        if (await page.inputValue('#tel') !== '') throw new Error('campo: ' + await page.inputValue('#tel'));
        await page.waitForFunction(() => document.activeElement && document.activeElement.id === 'tel');
        if (!(await page.isVisible('#lembrar')) || !(await page.isChecked('#lembrar'))) throw new Error('"Lembrar neste celular" sumiu ou veio desmarcado');
        if (await page.isVisible('#euVolta')) throw new Error('"Voltar para o número lembrado" continuou');
        if (await btnTxt() !== 'Continuar') throw new Error('botão: ' + await btnTxt());
      });
      await passo('lembrar: desmarcado, o celular não guarda nada', async () => {
        await page.fill('#tel', T2); await page.uncheck('#lembrar');
        if (await page.evaluate(() => localStorage.getItem('demoi_lembrar')) !== '0') throw new Error('não guardou a escolha');
        await continuar(); await naTela('scrServico');
        if (await lsEu()) throw new Error('guardou o número mesmo desmarcado');
        await page.goto(HOST); await page.waitForSelector('#tel', { state: 'visible' });
        if (await page.inputValue('#tel') !== '' || await page.isVisible('#euBox')) throw new Error('lembrou o número');
        if (await page.isChecked('#lembrar')) throw new Error('voltou marcado');
        await page.check('#lembrar');
        if (await page.evaluate(() => localStorage.getItem('demoi_lembrar')) !== null) throw new Error('não voltou a lembrar');
      });
      await passo('lembrar: número guardado há mais de 180 dias, ou com lixo, é esquecido', async () => {
        await page.evaluate(t => localStorage.setItem('demoi_eu', JSON.stringify({ v: 1, tel: t, nome: 'Velho', t: Date.now() - 181 * 864e5 })), T2);
        await page.goto(HOST); await page.waitForSelector('#tel', { state: 'visible' });
        if (await page.isVisible('#euBox')) throw new Error('mostrou o número vencido');
        if (await page.evaluate(() => localStorage.getItem('demoi_eu'))) throw new Error('não apagou o número vencido');
        await page.evaluate(() => localStorage.setItem('demoi_eu', '{"v":1,"tel":"<b>1</b>","nome":"<img src=x>"}'));
        await page.goto(HOST); await page.waitForSelector('#tel', { state: 'visible' });
        if (await page.isVisible('#euBox')) throw new Error('aceitou um número inválido');
        await page.evaluate(() => localStorage.setItem('demoi_eu', '{quebrado'));
        await page.goto(HOST); await page.waitForSelector('#tel', { state: 'visible' });
        if (await page.isVisible('#euBox')) throw new Error('aceitou um registro quebrado');
      });
      await passo('lembrar: assinante continua com o nome completo (o banco devolve só o primeiro nome)', async () => {
        const r = await adm('assinante_salvar', { novo: true, nome: 'Bruno Assinante Silva', telefone: T4, plano_id: PLANO2,
          cobranca: 'manual', forma_pagamento: 'pix', dia_vencimento: +D3.slice(8, 10), desde: D3 });
        if (!r || !r.ok) throw new Error('assinante de teste: ' + JSON.stringify(r));
        await page.evaluate(t => localStorage.setItem('demoi_eu', JSON.stringify({ v: 1, tel: t, nome: 'Bruno Assinante Silva', t: Date.now() })), T4);
        await page.goto(HOST); await page.waitForSelector('#euBox', { state: 'visible' });
        if (await page.textContent('#euTitulo') !== 'Olá, Bruno!') throw new Error('título: ' + await page.textContent('#euTitulo'));
        await continuar(); await naTela('scrServico');
        if (!/Clube/.test(await page.textContent('#saud'))) throw new Error('não reconheceu o assinante');
        const eu = await lsEu(); if (!eu || eu.tel !== T4 || eu.nome !== 'Bruno Assinante Silva') throw new Error(JSON.stringify(eu));
      });
      await passo('aviso de vaga: o link do aviso já abre o profissional e o dia da vaga', async () => {
        if (!DV) throw new Error('sem dia livre para o Davi');
        await page.evaluate(() => localStorage.removeItem('demoi_eu'));
        await page.goto(HOST + '?vaga=' + DV + '&prof=' + DAVI); await page.waitForSelector('#tel', { state: 'visible' });
        if (/[?&](vaga|prof)=/.test(page.url())) throw new Error('o endereço ficou com o aviso: ' + page.url());
        await page.fill('#tel', T3); await continuar(); await naTela('scrServico');
        const nota = await page.textContent('#saud'); if (!/horário livre/.test(nota)) throw new Error('sem o aviso da vaga: ' + nota);
        await page.click(`#servLista .card[data-id="${CORTE}"]`); await continuar(); await naTela('scrBarbeiro');
        const sel = await page.$$eval('#barbLista .barber.sel', e => e.map(x => x.dataset.id)); if (sel.length !== 1 || sel[0] !== DAVI) throw new Error('profissional: ' + JSON.stringify(sel));
        await continuar(); await naTela('scrHorario');
        const d = await page.$eval('#dias .dia.sel', e => e.dataset.d); if (d !== DV) throw new Error('dia ' + d + ' (esperado ' + DV + ')');
        await page.waitForSelector('#horarios .hr', { timeout: 12000 });
        // de volta ao início (número já lembrado), a vaga não fica grudada no próximo agendamento
        await page.goto(HOST); await page.waitForSelector('#euBox', { state: 'visible' }); await continuar(); await naTela('scrServico');
        if (/horário livre/.test(await page.textContent('#saud'))) throw new Error('o aviso da vaga continuou');
        // endereço inventado é ignorado
        await page.goto(HOST + '?vaga=2020-01-01&prof=x'); await page.waitForSelector('#euBox', { state: 'visible' }); await continuar(); await naTela('scrServico');
        if (/horário livre/.test(await page.textContent('#saud'))) throw new Error('aceitou vaga no passado');
      });
      await passo('aviso de vaga: o link com horário e serviço já abre o serviço pedido e o horário marcado', async () => {
        const livres = (await m.rpc('ag_horarios_site', { p_barbearia: B, p_barbeiro: DAVI, p_data: DV, p_duracao: DURc, p_avulso: true })).map(h => String(h).slice(0, 5));
        if (livres.length < 2) throw new Error('poucos horários livres no dia da vaga: ' + livres.length);
        const H = livres[1];
        await page.evaluate(() => localStorage.removeItem('demoi_eu'));
        await page.goto(HOST + '?vaga=' + DV + '&prof=' + DAVI + '&hora=' + H + '&serv=' + CORTE); await page.waitForSelector('#tel', { state: 'visible' });
        if (/[?&](vaga|prof|hora|serv)=/.test(page.url())) throw new Error('o endereço ficou com o aviso: ' + page.url());
        await page.fill('#tel', T7); await continuar(); await naTela('scrServico');
        const sel = await page.$$eval('#servLista .card.sel', e => e.map(x => x.dataset.id)); if (sel.length !== 1 || sel[0] !== CORTE) throw new Error('serviço: ' + JSON.stringify(sel));
        const nota = await page.textContent('#saud');
        if (!nota.includes('às ' + H) || !/serviço que você pediu já está escolhido/.test(nota)) throw new Error('aviso: ' + nota);
        if (await page.isDisabled('#btn')) throw new Error('Continuar travado com o serviço já escolhido');
        await continuar(); await naTela('scrBarbeiro'); await continuar(); await naTela('scrHorario');
        await page.waitForSelector('#horarios .hr.sel', { timeout: 12000 });
        const h = await page.$eval('#horarios .hr.sel', e => e.dataset.h); if (h !== H) throw new Error('horário ' + h + ' (esperado ' + H + ')');
        const d = await page.$eval('#dias .dia.sel', e => e.dataset.d); if (d !== DV) throw new Error('dia ' + d + ' (esperado ' + DV + ')');
        if (await page.isDisabled('#btn')) throw new Error('Continuar travado com o horário já marcado');
        await espera(300); await page.screenshot({ path: OUT + 'site-vaga-horario.png' });
        await continuar(); await naTela('scrConfirmar');
        // horário que não está livre: abre o dia sem marcar nada; serviço que não existe: o cliente escolhe (agora com o número lembrado)
        await page.goto(HOST + '?vaga=' + DV + '&prof=' + DAVI + '&hora=03:00&serv=00000000-0000-0000-0000-000000000000');
        await page.waitForSelector('#euBox', { state: 'visible' }); await continuar(); await naTela('scrServico');
        if ((await page.$$('#servLista .card.sel')).length) throw new Error('escolheu um serviço que não existe');
        if (!/Escolha o serviço e a gente já abre esse dia/.test(await page.textContent('#saud'))) throw new Error('aviso: ' + await page.textContent('#saud'));
        await page.click(`#servLista .card[data-id="${CORTE}"]`); await continuar(); await naTela('scrBarbeiro'); await continuar(); await naTela('scrHorario');
        await page.waitForSelector('#horarios .hr', { timeout: 12000 });
        if ((await page.$$('#horarios .hr.sel')).length) throw new Error('marcou um horário sozinho');
        if (!(await page.isDisabled('#btn'))) throw new Error('Continuar liberado sem horário');
        const d2 = await page.$eval('#dias .dia.sel', e => e.dataset.d); if (d2 !== DV) throw new Error('dia ' + d2 + ' (esperado ' + DV + ')');
      });
      await page.close();

      // ---- app do cliente no Android (Chrome)
      const TOK = await (async () => {
        const r = await m.rpc('ag_agendar', { p_barbearia: B, p_barbeiro: DAVI, p_data: DV, p_inicio: HV[HV.length - 1], p_cliente_nome: 'Gabi Avisos',
          p_cliente_telefone: T5, p_servico_id: CORTE, p_adicional_id: null, p_pagamento: null });
        if (!r || !r.ok) throw new Error('agendar: ' + JSON.stringify(r));
        return sessao(T5);
      })();
      const ctxA = await contexto({ ...CEL, userAgent: ANDROID }, true);
      await abrir(ctxA);
      await passo('app: no celular, o início convida a instalar o app e mostra o passo a passo', async () => {
        await page.waitForSelector(CONV + ' .inst', { state: 'visible' });
        const tx = await page.textContent(CONV); if (!/Instale o app da Demôi/i.test(tx) || !/Como instalar/.test(tx)) throw new Error(tx);
        await espera(300); await page.screenshot({ path: OUT + 'site-app-convite.png' });
        await page.click(CONV + ' [data-inst="ok"]'); await page.waitForSelector('#pop:not([hidden])');
        if (await page.textContent('#popT') !== 'Instalar no celular') throw new Error('título: ' + await page.textContent('#popT'));
        if (!/Instalar app/.test(await page.textContent('#popX'))) throw new Error(await page.textContent('#popX'));
        await page.screenshot({ path: OUT + 'site-app-passos-android.png' });
        await page.click('#popB .btn'); await page.waitForSelector('#pop', { state: 'hidden' });
      });
      await passo('app: com o pedido de instalar do Chrome, o botão vira "Instalar" e abre a instalação', async () => {
        await page.evaluate(() => { const e = new Event('beforeinstallprompt', { cancelable: true });
          e.prompt = async () => { window.__instalou = (window.__instalou || 0) + 1; }; e.userChoice = Promise.resolve({ outcome: 'accepted', platform: 'web' });
          window.dispatchEvent(e); });
        await page.waitForFunction(s => { const b = document.querySelector(s + ' [data-inst="ok"]'); return !!b && b.textContent === 'Instalar'; }, CONV);
        await page.click(CONV + ' [data-inst="ok"]');
        await page.waitForSelector(CONV, { state: 'hidden' });
        if (await page.evaluate(() => window.__instalou) !== 1) throw new Error('não abriu a instalação');
      });
      await passo('app: "Agora não" esconde o convite por 14 dias', async () => {
        await page.reload(); await page.waitForSelector(CONV + ' .inst', { state: 'visible' });
        await page.click(CONV + ' [data-inst="nao"]'); await page.waitForSelector(CONV, { state: 'hidden' });
        await page.reload(); await estadoPronto(); await espera(300);
        if (await page.isVisible(CONV)) throw new Error('o convite voltou');
        const t = await page.evaluate(() => +localStorage.getItem('demoi_inst_nao')); if (!(Date.now() - t < 120000)) throw new Error('marca: ' + t);
        await page.evaluate(() => localStorage.setItem('demoi_inst_nao', String(Date.now() - 15 * 864e5)));
        await page.reload(); await page.waitForSelector(CONV + ' .inst', { state: 'visible' });
      });
      await passo('app: em Meus horários, liga os avisos neste celular (com promoções) e o celular entra na lista', async () => {
        await page.evaluate(t => localStorage.setItem('demoi_cli', t), TOK);
        await page.reload(); await page.waitForSelector('#cliEntrada', { state: 'visible' }); await page.click('#cliEntrada'); await naTela('scrCli');
        await temTexto('#cardAvisos', /Receba os avisos no celular/);
        // o cartão de avisos pode aparecer antes de os horários chegarem (e o número ser guardado): espera o número
        await page.waitForFunction(t => { try { const x = JSON.parse(localStorage.getItem('demoi_eu') || 'null'); return !!x && x.tel === t; } catch (e) { return false; } }, T5, { timeout: 10000 }).catch(() => {});
        const eu = await lsEu(); if (!eu || eu.tel !== T5 || eu.nome !== 'Gabi Avisos') throw new Error('Meus horários não lembrou o número: ' + JSON.stringify(eu));
        if (await page.isChecked('#cardAvisos [data-av="querpromo"]')) throw new Error('promoções já vieram marcadas');
        await page.check('#cardAvisos [data-av="querpromo"]');
        await espera(300); await page.screenshot({ path: OUT + 'site-app-avisos.png', fullPage: true });
        await page.click('#cardAvisos [data-av="ativar"]');
        await temTexto('#cardAvisos', /Avisos ligados/);
        const ins = await q('select id, promo, promo_em is not null pe, avisos, aparelho, endpoint, ativo from ag_app_inscricoes where chave = ag_chave($1)', [T5]);
        if (ins.length !== 1 || !ins[0].promo || !ins[0].pe || !ins[0].avisos || !ins[0].ativo || !/^https:\/\/fcm\.googleapis\.com\/fcm\/send\/teste-site-\d+$/.test(ins[0].endpoint)) throw new Error(JSON.stringify(ins));
        if (ins[0].aparelho !== 'Android · Chrome') throw new Error('aparelho: ' + ins[0].aparelho);
        const bv = (await q("select count(*)::int n from ag_app_fila where inscricao_id = $1 and tipo = 'boas_vindas'", [ins[0].id]))[0].n;
        if (bv !== 1) throw new Error(bv + ' aviso(s) de boas-vindas');
        const st = await page.evaluate(() => ({ url: window.__push.url, scope: window.__push.scope, marca: localStorage.getItem('demoi_avisos'), chave: window.__push.chave }));
        if (st.url !== '/sw.js' || st.scope !== '/' || st.marca !== TOK.slice(-12) || st.chave !== VAPID) throw new Error(JSON.stringify(st));
        await espera(300); await page.screenshot({ path: OUT + 'site-app-avisos-ligados.png', fullPage: true });
      });
      await passo('app: tirar "Promoções" salva no banco e continua ligado depois de recarregar', async () => {
        await page.click('#cardAvisos [data-av="abrir"]'); await page.click('#cardAvisos [data-av="promo"]');
        await temTexto('#cardAvisos .av-ok', /Salvo/);
        const r = await q('select promo, promo_em from ag_app_inscricoes where chave = ag_chave($1)', [T5]);
        if (r.length !== 1 || r[0].promo !== false || r[0].promo_em !== null) throw new Error(JSON.stringify(r));
        await page.reload(); await page.click('#cliEntrada'); await naTela('scrCli');
        await temTexto('#cardAvisos', /Avisos ligados/);
        await page.click('#cardAvisos [data-av="abrir"]');
        if (await page.isChecked('#cardAvisos [data-av="promo"]')) throw new Error('promoções voltou marcado');
        if (!(await page.isChecked('#cardAvisos [data-av="avisos"]'))) throw new Error('avisos dos horários desmarcado');
      });
      await passo('app: se o navegador trocar a inscrição, o site refaz sozinho sem perguntar', async () => {
        await page.evaluate(() => { const g = JSON.parse(localStorage.getItem('__push')); g.sub.endpoint = 'https://fcm.googleapis.com/fcm/send/teste-site-trocado'; localStorage.setItem('__push', JSON.stringify(g)); });
        await page.reload();
        let n = 0; for (let i = 0; i < 50 && n !== 1; i++) { n = (await q("select count(*)::int n from ag_app_inscricoes where endpoint like '%/teste-site-trocado' and chave = ag_chave($1) and ativo", [T5]))[0].n; if (n !== 1) await espera(150); }
        if (n !== 1) throw new Error('não refez a inscrição');
      });
      await passo('app: link novo do WhatsApp (outro login do mesmo número): a marca dos avisos acompanha e a inscrição segue sendo refeita sozinha', async () => {
        // as escolhas deste celular (aqui, promoções ligadas) continuam depois do login novo
        await q("update ag_app_inscricoes set promo = true, promo_em = now() where endpoint like '%/teste-site-trocado' and ativo");
        const novo = await sessao(T5);
        await page.evaluate(t => localStorage.setItem('demoi_cli', t), novo);
        await page.reload(); await estadoPronto();
        await page.waitForFunction(mk => localStorage.getItem('demoi_avisos') === mk, novo.slice(-12), { timeout: 10000 });
        await page.evaluate(() => { const g = JSON.parse(localStorage.getItem('__push')); g.sub.endpoint = 'https://fcm.googleapis.com/fcm/send/teste-site-trocado-2'; localStorage.setItem('__push', JSON.stringify(g)); });
        await page.reload();
        let n = 0; for (let i = 0; i < 50 && n !== 1; i++) { n = (await q("select count(*)::int n from ag_app_inscricoes where endpoint like '%/teste-site-trocado-2' and chave = ag_chave($1) and ativo", [T5]))[0].n; if (n !== 1) await espera(150); }
        if (n !== 1) throw new Error('não refez a inscrição com o login novo');
        const esc = (await q("select promo, avisos from ag_app_inscricoes where endpoint like '%/teste-site-trocado-2' and ativo"))[0];
        if (!esc || esc.promo !== true || esc.avisos !== true) throw new Error('perdeu as escolhas do celular: ' + JSON.stringify(esc));
        if ((await q("select count(*)::int n from ag_app_inscricoes where endpoint like '%/teste-site-trocado' and ativo"))[0].n !== 0) throw new Error('o endereço antigo continuou ligado');
        await q("update ag_app_inscricoes set promo = false, promo_em = null where endpoint like '%/teste-site-trocado-2'");
      });
      await passo('app: "Marcar com outro número" não sai de Meus horários nem desliga os avisos', async () => {
        const tok = await page.evaluate(() => localStorage.getItem('demoi_cli'));
        const ep = await page.evaluate(() => window.__push.sub && window.__push.sub.endpoint);
        const u0 = await page.evaluate(() => window.__push.unsubs);
        if (!tok || !ep) throw new Error('sem login ou sem avisos antes do teste');
        await page.goto(HOST); await page.waitForSelector('#euBox', { state: 'visible' });
        if (await page.textContent('#euNum') !== '(35) •••••-0705') throw new Error('número: ' + await page.textContent('#euNum'));
        await page.click('#euTroca'); await page.fill('#tel', T8); await continuar(); await naTela('scrServico');
        await espera(500);
        const ls = await page.evaluate(() => [localStorage.getItem('demoi_cli'), localStorage.getItem('demoi_avisos')]);
        if (ls[0] !== tok || ls[1] !== tok.slice(-12)) throw new Error('mexeu no login ou na marca dos avisos: ' + JSON.stringify([ls[0] === tok, ls[1] === tok.slice(-12)]));
        const eu = await lsEu(); if (!eu || eu.tel !== T5) throw new Error('trocou o número lembrado: ' + JSON.stringify(eu));
        if (await page.evaluate(() => window.__push.unsubs) !== u0) throw new Error('cancelou os avisos no navegador');
        const e = await m.rpc('ag_app_estado', { p_barbearia: B, p_token: tok, p_endpoint: ep });
        if (!e || !e.ok || !e.inscrito || !e.pode) throw new Error('login ou avisos desligados: ' + JSON.stringify({ ok: e && e.ok, inscrito: e && e.inscrito, pode: e && e.pode }));
        // de volta ao início: o número do celular e Meus horários continuam
        await page.goto(HOST); await page.waitForSelector('#cliEntrada', { state: 'visible' });
        if (!(await page.isVisible('#euBox'))) throw new Error('não voltou ao número lembrado');
      });
      await passo('app: "Marcar com outro número" continua depois de abrir Meus horários (o outro número não fica lembrado)', async () => {
        await page.goto(HOST); await page.waitForSelector('#euTroca', { state: 'visible' });
        await page.click('#euTroca'); await page.fill('#tel', T8);
        await page.click('#cliEntrada'); await naTela('scrCli');
        await page.waitForFunction(() => CLI.d && CLI.d.ok, null, { timeout: 10000 });   // Meus horários carregou (do número lembrado)
        if (!(await page.evaluate(() => OUTRO))) throw new Error('abrir Meus horários desfez o "outro número"');
        await page.evaluate(() => go('scrTel')); await page.waitForSelector('#euVolta', { state: 'visible' });
        if (await page.isVisible('#lembrar')) throw new Error('"Lembrar neste celular" apareceu para o outro número');
        if ((await page.inputValue('#tel')).replace(/\D/g, '') !== T8) throw new Error('campo: ' + await page.inputValue('#tel'));
        await continuar(); await naTela('scrServico');
        const eu = await lsEu(); if (!eu || eu.tel !== T5) throw new Error('trocou o número lembrado: ' + JSON.stringify(eu));
        await page.goto(HOST); await page.waitForSelector('#cliEntrada', { state: 'visible' });
      });
      await passo('app: voltar do pagamento feito com outro número não troca o número lembrado', async () => {
        await page.goto(HOST); await page.waitForSelector('#euTroca', { state: 'visible' });
        await page.click('#euTroca'); await page.fill('#tel', T8);
        const v = await page.evaluate(() => { guardarVolta({ tipo: 'cobranca' }); return JSON.parse(sessionStorage.getItem('demoi_pag')); });
        if (!v || v.outro !== true || String(v.tel).replace(/\D/g, '') !== T8) throw new Error('não guardou o outro número: ' + JSON.stringify(v));
        const URLPAG = 'https://pibuakgjfphxlhvcilwv.supabase.co/functions/v1/ag-pagamento';
        const CORSX = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'GET,POST,OPTIONS' };
        const rotaPag = r => r.request().method() === 'OPTIONS' ? r.fulfill({ status: 204, headers: CORSX })
          : r.fulfill({ status: 200, headers: CORSX, contentType: 'application/json', body: JSON.stringify({ ok: true, pago: true, resumo: { tipo: 'cobranca', status: 'pago' } }) });
        await page.route(URLPAG, rotaPag);
        try {
          await page.goto(HOST + '?order_nsu=' + require('crypto').randomUUID() + '&transaction_nsu=TXO');
          await naTela('scrPago');
          if (!(await page.evaluate(() => OUTRO))) throw new Error('na volta do pagamento, esqueceu que era outro número');
          await page.waitForFunction(() => PG.estado === 'pago', null, { timeout: 12000 });
          await page.evaluate(() => depoisDoPagamento());
          await naTela('scrServico', 10000);
          const eu = await lsEu(); if (!eu || eu.tel !== T5) throw new Error('trocou o número lembrado: ' + JSON.stringify(eu));
        } finally { await page.unroute(URLPAG, rotaPag); }
        await page.goto(HOST); await page.waitForSelector('#cliEntrada', { state: 'visible' });
      });
      await passo('app: "Desligar neste celular" tira o celular da lista', async () => {
        await page.click('#cliEntrada'); await naTela('scrCli'); await temTexto('#cardAvisos', /Avisos ligados/);
        const ep = await page.evaluate(() => window.__push.sub && window.__push.sub.endpoint);
        const u0 = await page.evaluate(() => window.__push.unsubs);
        await page.click('#cardAvisos [data-av="abrir"]'); await page.click('#cardAvisos [data-av="desligar"]');
        await temTexto('#cardAvisos .av-ok', /Avisos desligados neste celular/);
        const n = (await q('select count(*)::int n from ag_app_inscricoes where endpoint = $1 and ativo', [ep]))[0].n; if (n !== 0) throw new Error('continuou na lista');
        if (await page.evaluate(() => window.__push.unsubs) !== u0 + 1) throw new Error('não cancelou no navegador');
        if (await page.evaluate(() => localStorage.getItem('demoi_avisos'))) throw new Error('a marca dos avisos ficou');
        await temTexto('#cardAvisos', /Receba os avisos no celular/);
        if (await page.isChecked('#cardAvisos [data-av="querpromo"]')) throw new Error('promoções voltaram marcadas');
      });
      await passo('app: outro login neste celular encontra "promoções" desmarcado', async () => {
        await page.check('#cardAvisos [data-av="querpromo"]');
        const tok = await page.evaluate(() => localStorage.getItem('demoi_cli'));
        const outro = await sessao(T9);
        await page.evaluate(async t => { cliTokenSalvar(t); await appEstado(); }, outro);
        await page.waitForSelector('#cardAvisos [data-av="querpromo"]');
        if (await page.isChecked('#cardAvisos [data-av="querpromo"]')) throw new Error('promoções continuaram marcadas para o outro login');
        await page.evaluate(async t => { cliTokenSalvar(t); await appEstado(); }, tok);
      });
      await passo('app: "Sair deste aparelho" desliga os avisos e esquece o número', async () => {
        await page.click('#cardAvisos [data-av="ativar"]'); await temTexto('#cardAvisos', /Avisos ligados/);
        const ep = await page.evaluate(() => window.__push.sub && window.__push.sub.endpoint); if (!ep) throw new Error('sem inscrição');
        await page.click('#cliSair'); await naTela('scrTel');
        let n = 1; for (let i = 0; i < 50 && n; i++) { n = (await q('select count(*)::int n from ag_app_inscricoes where endpoint = $1 and ativo', [ep]))[0].n; if (n) await espera(150); }
        if (n) throw new Error('o celular continuou na lista');
        const ls = await page.evaluate(() => [localStorage.getItem('demoi_cli'), localStorage.getItem('demoi_eu'), localStorage.getItem('demoi_avisos')]);
        if (ls.some(Boolean)) throw new Error('ficou guardado: ' + JSON.stringify(ls.map(Boolean)));
        if (await page.inputValue('#tel') !== '' || await page.isVisible('#euBox')) throw new Error('o número continuou na tela');
      });
      await passo('app: "Não é você? Sair deste celular" pergunta antes; "Cancelar" não muda nada e confirmar sai de tudo', async () => {
        const tok = await sessao(T5);
        await page.evaluate(t => localStorage.setItem('demoi_cli', t), tok);
        await page.reload(); await page.waitForSelector('#cliEntrada', { state: 'visible' }); await page.click('#cliEntrada'); await naTela('scrCli');
        await temTexto('#cardAvisos', /Receba os avisos no celular/);
        await page.waitForFunction(t => { try { const x = JSON.parse(localStorage.getItem('demoi_eu') || 'null'); return !!x && x.tel === t; } catch (e) { return false; } }, T5, { timeout: 10000 });
        await page.click('#cardAvisos [data-av="ativar"]'); await temTexto('#cardAvisos', /Avisos ligados/);
        const ep = await page.evaluate(() => window.__push.sub && window.__push.sub.endpoint); if (!ep) throw new Error('sem inscrição');
        await page.goto(HOST); await page.waitForSelector('#euSair', { state: 'visible' });
        await page.click('#euSair'); await page.waitForSelector('#pop:not([hidden])');
        if (await page.textContent('#popT') !== 'Sair deste celular?') throw new Error('título: ' + await page.textContent('#popT'));
        const px = await page.textContent('#popX');
        if (!/Meus horários/.test(px) || !/avisos/.test(px) || !/0705/.test(px)) throw new Error('texto: ' + px);
        await espera(300); await page.screenshot({ path: OUT + 'site-sair-celular.png' });
        await page.click('#popB .btn:has-text("Cancelar")'); await page.waitForSelector('#pop', { state: 'hidden' });
        const ls0 = await page.evaluate(() => [localStorage.getItem('demoi_cli'), localStorage.getItem('demoi_eu'), localStorage.getItem('demoi_avisos')]);
        if (!ls0.every(Boolean)) throw new Error('"Cancelar" mexeu em: ' + JSON.stringify(ls0.map(Boolean)));
        if (!(await page.isVisible('#euBox'))) throw new Error('"Cancelar" saiu do número lembrado');
        if ((await q('select count(*)::int n from ag_app_inscricoes where endpoint = $1 and ativo', [ep]))[0].n !== 1) throw new Error('"Cancelar" desligou os avisos');
        await page.click('#euSair'); await page.waitForSelector('#pop:not([hidden])');
        await page.click('#popB .btn:has-text("Sair deste celular")'); await page.waitForSelector('#pop', { state: 'hidden' });
        let n = 1; for (let i = 0; i < 50 && n; i++) { n = (await q('select count(*)::int n from ag_app_inscricoes where endpoint = $1 and ativo', [ep]))[0].n; if (n) await espera(150); }
        if (n) throw new Error('o celular continuou na lista');
        const ls = await page.evaluate(() => [localStorage.getItem('demoi_cli'), localStorage.getItem('demoi_eu'), localStorage.getItem('demoi_avisos')]);
        if (ls.some(Boolean)) throw new Error('ficou guardado: ' + JSON.stringify(ls.map(Boolean)));
        if (await page.inputValue('#tel') !== '' || await page.isVisible('#euBox')) throw new Error('o número continuou na tela');
        await page.waitForFunction(() => document.activeElement && document.activeElement.id === 'tel');
        const e = await m.rpc('ag_app_estado', { p_barbearia: B, p_token: tok, p_endpoint: null });
        if (!e || !e.ok || e.pode) throw new Error('o login continuou valendo depois de sair');
      });
      await passo('app: "Não é você?" com o login vencido e os avisos ligados neste celular pergunta antes e fala dos avisos', async () => {
        await page.evaluate(t => localStorage.setItem('demoi_cli', t), await sessao(T5));
        await page.reload(); await page.waitForSelector('#cliEntrada', { state: 'visible' }); await page.click('#cliEntrada'); await naTela('scrCli');
        await temTexto('#cardAvisos', /Receba os avisos no celular/);
        await page.waitForFunction(t => { try { const x = JSON.parse(localStorage.getItem('demoi_eu') || 'null'); return !!x && x.tel === t; } catch (e) { return false; } }, T5, { timeout: 10000 });
        await page.click('#cardAvisos [data-av="ativar"]'); await temTexto('#cardAvisos', /Avisos ligados/);
        const ep = await page.evaluate(() => window.__push.sub && window.__push.sub.endpoint); if (!ep) throw new Error('sem inscrição');
        await page.evaluate(() => localStorage.removeItem('demoi_cli'));   // o login venceu (o site apaga quando o banco diz "sessão")
        await page.goto(HOST); await page.waitForSelector('#euSair', { state: 'visible' }); await estadoPronto();
        await page.click('#euSair'); await page.waitForSelector('#pop:not([hidden])', { timeout: 5000 })
          .catch(() => { throw new Error('saiu sem perguntar, com os avisos ligados neste celular'); });
        const px = await page.textContent('#popX');
        if (!/avisos/.test(px) || /Meus horários/.test(px)) throw new Error('texto: ' + px);
        await page.click('#popB .btn:has-text("Cancelar")'); await page.waitForSelector('#pop', { state: 'hidden' });
        if ((await q('select count(*)::int n from ag_app_inscricoes where endpoint = $1 and ativo', [ep]))[0].n !== 1) throw new Error('"Cancelar" desligou os avisos');
        // outro número entra em Meus horários neste celular: o site sabe que os avisos daqui são de outro número
        await page.evaluate(t => localStorage.setItem('demoi_cli', t), await sessao(T9));
        await page.goto(HOST); await page.waitForSelector('#euSair', { state: 'visible' });
        await page.waitForFunction(() => APP.estado && APP.estado.outro === true, null, { timeout: 10000 });
        await page.click('#euSair'); await page.waitForSelector('#pop:not([hidden])');
        const px2 = await page.textContent('#popX');
        if (!/Meus horários/.test(px2) || !/outro número/.test(px2)) throw new Error('texto: ' + px2);
        await page.click('#popB .btn:has-text("Cancelar")'); await page.waitForSelector('#pop', { state: 'hidden' });
        await page.click('#cliEntrada'); await naTela('scrCli');
        await temTexto('#cardAvisos', /recebe hoje os avisos de outro número/);
        await espera(500);
        const dono = (await q('select chave = ag_chave($2) ok from ag_app_inscricoes where endpoint = $1 and ativo', [ep, T5]))[0];
        if (!dono || dono.ok !== true) throw new Error('mexeu nos avisos do outro número');
        // confirmando, este celular sai de tudo (os avisos daqui param, como a pergunta disse)
        await page.goto(HOST); await page.waitForSelector('#euSair', { state: 'visible' }); await estadoPronto();
        await page.click('#euSair'); await page.waitForSelector('#pop:not([hidden])');
        await page.click('#popB .btn:has-text("Sair deste celular")'); await page.waitForSelector('#pop', { state: 'hidden' });
        let n = 1; for (let i = 0; i < 50 && n; i++) { n = (await q('select count(*)::int n from ag_app_inscricoes where endpoint = $1 and ativo', [ep]))[0].n; if (n) await espera(150); }
        if (n) throw new Error('o celular continuou na lista');
        const ls = await page.evaluate(() => [localStorage.getItem('demoi_cli'), localStorage.getItem('demoi_eu'), localStorage.getItem('demoi_avisos')]);
        if (ls.some(Boolean)) throw new Error('ficou guardado: ' + JSON.stringify(ls.map(Boolean)));
      });
      await passo('app: tocar num aviso com o site aberto leva à tela do aviso (só do próprio site)', async () => {
        await page.evaluate(t => localStorage.setItem('demoi_cli', t), await sessao(T5));
        await page.reload(); await page.waitForSelector('#cliEntrada', { state: 'visible' }); await estadoPronto();
        await page.evaluate(() => { window.__push.msg({ data: { tipo: 'aviso', url: 'https://outro.example/' } });
          window.__push.msg({ data: { tipo: 'aviso', url: '//outro.example/x' } }); window.__push.msg({ data: { tipo: 'aviso', url: '/' } }); });
        await espera(600);
        if (await tela() !== 'scrTel' || page.url() !== HOST) throw new Error('foi para ' + page.url());
        await page.evaluate(() => window.__push.msg({ data: { tipo: 'aviso', url: '/?horarios=1' } }));
        await naTela('scrCli', 12000);
        await page.waitForFunction(() => !/horarios=/.test(location.search));
      });
      await passo('app: desligado no painel, ou sem convite, o site não convida', async () => {
        try {
          for (const [modo, conv] of [['desligado', true], ['todos', false], ['teste', true]]) {
            await q('update ag_app_config set modo = $2, convite_instalar = $3 where barbearia_id = $1', [B, modo, conv]);
            await page.evaluate(() => localStorage.removeItem('demoi_cli'));
            await page.goto(HOST); await page.waitForSelector('#btn', { state: 'visible' }); await estadoPronto(); await espera(300);
            if (await page.isVisible(CONV)) throw new Error('convidou com modo=' + modo + ' convite=' + conv);
          }
        } finally { await q("update ag_app_config set modo = 'todos', convite_instalar = true where barbearia_id = $1", [B]); }
      });
      await page.close();

      // ---- iPhone (Safari): avisos só com o app na Tela de Início
      const ctxI = await contexto({ ...CEL, userAgent: IPHONE });
      await abrir(ctxI);
      await passo('app: no iPhone, ensina a instalar pelo Compartilhar do Safari', async () => {
        await page.waitForSelector(CONV + ' .inst', { state: 'visible' });
        await page.click(CONV + ' [data-inst="ok"]'); await page.waitForSelector('#pop:not([hidden])');
        if (await page.textContent('#popT') !== 'Instalar no iPhone') throw new Error('título: ' + await page.textContent('#popT'));
        const px = await page.textContent('#popX'); if (!/Compartilhar/.test(px) || !/Adicionar à Tela de Início/.test(px)) throw new Error(px);
        await page.screenshot({ path: OUT + 'site-app-passos-iphone.png' });
        await page.click('#popB .btn'); await page.waitForSelector('#pop', { state: 'hidden' });
      });
      await passo('app: no iPhone, Meus horários explica que os avisos chegam pelo app (um convite só)', async () => {
        await page.evaluate(t => localStorage.setItem('demoi_cli', t), await sessao(T6));
        await page.reload(); await page.click('#cliEntrada'); await naTela('scrCli');
        await page.waitForSelector('#cardAvisos [data-av="instalar"]');
        if (await page.isVisible('.app-inst[data-lugar="cli"]')) throw new Error('dois convites na mesma tela');
        await page.click('#cardAvisos [data-av="instalar"]'); await page.waitForSelector('#pop:not([hidden])');
        if (!/Ativar avisos/.test(await page.textContent('#popX'))) throw new Error(await page.textContent('#popX'));
        await page.click('#popB .btn'); await page.waitForSelector('#pop', { state: 'hidden' });
      });
      await page.close();

      // ---- aberto pelo ícone (app instalado)
      const ctxS = await contexto({ ...CEL, userAgent: ANDROID }, true);
      await ctxS.addInitScript(() => { const mm = window.matchMedia.bind(window);
        window.matchMedia = q => /display-mode:\s*standalone/.test(q) ? { matches: true, media: q, onchange: null, addListener() {}, removeListener() {},
          addEventListener() {}, removeEventListener() {}, dispatchEvent() { return false; } } : mm(q); });
      await abrir(ctxS);
      await passo('app: aberto pelo ícone, o convite vira "Ative os avisos" e leva a Meus horários', async () => {
        await page.goto(HOST + '?origem=app');
        await page.waitForSelector(CONV + ' .inst', { state: 'visible' });
        if (/origem=/.test(page.url())) throw new Error('o endereço ficou com ?origem: ' + page.url());
        if (!/Ative os avisos/i.test(await page.textContent(CONV))) throw new Error(await page.textContent(CONV));
        await page.click(CONV + ' [data-inst="avisos"]'); await naTela('scrCliEntrar');
      });
      await page.close();

      // ---- dentro do Instagram: não instala nem recebe avisos
      const ctxG = await contexto({ ...CEL, userAgent: INSTA, permissions: ['clipboard-read', 'clipboard-write'] });
      await abrir(ctxG);
      await passo('app: dentro do Instagram, ensina a abrir no navegador e copia o link', async () => {
        await page.waitForSelector(CONV + ' .inst', { state: 'visible' });
        const tx = await page.textContent(CONV); if (!/Abra no navegador/.test(tx) || !/Como abrir/.test(tx)) throw new Error(tx);
        await page.click(CONV + ' [data-inst="ok"]'); await page.waitForSelector('#pop:not([hidden])');
        if (await page.textContent('#popT') !== 'Abra no navegador') throw new Error('título: ' + await page.textContent('#popT'));
        await page.click('#popB .btn:has-text("Copiar link")');
        await temTexto(CONV, /Link copiado/);
        const cl = await page.evaluate(() => navigator.clipboard.readText().catch(() => null));
        if (cl !== null && cl !== HOST) throw new Error('copiou ' + cl);
      });
      await passo('app: manifesto e ícones do app estão no site', async () => {
        const mf = await page.evaluate(async () => { const r = await fetch('/manifest.webmanifest'); return { tipo: r.headers.get('content-type'), j: await r.json() }; });
        const j = mf.j;
        if (!/manifest\+json/.test(mf.tipo) || j.start_url !== '/?origem=app' || j.display !== 'standalone' || j.scope !== '/' || j.short_name !== 'Demôi') throw new Error(JSON.stringify(mf));
        const tam = j.icons.map(i => i.sizes + ':' + i.purpose).sort().join(','); if (tam !== '192x192:any,512x512:any,512x512:maskable') throw new Error(tam);
        for (const ic of [...j.icons.map(i => i.src), '/midia/badge-72.png']) {
          const t = await page.evaluate(async u => { const r = await fetch(u); return r.ok ? r.headers.get('content-type') : 'erro ' + r.status; }, ic);
          if (t !== 'image/png') throw new Error(ic + ': ' + t);
        }
        if (await page.$eval('link[rel="manifest"]', e => e.getAttribute('href')) !== '/manifest.webmanifest') throw new Error('sem o link do manifesto');
      });
      await page.close();

      // ---------------------------------------------------------------- 035: brinde do app, convite grande e QR code do cartaz
      const B1 = '35999990711', B2 = '35999990712';
      const brindeServ = () => q("update ag_app_config set brinde_ativo = true, brinde_tipo = 'servico', brinde_servico_id = $2, brinde_valor = 0, brinde_validade_dias = 30, convite_grande = true, brinde_no_agendamento = false where barbearia_id = $1", [B, SOBR]);
      const popAberto = () => page.waitForSelector('#pop:not([hidden])', { state: 'visible' });
      const popFechado = () => page.waitForSelector('#pop', { state: 'hidden' });
      const comoApp = () => { const mm = window.matchMedia.bind(window);
        window.matchMedia = q => /display-mode:\s*standalone/.test(q) ? { matches: true, media: q, onchange: null, addListener() {}, removeListener() {},
          addEventListener() {}, removeEventListener() {}, dispatchEvent() { return false; } } : mm(q); };
      await brindeServ();
      const ctxB = await contexto({ ...CEL, userAgent: ANDROID }, true);
      await abrir(ctxB);
      await passo('brinde: o convite do início oferece o brinde de quem instala', async () => {
        await page.waitForSelector(CONV + ' .inst', { state: 'visible' });
        const tx = await page.textContent(CONV); if (!/Instale o app e ganhe/i.test(tx) || !/Sobrancelha grátis/.test(tx)) throw new Error(tx);
        await espera(300); await page.screenshot({ path: OUT + 'site-brinde-convite.png' });
      });
      await passo('brinde: depois de marcar, abre o convite grande com o horário e o brinde; "Agora não" fecha e guarda', async () => {
        await page.fill('#tel', B1); await continuar(); await naTela('scrServico');
        await page.click(`#servLista .card[data-id="${CORTE}"]`); await continuar(); await naTela('scrBarbeiro');
        await page.click(`#barbLista .barber[data-id="${DAVI}"]`); await continuar(); await naTela('scrHorario');
        await page.waitForSelector('#horarios .hr', { timeout: 12000 }); await page.click('#horarios .hr'); await continuar(); await naTela('scrConfirmar');
        await page.fill('#nome', 'Bia Brinde'); await continuar(); await naTela('scrSucesso');
        await popAberto();
        if (await page.textContent('#popT') !== 'Quer o lembrete no celular?') throw new Error('título: ' + await page.textContent('#popT'));
        const tx = await page.textContent('#popX');
        if (!/Seu horário: .+ às \d\d:\d\d/.test(tx) || !/Instale o app, ative os avisos e ganhe Sobrancelha grátis/.test(tx) || !/Aviso na hora quando abrir vaga/.test(tx)) throw new Error(tx);
        if (!(await page.$('#popI.icapp img'))) throw new Error('sem o ícone do app');
        const alt = await page.$eval('#popI', e => Math.round(e.getBoundingClientRect().height)); if (alt !== 74) throw new Error('ícone do convite com ' + alt + 'px de altura');
        if (!(await page.isVisible('#popB .btn'))) throw new Error('os botões do convite ficaram fora da tela');
        const bts = await page.$$eval('#popB .btn', e => e.map(x => x.textContent)); if (bts.join('|') !== 'Ver como instalar|Agora não') throw new Error(bts.join('|'));
        await espera(700); await page.screenshot({ path: OUT + 'site-brinde-convite-grande.png' });
        await page.click('#popB .btn:has-text("Agora não")'); await popFechado();
        const ls = await page.evaluate(() => ({ nao: +localStorage.getItem('demoi_inst_nao'), g: localStorage.getItem('demoi_conv_g') }));
        if (!(Date.now() - ls.nao < 120000) || ls.g !== 'Sobrancelha grátis') throw new Error(JSON.stringify(ls));
        if (await page.isVisible('.app-inst[data-lugar="ok"]')) throw new Error('o convite pequeno continuou depois do "Agora não"');
      });
      await passo('brinde: o convite grande não repete neste celular; com outro brinde aparece de novo e instala pelo botão', async () => {
        const de = await page.evaluate(() => { localStorage.removeItem('demoi_inst_nao'); return conviteGrande('ok'); });
        if (de !== false) throw new Error('abriu de novo');
        await q("update ag_app_config set brinde_tipo = 'valor', brinde_valor = 15 where barbearia_id = $1", [B]);
        await page.reload(); await estadoPronto();
        await page.waitForFunction(() => APP.estado && APP.estado.oferta === 'R$ 15,00 de desconto');
        await page.evaluate(() => { const e = new Event('beforeinstallprompt', { cancelable: true });
          e.prompt = async () => { window.__instalou = (window.__instalou || 0) + 1; }; e.userChoice = Promise.resolve({ outcome: 'accepted', platform: 'web' });
          window.dispatchEvent(e); });
        if (await page.evaluate(() => conviteGrande('ok')) !== true) throw new Error('não abriu com o brinde novo');
        await popAberto();
        if (!/ganhe R\$ 15,00 de desconto/.test(await page.textContent('#popX'))) throw new Error(await page.textContent('#popX'));
        await page.click('#popB .btn:has-text("Instalar o app")');
        await page.waitForFunction(() => document.querySelector('#popT').textContent === 'App instalado' && !document.querySelector('#pop').hidden);
        if (await page.evaluate(() => window.__instalou) !== 1) throw new Error('não abriu a instalação');
        if (!/Meus horários.+Ativar avisos.+para ganhar R\$ 15,00 de desconto/.test(await page.textContent('#popX'))) throw new Error(await page.textContent('#popX'));
        await page.click('#popB .btn'); await popFechado();
      });
      await passo('brinde: convite grande desligado no painel não abre depois de marcar (o do cartaz continua)', async () => {
        await q('update ag_app_config set convite_grande = false where barbearia_id = $1', [B]);
        await page.evaluate(() => { localStorage.removeItem('demoi_conv_g'); localStorage.removeItem('demoi_inst_nao'); });
        await page.reload(); await estadoPronto();
        if (await page.evaluate(() => conviteGrande('ok') || conviteGrande('fila')) !== false) throw new Error('abriu com a chave desligada');
        await q('update ag_app_config set convite_grande = true where barbearia_id = $1', [B]);
        await page.reload(); await estadoPronto();
        if (await page.evaluate(() => conviteGrande('fila')) !== true) throw new Error('não abriu o convite da fila');
        await popAberto();
        if (await page.textContent('#popT') !== 'Saiba primeiro quando abrir vaga') throw new Error('título: ' + await page.textContent('#popT'));
        if (!/avisado na hora/.test(await page.textContent('#popX'))) throw new Error(await page.textContent('#popX'));
        await page.keyboard.press('Escape'); await popFechado();
        if (await page.evaluate(() => localStorage.getItem('demoi_inst_nao'))) throw new Error('fechar sem responder não é "Agora não"');
      });
      await page.close();

      // ---- o caminho inteiro do brinde no Android: liga os avisos no navegador, instala e abre pelo ícone
      await brindeServ();
      const TOKB = await (async () => {
        // o primeiro horário ainda livre do Davi nesse dia (os passos de cima podem ter marcado o primeiro da lista antiga)
        const hl = (await m.rpc('ag_horarios_livres', { p_barbearia: B, p_barbeiro: DAVI, p_data: DV, p_duracao: DURc })).map(h => String(h).slice(0, 5));
        if (!hl.length) throw new Error('sem horário livre do Davi em ' + DV);
        const r = await m.rpc('ag_agendar', { p_barbearia: B, p_barbeiro: DAVI, p_data: DV, p_inicio: hl[0], p_cliente_nome: 'Caio Brinde',
          p_cliente_telefone: B2, p_servico_id: CORTE, p_adicional_id: null, p_pagamento: null });
        if (!r || !r.ok) throw new Error('agendar: ' + JSON.stringify(r));
        return sessao(B2);
      })();
      const brindes = () => q("select b.status, b.texto, b.tipo, (b.expira_em - ag_hoje())::int dias, (select count(*)::int from ag_app_instalacoes i where i.chave = b.chave) inst from ag_app_brindes b where b.chave = ag_chave($1)", [B2]);
      const ctxC = await contexto({ ...CEL, userAgent: ANDROID }, true);
      await abrir(ctxC);
      await passo('brinde: em Meus horários, o cartão dos avisos diz o que falta para ganhar', async () => {
        await page.evaluate(t => localStorage.setItem('demoi_cli', t), TOKB);
        await page.reload(); await page.waitForSelector('#cliEntrada', { state: 'visible' }); await page.click('#cliEntrada'); await naTela('scrCli');
        await temTexto('#cardAvisos .mimo', /Instale o app e ative os avisos para ganhar Sobrancelha grátis/);
        await page.click('#cardAvisos [data-av="ativar"]');
        await temTexto('#cardAvisos', /Avisos ligados/);
        await temTexto('#cardAvisos .mimo', /Falta só instalar o app para ganhar Sobrancelha grátis/);
        if ((await page.textContent('#cardAvisos [data-av="instalar"]')).trim() !== 'Como instalar') throw new Error('sem o botão de instalar');
        await espera(300); await page.screenshot({ path: OUT + 'site-brinde-falta-instalar.png', fullPage: true });
        if ((await brindes()).length) throw new Error('ganhou sem instalar: ' + JSON.stringify(await brindes()));
        if (await page.isVisible('#cliBrinde .mimo')) throw new Error('mostrou brinde que ainda não tem');
        await page.click('#cardAvisos [data-av="instalar"]'); await popAberto();
        if (await page.textContent('#popT') !== 'Instalar no celular') throw new Error('título: ' + await page.textContent('#popT'));
        if ((await page.$$('#popX .pimg svg')).length !== 4) throw new Error('faltou desenho nos passos: ' + (await page.$$('#popX .pimg svg')).length);
        if (!/Ativar avisos para ganhar Sobrancelha grátis/.test(await page.textContent('#popX'))) throw new Error(await page.textContent('#popX'));
        await espera(300); await page.screenshot({ path: OUT + 'site-brinde-passos-android.png' });
        await page.click('#popB .btn'); await popFechado();
      });
      await passo('brinde: instalou pelo navegador (ainda na aba): o cartão manda abrir pelo ícone do app, sem pedir para instalar de novo', async () => {
        await page.evaluate(() => window.dispatchEvent(new Event('appinstalled')));
        await temTexto('#cardAvisos .mimo', /App instalado\. Abra a Demôi pelo ícone do app para ganhar Sobrancelha grátis/);
        if (await page.$('#cardAvisos [data-av="instalar"]')) throw new Error('continuou pedindo para instalar');
        if ((await brindes()).length) throw new Error('ganhou sem abrir pelo app: ' + JSON.stringify(await brindes()));
      });
      await passo('brinde: abriu pelo ícone do app com os avisos ligados: ganha o brinde na hora e ele fica em Meus horários', async () => {
        await page.addInitScript(comoApp);
        await page.goto(HOST + '?origem=app');
        await page.waitForFunction(() => document.querySelector('#popT').textContent === 'Você ganhou um brinde!' && !document.querySelector('#pop').hidden);
        const tx = await page.textContent('#popX');
        if (!/Sobrancelha grátis no seu próximo atendimento/.test(tx) || !/Vale até \d\d\/\d\d/.test(tx)) throw new Error(tx);
        await espera(350); await page.screenshot({ path: OUT + 'site-brinde-ganhou.png' });
        await page.click('#popB .btn'); await popFechado();
        const r = await brindes();
        if (r.length !== 1 || r[0].status !== 'disponivel' || r[0].texto !== 'Sobrancelha grátis' || r[0].dias !== 30 || r[0].inst !== 1) throw new Error(JSON.stringify(r));
        await page.waitForSelector('#euBox', { state: 'visible' });
        if (await page.isVisible(CONV)) throw new Error('continuou convidando quem já instalou e ligou os avisos');
        await page.click('#cliEntrada'); await naTela('scrCli');
        await temTexto('#cliBrinde .mimo', /Seu brinde do app: Sobrancelha grátis\. Vale até \d\d\/\d\d/);
        if (await page.$('#cardAvisos .mimo')) throw new Error('o cartão dos avisos ainda oferece o brinde');
        await espera(300); await page.screenshot({ path: OUT + 'site-brinde-meus-horarios.png', fullPage: true });
      });
      await passo('brinde: abrir de novo não ganha outro nem repete o aviso; desligar o app não esconde o brinde guardado', async () => {
        await page.goto(HOST + '?origem=app'); await estadoPronto();
        await page.waitForFunction(() => APP.brinde && APP.brinde.brinde && APP.brinde.novo === false);
        await espera(400);
        if (!(await page.isHidden('#pop'))) throw new Error('repetiu o aviso: ' + await page.textContent('#popT'));
        const r = await brindes(); if (r.length !== 1 || r[0].inst !== 1) throw new Error(JSON.stringify(r));
        await q("update ag_app_config set modo = 'desligado' where barbearia_id = $1", [B]);
        await page.goto(HOST + '?origem=app'); await page.waitForSelector('#cliEntrada', { state: 'visible' }); await page.click('#cliEntrada'); await naTela('scrCli');
        await temTexto('#cliBrinde .mimo', /Seu brinde do app: Sobrancelha grátis/);
        if ((await page.textContent('#cliApp')).trim()) throw new Error('mostrou o cartão dos avisos com o app desligado');
        await q("update ag_app_config set modo = 'todos' where barbearia_id = $1", [B]);
      });
      await passo('brinde no horário (039): com a chave ligada, o brinde guardado entra no horário já marcado e o app mostra o dia e a hora', async () => {
        await q('update ag_app_config set brinde_no_agendamento = true where barbearia_id = $1', [B]);
        await q('select ag_app_brinde_encaixar($1) n', [B]);
        const r = await q(`select b.status, to_char(a.data, 'DD/MM') dia, to_char(a.inicio, 'HH24:MI') hora,
            (select count(*)::int from ag_agendamento_servicos i where i.agendamento_id = a.id and i.preco = 0 and i.nome like '%(brinde do app)') linha
          from ag_app_brindes b left join ag_agendamentos a on a.id = b.agendamento_id where b.chave = ag_chave($1)`, [B2]);
        if (r.length !== 1 || r[0].status !== 'reservado' || r[0].linha !== 1) throw new Error(JSON.stringify(r));
        await page.goto(HOST + '?origem=app'); await page.waitForSelector('#cliEntrada', { state: 'visible' }); await page.click('#cliEntrada'); await naTela('scrCli');
        await temTexto('#cliBrinde .mimo', new RegExp('Seu brinde do app: Sobrancelha grátis\\. Já está no seu horário de ' + r[0].dia + ' às ' + r[0].hora));
        await espera(300); await page.screenshot({ path: OUT + 'site-brinde-no-horario.png', fullPage: true });
        await q('update ag_app_config set brinde_no_agendamento = false where barbearia_id = $1', [B]);
      });
      await passo('brinde: sair deste aparelho tira o brinde da tela', async () => {
        await page.reload(); await page.click('#cliEntrada'); await naTela('scrCli'); await page.waitForSelector('#cliBrinde .mimo', { state: 'visible' });
        await page.click('#cliSair'); await naTela('scrTel');
        await page.waitForFunction(() => !document.querySelector('#cliBrinde').innerHTML && APP.brinde === null);
      });
      await page.close();

      // ---- QR code do cartaz (/?app=1) no iPhone
      const ctxQ = await contexto({ ...CEL, userAgent: IPHONE });
      await abrir(ctxQ);
      await passo('cartaz: o QR code (/?app=1) abre o convite grande, mesmo depois de "Agora não", e ensina com desenhos', async () => {
        await page.waitForSelector(CONV + ' .inst', { state: 'visible' });
        await page.evaluate(() => { localStorage.setItem('demoi_inst_nao', String(Date.now())); localStorage.setItem('demoi_conv_g', 'Sobrancelha grátis'); });
        await page.goto(HOST + '?app=1'); await popAberto();
        if (/[?&]app=/.test(page.url())) throw new Error('o endereço ficou com ?app: ' + page.url());
        if (await page.textContent('#popT') !== 'Instale o app da Demôi') throw new Error('título: ' + await page.textContent('#popT'));
        if (!/ganhe Sobrancelha grátis/.test(await page.textContent('#popX'))) throw new Error(await page.textContent('#popX'));
        await espera(350); await page.screenshot({ path: OUT + 'site-cartaz-convite.png' });
        await page.click('#popB .btn:has-text("Ver como instalar")');
        await page.waitForFunction(() => document.querySelector('#popT').textContent === 'Instalar no iPhone' && !document.querySelector('#pop').hidden);
        if ((await page.$$('#popX .pimg svg')).length !== 4) throw new Error('faltou desenho nos passos: ' + (await page.$$('#popX .pimg svg')).length);
        const tx = await page.textContent('#popX');
        if (!/Adicionar à Tela de Início/.test(tx) || !/Ativar avisos para ganhar Sobrancelha grátis/.test(tx)) throw new Error(tx);
        const larg = await page.$$eval('#popX .pimg svg', e => e.map(x => Math.round(x.getBoundingClientRect().width)));
        if (larg.some(w => w < 180 || w > 240)) throw new Error('desenhos fora do tamanho: ' + larg.join(','));
        await espera(350); await page.screenshot({ path: OUT + 'site-brinde-passos-iphone.png' });
        await page.click('#popB .btn'); await popFechado();
        if (await page.isVisible(CONV)) throw new Error('o "Agora não" deixou de valer para o convite pequeno');
      });
      await passo('cartaz: com o app desligado, o QR code abre o site normal, sem convite', async () => {
        await q("update ag_app_config set modo = 'desligado' where barbearia_id = $1", [B]);
        await page.goto(HOST + '?app=1'); await estadoPronto(); await espera(900);
        if (!(await page.isHidden('#pop'))) throw new Error('abriu convite com o app desligado');
        if (/[?&]app=/.test(page.url())) throw new Error('o endereço ficou com ?app: ' + page.url());
        await page.waitForSelector('#tel', { state: 'visible' });
        await q("update ag_app_config set modo = 'todos' where barbearia_id = $1", [B]);
      });
      await passo('brinde: sem brinde ligado, os convites voltam ao texto de antes', async () => {
        await q('update ag_app_config set brinde_ativo = false where barbearia_id = $1', [B]);
        await page.evaluate(() => { localStorage.removeItem('demoi_inst_nao'); localStorage.removeItem('demoi_conv_g'); });
        await page.goto(HOST); await page.waitForSelector(CONV + ' .inst', { state: 'visible' });
        const tx = await page.textContent(CONV); if (!/Instale o app da Demôi/i.test(tx) || /ganhe/i.test(tx)) throw new Error(tx);
        if (await page.evaluate(() => conviteGrande('ok')) !== true) throw new Error('não abriu o convite grande sem brinde');
        await popAberto();
        if (await page.$('#popX .mimo')) throw new Error('mostrou brinde desligado');
        if ((await page.evaluate(() => localStorage.getItem('demoi_conv_g'))) !== '-') throw new Error('não guardou que já viu');
        await page.keyboard.press('Escape'); await popFechado();
      });
      await passo('app: com o WhatsApp da barbearia fora do ar (o código de entrada não chega), o convite de instalar continua, sem prometer aviso nem brinde', async () => {
        const limpar = () => page.evaluate(() => { for (const k of ['demoi_inst_nao', 'demoi_conv_g', 'demoi_cli']) localStorage.removeItem(k); });
        await brindeServ();
        await q("update ag_wa_config set status_conexao = 'erro' where barbearia_id = $1", [B]);
        try {
          await limpar();
          await page.goto(HOST); await page.waitForSelector(CONV + ' .inst', { state: 'visible' });
          const info = await page.evaluate(() => ({ area: areaDisponivel(), of: APP.estado.oferta, entrar: !!(CLI.info && CLI.info.entrar) }));
          if (info.area || info.entrar || !info.of) throw new Error('cenário: ' + JSON.stringify(info));
          const tx = await page.textContent(CONV);
          if (!/Instale o app da Demôi/i.test(tx) || /ganhe|avisos/i.test(tx) || !/tela de início/.test(tx)) throw new Error(tx);
          // o passo a passo termina sem mandar entrar em Meus horários
          await page.click(CONV + ' [data-inst="ok"]'); await popAberto();
          const px = await page.textContent('#popX'); if (/Meus horários|Ativar avisos|ganhar/.test(px) || !/Pronto! Abra a Demôi/.test(px)) throw new Error(px);
          await page.click('#popB .btn'); await popFechado();
          // o convite grande de depois de marcar: só instalar
          if (await page.evaluate(() => conviteGrande('ok')) !== true) throw new Error('não abriu o convite grande');
          await popAberto();
          if (await page.textContent('#popT') !== 'Instale o app da Demôi') throw new Error('título: ' + await page.textContent('#popT'));
          const gx = await page.textContent('#popX'); if (/Lembrete|fila de espera|ganhe/.test(gx) || !/tela de início/.test(gx)) throw new Error(gx);
          if (await page.$('#popX .mimo')) throw new Error('prometeu o brinde');
          await espera(300); await page.screenshot({ path: OUT + 'site-app-convite-sem-entrada.png' });
          await page.keyboard.press('Escape'); await popFechado();
          // o WhatsApp voltou: o brinde volta ao convite e o convite grande aparece de novo, agora com o brinde
          await q("update ag_wa_config set status_conexao = 'conectado' where barbearia_id = $1", [B]);
          await page.evaluate(() => localStorage.removeItem('demoi_inst_nao'));
          await page.goto(HOST); await page.waitForSelector(CONV + ' .inst', { state: 'visible' });
          const t2 = await page.textContent(CONV); if (!/Instale o app e ganhe/i.test(t2)) throw new Error(t2);
          if (await page.evaluate(() => conviteGrande('ok')) !== true) throw new Error('o convite grande com o brinde não voltou');
          await popAberto(); if (!(await page.$('#popX .mimo'))) throw new Error('sem o brinde no convite grande');
          await page.keyboard.press('Escape'); await popFechado();
        } finally {
          await q("update ag_wa_config set status_conexao = 'conectado' where barbearia_id = $1", [B]);
          await q('update ag_app_config set brinde_ativo = false where barbearia_id = $1', [B]);
        }
      });
      await page.close();

      // ---------------------------------------------------------------- 037: ativar os avisos sem código, na tela inicial do app
      // O WhatsApp da barbearia fora do ar: ninguém entra em Meus horários. Com "sem código" ligado, o botão fica na
      // tela inicial do app e liga só com o número.
      const SC1 = '35999990713', SC2 = '35999990714', SC3 = '35999990715', SC4 = '35999990716';
      const SC5 = '35999990717', SC6 = '35999990529', SC7 = '35999990718';
      const CARD = '#telApp #cardAvisosTel';
      const insc = tel => q("select i.ativo, i.sem_codigo, i.sessao_id, i.avisos, i.promo, right(i.endpoint, 14) ep from ag_app_inscricoes i where i.barbearia_id = $1 and i.chave = ag_chave($2) order by i.id", [B, tel]);
      await q("update ag_app_config set sem_codigo = true, brinde_ativo = false where barbearia_id = $1", [B]);
      await q("update ag_wa_config set status_conexao = 'erro' where barbearia_id = $1", [B]);
      try {
        const ctxD = await contexto({ ...CEL, userAgent: ANDROID }, true);
        await ctxD.addInitScript(comoApp);
        await abrir(ctxD);
        await passo('sem código: dentro do app, o cartão "Ativar avisos" fica na tela inicial, mesmo com o WhatsApp fora do ar', async () => {
          await estadoPronto();
          await temTexto(CARD, /Receba os avisos/);
          if (await page.isVisible('#cliEntrada')) throw new Error('a entrada de Meus horários apareceu com o WhatsApp fora do ar');
          if (await page.isVisible(CONV)) throw new Error('o convite pequeno apareceu junto com o cartão');
          if (!(await page.isVisible(CARD + ' [data-av="ativar"]'))) throw new Error('sem o botão Ativar avisos');
          if ((await page.textContent(CARD + ' [data-av="ativar"]')).trim() !== 'Ativar') throw new Error('texto do botão: ' + await page.textContent(CARD + ' [data-av="ativar"]'));
          // o botão aparece sem rolar a tela: fica acima da barra do "Continuar"
          const pos = await page.evaluate(sel => ({ b: Math.round(document.querySelector(sel).getBoundingClientRect().bottom),
            f: Math.round(document.querySelector('.foot').getBoundingClientRect().top), y: Math.round(window.scrollY) }), CARD + ' [data-av="ativar"]');
          if (pos.y !== 0 || pos.b > pos.f) throw new Error('o botão ficou escondido: ' + JSON.stringify(pos));
          if (await page.$(CARD + ' [data-av="querpromo"]')) throw new Error('a tela inicial pediu as promoções antes de ligar');
          const e = await page.evaluate(() => ({ d: APP.estado.direto, p: APP.estado.pode, i: APP.estado.inscrito }));
          if (!e.d || !e.p || e.i) throw new Error(JSON.stringify(e));
          await espera(300); await page.screenshot({ path: OUT + 'site-avisos-tela-inicial.png' });
        });
        await passo('sem código: sem número, o botão pede o número; com o número digitado, liga e diz de quem são os avisos', async () => {
          await page.click(CARD + ' [data-av="ativar"]');
          await temTexto(CARD + ' .av-err', /Digite o seu WhatsApp acima/);
          if ((await insc(SC1)).length) throw new Error('ligou sem número');
          await page.fill('#tel', SC1);
          await page.click(CARD + ' [data-av="ativar"]');
          await temTexto(CARD, /Avisos ligados/); await temTexto(CARD, /para o número final 0713/);
          await temTexto(CARD + ' .av-ok', /Pronto! Os avisos vão chegar neste celular/);
          const r = await insc(SC1);
          if (r.length !== 1 || !r[0].ativo || !r[0].sem_codigo || r[0].sessao_id !== null || !r[0].avisos || r[0].promo) throw new Error(JSON.stringify(r));
          if (await page.evaluate(() => localStorage.getItem('demoi_avisos')) !== 'direto:0713') throw new Error('marca dos avisos');
          if (!(await page.isVisible(CARD + ' [data-av="abrir"]')) || await page.$(CARD + ' [data-av="promo"]')) throw new Error('o cartão ligado não ficou numa linha só');
          await espera(300); await page.screenshot({ path: OUT + 'site-avisos-tela-inicial-ligado.png' });
        });
        await passo('sem código: "Ajustar" abre as escolhas, promoções salvam e "Fechar" volta para a linha', async () => {
          await page.click(CARD + ' [data-av="abrir"]');
          await page.waitForSelector(CARD + ' [data-av="promo"]');
          await page.click(CARD + ' [data-av="promo"]'); await temTexto(CARD + ' .av-ok', /Salvo/);
          const r = await insc(SC1); if (!r[0].promo || !r[0].avisos) throw new Error(JSON.stringify(r));
          await page.click(CARD + ' [data-av="fechar"]');
          await page.waitForSelector(CARD + ' [data-av="abrir"]');
          if (await page.$(CARD + ' [data-av="promo"]')) throw new Error('as escolhas continuaram abertas');
        });
        await passo('sem código: ao abrir o app de novo, continua ligado pelo celular, sem pedir número nem código', async () => {
          await page.goto(HOST + '?origem=app'); await estadoPronto();
          await temTexto(CARD, /Avisos ligados/); await temTexto(CARD, /para o número final 0713/);
          if (await page.evaluate(() => !!localStorage.getItem('demoi_eu'))) throw new Error('lembrou o número sem o cliente continuar');
          if ((await insc(SC1)).length !== 1) throw new Error('criou outro celular: ' + JSON.stringify(await insc(SC1)));
        });
        await passo('sem código: outro número passa a ser o lembrado neste celular: o cartão avisa e os avisos passam para ele', async () => {
          await page.fill('#tel', SC2); await continuar(); await naTela('scrServico');
          await page.waitForFunction(() => APP.estado && APP.estado.outro === true);
          await page.goto(HOST + '?origem=app'); await estadoPronto();
          await page.waitForSelector('#euBox', { state: 'visible' });
          await temTexto(CARD, /recebe hoje os avisos de outro número \(final 0713\)/);
          await page.click(CARD + ' [data-av="ativar"]');
          await temTexto(CARD, /Avisos ligados/); await temTexto(CARD, /para o número final 0714/);
          const a = await insc(SC1), b = await insc(SC2);
          if (a.length || b.length !== 1 || !b[0].ativo || !b[0].sem_codigo || b[0].promo) throw new Error(JSON.stringify({ a, b }));
        });
        await passo('sem código: "Desligar neste celular" na tela inicial desliga e o botão de ativar volta', async () => {
          await page.click(CARD + ' [data-av="abrir"]');
          await page.click(CARD + ' [data-av="desligar"]');
          await temTexto(CARD, /Receba os avisos/); await temTexto(CARD + ' .av-ok', /Avisos desligados neste celular/);
          const b = await insc(SC2); if (b.length !== 1 || b[0].ativo) throw new Error(JSON.stringify(b));
          if (await page.evaluate(() => localStorage.getItem('demoi_avisos')) !== null) throw new Error('a marca dos avisos ficou');
        });
        // celular novo: marca um horário e liga pelo convite grande, sem sair da tela
        const ctxE = await contexto({ ...CEL, userAgent: ANDROID }, true);
        await ctxE.addInitScript(comoApp);
        await abrir(ctxE);
        await passo('sem código: depois de marcar, o convite grande liga os avisos direto, sem ir para Meus horários', async () => {
          await estadoPronto();
          await page.fill('#tel', SC3); await continuar(); await naTela('scrServico');
          await page.click(`#servLista .card[data-id="${CORTE}"]`); await continuar(); await naTela('scrBarbeiro');
          await page.click(`#barbLista .barber[data-id="${DAVI}"]`); await continuar(); await naTela('scrHorario');
          await page.waitForSelector('#horarios .hr', { timeout: 12000 }); await page.click('#horarios .hr'); await continuar(); await naTela('scrConfirmar');
          await page.fill('#nome', 'Dino Direto'); await continuar(); await naTela('scrSucesso');
          await popAberto();
          if (await page.textContent('#popT') !== 'Quer o lembrete no celular?') throw new Error('título: ' + await page.textContent('#popT'));
          const bts = await page.$$eval('#popB .btn', e => e.map(x => x.textContent)); if (bts.join('|') !== 'Ativar avisos|Agora não') throw new Error(bts.join('|'));
          await page.click('#popB .btn:has-text("Ativar avisos")');
          await page.waitForFunction(() => document.querySelector('#popT').textContent === 'Avisos ligados' && !document.querySelector('#pop').hidden);
          if (!/Os avisos vão chegar neste celular/.test(await page.textContent('#popX'))) throw new Error(await page.textContent('#popX'));
          await page.click('#popB .btn'); await popFechado();
          if (await page.evaluate(() => document.querySelector('.screen.active').id) !== 'scrSucesso') throw new Error('saiu da tela de sucesso');
          const r = await insc(SC3); if (r.length !== 1 || !r[0].ativo || !r[0].sem_codigo) throw new Error(JSON.stringify(r));
          if (await page.isVisible('.app-inst[data-lugar="ok"]')) throw new Error('o convite continuou depois de ligar');
        });
        // o brinde de quem instala, sem login
        await brindeServ();
        const ctxF = await contexto({ ...CEL, userAgent: ANDROID }, true);
        await ctxF.addInitScript(comoApp);
        await abrir(ctxF);
        await passo('sem código: o brinde aparece no cartão, é ganho ao ativar e fica guardado na tela inicial', async () => {
          await estadoPronto();
          await temTexto(CARD + ' .mimo', /Ative os avisos e ganhe Sobrancelha grátis/);
          await page.fill('#tel', SC4);
          await page.evaluate(() => { window.__push.n = 3700; });   // um brinde por celular: endereço de avisos só deste teste
          await page.click(CARD + ' [data-av="ativar"]');
          await page.waitForFunction(() => document.querySelector('#popT').textContent === 'Você ganhou um brinde!' && !document.querySelector('#pop').hidden);
          const tx = await page.textContent('#popX');
          if (!/Sobrancelha grátis no seu próximo atendimento/.test(tx) || !/fica guardado aqui no app/.test(tx) || /Meus horários/.test(tx)) throw new Error(tx);
          await page.click('#popB .btn'); await popFechado();
          await temTexto('#telBrinde .mimo', /Seu brinde do app: Sobrancelha grátis\. Vale até \d\d\/\d\d/);
          await temTexto(CARD, /Avisos ligados/);
          if (await page.$(CARD + ' .mimo')) throw new Error('o cartão continuou oferecendo o brinde');
          const g = await q("select b.status, b.texto, (select count(*)::int from ag_app_instalacoes i where i.chave = b.chave) inst from ag_app_brindes b where b.chave = ag_chave($1)", [SC4]);
          if (g.length !== 1 || g[0].status !== 'disponivel' || g[0].texto !== 'Sobrancelha grátis' || g[0].inst !== 1) throw new Error(JSON.stringify(g));
          await espera(300); await page.screenshot({ path: OUT + 'site-avisos-tela-inicial-brinde.png' });
          // abrir de novo: o brinde continua na tela inicial e não repete o aviso
          await page.goto(HOST + '?origem=app'); await estadoPronto();
          await temTexto('#telBrinde .mimo', /Seu brinde do app: Sobrancelha grátis/);
          await espera(400); if (await page.isVisible('#pop')) throw new Error('repetiu o aviso do brinde');
        });
        // um login de Meus horários guardado neste celular que o banco não aceita mais não esconde o botão
        await q("update ag_app_config set brinde_ativo = false where barbearia_id = $1", [B]);
        const ctxI = await contexto({ ...CEL, userAgent: ANDROID }, true);
        await ctxI.addInitScript(comoApp);
        await ctxI.addInitScript(() => { try { if (!localStorage.getItem('demoi_cli')) localStorage.setItem('demoi_cli', 'C1.' + 'ab'.repeat(24)); } catch (e) {} });
        await abrir(ctxI);
        await passo('sem código: um login antigo guardado no celular (que não vale mais) não esconde o botão; ativa só com o número', async () => {
          const diag = async onde => { const d = await page.evaluate(() => { const e = Object.assign({}, APP.estado || {}); delete e.publica;
            return { e, tok: !!CLI.token, sem: APP.semSessao, tela, msg: APP.msg, card: (document.querySelector('#telApp') || {}).textContent || '' }; });
            return new Error(onde + ': ' + JSON.stringify(d).slice(0, 700)); };
          await estadoPronto();
          try { await temTexto(CARD, /Receba os avisos/); } catch (x) { throw await diag('cartão'); }
          const e = await page.evaluate(() => ({ t: !!CLI.token, s: APP.semSessao, d: appDireto(), p: APP.estado.pode }));
          if (!e.t || !e.s || !e.d || !e.p) throw new Error(JSON.stringify(e));
          await page.fill('#tel', SC5);
          await page.evaluate(() => { window.__push.n = 3710; });
          await page.click(CARD + ' [data-av="ativar"]');
          try { await temTexto(CARD, /Avisos ligados/); await temTexto(CARD, /para o número final 0717/); } catch (x) { throw await diag('depois de ativar'); }
          const r = await insc(SC5); if (r.length !== 1 || !r[0].ativo || !r[0].sem_codigo || r[0].sessao_id) throw new Error(JSON.stringify(r));
          // a marca deste celular guarda de que número são os avisos (só refaz sozinho para o número lembrado)
          const m = await page.evaluate(() => localStorage.getItem('demoi_avisos')); if (m !== 'direto:0717') throw new Error('marca: ' + m);
        });
        // "Marcar com outro número": o convite depois de marcar liga os avisos do número que marcou, não do lembrado
        const ctxJ = await contexto({ ...CEL, userAgent: ANDROID }, true);
        await ctxJ.addInitScript(comoApp);
        await ctxJ.addInitScript(tel => { try { if (!localStorage.getItem('demoi_eu')) localStorage.setItem('demoi_eu', JSON.stringify({ v: 1, tel, nome: 'Lena Lembrada', t: Date.now() })); } catch (e) {} }, SC6);
        await abrir(ctxJ);
        await passo('sem código: marcando com outro número, o convite depois de marcar liga os avisos do número que marcou', async () => {
          await estadoPronto();
          await page.evaluate(() => { window.__push.n = 3720; });
          await page.waitForSelector('#euTroca', { state: 'visible' });
          await page.click('#euTroca'); await page.fill('#tel', SC7); await continuar(); await naTela('scrServico');
          await page.click(`#servLista .card[data-id="${CORTE}"]`); await continuar(); await naTela('scrBarbeiro');
          await page.click(`#barbLista .barber[data-id="${DAVI}"]`); await continuar(); await naTela('scrHorario');
          await page.waitForSelector('#horarios .hr', { timeout: 12000 }); await page.click('#horarios .hr'); await continuar(); await naTela('scrConfirmar');
          await page.fill('#nome', 'Otto Outro'); await continuar(); await naTela('scrSucesso');
          await popAberto();
          await page.click('#popB .btn:has-text("Ativar avisos")');
          await page.waitForFunction(() => document.querySelector('#popT').textContent === 'Avisos ligados' && !document.querySelector('#pop').hidden);
          await page.click('#popB .btn'); await popFechado();
          const a = await insc(SC7), b = await insc(SC6);
          if (a.length !== 1 || !a[0].ativo || !a[0].sem_codigo) throw new Error('quem marcou: ' + JSON.stringify(a));
          if (b.length) throw new Error('ligou para o número lembrado: ' + JSON.stringify(b));
          const m = await page.evaluate(() => localStorage.getItem('demoi_avisos')); if (m !== 'direto:0718') throw new Error('marca: ' + m);
          // o número lembrado neste celular continua o mesmo
          const eu = await page.evaluate(() => EU.tel); if (eu !== '35999990529') throw new Error('lembrado: ' + eu);
        });
        await brindeServ();
        await passo('sem código: no navegador (fora do app), a tela inicial só convida para instalar; o cartão não aparece', async () => {
          const ctxG = await contexto({ ...CEL, userAgent: ANDROID }, true);
          await abrir(ctxG); await estadoPronto();
          await page.waitForSelector(CONV + ' .inst', { state: 'visible' });
          const t = await page.textContent(CONV); if (!/Instale o app e ganhe/i.test(t) || !/Sobrancelha grátis/.test(t)) throw new Error(t);
          if (await page.$('#telApp #cardAvisosTel')) throw new Error('o cartão dos avisos apareceu fora do app');
        });
        await passo('com a chave desligada no painel, o cartão some da tela inicial e quem ativou sem código para de receber', async () => {
          const r = await q("select ag_adm($1, 'TROQUE-ESTA-SENHA', 'app_salvar', '{\"sem_codigo\":false}') r", [B]);
          if (!r[0].r.ok || r[0].r.config.sem_codigo !== false) throw new Error(JSON.stringify(r[0].r).slice(0, 300));
          const a = await q("select count(*)::int n from ag_app_inscricoes where barbearia_id = $1 and ativo and sem_codigo", [B]);
          if (a[0].n !== 0) throw new Error('celulares sem código ainda ligados: ' + a[0].n);
          const ctxH = await contexto({ ...CEL, userAgent: ANDROID }, true);
          await ctxH.addInitScript(comoApp);
          await abrir(ctxH); await estadoPronto();
          await espera(300);
          if (await page.$('#telApp #cardAvisosTel')) throw new Error('o cartão continuou com a chave desligada');
          const e = await page.evaluate(() => ({ d: !!APP.estado.direto, p: APP.estado.pode }));
          if (e.d || e.p) throw new Error(JSON.stringify(e));
        });
        await page.close();
      } finally {
        await q("update ag_wa_config set status_conexao = 'conectado' where barbearia_id = $1", [B]);
        await q("update ag_app_config set sem_codigo = true where barbearia_id = $1", [B]);
      }
    } finally {
      for (const c of ctxs) { try { await c.close(); } catch (_) {} }
      await q("update ag_app_config set brinde_ativo = false, brinde_tipo = 'servico', brinde_servico_id = null, brinde_valor = 0, convite_grande = true where barbearia_id = $1", [B]);
      await q("update ag_app_config set modo = 'desligado', convite_instalar = true, teste_telefones = '{}', sem_codigo = true where barbearia_id = $1", [B]);
      await q('update ag_push_sistema set vapid_publica = $1 where id = 1', [VAP0 ? VAP0.v : null]);
    }
  }

  await browser.close();
  console.log(R.map(r => r.join(' | ')).join('\n'));
  console.log('\nRESULTADO: ' + R.filter(r => r[0] === 'ok').length + ' ok / ' + R.filter(r => r[0] !== 'ok').length + ' falhas');
  console.log('erros de página: ' + erros.length + (erros.length ? '\n  ' + erros.slice(0, 10).join('\n  ') : ''));
  const rpcErros = m.LOG.filter(x => x.erro);
  console.log('erros no servidor: ' + rpcErros.length + (rpcErros.length ? '\n  ' + JSON.stringify(rpcErros.slice(0, 5)) : ''));
  await m.pool.end();
})().catch(async e => { console.error('ERRO GERAL', e); try { await m.pool.end(); } catch (_) {} process.exit(1); });
