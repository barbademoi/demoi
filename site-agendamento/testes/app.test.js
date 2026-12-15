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
async function continuar(){ await page.waitForFunction(() => !document.querySelector('#btn').disabled, null, { timeout: 8000 }); await page.click('#btn'); }

(async () => {
  const q = async (sql, p) => (await m.pool.query(sql, p)).rows;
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
  const HOJE = (await q("select ag_hoje()::text d"))[0].d, D2 = (await q("select (ag_hoje()+2)::text d"))[0].d;

  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
  async function abrir(){
    page = await ctx.newPage(); page.setDefaultTimeout(8000);
    page.on('pageerror', e => erros.push('pageerror: ' + e.message));
    page.on('console', c => { if (c.type() === 'error' && !/404/.test(c.text())) erros.push('console: ' + c.text()); });
    await m.rotear(page); await m.servir(page, HOST, ARQ); await page.goto(HOST);
  }

  await abrir();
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
    await page.click(`#servLista .card[data-id="${CORTE}"]`); await page.click(`#addLista .card[data-id="${SOBR}"]`);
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
  await passo('avulso: tocar em hoje mostra "sem horários" + fila, sem pular sozinho', async () => {
    await page.click(`#dias .dia[data-d="${HOJE}"]`); await page.waitForSelector('#irFila');
    const sel = await page.$eval('#dias .dia.sel', e => e.dataset.d); if (sel !== HOJE) throw new Error('pulou para ' + sel);
    await page.click(`#dias .dia[data-d="${D2}"]`); await page.waitForSelector('#horarios .hr');
  });
  await passo('avulso: confirma e agenda (R$ 55, 55 min)', async () => {
    await page.click('#horarios .hr'); await continuar(); await naTela('scrConfirmar');
    const tot = await page.textContent('#totalVal'); if (!/55,00/.test(tot)) throw new Error('total ' + tot);
    const res = await page.textContent('#resumo'); if (!/55 min/.test(res)) throw new Error('duração ' + res);
    await page.fill('#nome', 'Cliente Site'); await continuar(); await naTela('scrSucesso');
    const a = await q("select a.origem, a.cliente_nome, (select sum(preco) from ag_agendamento_servicos i where i.agendamento_id=a.id)::text t from ag_agendamentos a where cliente_chave=ag_chave('35999990101')");
    if (a.length !== 1 || a[0].origem !== 'site' || a[0].t !== '55.00') throw new Error(JSON.stringify(a));
  });
  await page.screenshot({ path: OUT+'app-sucesso.png' });
  await page.close();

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
    const n = await q("select count(*)::int n from ag_agendamentos where cliente_chave=ag_chave('35900000002') and status='confirmado'"); if (n[0].n !== 2) throw new Error('n=' + n[0].n);
  });
  await page.close();

  await abrir();
  await passo('fila: sem vaga → pergunta horário, serviço e profissional (e o nome)', async () => {
    await page.fill('#tel', '35999990202'); await continuar(); await naTela('scrServico');
    await page.click(`#servLista .card[data-id="${CORTE}"]`); await continuar(); await naTela('scrBarbeiro');
    await page.click(`#barbLista .barber[data-id="${RANGEL}"]`); await continuar(); await naTela('scrHorario');
    await page.waitForSelector('#irFila', { timeout: 12000 }); await page.click('#irFila'); await naTela('scrFila');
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
    await continuar(); await naTela('scrServico'); await page.click(`#servLista .card[data-id="${CORTE}"]`); await continuar();
    await page.click(`#barbLista .barber[data-id="${RANGEL}"]`); await continuar(); await naTela('scrHorario');
    await page.waitForFunction(() => /Sem horários/.test(document.querySelector('#horWrap').textContent), null, { timeout: 12000 });
    // o site guardou a config antiga (fila ligada): o servidor recusa e o site avisa
    try {
      const temBotao = await page.$('#irFila');
      if (temBotao) { await page.click('#irFila'); await naTela('scrFila'); await page.click('#filaHoras .op[data-h="qualquer"]');
        await page.click('#btn'); await page.waitForFunction(() => /fechada/.test(document.querySelector('#filaErr').textContent), null, { timeout: 5000 }).catch(() => {});
        const t = await page.textContent('#filaErr'); if (!/fechada/.test(t)) throw new Error(t); }
    } finally { await q('update ag_config set fila_ativa=true'); }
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
  await browser.close();
  console.log(R.map(r => r.join(' | ')).join('\n'));
  console.log('\nRESULTADO: ' + R.filter(r => r[0] === 'ok').length + ' ok / ' + R.filter(r => r[0] !== 'ok').length + ' falhas');
  console.log('erros de página: ' + erros.length + (erros.length ? '\n  ' + erros.slice(0, 10).join('\n  ') : ''));
  const rpcErros = m.LOG.filter(x => x.erro);
  console.log('erros no servidor: ' + rpcErros.length + (rpcErros.length ? '\n  ' + JSON.stringify(rpcErros.slice(0, 5)) : ''));
  await m.pool.end();
})().catch(async e => { console.error('ERRO GERAL', e); try { await m.pool.end(); } catch (_) {} process.exit(1); });
