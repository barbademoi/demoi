// Teste de ponta a ponta do painel v2 contra o banco de teste local.
const { chromium } = require('playwright');
const m = require('./mock.js');
const OUT = (process.env.OUT || require('os').tmpdir()) + '/';
const ARQ = require('path').join(__dirname,'..','admin','index.html');
const HOST = 'https://painel.test/';
const PIN = 'TROQUE-ESTA-SENHA';
const R = []; let page, erros = [];
async function passo(nome, fn){
  try{ if(page) await page.$$eval('.toast', els => els.forEach(e => e.remove())).catch(()=>{});
    await fn(); R.push(['ok', nome]); }
  catch(e){ R.push(['FALHA', nome, String(e.message||e).split('\n')[0].slice(0,300)]);
    try{ await page.screenshot({ path: OUT+'falha-'+R.length+'.png' }); }catch(_){}
    try{ for(let i=0;i<4;i++){ if(!(await page.$('.ov'))) break; await page.keyboard.press('Escape'); await new Promise(r=>setTimeout(r,150)); } }catch(_){} }
}
const espera = ms => new Promise(r => setTimeout(r, ms));
async function toast(re, ms=6000){
  const t0 = Date.now();
  while(Date.now()-t0 < ms){
    const hit = await page.$$eval('.toast', (els, src) => { const r = new RegExp(src); const e = els.find(x => r.test(x.textContent)); if(!e) return null; const t = e.textContent; e.remove(); return t; }, re.source);
    if(hit) return hit;
    await espera(100);
  }
  const ts = await page.$$eval('.toast', els => els.map(e => e.textContent));
  throw new Error('toast '+re+' não apareceu. Toasts: '+JSON.stringify(ts)+' | último rpc: '+JSON.stringify(m.LOG.slice(-2)));
}
async function confirma(i=0){ await page.click('.ov:last-of-type [data-i="'+i+'"]'); }
// "Finalizar comanda"; horário de dia que ainda não chegou pergunta antes
async function finaliza(){ await page.click('.ov #cOk'); await page.waitForTimeout(80); if (await page.$('.ov:last-of-type .sh h2:has-text("Finalizar antes do dia")')) await confirma(0); }
async function setData(sel, v){ await page.$eval(sel, (el, v) => { el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); }, v); }
async function semModal(){ await page.waitForFunction(() => !document.querySelector('.ov'), null, { timeout: 5000 }); }

(async () => {
  const q = async (sql, p) => (await m.pool.query(sql, p)).rows;
  { const { criarHandler } = await import('../supabase/functions/ag-foto/logica.ts');   // fotos dos serviços (030)
    m.funcao('ag-foto', criarHandler({ rpc: (fn, args) => m.rpcComo('service_role', fn, args), log: () => {} })); }
  const id = async (t, nome) => (await q(`select id from ${t} where nome=$1`, [nome]))[0].id;
  const DAVI = await id('ag_barbeiros','Davi'), CAIQUE = await id('ag_barbeiros','Caique');
  const CORTE = await id('ag_servicos','Corte de cabelo'), SOBR = await id('ag_servicos','Sobrancelha'), CABCLUBE = await id('ag_servicos','Cabelo Clube');
  const BARBA = await id('ag_servicos','Barba'), PEZ = await id('ag_servicos','Pezinho / acabamento');
  const BARBACLUBE = await id('ag_servicos','Barba Clube');
  // próxima quarta-feira depois de hoje (Davi e Caique trabalham 08:30–19:00 na quarta)
  const DIA = (() => { const h = new Date(new Date().toLocaleString('en-US', { timeZone: 'America/Sao_Paulo' })); const d = new Date(h); d.setDate(h.getDate() + (((3 - h.getDay()) + 7) % 7 || 7)); return d.toLocaleDateString('sv-SE'); })();
  const QUINTA = (() => { const d = new Date(DIA + 'T12:00:00'); d.setDate(d.getDate() + 1); return d.toLocaleDateString('sv-SE'); })();
  const SEXTA = (() => { const d = new Date(DIA + 'T12:00:00'); d.setDate(d.getDate() + 2); return d.toLocaleDateString('sv-SE'); })();   // só os testes de editar a comanda usam
  const DIA_BR = DIA.split('-').reverse().join('/');
  const HOJE = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
  // 1ª cobrança no dia 10 do mês passado: garante ao menos uma mensalidade vencida
  const DESDE = (() => { const d = new Date(HOJE + 'T12:00:00'); d.setDate(1); d.setMonth(d.getMonth() - 1); return d.toLocaleDateString('sv-SE').slice(0, 8) + '10'; })();
  const BARBEARIA = (await q('select barbearia_id from ag_config limit 1'))[0].barbearia_id;
  // a coluna de um profissional na agenda (pelo nome no topo da coluna)
  const coluna = nome => page.evaluateHandle(n => [...document.querySelectorAll('#agCols .colb')].find(c => c.querySelector('.cn') && c.querySelector('.cn').textContent.trim() === n), nome);
  // pede os avisos agora (sem esperar os 20 s do painel); repete se uma busca já estava em andamento
  async function buscarAvisos(cond){
    for (let i = 0; i < 15; i++){ await page.evaluate(() => ntBuscar()); await espera(150); if (await page.evaluate(cond)) return; await espera(250); }
    throw new Error('os avisos não chegaram');
  }

  const browser = await chromium.launch();
  for (const vp of (process.env.SO_PUSH ? [] : [{ nome: 'desktop', width: 1280, height: 900 }, { nome: 'celular', width: 390, height: 844 }])) {
    const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: +(process.env.DPR || 1), hasTouch: vp.nome === 'celular' });
    page = await ctx.newPage();
    page.setDefaultTimeout(8000);
    page.on('pageerror', e => erros.push(vp.nome + ' pageerror: ' + e.message));
    page.on('console', c => { if (c.type() === 'error') erros.push(vp.nome + ' console: ' + c.text()); });
    page.on('dialog', d => d.dismiss());
    await m.rotear(page); await m.servir(page, HOST, ARQ);
    await page.goto(HOST);

    if (vp.nome === 'desktop') {
      await passo('login: senha errada mostra erro', async () => {
        await page.fill('#pin', 'errada123'); await page.click('#btnEntrar');
        await page.waitForFunction(() => document.querySelector('#loginErr').textContent.length > 3);
        const t = await page.textContent('#loginErr'); if (!/incorreta/i.test(t)) throw new Error(t);
      });
      await q("delete from ag_admin_falhas");
    }
    await passo(vp.nome + ': login e agenda abre', async () => {
      await page.fill('#pin', PIN); await page.click('#btnEntrar');
      await page.waitForSelector('#app:not([hidden]) .dbar', { timeout: 8000 });
      await page.waitForSelector('#agCols .colb, #agCols .empty', { timeout: 8000 });
    });

    if (vp.nome === 'desktop') {
      await passo('agenda e caixa: clicar na data abre o calendário no computador', async () => {
        // No Chrome do computador o calendário só abre pelo showPicker(); aqui só anotamos as chamadas.
        await page.evaluate(() => { window.__cal = []; HTMLInputElement.prototype.showPicker = function(){ window.__cal.push(this.id); }; });
        const sub = await page.textContent('.dlab small'); if (!/escolher a data/.test(sub)) throw new Error('subtítulo: ' + sub);
        await page.click('#dPick');
        await page.goto(HOST + '#caixa'); await page.waitForSelector('#xD'); await page.click('#xD');
        await page.goto(HOST + '#agenda'); await page.waitForSelector('#agCols .colb, #agCols .empty');
        const cal = await page.evaluate(() => window.__cal);
        if (cal.join() !== 'dPick,xD') throw new Error('calendário aberto em: ' + JSON.stringify(cal));
      });
      await passo('agenda: vai para a próxima quarta e mostra 8 colunas', async () => {
        await setData('#dPick', DIA);
        await page.waitForSelector(`.slot[data-b="${DAVI}"][data-livre="10:00"]`, { timeout: 6000 });
        const n = await page.$$eval('#agCols .colb', e => e.length); if (n !== 8) throw new Error('colunas=' + n);
        const intervalo = await page.$$eval('.gap', e => e.length); if (intervalo < 1) throw new Error('sem linha de intervalo');
      });
      await passo('agendar pelo horário livre (corte + sobrancelha)', async () => {
        await page.click(`.slot[data-b="${DAVI}"][data-livre="10:00"]`);
        await page.fill('#fTel', '35999990001'); await espera(500);
        await page.fill('#fNome', 'Teste Ponta');
        await page.check(`#fServs input[data-s="${CORTE}"]`); await page.check(`#fServs input[data-s="${SOBR}"]`);
        const fim = await page.textContent('#fFim'); if (fim.trim() !== '10:55') throw new Error('fim=' + fim);
        const tot = await page.textContent('#fTot'); if (!/50,00/.test(tot)) throw new Error('total=' + tot);
        await page.click('#fOk'); await toast(/Agendado/); await semModal();
        await page.waitForSelector('.ev.conf', { timeout: 5000 });
        const bg = await page.$eval('#agCols .ev.conf', e => getComputedStyle(e).backgroundColor); if (bg !== 'rgb(0, 87, 255)') throw new Error('agendado deveria ser azul sólido: ' + bg);
      });
      await passo('choque de horário bloqueia segundo agendamento', async () => {
        await page.click('#fabAg');
        await page.selectOption('#fBarb', DAVI); await page.fill('#fData', DIA); await page.fill('#fHora', '10:30');
        await page.fill('#fTel', '35999990002'); await page.fill('#fNome', 'Outro Cliente');
        await page.check(`#fServs input[data-s="${CORTE}"]`); await page.click('#fOk');
        await page.waitForFunction(() => document.querySelector('#fErr').textContent.length > 3);
        const t = await page.textContent('#fErr'); if (!/choca/.test(t)) throw new Error(t);
        await page.click('.ov [data-x]'); await semModal();
      });
      await passo('finalizar atendimento (Pix R$ 50) e ver a comanda concluída', async () => {
        await page.click('.ev.conf');
        const tot = await page.textContent('#cTot'); if (!/50,00/.test(tot)) throw new Error('total=' + tot);
        const f = await page.textContent('#cFalta'); if (!/confere/.test(f)) throw new Error('falta=' + f);
        await finaliza(); await toast(/finalizado/); await semModal();
        await page.waitForSelector('.ev.concl');
        const bg = await page.$eval('#agCols .ev.concl', e => getComputedStyle(e).backgroundColor); if (bg !== 'rgb(0, 132, 58)') throw new Error('finalizado deveria ser verde sólido: ' + bg);
        await page.click('.ev.concl');
        const txt = await page.textContent('.ov .sheet'); if (!/Concluído/.test(txt) || !/Corte de cabelo/.test(txt) || !/Pix/.test(txt)) throw new Error('detalhe sem o serviço e o pix');
      });
      await passo('desfazer registro volta para agendado', async () => {
        await page.click('[data-a="desf"]'); await confirma(0); await toast(/desfeito/); await semModal();
        await page.waitForSelector('.ev.conf');
        const pg = await q('select count(*)::int n from ag_pagamentos'); if (pg[0].n !== 0) throw new Error('pagamentos=' + pg[0].n);
      });
      await passo('faltou: some da agenda, conta na ficha e "Desfazer" volta', async () => {
        await page.click('.ev.conf'); await page.click('[data-a="falta"]');
        const t = await page.textContent('.ov:last-of-type .sheet'); if (!/Sai da agenda/.test(t)) throw new Error('confirmação: ' + t);
        await confirma(0); await semModal();
        await page.waitForSelector('.toast.tdesf:has-text("Marcado como falta")');
        await page.waitForFunction(() => !document.querySelector('#agCols .ev.conf'), null, { timeout: 5000 });
        if (await page.$('#agCols .ev.falta')) throw new Error('falta continua na tela');
        const r = await page.textContent('#resumo'); if (!/1\s*falta(?!s)/i.test(r)) throw new Error('resumo: ' + r);
        const g = await q("select status, cliente_chave ch from ag_agendamentos where cliente_nome='Teste Ponta'"); if (g[0].status !== 'nao_compareceu') throw new Error(JSON.stringify(g[0]));
        const f = await page.evaluate(ch => adm('cliente', { chave: ch }), g[0].ch); if (!f.ok || f.contagem.faltas !== 1) throw new Error('ficha: ' + JSON.stringify(f.contagem));
        // o horário fica livre para outro cliente
        await page.waitForSelector(`.slot[data-b="${DAVI}"][data-livre="10:00"]`);
        await page.click('.toast.tdesf button'); await toast(/Voltou para agendado/); await page.waitForSelector('#agCols .ev.conf');
        const g2 = await q("select status from ag_agendamentos where cliente_nome='Teste Ponta'"); if (g2[0].status !== 'confirmado') throw new Error(JSON.stringify(g2[0]));
      });
      await passo('cancelar: barbearia cancelou e "Desfazer" volta o horário', async () => {
        await page.click('.ev.conf'); await page.click('[data-a="canc"]');
        const t = await page.textContent('.ov:last-of-type .sheet'); if (!/Cliente desmarcou/.test(t) || !/Barbearia cancelou/.test(t)) throw new Error('sem as duas opções: ' + t);
        await confirma(1); await semModal();
        await page.waitForSelector('.toast.tdesf:has-text("Horário cancelado")');
        if (await page.$('.ev.conf')) throw new Error('cancelado ainda aparece');
        const g = await q("select status, cancelado_por, cancelado_em from ag_agendamentos where cliente_nome='Teste Ponta'");
        if (g[0].status !== 'cancelado' || g[0].cancelado_por !== 'barbearia' || !g[0].cancelado_em) throw new Error(JSON.stringify(g[0]));
        await page.click('.toast.tdesf button'); await toast(/Voltou para agendado/); await page.waitForSelector('.ev.conf');
        const g2 = await q("select status, cancelado_por, cancelado_em from ag_agendamentos where cliente_nome='Teste Ponta'");
        if (g2[0].status !== 'confirmado' || g2[0].cancelado_por !== null || g2[0].cancelado_em !== null) throw new Error(JSON.stringify(g2[0]));
      });
      await passo('cancelar: cliente desmarcou some da agenda (sem botão de mostrar)', async () => {
        await page.click('.ev.conf'); await page.click('[data-a="canc"]'); await confirma(0); await semModal();
        await page.waitForSelector('.toast.tdesf:has-text("Horário cancelado")');
        await page.waitForFunction(() => !document.querySelector('#agCols .ev.conf'), null, { timeout: 5000 });
        if (await page.$('#agCols .ev.canc, #tgCanc')) throw new Error('cancelado continua na tela');
        const r = await page.textContent('#resumo'); if (!/1\s*cancelado/i.test(r)) throw new Error('resumo: ' + r);
        const g = await q("select status, cancelado_por from ag_agendamentos where cliente_nome='Teste Ponta'");
        if (g[0].status !== 'cancelado' || g[0].cancelado_por !== 'cliente') throw new Error(JSON.stringify(g[0]));
      });
      await passo('clube: assinante escolhido pela sugestão do nome marca Cabelo Clube (plano primeiro, preço 0, tag Clube)', async () => {
        await page.click(`.slot[data-b="${CAIQUE}"][data-livre="09:00"]`);
        await page.fill('#fNome', 'Cliente Teste'); await page.waitForSelector('#fSugN .sgi:has-text("90000-0002")');
        if (!/Clube/.test(await page.textContent('#fSugN .sgi:has-text("90000-0002")'))) throw new Error('a sugestão não mostra que é do clube');
        await page.click('#fSugN .sgi:has-text("90000-0002")');
        await page.waitForFunction(() => /Clube/.test(document.querySelector('#fCli').textContent), null, { timeout: 4000 });
        if (!/90000-0002/.test(await page.inputValue('#fTel'))) throw new Error('não preencheu o telefone: ' + await page.inputValue('#fTel'));
        if ((await page.inputValue('#fNome')) !== 'Cliente Teste 2') throw new Error('nome: ' + await page.inputValue('#fNome'));
        const grupos = await page.$$eval('#fServs .pkh', els => els.map(e => e.textContent));
        if (!/^Plano/.test(grupos[0] || '')) throw new Error('o plano deveria vir primeiro: ' + grupos.join(' | '));
        await page.check(`#fServs input[data-s="${CABCLUBE}"]`);
        await page.click('#fOk'); await toast(/Agendado/); await semModal();
        await page.waitForSelector(`.ev.conf .tag.clube`);
      });
      await passo('clube: telefone sem plano é recusado', async () => {
        await page.click(`.slot[data-b="${CAIQUE}"][data-livre="15:00"]`);
        await page.fill('#fTel', '35999990077'); await page.fill('#fNome', 'Sem Plano');
        await page.check(`#fServs input[data-s="${CABCLUBE}"]`); await page.click('#fOk');
        await page.waitForFunction(() => document.querySelector('#fErr').textContent.length > 3);
        const t = await page.textContent('#fErr'); if (!/plano ativo/.test(t)) throw new Error(t);
        await page.click('.ov [data-x]'); await semModal();
      });
      await passo('clube: assinante marca um serviço do clube por horário (marcar outro do clube desmarca o primeiro)', async () => {
        await page.click(`.slot[data-b="${CAIQUE}"][data-livre="15:00"]`);
        await page.fill('#fTel', '35900000001');
        await page.waitForFunction(() => /Clube/.test(document.querySelector('#fCli').textContent), null, { timeout: 4000 });
        const grupos = await page.$$eval('#fServs .pkh', els => els.map(e => e.textContent));
        if (!/^Plano.*escolha 1/.test(grupos[0] || '')) throw new Error('o grupo do plano deveria dizer "escolha 1": ' + grupos.join(' | '));
        await page.check(`#fServs input[data-s="${CABCLUBE}"]`);
        await page.check(`#fServs input[data-s="${BARBACLUBE}"]`);
        if (await page.isChecked(`#fServs input[data-s="${CABCLUBE}"]`)) throw new Error('marcar a Barba Clube deveria desmarcar o Cabelo Clube');
        await page.check(`#fServs input[data-s="${SOBR}"]`);
        if (!(await page.isChecked(`#fServs input[data-s="${BARBACLUBE}"]`))) throw new Error('o adicional não pode desmarcar o serviço do clube');
        if (!(await page.isChecked(`#fServs input[data-s="${SOBR}"]`))) throw new Error('o adicional deveria ficar marcado');
        await page.click('.ov [data-x]'); await semModal();
      });
      await passo('recorrente: 3 semanas seguidas', async () => {
        await page.click(`.slot[data-b="${DAVI}"][data-livre="16:00"]`);
        await page.fill('#fTel', '35999990003'); await page.fill('#fNome', 'Fixo Semanal');
        await page.check(`#fServs input[data-s="${CORTE}"]`); await page.selectOption('#fRep', '1'); await page.fill('#fVezes', '3');
        await page.click('#fOk'); await toast(/Agendado|agendado/); await semModal();
        const n = await q("select count(*)::int n from ag_agendamentos where cliente_nome='Fixo Semanal' and status='confirmado'"); if (n[0].n !== 3) throw new Error('n=' + n[0].n);
        await page.waitForSelector('.ev.conf .tag.cin');
      });
      await passo('agenda: mostra quantos são do clube e quantos avulsos (no dia e por profissional)', async () => {
        await page.waitForFunction(() => document.querySelector('#resumo .stt.o b') && document.querySelector('#resumo .stt.o b').textContent === '1' && document.querySelector('#resumo .stt.av b').textContent === '1');
        const rs = await page.textContent('#resumo'); if (!/clube/.test(rs) || !/1avulso/.test(rs.replace(/\s+/g, ''))) throw new Error('resumo: ' + rs);
        const cnt = async nome => (await (await coluna(nome)).asElement().$eval('.cnt', e => e.querySelector('.cl').textContent.trim() + '|' + e.querySelector('.avu').textContent.trim()));
        const c = await cnt('Caique'), d = await cnt('Davi');
        if (c !== '1|0 avulsos') throw new Error('Caique: ' + c);
        if (d !== '0|1 avulso') throw new Error('Davi: ' + d);
      });
      await passo('bloqueio rápido: clicar no horário livre bloqueia só 15 min (Almoço teste)', async () => {
        await page.click(`.slot[data-b="${DAVI}"][data-livre="11:15"]`); await page.click('.ov #fBloq');
        const ate = await page.$eval('#aAte', s => s.value); if (ate !== '11:30') throw new Error('até veio ' + ate);
        const rot = await page.textContent('#aBq'); if (!/11:15 às 11:30 \(15 min\)/.test(rot)) throw new Error('botão: ' + rot);
        await page.fill('#aMot', 'Almoço teste'); await page.click('#aBq'); await toast(/Horário bloqueado: 11:15 às 11:30/); await semModal();
        await page.waitForSelector('.ev.bloq'); const t = await page.textContent('.ev.bloq'); if (!/Almoço teste/i.test(t)) throw new Error(t);
        const k = await q("select to_char(inicio,'HH24:MI') i, to_char(fim,'HH24:MI') f, motivo from ag_bloqueios where barbeiro_id=$1", [DAVI]);
        if (k.length !== 1 || k[0].i !== '11:15' || k[0].f !== '11:30' || k[0].motivo !== 'Almoço teste') throw new Error(JSON.stringify(k));
        await page.waitForSelector(`.slot[data-b="${DAVI}"][data-livre="11:30"]`);
      });
      await passo('bloqueio rápido: escolher "até 18:00" bloqueia das 17:00 às 18:00', async () => {
        await page.click(`.slot[data-b="${CAIQUE}"][data-livre="17:00"]`); await page.click('.ov #fBloq');
        await page.selectOption('#aAte', '18:00');
        const rot = await page.textContent('#aBq'); if (!/17:00 às 18:00 \(1h\)/.test(rot)) throw new Error('botão: ' + rot);
        await page.click('#aBq'); await toast(/Horário bloqueado: 17:00 às 18:00/); await semModal();
        const k = await q("select to_char(inicio,'HH24:MI') i, to_char(fim,'HH24:MI') f, motivo from ag_bloqueios where barbeiro_id=$1", [CAIQUE]);
        if (k.length !== 1 || k[0].i !== '17:00' || k[0].f !== '18:00' || k[0].motivo !== null) throw new Error(JSON.stringify(k));
        await page.waitForSelector(`.slot[data-b="${CAIQUE}"][data-livre="18:00"]`);
        for (const h of ['17:00', '17:15', '17:30', '17:45']) if (await page.$(`.slot[data-b="${CAIQUE}"][data-livre="${h}"]`)) throw new Error(h + ' continua livre');
      });
      await passo('horário livre: abre direto o agendamento; "Bloquear horário" leva ao bloqueio rápido, volta e abre as opções completas', async () => {
        const mais15 = x => { const [a, b] = x.split(':').map(Number); const t = a * 60 + b + 15; return String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0'); };
        const bq0 = (await q('select count(*)::int n from ag_bloqueios where barbeiro_id=$1', [DAVI]))[0].n;
        const h = await page.$eval(`.slot[data-b="${DAVI}"][data-livre]`, e => e.dataset.livre);
        await page.click(`.slot[data-b="${DAVI}"][data-livre="${h}"]`); await page.waitForSelector('.ov #fTel');
        if (await page.inputValue('.ov #fHora') !== h) throw new Error('horário: ' + await page.inputValue('.ov #fHora'));
        if (await page.inputValue('.ov #fBarb') !== DAVI) throw new Error('profissional não veio marcado');
        if (!/Não é agendamento\?/.test(await page.textContent('.ov .fslot'))) throw new Error('sem a faixa de bloquear');
        await espera(200); await page.screenshot({ path: OUT + 'admin-livre-agendar.png' });
        await page.click('.ov #fBloq'); await page.waitForSelector('.ov #aBq');
        await espera(200); await page.screenshot({ path: OUT + 'admin-livre-bloquear.png' });
        if (await page.$('.ov #fTel')) throw new Error('o agendamento continuou aberto');
        if ((await page.textContent('.ov #aVolta')).indexOf('Voltar e agendar às ' + h) < 0) throw new Error('voltar: ' + await page.textContent('.ov #aVolta'));
        await page.click('.ov #aVolta'); await page.waitForSelector('.ov #fTel');
        if (await page.inputValue('.ov #fHora') !== h) throw new Error('voltou sem o horário');
        await page.click('.ov #fBloq'); await page.waitForSelector('.ov #aMais');
        await page.fill('.ov #aMot', 'Reunião'); await page.click('.ov #aMais'); await page.waitForSelector('.ov #kOk');
        if (await page.inputValue('.ov #kB') !== DAVI) throw new Error('bloqueio completo sem o profissional');
        if (await page.inputValue('.ov #kI') !== h || await page.inputValue('.ov #kF') !== mais15(h)) throw new Error('horas: ' + await page.inputValue('.ov #kI') + '–' + await page.inputValue('.ov #kF'));
        if (await page.inputValue('.ov #kM') !== 'Reunião') throw new Error('o motivo não veio');
        if ((await page.$$('.ov')).length !== 1) throw new Error('janelas abertas: ' + (await page.$$('.ov')).length);
        await page.keyboard.press('Escape'); await semModal();
        if ((await q('select count(*)::int n from ag_bloqueios where barbeiro_id=$1', [DAVI]))[0].n !== bq0) throw new Error('bloqueou sem querer');
      });
      await passo('folga: bloquear o dia inteiro do Rangel', async () => {
        const RANGEL = (await q("select id from ag_barbeiros where nome='Rangel'"))[0].id;
        await page.click(`.slot[data-b="${RANGEL}"][data-livre="08:30"]`); await page.click('.ov #fBloq'); await page.click('#aDia');
        if (!(await page.isChecked('#kDia'))) throw new Error('dia inteiro não veio marcado');
        await page.click('#kOk'); await toast(/bloqueio/); await semModal();
        const livres = await page.$$eval(`.slot[data-b="${RANGEL}"]`, e => e.length); if (livres !== 0) throw new Error('ainda tem ' + livres + ' livres');
        const ts = await page.$$eval('.ev.bloq', e => e.map(x => x.textContent)); if (!ts.some(t => /Dia/.test(t) && /Folga/i.test(t))) throw new Error(JSON.stringify(ts));
      });
      await passo('remarcar para 14:00', async () => {
        await page.click('.ev.conf .tag.clube'); await page.click('[data-a="rem"]'); await page.fill('#rH', '14:00'); await page.click('#rOk'); await toast(/Remarcado/); await semModal();
        const r = await q("select to_char(inicio,'HH24:MI') h from ag_agendamentos where cliente_chave=ag_chave('35900000002') and status='confirmado'"); if (r[0].h !== '14:00') throw new Error(r[0].h);
      });
      await passo('encaixe fora do expediente (19:15)', async () => {
        await page.click('#fabEnc');
        await page.selectOption('#fBarb', DAVI); await page.fill('#fData', DIA); await page.fill('#fHora', '19:15');
        await page.fill('#fTel', '35999990004'); await page.fill('#fNome', 'Encaixe Tarde'); await page.check(`#fServs input[data-s="${CORTE}"]`);
        await page.click('#fOk'); await toast(/Agendado/); await semModal(); await page.waitForSelector('.ev .tag.amar');
        const r = await q("select encaixe from ag_agendamentos where cliente_chave=ag_chave('35999990004')"); if (r[0].encaixe !== true) throw new Error('fora do expediente deveria ficar como encaixe');
      });
      await passo('encaixe em horário normal não mostra a etiqueta', async () => {
        await page.click('#fabEnc');
        if (!(await page.isChecked('#fEnc'))) throw new Error('o botão Encaixe deveria abrir com Encaixe ligado');
        await page.selectOption('#fBarb', DAVI); await page.fill('#fData', QUINTA); await page.fill('#fHora', '15:00');
        await page.fill('#fTel', '35999990081'); await page.fill('#fNome', 'Encaixe Normal'); await page.check(`#fServs input[data-s="${CORTE}"]`);
        await page.click('#fOk'); await toast(/Agendado/); await semModal();
        const ev = await page.waitForSelector('#agCols .ev:has-text("Encaixe Normal")');
        if (await ev.$('.tag.amar')) throw new Error('mostrou a etiqueta de encaixe: ' + (await ev.textContent()));
        const r = await q("select encaixe from ag_agendamentos where cliente_chave=ag_chave('35999990081')"); if (r[0].encaixe !== false) throw new Error('gravou como encaixe');
        await setData('#dPick', DIA); await page.waitForSelector('.ev .tag.amar');
      });
      // arrastar com o mouse
      async function arrastar(origem, destinoSel, antes, noAlvo){
        const src = await page.waitForSelector(origem).catch(() => { throw new Error('não achei o horário a arrastar: ' + origem); });
        // no meio da tela: perto da borda a agenda rola sozinha durante o arraste (de propósito)
        await src.evaluate(e => e.scrollIntoView({ block: 'center', behavior: 'instant' })); await espera(80);
        const a = await src.boundingBox();
        await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2); await page.mouse.down();
        await page.mouse.move(a.x + a.width / 2 + 12, a.y + a.height / 2 + 4, { steps: 3 });
        if (!(await page.$('.drag-pill'))) { await page.mouse.up(); throw new Error('não começou a arrastar'); }
        if (antes) await antes();
        const el = await page.waitForSelector(destinoSel).catch(() => { throw new Error('não achei o destino: ' + destinoSel); });
        await el.evaluate(e => e.scrollIntoView({ block: 'center', behavior: 'instant' })); await espera(80);
        const b = await el.boundingBox(); const x = b.x + b.width / 2, y = b.y + b.height / 2;
        await page.mouse.move(x, y, { steps: 12 }); await espera(150);
        if (noAlvo) { try { await noAlvo(x, y); } catch (e) { await page.mouse.up(); throw e; } }
        const info = await page.evaluate(([x, y]) => { const e = document.elementFromPoint(x, y); const s = e && e.closest('.slot');
          return 'no ponto: ' + (s ? s.dataset.livre : (e ? e.tagName + '.' + e.className : 'nada')) + ' · alvo marcado: ' + (DR.alvo ? DR.alvo.dataset.livre : 'nenhum') + ' · arrastando: ' + DR.on + ' · rolagem: ' + scrollY; }, [x, y]);
        await page.mouse.up();
        await page.waitForSelector('.ov .sheet', { timeout: 4000 }).catch(() => { throw new Error('não pediu confirmação (' + info + ')'); });
      }
      await passo('arrastar: horário do Davi para o Caique às 15:00', async () => {
        await arrastar(`.ev.conf[data-ag]:has-text("Fixo Semanal")`, `.slot[data-b="${CAIQUE}"][data-livre="15:00"]`, null, async (x, y) => {
          // a etiqueta mostra pra onde vai, sem cobrir o ponto de soltar; a agenda marca o início e a faixa que ele ocupa
          const e = await page.evaluate(([x, y]) => { const g = document.querySelector('.drag-pill'); const r = g.getBoundingClientRect(); const al = document.querySelector('.slot.drop');
            return { txt: g.textContent.replace(/\s+/g, ' '), cobre: x >= r.left && x <= r.right && y >= r.top && y <= r.bottom, alvo: al && al.dataset.livre,
              lv: al && al.querySelector('.lv').textContent, span: [...document.querySelectorAll('.slot.drop-span')].map(s => s.dataset.b + '|' + s.dataset.livre) }; }, [x, y]);
          const m = e.txt.match(/15:00 – (\d\d:\d\d)/);
          if (!/Fixo Semanal → Caique/.test(e.txt) || !m) throw new Error('etiqueta: ' + e.txt);
          if (e.cobre) throw new Error('a etiqueta cobre o ponto de soltar');
          if (e.alvo !== '15:00' || e.lv !== 'Solte aqui · até ' + m[1]) throw new Error('destino: ' + JSON.stringify(e));
          if (e.span.some(v => !v.startsWith(CAIQUE + '|') || v.split('|')[1] <= '15:00' || v.split('|')[1] >= m[1])) throw new Error('faixa marcada errada: ' + JSON.stringify(e.span));
          await page.screenshot({ path: OUT + 'admin-arrastar.png' });
        });
        const t = await page.textContent('.ov .sheet');
        if (!/Mover Fixo Semanal para Caique às 15:00/.test(t.replace(/\s+/g, ' '))) throw new Error('confirmação: ' + t);
        if (await page.$('.drag-pill')) throw new Error('a etiqueta do arraste ficou na tela');
        await confirma(0); await toast(/Remarcado: Caique às 15:00/);
        const r = await q("select b.nome, to_char(a.inicio,'HH24:MI') h, a.data::text d from ag_agendamentos a join ag_barbeiros b on b.id=a.barbeiro_id where a.cliente_nome='Fixo Semanal' and a.status='confirmado' order by a.data");
        if (r[0].d !== DIA || r[0].nome !== 'Caique' || r[0].h !== '15:00') throw new Error(JSON.stringify(r[0]));
        if (r.length !== 3 || r.slice(1).some(x => x.nome !== 'Davi' || x.h !== '16:00')) throw new Error('mexeu nas outras semanas: ' + JSON.stringify(r));
        await page.waitForFunction(() => { const c = [...document.querySelectorAll('#agCols .colb')].find(x => x.querySelector('.cn') && x.querySelector('.cn').textContent.trim() === 'Caique'); return c && /Fixo Semanal/.test(c.textContent); });
      });
      await passo('arrastar: empurrar 15 min dentro do próprio horário (14:00 → 14:15)', async () => {
        await arrastar('.ev.conf[data-ag]:has(.tag.clube)', `.slot.tmp[data-b="${CAIQUE}"][data-livre="14:15"]`);
        await confirma(0); await toast(/Remarcado: Caique às 14:15/);
        const r = await q("select to_char(inicio,'HH24:MI') h from ag_agendamentos where cliente_chave=ag_chave('35900000002') and status='confirmado'"); if (r[0].h !== '14:15') throw new Error(r[0].h);
      });
      await passo('arrastar e desistir não muda nada', async () => {
        await arrastar('.ev.conf[data-ag]:has(.tag.clube)', `.slot[data-b="${CAIQUE}"][data-livre="16:00"]`);
        await confirma(1); await semModal();
        const r = await q("select to_char(inicio,'HH24:MI') h from ag_agendamentos where cliente_chave=ag_chave('35900000002') and status='confirmado'"); if (r[0].h !== '14:15') throw new Error(r[0].h);
        if (await page.$('.drag-pill, .slot.tmp, .slot.drop, .slot.drop-span, body.arrastando')) throw new Error('sobrou coisa do arraste na tela');
      });
      await passo('arrastar para fora do horário pede confirmação e marca como encaixe', async () => {
        await arrastar('.ev.conf[data-ag]:has(.tag.clube)', `.slot[data-b="${CAIQUE}"][data-livre="18:30"]`, null, async () => {
          const e = await page.evaluate(() => { const g = document.querySelector('.drag-pill'); return { cls: g.className, txt: g.textContent, warn: !!document.querySelector('.slot.drop.warn') }; });
          if (!/\bwarn\b/.test(e.cls) || !/vai pedir confirmação/.test(e.txt) || !e.warn) throw new Error('não avisou antes de soltar: ' + JSON.stringify(e));
        });
        await confirma(0);
        await page.waitForFunction(() => /mesmo assim/.test(document.querySelector('.ov:last-of-type .sheet') ? document.querySelector('.ov:last-of-type .sheet').textContent : ''));
        await confirma(0); await toast(/Remarcado: Caique às 18:30/);
        const r = await q("select to_char(inicio,'HH24:MI') h, encaixe from ag_agendamentos where cliente_chave=ag_chave('35900000002') and status='confirmado'");
        if (r[0].h !== '18:30' || r[0].encaixe !== true) throw new Error(JSON.stringify(r[0]));
      });
      await passo('avisos: agendamento feito pelo site aparece, conta no sino e a agenda se atualiza', async () => {
        const r = await m.rpc('ag_agendar', { p_barbearia: BARBEARIA, p_barbeiro: DAVI, p_data: DIA, p_inicio: '09:00', p_cliente_nome: 'Cliente Site', p_cliente_telefone: '35999990090', p_servico_id: CORTE, p_adicional_id: null });
        if (!r || !r.ok) throw new Error('site não agendou: ' + JSON.stringify(r));
        await buscarAvisos(() => !document.querySelector('#nBadge').hidden);
        const t = await toast(/Novo agendamento pelo site/); if (!/Cliente Site/.test(t)) throw new Error('aviso: ' + t);
        const n = await page.textContent('#nBadge'); if (n !== '1') throw new Error('sino=' + n);
        if (!/^\(1\) /.test(await page.title())) throw new Error('título da aba: ' + await page.title());
        await page.waitForSelector('#agCols .ev.conf.site:has-text("Cliente Site")', { timeout: 5000 });
        await page.click('#btnNotif'); await page.waitForSelector('#ntLista .nti');
        const novos = await page.$$eval('#ntLista .nti.novo', e => e.map(x => x.textContent));
        if (novos.length !== 1 || !/Novo agendamento pelo site/.test(novos[0]) || !/pelo site/.test(novos[0])) throw new Error('lista: ' + JSON.stringify(novos));
        const meus = await page.$$eval('#ntLista .nti', e => e.filter(x => /por este aparelho/.test(x.textContent)).length); if (meus < 5) throw new Error('ações do painel na lista: ' + meus);
        if (!(await page.$eval('#nBadge', b => b.hidden))) throw new Error('sino continuou contando depois de abrir');
        await page.click('.ov [data-x]'); await semModal();
      });
      await passo('avisos: cancelamento feito em outro aparelho avisa e some da agenda', async () => {
        const ag = (await q("select id from ag_agendamentos where cliente_nome='Cliente Site'"))[0].id;
        const r = await m.rpc('ag_adm', { p_barbearia: BARBEARIA, p_pin: PIN, p_acao: 'status', p_dados: { id: ag, status: 'cancelado', _disp: 'outro-aparelho' } });
        if (!r || !r.ok) throw new Error(JSON.stringify(r));
        await buscarAvisos(() => !document.querySelector('#nBadge').hidden);
        await page.waitForSelector('.toast.aviso:has-text("Agendamento cancelado")');
        // clicar no aviso leva para o dia do agendamento
        await page.$eval('#dPick', (el, v) => { el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); }, QUINTA); await page.waitForSelector('#agCols .colb');
        await page.click('.toast.aviso:has-text("Agendamento cancelado")');
        await page.waitForFunction(d => document.querySelector('#dPick').value === d, DIA, { timeout: 5000 });
        await page.waitForFunction(d => AG.dia && AG.dia.data === d && AG.dia.agendamentos.some(a => a.cliente_nome === 'Cliente Site' && a.status === 'cancelado')
          && document.querySelector('#agCols .colb') && ![...document.querySelectorAll('#agCols .ev')].some(e => /Cliente Site/.test(e.textContent)), DIA, { timeout: 5000 });
        // abrir o sino marca como visto
        await page.click('#btnNotif'); await page.waitForSelector('#ntLista .nti.novo:has-text("Agendamento cancelado")'); await page.click('.ov [data-x]'); await semModal();
        if (!(await page.$eval('#nBadge', b => b.hidden))) throw new Error('sino continuou contando');
      });
      // comanda aberta: observação, cliente e serviços (na sexta, que nenhum outro passo usa)
      const evCom = nome => page.waitForSelector(`#agCols .ev:has-text("${nome}")`);
      await passo('comanda: observação com ícone amarelo na agenda', async () => {
        await setData('#dPick', SEXTA);
        await page.waitForSelector(`.slot[data-b="${CAIQUE}"][data-livre="10:00"]`);
        await page.click(`.slot[data-b="${CAIQUE}"][data-livre="10:00"]`);
        await page.fill('#fTel', '35999990094'); await espera(400); await page.fill('#fNome', 'Comanda Teste');
        await page.check(`#fServs input[data-s="${CORTE}"]`); await page.click('#fOk'); await toast(/Agendado/); await semModal();
        const ev = await evCom('Comanda Teste');
        if (await ev.$('.obsi')) throw new Error('ícone apareceu sem observação');
        await ev.click(); await page.waitForSelector('.ov [data-a="obs"]');
        if (await page.$('.ov #agObs')) throw new Error('caixa de observação vazia apareceu');
        if (/Sem descrição/.test(await page.textContent('.ov .sheet'))) throw new Error('ainda mostra "Sem descrição anexada"');
        await page.click('.ov [data-a="obs"]'); await page.waitForSelector('.ov:last-of-type #eoT');
        await page.fill('.ov:last-of-type #eoT', 'Prefere máquina 1 na lateral');
        await page.click('.ov:last-of-type #eoOk'); await toast(/Observação salva/);
        await page.waitForSelector('.ov #agObs');   // a comanda abre de novo, com a caixa amarela
        const tx = await page.textContent('.ov #agObs'); if (!/Prefere máquina 1 na lateral/.test(tx)) throw new Error('caixa: ' + tx);
        const bx = await page.$eval('.ov #agObs', e => getComputedStyle(e).backgroundColor); if (bx !== 'rgb(255, 227, 71)') throw new Error('caixa deveria ser amarela: ' + bx);
        await espera(200); await page.screenshot({ path: OUT + 'admin-comanda-obs.png' });
        await page.keyboard.press('Escape'); await semModal();
        const ic = await page.waitForSelector('#agCols .ev:has-text("Comanda Teste") .obsi');
        const bg = await ic.evaluate(e => getComputedStyle(e).backgroundColor); if (bg !== 'rgb(255, 227, 71)') throw new Error('ícone deveria ser amarelo: ' + bg);
        const ob = await page.textContent('#agCols .ev:has-text("Comanda Teste") .ob'); if (!/Prefere máquina 1/.test(ob)) throw new Error('texto no horário: ' + ob);
        const r = await q("select obs from ag_agendamentos where cliente_chave=ag_chave('35999990094')"); if (r.length !== 1 || r[0].obs !== 'Prefere máquina 1 na lateral') throw new Error(JSON.stringify(r));
        await (await evCom('Comanda Teste')).evaluate(e => e.scrollIntoView({ block: 'center', behavior: 'instant' })); await espera(150);
        await page.screenshot({ path: OUT + 'admin-agenda-obs.png' });
      });
      await passo('comanda: alterar nome e WhatsApp do cliente', async () => {
        await (await evCom('Comanda Teste')).click(); await page.waitForSelector('.ov [data-a="cli"]');
        await page.click('.ov [data-a="cli"]'); await page.waitForSelector('.ov:last-of-type #eaN');
        await page.fill('.ov:last-of-type #eaT', '3599'); await page.click('.ov:last-of-type #eaOk');
        const e1 = await page.textContent('.ov:last-of-type #eaE'); if (!/Telefone inválido/.test(e1)) throw new Error('telefone curto: ' + e1);
        await page.fill('.ov:last-of-type #eaN', 'Comanda Renomeada'); await page.fill('.ov:last-of-type #eaT', '35999990095');
        const mk = await page.inputValue('.ov:last-of-type #eaT'); if (mk !== '(35) 99999-0095') throw new Error('máscara: ' + mk);
        await page.click('.ov:last-of-type #eaOk'); await toast(/Cliente atualizado/);
        await page.waitForFunction(() => { const s = document.querySelector('.ov .sheet .nmx'); return s && s.textContent === 'Comanda Renomeada'; });
        const ph = await page.textContent('.ov .agcli .muted'); if (!/99999-0095/.test(ph)) throw new Error('telefone na comanda: ' + ph);
        const r = await q("select cliente_nome n, cliente_chave = ag_chave('35999990095') ok, obs from ag_agendamentos where cliente_nome like 'Comanda%' and data=$1", [SEXTA]);
        if (r.length !== 1 || r[0].n !== 'Comanda Renomeada' || !r[0].ok || !r[0].obs) throw new Error(JSON.stringify(r));
        await page.keyboard.press('Escape'); await semModal();
        await page.waitForSelector('#agCols .ev:has-text("Comanda Renomeada") .obsi');
      });
      await passo('comanda: adicionar serviço, encaixe quando choca e trocar serviço', async () => {
        // um vizinho às 11:00 para o tempo a mais chocar
        await page.click(`.slot[data-b="${CAIQUE}"][data-livre="11:00"]`);
        await page.fill('#fTel', '35999990096'); await espera(400); await page.fill('#fNome', 'Vizinho Teste');
        await page.check(`#fServs input[data-s="${CORTE}"]`); await page.click('#fOk'); await toast(/Agendado/); await semModal();
        const linha = async () => (await q("select to_char(a.fim,'HH24:MI') fim, a.duracao_min d, a.encaixe e, (select string_agg(i.nome, '+' order by i.nome) from ag_agendamento_servicos i where i.agendamento_id=a.id) s from ag_agendamentos a where a.cliente_nome='Comanda Renomeada'"))[0];
        const abrirSrv = async () => { await (await evCom('Comanda Renomeada')).click(); await page.waitForSelector('.ov [data-a="srv"]'); await page.click('.ov [data-a="srv"]'); await page.waitForSelector('.ov:last-of-type #esL [data-s]'); };
        const soma = x => page.click(`.ov:last-of-type #esL [data-s="${x}"]`), tira = x => page.click(`.ov:last-of-type #esL [data-t="${x}"]`), pronto = () => page.click('.ov:last-of-type #esOk');
        // + Sobrancelha: 10:00 → 10:55, R$ 50
        await abrirSrv();
        await soma(SOBR); if (!/2 itens/.test(await page.textContent('.ov:last-of-type #esOk'))) throw new Error('contador: ' + await page.textContent('.ov:last-of-type #esOk'));
        await espera(150); await page.screenshot({ path: OUT + 'admin-comanda-servicos.png' }); await pronto();
        if (!/50,00/.test(await page.textContent('.ov #cTot'))) throw new Error('total: ' + await page.textContent('.ov #cTot'));
        let l = await linha(); if (l.fim !== '10:45') throw new Error('gravou antes de salvar: ' + JSON.stringify(l));
        await page.click('.ov #cSrvOk'); await toast(/Serviços atualizados\. Agora termina às 10:55/);
        await page.waitForFunction(() => { const s = document.querySelector('.ov .sheet'); return document.querySelectorAll('.ov').length === 1 && s && /10:0010:55/.test(s.textContent) && /Sobrancelha/.test(s.textContent); });
        l = await linha(); if (l.fim !== '10:55' || l.d !== 55 || l.e !== false || l.s !== 'Corte de cabelo+Sobrancelha') throw new Error('depois de somar: ' + JSON.stringify(l));
        await page.keyboard.press('Escape'); await semModal();
        // + Pezinho: iria até 11:10 e choca com o vizinho → pergunta; "Voltar" não salva
        await abrirSrv();
        await soma(PEZ); await pronto();
        const pergunta = () => page.waitForFunction(() => { const s = document.querySelector('.ov:last-of-type .sheet'); return s && /choca/.test(s.textContent) && /como encaixe\?/.test(s.textContent); });
        await page.click('.ov #cSrvOk'); await pergunta(); await confirma(1); await espera(300);
        l = await linha(); if (l.fim !== '10:55') throw new Error('salvou sem confirmar: ' + JSON.stringify(l));
        if (!(await page.isVisible('.ov #cSrvOk'))) throw new Error('perdeu a troca ao voltar');
        await page.click('.ov #cSrvOk'); await pergunta(); await confirma(0); await toast(/Agora termina às 11:10\. Ficou como encaixe/);
        await page.waitForFunction(() => document.querySelectorAll('.ov').length === 1 && /11:10/.test(document.querySelector('.ov .sheet').textContent));
        l = await linha(); if (l.fim !== '11:10' || l.d !== 70 || l.e !== true) throw new Error('encaixe: ' + JSON.stringify(l));
        await page.keyboard.press('Escape'); await semModal();
        // trocar: Corte (R$ 40) por Barba (R$ 38), tira o Pezinho
        await abrirSrv();
        await tira(CORTE); await tira(PEZ); await soma(BARBA); await pronto();
        const t3 = await page.textContent('.ov #cTot'); if (!/48,00/.test(t3)) throw new Error('total da troca: ' + t3);
        await page.click('.ov #cSrvOk'); await toast(/Serviços atualizados\. Agora termina às 10:55/);
        await page.waitForFunction(() => document.querySelectorAll('.ov').length === 1 && /Barba/.test(document.querySelector('.ov .sheet').textContent));
        l = await linha(); if (l.fim !== '10:55' || l.s !== 'Barba+Sobrancelha') throw new Error('troca: ' + JSON.stringify(l));
        const pr = await page.textContent('#agCols .ev:has-text("Comanda Renomeada") .pr').catch(() => ''); // a agenda já foi recarregada por baixo
        if (!/48,00/.test(pr)) throw new Error('preço no horário: ' + pr);
        await page.keyboard.press('Escape'); await semModal();
      });
      await passo('comanda: apagar a observação tira o ícone e "Adicionar observação" volta', async () => {
        await (await evCom('Comanda Renomeada')).click(); await page.waitForSelector('.ov #agObs [data-a="obs"]');
        await page.click('.ov #agObs [data-a="obs"]'); await page.waitForSelector('.ov:last-of-type #eoDel');
        await page.click('.ov:last-of-type #eoDel'); await toast(/Observação apagada/);
        await page.waitForSelector('.ov .cmac [data-a="obs"]');
        if (await page.$('.ov #agObs')) throw new Error('a caixa continuou');
        await page.keyboard.press('Escape'); await semModal();
        await evCom('Comanda Renomeada');
        if (await page.$('#agCols .ev:has-text("Comanda Renomeada") .obsi')) throw new Error('o ícone continuou');
        const r = await q("select obs from ag_agendamentos where cliente_nome='Comanda Renomeada'"); if (r[0].obs !== null) throw new Error('obs=' + r[0].obs);
        // de novo, pelo botão: fica para a tela do celular
        await (await evCom('Comanda Renomeada')).click(); await page.click('.ov .cmac [data-a="obs"]'); await page.waitForSelector('.ov:last-of-type #eoT');
        await page.fill('.ov:last-of-type #eoT', 'Cliente chega 10 min antes'); await page.click('.ov:last-of-type #eoOk'); await toast(/Observação salva/);
        await page.waitForSelector('.ov #agObs'); await page.keyboard.press('Escape'); await semModal();
      });
      await passo('comanda: "Tempo na agenda" diminui, pergunta encaixe quando choca e volta ao tempo dos serviços', async () => {
        const linha = async () => (await q("select to_char(a.fim,'HH24:MI') fim, a.duracao_min d, a.tempo_manual m, (select sum(i.duracao_min)::int from ag_agendamento_servicos i where i.agendamento_id=a.id) s from ag_agendamentos a where a.cliente_nome='Comanda Renomeada'"))[0];
        const tp = () => page.textContent('.ov #agTp');
        let l = await linha(); if (l.fim !== '10:55' || l.d !== 55 || l.m !== false) throw new Error('antes: ' + JSON.stringify(l));
        await (await evCom('Comanda Renomeada')).click(); await page.waitForSelector('.ov #agTp [data-a="tempo"]');
        let k = await tp(); if (!/55 min/.test(k) || /Ajustado/.test(k)) throw new Error('linha do tempo: ' + k);
        await page.click('.ov #agTp [data-a="tempo"]'); await page.waitForSelector('.ov:last-of-type #etI');
        if (await page.inputValue('.ov:last-of-type #etI') !== '55') throw new Error('deveria abrir com 55');
        if (await page.$('.ov:last-of-type #etR')) throw new Error('"Voltar ao tempo dos serviços" apareceu sem ajuste');
        await page.click('.ov:last-of-type #etM');
        const menos = +(await page.inputValue('.ov:last-of-type #etI')); if (!(menos < 55 && menos % 5 === 0)) throw new Error('botão de menos: ' + menos);
        await page.fill('.ov:last-of-type #etI', '22'); await page.click('.ov:last-of-type #etOk');
        const er = await page.textContent('.ov:last-of-type #etE'); if (!/de 5 em 5/.test(er)) throw new Error('22 min deveria ser recusado: ' + er);
        await page.fill('.ov:last-of-type #etI', '30');
        await page.waitForFunction(() => document.querySelector('.ov:last-of-type #etV').textContent === '30 min' && /das 10:00 às 10:30/.test(document.querySelector('.ov:last-of-type #etF').textContent));
        await espera(200); await page.screenshot({ path: OUT + 'admin-comanda-tempo.png' });
        await page.click('.ov:last-of-type #etOk'); await toast(/Tempo na agenda: 30 min, termina às 10:30/);
        await page.waitForFunction(() => { const s = document.querySelector('.ov .sheet'); return document.querySelectorAll('.ov').length === 1 && s && /10:0010:30/.test(s.textContent) && /Ajustado/.test(document.querySelector('.ov #agTp').textContent); });
        l = await linha(); if (l.fim !== '10:30' || l.d !== 30 || l.m !== true || l.s !== 55) throw new Error('depois de diminuir: ' + JSON.stringify(l));
        await espera(200); await page.screenshot({ path: OUT + 'admin-comanda-tempo-ajustado.png' });
        // 75 min iria até 11:15 e choca com o vizinho das 11:00: pergunta; "Voltar" não salva
        await page.click('.ov #agTp [data-a="tempo"]'); await page.waitForSelector('.ov:last-of-type #etR');
        await page.fill('.ov:last-of-type #etI', '75');
        const h = await page.textContent('.ov:last-of-type #etH'); if (!/Passa do fim marcado \(10:30\)/.test(h)) throw new Error('aviso: ' + h);
        await page.click('.ov:last-of-type #etOk');
        await page.waitForFunction(() => { const s = document.querySelector('.ov:last-of-type .sheet'); return s && /como encaixe\?/.test(s.textContent); });
        await confirma(1); await espera(300);
        l = await linha(); if (l.fim !== '10:30' || l.d !== 30) throw new Error('salvou sem confirmar: ' + JSON.stringify(l));
        if (!(await page.$('.ov:last-of-type #etOk'))) throw new Error('a tela do tempo fechou ao voltar');
        // voltar ao tempo dos serviços
        await page.click('.ov:last-of-type #etR'); await toast(/Tempo na agenda: 55 min, termina às 10:55/);
        await page.waitForFunction(() => { const s = document.querySelector('.ov .sheet'); return document.querySelectorAll('.ov').length === 1 && s && /10:0010:55/.test(s.textContent) && !/Ajustado/.test(document.querySelector('.ov #agTp').textContent); });
        l = await linha(); if (l.fim !== '10:55' || l.d !== 55 || l.m !== false) throw new Error('depois de voltar: ' + JSON.stringify(l));
        await page.keyboard.press('Escape'); await semModal();
      });
      // cadastros
      await passo('produto: cadastrar Pomada', async () => {
        await page.goto(HOST + '#produtos'); await page.waitForSelector('#topActs .icobtn');
        await page.click('#topActs .icobtn'); await page.fill('#oN', 'Pomada Teste'); await page.fill('#oP', '35,00'); await page.fill('#oE', '5');
        await page.click('#oOk'); await toast(/Produto salvo/); await page.waitForSelector('#main .it');
      });
      await passo('caixa: venda de produto e entrada', async () => {
        await page.goto(HOST + '#caixa'); await page.waitForSelector('#xV'); await page.click('#xV');
        await page.selectOption('#vA', { label: /Pomada Teste/.test('') ? '' : undefined }).catch(() => {});
        const opt = await page.$eval('#vA', s => [...s.options].find(o => /Pomada/.test(o.text)).value); await page.selectOption('#vA', opt);
        await page.selectOption('#vB', 'casa');
        await page.click('#vOk'); await toast(/Venda registrada/); await semModal();
        await page.click('#xE'); await page.fill('#mV', '100'); await page.check('#mA'); await page.click('#mOk'); await toast(/Lançado/); await semModal();
        await page.waitForSelector('#xC .kpi'); const t = await page.textContent('#xC'); if (!/35,00/.test(t)) throw new Error('venda não aparece');
        const e = await q("select estoque from ag_produtos where nome='Pomada Teste'"); if (e[0].estoque !== 4) throw new Error('estoque=' + e[0].estoque);
      });
      await passo('serviço: criar e editar preço', async () => {
        await page.goto(HOST + '#servicos'); await page.click('#topActs .icobtn');
        await page.fill('#vN', 'Luzes Teste'); await page.fill('#vD', '90'); await page.fill('#vP', '120,00'); await page.click('#vOk'); await toast(/Serviço salvo/);
        const s = await q("select preco::text p, duracao_min from ag_servicos where nome='Luzes Teste'"); if (s[0].p !== '120.00' || s[0].duracao_min !== 90) throw new Error(JSON.stringify(s[0]));
      });
      await passo('serviço: adicional que não ocupa tempo e desconto de membro', async () => {
        await page.goto(HOST + '#servicos'); await page.click('#topActs .icobtn');
        await page.fill('#vN', 'Sobrancelha Teste'); await page.fill('#vD', '15'); await page.fill('#vP', '20,00');
        if (await page.isVisible('#vStW')) throw new Error('"Não ocupa tempo" apareceu num serviço avulso');
        await page.selectOption('#vT', 'adicional'); await page.check('#vSt');
        await page.fill('#vDc', '101'); await page.click('#vOk');
        await page.waitForFunction(() => /0 a 100/.test(document.querySelector('.ov #vE').textContent));
        await page.fill('#vDc', '10'); await page.click('#vOk'); await toast(/Serviço salvo/); await semModal();
        const s = await q("select sem_tempo, desconto_clube::text d from ag_servicos where nome='Sobrancelha Teste'");
        if (!s[0].sem_tempo || s[0].d !== '10.00') throw new Error(JSON.stringify(s[0]));
        const t = await page.textContent('#main [data-s="' + (await q("select id from ag_servicos where nome='Sobrancelha Teste'"))[0].id + '"]');
        if (!/Não ocupa tempo/.test(t) || !/Membro −10%/.test(t)) throw new Error('lista: ' + t);
        await q("update ag_servicos set ativo = false where nome = 'Sobrancelha Teste'");   // não muda os passos seguintes
      });
      await passo('serviço: foto — escolher (o painel diminui), ver a prévia, salvar e aparecer na lista; arquivo errado avisa; tirar a foto', async () => {
        const sid = (await q("select id from ag_servicos where nome='Luzes Teste'"))[0].id;
        const carregou = sel => page.waitForFunction(s => { const i = document.querySelector(s); return i && i.complete && i.naturalWidth > 0; }, sel, { timeout: 8000 });
        await page.goto(HOST + '#servicos'); await page.waitForSelector(`#main [data-s="${sid}"]`);
        if (await page.$(`#main [data-s="${sid}"] .svth img`)) throw new Error('já tinha foto');
        await page.click(`#main [data-s="${sid}"]`); await page.waitForSelector('.ov #vFt', { state: 'attached' });
        if (await page.isVisible('.ov #vFx')) throw new Error('"Tirar foto" sem foto');
        // foto grande (2400 x 1600): o painel diminui antes de enviar
        const grande = await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 2400; c.height = 1600; const x = c.getContext('2d');
          const g = x.createLinearGradient(0, 0, 2400, 1600); g.addColorStop(0, '#ED1C24'); g.addColorStop(1, '#4347E0'); x.fillStyle = g; x.fillRect(0, 0, 2400, 1600);
          for (let i = 0; i < 3000; i++) { x.fillStyle = 'hsl(' + (i % 360) + ',70%,' + (30 + i % 40) + '%)'; x.fillRect((i * 97) % 2400, (i * 53) % 1600, 24, 24); }
          return c.toDataURL('image/png').split(',')[1]; });
        await page.setInputFiles('.ov #vFt', { name: 'foto.png', mimeType: 'image/png', buffer: Buffer.from(grande, 'base64') });
        await page.waitForFunction(() => /Foto pronta/.test(document.querySelector('.ov #vFh').textContent), null, { timeout: 8000 });
        await carregou('.ov #vFv img');
        if (!(await page.isVisible('.ov #vFx')) || !/Trocar foto/.test(await page.textContent('.ov #vFb'))) throw new Error('botões depois de escolher');
        await page.screenshot({ path: OUT + 'admin-servico-foto.png' });
        await page.click('.ov #vOk'); await toast(/Serviço e foto salvos/); await semModal();
        const f = await q('select f.mime, f.tamanho, s.foto_v from ag_servico_fotos f join ag_servicos s on s.id = f.servico_id where s.id = $1', [sid]);
        if (f.length !== 1 || !/^image\/(webp|jpeg)$/.test(f[0].mime) || !(f[0].tamanho > 0 && f[0].tamanho <= 300 * 1024) || !f[0].foto_v) throw new Error(JSON.stringify(f));
        const im = `#main [data-s="${sid}"] .svth img`; await carregou(im);
        const dim = await page.$eval(im, i => [i.naturalWidth, i.naturalHeight]);
        if (Math.max(...dim) > 960 || Math.abs(dim[0] / dim[1] - 1.5) > 0.01) throw new Error('tamanho: ' + dim);
        if (!(await page.getAttribute(im, 'src')).endsWith('&v=' + f[0].foto_v)) throw new Error('endereço sem a versão');
        await page.screenshot({ path: OUT + 'admin-servicos-fotos.png' });
        // arquivo que não é foto: avisa e não troca nada
        await page.click(`#main [data-s="${sid}"]`); await page.waitForSelector('.ov #vFt', { state: 'attached' }); await carregou('.ov #vFv img');
        await page.setInputFiles('.ov #vFt', { name: 'nota.txt', mimeType: 'text/plain', buffer: Buffer.from('oi') });
        await page.waitForFunction(() => /JPG, PNG ou WebP/.test(document.querySelector('.ov #vE').textContent));
        if (!(await page.$('.ov #vFv img'))) throw new Error('o arquivo errado tirou a foto da prévia');
        // tirar a foto
        await page.click('.ov #vFx'); if (await page.$('.ov #vFv img')) throw new Error('a prévia continuou');
        if (!/sai do site/.test(await page.textContent('.ov #vFh'))) throw new Error('sem o aviso de que a foto sai');
        await page.click('.ov #vOk'); await toast(/sem foto/); await semModal();
        const g2 = await q('select (select count(*)::int from ag_servico_fotos where servico_id = $1) n, foto_v from ag_servicos where id = $1', [sid]);
        if (g2[0].n !== 0 || g2[0].foto_v !== null) throw new Error(JSON.stringify(g2));
        if (await page.$(`#main [data-s="${sid}"] .svth img`)) throw new Error('a lista continuou com a foto');
      });
      await passo('serviço novo já com foto: salva o serviço e a foto juntos', async () => {
        await page.goto(HOST + '#servicos'); await page.click('#topActs .icobtn'); await page.waitForSelector('.ov #vFt', { state: 'attached' });
        await page.fill('#vN', 'Foto Nova Teste'); await page.fill('#vD', '30'); await page.fill('#vP', '25,00');
        const jpg = require('fs').readFileSync(require('path').join(__dirname, '..', 'app', 'midia', 'foto-cafe.jpg'));
        await page.setInputFiles('.ov #vFt', { name: 'cafe.jpg', mimeType: 'image/jpeg', buffer: jpg });
        await page.waitForFunction(() => /Foto pronta/.test(document.querySelector('.ov #vFh').textContent), null, { timeout: 8000 });
        await page.click('.ov #vOk'); await toast(/Serviço e foto salvos/); await semModal();
        const r = await q("select s.id, s.foto_v, (select count(*)::int from ag_servico_fotos f where f.servico_id = s.id) n from ag_servicos s where s.nome = 'Foto Nova Teste'");
        if (r.length !== 1 || r[0].n !== 1 || !r[0].foto_v) throw new Error(JSON.stringify(r));
        await page.waitForFunction(s => { const i = document.querySelector(s); return i && i.complete && i.naturalWidth > 0; }, `#main [data-s="${r[0].id}"] .svth img`, { timeout: 8000 });
        await q("update ag_servicos set ativo = false where nome = 'Foto Nova Teste'");   // não muda os passos seguintes
      });
      await passo('serviços: "Mudar ordem" com setas muda a ordem no painel e no banco; continua depois de recarregar', async () => {
        await page.goto(HOST + '#servicos'); await page.waitForSelector('#svOrd');
        const nomes = async () => page.$$eval('#main .list', ls => ls.map(l => [...l.querySelectorAll('.it .t1')].map(t => t.childNodes[0].textContent.trim())));
        const avulsos = async () => (await q('select nome from ag_servicos where not is_clube and not is_adicional order by ordem, nome')).map(x => x.nome);
        const antes = (await nomes())[1];
        if (antes.length < 2 || antes.join('|') !== (await avulsos()).join('|')) throw new Error('lista: ' + antes.join('|'));
        if (await page.$('#main [data-up]')) throw new Error('setas antes de "Mudar ordem"');
        await page.click('#svOrd'); await page.waitForSelector('#main [data-dn]');
        await espera(200); await page.screenshot({ path: OUT + 'admin-servicos-ordem.png' });
        const id0 = (await q('select id from ag_servicos where nome=$1', [antes[0]]))[0].id;
        if (!(await page.$eval(`#main [data-up="${id0}"]`, b => b.disabled))) throw new Error('o primeiro do grupo pode subir');
        await page.click(`#main [data-s="${id0}"] .t1`); await espera(200);
        if (await page.$('.ov')) throw new Error('tocar no serviço abriu a edição durante a troca de ordem');
        await page.click(`#main [data-dn="${id0}"]`);
        const depois = (await nomes())[1];
        if (depois[0] !== antes[1] || depois[1] !== antes[0]) throw new Error('tela: ' + depois.join('|'));
        await page.waitForFunction(() => /Ordem salva/.test(document.querySelector('#svSt').textContent), null, { timeout: 5000 });
        const banco = await avulsos(); if (banco[0] !== antes[1] || banco[1] !== antes[0]) throw new Error('banco: ' + banco.join('|'));
        const tipos = (await q('select is_clube c, is_adicional a from ag_servicos order by ordem, nome')).map(x => x.c ? 'c' : x.a ? 'd' : 'a').join('');
        if (!/^c*a*d*$/.test(tipos)) throw new Error('grupos misturados: ' + tipos);
        await page.click('#svOrd'); await page.waitForFunction(() => !document.querySelector('#main [data-dn]'));
        await page.reload(); await page.waitForSelector('#svOrd');
        if ((await nomes())[1][0] !== antes[1]) throw new Error('não ficou depois de recarregar: ' + (await nomes())[1].join('|'));
        await page.click('#svOrd'); await page.waitForSelector(`#main [data-up="${id0}"]`);
        await page.click(`#main [data-up="${id0}"]`); await page.click('#svOrd'); await toast(/Ordem dos serviços salva/);
        if ((await avulsos()).join('|') !== antes.join('|')) throw new Error('não voltou: ' + (await avulsos()).join('|'));
      });
      await passo('profissional: Davi não faz Luzes, Caique faz em 60 min (ficha, aba Serviços)', async () => {
        await page.goto(HOST + '#profissionais'); await page.click(`#pfL [data-b="${DAVI}"]`);
        const sid = (await q("select id from ag_servicos where nome='Luzes Teste'"))[0].id;
        await page.click('#pfTabs [data-a="sv"]'); await page.uncheck(`[data-faz="${sid}"]`); await page.click('#pfOk'); await toast(/Profissional salvo/);
        await page.click(`#pfL [data-b="${CAIQUE}"]`); await page.click('#pfTabs [data-a="sv"]'); await page.fill(`[data-dur="${sid}"]`, '60'); await page.click('#pfOk'); await toast(/Profissional salvo/);
        const r = await q('select barbeiro_id, faz, duracao_min from ag_barbeiro_servico where servico_id=$1', [sid]);
        const d = r.find(x => x.barbeiro_id === DAVI), c = r.find(x => x.barbeiro_id === CAIQUE);
        if (!d || d.faz !== false || !c || c.duracao_min !== 60) throw new Error(JSON.stringify(r));
      });
      await passo('funcionamento: sábado do Davi vira 08:30–13:00 e copia pro Zé', async () => {
        await page.goto(HOST + '#funcionamento'); await page.click(`#fuC [data-b="${DAVI}"]`);
        await page.waitForSelector('#fuD .diaH');
        const sab = (await page.$$('#fuD .diaH'))[5];
        const ins = await sab.$$('input[type=time]');
        // remove o 2º intervalo e muda o fim do 1º
        const xs = await sab.$$('[data-x]'); if (xs.length > 1) await xs[1].click();
        const sab2 = (await page.$$('#fuD .diaH'))[5]; const ins2 = await sab2.$$('input[type=time]');
        await ins2[1].fill('13:00'); await ins2[1].dispatchEvent('change');
        const ze = (await q("select id from ag_barbeiros where nome like 'Z%'"))[0].id;
        await page.click(`#fuR [data-r="${ze}"]`); await page.click('#fuOk'); await confirma(0); await toast(/Horário salvo/);
        const h = await q("select b.nome, to_char(h.fim,'HH24:MI') f from ag_horarios h join ag_barbeiros b on b.id=h.barbeiro_id where h.dow=6 and b.id in ($1,$2)", [DAVI, ze]);
        if (h.length !== 2 || h.some(x => x.f !== '13:00')) throw new Error(JSON.stringify(h));
      });
      await passo('profissional: novo, com WhatsApp e "Aplicar a todos" (segunda a sexta)', async () => {
        await page.goto(HOST + '#profissionais'); await page.click('#fabPf'); await page.waitForSelector('#bN');
        await page.fill('#bN', 'Novato Teste'); await page.fill('#bT', '359999901');
        await page.click('#pfOk'); await page.waitForFunction(() => /WhatsApp do profissional inválido/.test(document.querySelector('#pfE').textContent));
        await page.fill('#bT', '35999990122');
        if ((await page.inputValue('#bT')) !== '(35) 99999-0122') throw new Error('máscara: ' + await page.inputValue('#bT'));
        await page.click('#pfTabs [data-a="hor"]'); await page.waitForSelector('#pfH .diaH');
        // segunda: deixa só um intervalo, 09:00–18:00
        for (let i = 0; i < 4; i++){ const xs = await (await page.$$('#pfH .diaH'))[0].$$('[data-x]'); if (xs.length <= 1) break; await xs[xs.length - 1].click(); }
        const seg = (await page.$$('#pfH .diaH'))[0]; const ins = await seg.$$('input[type=time]');
        await ins[0].fill('09:00'); await ins[0].dispatchEvent('change'); await ins[1].fill('18:00'); await ins[1].dispatchEvent('change');
        await (await page.$$('#pfH .diaH'))[0].$eval('[data-todos]', b => b.click());
        await page.waitForSelector('.ov:has-text("Aplicar a todos os dias")'); await confirma(1); await toast(/copiado/);
        const dias = await page.$$eval('#pfH .diaH', els => els.map(e => [...e.querySelectorAll('input[type=time]')].map(x => x.value).join('-')));
        if (dias.slice(0, 5).some(d => d !== '09:00-18:00')) throw new Error('segunda a sexta: ' + dias.join(' | '));
        await page.click('#pfOk'); await toast(/Profissional criado/);
        const b = await q("select id, telefone from ag_barbeiros where nome = 'Novato Teste'");
        if (b.length !== 1 || !/99990122$/.test((b[0].telefone || '').replace(/\D/g, ''))) throw new Error(JSON.stringify(b));
        const hs = await q("select dow, to_char(inicio,'HH24:MI') i, to_char(fim,'HH24:MI') f from ag_horarios where barbeiro_id = $1 and dow between 1 and 5 order by dow", [b[0].id]);
        if (hs.length !== 5 || hs.some(x => x.i !== '09:00' || x.f !== '18:00')) throw new Error(JSON.stringify(hs));
        if (!/Sem acesso ao painel/.test(await page.textContent(`#pfL [data-b="${b[0].id}"]`))) throw new Error('lista sem a etiqueta de acesso');
        await q('update ag_barbeiros set ativo = false where id = $1', [b[0].id]);   // não muda as colunas da agenda nos passos seguintes
      });
      const NOVO = (await q("select ag_chave('35999990050') c"))[0].c, BELT = (await q("select ag_chave('35999990061') c"))[0].c;
      // linha da ficha (aba Cobranças) cuja etiqueta de situação bate com o texto
      const linhaFicha = st => page.$$eval('#fT [data-c]', (els, st) => { const e = els.find(x => x.querySelector('.rt2 .tag') && x.querySelector('.rt2 .tag').textContent.trim() === st); return e ? e.dataset.c : null; }, st);
      await passo('clube: tela nova com resumo, quadros e gráfico', async () => {
        await page.goto(HOST + '#clube'); await page.waitForSelector('#cbRes .cbl'); await page.waitForSelector('#coL .list, #coL .empty');
        const n = await page.$$eval('#cbCar > .card', e => e.length); if (n !== 4) throw new Error('quadros=' + n);
        await page.waitForSelector('#pnA svg'); await page.waitForSelector('#pnB svg');
        const abas = await page.$$eval('#cbTabs button', e => e.map(x => x.textContent.trim()).join('|')); if (abas !== 'Cobranças|Contratos|Planos|Recebimentos|Mensagens') throw new Error(abas);
        if (!(await page.$('#cbMeses .mchip.on.hoje'))) throw new Error('mês atual não está marcado na faixa');
        if (await page.$('#cbAlerta .alerta')) throw new Error('aviso de vencidas sem nenhuma vencida');
      });
      await passo('clube: novo assinante pelo passo a passo', async () => {
        await page.click('#cbNovo'); await page.waitForSelector('.ov #wA'); await page.click('.ov #wN'); await page.waitForSelector('.ov #wNo');
        await page.click('.ov #wN'); if (!/nome é obrigatório/.test(await page.textContent('.ov #wE'))) throw new Error('sem aviso de nome');
        await page.fill('.ov #wNo', 'Assinante Novo'); await page.fill('.ov #wTe', '3599999');
        await page.click('.ov #wN'); if (!/Telefone inválido/.test(await page.textContent('.ov #wE'))) throw new Error('sem aviso de telefone');
        await page.fill('.ov #wTe', '35999990050');
        for (let i = 0; i < 6 && !/^Cabelo \(/.test(await page.textContent('.ov .plsel .pc b')); i++) await page.click('.ov #wPp');
        if (!/^Cabelo \(/.test(await page.textContent('.ov .plsel .pc b'))) throw new Error('não achei o plano Cabelo');
        await page.click('.ov #wN'); await page.waitForSelector('.ov [data-c="manual"]');
        await page.click('.ov [data-c="manual"]'); await page.selectOption('.ov #wFp', 'pix'); await setData('.ov #wDe', DESDE);
        if (await page.inputValue('.ov #wDi') !== '10') throw new Error('o dia do vencimento não veio da data: ' + await page.inputValue('.ov #wDi'));
        await espera(250); await page.screenshot({ path: OUT + 'admin-clube-novo.png' });
        await page.click('.ov #wOk'); await toast(/Assinante cadastrado/); await semModal();
        await page.waitForFunction(() => { const h = document.querySelector('#fichaBox .fh h2'); return h && h.textContent === 'Assinante Novo'; });
        const a = await q("select status, cobranca, forma_pagamento f, to_char(desde,'YYYY-MM-DD') d, dia_vencimento dv, importado from ag_assinantes where telefone_chave=$1", [NOVO]);
        if (a.length !== 1 || a[0].status !== 'ativo' || a[0].cobranca !== 'manual' || a[0].f !== 'pix' || a[0].d !== DESDE || a[0].dv !== 10 || a[0].importado) throw new Error(JSON.stringify(a));
        await page.waitForSelector('#fT [data-c]');
        const t = await page.textContent('#fichaBox'); if (!/Primeira transação/.test(t) || !/Indeterminado/.test(t) || !/Manual/.test(t)) throw new Error('contrato incompleto na ficha');
        if (!(await page.$('#fT .it.prox'))) throw new Error('próxima cobrança não destacada');
      });
      await passo('clube: receber cobrança vencida e desfazer', async () => {
        const i = await linhaFicha('Vencida'); if (i == null) throw new Error('nenhuma vencida na ficha');
        await page.click(`#fT [data-c="${i}"]`); await page.waitForSelector('.ov #cgOk');
        await page.selectOption('.ov #cgF', 'Pix'); await espera(250); await page.screenshot({ path: OUT + 'admin-clube-cobranca.png' });
        await page.click('.ov #cgOk'); await toast(/Cobrança recebida/); await semModal();
        const p = await q("select c.receb_id, r.valor::text v, r.forma_nome f from ag_cobrancas c join ag_clube_receb r on r.id = c.receb_id where c.assinante_chave=$1 and c.status='paga'", [NOVO]);
        if (p.length !== 1 || p[0].v !== '79.90' || p[0].f !== 'Pix') throw new Error('recebimento: ' + JSON.stringify(p));
        await page.waitForFunction(() => [...document.querySelectorAll('#fT [data-c] .rt2 .tag')].some(t => t.textContent.trim() === 'Recebida'));
        const j = await linhaFicha('Recebida'); await page.click(`#fT [data-c="${j}"]`); await page.waitForSelector('.ov #cgDes');
        await page.click('.ov #cgDes'); await confirma(0); await toast(/Recebimento desfeito/); await semModal();
        const d = await q("select (select count(*)::int from ag_cobrancas where assinante_chave=$1 and status='paga') pagas, (select count(*)::int from ag_clube_receb where id=$2) receb", [NOVO, p[0].receb_id]);
        if (d[0].pagas !== 0 || d[0].receb !== 0) throw new Error('desfazer: ' + JSON.stringify(d));
      });
      await passo('clube: cobrança avulsa e editar contrato', async () => {
        await page.waitForSelector('#fAv'); await page.click('#fAv'); await page.waitForSelector('.ov #avOk');
        await page.fill('.ov #avV', '25,00'); await page.fill('.ov #avX', 'Pomada'); await page.click('.ov #avOk'); await toast(/Cobrança criada/); await semModal();
        await page.waitForFunction(() => /Pomada/.test(document.querySelector('#fT').textContent));
        const a = await q("select valor::text v, status from ag_cobrancas where assinante_chave=$1 and tipo='avulsa'", [NOVO]); if (a.length !== 1 || a[0].v !== '25.00') throw new Error(JSON.stringify(a));
        await page.click('#fEd'); await page.waitForSelector('.ov #eOk');
        await page.fill('.ov #eO', 'Paga no começo do mês'); await page.click('.ov #eOk'); await toast(/Contrato salvo/); await semModal();
        await page.waitForFunction(() => /Paga no começo do mês/.test(document.querySelector('#fichaBox').textContent));
        const o = await q('select obs from ag_assinantes where telefone_chave=$1', [NOVO]); if (o[0].obs !== 'Paga no começo do mês') throw new Error(JSON.stringify(o));
        await espera(250); await page.screenshot({ path: OUT + 'admin-clube-ficha.png', fullPage: true });
      });
      await passo('clube: aviso de vencidas e quadros levam à lista filtrada', async () => {
        await page.click('#fVolta'); await page.waitForSelector('#cbAlerta .alerta');
        await page.click('#alVer'); await page.waitForSelector('#coF .on[data-f="vencidas"]'); await page.waitForSelector('.perpill');
        await page.waitForFunction(() => /Assinante Novo/.test(document.querySelector('#coL').textContent));
        await page.click('#cbPerX'); await page.waitForSelector('#cbMeses .mchip.on.hoje');
        await page.waitForSelector('#cbRes .cbl[data-f="a_receber"]'); await page.click('#cbRes .cbl[data-f="a_receber"]');
        await page.waitForSelector('#coF .on[data-f="a_receber"]');
        await page.waitForFunction(() => /Pomada/.test(document.querySelector('#coL').textContent));
        await page.click('#coF [data-f="todas"]'); await page.waitForSelector('#coF .on[data-f="todas"]'); await page.waitForSelector('#coL .list');
        await espera(300); await page.screenshot({ path: OUT + 'admin-clube.png', fullPage: true });
      });
      await passo('clube: "Hoje" mostra só os vencimentos do dia, anda de dia em dia e volta para o mês', async () => {
        await page.click('#cbHoje'); await page.waitForSelector('#cbDiaR'); await page.waitForSelector('#coF .pill');
        const h = await page.evaluate(() => hojeSP()); const conta = async d => (await q("select jsonb_array_length(ag_adm($1,$2,'cobrancas', jsonb_build_object('de',$3::text,'ate',$3::text))->'itens') n", [BARBEARIA, PIN, d]))[0].n;
        const tela = async () => page.$$eval('#coL [data-c]', e => e.length);
        if (await tela() !== await conta(h)) throw new Error('hoje: ' + await tela() + ' x ' + await conta(h)); if (!/Vencem hoje/.test(await page.textContent('.perpill'))) throw new Error('faixa');
        if (+(await page.textContent('#cbDiaR .kpi .v')) !== await conta(h)) throw new Error('total do dia');
        await espera(200); await page.screenshot({ path: OUT + 'admin-clube-hoje.png' });
        await page.click('[data-cbd="-1"]'); await page.waitForSelector('#cbDiaR'); await page.waitForSelector('#coF .pill');
        const ont = await page.evaluate(() => addD(hojeSP(), -1)); if (await page.evaluate(() => CB.de) !== ont || await tela() !== await conta(ont)) throw new Error('ontem');
        await page.click('#cbHoje'); await page.waitForSelector('#cbHoje.on'); await page.click('#cbHoje'); await page.waitForSelector('#cbMeses .mchip.on.hoje'); await page.waitForSelector('#cbCar'); await page.waitForSelector('#coL .list');
      });
      await passo('clube: importar lista pela aba Contratos', async () => {
        await page.click('#cbTabs [data-a="contratos"]'); await page.waitForSelector('#aL .list');
        await page.click('#aImp'); await page.fill('.ov #iT', 'Fulano Import; (35) 99999-0060; CABELO + BARBA CLUBE; 01/10/2026\nBeltrano; 35 99999-0061; BARBA CLUBE');
        await page.waitForFunction(() => /1 com data de início/.test(document.querySelector('.ov #iP').textContent));
        await page.click('.ov #iOk'); await page.waitForSelector('.ov [data-i]'); const t = await page.textContent('.ov .sheet');
        if (!/2 novo/.test(t)) throw new Error(t); await confirma(0); await semModal();
        const n = await q("select count(*)::int n from ag_assinantes where status='ativo'"); if (n[0].n !== 5) throw new Error('ativos=' + n[0].n);
        const d = await q("select to_char(desde,'YYYY-MM-DD') d, importado from ag_assinantes where telefone_chave=ag_chave('35999990060')");
        if (d[0].d !== '2026-10-01' || d[0].importado) throw new Error('data de início: ' + JSON.stringify(d));
        // o Assinante Novo (manual) está com mensalidade vencida: conta em "Inadimplentes" e não em "Ativos" (033)
        await page.waitForFunction(() => /Ativos 4/.test(document.querySelector('#aS [data-s="ativo"]').textContent) && /Inadimplentes 1/.test(document.querySelector('#aS [data-s="inadimplente"]').textContent));
        await page.waitForFunction(k => { const e = document.querySelector(`#aL [data-a="${k}"]`); return e && /Inadimplente/.test(e.querySelector('.rt2').textContent); }, NOVO);
        await page.click(`#aL [data-a="${BELT}"]`); await page.waitForFunction(() => { const h = document.querySelector('#fichaBox .fh h2'); return h && h.textContent === 'Beltrano'; });
        if (!/não informada/.test(await page.textContent('#fichaBox'))) throw new Error('importado sem data deveria dizer "não informada"');
        await page.click('#fVolta'); await page.waitForSelector('#cbTabs .on[data-a="contratos"]');
      });
      // 040: plano de cortesia (valor zero). O assinante de mentira sai no fim, para não mudar as contagens dos passos seguintes.
      await passo('clube: cadastrar assinante de cortesia (sem cobrança) e ver na lista e na ficha', async () => {
        const CT = (await q("select ag_chave('35999990560') c"))[0].c;
        await page.click('#cbNovo'); await page.waitForSelector('.ov #wA'); await page.click('.ov #wN'); await page.waitForSelector('.ov #wNo');
        await page.fill('.ov #wNo', 'Cortesia Colaborador'); await page.fill('.ov #wTe', '35999990560');
        const preco = await page.inputValue('.ov #wVa');
        await page.check('.ov #wCt');
        await page.waitForFunction(() => { const v = document.querySelector('.ov #wVa'); return v && v.disabled && v.value === '0,00' && /Concluir/.test(document.querySelector('.ov #wN').textContent); });
        if (await page.inputValue('.ov #wNo') !== 'Cortesia Colaborador') throw new Error('o nome sumiu ao marcar a cortesia');
        await page.uncheck('.ov #wCt');
        await page.waitForFunction(p => { const v = document.querySelector('.ov #wVa'); return v && !v.disabled && v.value === p && /Continuar/.test(document.querySelector('.ov #wN').textContent); }, preco);
        await page.check('.ov #wCt'); await page.waitForFunction(() => document.querySelector('.ov #wVa').disabled);
        await espera(250); await page.screenshot({ path: OUT + 'admin-clube-cortesia-novo.png' });
        await page.click('.ov #wN'); await toast(/cadastrado como cortesia/); await semModal();
        await page.waitForFunction(() => { const h = document.querySelector('#fichaBox .fh h2'); return h && h.textContent === 'Cortesia Colaborador'; });
        const a = await q("select valor::text v, (cortesia_desde = ag_hoje()) hoje, cobranca, status from ag_assinantes where telefone_chave=$1", [CT]);
        if (a.length !== 1 || a[0].v !== '0.00' || !a[0].hoje || a[0].cobranca !== 'manual' || a[0].status !== 'ativo') throw new Error(JSON.stringify(a));
        await page.waitForFunction(() => /não tem mensalidade/.test(document.querySelector('#fT').textContent));
        const t = await page.textContent('#fichaBox');
        if ((await page.textContent('#fichaBox .ctr .vp')).trim() !== 'Cortesia' || !/Sem cobrança desde/.test(t)) throw new Error('ficha sem a marca de cortesia: ' + t.slice(0, 300));
        if (await page.$('#fRec')) throw new Error('cortesia não deveria ter o botão de cartão recusado');
        if (await page.$('#fT [data-c]')) throw new Error('cortesia não deveria ter cobrança');
        await espera(250); await page.screenshot({ path: OUT + 'admin-clube-cortesia-ficha.png', fullPage: true });
        await page.click('#fVolta'); await page.waitForSelector('#cbTabs .on[data-a="contratos"]');
        await page.waitForFunction(() => /Cortesias 1/.test(document.querySelector('#aS [data-s="cortesia"]').textContent) && /Ativos 5/.test(document.querySelector('#aS [data-s="ativo"]').textContent));
        await page.waitForFunction(k => { const e = document.querySelector(`#aL [data-a="${k}"]`); return e && /Cortesia/.test(e.querySelector('.rt2').textContent) && /Sem cobrança/.test(e.querySelector('.t2').textContent) && !/vencida/.test(e.textContent); }, CT);
        if (!/1 de cortesia/.test(await page.textContent('#aL .hint'))) throw new Error('resumo sem a contagem de cortesias');
        await page.click('#aS [data-s="cortesia"]');
        await page.waitForFunction(k => { const l = document.querySelectorAll('#aL [data-a]'); return l.length === 1 && l[0].dataset.a === k; }, CT);
        await espera(250); await page.screenshot({ path: OUT + 'admin-clube-cortesias.png', fullPage: true });
        await page.click('#aS [data-s=""]'); await page.waitForFunction(() => document.querySelectorAll('#aL [data-a]').length > 1);
      });
      await passo('clube: tirar a cortesia volta a cobrar, e marcar de novo zera', async () => {
        const CT = (await q("select ag_chave('35999990560') c"))[0].c;
        await page.click(`#aL [data-a="${CT}"]`); await page.waitForFunction(() => { const h = document.querySelector('#fichaBox .fh h2'); return h && h.textContent === 'Cortesia Colaborador'; });
        await page.click('#fEd'); await page.waitForSelector('.ov #eOk');
        if (!(await page.isChecked('.ov #eCt')) || !(await page.isDisabled('.ov #eV')) || await page.inputValue('.ov #eV') !== '0,00') throw new Error('contrato de cortesia deveria abrir com a caixa marcada e o valor travado');
        await page.uncheck('.ov #eCt');
        if (await page.isDisabled('.ov #eV') || await page.inputValue('.ov #eV') !== '') throw new Error('ao desmarcar, o valor deveria ficar livre e vazio (preço do plano)');
        await page.fill('.ov #eV', '59,90'); await page.click('.ov #eOk'); await toast(/voltou a ter mensalidade/); await semModal();
        await page.waitForFunction(() => /R\$\s*59,90/.test(document.querySelector('#fichaBox .ctr .vp').textContent));
        const b = await q("select valor::text v, cortesia_desde d, (select count(*)::int from ag_cob_ciclos(barbearia_id, ag_hoje() - 400, ag_hoje() - 1, telefone_chave) c where c.status = 'vencida') venc from ag_assinantes where telefone_chave=$1", [CT]);
        if (b[0].v !== '59.90' || b[0].d !== null || b[0].venc !== 0) throw new Error(JSON.stringify(b));
        await page.waitForSelector('#fT [data-c]');
        await page.click('#fEd'); await page.waitForSelector('.ov #eOk');
        if (await page.isChecked('.ov #eCt')) throw new Error('a caixa de cortesia deveria estar desmarcada');
        await page.check('.ov #eCt');
        if (!(await page.isDisabled('.ov #eV')) || await page.inputValue('.ov #eV') !== '0,00') throw new Error('ao marcar, o valor deveria travar em zero');
        await espera(250); await page.screenshot({ path: OUT + 'admin-clube-cortesia-editar.png' });
        await page.click('.ov #eOk'); await toast(/salvo como cortesia/); await semModal();
        await page.waitForFunction(() => document.querySelector('#fichaBox .ctr .vp').textContent.trim() === 'Cortesia' && !document.querySelector('#fT [data-c]'));
        const c = await q("select valor::text v, (cortesia_desde = ag_hoje()) hoje from ag_assinantes where telefone_chave=$1", [CT]);
        if (c[0].v !== '0.00' || !c[0].hoje) throw new Error(JSON.stringify(c));
        await q('delete from ag_cobrancas where assinante_chave=$1', [CT]); await q('delete from ag_assinantes where telefone_chave=$1', [CT]); await q('delete from ag_clientes where chave=$1', [CT]);
        await page.click('#fVolta'); await page.waitForSelector('#cbTabs .on[data-a="contratos"]');
        await page.waitForFunction(() => /Ativos 4/.test(document.querySelector('#aS [data-s="ativo"]').textContent) && /Cortesias 0/.test(document.querySelector('#aS [data-s="cortesia"]').textContent));
      });
      await passo('clube: lançar recebimento', async () => {
        await page.click('#cbTabs [data-a="receb"]'); await page.waitForSelector('#rL .kpi'); await page.click('#rNovo');
        await page.fill('.ov #nD', HOJE); await page.fill('.ov #nV', '1.000,00'); await page.fill('.ov #nX', 'Total dezembro'); await page.click('.ov #nOk'); await toast(/Lançado/);
        const v = await q("select valor::text v from ag_clube_receb where descricao='Total dezembro'"); if (v.length !== 1 || v[0].v !== '1000.00') throw new Error(JSON.stringify(v));
        await page.waitForFunction(() => { const k = document.querySelector('#rL .kpi'); return !!k && /1\.000,00/.test(k.textContent); });
      });
      await passo('comanda do clube: inadimplente pergunta "marcar mesmo assim?", fica vermelha e leva às cobranças', async () => {
        // o Assinante Novo paga por fora do Agenda Serviço (manual) e tem mensalidade vencida
        await page.goto(HOST + '#agenda'); await page.waitForSelector('#agCols .colb'); await setData('#dPick', QUINTA);
        await page.waitForSelector(`.slot[data-b="${DAVI}"][data-livre="11:00"]`);
        await page.click(`.slot[data-b="${DAVI}"][data-livre="11:00"]`);
        await page.fill('#fTel', '35999990050'); await page.waitForFunction(() => /Clube/.test(document.querySelector('#fCli').textContent), null, { timeout: 4000 });
        // já ao digitar o telefone aparece o aviso vermelho
        await page.waitForSelector('#fCli #fAtr'); const fa = await page.textContent('#fCli #fAtr');
        if (!/Inadimplente/.test(fa) || !/vencida/.test(fa) || !/desde \d\d\/\d\d\/\d{4}/.test(fa)) throw new Error('aviso no formulário: ' + fa);
        await page.check(`#fServs input[data-s="${CABCLUBE}"]`);
        const nAg = async () => (await q("select count(*)::int n from ag_agendamentos where cliente_chave=ag_chave('35999990050')"))[0].n;
        const antes = await nAg();
        const pergunta = () => page.waitForFunction(() => { const s = document.querySelector('.ov:last-of-type .sheet'); return s && /Cliente inadimplente/.test(s.textContent) && /Marcar mesmo assim\?/.test(s.textContent); });
        // "Voltar" não marca e mantém o formulário
        await page.click('#fOk'); await pergunta();
        const tx = await page.textContent('.ov:last-of-type .sheet'); if (!/em atraso/.test(tx) || !/R\$/.test(tx)) throw new Error('pergunta: ' + tx);
        await espera(250); await page.screenshot({ path: OUT + 'admin-inadimplente.png' });
        await confirma(1); await espera(300);
        if (await nAg() !== antes) throw new Error('marcou sem confirmar');
        if (!(await page.$('.ov #fOk'))) throw new Error('o formulário fechou ao voltar');
        // "Marcar mesmo assim" marca
        await page.click('#fOk'); await pergunta(); await confirma(0); await toast(/Agendado/); await semModal();
        if (await nAg() !== antes + 1) throw new Error('não marcou depois de confirmar');
        const ev = await page.waitForSelector('#agCols .ev.conf.venc:has-text("Assinante Novo")');
        const bg = await ev.evaluate(e => getComputedStyle(e).backgroundColor); if (bg !== 'rgb(220, 15, 27)') throw new Error('deveria ser vermelho sólido: ' + bg);
        const tg = await ev.textContent(); if (!/Plano vencido/i.test(tg)) throw new Error('etiqueta: ' + tg);
        if (!(await ev.$('.tag.red.forte'))) throw new Error('a etiqueta de plano vencido deveria ser a forte');
        await ev.scrollIntoViewIfNeeded(); await espera(150); await ev.screenshot({ path: OUT + 'admin-card-vencido.png' });
        const rs = await page.textContent('#resumo .stt.r'); if (!/1\s*clube a cobrar/i.test(rs)) throw new Error('resumo: ' + rs);
        if (await page.$('#agCols .ev.conf:not(.venc):has-text("Assinante Novo")')) throw new Error('ficou azul');
        await ev.click(); await page.waitForSelector('.ov #agCob');
        const av = await page.textContent('.ov #agCob'); if (!/Plano vencido/.test(av) || !/Inadimplente no clube/.test(av) || !/em aberto/.test(av) || !/vencida desde/.test(av)) throw new Error('aviso: ' + av);
        // grande e no topo da comanda, antes do nome do cliente
        const topo = await page.evaluate(() => { const c = document.querySelector('.ov #agCob'), n = document.querySelector('.ov .agcli');
          return !!c && !!n && !!(c.compareDocumentPosition(n) & Node.DOCUMENT_POSITION_FOLLOWING) && c.classList.contains('forte'); });
        if (!topo) throw new Error('o aviso de plano vencido deveria ficar grande, no topo da comanda');
        if (await page.$('.ov #agCob .cbesc')) throw new Error('mostrou uma escolha que o cliente não fez');
        await espera(250); await page.screenshot({ path: OUT + 'admin-comanda-clube.png' });
        await page.click('.ov #agCob [data-a="cob"]'); await semModal();
        await page.waitForFunction(() => { const h = document.querySelector('#fichaBox .fh h2'); return location.hash === '#clube' && h && h.textContent === 'Assinante Novo'; });
        await page.waitForSelector('#fT [data-c]');
      });
      await passo('comanda do clube: "Dar baixa" recebe a mensalidade pela própria comanda', async () => {
        // marcado pelo site com "Pagar na barbearia": a escolha do cliente aparece no aviso
        await q("update ag_agendamentos set obs='Mensalidade em atraso: vai pagar na barbearia' where cliente_chave=ag_chave('35999990050') and status='confirmado'");
        try {
          await page.goto(HOST + '#agenda'); await page.waitForSelector('#agCols .colb'); await setData('#dPick', QUINTA);
          await (await page.waitForSelector('#agCols .ev.conf.venc:has-text("Assinante Novo")')).click();
          await page.waitForSelector('.ov #agCob [data-a="baixa"]');
          const es = await page.textContent('.ov #agCob .cbesc').catch(() => ''); if (es !== 'Escolheu pagar na barbearia') throw new Error('escolha: ' + es);
        } finally {
          await q("update ag_agendamentos set obs=null where cliente_chave=ag_chave('35999990050') and status='confirmado'");
        }
        const av = await page.textContent('.ov #agCob'); const n = +((/(\d+) cobranças? em aberto/.exec(av) || [])[1] || 0); if (!n) throw new Error('aviso: ' + av);
        await espera(200); await page.screenshot({ path: OUT + 'admin-comanda-baixa.png' });
        await page.click('.ov #agCob [data-a="baixa"]');
        if (n > 1) { await page.waitForSelector('.ov:last-of-type [data-c="0"]'); await page.click('.ov:last-of-type [data-c="0"]'); }   // mais de uma: escolhe a mais antiga
        await page.waitForSelector('.ov:last-of-type #cgOk');
        await page.selectOption('.ov:last-of-type #cgF', 'Pix');
        await page.click('.ov:last-of-type #cgOk'); await toast(/Cobrança recebida/);
        // a comanda abre de novo, já sem a cobrança paga
        await page.waitForFunction(k => { const s = document.querySelector('.ov .sheet'); if (document.querySelectorAll('.ov').length !== 1 || !s || !/Assinante Novo/.test(s.textContent)) return false;
          const c = s.querySelector('#agCob'); return k ? !!c && new RegExp('^\\D*' + k + ' cobranças? em aberto').test(c.querySelector('span').textContent) : !c; }, n - 1, { timeout: 6000 });
        const p = await q("select id, forma_nome f from ag_cobrancas where assinante_chave=$1 and status='paga'", [NOVO]);
        if (p.length !== 1 || p[0].f !== 'Pix') throw new Error('baixa: ' + JSON.stringify(p));
        // desfaz para os próximos passos e volta para a ficha, como no passo anterior
        const d = await page.evaluate(id => adm('cobranca_desfazer', { id }), p[0].id); if (!d.ok) throw new Error('desfazer: ' + JSON.stringify(d));
        await page.keyboard.press('Escape'); await semModal(); await setData('#dPick', QUINTA);
        await (await page.waitForSelector('#agCols .ev.conf.venc:has-text("Assinante Novo")')).click(); await page.waitForSelector('.ov #agCob');
        await page.click('.ov #agCob [data-a="cob"]'); await semModal();
        await page.waitForFunction(() => { const h = document.querySelector('#fichaBox .fh h2'); return location.hash === '#clube' && h && h.textContent === 'Assinante Novo'; });
        await page.waitForSelector('#fT [data-c]');
      });
      await passo('comanda do clube: "Plano vencido" só com mensalidade vencida; contrato marcado como inadimplente mostra "Inadimplente"; na carência, só "Mensalidade vencida"', async () => {
        const r = await page.evaluate(() => {
          const base = { status: 'confirmado', is_clube: true, assinante: true };
          const casos = {
            so: { contrato: 'inadimplente', qtd: 0, valor: 0, vencimento: null, atrasado: true },
            futura: { contrato: 'inadimplente', qtd: 1, valor: 80, vencimento: '2099-12-21', atrasado: true },
            vencida: { contrato: 'ativo', qtd: 2, valor: 160, vencimento: '2000-01-10', atrasado: true },
            carencia: { contrato: 'ativo', qtd: 1, valor: 80, vencimento: '2000-01-10', atrasado: false } };
          const out = {};
          for (const k in casos) { const a = Object.assign({}, base, { clube_cob: casos[k] }); const d = document.createElement('div');
            d.innerHTML = tagCob(a); const tg = d.querySelector('.tag'); d.innerHTML = avisoCob(a);
            out[k] = { tag: tg && tg.textContent, forte: !!(tg && tg.classList.contains('forte')), kicker: d.querySelector('small').textContent,
              tit: d.querySelector('b').textContent, txt: d.querySelector('.ct span').textContent, faixa: d.firstElementChild.classList.contains('forte') }; }
          return out;
        });
        const ver = (k, tag, forte, tit, kicker, txt) => { const x = r[k];
          if (x.tag !== tag || x.forte !== forte || x.faixa !== forte || x.tit !== tit || x.kicker !== kicker || !txt.test(x.txt)) throw new Error(k + ': ' + JSON.stringify(x)); };
        ver('so', 'Inadimplente', true, 'Inadimplente', 'Clube', /marcado como inadimplente/);
        ver('futura', 'Inadimplente', true, 'Inadimplente', 'Clube', /1 cobrança em aberto .* vence 21\/12\/2099/);
        ver('vencida', 'Plano vencido', true, 'Plano vencido', 'Inadimplente no clube', /2 cobranças em aberto .* vencida desde 10\/01\/2000/);
        // ainda na carência: só "Mensalidade vencida", sem o destaque forte
        ver('carencia', 'Mensalidade vencida', false, 'Mensalidade vencida', 'Clube', /1 cobrança em aberto .* vencida desde 10\/01\/2000/);
      });
      await passo('cobrança: editar valor e cancelar ficam à vista (sem abas)', async () => {
        const i = await linhaFicha('Vencida'); if (i == null) throw new Error('nenhuma vencida');
        await page.click(`#fT [data-c="${i}"]`); await page.waitForSelector('.ov #cgEd');
        if (await page.$('.ov #cgSeg')) throw new Error('ainda tem as abas Pagamento/Dados');
        if (!(await page.isVisible('.ov #cgC'))) throw new Error('"Cancelar cobrança" escondido');
        await espera(250); await page.screenshot({ path: OUT + 'admin-cobranca-acoes.png' });
        await page.click('.ov #cgEd'); await page.waitForSelector('.ov #cgV', { state: 'visible' });
        if (await page.isVisible('.ov #cgOk')) throw new Error('"Marcar como recebida" continua à mostra durante a edição');
        await page.click('.ov #cgV0'); await page.waitForSelector('.ov #cgOk', { state: 'visible' });
        await page.click('.ov #cgEd'); await page.fill('.ov #cgV', '70,00'); await page.click('.ov #cgS'); await toast(/Cobrança salva/); await semModal();
        const e = await q("select status from ag_cobrancas where assinante_chave=$1 and tipo='mensalidade' and valor=70", [NOVO]); if (e.length !== 1) throw new Error('editar: ' + JSON.stringify(e));
        await page.waitForFunction(() => /70,00/.test(document.querySelector('#fT').textContent));
        const j = await linhaFicha('Vencida'); await page.click(`#fT [data-c="${j}"]`); await page.waitForSelector('.ov #cgC');
        await page.click('.ov #cgC'); await confirma(0); await toast(/Cobrança cancelada/); await semModal();
        const c = await q("select count(*)::int n from ag_cobrancas where assinante_chave=$1 and status='cancelada'", [NOVO]); if (c[0].n !== 1) throw new Error('cancelar: ' + c[0].n);
      });
      await passo('cobrança: "Cancelar cobrança e encerrar o plano" encerra, tira o contrato da lista e volta para o Clube', async () => {
        const EN = (await q("select ag_chave('35999990561') c"))[0].c;
        const r0 = (await q("select ag_adm($1,$2,'assinante_salvar', jsonb_build_object('novo',true,'nome','Encerrar Painel','telefone','35999990561','plano_id',(select id from ag_planos where barbearia_id=$1 and ativo and preco>0 order by preco, nome limit 1),'cobranca','manual','desde',(ag_hoje()-40)::text,'recorrencia','mensal','status','ativo')) r", [BARBEARIA, PIN]))[0].r;
        if (!r0.ok) throw new Error('cadastro: ' + JSON.stringify(r0));
        const sit = async () => (await q("select s.status, s.excluido, (s.cancelado_em = ag_hoje()) hoje, (s.saiu_em = ag_hoje()) saiu, (select count(*)::int from ag_cobrancas c where c.assinante_chave=s.telefone_chave and c.status='cancelada') canc, (select count(*)::int from ag_cob_ciclos($2, ag_hoje()-400, ag_hoje()+62, s.telefone_chave) c where c.status in ('vencida','aberta')) abertas from ag_assinantes s where s.telefone_chave=$1", [EN, BARBEARIA]))[0];
        await page.evaluate(k => abrirFicha(k), EN);
        await page.waitForFunction(() => { const h = document.querySelector('#fichaBox .fh h2'); return h && h.textContent === 'Encerrar Painel'; });
        await page.waitForSelector('#fT [data-c]');
        const i = await linhaFicha('Vencida'); if (i == null) throw new Error('nenhuma vencida');
        await page.click(`#fT [data-c="${i}"]`); await page.waitForSelector('.ov #cgCE');
        if (!(await page.isVisible('.ov #cgC'))) throw new Error('"Cancelar cobrança" sumiu');
        await espera(250); await page.screenshot({ path: OUT + 'admin-cobranca-encerrar.png' });
        await page.click('.ov #cgCE');
        await page.waitForFunction(() => { const s = document.querySelector('.ov:last-of-type .sheet'); return s && /encerrar o plano/.test(s.textContent) && /Encerrar Painel/.test(s.textContent) && /sai da lista/.test(s.textContent) && /contrato novo/.test(s.textContent); });
        await espera(200); await page.screenshot({ path: OUT + 'admin-cobranca-encerrar-pergunta.png' });
        await confirma(1); await espera(300);
        let s = await sit(); if (s.status !== 'ativo' || s.excluido || s.canc !== 0) throw new Error('"Voltar" mudou alguma coisa: ' + JSON.stringify(s));
        await page.click('.ov #cgCE'); await page.waitForFunction(() => { const x = document.querySelector('.ov:last-of-type .sheet'); return x && /encerrar o plano/.test(x.textContent); });
        await confirma(0); await toast(/plano encerrado\. O contrato saiu da lista/); await semModal();
        s = await sit(); if (s.status !== 'cancelado' || !s.excluido || !s.hoje || !s.saiu || s.abertas !== 0) throw new Error('depois de encerrar: ' + JSON.stringify(s));
        // a ficha fecha sozinha e o contrato não aparece mais em Contratos
        await page.waitForFunction(() => !document.querySelector('#fichaBox') && document.querySelector('#cbTabs'));
        await page.click('#cbTabs [data-a="contratos"]'); await page.waitForSelector('#aL');
        await page.waitForFunction(() => document.querySelector('#aS [data-s="ativo"] b'));
        if (await page.$(`#aL [data-a="${EN}"]`)) throw new Error('o contrato encerrado continua na lista');
        await q('delete from ag_cobrancas where assinante_chave=$1', [EN]); await q('delete from ag_assinantes where telefone_chave=$1', [EN]); await q('delete from ag_clientes where chave=$1', [EN]);
      });
      await passo('contrato: "Encerrar contrato" tira da lista, o que foi pago continua em Cobranças e a volta é um contrato novo', async () => {
        const VO = (await q("select ag_chave('35999990518') c"))[0].c;
        const novo = async () => (await q("select ag_adm($1,$2,'assinante_salvar', jsonb_build_object('novo',true,'nome','Volta Painel','telefone','35999990518','plano_id',(select id from ag_planos where barbearia_id=$1 and ativo and preco>0 order by preco, nome limit 1),'cobranca','manual','desde',$3::text,'recorrencia','mensal','status','ativo')) r", [BARBEARIA, PIN, null]))[0].r;
        const r0 = (await q("select ag_adm($1,$2,'assinante_salvar', jsonb_build_object('novo',true,'nome','Volta Painel','telefone','35999990518','plano_id',(select id from ag_planos where barbearia_id=$1 and ativo and preco>0 order by preco, nome limit 1),'cobranca','manual','desde',(ag_hoje()-40)::text,'recorrencia','mensal','status','ativo')) r", [BARBEARIA, PIN]))[0].r;
        if (!r0.ok) throw new Error('cadastro: ' + JSON.stringify(r0));
        const p0 = (await q("select ag_adm($1,$2,'cobranca_pagar', jsonb_build_object('chave',$3::text,'competencia',ag_mes(ag_hoje()-40)::text,'data',ag_hoje()::text,'forma_nome','Pix')) r", [BARBEARIA, PIN, VO]))[0].r;
        if (!p0.ok) throw new Error('baixa: ' + JSON.stringify(p0));
        const sit = async () => (await q("select s.status, s.excluido, (s.saiu_em = ag_hoje()) saiu, (s.desde = ag_hoje()) de_hoje, (select count(*)::int from ag_cob_ciclos($2, ag_hoje()-400, ag_hoje()+62, s.telefone_chave) c where c.status = 'vencida') vencidas, (select count(*)::int from ag_cob_ciclos($2, ag_hoje()-400, ag_hoje()+62, s.telefone_chave) c where c.status = 'paga') pagas from ag_assinantes s where s.telefone_chave=$1", [VO, BARBEARIA]))[0];
        await page.evaluate(k => abrirFicha(k), VO);
        await page.waitForFunction(() => { const h = document.querySelector('#fichaBox .fh h2'); return h && h.textContent === 'Volta Painel'; });
        await page.click('#fEd'); await page.waitForSelector('.ov [data-st="cancelado"]');
        if (!/"Encerrado" tira o contrato da lista/.test(await page.textContent('.ov .sheet'))) throw new Error('a ficha não avisa que encerrar tira da lista');
        await page.click('.ov [data-st="cancelado"]');
        await page.waitForFunction(() => { const x = document.querySelector('.ov:last-of-type .sheet'); return x && /Encerrar o contrato/.test(x.textContent) && /sai da lista/.test(x.textContent) && /contrato novo/.test(x.textContent); });
        await espera(200); await page.screenshot({ path: OUT + 'admin-contrato-encerrar-pergunta.png' });
        await confirma(0); await toast(/Contrato encerrado\. Saiu da lista/); await semModal();
        let s = await sit(); if (s.status !== 'cancelado' || !s.excluido || !s.saiu || s.vencidas !== 0 || s.pagas !== 1) throw new Error('depois de encerrar: ' + JSON.stringify(s));
        await page.waitForFunction(() => !document.querySelector('#fichaBox') && document.querySelector('#cbTabs'));
        await page.click('#cbTabs [data-a="contratos"]'); await page.waitForSelector('#aL');
        await page.waitForFunction(() => document.querySelector('#aS [data-s="ativo"] b'));
        if (await page.$(`#aL [data-a="${VO}"]`)) throw new Error('o contrato encerrado continua na lista');
        // sem nenhum encerrado de antes, o filtro "Encerrados" some
        const sobra = (await q("select count(*)::int n from ag_assinantes where barbearia_id=$1 and not excluido and status='cancelado'", [BARBEARIA]))[0].n;
        if (sobra === 0 && await page.isVisible('#aS [data-s="cancelado"]')) throw new Error('o filtro Encerrados continua à mostra sem nenhum encerrado');
        // o que ele pagou continua em Cobranças › Recebidas, marcado como contrato encerrado
        const rec = (await q("select count(*)::int n from jsonb_array_elements(ag_adm($1,$2,'cobrancas', jsonb_build_object('de',(ag_hoje()-400)::text,'ate',ag_hoje()::text,'filtro','recebidas'))->'itens') x where x->>'chave' = $3 and x->>'assinante_status' = 'cancelado'", [BARBEARIA, PIN, VO]))[0].n;
        if (rec !== 1) throw new Error('a cobrança recebida de quem saiu não aparece: ' + rec);
        // voltou: contrato novo, de hoje, sem herdar o que ficou vencido
        const r1 = await novo(); if (!r1.ok) throw new Error('contrato novo: ' + JSON.stringify(r1));
        s = await sit(); if (s.status !== 'ativo' || s.excluido || s.saiu !== null || !s.de_hoje || s.vencidas !== 0 || s.pagas !== 1) throw new Error('contrato novo: ' + JSON.stringify(s));
        await page.evaluate(() => listarContratos());
        await page.waitForFunction(k => { const e = document.querySelector(`#aL [data-a="${k}"]`); return e && /Ativo/.test(e.querySelector('.rt2').textContent) && !/vencida/.test(e.textContent); }, VO);
        await q('delete from ag_clube_receb where assinante_chave=$1', [VO]); await q('delete from ag_cobrancas where assinante_chave=$1', [VO]); await q('delete from ag_assinantes where telefone_chave=$1', [VO]); await q('delete from ag_clientes where chave=$1', [VO]);
      });
      await passo('contratos: com a opção desligada o encerrado fica na lista; religada, "Tirar da lista" limpa os que sobraram', async () => {
        const TI = (await q("select ag_chave('35999990519') c"))[0].c;
        const antes = (await q("select count(*)::int n from ag_assinantes where barbearia_id=$1 and not excluido and status='cancelado'", [BARBEARIA]))[0].n;
        await page.goto(HOST + '#config'); await page.waitForSelector('#gEx');
        if (!(await page.isChecked('#gEx'))) throw new Error('a opção não veio ligada');
        await page.uncheck('#gEx'); await page.click('#gOk'); await toast(/Configurações salvas/);
        await page.waitForFunction(() => D.config.clube_encerrar_exclui === false);
        const r0 = (await q("select ag_adm($1,$2,'assinante_salvar', jsonb_build_object('novo',true,'nome','Tirar Painel','telefone','35999990519','plano_id',(select id from ag_planos where barbearia_id=$1 and ativo and preco>0 order by preco, nome limit 1),'cobranca','manual','desde',(ag_hoje()-40)::text,'recorrencia','mensal','status','ativo')) r", [BARBEARIA, PIN]))[0].r;
        if (!r0.ok) throw new Error('cadastro: ' + JSON.stringify(r0));
        await page.goto(HOST + '#clube'); await page.waitForSelector('#cbTabs');
        await page.evaluate(k => abrirFicha(k), TI);
        await page.waitForFunction(() => { const h = document.querySelector('#fichaBox .fh h2'); return h && h.textContent === 'Tirar Painel'; });
        await page.click('#fEd'); await page.waitForSelector('.ov [data-st="cancelado"]'); await page.click('.ov [data-st="cancelado"]');
        await page.waitForFunction(() => { const x = document.querySelector('.ov:last-of-type .sheet'); return x && /Dá para reativar depois/.test(x.textContent) && !/sai da lista/.test(x.textContent); });
        await confirma(0); await toast(/Contrato encerrado\./); await semModal();
        let s = (await q("select status, excluido, saiu_em from ag_assinantes where telefone_chave=$1", [TI]))[0];
        if (s.status !== 'cancelado' || s.excluido || s.saiu_em !== null) throw new Error('desligada: ' + JSON.stringify(s));
        await page.waitForFunction(() => /Encerrad/.test(document.querySelector('#fichaBox').textContent));
        await page.click('#fVolta'); await page.waitForSelector('#cbTabs .on[data-a="contratos"]');
        await page.waitForFunction(n => { const b = document.querySelector('#aS [data-s="cancelado"]'); return b && !b.hidden && new RegExp('Encerrados ' + n + '$').test(b.textContent.trim()); }, antes + 1);
        if (await page.$('#aTirB')) throw new Error('com a opção desligada não era para oferecer "Tirar da lista"');
        // religa: o aviso aparece e tira todos de uma vez
        await page.goto(HOST + '#config'); await page.waitForSelector('#gEx'); await page.check('#gEx'); await page.click('#gOk'); await toast(/Configurações salvas/);
        await page.waitForFunction(() => D.config.clube_encerrar_exclui === true);
        await page.goto(HOST + '#clube'); await page.waitForSelector('#cbTabs'); await page.click('#cbTabs [data-a="contratos"]');
        await page.waitForSelector('#aTirB');
        if (!new RegExp(antes + 1 === 1 ? '1 contrato encerrado' : (antes + 1) + ' contratos encerrados').test(await page.textContent('#aTir'))) throw new Error('aviso: ' + await page.textContent('#aTir'));
        await espera(200); await page.screenshot({ path: OUT + 'admin-contratos-tirar-encerrados.png' });
        await page.click('#aTirB'); await page.waitForFunction(() => { const x = document.querySelector('.ov:last-of-type .sheet'); return x && /Tirar da lista/.test(x.textContent) && /contrato novo/.test(x.textContent); });
        await confirma(1); await espera(300);
        if ((await q("select excluido from ag_assinantes where telefone_chave=$1", [TI]))[0].excluido) throw new Error('"Voltar" tirou da lista');
        await page.click('#aTirB'); await page.waitForFunction(() => { const x = document.querySelector('.ov:last-of-type .sheet'); return x && /Tirar da lista/.test(x.textContent); });
        await confirma(0); await toast(antes + 1 === 1 ? /1 contrato saiu da lista/ : /contratos saíram da lista/); await semModal();
        s = (await q("select status, excluido, (saiu_em = ag_hoje()) saiu, (select count(*)::int from ag_assinantes x where x.barbearia_id=$2 and not x.excluido and x.status='cancelado') sobra from ag_assinantes where telefone_chave=$1", [TI, BARBEARIA]))[0];
        if (!s.excluido || !s.saiu || s.sobra !== 0) throw new Error('depois de tirar: ' + JSON.stringify(s));
        await page.waitForFunction(() => { const b = document.querySelector('#aS [data-s="cancelado"]'); return b && b.hidden && !document.querySelector('#aTirB'); });
        if (await page.$(`#aL [data-a="${TI}"]`)) throw new Error('o contrato tirado continua na lista');
        await q('delete from ag_cobrancas where assinante_chave=$1', [TI]); await q('delete from ag_assinantes where telefone_chave=$1', [TI]); await q('delete from ag_clientes where chave=$1', [TI]);
      });
      await passo('fila: adicionar, abrir e agendar a partir dela', async () => {
        await page.goto(HOST + '#fila'); await page.waitForSelector('#fL'); await page.click('#topActs .icobtn');
        await page.fill('#qT', '35999990070'); await page.fill('#qN', 'Na Fila'); await setData('#qD', QUINTA);
        await page.selectOption('#qS', CORTE); await page.selectOption('#qH', 'tarde'); await page.click('#qOk'); await toast(/fila/);
        await page.waitForSelector('#fL [data-f]');
        const lin = await page.textContent('#fL'); if (!/Tarde \(12h às 17h\)/.test(lin) || !/sem preferência/.test(lin)) throw new Error('lista sem horário: ' + lin);
        await page.click('#fL [data-f]');
        const det = await page.textContent('.ov .sheet'); if (!/Horário desejado/.test(det) || !/Sem preferência/.test(det)) throw new Error('detalhe: ' + det.slice(0, 200));
        await page.click('#qAg');
        await page.selectOption('#fBarb', CAIQUE); await page.fill('#fHora', '10:00'); await page.click('#fOk'); await toast(/Agendado/);
        await page.waitForFunction(() => /Resolvido/.test(document.querySelector('#fL') ? document.querySelector('#fL').textContent : '') || /Ninguém/.test(document.querySelector('#fL') ? document.querySelector('#fL').textContent : ''), null, { timeout: 5000 });
        const f = await q("select status from ag_fila_espera where cliente_nome='Na Fila'"); if (f[0].status !== 'resolvido') throw new Error(f[0].status);
      });
      await passo('clientes: busca e histórico', async () => {
        await page.goto(HOST + '#clientes'); await page.fill('#cB', 'Teste Ponta'); await page.waitForSelector('#cL [data-c]:has-text("Teste Ponta")');
        if (!(await page.textContent('#cL [data-c]:has-text("Teste Ponta")')).includes('Cancelou 1×')) throw new Error('lista sem "Cancelou 1×"');
        await page.click('#cL [data-c]:has-text("Teste Ponta")'); await page.waitForSelector('.ov'); const t = await page.textContent('.ov .sheet'); if (!/Histórico/.test(t) || !/Cancelado/.test(t)) throw new Error('histórico incompleto');
        const pres = await page.$$eval('#kPres .cbst', e => e.map(x => x.querySelector('.k').textContent + '=' + x.querySelector('.v').textContent));
        if (!pres.includes('Cancelamentos=1') || !pres.includes('Faltas=0')) throw new Error('presença: ' + pres.join(', '));
        if (!/pelo cliente/.test(t)) throw new Error('histórico sem "pelo cliente"');
        await page.click('#kAg'); await page.waitForFunction(() => /Cancelou 1×/.test(document.querySelector('#fCli') ? document.querySelector('#fCli').textContent : ''), null, { timeout: 5000 });
        await page.click('.ov [data-x]'); await semModal();
      });
      await passo('clientes: quem veio da lista do Agenda Serviço mostra a data do último agendamento de lá, na lista e na ficha', async () => {
        const LI = (await q("select ag_chave('35999990650') c"))[0].c;
        await q("insert into ag_clientes(barbearia_id, nome, telefone, chave, nascimento, ultimo_as, ultimo_as_servico) values ($1, 'Veio Da Lista', '35999990650', $2, '2001-05-20', ag_hoje() - 400, 'CORTE DE CABELO')", [BARBEARIA, LI]);
        const dia = (await q("select to_char(ag_hoje() - 400, 'DD/MM/YYYY') d"))[0].d;
        await page.goto(HOST + '#clientes'); await page.fill('#cB', 'Veio Da Lista'); await page.waitForSelector(`#cL [data-c="${LI}"]`);
        const lin = await page.textContent(`#cL [data-c="${LI}"]`);
        if (!lin.includes('0 visita(s)') || !lin.includes('última ' + dia + ' (Agenda Serviço)')) throw new Error('lista: ' + lin);
        await page.click(`#cL [data-c="${LI}"]`); await page.waitForSelector('.ov #kAg');
        const t = await page.textContent('.ov .sheet');
        if (!t.includes('No Agenda Serviço') || !t.includes('Último agendamento em ' + dia) || !t.includes('CORTE DE CABELO')) throw new Error('ficha: ' + t.slice(0, 300));
        await espera(200); await page.screenshot({ path: OUT + 'admin-cliente-lista-agenda-servico.png' });
        await page.click('.ov [data-x]'); await semModal();
        await q('delete from ag_clientes where chave=$1', [LI]);
        await page.fill('#cB', ''); await page.waitForFunction(() => /mais recentes primeiro/.test(document.querySelector('#cL').textContent));
      });
      await passo('relatório do mês calcula sem erro', async () => {
        await page.goto(HOST + '#relatorio'); await page.waitForSelector('#rC .kpis', { timeout: 6000 });
        const t = await page.textContent('#rC'); if (!/Comissões por profissional/.test(t)) throw new Error('sem tabela');
        if (!/Clube/.test(t) || !/Avulsos/.test(t)) throw new Error('sem clube/avulsos no relatório');
      });
      await passo('histórico do Agenda Serviço: meses no topo do relatório, o mês, a busca e comparar', async () => {
        // dois meses de mentira (outubro e novembro de 2026), gravados como a carga faz (fora do painel)
        const cab = (mes, fim, bruto, com) => ({ mes, inicio: mes + '-01', fim, arquivo: 'Relatório de teste',
          resumo: [{ profissional: 'Caíque', servicos: '100.00', produtos: '30.00', assinaturas: '200.00', bruto: String(bruto - 20), comissoes: String(com - 4), liquido: String(bruto - 20 - com + 4) },
                   { profissional: 'Casa Teste', servicos: '0.00', produtos: '20.00', assinaturas: '0.00', bruto: '20.00', comissoes: '4.00', liquido: '16.00' }],
          total: { servicos: '100.00', produtos: '50.00', assinaturas: '200.00', bruto: String(bruto), comissoes: String(com), liquido: String(bruto - com) },
          formas: [{ forma: 'Pix', bruto: '120.00', taxa_pct: '0.99', liquido: '118.81' }, { forma: 'Dinheiro', bruto: '30.00', taxa_pct: '0', liquido: '30.00' }] });
        const sv = (data, hora, servico, valor, clube, cliente) => ({ data, hora, profissional: 'Caíque', servico, valor, clube, forma: clube ? '' : 'Pix', cliente });
        for (const [mes, fim, bruto, com] of [['2026-10', '2026-10-31', 320, 154], ['2026-11', '2026-11-30', 352, 160]]){
          const r = (await q('select ag_imp_mes_criar($1::uuid, $2::jsonb) r', [BARBEARIA, JSON.stringify(cab(mes, fim, bruto, com))]))[0].r;
          if (!r.ok) throw new Error('carga do mês: ' + JSON.stringify(r));
          const l = (await q('select ag_imp_linhas($1::uuid, $2::jsonb) r', [BARBEARIA, JSON.stringify({ mes_id: r.mes_id,
            servicos: [sv(mes + '-03', '09:00', '-CORTE DE CABELO', '45.00', false, 'Cliente Teste Um'), sv(mes + '-03', '10:00', 'CABELO CLUBE', '0', true, 'Cliente Teste Dois'),
                       sv(mes + '-05', '11:00', 'corte de cabelo', '55.00', false, 'Cliente Teste Um')],
            produtos: [{ data: mes + '-05', profissional: 'Caíque', produto: 'POMADA MODELADORA', qtd: 1, valor: '35.00', cliente: 'Cliente Teste Um' }] })]))[0].r;
          if (!l.ok) throw new Error('carga das linhas: ' + JSON.stringify(l));
        }
        await page.goto(HOST + '#agenda'); await page.waitForSelector('#agCols .colb, #agCols .empty');
        await page.goto(HOST + '#relatorio'); await page.waitForSelector('#rImp [data-im="2026-11-01"]');
        const pills = await page.$$eval('#rImp [data-im]', els => els.map(e => e.textContent.trim()));
        if (pills.join('|') !== 'Out/26|Nov/26|Comparar') throw new Error('meses no topo: ' + pills.join('|'));
        await page.click('#rImp [data-im="2026-11-01"]'); await page.waitForSelector('#iC .kpis');
        const nb = x => String(x).replace(/\u00a0/g, ' ');   // o R$ do painel vem com espaço que não quebra
        const t = nb(await page.textContent('#iC'));
        for (const x of ['novembro de 2026 · Agenda Serviço', 'R$ 352,00', 'R$ 160,00', 'Por profissional', 'Caíque', 'Casa Teste', 'Formas de pagamento', 'Dias da semana', 'Serviços mais feitos', 'POMADA MODELADORA'])
          if (!t.includes(x)) throw new Error('faltou "' + x + '" na tela do mês');
        // fica pra casa = líquido (352 − 160 = 192) − taxas (1,19) = 190,81
        const casa = (await page.$$eval('#iC .kpi.dest', els => els.map(e => e.textContent))).map(nb);
        if (!casa.some(x => /Fica pra casa/.test(x) && x.includes('R$ 190,81'))) throw new Error('fica pra casa: ' + casa.join(' | '));
        if (/Produtos: os itens do relatório somam/.test(t)) throw new Error('aviso de produtos indevido (a tabela soma menos que a página 1)');
        const top = await page.$$eval('#iC .card', cs => { const c = cs.find(x => /Serviços mais feitos/.test(x.textContent)); return c ? c.querySelector('.kv').textContent : ''; }).then(nb);
        if (!/CORTE DE CABELO/i.test(top) || !/2x/.test(top) || !top.includes('R$ 100,00')) throw new Error('serviço mais feito: ' + top);
        await page.screenshot({ path: OUT + 'admin-historico-mes.png', fullPage: true });
        await page.fill('#iQ', 'x'); await page.click('#iQb'); await page.waitForSelector('#iQr .err');
        await page.fill('#iQ', 'teste um'); await page.press('#iQ', 'Enter'); await page.waitForSelector('#iQr table');
        let n = await page.$$eval('#iQr table tr', els => els.length - 1);
        if (n !== 3) throw new Error('busca no mês: ' + n + ' linhas');
        await page.selectOption('#iQm', 'todos'); await page.click('#iQb'); await page.waitForFunction(() => document.querySelectorAll('#iQr table tr').length === 7);
        const t2 = await page.textContent('#iQr'); if (!/6 encontradas/.test(t2) || !/Produto/.test(t2)) throw new Error('busca em todos os meses: ' + t2.slice(0, 200));
        await page.click('#rImp [data-im="cmp"]'); await page.waitForSelector('#iC .wt');
        const t3 = nb(await page.textContent('#iC'));
        for (const x of ['Mês a mês', 'Out/26', 'Nov/26', '+10,0%', 'Atendimentos por profissional', 'Faturamento bruto por profissional'])
          if (!t3.includes(x)) throw new Error('faltou "' + x + '" em comparar');
        await page.screenshot({ path: OUT + 'admin-historico-comparar.png', fullPage: true });
        await page.click('#iVolta'); await page.waitForSelector('#rC .kpis');
        if (!(await page.$('#rImp [data-im="2026-10-01"]'))) throw new Error('a barra dos meses sumiu ao voltar');
      });
      await passo('histórico do Agenda Serviço: dono apaga um mês e o relatório volta a mostrar só o outro', async () => {
        await page.click('#rImp [data-im="2026-10-01"]'); await page.waitForSelector('#iDel');
        await page.click('#iDel'); await page.waitForSelector('.ov [data-i="0"]'); await confirma(0); await toast(/apagado/);
        await page.waitForSelector('#iC .wt'); await page.waitForFunction(() => /novembro de 2026/.test((document.querySelector('#iC .wt') || {}).textContent || ''));
        const pills = await page.$$eval('#rImp [data-im]', els => els.map(e => e.textContent.trim()));
        if (pills.join('|') !== 'Nov/26') throw new Error('meses depois de apagar: ' + pills.join('|'));
        const n = await q("select count(*)::int n from ag_imp_meses"); if (n[0].n !== 1) throw new Error('meses no banco: ' + n[0].n);
        const s = await q("select count(*)::int n from ag_imp_servicos"); if (s[0].n !== 3) throw new Error('linhas no banco: ' + s[0].n);
        await page.click('#iVolta'); await page.waitForSelector('#rC .kpis');
      });
      await passo('histórico do Agenda Serviço: aba Comandas, levar o mês para a agenda, comanda só para consulta e tirar', async () => {
        const nb = x => String(x).replace(/\u00a0/g, ' ');
        // uma venda sem atendimento em 05/11, de quem não está em Profissionais: vira venda da barbearia, só para consulta
        const mid = (await q("select id from ag_imp_meses where mes = '2026-11-01'"))[0].id;
        // e um atendimento da Casa Teste com um nome comprido e sem espaço, para ver se a linha quebra no celular
        const longo = 'CABELO+BARBA+SOBRANCELHA+PEZINHO+HIDRATACAO';
        const lv = (await q('select ag_imp_linhas($1::uuid, $2::jsonb) r', [BARBEARIA, JSON.stringify({ mes_id: mid,
          servicos: [{ data: '2026-11-05', hora: '15:00', profissional: 'Casa Teste', servico: longo, valor: '25.00', clube: false, forma: 'Pix', cliente: 'Cliente Teste Quatro' }],
          produtos: [{ data: '2026-11-05', profissional: 'Casa Teste', produto: 'OLEO DE BARBA', qtd: 1, valor: '20.00', cliente: 'Cliente Teste Tres' }] })]))[0].r;
        if (!lv.ok) throw new Error('carga da venda sem atendimento: ' + JSON.stringify(lv));
        await page.click('#rImp [data-im="2026-11-01"]'); await page.waitForSelector('#iAba');
        const c0 = nb(await page.textContent('#iAg'));
        if (!/ainda não estão na agenda/.test(c0) || !(await page.$('#iLev'))) throw new Error('caixa "Comandas na agenda": ' + c0.slice(0, 200));
        await page.click('#iAba [data-a="comandas"]'); await page.waitForSelector('#iX .dbar');
        let t = nb(await page.textContent('#iX'));
        // abre no último dia com lançamento: 05/11, o corte de R$ 55 e a pomada de R$ 35 do mesmo cliente
        for (const x of ['05/11/2026', 'Cliente Teste Um', 'corte de cabelo', 'POMADA MODELADORA', 'R$ 35,00', 'R$ 90,00', 'Pix'])
          if (!t.includes(x)) throw new Error('faltou "' + x + '" no dia 05/11: ' + t.slice(0, 300));
        if (!t.includes('Fora de Profissionais') || !t.includes('OLEO DE BARBA') || !t.includes(longo)) throw new Error('venda e atendimento da Casa Teste no dia 05/11: ' + t.slice(0, 300));
        // no celular, o card de quem não está em Profissionais não passa da largura da tela
        await page.setViewportSize({ width: 390, height: 844 });
        await page.waitForTimeout(400); // o menu lateral leva 0,22 s para recolher quando a tela fica estreita
        const sobra = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        await page.screenshot({ path: OUT + 'admin-historico-comandas-celular.png', fullPage: true });
        await page.setViewportSize({ width: 1280, height: 900 });
        if (sobra > 1) throw new Error('a aba Comandas passa da largura do celular em ' + sobra + ' px');
        const op = await page.$$eval('#icD option', els => els.map(e => e.value));
        if (op.join('|') !== '2026-11-03|2026-11-05') throw new Error('dias para escolher: ' + op.join('|'));
        await page.click('#icP'); await page.waitForFunction(() => /03\/11\/2026/.test((document.querySelector('#iX .dlab') || {}).textContent || ''));
        t = nb(await page.textContent('#iX'));
        for (const x of ['09:00', '10:00', 'Cliente Teste Dois', 'CABELO CLUBE', 'Clube', 'R$ 45,00'])
          if (!t.includes(x)) throw new Error('faltou "' + x + '" no dia 03/11: ' + t.slice(0, 300));
        await page.screenshot({ path: OUT + 'admin-historico-comandas.png', fullPage: true });
        // levar para a agenda: 3 comandas do Caíque, sem mensagem para ninguém
        const wa0 = (await q('select count(*)::int n from ag_wa_saida'))[0].n;
        await page.click('#iLev'); await confirma(0); await toast(/3 comandas levadas para a agenda/);
        await page.waitForSelector('#iTir');
        const n1 = (await q('select count(*)::int n from ag_agendamentos where imp_mes_id is not null'))[0].n; if (n1 !== 3) throw new Error('comandas na agenda: ' + n1);
        const wa1 = (await q('select count(*)::int n from ag_wa_saida'))[0].n; if (wa1 !== wa0) throw new Error('mensagens novas na fila do WhatsApp: ' + (wa1 - wa0));
        const c1 = nb(await page.textContent('#iAg'));
        if (!/Este mês está na agenda/.test(c1) || !/3 comandas finalizadas/.test(c1)) throw new Error('caixa depois de levar: ' + c1.slice(0, 200));
        if (!(await page.$('#rImp [data-im="2026-11-01"] svg'))) throw new Error('o mês não ganhou a marca de "na agenda"');
        // ver o dia na agenda: as comandas vêm marcadas e ficam só para consulta
        await page.waitForSelector('#icAg'); await page.click('#icAg');
        await page.waitForSelector('#agCols .ev[data-ag]');
        const ev = nb(await page.textContent('#agCols'));
        if (!/Agenda Serviço/.test(ev) || !/Cliente Teste Dois/.test(ev)) throw new Error('agenda do dia 03/11: ' + ev.slice(0, 300));
        await page.click('#agCols .ev[data-ag]:has-text("Cliente Teste Um")'); await page.waitForSelector('.ov .impbx');
        const md = nb(await page.textContent('.ov .sheet'));
        if (!/Veio do Agenda Serviço/.test(md) || !/Sem telefone/.test(md) || !/Corte de cabelo/.test(md)) throw new Error('comanda: ' + md.slice(0, 300));
        for (const b of ['desf', 'obs', 'cli', 'srv', 'canccred']) if (await page.$('.ov [data-a="' + b + '"]')) throw new Error('botão que não devia aparecer: ' + b);
        if (!(await page.$('.ov [data-a="print"]'))) throw new Error('sem o botão Imprimir');
        if (/WhatsApp/.test(md)) throw new Error('seção de WhatsApp na comanda do Agenda Serviço');
        await page.screenshot({ path: OUT + 'admin-comanda-importada.png' });
        await page.keyboard.press('Escape'); await semModal();
        // relatório do sistema em novembro: conta as comandas e o clube do Agenda Serviço
        await page.goto(HOST + '#relatorio'); await page.waitForSelector('#iVolta'); await page.click('#iVolta'); await page.waitForSelector('#rC .kpis');
        await page.fill('#rDe', '2026-11-01'); await page.fill('#rAte', '2026-11-30'); await page.click('#rGo');
        await page.waitForFunction(() => /Do Agenda Serviço/.test((document.querySelector('#rC') || {}).textContent || ''), null, { timeout: 6000 });
        const rt = nb(await page.textContent('#rC'));
        if (!rt.includes('inclui R$ 200,00 do Agenda Serviço')) throw new Error('clube no relatório: ' + rt.slice(0, 400));
        // caixa do dia 05/11: o pagamento vem marcado e sem "desfazer venda"
        await page.goto(HOST + '#caixa'); await page.waitForSelector('#xD'); await setData('#xD', '2026-11-05');
        await page.waitForFunction(() => /Agenda Serviço/.test((document.querySelector('#xC') || {}).textContent || ''), null, { timeout: 6000 });
        const cx = nb(await page.textContent('#xC'));
        if (!cx.includes('R$ 85,00') || !cx.includes('R$ 20,00') || !/só para consulta/.test(cx)) throw new Error('caixa 05/11: ' + cx.slice(0, 300));
        // a venda sem atendimento também é do Agenda Serviço: sem "desfazer venda"
        const vr = (await q("select count(*)::int n from ag_pagamentos where imp_mes_id is not null and venda_ref is not null and data = '2026-11-05'"))[0].n;
        if (vr !== 1) throw new Error('venda sem atendimento no caixa: ' + vr);
        if (await page.$('#xC [data-vr]')) throw new Error('"desfazer venda" num pagamento do Agenda Serviço');
        await setData('#xD', new Date().toISOString().slice(0, 10));
        // levar de novo quando ninguém do mês está em Profissionais (o mês ainda tem produtos): "Nada para levar" e nada muda
        const idsAg = async () => (await q("select coalesce(string_agg(id::text, ',' order by id), '') s from ag_agendamentos where imp_mes_id is not null"))[0].s;
        const ids0 = await idsAg();
        await q("update ag_imp_servicos set profissional = 'Ninguém Teste' where mes_id = $1 and profissional = 'Caíque'", [mid]);
        await q("update ag_imp_produtos set profissional = 'Ninguém Teste' where mes_id = $1 and profissional = 'Caíque'", [mid]);
        await page.goto(HOST + '#relatorio'); await page.waitForSelector('#rImp [data-im="2026-11-01"]'); await page.click('#rImp [data-im="2026-11-01"]');
        await page.waitForSelector('#iLev'); await page.click('#iLev'); await confirma(0);
        await page.waitForFunction(() => /Nada para levar/.test((document.querySelector('.ov:last-of-type') || {}).textContent || ''), null, { timeout: 6000 });
        const nd = nb(await page.textContent('.ov:last-of-type'));
        if (!/Nada mudou/.test(nd) || !/Ninguém Teste \(3\)/.test(nd)) throw new Error('aviso de "nada para levar": ' + nd.slice(0, 300));
        await page.screenshot({ path: OUT + 'admin-historico-nada-para-levar.png' });
        if ((await idsAg()) !== ids0 || ids0.split(',').length !== 3) throw new Error('as comandas da agenda mudaram depois de "nada para levar"');
        await page.keyboard.press('Escape'); await semModal();
        await q("update ag_imp_servicos set profissional = 'Caíque' where mes_id = $1 and profissional = 'Ninguém Teste'", [mid]);
        await q("update ag_imp_produtos set profissional = 'Caíque' where mes_id = $1 and profissional = 'Ninguém Teste'", [mid]);
        // tirar da agenda: sai tudo e o mês continua no histórico
        await page.goto(HOST + '#relatorio'); await page.waitForSelector('#rImp [data-im="2026-11-01"]'); await page.click('#rImp [data-im="2026-11-01"]');
        await page.waitForSelector('#iTir'); await page.click('#iTir'); await confirma(0); await toast(/3 comandas saíram da agenda/);
        await page.waitForSelector('#iLev');
        const n2 = (await q('select count(*)::int n from ag_agendamentos where imp_mes_id is not null'))[0].n; if (n2 !== 0) throw new Error('comandas que ficaram: ' + n2);
        const p2 = (await q('select count(*)::int n from ag_pagamentos where imp_mes_id is not null'))[0].n; if (p2 !== 0) throw new Error('pagamentos que ficaram: ' + p2);
        const v2 = (await q('select count(*)::int n from ag_vendas_produtos where imp_mes_id is not null'))[0].n; if (v2 !== 0) throw new Error('produtos que ficaram: ' + v2);
        await page.click('#iAba [data-a="resumo"]'); await page.waitForSelector('#iX #iDel');
        await page.click('#iVolta'); await page.waitForSelector('#rC .kpis'); await page.click('#rP [data-p="mes"]'); await page.waitForSelector('#rC .kpis');
      });
      await passo('bloqueios: lista e apaga', async () => {
        await page.goto(HOST + '#bloqueios'); await page.waitForSelector('#kL [data-k]');
        const total = (await q('select count(*)::int n from ag_bloqueios'))[0].n; if (total !== 3) throw new Error('bloqueios antes=' + total);
        for (let i = 0; i < total; i++){ await page.waitForSelector('#kL [data-k]'); await page.$$eval('.toast', els => els.forEach(e => e.remove())); await page.click('#kL [data-k]'); await confirma(0); await toast(/apagado/); await semModal(); }
        const n = await q('select count(*)::int n from ag_bloqueios'); if (n[0].n !== 0) throw new Error('bloqueios=' + n[0].n);
      });
      await passo('mensagens: criar modelo livre', async () => {
        await page.goto(HOST + '#templates'); await page.click('#topActs .icobtn'); await page.fill('#tN', 'Promo teste'); await page.fill('#tX', 'Oi {primeiro_nome}, promoção!');
        const pv = await page.textContent('#tP'); if (!/Oi João/.test(pv)) throw new Error(pv); await page.click('#tOk'); await toast(/Mensagem salva/);
      });
      await passo('config: salvar regras e forma de pagamento', async () => {
        await page.goto(HOST + '#config'); await page.fill('#gL', '3'); await page.fill('#gEc', '90'); await page.click('#gOk'); await toast(/Configurações salvas/);
        const c = await q('select clube_limite, cancel_em_cima_min from ag_config'); if (c[0].clube_limite !== 3 || c[0].cancel_em_cima_min !== 90) throw new Error('config=' + JSON.stringify(c[0]));
        await page.click('#gFp [data-f]'); await page.fill('#wT', '1,5'); await page.click('#wOk'); await toast(/Forma salva/);
        await page.fill('#gL', '2'); await page.click('#gOk'); await toast(/Configurações salvas/);
      });
      await passo('config: "um serviço do clube por horário" vem ligada, desliga e liga de novo', async () => {
        await page.goto(HOST + '#config'); await page.waitForSelector('#gUm');
        if (!(await page.isChecked('#gUm'))) throw new Error('a opção deveria vir ligada');
        await page.uncheck('#gUm'); await page.click('#gOk'); await toast(/Configurações salvas/);
        if ((await q('select clube_um_servico v from ag_config'))[0].v !== false) throw new Error('não desligou');
        await page.waitForSelector('#gUm'); await page.check('#gUm'); await page.click('#gOk'); await toast(/Configurações salvas/);
        if ((await q('select clube_um_servico v from ag_config'))[0].v !== true) throw new Error('não ligou de novo');
      });
      await passo('config: link de pagamento e regras do site para quem está em atraso', async () => {
        await page.goto(HOST + '#config'); await page.waitForSelector('#gLk');
        await page.fill('#gLk', 'http://pagar.exemplo.com'); await page.click('#gOk');
        const e = await page.textContent('#gE'); if (!/https:\/\//.test(e)) throw new Error('não recusou o link http: ' + e);
        await page.fill('#gLk', 'https://pagar.exemplo.com/demoi?x=1'); await page.uncheck('#gAs'); await page.fill('#gAd', '10'); await page.fill('#gAcar', '3');
        await page.click('#gOk'); await toast(/Configurações salvas/);
        // carência do atraso (033); "Meus horários" do cliente (#gCa) não pode desligar junto
        let c = (await q('select clube_link_pagamento l, atraso_site s, atraso_dias_max d, atraso_carencia ca, cliente_area a from ag_config'))[0];
        if (c.l !== 'https://pagar.exemplo.com/demoi?x=1' || c.s !== false || c.d !== 10 || c.ca !== 3 || c.a !== true) throw new Error('config=' + JSON.stringify(c));
        await page.waitForSelector('#gLk'); if ((await page.inputValue('#gLk')) !== 'https://pagar.exemplo.com/demoi?x=1' || (await page.isChecked('#gAs')) || (await page.inputValue('#gAcar')) !== '3' || !(await page.isChecked('#gCa'))) throw new Error('não mostrou o que foi salvo');
        await page.check('#gAs'); await page.fill('#gAd', '0'); await page.fill('#gAcar', '0'); await page.click('#gOk'); await toast(/Configurações salvas/);
        c = (await q('select atraso_site s, atraso_dias_max d, atraso_carencia ca from ag_config'))[0]; if (c.s !== true || c.d !== 0 || c.ca !== 0) throw new Error('volta=' + JSON.stringify(c));
        await page.waitForSelector('#gLk'); await espera(300);
        const cfgCard = (await page.$('#gLk')).evaluateHandle(e => e.closest('.card'));
        const el = (await cfgCard).asElement(); await el.scrollIntoViewIfNeeded(); await el.screenshot({ path: OUT + 'admin-config-atraso.png' });
      });
      await passo('config: "Meus horários" do cliente (ligar, desligar e limite de remarcações)', async () => {
        const orig = (await q('select remarcar_antecedencia_min r from ag_config'))[0].r;
        await page.goto(HOST + '#config'); await page.waitForSelector('#gCa');
        if (!(await page.isChecked('#gCa')) || !(await page.isChecked('#gCc')) || !(await page.isChecked('#gCr'))) throw new Error('deveria vir tudo ligado');
        if ((await page.inputValue('#gCm')) !== '2') throw new Error('limite: ' + await page.inputValue('#gCm'));
        await page.uncheck('#gCc'); await page.fill('#gCm', '15'); await page.fill('#gR', '60');
        await page.click('#gOk'); await toast(/Configurações salvas/);
        let c = (await q('select cliente_area a, cliente_cancelar cc, cliente_remarcar cr, cliente_remarcar_max m, remarcar_antecedencia_min r from ag_config'))[0];
        if (c.a !== true || c.cc !== false || c.cr !== true || c.m !== 10 || c.r !== 60) throw new Error('config=' + JSON.stringify(c));
        await page.waitForSelector('#gCa'); if (await page.isChecked('#gCc') || (await page.inputValue('#gCm')) !== '10') throw new Error('não mostrou o que foi salvo');
        await espera(200); const card = (await (await page.$('#gCa')).evaluateHandle(e => e.closest('.card'))).asElement();
        await card.scrollIntoViewIfNeeded(); await card.screenshot({ path: OUT + 'admin-meus-horarios.png' });
        await page.check('#gCc'); await page.fill('#gCm', '2'); await page.fill('#gR', String(orig)); await page.click('#gOk'); await toast(/Configurações salvas/);
        c = (await q('select cliente_cancelar cc, cliente_remarcar_max m, remarcar_antecedencia_min r from ag_config'))[0];
        if (c.cc !== true || c.m !== 2 || c.r !== orig) throw new Error('volta=' + JSON.stringify(c));
      });
      await passo('config: Instagram e WhatsApp do site', async () => {
        await page.goto(HOST + '#config'); await page.waitForSelector('#gIg');
        if ((await page.inputValue('#gIg')) !== '@demoibarbearia' || (await page.inputValue('#gWa')) !== '')
          throw new Error('começo: ' + (await page.inputValue('#gIg')) + ' / ' + (await page.inputValue('#gWa')));
        const erroCfg = async re => { try { await page.waitForFunction(src => new RegExp(src).test(document.querySelector('#gE').textContent), re.source, { timeout: 5000 }); return true; } catch (e) { return false; } };
        await page.fill('#gIg', 'demoi barbearia'); await page.click('#gOk');
        if (!(await erroCfg(/Instagram inválido/))) throw new Error('não recusou o Instagram com espaço: ' + (await page.textContent('#gE')));
        await page.fill('#gIg', 'https://www.instagram.com/demoibarbearia?jplx=MXYzaWs3dnJ2YnAxNQ%3D%3D&utm_source=qr');
        await page.fill('#gWa', '99999-0000'); await page.click('#gOk');
        if (!(await erroCfg(/WhatsApp inválido/))) throw new Error('não recusou o WhatsApp sem DDD: ' + (await page.textContent('#gE')));
        await page.fill('#gWa', ''); await page.type('#gWa', '11900000399');
        if ((await page.inputValue('#gWa')) !== '(11) 90000-0399') throw new Error('máscara: ' + (await page.inputValue('#gWa')));
        await page.click('#gOk'); await toast(/Configurações salvas/);
        const c = (await q('select instagram i, whatsapp w from ag_config'))[0];
        if (c.i !== 'demoibarbearia' || c.w !== '5511900000399') throw new Error('config=' + JSON.stringify(c));
        await page.waitForSelector('#gWa');
        if ((await page.inputValue('#gWa')) !== '(11) 90000-0399' || (await page.inputValue('#gIg')) !== '@demoibarbearia') throw new Error('não mostrou o que foi salvo');
        await espera(200);
        const card = (await (await page.$('#gIg')).evaluateHandle(e => e.closest('.card'))).asElement();
        await card.scrollIntoViewIfNeeded(); await card.screenshot({ path: OUT + 'admin-config-redes-' + vp.nome + '.png' });
        await page.fill('#gWa', ''); await page.click('#gOk'); await toast(/Configurações salvas/);
        if ((await q('select whatsapp w from ag_config'))[0].w !== null) throw new Error('em branco não apagou o WhatsApp');
      });
      await passo('clube: link de pagamento do plano', async () => {
        await page.goto(HOST + '#clube'); await page.waitForSelector('#cbTabs'); await page.click('#cbTabs [data-a="planos"]');
        await page.click('#cbC [data-p]'); await page.waitForSelector('.ov #pL');
        await page.fill('.ov #pL', 'javascript:alert(1)'); await page.click('.ov #pOk');
        if (!/https:\/\//.test(await page.textContent('.ov #pE'))) throw new Error('não recusou o link');
        await page.fill('.ov #pL', 'https://pagar.exemplo.com/plano'); await page.click('.ov #pOk'); await toast(/Plano salvo/); await semModal();
        const n = (await q("select count(*)::int n from ag_planos where link_pagamento='https://pagar.exemplo.com/plano'"))[0].n; if (n !== 1) throw new Error('planos com o link: ' + n);
        await page.waitForSelector('#cbC [data-p]:has-text("Link de pagamento")');
        await page.click('#cbC [data-p]:has-text("Link de pagamento")'); await page.waitForSelector('.ov #pL');
        await page.fill('.ov #pL', ''); await page.click('.ov #pOk'); await toast(/Plano salvo/); await semModal();
        if ((await q('select count(*)::int n from ag_planos where link_pagamento is not null'))[0].n !== 0) throw new Error('link vazio deveria apagar');
        await page.goto(HOST + '#config'); await page.waitForSelector('#sA');
      });
      await passo('config: senha curta é recusada', async () => {
        await page.fill('#sA', '123'); await page.fill('#sN', '123'); await page.click('#sOk');
        const t = await page.textContent('#sE'); if (!/8 caracteres/.test(t)) throw new Error(t);
      });
      // ---------------- WhatsApp automático (o banco de teste não fala com a Z-API: as respostas dela são escritas à mão)
      const waCfg = async () => (await q('select ligado, modo_teste, instancia, token, client_token, teste_telefones, textos, status_conexao, status_req from ag_wa_config'))[0];
      const respZ = async () => { const c = await waCfg(); if (c && c.status_req) await q("insert into net._http_response(id, status_code, content) values ($1, 200, $2) on conflict do nothing", [c.status_req, '{"connected":true,"smartphoneConnected":true}']); };
      await passo('whatsapp: tela abre desligada, em modo de teste e com os primeiros passos', async () => {
        await page.goto(HOST + '#whatsapp'); await page.waitForSelector('#waBody .wast');
        const t = await page.textContent('#waBody'); if (!/Desligado/.test(t) || !/Primeiros passos/.test(t)) throw new Error(t.slice(0, 200));
        if (!(await page.$('#waQuem [data-q="teste"].on')) || (await page.isChecked('#waLig'))) throw new Error('deveria vir desligado e só para os números de teste');
        if (!(await page.isDisabled('#waConf'))) throw new Error('"Conferir conexão" deveria ficar apagado sem conexão');
      });
      await passo('whatsapp: ligar sem conexão é recusado', async () => {
        await page.click('#waLig'); await toast(/Conecte o WhatsApp primeiro/);
        if ((await waCfg()).ligado) throw new Error('ligou sem conexão'); if (await page.isChecked('#waLig')) throw new Error('a caixa ficou marcada');
      });
      await passo('whatsapp: salvar conexão confere o celular', async () => {
        await page.click('#waTabs [data-k="ajustes"]'); await page.waitForSelector('#waI');
        await page.click('#waCOk'); if (!/ID da instância/.test(await page.textContent('#waCE'))) throw new Error('não pediu o ID');
        await page.fill('#waI', 'INST-TESTE-123'); await page.fill('#waT', 'TOKEN-TESTE-123456'); await page.fill('#waC', 'CLIENTE-TOKEN-9876');
        await page.click('#waCOk'); await toast(/Conexão salva/);
        let ok = false;
        for (let i = 0; i < 30 && !ok; i++){ await respZ(); await espera(300); ok = await page.$$eval('.toast', els => els.some(e => /Celular: Conectado/.test(e.textContent))); }
        await toast(/Celular: Conectado/, 3000);
        const c = await waCfg(); if (c.instancia !== 'INST-TESTE-123' || c.token !== 'TOKEN-TESTE-123456' || c.client_token !== 'CLIENTE-TOKEN-9876' || c.status_conexao !== 'conectado') throw new Error(JSON.stringify(c));
        await page.waitForSelector('#waBody .tag.grn:has-text("Conectado")');
        const html = await page.content(); if (html.includes('TOKEN-TESTE-123456') || html.includes('CLIENTE-TOKEN-9876')) throw new Error('o token apareceu na página');
      });
      await passo('whatsapp: endereço do webhook, número de teste e ajustes', async () => {
        await page.click('#waTabs [data-k="ajustes"]'); await page.waitForSelector('#waH');
        const h = await page.textContent('#waH'); if (!h.includes('/functions/v1/ag-wa-webhook?b=' + BARBEARIA + '&k=')) throw new Error(h);
        if (!/termina em 3456/.test(await page.getAttribute('#waT', 'placeholder'))) throw new Error('não mostrou o fim do token');
        await page.fill('#waNT', '(11) 9000'); await page.click('#waAOk'); if (!/inválido/.test(await page.textContent('#waAE'))) throw new Error('aceitou número errado');
        await page.fill('#waNT', '(11) 90000-0301'); await page.fill('#waJf', '07:00'); await page.click('#waAOk');
        if (!/depois do horário/.test(await page.textContent('#waAE'))) throw new Error('aceitou janela invertida');
        await page.fill('#waJf', '20:00'); await page.fill('#waIv', '45'); await page.uncheck('#waCc'); await page.click('#waAOk'); await toast(/Ajustes do WhatsApp salvos/);
        const c = (await q('select teste_telefones t, intervalo_seg i, avisar_cancelado ac from ag_wa_config'))[0];
        if (JSON.stringify(c.t) !== '["11900000301"]' || c.i !== 45 || c.ac !== false) throw new Error(JSON.stringify(c));
        await page.waitForSelector('#waCc'); await page.check('#waCc'); await page.click('#waAOk'); await toast(/Ajustes do WhatsApp salvos/);
        await page.waitForSelector('#waH'); await espera(200); await page.screenshot({ path: OUT + 'admin-wa-ajustes.png', fullPage: true });
      });
      await passo('whatsapp: avisar clientes: lembrete e lembrete extra com o tempo escolhido', async () => {
        await page.click('#waTabs [data-k="ajustes"]'); await page.waitForSelector('#waLm');
        if (await page.inputValue('#waLm') !== '120') throw new Error('lembrete deveria vir 2 horas antes: ' + await page.inputValue('#waLm'));
        if (await page.inputValue('#waLx') !== '0') throw new Error('lembrete extra deveria vir desligado');
        const ops = await page.$$eval('#waLx option', os => os.map(o => o.textContent));
        for (const o of ['Desligado', '10 minutos antes', '30 minutos antes', '1 hora e 30 minutos antes', '3 horas antes', '24 horas antes', '48 horas antes', '7 dias antes'])
          if (!ops.includes(o)) throw new Error('faltou a opção ' + o + ': ' + ops.join(' | '));
        if (!(await page.isVisible('#waLmP')) || (await page.isVisible('#waLxP'))) throw new Error('prévia: só a do lembrete ligado aparece');
        // a prévia diz "hoje" ou "amanhã" conforme o tempo escolhido (horário de exemplo: quarta, 09:00)
        if (!/^Oi, João! Seu horário é hoje, às 09:00/.test(await page.textContent('#waLmP'))) throw new Error(await page.textContent('#waLmP'));
        for (const [m, re] of [['1440', /é amanhã, às 09:00/], ['10080', /é quarta-feira, 16\/12, às 09:00/], ['30', /é hoje, às 09:00/]]) {
          await page.selectOption('#waLm', m); const t = await page.textContent('#waLmP'); if (!re.test(t)) throw new Error(m + ': ' + t);
        }
        await page.selectOption('#waLx', '180');
        await page.waitForSelector('#waLxP:visible'); if (!/Posso confirmar seu horário hoje, às 09:00/.test(await page.textContent('#waLxP'))) throw new Error(await page.textContent('#waLxP'));
        await page.click('#waLxT'); await page.waitForSelector('.ov #xT');
        if (!(await page.$('.ov [data-var="valor"]')) || !(await page.$('.ov [data-var="saudacao"]'))) throw new Error('faltou {valor} ou {saudacao}');
        if (!(await page.$('.ov [data-var="link_horarios"]'))) throw new Error('faltou {link_horarios}');
        await page.fill('.ov #xT', ''); await page.click('.ov [data-var="saudacao"]'); await page.type('.ov #xT', ', {primeiro_nome}! Seu horário de amanhã fica ');
        await page.click('.ov [data-var="valor"]');
        const pv = await page.textContent('.ov #xP'); if (!/^(Bom dia|Boa tarde|Boa noite), João! Seu horário de amanhã fica R\$ 40,00$/.test(pv)) throw new Error(pv);
        await page.click('.ov #xOk'); await toast(/Texto salvo/); await semModal();
        // salvar o texto não apaga o que ainda não foi salvo nos ajustes
        if (await page.inputValue('#waLm') !== '30' || await page.inputValue('#waLx') !== '180') throw new Error('perdeu o que estava escolhido');
        await page.waitForFunction(() => /fica R\$ 40,00/.test(document.querySelector('#waLxP').textContent));
        await page.click('#waAOk'); await toast(/Ajustes do WhatsApp salvos/);
        const c = (await q('select lembrete_min m, lembrete_extra_min x, textos t from ag_wa_config'))[0];
        if (c.m !== 30 || c.x !== 180 || c.t.lembrete_extra !== '{saudacao}, {primeiro_nome}! Seu horário de amanhã fica {valor}') throw new Error(JSON.stringify(c));
        await page.waitForSelector('#waLm'); if (await page.inputValue('#waLm') !== '30') throw new Error('não voltou com 30 minutos');
        await espera(200); await (await page.$('#waBody .card:has(#waLm)')).screenshot({ path: OUT + 'admin-wa-lembretes.png' });
        await page.click('#waTabs [data-k="textos"]'); await page.waitForSelector('#waBody [data-x="lembrete_extra"]');
        if (!/Lembrete extra/.test(await page.textContent('#waBody [data-x="lembrete_extra"]'))) throw new Error('"Lembrete extra" não está em Textos');
        if (!/R\$ 84,90/.test(await page.textContent('#waBody [data-x="cobranca_dia"]'))) throw new Error('a cobrança deveria mostrar a mensalidade no {valor}');
        await page.click('#waBody [data-x="lembrete_extra"]'); await page.waitForSelector('.ov #xPad'); await page.click('.ov #xPad'); await page.click('.ov #xOk');
        await toast(/padrão restaurado/); await semModal();
        await q("select ag_x_wa_salvar($1, '{\"lembrete_min\":120,\"lembrete_extra_min\":0}'::jsonb)", [BARBEARIA]);
      });
      await passo('whatsapp: trocar para a Omni, Public Key recusada e aviso configurado sozinho', async () => {
        const SEGREDO = 'sk_painel_teste_0001_abcdef', TOKC = 'F1B29C3D4E5A6B7C8D9E0F1A2B3C4D5E';
        await page.click('#waTabs [data-k="ajustes"]'); await page.waitForSelector('#waPv [data-p="omni"]');
        if (!(await page.$('#waPv [data-p="zapi"].on'))) throw new Error('deveria vir marcada a Z-API (a conexão salva é dela)');
        await page.click('#waPv [data-p="omni"]'); await page.waitForSelector('#waPv [data-p="omni"].on');
        const lb = await page.$$eval('#waConBox label.lbl', ls => ls.map(l => l.textContent).join(' | '));
        if (!/ID do canal/.test(lb) || !/Token do canal/.test(lb) || !/Chave de API/.test(lb)) throw new Error(lb);
        if (await page.inputValue('#waI')) throw new Error('trouxe o ID da Z-API para a Omni');
        if (!/Configurar aviso na Omni/.test(await page.textContent('#waConBox'))) throw new Error('sem o botão do aviso');
        await page.fill('#waI', 'CANAL-PAINEL-1'); await page.fill('#waT', TOKC); await page.fill('#waC', 'pk_live_teste_123');
        await page.click('#waCOk'); if (!/Public Key/.test(await page.textContent('#waCE'))) throw new Error('aceitou a Public Key');
        await page.fill('#waC', SEGREDO); await page.click('#waCOk');
        await page.waitForSelector('.ov [data-i="0"]'); if (!/apagados/.test(await page.textContent('.ov:last-of-type'))) throw new Error('não avisou que apaga os dados');
        await confirma(0); await toast(/Conexão salva/);
        const respAv = async () => { const w = (await q('select webhook_req from ag_wa_config'))[0]; if (w && w.webhook_req) await q("insert into net._http_response(id, status_code, content) values ($1, 201, $2) on conflict do nothing", [w.webhook_req, '{"id":"WH-PAINEL-1","url":"x"}']); };
        let ok = false;
        for (let i = 0; i < 40 && !ok; i++){ await respZ(); await respAv(); await espera(300); ok = await page.$$eval('.toast', els => els.some(e => /Aviso configurado na Omni/.test(e.textContent))); }
        await toast(/Aviso configurado na Omni/, 3000);
        const c = (await q('select provedor, instancia, token, client_token, webhook_id, webhook_status from ag_wa_config'))[0];
        if (c.provedor !== 'omni' || c.instancia !== 'CANAL-PAINEL-1' || c.token !== TOKC || c.client_token !== SEGREDO || c.webhook_id !== 'WH-PAINEL-1' || c.webhook_status !== 'ok')
          throw new Error(JSON.stringify({ provedor: c.provedor, instancia: c.instancia, webhook_id: c.webhook_id, webhook_status: c.webhook_status }));
        const ped = (await q("select body, headers from net.pedidos where metodo='POST' and url='https://api.omni.z-api.io/v1/channels/CANAL-PAINEL-1/webhooks' order by id desc limit 1"))[0];
        if (!ped || ped.body.payloadFormat !== 'Z_API' || ped.headers.Authorization !== 'Bearer ' + SEGREDO
            || !String(ped.body.url).startsWith('https://pibuakgjfphxlhvcilwv.supabase.co/functions/v1/ag-wa-webhook?b=' + BARBEARIA + '&k='))
          throw new Error('pedido do aviso: ' + JSON.stringify(ped && ped.body));
        await page.waitForSelector('#waBody .kv:has-text("Aviso das respostas") .tag.grn');
        if (!/Celular na Omni/.test(await page.textContent('#waBody'))) throw new Error('não falou da Omni no início');
        const html = await page.content(); if (html.includes(SEGREDO) || html.includes(TOKC)) throw new Error('a chave apareceu na página');
        await page.click('#waTabs [data-k="ajustes"]'); await page.waitForSelector('#waAv');
        if (!/Configurado/.test(await page.textContent('#waConBox'))) throw new Error('ajustes sem o aviso configurado');
        if (!/termina em/.test(await page.getAttribute('#waC', 'placeholder'))) throw new Error('não mostrou o fim da chave');
        await espera(200); await page.screenshot({ path: OUT + 'admin-wa-omni.png', fullPage: true });
      });
      await passo('whatsapp: ligar em modo de teste e mandar a mensagem de teste', async () => {
        await page.click('#waTabs [data-k="inicio"]'); await page.waitForSelector('#waLig');
        await page.click('#waLig'); await toast(/Envio automático ligado/);
        let c = await waCfg(); if (!c.ligado || !c.modo_teste) throw new Error(JSON.stringify(c));
        if ((await q('select wa_aviso_site a from ag_config'))[0].a) throw new Error('em modo de teste o site não avisa');
        await page.waitForSelector('#waTst:not([disabled])'); await page.click('#waTst'); await toast(/Teste enviado/);
        const n = (await q("select count(*)::int n from ag_wa_saida where tipo='teste' and telefone like '%11900000301'"))[0].n; if (n !== 1) throw new Error('testes na fila: ' + n);
        await page.waitForSelector('#waBody .wast.tst'); await espera(200); await page.screenshot({ path: OUT + 'admin-wa-inicio.png', fullPage: true });
      });
      await passo('whatsapp: liberar para todos os clientes pede confirmação (com quantos vão receber)', async () => {
        await page.waitForSelector('#waQuem [data-q="teste"].on');
        if (!/Só o número de teste recebe/.test(await page.textContent('.waqr'))) throw new Error(await page.textContent('.waqr'));
        await page.click('#waQuem [data-q="todos"]'); await page.waitForSelector('.ov [data-i="1"]');
        const t = await page.textContent('.ov:last-of-type');
        if (!/Deixe as mensagens do Agenda Serviço ligadas/.test(t) || /desligue os lembretes/.test(t)) throw new Error('com os horários de lá de fora, deveria mandar deixar o Agenda Serviço ligado: ' + t);
        // 051: sem data escolhida, só recebe quem marcar depois de liberar (quem já está na agenda fica de fora)
        if (!/Só recebe quem marcar a partir de agora/.test(t) || !/Omni/.test(t)) throw new Error('não disse quem recebe nem por onde sai: ' + t);
        if ((await q('select avisar_auto_em a from ag_wa_config'))[0].a !== null) throw new Error('em modo de teste o momento não deveria estar gravado');
        await confirma(1); await semModal();
        if (!(await waCfg()).modo_teste) throw new Error('liberou sem confirmar'); if (!(await page.$('#waQuem [data-q="teste"].on'))) throw new Error('a escolha mudou');
        await page.click('#waQuem [data-q="todos"]'); await page.waitForSelector('.ov [data-i="0"]'); await confirma(0);
        await toast(/os clientes recebem as mensagens/);
        if ((await waCfg()).modo_teste) throw new Error('não liberou');
        const w51 = (await q('select avisar_auto_em, avisar_desde from ag_wa_config'))[0];
        if (w51.avisar_auto_em === null || w51.avisar_desde !== null) throw new Error('liberar deveria gravar o momento, sem mexer na data escolhida: ' + JSON.stringify(w51));
        if (!(await q('select wa_aviso_site a from ag_config'))[0].a) throw new Error('liberado, o site deveria avisar');
        await page.waitForSelector('#waQuem [data-q="todos"].on'); await page.waitForSelector('#waBody .wast.on');
        const h51 = await page.textContent('.waqr .hint');
        if (!/Só recebe quem marcou a partir de \d\d\/\d\d às \d\d:\d\d, quando o envio foi ligado\./.test(h51)) throw new Error('o Início não disse desde quando vale: ' + h51);
        await page.click('#waQuem [data-q="teste"]'); await toast(/Só os números de teste recebem/);
        if (!(await waCfg()).modo_teste) throw new Error('não voltou para os números de teste');
        await page.waitForSelector('#waQuem [data-q="teste"].on');
        if (!/Lembretes enviados/.test(await page.textContent('#waBody .kpis'))) throw new Error('sem o total de lembretes');
      });
      await passo('whatsapp: enviadas, ver a mensagem e não enviar a que está na fila', async () => {
        const ag = (await q("select a.id, a.cliente_chave, a.cliente_telefone from ag_agendamentos a where a.data=$1 and a.status='confirmado' order by a.inicio limit 1", [DIA]))[0];
        await q("insert into ag_wa_saida(barbearia_id, tipo, ref_id, ref_txt, chave, telefone, nome, enviar_em, validade, unico) select $1, 'lembrete_vespera', a.id, ag_wa_ref(a), a.cliente_chave, a.cliente_telefone, 'Cliente Fila', now() + interval '1 day', now() + interval '2 days', 'teste-painel-1' from ag_agendamentos a where a.id = $2",
          [BARBEARIA, ag.id]);
        await page.click('#waTabs [data-k="enviadas"]'); await page.waitForSelector('#waF');
        await page.click('#waF [data-f="pendentes"]'); await page.waitForSelector('#waBody .it:has-text("Cliente Fila")');
        await page.click('#waBody .it:has-text("Cliente Fila")'); await page.waitForSelector('.ov .wabub');
        if (!/Passando para lembrar/.test(await page.textContent('.ov .wabub'))) throw new Error('não mostrou o texto');
        await page.click('.ov #mNao'); await confirma(0); await toast(/Mensagem cancelada/);
        const st = (await q("select status from ag_wa_saida where unico='teste-painel-1'"))[0].status; if (st !== 'cancelado') throw new Error(st);
        await page.click('#waF [data-f=""]'); await page.waitForSelector('#waBody .it');
      });
      await passo('whatsapp: textos com variáveis e volta ao padrão', async () => {
        await page.click('#waTabs [data-k="textos"]'); await page.waitForSelector('#waBody [data-x="confirmacao"]');
        await page.click('#waBody [data-x="confirmacao"]'); await page.waitForSelector('.ov #xT');
        await page.fill('.ov #xT', 'Oi {primeiro_nome}! Te esperamos {quando} às '); await page.click('.ov [data-var="hora"]');
        const pv = await page.textContent('.ov #xP'); if (pv !== 'Oi João! Te esperamos amanhã às 09:00') throw new Error(pv);
        await page.click('.ov #xOk'); await toast(/Texto salvo/); await semModal();
        if ((await waCfg()).textos.confirmacao !== 'Oi {primeiro_nome}! Te esperamos {quando} às {hora}') throw new Error(JSON.stringify((await waCfg()).textos));
        await page.waitForSelector('#waBody [data-x="confirmacao"] .tag.blue'); await page.screenshot({ path: OUT + 'admin-wa-textos.png', fullPage: true });
        await page.click('#waBody [data-x="confirmacao"]'); await page.waitForSelector('.ov #xPad'); await page.click('.ov #xPad'); await page.click('.ov #xOk');
        await toast(/padrão restaurado/); await semModal();
        if ('confirmacao' in (await waCfg()).textos) throw new Error('não voltou ao padrão');
      });
      await passo('whatsapp: cliente pediu para remarcar aparece na agenda, no agendamento e em Respostas', async () => {
        const ag = (await q("select a.id, a.cliente_nome, a.cliente_chave, a.cliente_telefone from ag_agendamentos a where a.data=$1 and a.status='confirmado' order by a.inicio limit 1", [DIA]))[0];
        await q("insert into ag_wa_entrada(barbearia_id, telefone, chave, nome, texto, comando, msg_id, agendamento_id, resultado) values ($1, $2, $3, $4, '2', 'remarcar', 'MSG-PAINEL-1', $5, 'avisado')",
          [BARBEARIA, ag.cliente_telefone, ag.cliente_chave, ag.cliente_nome, ag.id]);
        await page.goto(HOST + '#agenda'); await page.waitForSelector('#agCols .colb'); await setData('#dPick', DIA);
        await page.waitForSelector(`#agCols [data-ag="${ag.id}"] .tag.amar:has-text("Quer remarcar")`);
        await page.click(`#agCols [data-ag="${ag.id}"]`); await page.waitForSelector('.ov .cma.ped'); await page.click('.ov .cma.ped'); await page.waitForSelector('.ov #agWa h4');
        const t = await page.textContent('.ov #agWa'); if (!/Respondeu 2/.test(t) || !/Equipe avisada/.test(t)) throw new Error(t);
        await page.click('.ov #agWaVisto'); await toast(/marcado como resolvido/); if (await page.$('.ov .cma.ped')) throw new Error('o ponto vermelho continuou');
        const v = (await q("select visto from ag_wa_entrada where msg_id='MSG-PAINEL-1'"))[0].visto; if (!v) throw new Error('não marcou como visto');
        await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); await semModal();
        await page.waitForFunction(id => { const e = document.querySelector(`#agCols [data-ag="${id}"]`); return e && !/Quer remarcar/.test(e.textContent); }, ag.id, { timeout: 5000 });
        await q("insert into ag_wa_entrada(barbearia_id, telefone, chave, nome, texto, comando, msg_id, resultado) values ($1, '5511900000399', '1100000399', 'Sem Horario', '3', 'cancelar', 'MSG-PAINEL-2', 'sem_dono')", [BARBEARIA]);
        await page.goto(HOST + '#whatsapp'); await page.click('#waTabs [data-k="inicio"]'); await page.waitForSelector('#waBody .it.prox:has-text("Sem Horario")');
        await page.click('#waTabs [data-k="respostas"]'); await page.waitForSelector('#waBody [data-v]');
        await page.click('#waBody .it:has-text("Sem Horario")'); await page.waitForSelector('.ov #eVis');
        if (!/Não achei um horário/.test(await page.textContent('.ov:last-of-type'))) throw new Error('não explicou o "sem horário"');
        await page.click('.ov #eVis'); await semModal(); await page.waitForFunction(() => !document.querySelector('#waBody [data-v]'), null, { timeout: 5000 });
      });
      await passo('whatsapp: ficha do cliente para e volta a enviar', async () => {
        const k = (await q("select chave, telefone from ag_clientes where telefone is not null order by nome limit 1"))[0];
        await page.evaluate(ch => abrirCliente(ch), k.chave); await page.waitForSelector('.ov #kWaL:not([hidden])');
        if (!(await page.isChecked('.ov #kWa'))) throw new Error('deveria vir marcado');
        await page.uncheck('.ov #kWa'); await toast(/não recebe mais/);
        if (!(await q('select sair from ag_wa_contatos where chave=$1', [k.chave]))[0].sair) throw new Error('não gravou o SAIR');
        await page.check('.ov #kWa'); await confirma(0); await toast(/volta a receber/);
        if ((await q('select sair from ag_wa_contatos where chave=$1', [k.chave]))[0].sair) throw new Error('não voltou');
        await page.keyboard.press('Escape'); await semModal();
      });
      await passo('whatsapp: Ajustes mostra onde ficam as mensagens do clube e leva até lá', async () => {
        await page.goto(HOST + '#whatsapp'); await page.click('#waTabs [data-k="ajustes"]'); await page.waitForSelector('#waCb');
        if (await page.$('#waBa')) throw new Error('os dias da cobrança do clube ainda estão nos Ajustes do WhatsApp');
        if (!/Clube › Mensagens/.test(await page.textContent('#waCb'))) throw new Error(await page.textContent('#waCb'));
        await page.click('#waTabs [data-k="textos"]'); await page.waitForSelector('#waBody [data-x="clube_recusa"]');
        if (!/Clube: cartão recusado/.test(await page.textContent('#waBody [data-x="clube_recusa"]'))) throw new Error('o cartão recusado não está nos textos');
        await page.click('#waTabs [data-k="ajustes"]'); await page.waitForSelector('#waCbIr');
        await page.click('#waCbIr'); await page.waitForSelector('#cbTabs [data-a="msgs"].on'); await page.waitForSelector('#cmBox .cmsg[data-t="clube_recusa"]');
      });
      const cfgClube = async () => (await q("select cobranca_antes a, cobranca_no_dia d, cobranca_depois p, to_char(cobranca_hora,'HH24:MI') h, textos->>'clube_recusa' t from ag_wa_config"))[0];
      // espera a aba Mensagens se redesenhar depois de salvar
      const cmNova = async v0 => page.waitForFunction(v => { const b = document.querySelector('#cmBox'); return b && b.dataset.v && b.dataset.v !== v; }, v0);
      await passo('clube › mensagens: dias, horário e textos do lembrete, das cobranças e do cartão recusado', async () => {
        const tipos = await page.$$eval('#cmBox .cmsg', e => e.map(x => x.dataset.t).join(','));
        if (tipos !== 'cobranca_antes,cobranca_dia,cobranca_atraso,clube_recusa') throw new Error(tipos);
        const w = await waCfg(), st = await page.textContent('#cmBox .wast b');
        if (st !== (w.modo_teste ? 'Modo de teste' : 'Ligado')) throw new Error('situação do WhatsApp: ' + st + ' ' + JSON.stringify({ modo_teste: w.modo_teste, ligado: w.ligado }));
        if (!/R\$ 84,90, vence 16\/12/.test(await page.textContent('#cmBox [data-p="cobranca_antes"]'))) throw new Error(await page.textContent('#cmBox [data-p="cobranca_antes"]'));
        const c0 = await cfgClube();
        if (await page.inputValue('#cmA') !== String(c0.a) || await page.isChecked('#cmD') !== c0.d || await page.inputValue('#cmH') !== c0.h) throw new Error('não veio como está no banco: ' + JSON.stringify(c0));
        await page.uncheck('#cmPL'); if (!(await page.isDisabled('#cmP'))) throw new Error('"dias depois" deveria travar sem "Mandar"');
        await page.fill('#cmA', '20'); await page.click('#cmOk'); if (!/1 a 15/.test(await page.textContent('#cmE'))) throw new Error('aceitou 20 dias antes');
        await page.fill('#cmA', '5'); await page.fill('#cmH', '21:00'); await page.click('#cmOk');
        await page.waitForFunction(() => /dentro do horário/.test(document.querySelector('#cmE').textContent));
        if (!/entre 08:00 e 20:00/.test(await page.textContent('#cmE'))) throw new Error(await page.textContent('#cmE'));
        await page.fill('#cmH', '09:30'); await page.uncheck('#cmD'); await page.check('#cmPL'); await page.fill('#cmP', '7');
        let v0 = await page.$eval('#cmBox', e => e.dataset.v);
        await page.click('#cmOk'); await toast(/Mensagens do clube salvas/); await cmNova(v0);
        let c = await cfgClube();
        if (c.a !== 5 || c.d !== false || c.p !== 7 || c.h !== '09:30') throw new Error(JSON.stringify(c));
        if (await page.inputValue('#cmA') !== '5' || await page.isChecked('#cmD') || await page.inputValue('#cmP') !== '7') throw new Error('não voltou com o que foi salvo');
        // editar o texto não perde o que ainda não foi salvo
        await page.fill('#cmA', '6');
        await page.click('#cmBox [data-e="clube_recusa"]'); await page.waitForSelector('.ov #xT');
        if (!(await page.$('.ov [data-var="vencimento"]')) || !(await page.$('.ov [data-var="pagamento"]'))) throw new Error('faltou {vencimento} ou {pagamento}');
        await page.fill('.ov #xT', 'Oi {primeiro_nome}, o cartão do plano {plano} não passou. {pagamento}');
        if (!/^Oi João, o cartão do plano Cabelo \+ Barba não passou\./.test(await page.textContent('.ov #xP'))) throw new Error(await page.textContent('.ov #xP'));
        await page.click('.ov #xOk'); await toast(/Texto salvo/); await semModal();
        await page.waitForFunction(() => /Alterado/.test(document.querySelector('.cmsg[data-t="clube_recusa"] h3').textContent));
        if (!/^Oi João, o cartão do plano Cabelo \+ Barba não passou\./.test(await page.textContent('#cmBox [data-p="clube_recusa"]'))) throw new Error('a prévia não mudou');
        if (await page.inputValue('#cmA') !== '6') throw new Error('perdeu os dias que ainda não estavam salvos');
        v0 = await page.$eval('#cmBox', e => e.dataset.v);
        await page.click('#cmOk'); await toast(/Mensagens do clube salvas/); await cmNova(v0);
        c = await cfgClube();
        if (c.a !== 6 || c.t !== 'Oi {primeiro_nome}, o cartão do plano {plano} não passou. {pagamento}') throw new Error(JSON.stringify(c));
        await espera(200); await page.screenshot({ path: OUT + 'admin-clube-mensagens.png', fullPage: true });
      });
      await passo('clube › ficha: "Cartão recusado" mostra a prévia, manda pelo WhatsApp automático e só uma vez por dia', async () => {
        const a = (await q("select s.telefone_chave c, s.nome n from ag_assinantes s where s.status in ('ativo','inadimplente') and not s.excluido and length(regexp_replace(coalesce(s.telefone,''),'\\D','','g')) >= 10 and not exists(select 1 from ag_wa_contatos k where k.chave = s.telefone_chave and k.sair) order by s.nome limit 1"))[0];
        if (!a) throw new Error('nenhum assinante ativo para o teste');
        const pn = String(a.n).trim().split(/\s+/)[0];
        await q('update ag_wa_config set modo_teste = true');
        await page.evaluate(ch => { CB.ver = ch; VIEWS.clube(); }, a.c);
        await page.waitForSelector('#fRec'); await page.click('#fRec'); await page.waitForSelector('.ov #rcT');
        // modo de teste e o número não é de teste: não sai pelo automático, mas dá para abrir no WhatsApp do celular
        if (!/modo de teste/.test(await page.textContent('.ov .cmav.red'))) throw new Error('não avisou do modo de teste');
        if (await page.$('.ov #rcOk')) throw new Error('no modo de teste não deveria deixar mandar para esse número');
        if (!(await page.$('.ov #rcWa'))) throw new Error('faltou "Abrir no meu WhatsApp"');
        await page.keyboard.press('Escape'); await semModal();
        await q('update ag_wa_config set modo_teste = false');
        await page.click('#fRec'); await page.waitForSelector('.ov #rcOk');
        const t = await page.inputValue('.ov #rcT');
        if (!t.startsWith('Oi ' + pn + ', o cartão do plano ')) throw new Error(t);
        if (await page.$('.ov #rcWa')) throw new Error('com o WhatsApp liberado não precisa do "Abrir no meu WhatsApp"');
        await page.fill('.ov #rcT', t + ' Qualquer dúvida, me chama.');
        await page.click('.ov #rcOk'); await toast(/Aviso na fila/); await semModal();
        const sa = await q("select status, texto from ag_wa_saida where tipo = 'clube_recusa' and chave = $1", [a.c]);
        if (sa.length !== 1 || sa[0].status !== 'pendente' || sa[0].texto !== t + ' Qualquer dúvida, me chama.') throw new Error(JSON.stringify(sa));
        await page.click('#fRec'); await page.waitForSelector('.ov #rcT');
        if (!/já foi enviado hoje/.test(await page.textContent('.ov .cmav.red'))) throw new Error('não avisou que já foi hoje');
        if (await page.$('.ov #rcOk')) throw new Error('não deveria deixar mandar de novo hoje');
        if (!(await page.$('.ov #rcWa'))) throw new Error('faltou "Abrir no meu WhatsApp"');
        if (!/Último aviso de cartão recusado: .* \(Na fila\)/.test(await page.textContent('.ov .cmav.cin'))) throw new Error(await page.textContent('.ov .cmav.cin'));
        await espera(200); await (await page.$('.ov .sheet')).screenshot({ path: OUT + 'admin-clube-recusa.png' });
        await page.keyboard.press('Escape'); await semModal();
        await q("update ag_wa_saida set status = 'cancelado' where tipo = 'clube_recusa'");
        await q('update ag_wa_config set modo_teste = true');
        await page.click('#fVolta'); await page.waitForSelector('#cbTabs');
      });
      await passo('whatsapp: desligar', async () => {
        await page.goto(HOST + '#whatsapp'); await page.click('#waTabs [data-k="inicio"]'); await page.waitForSelector('#waLig:checked');
        await page.click('#waLig'); if (await page.$('.ov [data-i="0"]')) await confirma(0);
        await toast(/Envio automático desligado/);
        if ((await waCfg()).ligado) throw new Error('não desligou');
      });
      await passo('whatsapp: "Só avisar quem marcar a partir de" e "Horário do Agenda Serviço não recebe" nascem ligados; o Início diz quantos ficam de fora; a data muda, apaga e as escolhas desligam', async () => {
        const qr = async () => (await q('select so_novos, pular_agenda_servico, avisar_desde, avisar_auto_em, ligado, modo_teste from ag_wa_config'))[0];
        const fora = async () => (await q("select count(*)::int n from ag_agendamentos a, ag_wa_config w where a.barbearia_id = w.barbearia_id and a.status = 'confirmado' and a.data >= ag_hoje() and ag_wa_inicio(a) > now() and (coalesce(w.pular_agenda_servico and a.origem = 'agenda_servico', false) or (w.so_novos and a.criado_em < coalesce(w.avisar_desde, now())))"))[0].n;
        const antes = await qr();
        try {
          if (!antes.so_novos || !antes.pular_agenda_servico) throw new Error('as escolhas deveriam nascer ligadas: ' + JSON.stringify(antes));
          if (antes.avisar_auto_em === null || antes.avisar_desde !== null) throw new Error('liberar para todos (passos anteriores) deveria ter gravado o momento, sem data escolhida: ' + JSON.stringify(antes));
          await page.goto(HOST + '#whatsapp'); await page.click('#waTabs [data-k="ajustes"]'); await page.waitForSelector('#waQr #waSn');
          if (!(await page.isChecked('#waSn')) || !(await page.isChecked('#waPa'))) throw new Error('as caixas deveriam vir marcadas');
          if ((await page.inputValue('#waAd')) !== '') throw new Error('sem data escolhida o campo deveria vir em branco: ' + await page.inputValue('#waAd'));
          if (!/Em branco: vale a partir do momento em que o envio for ligado para os clientes/.test(await page.textContent('#waQr'))) throw new Error('sem a explicação da data em branco');
          // salvar sem mexer não muda a data escolhida nem o momento gravado
          await page.click('#waAOk'); await toast(/Ajustes do WhatsApp salvos/);
          const s0 = await qr();
          if (s0.avisar_desde !== null || String(s0.avisar_auto_em) !== String(antes.avisar_auto_em)) throw new Error('salvar sem mexer mudou a data: ' + JSON.stringify(s0));
          await espera(700);   // a tela de Ajustes é redesenhada depois de salvar
          // data de amanhã: todo mundo que já está na agenda fica de fora
          await page.waitForSelector('#waQr #waAd');
          const am = (await q("select to_char((now() + interval '1 day') at time zone 'America/Sao_Paulo', 'YYYY-MM-DD\"T\"HH24:MI') d"))[0].d;
          await page.fill('#waAd', am); await page.click('#waAOk'); await toast(/Ajustes do WhatsApp salvos/);
          const c1 = await qr(); if (!(new Date(c1.avisar_desde) > new Date())) throw new Error('a data de amanhã não foi gravada: ' + c1.avisar_desde);
          const n1 = await fora(); if (n1 < 1) throw new Error('o banco de teste deveria ter horários marcados daqui pra frente');
          await page.click('#waTabs [data-k="inicio"]'); await page.waitForSelector('.waqr .hint');
          let t = await page.textContent('.waqr .hint');
          if (!new RegExp(n1 + ' horários? que já est(á|ão) na agenda não recebem?').test(t) || !/Ajustes › Avisar clientes/.test(t)) throw new Error('o Início não disse quantos ficam de fora (' + n1 + '): ' + t);
          await espera(150); await page.screenshot({ path: OUT + 'admin-wa-quem-recebe-inicio.png', fullPage: true });
          // ao ligar para os clientes de verdade, a pergunta avisa quem recebe (e dá para voltar)
          await q('update ag_wa_config set modo_teste = false, avisar_desde = null');
          await page.goto(HOST + '#config'); await page.goto(HOST + '#whatsapp'); await page.waitForSelector('#waLig');
          await page.click('#waLig'); await page.waitForSelector('.ov #waLigTxt');
          t = await page.textContent('#waLigTxt');
          if (!/Só recebe quem marcar a partir de agora/.test(t) || !/já est(á|ão) na agenda não recebem?/.test(t)) throw new Error('a pergunta de ligar não avisou quem recebe: ' + t);
          // com os horários do Agenda Serviço de fora, as mensagens de lá têm que continuar ligadas
          if (!/Deixe as mensagens do Agenda Serviço ligadas/.test(t) || /desligue os lembretes/.test(t)) throw new Error('a pergunta de ligar deveria mandar deixar o Agenda Serviço ligado: ' + t);
          t = await page.evaluate(() => { const c = { ...WA.r.config, modo_teste: false }; return [waLigarTxt({ ...c, pular_agenda_servico: false }, WA.r.alcance), waAsTxt(c), waAsTxt({ ...c, pular_agenda_servico: false })]; });
          if (!/Antes, desligue os lembretes/.test(t[0]) || !/Deixe as mensagens/.test(t[1]) || !/Antes, desligue os lembretes/.test(t[2])) throw new Error('texto do Agenda Serviço errado: ' + JSON.stringify(t));
          await page.screenshot({ path: OUT + 'admin-wa-quem-recebe-ligar.png' });
          await confirma(1); await semModal();
          if ((await qr()).ligado) throw new Error('ligou mesmo voltando');
          await q('update ag_wa_config set modo_teste = true');
          // desligar as duas escolhas: ninguém fica de fora
          await page.goto(HOST + '#config'); await page.goto(HOST + '#whatsapp'); await page.click('#waTabs [data-k="ajustes"]'); await page.waitForSelector('#waQr #waSn');
          if ((await page.inputValue('#waAd')) !== '') throw new Error('a data deveria estar em branco');
          await espera(150); await page.screenshot({ path: OUT + 'admin-wa-quem-recebe-ajustes.png', fullPage: true });
          await page.uncheck('#waSn'); await page.uncheck('#waPa'); await page.click('#waAOk'); await toast(/Ajustes do WhatsApp salvos/);
          const c2 = await qr(); if (c2.so_novos || c2.pular_agenda_servico) throw new Error('não desligou as escolhas: ' + JSON.stringify(c2));
          await espera(700);
          await page.click('#waTabs [data-k="inicio"]'); await page.waitForSelector('.waqr .hint');
          t = await page.textContent('.waqr .hint');
          if (/não recebem?\b/.test(t.replace('Os clientes não recebem nada.', '')) || !/Daqui para frente: \d+ horários? marcados?/.test(t)) throw new Error('com as escolhas desligadas ninguém deveria ficar de fora: ' + t);
          // data inválida pelo banco é recusada com mensagem clara
          const r = (await q("select ag_x_wa_salvar(barbearia_id, '{\"avisar_desde\":\"31/12 cedo\"}') j from ag_wa_config"))[0].j;
          if (r.motivo !== 'avisar_desde') throw new Error('aceitou data inválida: ' + JSON.stringify(r));
          // ligar de novo as duas e deixar a data em branco: fica em branco até o envio ser ligado
          await page.click('#waTabs [data-k="ajustes"]'); await page.waitForSelector('#waQr #waSn');
          await page.check('#waSn'); await page.check('#waPa'); await page.fill('#waAd', ''); await page.click('#waAOk'); await toast(/Ajustes do WhatsApp salvos/);
          const c3 = await qr(); if (!c3.so_novos || !c3.pular_agenda_servico || c3.avisar_desde !== null || c3.ligado) throw new Error('as escolhas não voltaram: ' + JSON.stringify(c3));
        } finally {
          await q('update ag_wa_config set so_novos = $1, pular_agenda_servico = $2, avisar_desde = $3, modo_teste = $4', [antes.so_novos, antes.pular_agenda_servico, antes.avisar_desde, antes.modo_teste]);
        }
      });
      await passo('avisos: desligar "Fila de espera" neste aparelho e testar o aviso', async () => {
        await page.goto(HOST + '#config'); await page.waitForSelector('#cardAvisos [data-nt="fila"]');
        await page.uncheck('#cardAvisos [data-nt="fila"]');
        const cfg = await page.evaluate(() => JSON.parse(localStorage.getItem('demoi_notif_cfg'))); if (!cfg || cfg.tipos.fila !== false || cfg.tipos.novo !== true) throw new Error(JSON.stringify(cfg));
        const r = await m.rpc('ag_entrar_fila', { p_barbearia: BARBEARIA, p_barbeiro: null, p_data: QUINTA, p_cliente_nome: 'Fila Site', p_cliente_telefone: '35999990091', p_servico_id: CORTE, p_horario: 'manha' });
        if (!r || !r.ok) throw new Error('fila: ' + JSON.stringify(r));
        await buscarAvisos(() => NT.itens.some(n => n.tipo === 'fila' && /Fila Site/.test(n.texto)));
        if (!(await page.$eval('#nBadge', b => b.hidden))) throw new Error('contou a fila mesmo desligada');
        if (await page.$('.toast.aviso')) throw new Error('avisou a fila mesmo desligada');
        await page.check('#cardAvisos [data-nt="fila"]');
        await page.waitForFunction(() => !document.querySelector('#nBadge').hidden && document.querySelector('#nBadge').textContent === '1');
        await page.click('#ntTeste'); await toast(/Aviso de teste/);
      });
      // ---------------- app do cliente (034): situação, números de teste, avisos automáticos e aviso do dono
      {
        const cr = require('crypto');
        const chave = () => cr.generateKeyPairSync('ec', { namedCurve: 'prime256v1' }).publicKey.export({ format: 'der', type: 'spki' }).subarray(-65).toString('base64url');
        const P = chave(), A = cr.randomBytes(16).toString('base64url');
        const vapidAntes = (await q('select vapid_publica v from ag_push_sistema where id = 1'))[0].v;
        const appCfg = async () => (await q("select modo, teste_telefones t, convite_instalar ci, lembrete_min lm, vespera vp, to_char(vespera_hora,'HH24:MI') vh, avisar_fila af, mens_antes ma, mens_depois md, to_char(mens_hora,'HH24:MI') mh, aviso_limite_dia lim from ag_app_config"))[0];
        const SP = +new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hourCycle: 'h23', timeZone: 'America/Sao_Paulo' }).format(new Date());
        try {
          await passo('app do cliente: tela abre desligada, no menu, e avisa enquanto as chaves não existem', async () => {
            await q('update ag_push_sistema set vapid_publica = null where id = 1');
            await page.goto(HOST + '#appcli'); await page.waitForSelector('#apcBody .wast');
            const menu = await page.$$eval('#nav a[data-r]', els => els.map(e => e.dataset.r)); if (!menu.includes('appcli')) throw new Error('menu: ' + menu.join(','));
            const t = await page.textContent('#apcBody'); if (!/Desligado/.test(t) || !/chaves das notificações/.test(t)) throw new Error(t.slice(0, 300));
            if (!(await page.$('#apcModo [data-m="desligado"].on'))) throw new Error('"Desligado" deveria estar marcado');
            if ((await page.$$('#apcTabs [data-k]')).length !== 5) throw new Error('o dono deveria ver as 5 abas');
            await q('update ag_push_sistema set vapid_publica = $1 where id = 1', [chave()]);
            await page.click('#topActs .icobtn'); await page.waitForFunction(() => !/chaves das notificações/.test(document.querySelector('#apcBody').textContent));
          });
          await passo('app do cliente: "Só teste" sem número pede o número; número errado é recusado; liga com os números', async () => {
            await page.click('#apcModo [data-m="teste"]');
            if (!/pelo menos um número de teste/.test(await page.textContent('#apcTE'))) throw new Error('não pediu o número');
            if ((await appCfg()).modo !== 'desligado') throw new Error('ligou sem número');
            await page.click('#apcUsarWa');
            if (!/\(11\) 90000-0301/.test(await page.inputValue('#apcNT'))) throw new Error('não trouxe o número do WhatsApp: ' + await page.inputValue('#apcNT'));
            await page.fill('#apcNT', '(11) 9000'); await page.click('#apcTOk');
            if (!/inválido/.test(await page.textContent('#apcTE'))) throw new Error('aceitou número errado');
            await page.fill('#apcNT', '(35) 99999-0501\n(11) 90000-0301\n35 99999-0501');
            await page.click('#apcModo [data-m="teste"]'); await toast(/Ligado só para os números de teste/);
            const c = await appCfg(); if (c.modo !== 'teste' || JSON.stringify(c.t) !== '["35999990501","11900000301"]') throw new Error(JSON.stringify(c));
            await page.waitForSelector('#apcModo [data-m="teste"].on'); if (!/Ligado só para teste/.test(await page.textContent('#apcBody .wast'))) throw new Error('situação não mudou');
          });
          await passo('app do cliente: números de teste digitados e não salvos continuam no campo quando outra opção é salva', async () => {
            const antes = await page.inputValue('#apcNT');
            if (!(await page.isHidden('#apcNTns'))) throw new Error('avisou "não salvos" sem ter mudado nada');
            await page.fill('#apcNT', antes + '\n(35) 99999-0502');
            await page.waitForSelector('#apcNTns', { state: 'visible' });
            await page.click('#apcConv'); await toast(/Convite para instalar desligado/);
            await page.waitForSelector('#apcConv:not(:checked)');
            if (!/99999-0502/.test(await page.inputValue('#apcNT'))) throw new Error('o número digitado sumiu: ' + await page.inputValue('#apcNT'));
            if (!(await page.isVisible('#apcNTns'))) throw new Error('não avisou que os números ainda não foram salvos');
            if (JSON.stringify((await appCfg()).t) !== '["35999990501","11900000301"]') throw new Error('salvou os números sem pedir');
            await page.screenshot({ path: OUT + 'admin-app-nao-salvos.png', fullPage: true });
            await page.click('#apcTOk'); await toast(/Números de teste salvos/);
            if (JSON.stringify((await appCfg()).t) !== '["35999990501","11900000301","35999990502"]') throw new Error(JSON.stringify((await appCfg()).t));
            await page.waitForSelector('#apcNTns', { state: 'hidden' });
            // volta para os dois números (com outro jeito de escrever, o aviso some sozinho quando fica igual ao salvo)
            await page.fill('#apcNT', antes); await page.waitForSelector('#apcNTns', { state: 'visible' });
            await page.click('#apcTOk'); await toast(/Números de teste salvos/);
            if (JSON.stringify((await appCfg()).t) !== '["35999990501","11900000301"]') throw new Error(JSON.stringify((await appCfg()).t));
            await page.fill('#apcNT', '35 99999-0501\n11 90000-0301'); await page.waitForSelector('#apcNTns', { state: 'hidden' });
            await page.click('#apcConv'); await toast(/vai convidar/);
            await page.waitForSelector('#apcConv:checked');
          });
          await passo('app do cliente: convite para instalar liga e desliga; liberar para todos pede confirmação', async () => {
            await page.click('#apcConv'); await toast(/Convite para instalar desligado/);
            if ((await appCfg()).ci !== false) throw new Error('não desligou o convite');
            await page.waitForSelector('#apcConv:not(:checked)'); await page.click('#apcConv'); await toast(/vai convidar/);
            if ((await appCfg()).ci !== true) throw new Error('não ligou o convite');
            await page.click('#apcModo [data-m="todos"]'); await page.waitForSelector('.ov');
            if (!/todos os clientes/.test(await page.textContent('.ov:last-of-type'))) throw new Error('confirmação sem o texto');
            await confirma(1); await semModal(); if ((await appCfg()).modo !== 'teste') throw new Error('"Voltar" liberou');
            await page.click('#apcModo [data-m="todos"]'); await confirma(0); await toast(/Liberado para todos os clientes/);
            if ((await appCfg()).modo !== 'todos') throw new Error('não liberou');
          });
          await passo('app do cliente: com o WhatsApp automático fora do ar, avisa que os clientes não conseguem ligar os avisos; com ele no ar, o aviso some', async () => {
            const wa0 = (await q('select ligado, modo_teste, status_conexao from ag_wa_config where barbearia_id = $1', [BARBEARIA]))[0];
            try {
              await q("update ag_wa_config set ligado = true, modo_teste = false, status_conexao = 'erro' where barbearia_id = $1", [BARBEARIA]);
              // 037: com "Ativar avisos sem código" ligado o cliente não depende do WhatsApp: o aviso só aparece com a chave desligada
              await page.click('#topActs .icobtn'); await page.waitForFunction(() => typeof APC !== 'undefined' && !!APC.cli && APC.cli.entrar === false);
              await espera(200); if (await page.$('#apcSemEnt')) throw new Error('avisou mesmo com "sem código" ligado');
              await q('update ag_app_config set sem_codigo = false where barbearia_id = $1', [BARBEARIA]);
              await page.click('#topActs .icobtn'); await page.waitForSelector('#apcSemEnt', { state: 'visible' });
              if (!/não conseguem ligar os avisos/.test(await page.textContent('#apcSemEnt'))) throw new Error(await page.textContent('#apcSemEnt'));
              if (!/ligue "Ativar avisos sem código" no Início/.test(await page.textContent('#apcSemEnt'))) throw new Error('sem a dica da chave: ' + await page.textContent('#apcSemEnt'));
              await page.click('#apcTabs [data-k="brinde"]'); await page.waitForSelector('#apcSemEnt', { state: 'visible' });
              await espera(200); await page.screenshot({ path: OUT + 'painel-app-sem-entrada.png' });
              await page.click('#apcSemEnt [data-apcwa]'); await page.waitForFunction(() => location.hash === '#whatsapp');
              await page.evaluate(() => { location.hash = '#appcli'; }); await page.waitForSelector('#apcTabs');
              await q("update ag_wa_config set status_conexao = 'conectado' where barbearia_id = $1", [BARBEARIA]);
              await page.click('#topActs .icobtn'); await page.waitForFunction(() => typeof APC !== 'undefined' && !!APC.cli && APC.cli.entrar === true);
              if (await page.$('#apcSemEnt')) throw new Error('o aviso não sumiu');
            } finally {
              await q('update ag_wa_config set ligado = $2, modo_teste = $3, status_conexao = $4 where barbearia_id = $1', [BARBEARIA, wa0.ligado, wa0.modo_teste, wa0.status_conexao]);
              await q('update ag_app_config set sem_codigo = true where barbearia_id = $1', [BARBEARIA]);
              await page.evaluate(() => { location.hash = '#appcli'; }); await page.waitForSelector('#apcTabs');
              await page.click('#apcTabs [data-k="inicio"]'); await page.click('#topActs .icobtn');
              await page.waitForFunction(() => !!document.querySelector('#apcModo') && typeof APC !== 'undefined' && !!APC.r && APC.r.config.sem_codigo === true);
            }
          });
          await passo('app do cliente: "Ativar avisos sem código" vem ligado; desligar pede confirmação quando há celular que ativou assim', async () => {
            const sc = async () => (await q('select sem_codigo s from ag_app_config where barbearia_id = $1', [BARBEARIA]))[0].s;
            const EP = 'https://fcm.googleapis.com/fcm/send/teste-painel-sem-codigo-1';
            const passos = () => page.textContent('#apcBody .wasteps');
            try {
              await page.waitForSelector('#apcSC:checked');
              if (!/toca em Ativar avisos, na tela inicial/.test(await passos()) || /código que chega no WhatsApp/.test(await passos())) throw new Error(await passos());
              if (/sem código\./.test(await page.textContent('#apcSCh'))) throw new Error('contou celular sem código sem ter nenhum');
              // o texto da Situação acompanha a chave: com ela ligada, fala da tela inicial do app
              const mt = await page.evaluate(() => [apcModoTxt(APC_MODO.todos, { sem_codigo: true }), apcModoTxt(APC_MODO.todos, { sem_codigo: false }),
                apcModoTxt(APC_MODO.teste, { sem_codigo: true }), apcModoTxt(APC_MODO.desligado, { sem_codigo: true })]);
              if (!/na tela inicial do app, só com o número/.test(mt[0]) || /Meus horários/.test(mt[0]) || !/em Meus horários/.test(mt[1])
                || !/ativando na tela inicial do app/.test(mt[2]) || !/Ninguém recebe/.test(mt[3])) throw new Error(JSON.stringify(mt));
              // salvar falhou: a chave volta para o que está gravado (não fica mostrando o que não foi salvo)
              const falha = async route => { const pd = route.request().postData() || '';
                if (/app_salvar/.test(pd)) await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: false, motivo: 'acao' }) });
                else await route.fallback(); };
              await page.route('**/rest/v1/rpc/ag_adm', falha);
              try {
                await page.click('#apcSC');
                await page.waitForSelector('#apcSC:checked', { timeout: 8000 });
                if (await sc() !== true) throw new Error('gravou mesmo com o erro');
              } finally { await page.unroute('**/rest/v1/rpc/ag_adm', falha); }
              await espera(300);
              // sem nenhum celular sem código: desliga direto
              await page.click('#apcSC'); await toast(/voltam a pedir o código/);
              await page.waitForSelector('#apcSC:not(:checked)');
              if (await sc() !== false) throw new Error('não desligou a chave');
              if (!/entra em Meus horários com o código que chega no WhatsApp/.test(await passos())) throw new Error(await passos());
              await page.click('#apcSC'); await toast(/só com o número/);
              await page.waitForSelector('#apcSC:checked'); if (await sc() !== true) throw new Error('não ligou a chave');
              // um celular ativou só com o número: aparece na dica e desligar pede confirmação
              await q("insert into ag_app_inscricoes(barbearia_id, chave, sem_codigo, endpoint, p256dh, auth, aparelho) values ($1, ag_chave('35999990513'), true, $2, $3, $4, 'Android · Chrome (app)')",
                [BARBEARIA, EP, 'B' + 'a'.repeat(86), 'b'.repeat(22)]);
              await page.click('#topActs .icobtn');
              await page.waitForFunction(() => /1 celular ativou sem código/.test((document.querySelector('#apcSCh') || {}).textContent || ''));
              await espera(200); await page.screenshot({ path: OUT + 'painel-app-sem-codigo.png', fullPage: true });
              await page.click('#apcSC'); await page.waitForSelector('.ov');
              const tx = await page.textContent('.ov:last-of-type');
              if (!/Pedir o código de novo/.test(tx) || !/O celular que ativou sem código para de receber/.test(tx)) throw new Error(tx);
              await confirma(1); await semModal();
              await page.waitForSelector('#apcSC:checked'); if (await sc() !== true) throw new Error('"Voltar" desligou a chave');
              await page.click('#apcSC'); await confirma(0); await toast(/voltam a pedir o código/);
              if (await sc() !== false) throw new Error('não desligou depois de confirmar');
              const r = await q('select ativo from ag_app_inscricoes where endpoint = $1', [EP]);
              if (r.length !== 1 || r[0].ativo) throw new Error('o celular sem código continuou recebendo: ' + JSON.stringify(r));
              await page.waitForFunction(() => !/sem código\./.test((document.querySelector('#apcSCh') || {}).textContent || ''));
              await page.click('#apcSC'); await toast(/só com o número/); await page.waitForSelector('#apcSC:checked');
            } finally {
              await q('delete from ag_app_inscricoes where endpoint = $1', [EP]);
              await q('update ag_app_config set sem_codigo = true where barbearia_id = $1', [BARBEARIA]);
              await page.click('#topActs .icobtn');
              await page.waitForFunction(() => !!document.querySelector('#apcSC') && typeof APC !== 'undefined' && !!APC.r && APC.r.config.sem_codigo === true);
            }
          });
          await passo('app do cliente: contagem de clientes com avisos (clube, avulsos e promoções)', async () => {
            const mb = (await q("select telefone_chave c from ag_assinantes where status in ('ativo','inadimplente') and not excluido order by id limit 1"))[0].c;
            await q(`insert into ag_app_inscricoes(barbearia_id, chave, endpoint, p256dh, auth, aparelho, avisos, promo, promo_em) values
              ($1, ag_chave('35999990501'), 'https://fcm.googleapis.com/fcm/send/teste-painel-app-1', $2, $3, 'Android · Chrome', true, true, now()),
              ($1, $4, 'https://fcm.googleapis.com/fcm/send/teste-painel-app-2', $2, $3, 'iPhone · Safari', true, false, null),
              ($1, $4, 'https://fcm.googleapis.com/fcm/send/teste-painel-app-3', $2, $3, 'Android · Chrome', true, false, null)`, [BARBEARIA, P, A, mb]);
            await page.click('#topActs .icobtn'); await page.waitForFunction(() => /3 celulares/.test(document.querySelector('#apcBody .kpis').textContent));
            const k = await page.$$eval('#apcBody .kpi', els => els.map(e => e.querySelector('.k').textContent + '=' + e.querySelector('.v').textContent));
            for (const e of ['Clientes com avisos=2', 'Do clube=1', 'Avulsos=1', 'Aceitam promoções=1']) if (!k.includes(e)) throw new Error(k.join(' | '));
            await page.screenshot({ path: OUT + 'admin-app-inicio.png', fullPage: true });
          });
          await passo('app do cliente: avisos automáticos salvam e recusam horário fora das 8h às 20h30', async () => {
            await page.click('#apcTabs [data-k="avisos"]'); await page.waitForSelector('#apcLm');
            await page.selectOption('#apcLm', '60'); await page.check('#apcVp'); await page.fill('#apcVh', '07:30'); await page.click('#apcAOk');
            if (!/entre 08:00 e 20:30/.test(await page.textContent('#apcAE'))) throw new Error('aceitou 07:30');
            await page.fill('#apcVh', '20:45'); await page.click('#apcAOk');
            if (!/entre 08:00 e 20:30/.test(await page.textContent('#apcAE'))) throw new Error('aceitou 20:45');
            if ((await page.getAttribute('#apcVh', 'max')) !== '20:30' || (await page.getAttribute('#apcMh', 'max')) !== '20:30') throw new Error('campo de hora aceita depois das 20:30');
            await page.fill('#apcVh', '20:30'); await page.uncheck('#apcFl'); await page.selectOption('#apcMa', '1'); await page.selectOption('#apcMd', '0');
            await page.fill('#apcMh', '09:30'); await page.click('#apcAOk'); await toast(/Avisos automáticos salvos/);
            const c = await appCfg();
            if (c.lm !== 60 || c.vp !== true || c.vh !== '20:30' || c.af !== false || c.ma !== 1 || c.md !== 0 || c.mh !== '09:30') throw new Error(JSON.stringify(c));
            await page.waitForSelector('#apcFl:not(:checked)'); await page.check('#apcFl'); await page.click('#apcAOk'); await toast(/Avisos automáticos salvos/);
            if ((await appCfg()).af !== true) throw new Error('não religou a fila');
            await page.screenshot({ path: OUT + 'admin-app-avisos.png', fullPage: true });
          });
          await passo('app do cliente: enviar aviso mostra a prévia, conta quem recebe e manda o teste', async () => {
            await page.click('#apcTabs [data-k="enviar"]'); await page.waitForSelector('#apcTit');
            await page.fill('#apcTit', 'Horários livres hoje'); await page.fill('#apcTxt', 'Ainda temos horários com o Davi depois das 15h.');
            if ((await page.textContent('#apcPvT')) !== 'Horários livres hoje' || !/Davi depois das 15h/.test(await page.textContent('#apcPvX'))) throw new Error('prévia errada');
            if ((await page.textContent('#apcTitN')) !== '20/65') throw new Error('contador: ' + await page.textContent('#apcTitN'));
            const alc = async re => { await page.waitForFunction(src => new RegExp(src).test(document.querySelector('#apcAlc').textContent), re.source, { timeout: 5000 })
              .catch(async () => { throw new Error('contagem: ' + await page.textContent('#apcAlc') + ' (esperava ' + re + ')'); }); };
            await alc(/Vai para 2 clientes \(3 celulares\)/);
            await page.click('#apcPub [data-p="clube"]'); await alc(/Vai para 1 cliente \(2 celulares\)/);
            await page.click('#apcPub [data-p="todos"]'); await page.click('#apcTipo [data-t="promo"]'); await alc(/Vai para 1 cliente \(1 celular\)/);
            if (!/aceitou receber promoções/.test(await page.textContent('#apcTipoH'))) throw new Error('explicação da promoção');
            if (!/Sai entre 8h e 21h/.test(await page.textContent('#apcEH'))) throw new Error('regras do aviso: ' + await page.textContent('#apcEH'));
            await page.click('#apcTipo [data-t="aviso"]'); await page.check('#apcSt'); await alc(/Vai para 1 cliente \(1 celular\)/);
            const dica = await page.textContent('#apcEH');
            if (!/Teste sai na hora, em qualquer horário/.test(dica) || /8h e 21h/.test(dica)) throw new Error('regras do teste: ' + dica);
            await page.click('#apcEOk'); await page.waitForSelector('.ov');
            if (!/Só os números de teste/.test(await page.textContent('.ov:last-of-type'))) throw new Error('confirmação não disse que é teste');
            await confirma(0); await toast(/Aviso enviado/);
            const av = await q("select id, so_teste, aparelhos, clientes, titulo, criado_por from ag_app_avisos order by id desc limit 1");
            if (!av[0] || av[0].so_teste !== true || av[0].aparelhos !== 1 || av[0].titulo !== 'Horários livres hoje' || av[0].criado_por !== 'Dono') throw new Error(JSON.stringify(av));
            const f = await q('select count(*)::int n from ag_app_fila where aviso_id = $1', [av[0].id]); if (f[0].n !== 1) throw new Error('fila: ' + f[0].n);
            await page.waitForSelector('#apcBody .list .it:has-text("Horários livres hoje") .tag.amar');
            await page.waitForSelector('#apcBody .list .it:has-text("Horários livres hoje") .tag.blue:has-text("Enviando")');
            if ((await page.inputValue('#apcTit')) !== '') throw new Error('o formulário não limpou');
            // anulado antes de sair (como quando o app é desligado): o histórico mostra "Não saiu", não "Enviado"
            await q("update ag_app_fila set status = 'anulado', erro = 'desligado' where aviso_id = $1", [av[0].id]);
            await page.click('#topActs .icobtn');
            await page.waitForSelector('#apcBody .list .it:has-text("Horários livres hoje") .tag.cin:has-text("Não saiu")');
            const linha = await page.textContent('#apcBody .list .it:has-text("Horários livres hoje")');
            if (/Enviado/.test(linha) || !/0\/1 celulares/.test(linha)) throw new Error('histórico: ' + linha);
            await page.screenshot({ path: OUT + 'admin-app-enviar.png', fullPage: true });
          });
          await passo('app do cliente: aviso para todos respeita o horário e o limite por dia', async () => {
            await page.selectOption('#apcLim', '1'); await toast(/Limite por dia salvo/);
            if ((await appCfg()).lim !== 1) throw new Error('limite não salvou');
            await page.waitForSelector('#apcTit'); await page.fill('#apcTit', 'Promo de terça'); await page.fill('#apcTxt', 'Corte com desconto hoje.');
            await page.click('#apcEOk'); await page.waitForSelector('.ov'); await confirma(0); await semModal();
            if (SP >= 8 && SP < 21){
              await toast(/Aviso enviado/);
              await page.waitForSelector('#apcTit'); await page.fill('#apcTit', 'Segundo aviso'); await page.fill('#apcTxt', 'Mais um hoje.');
              await page.click('#apcEOk'); await page.waitForSelector('.ov'); await confirma(0);
              await page.waitForFunction(() => /já mandou o aviso de hoje/.test(document.querySelector('#apcEE').textContent));
            } else {
              await page.waitForFunction(() => /entre 8h e 21h/.test(document.querySelector('#apcEE').textContent));
            }
          });
          await passo('app do cliente: com "Só teste" no Início, o aviso só pode ir para os números de teste', async () => {
            await q("update ag_app_config set modo = 'teste' where barbearia_id = $1", [BARBEARIA]);
            await page.click('#topActs .icobtn'); await page.waitForSelector('#apcSt:checked:disabled');
            const dicaT = await page.textContent('#apcEH');
            if (!/Com "Só teste" no Início/.test(dicaT) || !/Teste sai na hora/.test(dicaT) || /8h e 21h/.test(dicaT)) throw new Error('regras no modo teste: ' + dicaT);
            await page.fill('#apcTit', 'Aviso no modo teste'); await page.fill('#apcTxt', 'Só para os números de teste.');
            await page.waitForFunction(() => /Vai para 1 cliente \(1 celular\)/.test(document.querySelector('#apcAlc').textContent), null, { timeout: 5000 })
              .catch(async () => { throw new Error('contagem: ' + await page.textContent('#apcAlc')); });
            await page.click('#apcEOk'); await page.waitForSelector('.ov');
            if (!/Só os números de teste/.test(await page.textContent('.ov:last-of-type'))) throw new Error('confirmação não disse que é teste: ' + await page.textContent('.ov:last-of-type'));
            await page.screenshot({ path: OUT + 'admin-app-enviar-teste.png' });
            await confirma(1); await semModal();
            await q("update ag_app_config set modo = 'todos' where barbearia_id = $1", [BARBEARIA]);
            await page.click('#topActs .icobtn'); await page.waitForSelector('#apcSt:not(:disabled)');
            if (await page.isChecked('#apcSt')) throw new Error('a caixa continuou marcada depois de liberar para todos');
          });
        } finally {
          await q("update ag_app_config set modo = 'desligado', teste_telefones = '{}', aviso_limite_dia = 2, lembrete_min = 120, vespera = false, mens_antes = 3, mens_depois = 3");
          await q("delete from ag_app_fila where aviso_id is not null or inscricao_id in (select id from ag_app_inscricoes where endpoint like 'https://fcm.googleapis.com/fcm/send/teste-painel-app-%')");
          await q('delete from ag_app_avisos');
          await q("delete from ag_app_inscricoes where endpoint like 'https://fcm.googleapis.com/fcm/send/teste-painel-app-%'");
          await q('update ag_push_sistema set vapid_publica = $1 where id = 1', [vapidAntes]);
        }
      }
      // ---------------- trazer do Agenda Serviço (036): os horários já marcados lá entram na agenda daqui
      {
        // quarta e quinta daqui a 4 semanas: dias livres, com o Davi e o Caique trabalhando
        const mais = n => { const d = new Date(DIA + 'T12:00:00'); d.setDate(d.getDate() + n); return d.toLocaleDateString('sv-SE'); };
        const TZ1 = mais(28), TZ2 = mais(29), TZFONES = ['35999990509', '35999990510', '35999990511', '35999990512'];
        // as escolhas de profissional e serviço ficam guardadas no aparelho: cada passo começa sem elas (há um passo só para isso)
        // "Deixar igual ao Agenda Serviço" (055) tem teste próprio (admin_igual.test.js): aqui fica desligado
        const semEscolhas = () => page.evaluate(() => { localStorage.removeItem('demoi_trz_mapas'); localStorage.setItem('demoi_trz_igual', '0'); });
        const arquivo = (extra = {}) => Buffer.from(JSON.stringify(Object.assign({
          formato: 'demoi-agendamentos-futuros', versao: 1, gerado_em: new Date().toISOString(), de: TZ1, ate: TZ2, completo: true,
          resumo: { dias: 2, dias_com_agenda: 2, dias_fechados: 0, dias_nao_lidos: [], agendamentos: 4, bloqueios: 1, servicos_nao_lidos: 0, profissionais: ['Davi', 'Caique', 'Barbeiro De Lá'] },
          agendamentos: [
            { id: 'TZ-1', dia: TZ1, hora: '09:00', ate: '09:45', profissional: 'Davi', cliente: 'Trazido Um', telefone: '(35) 99999-0509', servicos: ['-CORTE DE CABELO'], servico_texto: '-CORTE DE CABELO' },
            { id: 'TZ-2', dia: TZ1, hora: '10:00', ate: '10:45', profissional: 'Caique', cliente: 'Trazido Dois', telefone: '(35) 99999-0510', servicos: ['Barba'], servico_texto: 'BARBA' },
            { id: 'TZ-3', dia: TZ2, hora: '14:00', ate: '14:45', profissional: 'Barbeiro De Lá', cliente: 'Trazido Três', telefone: '(35) 99999-0511', servicos: ['Corte de cabelo'], servico_texto: 'CORTE DE CABELO' },
            { id: 'TZ-4', dia: TZ2, hora: '15:00', ate: '15:45', profissional: 'Davi', cliente: 'Trazido Quatro', telefone: '(35) 99999-0512', servicos: ['Serviço Que Não Existe'], servico_texto: 'SERVIÇO QUE NÃO EXISTE' }],
          bloqueios: [{ id: 'TZ-B1', dia: TZ1, hora: '16:00', fim: '17:00', profissional: 'Davi', nome: 'Reunião trazida' }] }, extra)));
        const trazidos = () => q("select count(*)::int n from ag_agendamentos where origem = 'agenda_servico' and fut_lote is not null and status = 'confirmado'");
        const avisos = async () => ({
          wa: (await q("select count(*)::int n from ag_wa_saida where chave = any($1)", [TZFONES.map(f => f.slice(0, 2) + f.slice(-8))]))[0].n,
          painel: (await q("select count(*)::int n from ag_notificacoes where criado_em > now() - interval '5 minutes' and (titulo ilike '%Trazido%' or texto ilike '%Trazido%')"))[0].n });
        try {
          await passo('trazer do Agenda Serviço: a tela só entra no menu quando o banco já tem essa parte', async () => {
            const r = await page.evaluate(async () => {
              const real = window.admQuieto, tem = () => !!document.querySelector('#nav a[data-r="trazer"]'), out = { antes: tem() };
              FUT = false; montarMenu(); out.semSaber = tem();
              window.admQuieto = async (a, d) => a === 'fut_lotes' ? { ok: false, motivo: 'acao' } : real(a, d);   // banco ainda sem a 036
              await futConferir(); out.bancoVelho = tem(); out.rotaVelha = rotaOk('trazer');
              window.admQuieto = real; await futConferir(); out.bancoNovo = tem();
              return out;
            });
            if (!r.antes || r.semSaber || r.bancoVelho || r.rotaVelha || !r.bancoNovo) throw new Error(JSON.stringify(r));
          });
          await passo('trazer do Agenda Serviço: tela só do dono, recusa arquivo errado e mostra a prévia do arquivo certo', async () => {
            await page.goto(HOST + '#agenda'); await page.waitForSelector('#agCols .colb');
            const menu = await page.$$eval('#nav a[data-r]', els => els.map(e => e.dataset.r)); if (!menu.includes('trazer')) throw new Error('menu: ' + menu.join(','));
            await page.goto(HOST + '#trazer'); await page.waitForSelector('#trzBt'); await page.waitForSelector('#trzTot');
            if (!/Nenhuma ainda/.test(await page.textContent('#trzLotes'))) throw new Error('lista: ' + await page.textContent('#trzLotes'));
            await semEscolhas(); await page.setInputFiles('#trzF', { name: 'qualquer.json', mimeType: 'application/json', buffer: Buffer.from('{"oi":1}') });
            await page.waitForFunction(() => /não é o arquivo da extensão/.test(document.querySelector('#trzE').textContent), null, { timeout: 5000 });
            if (await page.$('#trzK')) throw new Error('mostrou prévia de um arquivo errado');
            await semEscolhas(); await page.setInputFiles('#trzF', { name: 'agendamentos-futuros-teste.json', mimeType: 'application/json', buffer: arquivo() });
            await page.waitForSelector('#trzK');
            const p = await page.evaluate(() => ({ ag: TRZ.prev.ag, bl: TRZ.prev.bl }));
            if (p.ag.total !== 4 || p.ag.entram !== 2 || p.ag.sem_profissional !== 1 || p.ag.sem_servico !== 1 || p.bl.entram !== 1) throw new Error('prévia: ' + JSON.stringify(p));
            const k = await page.$$eval('#trzK .kpi .v', e => e.map(x => x.textContent).join(',')); if (k !== '2,2,1') throw new Error('números: ' + k);
            const av = await page.textContent('#trzAv'); if (!/1horário de profissional que não achei/.test(av) || !/1horário com serviço que não achei/.test(av)) throw new Error('o que conferir: ' + av);
            if ((await page.$$('#trzProf .trzm.falta')).length !== 1 || (await page.$$('#trzServ .trzm.falta')).length !== 1) throw new Error('não marcou o que falta escolher');
            if (!/O que vem do Agenda Serviço fica sem mensagem do painel/.test(await page.textContent('#trzAcao'))) throw new Error('sem a nota do WhatsApp');
            if ((await trazidos())[0].n) throw new Error('a prévia gravou horários');
            await page.screenshot({ path: OUT + 'painel-trazer-previa.png', fullPage: true });
          });
          await passo('trazer do Agenda Serviço: escolher o profissional e o serviço pede prévia nova, e aí entram os 4', async () => {
            await page.selectOption('select[aria-label="Profissional daqui para Barbeiro De Lá"]', DAVI);
            if (!(await page.isDisabled('#trzOk')) || !(await page.isVisible('#trzSujo')) || !(await page.isVisible('#trzAt'))) throw new Error('deixou trazer sem atualizar a prévia');
            await page.selectOption('select[aria-label="Serviço daqui para Serviço Que Não Existe"]', BARBA);
            await page.click('#trzAt');
            await page.waitForFunction(() => TRZ.prev && !TRZ.rod && TRZ.prev.ag.entram === 4, null, { timeout: 8000 })
              .catch(async () => { throw new Error('prévia nova: ' + JSON.stringify(await page.evaluate(() => TRZ.prev && TRZ.prev.ag))); });
            if (await page.isDisabled('#trzOk')) throw new Error('botão de trazer continuou travado');
            if (await page.$('#trzAv')) throw new Error('ainda tem o que conferir: ' + await page.textContent('#trzAv'));
            const dias = await page.textContent('#trzDias'); if ((dias.match(/· 2/g) || []).length !== 2) throw new Error('por dia: ' + dias);
          });
          await passo('trazer do Agenda Serviço: traz para a agenda sem avisar ninguém e a comanda leva a marca "Agenda Serviço"', async () => {
            await page.click('#trzOk'); await page.waitForSelector('.ov');
            const c = await page.textContent('.ov:last-of-type'); if (!/4 horários/.test(c) || !/1 bloqueio/.test(c) || !/Nenhum cliente é avisado/.test(c)) throw new Error('confirmação: ' + c);
            await confirma(0); await toast(/os horários estão na agenda/);
            await page.waitForSelector('#trzFim');
            if (!/4 horários entraram e 1 bloqueio na agenda/.test(await page.textContent('#trzFim'))) throw new Error('resultado: ' + await page.textContent('#trzFim'));
            const b = await q("select a.cliente_nome nome, a.status, a.origem, (select string_agg(s.nome, '+') from ag_agendamento_servicos i join ag_servicos s on s.id = i.servico_id where i.agendamento_id = a.id) sv from ag_agendamentos a where a.fut_lote is not null order by a.data, a.inicio");
            if (b.length !== 4 || b.some(x => x.status !== 'confirmado' || x.origem !== 'agenda_servico') || b.map(x => x.sv).join('|') !== 'Corte de cabelo|Barba|Corte de cabelo|Barba') throw new Error('banco: ' + JSON.stringify(b));
            if ((await q("select count(*)::int n from ag_bloqueios where fut_lote is not null"))[0].n !== 1) throw new Error('o bloqueio não entrou');
            const a = await avisos(); if (a.wa || a.painel) throw new Error('trazer avisou alguém: ' + JSON.stringify(a));
            await page.waitForFunction(() => /Trazido em/.test(document.querySelector('#trzLotes').textContent), null, { timeout: 5000 });
            const l = await page.textContent('#trzLotes'); if (!/4 horários: 4 na agenda, 0 atendidos, 0 desmarcados · 1 bloqueio/.test(l)) throw new Error('lista: ' + l);
            await page.screenshot({ path: OUT + 'painel-trazer-pronto.png', fullPage: true });
            await page.click('#trzVer'); await page.waitForSelector('#agCols .colb'); await page.click('#chips .chipb[data-b="todos"]');
            await page.waitForFunction(() => [...document.querySelectorAll('#agCols .ev')].some(e => /Trazido Um/.test(e.textContent) && /Agenda Serviço/.test(e.textContent)), null, { timeout: 6000 })
              .catch(() => { throw new Error('a comanda trazida não apareceu na agenda com a marca'); });
          });
          await passo('trazer do Agenda Serviço: o mesmo arquivo de novo não repete nada; desfazer tira os 4 e o bloqueio', async () => {
            await page.goto(HOST + '#trazer'); await page.waitForSelector('#trzBt');
            await semEscolhas(); await page.setInputFiles('#trzF', { name: 'agendamentos-futuros-teste.json', mimeType: 'application/json', buffer: arquivo() });
            await page.waitForSelector('#trzK');
            const p = await page.evaluate(() => TRZ.prev.ag); if (p.entram || p.ja_importados !== 3 || p.sem_profissional !== 1) throw new Error('prévia repetida: ' + JSON.stringify(p));
            if (!(await page.isDisabled('#trzOk'))) throw new Error('deixou trazer de novo');
            await page.waitForSelector('#trzLotes [data-lz]'); await page.click('#trzLotes [data-lz]'); await page.waitForSelector('.ov'); await confirma(0);
            await toast(/Tirei 4 horários e 1 bloqueio/);
            await page.waitForFunction(() => /Desfeita/.test(document.querySelector('#trzLotes').textContent), null, { timeout: 5000 });
            if ((await trazidos())[0].n || (await q("select count(*)::int n from ag_bloqueios where fut_lote is not null"))[0].n) throw new Error('sobrou coisa na agenda');
            if (await page.$('#trzLotes [data-lz]')) throw new Error('ainda oferece desfazer');
            const a = await avisos(); if (a.wa || a.painel) throw new Error('desfazer avisou alguém: ' + JSON.stringify(a));
          });
          await passo('trazer do Agenda Serviço: avisa quando o arquivo está incompleto, tem dia não lido ou é antigo', async () => {
            const velho = new Date(Date.now() - 3 * 24 * 3600 * 1000).toISOString();
            await semEscolhas(); await page.setInputFiles('#trzF', { name: 'agendamentos-futuros-velho.json', mimeType: 'application/json',
              buffer: arquivo({ completo: false, gerado_em: velho, resumo: { dias_nao_lidos: [TZ2] } }) });
            await page.waitForSelector('#trzK');
            const t = await page.textContent('#trzArq');
            if (!/está incompleto/.test(t) || !/1 dia não foi lido/.test(t) || !/há mais de um dia/.test(t)) throw new Error('avisos do arquivo: ' + t);
            if ((await trazidos())[0].n) throw new Error('gravou sem pedir');
          });
          await passo('trazer do Agenda Serviço: quem não entra vem numa lista à parte; linha não reconhecida e item estragado do arquivo são avisados', async () => {
            const base = JSON.parse(arquivo().toString());
            await semEscolhas(); await page.setInputFiles('#trzF', { name: 'agendamentos-futuros-fora.json', mimeType: 'application/json', buffer: arquivo({
              avisos: [{ dia: TZ1, hora: '11:00', profissional: 'Davi', texto: 'linha que não reconheci: Fulano de Tal' }],
              agendamentos: [base.agendamentos[0], Object.assign({}, base.agendamentos[1], { id: 'TZ-5', profissional: 'Davi', hora: '09:00', ate: '09:45', cliente: 'Trazido Cinco' }), null],
              bloqueios: [] }) });
            await page.waitForFunction(() => TRZ.prev && document.querySelector('#trzK') && document.querySelector('#trzFora'));   // a prévia deste arquivo, não a do passo anterior
            const p = await page.evaluate(() => ({ ag: TRZ.prev.ag, fora: TRZ.prev.fora }));
            if (p.ag.total !== 2 || p.ag.entram !== 1 || p.ag.ocupado !== 1 || p.fora.length !== 1) throw new Error('prévia: ' + JSON.stringify(p));
            const f = await page.textContent('#trzFora');
            if (!/Não entram\s*1/.test(f) || !/Trazido Cinco/.test(f) || !/09:00 · Davi · aqui já tem outro cliente marcado nessa mesma hora/.test(f)) throw new Error('lista de fora: ' + f);
            const t = await page.textContent('#trzArq');
            if (!/1 linha da agenda de lá não foi reconhecida/.test(t) || !/11:00 · Davi · linha que não reconheci: Fulano de Tal/.test(t) || !/1 item do arquivo veio estragado/.test(t)) throw new Error('avisos do arquivo: ' + t);
            if (await page.$('#trzProb') && /Trazido Cinco/.test(await page.textContent('#trzProb'))) throw new Error('quem ficou de fora apareceu na lista de conferir');
            if ((await trazidos())[0].n) throw new Error('a prévia gravou horários');
            await page.screenshot({ path: OUT + 'painel-trazer-fora.png', fullPage: true });
          });
          await passo('trazer do Agenda Serviço: prévia que falha tem "Tentar de novo" (as escolhas ficam); importação parada tem "Começar de novo"', async () => {
            await semEscolhas(); await page.setInputFiles('#trzF', { name: 'agendamentos-futuros-teste.json', mimeType: 'application/json', buffer: arquivo() });
            await page.waitForSelector('#trzK');
            await page.selectOption('select[aria-label="Profissional daqui para Barbeiro De Lá"]', DAVI);
            await page.evaluate(() => { window.__admReal = window.adm; window.adm = async (a, d) => a === 'fut_previa' ? { ok: false, motivo: 'rede' } : window.__admReal(a, d); });
            await page.click('#trzAt'); await page.waitForSelector('#trzFalhou');
            if (await page.$('#trzK')) throw new Error('mostrou prévia depois da falha');
            await page.evaluate(() => { window.adm = window.__admReal; });
            await page.click('#trzDeNovo'); await page.waitForSelector('#trzK');
            const p = await page.evaluate(() => ({ ag: TRZ.prev.ag, mp: Object.keys(TRZ.mp) }));
            if (p.ag.sem_profissional || p.ag.entram !== 3 || p.mp.join() !== 'Barbeiro De Lá') throw new Error('as escolhas se perderam: ' + JSON.stringify(p));
            // a primeira parte falha: fica parada, com Continuar e Começar de novo
            await page.evaluate(() => { window.__motivo = 'rede'; window.adm = async (a, d) => a === 'fut_importar' ? { ok: false, motivo: window.__motivo } : window.__admReal(a, d); });
            await page.click('#trzOk'); await page.waitForSelector('.ov'); await confirma(0);
            await page.waitForSelector('#trzPend');
            if (!(await page.$('#trzCont')) || !(await page.$('#trzNovo')) || await page.$('#trzBt')) throw new Error('parada sem as duas saídas');
            // a importação parada foi desfeita em outro lugar: Continuar não insiste, volta para conferir de novo
            await page.evaluate(() => { window.__motivo = 'lote'; });
            await page.click('#trzCont'); await page.waitForSelector('#trzFalhou');
            if (await page.$('#trzPend') || !/foi desfeita/.test(await page.textContent('#trzE'))) throw new Error('lote desfeito: ' + await page.textContent('#trzE'));
            await page.evaluate(() => { window.__motivo = 'rede'; });
            await page.click('#trzDeNovo'); await page.waitForSelector('#trzK');
            await page.click('#trzOk'); await page.waitForSelector('.ov'); await confirma(0); await page.waitForSelector('#trzPend');
            await page.click('#trzNovo'); await page.waitForSelector('.ov');
            if (!/O que já entrou continua na agenda/.test(await page.textContent('.ov:last-of-type'))) throw new Error('confirmação de começar de novo');
            await confirma(0);
            await page.waitForFunction(() => !document.querySelector('#trzPend') && /Escolher o arquivo/.test((document.querySelector('#trzBt') || {}).textContent || ''), null, { timeout: 5000 });
            await page.evaluate(() => { window.adm = window.__admReal; });
            // começa de novo sem arquivo e sem importação parada; a escolha de profissional continua guardada no aparelho
            const s = await page.evaluate(() => ({ arq: !!TRZ.arq, pend: !!TRZ.pend, mp: Object.keys(TRZ.mp).join() }));
            if (s.arq || s.pend || s.mp !== 'Barbeiro De Lá') throw new Error('não zerou: ' + JSON.stringify(s));
            if ((await trazidos())[0].n) throw new Error('gravou horários');
          });
          await passo('trazer do Agenda Serviço: as escolhas de profissional e serviço ficam guardadas neste aparelho para o arquivo seguinte', async () => {
            await semEscolhas(); await page.setInputFiles('#trzF', { name: 'agendamentos-futuros-teste.json', mimeType: 'application/json', buffer: arquivo() });
            await page.waitForSelector('#trzK');
            await page.selectOption('select[aria-label="Profissional daqui para Barbeiro De Lá"]', DAVI);
            const g = await page.evaluate(() => JSON.parse(localStorage.getItem('demoi_trz_mapas') || '{}'));
            if (!g.mp || g.mp['Barbeiro De Lá'] !== DAVI) throw new Error('não guardou: ' + JSON.stringify(g));
            await page.goto(HOST + '#trazer'); await page.waitForSelector('#trzBt');
            await page.setInputFiles('#trzF', { name: 'agendamentos-futuros-teste.json', mimeType: 'application/json', buffer: arquivo() });
            await page.waitForSelector('#trzK');
            await page.waitForFunction(() => TRZ.prev && TRZ.prev.ag);   // a prévia nova chegou (o #trzK da anterior ainda pode estar na tela)
            const p = await page.evaluate(() => ({ mp: TRZ.mp, sem: TRZ.prev.ag.sem_profissional || 0 }));
            if (p.mp['Barbeiro De Lá'] !== DAVI || p.sem) throw new Error('não usou a escolha guardada: ' + JSON.stringify(p));
            if (await page.inputValue('select[aria-label="Profissional daqui para Barbeiro De Lá"]') !== DAVI) throw new Error('a lista não veio marcada');
            await page.evaluate(() => localStorage.setItem('demoi_trz_mapas', '{"mp":{"Barbeiro De Lá":"isto não é um id"},"ms":[1,2]}'));
            await page.goto(HOST + '#trazer'); await page.waitForSelector('#trzBt');
            await page.setInputFiles('#trzF', { name: 'agendamentos-futuros-teste.json', mimeType: 'application/json', buffer: arquivo() });
            await page.waitForSelector('#trzK');
            const e = await page.evaluate(() => ({ mp: TRZ.mp, ms: TRZ.ms }));
            if (Object.keys(e.mp).length || Object.keys(e.ms).length) throw new Error('aceitou escolha estragada: ' + JSON.stringify(e));
            await semEscolhas(); await page.goto(HOST + '#trazer'); await page.waitForSelector('#trzBt');
          });
          await passo('trazer do Agenda Serviço: desfazer em partes (enquanto o banco diz que resta, o painel chama de novo)', async () => {
            await semEscolhas(); await page.setInputFiles('#trzF', { name: 'agendamentos-futuros-teste.json', mimeType: 'application/json', buffer: arquivo() });
            await page.waitForSelector('#trzK');
            await page.selectOption('select[aria-label="Profissional daqui para Barbeiro De Lá"]', DAVI);
            await page.selectOption('select[aria-label="Serviço daqui para Serviço Que Não Existe"]', BARBA);
            await page.click('#trzAt');
            await page.waitForFunction(() => TRZ.prev && !TRZ.rod && TRZ.prev.ag.entram === 4, null, { timeout: 8000 });
            await page.click('#trzOk'); await page.waitForSelector('.ov'); await confirma(0); await toast(/os horários estão na agenda/);
            await page.waitForSelector('#trzLotes [data-lz]');
            await page.evaluate(() => { window.__admReal = window.adm; window.__desf = 0;
              window.adm = async (a, d) => { if (a !== 'fut_desfazer') return window.__admReal(a, d); window.__desf++;
                return window.__desf < 3 ? { ok: true, resta: true, tirados: window.__desf } : window.__admReal(a, d); }; });
            await page.click('#trzLotes [data-lz]'); await page.waitForSelector('.ov'); await confirma(0);
            await toast(/Tirei 4 horários e 1 bloqueio/);
            const n = await page.evaluate(() => { window.adm = window.__admReal; return window.__desf; });
            if (n !== 3) throw new Error('chamadas de desfazer: ' + n);
            if ((await trazidos())[0].n || (await q("select count(*)::int n from ag_bloqueios where fut_lote is not null"))[0].n) throw new Error('sobrou coisa na agenda');
          });
          // ---------------- arquivo completo (038): horários, o que mudou lá, comandas finalizadas, clube e produtos
          {
            const hoje = new Date(new Date().toLocaleString('en-US', { timeZone: 'America/Sao_Paulo' })).toLocaleDateString('sv-SE');
            const dd = (base, n) => { const d = new Date(base + 'T12:00:00'); d.setDate(d.getDate() + n); return d.toLocaleDateString('sv-SE'); };
            const ON1 = dd(hoje, -1), ON3 = dd(hoje, -3), CFONES = ['35999990514', '35999990515', '35999990516', '35999990517'], CCH = CFONES.map(f => f.slice(0, 2) + f.slice(-8));
            const PLANO = (await q("select nome from ag_planos where ativo order by ordem, nome limit 1"))[0].nome;
            const dias = []; for (let d = ON1; d <= TZ2; d = dd(d, 1)) dias.push({ dia: d, agendamentos: 0, bloqueios: 0, fechado: false });
            const ag = (id, dia, hora, prof, cli, tel, sv) => ({ id, dia, hora, ate: null, profissional: prof, cliente: cli, telefone: tel, servicos: [sv], servico_texto: sv });
            const antigo = () => arquivo({ resumo: { dias: 2, dias_nao_lidos: [] }, bloqueios: [], agendamentos: [
              ag('TC-1', TZ1, '09:00', 'Davi', 'Completo Um', '(35) 99999-0514', '-CORTE DE CABELO'),
              ag('TC-2', TZ1, '10:00', 'Caique', 'Completo Dois', '(35) 99999-0515', 'Barba'),
              ag('TC-6', TZ2, '16:00', 'Davi', 'Completo Seis', '(35) 99999-0517', 'Barba')] });
            const completo = (extra = {}) => Buffer.from(JSON.stringify(Object.assign({
              formato: 'demoi-agenda-servico-completo', versao: 1, gerado_em: new Date().toISOString(), de: ON1, ate: TZ2, hoje, completo: false,
              resumo: { dias: dias.length, dias_nao_lidos: [], comandas: 3, comandas_nao_lidas: 1, nao_finalizados: 1 }, dias, avisos: [],
              agendamentos: [
                ag('TC-1', TZ1, '09:00', 'Davi', 'Completo Um', '(35) 99999-0514', '-CORTE DE CABELO'),
                ag('TC-2', TZ1, '11:00', 'Caique', 'Completo Dois', '(35) 99999-0515', 'Barba'),      // mudou de hora lá
                ag('TC-5', TZ2, '10:00', 'Davi', 'Completo Cinco', '(35) 99999-0517', 'Barba')],     // novo; o TC-6 foi desmarcado lá
              bloqueios: [],
              comandas: [
                { id: 'TC-K1', dia: ON1, hora: '07:10', ate: '07:55', profissional: 'Davi', cliente: 'Completo Um', telefone: '(35) 99999-0514', lida: true,
                  servicos: [{ nome: '-CORTE DE CABELO', valor: 40, desconto: 0 }], produtos: [], pagamentos: [{ forma: 'Pix', valor: 40 }], total: 40, sinal: 0, obs: '' },
                { id: 'TC-K2', dia: ON1, hora: '07:10', ate: '07:55', profissional: 'Caique', cliente: 'Completo Dois', telefone: '(35) 99999-0515', lida: true,
                  servicos: [{ nome: 'Barba', valor: 38, desconto: 0 }], produtos: [{ nome: 'Pomada Trazida', qtd: 1, valor: 30, desconto: 0 }],
                  pagamentos: [{ forma: 'Dinheiro', valor: 68 }], total: 68, sinal: 0, obs: '' },
                { id: 'TC-K3', dia: ON1, hora: '08:10', ate: null, profissional: 'Davi', cliente: 'Completo Não Lido', telefone: '', lida: false, erro: 'não abriu' }],
              nao_finalizados: [ag('TC-N1', ON1, '09:10', 'Davi', 'Completo Em Aberto', '', 'Barba')],
              clube: { lido: true, meses: [ON3.slice(0, 7)], valores_em: 'reais', sem_dia_do_pagamento: 0,
                contratos: [{ id: 'CT1', nome: 'Sócio Trazido', telefone: '(35) 99999-0516', ativo: true, desde: ON3, plano: PLANO.toUpperCase(), cartao: false }],
                cobrancas: [{ id: 'CB1', contrato: 'CT1', nome: 'Sócio Trazido', telefone: '(35) 99999-0516', plano: PLANO.toUpperCase(), vencimento: ON3, dia: +ON3.slice(8),
                  valor: 79.9, pago: true, excluida: false, contrato_ativo: true, recusada: false, online: true, pago_em: ON3, pix: true }] },
              produtos: [{ id: 1, nome: 'Cera Trazida', preco: 25, custo: 10, controla_estoque: false, estoque: 0, comissao: 0, ativo: true, ordem: 1 }] }, extra)));
            const quieto = async () => ({
              wa: (await q("select count(*)::int n from ag_wa_saida where chave = any($1) and tipo not in ('lembrete_dia', 'lembrete_vespera')", [CCH]))[0].n,
              painel: (await q("select count(*)::int n from ag_notificacoes where criado_em > now() - interval '5 minutes' and (titulo ilike '%Completo%' or texto ilike '%Completo%' or texto ilike '%Sócio Trazido%')"))[0].n });
            try {
              await passo('ler tudo: o arquivo completo mostra a prévia de cada parte (o que mudou lá, comandas, clube e produtos) sem gravar nada', async () => {
                await page.goto(HOST + '#trazer'); await page.waitForSelector('#trzBt');
                await semEscolhas(); await page.setInputFiles('#trzF', { name: 'agendamentos-futuros-antes.json', mimeType: 'application/json', buffer: antigo() });
                await page.waitForSelector('#trzK'); await page.click('#trzOk'); await page.waitForSelector('.ov'); await confirma(0); await toast(/os horários estão na agenda/);
                await semEscolhas(); await page.setInputFiles('#trzF', { name: 'agenda-servico-completo-teste.json', mimeType: 'application/json', buffer: completo() });
                await page.waitForSelector('#trzCmd');
                const p = await page.evaluate(() => ({ ag: TRZ.prev.ag, x: TRZ.prev.tudo }));
                if (p.ag.entram !== 1 || p.ag.ja_importados !== 2) throw new Error('horários: ' + JSON.stringify(p.ag));
                if (p.x.sum.sumiram !== 1 || p.x.sum.mudaram !== 1) throw new Error('o que mudou lá: ' + JSON.stringify(p.x.sum));
                if (p.x.cmd.total !== 3 || p.x.cmd.entram !== 2 || p.x.cmd.nao_lidas !== 1 || p.x.cmd.valor_centavos !== 10800) throw new Error('comandas: ' + JSON.stringify(p.x.cmd));
                if (p.x.clube.novos !== 1 || p.x.clube.baixas !== 1 || p.x.clube.valor_centavos !== 7990) throw new Error('clube: ' + JSON.stringify(p.x.clube));
                if (p.x.prod.novos !== 1) throw new Error('produtos: ' + JSON.stringify(p.x.prod));
                const k = await page.$$eval('#trzCmd .kpi .v', e => e.map(x => x.textContent.replace(/\s/g, ' ')).join('|')); if (k !== '2|R$ 108,00|1') throw new Error('números das comandas: ' + k);
                const kc = await page.$$eval('#trzClube .kpi .v', e => e.map(x => x.textContent).join('|')); if (kc !== '1|1|0') throw new Error('números do clube: ' + kc);
                if (!/Completo Não Lido/.test(await page.textContent('#trzCmdFora'))) throw new Error('não listou a comanda que não entra');
                const s = await page.textContent('#trzSum'); if (!/1horário que veio de lá não existe mais lá/.test(s) || !/1horário mudou de dia, hora ou profissional/.test(s)) throw new Error('o que mudou: ' + s);
                if (!(await page.isChecked('#trzSumCk'))) throw new Error('"tirar o que mudou" devia vir marcado');
                if (!/1produto novo entra/.test(await page.textContent('#trzProd'))) throw new Error('produtos: ' + await page.textContent('#trzProd'));
                const a = await page.textContent('#trzArq'); if (!/3 comandas finalizadas/.test(a) || !/clube: 1 pessoa/.test(a) || !/continua em aberto lá/.test(a)) throw new Error('arquivo: ' + a);
                if (!/Trazer tudo/.test(await page.textContent('#trzOk')) || await page.isDisabled('#trzOk')) throw new Error('botão: ' + await page.textContent('#trzOk'));
                const b = await q("select (select count(*)::int from ag_agendamentos where as_imp_em is not null) c, (select count(*)::int from ag_assinantes where telefone_chave = any($1)) s, (select count(*)::int from ag_produtos where nome = 'Cera Trazida') p, (select count(*)::int from ag_agendamentos where as_id in ('TC-1','TC-2','TC-6') and status = 'confirmado') h", [CCH]);
                if (b[0].c || b[0].s || b[0].p || b[0].h !== 3) throw new Error('a prévia gravou: ' + JSON.stringify(b[0]));
                await page.screenshot({ path: OUT + 'painel-trazer-completo-previa.png', fullPage: true });
              });
              await passo('ler tudo: "Trazer tudo" confirma cada parte, traz num lote só e não avisa ninguém', async () => {
                await page.click('#trzOk'); await page.waitForSelector('.ov');
                const c = (await page.textContent('.ov:last-of-type')).replace(/\s/g, ' ');
                if (!/2 horários saem da agenda/.test(c) || !/2 horários marcados entram/.test(c) || !/2 comandas finalizadas \(R\$ 108,00\)/.test(c) || !/1 mensalidade paga \(R\$ 79,90\)/.test(c)
                  || !/1 contrato novo/.test(c) || !/1 produto novo/.test(c) || !/Nenhum cliente é avisado/.test(c)) throw new Error('confirmação: ' + c);
                await confirma(0); await toast(/está tudo no painel/); await page.waitForSelector('#trzFim');
                const f = (await page.textContent('#trzFim')).replace(/\s/g, ' ');
                if (!/2 horários entraram/.test(f) || !/2 horários saíram da agenda/.test(f) || !/2 comandas finalizadas entraram \(R\$ 108,00\)/.test(f) || !/1 mensalidade paga entrou no Clube \(R\$ 79,90\)/.test(f)
                  || !/1 contrato novo/.test(f) || !/1 produto novo/.test(f)) throw new Error('resultado: ' + f);
                const k = await q("select a.as_id, a.status, a.total::float t, a.origem, a.cliente_chave ch, (select coalesce(sum(p.valor), 0)::float from ag_pagamentos p where p.agendamento_id = a.id) pg, (select count(*)::int from ag_vendas_produtos v where v.agendamento_id = a.id) vp from ag_agendamentos a where a.as_imp_em is not null order by a.as_id");
                if (k.length !== 2 || k.some(x => x.status !== 'concluido' || x.origem !== 'agenda_servico' || x.t !== x.pg) || k[0].t !== 40 || k[1].t !== 68 || k[1].vp !== 1 || k[0].ch !== CCH[0])
                  throw new Error('comandas no banco: ' + JSON.stringify(k));
                const h = await q("select as_id, to_char(inicio, 'HH24:MI') h from ag_agendamentos where as_id like 'TC-_' and status = 'confirmado' order by as_id");
                if (h.map(x => x.as_id + '@' + x.h).join(',') !== 'TC-1@09:00,TC-2@11:00,TC-5@10:00') throw new Error('horários no banco: ' + JSON.stringify(h));
                const s = await q("select s.status, s.valor::float v, s.importado, s.cobranca, (select count(*)::int from ag_cobrancas c where c.assinante_chave = s.telefone_chave and c.status = 'paga') pagas, (select count(*)::int from ag_clube_receb r where r.as_id = 'CB1') rc from ag_assinantes s where s.telefone_chave = $1", [CCH[2]]);
                if (s.length !== 1 || s[0].status !== 'ativo' || s[0].v !== 79.9 || !s[0].importado || s[0].cobranca !== 'manual' || s[0].pagas !== 1 || s[0].rc !== 1) throw new Error('clube no banco: ' + JSON.stringify(s));
                if ((await q("select count(*)::int n from ag_produtos where nome = 'Cera Trazida' and preco = 25"))[0].n !== 1) throw new Error('o produto não entrou');
                if ((await q("select count(*)::int n from ag_fut_lotes where desfeito_em is null"))[0].n !== 2) throw new Error('devia ser um lote só para o arquivo completo');
                const a = await quieto(); if (a.wa || a.painel) throw new Error('trazer avisou alguém: ' + JSON.stringify(a));
                await page.waitForFunction(() => /comandas finalizadas/.test(document.querySelector('#trzLotes').textContent), null, { timeout: 5000 });
                const l = (await page.textContent('#trzLotes')).replace(/\s/g, ' ');
                if (!/2 comandas finalizadas \(R\$ 108,00\)/.test(l) || !/clube: 1 mensalidade \(R\$ 79,90\)/.test(l) || !/1 contrato novo/.test(l) || !/1 produto novo/.test(l)) throw new Error('lista: ' + l);
                await page.screenshot({ path: OUT + 'painel-trazer-completo-pronto.png', fullPage: true });
                await page.click('#trzVer'); await page.waitForSelector('#agCols .colb'); await page.click('#chips .chipb[data-b="todos"]');
                await page.waitForFunction(() => [...document.querySelectorAll('#agCols .ev')].some(e => /Completo Um/.test(e.textContent)), null, { timeout: 6000 })
                  .catch(() => { throw new Error('a comanda finalizada não apareceu na agenda do dia'); });
              });
              await passo('ler tudo: o mesmo arquivo de novo não repete nada; desfazer tira comandas, horários, clube e produto', async () => {
                await page.goto(HOST + '#trazer'); await page.waitForSelector('#trzBt');
                await semEscolhas(); await page.setInputFiles('#trzF', { name: 'agenda-servico-completo-teste.json', mimeType: 'application/json', buffer: completo() });
                await page.waitForSelector('#trzCmd');
                const p = await page.evaluate(() => ({ ag: TRZ.prev.ag, x: TRZ.prev.tudo }));
                if (p.ag.entram || p.x.cmd.entram || p.x.cmd.ja_importados !== 2 || p.x.clube.baixas || p.x.clube.ja_pagas !== 1 || p.x.clube.novos || p.x.prod.novos || p.x.prod.iguais !== 1
                  || p.x.sum.sumiram || p.x.sum.mudaram) throw new Error('prévia repetida: ' + JSON.stringify(p));
                if (!(await page.isDisabled('#trzOk'))) throw new Error('deixou trazer de novo');
                await page.waitForSelector('#trzLotes [data-lz]'); await page.click('#trzLotes [data-lz]'); await page.waitForSelector('.ov');
                if (!/Também saem as comandas finalizadas/.test(await page.textContent('.ov:last-of-type'))) throw new Error('desfazer não avisou das outras partes');
                await confirma(0); await toast(/Tirei 4 horários e comandas\. Clube: 1 mensalidade\. 1 contrato novo\. 1 produto\./);
                const b = await q("select (select count(*)::int from ag_agendamentos where as_imp_em is not null) c, (select count(*)::int from ag_assinantes where telefone_chave = any($1)) s, (select count(*)::int from ag_clube_receb where as_id = 'CB1') r, (select count(*)::int from ag_produtos where nome = 'Cera Trazida') p, (select count(*)::int from ag_agendamentos where as_id like 'TC-_' and status = 'confirmado') h", [CCH]);
                if (b[0].c || b[0].s || b[0].r || b[0].p || b[0].h !== 1) throw new Error('sobrou coisa: ' + JSON.stringify(b[0]));
                const a = await quieto(); if (a.wa || a.painel) throw new Error('desfazer avisou alguém: ' + JSON.stringify(a));
              });
              await passo('ler tudo (052): mensalidade paga junto fica fora da comanda; a que mudou lá é trocada; a lançada à mão diferente aparece para conferir', async () => {
                const cm = (id, hora, prof, cli, tel, serv, pag, extra) => Object.assign({ id, dia: ON1, hora, ate: null, profissional: prof, cliente: cli, telefone: tel, lida: true,
                  servicos: serv, produtos: [], pagamentos: pag, total: 0, sinal: 0, assinaturas: 0, obs: '' }, extra);
                const doze = v => [{ nome: '-CORTE DE CABELO', valor: v, desconto: 0 }];
                const arq = v => completo({ gerado_em: new Date().toISOString(), agendamentos: [], nao_finalizados: [], produtos: [], clube: { lido: true, contratos: [], cobrancas: [] }, comandas: [
                  cm('TC-M1', '07:10', 'Davi', 'Completo Um', '(35) 99999-0514', doze(40), [{ forma: 'Pix', valor: 119.9 }], { assinaturas: 1 }),
                  cm('TC-M2', '07:55', 'Davi', 'Completo Dois', '(35) 99999-0515', doze(v), [{ forma: 'Pix', valor: v }]),
                  cm('TC-M3', '07:10', 'Caique', 'Completo Seis', '(35) 99999-0517', doze(38), [{ forma: 'Pix', valor: 38 }])] });
                await q("insert into ag_agendamentos(barbearia_id, barbeiro_id, cliente_nome, cliente_telefone, cliente_chave, data, inicio, fim, duracao_min, origem, status, total) select b.barbearia_id, b.id, 'Completo Seis', '', 'sem:tc052', $1, '07:00', '07:30', 30, 'painel', 'concluido', 40 from ag_barbeiros b where b.nome = 'Caique'", [ON1]);
                const abre = async v => { await page.goto(HOST + '#trazer'); await page.waitForSelector('#trzBt'); await semEscolhas();
                  await page.setInputFiles('#trzF', { name: 'agenda-servico-completo-052.json', mimeType: 'application/json', buffer: arq(v) }); await page.waitForSelector('#trzCmd');
                  await page.waitForFunction(() => TRZ.prev && TRZ.prev.tudo && !TRZ.rod); return page.evaluate(() => TRZ.prev.tudo); };
                let p = await abre(40);
                if (p.cmd.entram !== 2 || p.cmd.mensalidades !== 1 || p.cmd.ja_existe !== 1 || p.cmd.valor_centavos !== 8000) throw new Error('prévia: ' + JSON.stringify(p.cmd));
                const cf = (await page.textContent('#trzCmdConf')).replace(/\s/g, ' ');
                if (!/Lançadas à mão aqui e diferentes de lá/.test(cf) || !/Completo Seis/.test(cf) || !/lá R\$ 38,00 · aqui R\$ 40,00 às 07:00/.test(cf)) throw new Error('para conferir: ' + cf);
                if (!/a mensalidade conta em Clube, não na comanda/.test(await page.textContent('#trzCmd')) || await page.$('#trzCmdMud')) throw new Error('textos da prévia');
                await page.click('#trzOk'); await page.waitForSelector('.ov'); await confirma(0); await toast(/está tudo no painel/); await page.waitForSelector('#trzFim');
                const b = await q("select a.as_id, a.total::float t, (select string_agg(p.forma_nome || p.valor::float, ',') from ag_pagamentos p where p.agendamento_id = a.id) pg from ag_agendamentos a where a.as_id like 'TC-M_' order by 1");
                if (JSON.stringify(b) !== JSON.stringify([{ as_id: 'TC-M1', t: 40, pg: 'Pix40' }, { as_id: 'TC-M2', t: 40, pg: 'Pix40' }])) throw new Error('banco: ' + JSON.stringify(b));
                p = await abre(45);
                if (p.cmd.entram || p.cmd.atualizadas !== 1 || p.cmd.ja_importados !== 1) throw new Error('segunda prévia: ' + JSON.stringify(p.cmd));
                const mu = (await page.textContent('#trzCmdMud')).replace(/\s/g, ' ');
                if (!/Completo Dois/.test(mu) || !/de R\$ 40,00 para R\$ 45,00/.test(mu)) throw new Error('mudam de valor: ' + mu);
                await page.screenshot({ path: OUT + 'painel-trazer-confere.png', fullPage: true });
                await page.click('#trzOk'); await page.waitForSelector('.ov');
                if (!/1 comanda que já veio fica igual ao que está lá agora/.test((await page.textContent('.ov:last-of-type')).replace(/\s/g, ' '))) throw new Error('confirmação: ' + await page.textContent('.ov:last-of-type'));
                await confirma(0); await toast(/está tudo no painel/); await page.waitForSelector('#trzFim');
                if (!/1 comanda que já tinha vindo ficou igual/.test((await page.textContent('#trzFim')).replace(/\s/g, ' '))) throw new Error('fim: ' + await page.textContent('#trzFim'));
                const c = await q("select count(*)::int n, sum(total)::float t from ag_agendamentos where as_id = 'TC-M2'"); if (c[0].n !== 1 || c[0].t !== 45) throw new Error('trocada: ' + JSON.stringify(c));
                const a = await quieto(); if (a.wa || a.painel) throw new Error('avisou alguém: ' + JSON.stringify(a));
                await q("delete from ag_agendamentos where as_id like 'TC-M_' or cliente_chave = 'sem:tc052'"); await q("delete from ag_fut_lotes where arquivo = 'agenda-servico-completo-052.json'");
                await page.goto(HOST + '#trazer'); await page.waitForSelector('#trzBt');
              });
              await passo('ler tudo: com dia não lido não tira o que mudou lá; "encerrar quem saiu" e "atualizar produtos" vêm desligados', async () => {
                const faltou = dias.map((d, i) => i === 3 ? Object.assign({}, d, { erro: 'não leu' }) : d);
                await semEscolhas(); await page.setInputFiles('#trzF', { name: 'agenda-servico-completo-furo.json', mimeType: 'application/json', buffer: completo({ dias: faltou, resumo: { dias_nao_lidos: [faltou[3].dia] } }) });
                await page.waitForSelector('#trzCmd');
                if (await page.$('#trzSumCk')) throw new Error('ofereceu tirar com dia não lido');
                if (!/Nem todos os dias do período foram lidos/.test(await page.textContent('#trzSum'))) throw new Error('sem o aviso: ' + await page.textContent('#trzSum'));
                const t = await page.evaluate(() => ({ sum: TRZ.arq.tudo.sumOk, enc: TRZ.enc, atu: TRZ.atu, passos: trzPassos(TRZ.arq, true).map(x => x.k).join(',') }));
                if (t.sum || t.enc || t.atu || /sumidos/.test(t.passos) || !/^fut,produtos,comandas,clube$/.test(t.passos)) throw new Error(JSON.stringify(t));
                const d = await page.evaluate(() => trzPassos(TRZ.arq, true).filter(x => x.k !== 'fut').map(x => { const o = x.d(); return [o.parte, o.encerrar, o.atualizar]; }));
                if (d.some(x => x[1] === true || x[2] === true)) throw new Error('mandaria encerrar ou atualizar sem pedir: ' + JSON.stringify(d));
              });
              // extensão 1.13.0: o clube vem só pelas cobranças (recebidas, vencidas e a receber), sem a lista de contratos
              const SF = ['35999990671', '35999990672', '35999990673', '35999990674'], SCH = SF.map(f => f.slice(0, 2) + f.slice(-8));
              const cobr = (id, i, nome, valor, x) => Object.assign({ id, contrato: 'S' + id, nome, telefone: '(35) 99999-0' + SF[i].slice(-3), plano: PLANO.toUpperCase(), vencimento: ON3,
                dia: +ON3.slice(8), valor, pago: false, excluida: false, contrato_ativo: true, vencida: false, recusada: false, online: false, pago_em: null, pix: false }, x);
              const soCobrancas = () => completo({ clube: { lido: true, so_cobrancas: true, meses: [ON3.slice(0, 7)], valores_em: 'reais', sem_dia_do_pagamento: 0, contratos: [], cobrancas: [
                cobr('SC1', 0, 'Só Cobrança Um', 79.9, { pago: true, pago_em: ON3 }),                                       // recebida: contrato novo + pagamento
                cobr('SC2', 3, 'Só Cobrança Dois', 89.9, { vencida: true }),                                                  // vencida: contrato novo, sem pagamento
                cobr('SC3', 1, 'Só Cobrança Saiu', 129.9, { pago: true, pago_em: ON3, excluida: true, contrato_ativo: false }), // recebida de contrato excluído lá: só o pagamento
                cobr('SC4', 2, 'Só Cobrança Fora', 50, { excluida: true, contrato_ativo: false })] } });                       // em aberto de contrato excluído lá: não entra
              try {
                await passo('ler tudo: clube só pelas cobranças (sem a lista de contratos) monta o assinante pela cobrança e mostra os totais do mês de lá', async () => {
                  await semEscolhas(); await page.setInputFiles('#trzF', { name: 'agenda-servico-completo-so-cobrancas.json', mimeType: 'application/json', buffer: soCobrancas() });
                  // o #trzClube do arquivo anterior ainda pode estar na tela: espera o arquivo novo e a prévia dele
                  await page.waitForFunction(() => TRZ.arq && TRZ.arq.tudo && TRZ.arq.tudo.soCob && TRZ.prev && TRZ.prev.tudo && !TRZ.rod, null, { timeout: 8000 });
                  await page.waitForSelector('#trzClube');
                  const t = await page.evaluate(() => ({ n: TRZ.arq.tudo.pessoas.length, so: TRZ.arq.tudo.soCob, exc: TRZ.arq.tudo.clubeExcPagas, meses: TRZ.arq.tudo.clubeMeses,
                    at: TRZ.arq.tudo.pessoas.map(p => [p.nome, p.ativo, p.plano !== '', p.cobrancas.length]), c: TRZ.prev.tudo.clube }));
                  if (t.n !== 3 || !t.so || t.exc !== 1 || JSON.stringify(t.at) !== JSON.stringify([['Só Cobrança Um', true, true, 1], ['Só Cobrança Dois', true, true, 1], ['Só Cobrança Saiu', false, true, 1]]))
                    throw new Error('pessoas do arquivo: ' + JSON.stringify(t));
                  const m = t.meses[0] || {}, r2 = v => Math.round(v * 100) / 100;
                  if (t.meses.length !== 1 || m.mes !== ON3.slice(0, 7) || m.total !== 4 || r2(m.valor) !== 349.7 || m.rec !== 2 || r2(m.vRec) !== 209.8 || m.aRec !== 1 || r2(m.vARec) !== 50 || m.venc !== 1 || r2(m.vVenc) !== 89.9)
                    throw new Error('totais do mês: ' + JSON.stringify(t.meses));
                  if (t.c.novos !== 2 || t.c.baixas !== 2 || t.c.valor_centavos !== 20980 || t.c.baixas_sairam !== 1 || t.c.inativos !== 1 || t.c.sairam) throw new Error('prévia do clube: ' + JSON.stringify(t.c));
                  const x = (await page.textContent('#trzClube')).replace(/\s/g, ' ');
                  if (!/O clube veio só pelas cobranças de lá/.test(await page.textContent('#trzSoCob'))) throw new Error('sem o aviso de só cobranças');
                  if (!x.includes(ON3.slice(5, 7) + '/' + ON3.slice(0, 4) + ' no Agenda Serviço: 4 cobranças (R$ 349,70) · 2 recebidas (R$ 209,80) · 1 a receber (R$ 50,00) · 1 vencida (R$ 89,90)')) throw new Error('linha do mês: ' + x);
                  if (!/1mensalidade recebida é de contrato excluído lá: entra o pagamento/.test(x) || !/1mensalidade paga por quem já saiu do clube/.test(x)) throw new Error('linhas do clube: ' + x);
                  const kc = await page.$$eval('#trzClube .kpi .v', e => e.map(v => v.textContent).join('|')); if (kc !== '2|2|0') throw new Error('números do clube: ' + kc);
                  if (!/clube: 3 pessoas/.test(await page.textContent('#trzArq'))) throw new Error('arquivo: ' + await page.textContent('#trzArq'));
                  if (await page.$('#trzEnc')) throw new Error('ofereceu encerrar sem ninguém ter saído');
                  if ((await q("select count(*)::int n from ag_assinantes where telefone_chave = any($1)", [SCH]))[0].n) throw new Error('a prévia gravou');
                  await page.screenshot({ path: OUT + 'painel-trazer-so-cobrancas.png', fullPage: true });
                });
                await passo('ler tudo: clube só pelas cobranças entra (2 contratos e 2 pagamentos) e o desfazer tira tudo', async () => {
                  await page.click('#trzOk'); await page.waitForSelector('.ov'); await confirma(0); await toast(/está tudo no painel/); await page.waitForSelector('#trzFim');
                  const s = await q("select s.telefone_chave ch, s.status, s.valor::float v, s.importado, s.plano_id is not null pl, (select count(*)::int from ag_cobrancas c where c.assinante_chave = s.telefone_chave and c.status = 'paga') pagas from ag_assinantes s where s.telefone_chave = any($1) order by 1", [SCH]);
                  if (JSON.stringify(s) !== JSON.stringify([{ ch: SCH[0], status: 'ativo', v: 79.9, importado: true, pl: true, pagas: 1 }, { ch: SCH[3], status: 'ativo', v: 89.9, importado: true, pl: true, pagas: 0 }]))
                    throw new Error('contratos no banco: ' + JSON.stringify(s));
                  const r = await q("select as_id, valor::float v, assinante_chave is not null com from ag_clube_receb where as_id in ('SC1', 'SC2', 'SC3', 'SC4') order by as_id");
                  if (JSON.stringify(r) !== JSON.stringify([{ as_id: 'SC1', v: 79.9, com: true }, { as_id: 'SC3', v: 129.9, com: false }])) throw new Error('pagamentos no banco: ' + JSON.stringify(r));
                  const a = await quieto(); if (a.wa || a.painel) throw new Error('trazer avisou alguém: ' + JSON.stringify(a));
                  await page.goto(HOST + '#trazer'); await page.waitForSelector('#trzLotes [data-lz]'); await page.click('#trzLotes [data-lz]'); await page.waitForSelector('.ov');
                  await confirma(0); await toast(/Tirei/);
                  const b = await q("select (select count(*)::int from ag_assinantes where telefone_chave = any($1)) s, (select count(*)::int from ag_clube_receb where as_id in ('SC1', 'SC2', 'SC3', 'SC4')) r, (select count(*)::int from ag_cobrancas where assinante_chave = any($1)) c", [SCH]);
                  if (b[0].s || b[0].r || b[0].c) throw new Error('o desfazer deixou coisa: ' + JSON.stringify(b[0]));
                });
              } finally {
                await q("delete from ag_cobrancas where assinante_chave = any($1)", [SCH]);
                await q("delete from ag_clube_receb where assinante_chave = any($1) or as_id in ('SC1', 'SC2', 'SC3', 'SC4')", [SCH]);
                await q("delete from ag_assinantes where telefone_chave = any($1)", [SCH]); await q("delete from ag_clientes where chave = any($1)", [SCH]);
              }
            } finally {
              await q("delete from ag_cobrancas where assinante_chave = any($1)", [CCH]); await q("delete from ag_clube_receb where assinante_chave = any($1)", [CCH]);
              await q("delete from ag_assinantes where telefone_chave = any($1)", [CCH]);
              await q("delete from ag_produtos where nome = 'Cera Trazida'"); await q("delete from ag_imp_assin_lotes where arquivo = 'Leitura completa do Agenda Serviço'");
              await q("delete from ag_wa_saida where chave = any($1)", [CCH]); await q("delete from ag_clientes where chave = any($1)", [CCH]);
            }
          }
        } finally {
          await page.evaluate(() => { if (window.__admReal) window.adm = window.__admReal; }).catch(() => {});
          await q("delete from ag_agendamento_servicos where agendamento_id in (select id from ag_agendamentos where fut_lote is not null)");
          await q("delete from ag_agendamentos where fut_lote is not null"); await q("delete from ag_bloqueios where fut_lote is not null");
          await q("delete from ag_fut_lotes");
        }
      }
      // ---------------- pagamentos online pela InfinitePay (019): a função ag-pagamento roda aqui, com uma InfinitePay de mentira
      const { criarHandler } = await import('../supabase/functions/ag-pagamento/logica.ts');
      const CHK = 'https://checkout.infinitepay.io/';
      m.funcao('ag-pagamento', criarHandler({
        rpc: (fn, args) => m.rpcComo('service_role', fn, args), timeoutMs: 3000, log: () => {},
        funcaoUrl: 'https://pibuakgjfphxlhvcilwv.supabase.co/functions/v1/ag-pagamento',
        buscar: async (url, init) => { const c = JSON.parse(init.body);
          if (url.endsWith('/links')) return Response.json({ url: CHK + c.handle + '/' + c.order_nsu });
          return new Response('?', { status: 404 }); } }));
      // o cliente paga: a InfinitePay avisa a função (aqui, direto no banco, como o webhook faz no ar)
      const pagar = (kid, centavos, metodo = 'pix') => m.rpcComo('service_role', 'ag_pag_confirmar', { p_id: kid, p_dados: { pago: true,
        valor_centavos: centavos, pago_centavos: centavos, parcelas: 1, metodo, transaction_nsu: 'T' + kid.slice(0, 8), slug: 'S' + kid.slice(0, 8),
        recibo_url: 'https://recibo.test/' + kid.slice(0, 8) } });
      const PAGDIA = (() => { const d = new Date(DIA + 'T12:00:00'); d.setDate(d.getDate() + 6); return d.toLocaleDateString('sv-SE'); })();   // terça seguinte: dia livre
      await passo('pagamentos online: InfiniteTag em Configurações, ligar e testar com R$ 1,00', async () => {
        await page.goto(HOST + '#agenda'); await page.waitForSelector('#agCols .colb');
        await page.goto(HOST + '#config'); await page.waitForSelector('#pgB #pgT');
        const st = await page.textContent('#pgB .pgst'); if (!/Desligado/.test(st) || !/Ainda não testado/.test(st)) throw new Error('começo: ' + st);
        await page.check('#pgA'); await page.click('#pgOk');
        if (!/InfiniteTag/.test(await page.textContent('#pgE'))) throw new Error('ligou sem InfiniteTag: ' + await page.textContent('#pgE'));
        await page.fill('#pgT', 'minha loja!'); await page.click('#pgOk');
        await page.waitForFunction(() => /InfiniteTag inválida/.test(document.querySelector('#pgE').textContent));
        if ((await q('select count(*)::int n from ag_pag_config where ativo'))[0].n) throw new Error('ligou com InfiniteTag inválida');
        await page.fill('#pgT', '$Demoi_Teste'); await page.check('#pgM'); await page.check('#pgV');
        if (!(await page.isChecked('#pgR'))) throw new Error('"pagar a mensalidade pelo site" deveria vir marcado');
        if (await page.isChecked('#pgI')) throw new Error('"inclusive quem veio do Agenda Serviço" deveria vir desmarcado');
        if (!/0 hoje/.test(await page.textContent('#pgB'))) throw new Error('sem a conta de quem veio do Agenda Serviço');
        await page.click('#pgOk'); await toast(/Pagamentos online salvos/);
        const c = (await q('select infinitetag t, ativo, ao_marcar, atraso_online, venda_site, importados_online i from ag_pag_config'))[0];
        if (c.t !== 'demoi_teste' || !c.ativo || !c.ao_marcar || !c.atraso_online || !c.venda_site || c.i) throw new Error('config: ' + JSON.stringify(c));
        await page.waitForFunction(() => /Ligado/.test(document.querySelector('#pgB .pgst').textContent));
        if (await page.inputValue('#pgT') !== '$demoi_teste') throw new Error('tag na tela: ' + await page.inputValue('#pgT'));
        await page.click('#pgTs'); await page.waitForSelector('.ov #lpU');
        const v = (await page.textContent('.ov .lkval')).replace(/\s/g, ' '); if (v !== 'R$ 1,00') throw new Error('valor: ' + v);
        const url = await page.inputValue('.ov #lpU'); if (!url.startsWith(CHK + 'demoi_teste/')) throw new Error('link: ' + url);
        if (!(await page.$(`.ov a.btn[href="${url}"]`))) throw new Error('sem o botão "Abrir e pagar"');
        await espera(250); await page.screenshot({ path: OUT + 'admin-pag-teste.png' });
        await page.keyboard.press('Escape'); await semModal();
        const r = await pagar(url.split('/').pop(), 100); if (!r || !r.pago) throw new Error('confirmar: ' + JSON.stringify(r));
        await page.goto(HOST + '#agenda'); await page.waitForSelector('#agCols .colb');
        await page.goto(HOST + '#config'); await page.waitForFunction(() => /Teste pago/.test((document.querySelector('#pgB .pgst') || {}).textContent || ''));
        await buscarAvisos(() => NT.itens.some(n => n.tipo === 'pagamento' && n.titulo === 'Pagamento de teste recebido'));
        const card = (await (await page.$('#pgB')).evaluateHandle(e => e.closest('.card'))).asElement();
        await card.scrollIntoViewIfNeeded(); await espera(200); await card.screenshot({ path: OUT + 'admin-config-pagamentos.png' });
      });
      await passo('lista do Agenda Serviço: Pagamentos online e Mensagens do clube dizem quantos ficam de fora enquanto ele cobra', async () => {
        // 2 contratos de mentira, com cobrança manual, vindos de uma "lista" do Agenda Serviço
        const L = (await q("insert into ag_imp_assin_lotes(barbearia_id, arquivo, posicao) values ('60cd4fbd-dc1b-45ba-97d1-052cb6c191c7', 'Teste painel 033', current_date) returning id"))[0].id;
        try {
          await q(`insert into ag_assinantes(barbearia_id, nome, telefone, telefone_chave, plano, valor, dia_vencimento, desde, status, excluido,
                     recorrencia, cobranca, importado, imp_lote, imp_em)
                   select '60cd4fbd-dc1b-45ba-97d1-052cb6c191c7', 'Teste Lista ' || x, '(11) 90000-07' || x, ag_chave('(11) 90000-07' || x), 'Clube', 80, 10,
                          current_date, 'ativo', false, 'mensal', 'manual', true, $1, now()
                     from unnest(array['80', '81']) x`, [L]);
          const man = (await q("select count(*)::int n from ag_assinantes where not excluido and cobranca = 'manual' and status in ('ativo','inadimplente')"))[0].n;
          await page.goto(HOST + '#agenda'); await page.waitForSelector('#agCols .colb');
          await page.goto(HOST + '#config'); await page.waitForSelector('#pgB #pgI');
          const t = (await page.textContent('#pgB')).replace(/\s+/g, ' ');
          if (!t.includes('(' + (man - 2) + ' hoje; os 2 que vieram do Agenda Serviço, só com a opção abaixo ligada)')) throw new Error('assinante paga pelo site: ' + t.slice(0, 700));
          if (!t.includes('cobra a mensalidade deles (2 hoje)') || !t.includes('não recebem as cobranças automáticas do WhatsApp e não compram o plano de novo pelo sistema')) throw new Error('inclusive quem veio de lá: ' + t.slice(0, 900));
          await page.goto(HOST + '#clube'); await page.waitForSelector('#cbTabs'); await page.click('#cbTabs [data-a="msgs"]');
          await page.waitForSelector('#cmBox .cmsg[data-t="clube_recusa"]');
          const h = (await page.textContent('#cmBox .card .hint')).replace(/\s+/g, ' ');
          if (!h.startsWith('O lembrete e as cobranças saem sozinhos para os ' + (man - 2) + ' assinante(s) com cobrança Manual. Os 2 com cobrança Manual que vieram do Agenda Serviço não recebem enquanto ele ainda cobra')) throw new Error('mensagens do clube: ' + h);
        } finally {
          await q('delete from ag_assinantes where imp_lote = $1', [L]);
          await q('delete from ag_imp_assin_lotes where id = $1', [L]);
        }
      });
      await passo('pagamentos online: quem paga a taxa e a chave de API (o painel só mostra o final da chave)', async () => {
        await page.goto(HOST + '#agenda'); await page.waitForSelector('#agCols .colb');
        await page.goto(HOST + '#config'); await page.waitForSelector('#pgB #pgFc');
        const val = () => page.evaluate(() => ['#pgFc', '#pgFa', '#pgFs'].map(s => document.querySelector(s).value).join('|'));
        if (await val() !== '1|1|') throw new Error('começo: ' + await val());
        if (!(await page.$('#pgSemK'))) throw new Error('sem o aviso de que falta a chave');
        if (await page.$('#pgKx')) throw new Error('"apagar a chave" apareceu sem chave guardada');
        await page.selectOption('#pgFa', '0'); await page.selectOption('#pgFs', '3');
        await page.fill('#pgK', 'curta'); await page.click('#pgOk');
        await page.waitForFunction(() => /Chave de API inválida/.test(document.querySelector('#pgE').textContent));
        if ((await q('select count(*)::int n from ag_pag_chave'))[0].n) throw new Error('guardou a chave inválida');
        await page.fill('#pgK', 'sk_teste_PAINEL12345678abcd'); await page.click('#pgOk'); await toast(/Chave guardada/);
        const c = (await q('select taxa_clube, taxa_assinatura, taxa_servico from ag_pag_config'))[0];
        if (c.taxa_clube !== 1 || c.taxa_assinatura !== 0 || c.taxa_servico !== 3) throw new Error('taxas: ' + JSON.stringify(c));
        const k = await q('select api_chave from ag_pag_chave');
        if (k.length !== 1 || k[0].api_chave !== 'sk_teste_PAINEL12345678abcd') throw new Error('chave não guardada');
        await page.waitForSelector('#pgKx');
        if (await val() !== '1|0|3') throw new Error('escolhas na tela: ' + await val());
        const ph = await page.getAttribute('#pgK', 'placeholder');
        if (!/termina em abcd/.test(ph) || await page.inputValue('#pgK') !== '') throw new Error('campo da chave: ' + ph);
        if (await page.$('#pgSemK')) throw new Error('o aviso de falta da chave continuou');
        if ((await page.content()).includes('PAINEL12345678')) throw new Error('a chave apareceu na página');
        const card = (await (await page.$('#pgB')).evaluateHandle(e => e.closest('.card'))).asElement();
        await (await page.$('#pgFc')).scrollIntoViewIfNeeded(); await espera(200); await card.screenshot({ path: OUT + 'admin-config-taxas.png' });
        await page.check('#pgKx'); await page.click('#pgOk'); await toast(/Pagamentos online salvos/);
        if ((await q('select count(*)::int n from ag_pag_chave'))[0].n) throw new Error('não apagou a chave');
        await page.waitForSelector('#pgSemK');
      });
      await passo('pagamentos online: link na comanda; pago, mostra "Pago online" e finaliza sem cobrar de novo', async () => {
        const ra = (await q("select ag_adm($1,$2,'agendar',$3::jsonb) r", [BARBEARIA, PIN, JSON.stringify({ barbeiro_id: CAIQUE, data: PAGDIA, inicio: '14:00',
          servicos: [CORTE], cliente_nome: 'Paga Online', cliente_telefone: '35999990071' })]))[0].r;
        if (!ra || !ra.ok) throw new Error('agendar: ' + JSON.stringify(ra));
        const AG = (await q("select id, (select sum(preco) from ag_agendamento_servicos i where i.agendamento_id=a.id)::numeric(10,2)::text v from ag_agendamentos a where cliente_nome='Paga Online'"))[0];
        await page.goto(HOST + '#agenda'); await page.waitForSelector('#agCols .colb'); await setData('#dPick', PAGDIA);
        await page.waitForSelector('.ev.conf:has-text("Paga Online")'); await page.click('.ev.conf:has-text("Paga Online")');
        await page.waitForSelector('.ov [data-a="link"]:not([hidden])');
        await page.click('.ov [data-a="link"]'); await page.waitForSelector('.ov:last-of-type #lpU');
        const v = (await page.textContent('.ov:last-of-type .lkval')).replace(/\s/g, ' ');
        if (v !== 'R$ ' + AG.v.replace('.', ',')) throw new Error('valor: ' + v + ' (esperado ' + AG.v + ')');
        const url = await page.inputValue('.ov:last-of-type #lpU'); const kid = url.split('/').pop();
        const wa = await page.getAttribute('.ov:last-of-type a.btn.wa', 'href');
        if (!wa || !wa.startsWith('https://wa.me/5535999990071?text=') || !decodeURIComponent(wa).includes(url)) throw new Error('WhatsApp: ' + wa);
        await espera(250); await page.screenshot({ path: OUT + 'admin-pag-link.png' });
        await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); await semModal();
        const r = await pagar(kid, Math.round(Number(AG.v) * 100)); if (!r || !r.pago) throw new Error('confirmar: ' + JSON.stringify(r));
        await page.evaluate(() => carregarDia());
        await page.waitForSelector('.ev.conf:has-text("Paga Online") .tag:has-text("Pago online")');
        await page.click('.ev.conf:has-text("Paga Online")'); await page.waitForSelector('.ov .pgon2');
        if (await page.isVisible('.ov [data-a="link"]')) throw new Error('botão do link com a comanda paga');
        await espera(250); await page.screenshot({ path: OUT + 'admin-pag-comanda.png' });
        await page.waitForSelector('#cFalta');
        if (!/Pago online · /.test(await page.textContent('.ov:last-of-type'))) throw new Error('sem a linha do pago online');
        const f = await page.textContent('#cFalta'); if (!/confere/.test(f)) throw new Error('falta=' + f);
        await finaliza(); await toast(/finalizado/); await semModal();
        const p = await q('select valor::text v, checkout_id is not null onl from ag_pagamentos where agendamento_id=$1', [AG.id]);
        if (p.length !== 1 || !p[0].onl || p[0].v !== AG.v) throw new Error('pagamentos: ' + JSON.stringify(p));
        if ((await q('select status from ag_agendamentos where id=$1', [AG.id]))[0].status !== 'concluido') throw new Error('não finalizou');
      });
      await passo('pagamentos online: link na cobrança do clube, com WhatsApp pronto', async () => {
        await page.goto(HOST + '#clube'); await page.waitForSelector('#cbTabs');
        await page.click('#cbTabs [data-a="contratos"]'); await page.waitForSelector('#aL .list');
        await page.click(`#aL [data-a="${NOVO}"]`); await page.waitForFunction(() => { const h = document.querySelector('#fichaBox .fh h2'); return h && h.textContent === 'Assinante Novo'; });
        await page.waitForSelector('#fT [data-c]');
        let i = await linhaFicha('Vencida'); if (i == null) i = await linhaFicha('A receber'); if (i == null) throw new Error('nenhuma cobrança em aberto na ficha');
        await page.click(`#fT [data-c="${i}"]`); await page.waitForSelector('.ov #cgLk', { state: 'visible' });
        await page.click('.ov #cgLk'); await page.waitForSelector('.ov:last-of-type #lpU');
        const url = await page.inputValue('.ov:last-of-type #lpU');
        const k = (await q('select tipo, status, origem, cliente_chave ch from ag_checkouts where id::text=$1', [url.split('/').pop()]))[0];
        if (!k || k.tipo !== 'cobranca' || k.status !== 'aberto' || k.origem !== 'painel' || k.ch !== NOVO) throw new Error('link: ' + JSON.stringify(k));
        const wa = await page.getAttribute('.ov:last-of-type a.btn.wa', 'href');
        if (!wa || !wa.startsWith('https://wa.me/5535999990050?text=') || !decodeURIComponent(wa).includes(url)) throw new Error('WhatsApp: ' + wa);
        await espera(250); await page.screenshot({ path: OUT + 'admin-pag-cobranca.png' });
        await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); await semModal();
      });
      await passo('pagamentos online: tela com o que entrou e o que espera; cancelar um link', async () => {
        await page.goto(HOST + '#pagonline'); await page.waitForSelector('#poL .kpis');
        if (await page.$('#poL .pgoff')) throw new Error('aviso de desligado com o pagamento ligado');
        const kp = (await page.textContent('#poL .kpis')).replace(/\s/g, ' ');
        const rec = (await q("select coalesce(sum(valor),0)::numeric(10,2)::text v from ag_checkouts where status='pago'"))[0].v;
        if (!kp.includes('R$ ' + rec.replace('.', ','))) throw new Error('recebido: ' + kp + ' (esperado ' + rec + ')');
        await espera(250); await page.screenshot({ path: OUT + 'admin-pag-lista.png' });
        const iAb = await page.$$eval('#poL [data-k]', els => { const e = els.find(x => /Esperando/.test(x.querySelector('.rt2 .tag').textContent) && /Assinante Novo/.test(x.textContent)); return e ? e.dataset.k : null; });
        if (iAb == null) throw new Error('sem o link da cobrança esperando');
        await page.click(`#poL [data-k="${iAb}"]`); await page.waitForSelector('.ov #poX');
        if (!(await page.isVisible('.ov #poC'))) throw new Error('sem o link para copiar');
        await page.click('.ov #poX'); await confirma(0); await toast(/Link cancelado/); await semModal();
        const st = (await q("select status from ag_checkouts where tipo='cobranca' and cliente_chave=$1 order by criado_em desc limit 1", [NOVO]))[0].status;
        if (st !== 'cancelado') throw new Error('status: ' + st);
        await page.click('#poS [data-s="pago"]');
        await page.waitForFunction(() => { const t = [...document.querySelectorAll('#poL [data-k] .rt2 .tag')]; return t.length >= 2 && t.every(x => x.textContent === 'Pago'); });
      });
      await passo('pagamentos online: vender plano por link e o cliente entra no clube ao pagar', async () => {
        await page.goto(HOST + '#clube'); await page.waitForSelector('#cbTabs'); await page.click('#cbTabs [data-a="planos"]');
        await page.waitForSelector('#cbC [data-p]');
        const pl = await page.evaluateHandle(() => [...document.querySelectorAll('#cbC [data-p]')].find(e => (e.querySelector('.t1') || e).textContent.trim().startsWith('Barba (ilimitado)')));
        if (!pl.asElement()) throw new Error('não achei o plano Barba (ilimitado)');
        await pl.asElement().click(); await page.waitForSelector('.ov #pVd', { state: 'visible' });
        await page.click('.ov #pVd'); await page.waitForSelector('.ov #vpOk');
        await page.click('.ov #vpOk'); if (!(await page.textContent('.ov #vpE')).trim()) throw new Error('não pediu o nome');
        await page.fill('.ov #vpN', 'Venda Link'); await page.fill('.ov #vpT', '35999990072');
        await page.click('.ov #vpOk'); await page.waitForSelector('.ov #lpU');
        const v = (await page.textContent('.ov .lkval')).replace(/\s/g, ' '); if (v !== 'R$ 84,90') throw new Error('valor: ' + v);
        const kid = (await page.inputValue('.ov #lpU')).split('/').pop();
        await page.keyboard.press('Escape'); await semModal();
        const r = await pagar(kid, 8490, 'credit_card'); if (!r || !r.pago) throw new Error('confirmar: ' + JSON.stringify(r));
        const s = await q("select status, cobranca, forma_pagamento f from ag_assinantes where telefone_chave=ag_chave('35999990072')");
        if (s.length !== 1 || s[0].status !== 'ativo' || s[0].cobranca !== 'manual' || s[0].f !== 'cartao') throw new Error('assinante: ' + JSON.stringify(s));
        await buscarAvisos(() => NT.itens.some(n => n.tipo === 'pagamento' && n.titulo === 'Nova assinatura pelo link'));
      });
      await passo('pagamentos online: desligar em Configurações', async () => {
        await page.goto(HOST + '#config'); await page.waitForSelector('#pgA:checked');
        await page.uncheck('#pgA'); await page.click('#pgOk'); await toast(/Pagamentos online salvos/);
        if ((await q('select ativo from ag_pag_config'))[0].ativo) throw new Error('não desligou');
        await page.waitForFunction(() => /Desligado/.test(document.querySelector('#pgB .pgst').textContent));
      });
      // ---------------------------------------------------------------- 025: vagas a mais, bloqueio que se repete, a receber, crédito,
      // venda de produto, telefones do plano, "x" do WhatsApp e tema claro (tudo na quarta da outra semana)
      const maisDias = (d0, n) => { const d = new Date(d0 + 'T12:00:00'); d.setDate(d.getDate() + n); return d.toLocaleDateString('sv-SE'); };
      const DIA2 = maisDias(DIA, 7), REC_TEL = '11900000301';
      const irDia = async d => {
        if (await page.evaluate(() => location.hash) !== '#agenda'){ await page.goto(HOST + '#agenda'); }
        await page.waitForSelector('#agCols .colb'); await setData('#dPick', d);
        await page.waitForFunction(x => typeof AG !== 'undefined' && AG.dia && AG.dia.data === x, d); await page.waitForSelector('#agCols .colb'); await espera(150);
      };
      const recarregarDia = async () => { await page.evaluate(() => carregarDia()); await espera(400); };
      await passo('vagas a mais: "+ Vaga" na coluna do Davi cria os horários extras, só com outra cor (no site, só avulsos)', async () => {
        await irDia(DIA2);
        await page.click(`#agCols .vgadd[data-vgb="${DAVI}"]`); await page.click('#vgDig'); await page.waitForSelector('.ov #vOk');
        if (await page.inputValue('.ov #vB') !== DAVI) throw new Error('profissional não veio marcado');
        if (await page.inputValue('.ov #vD') !== DIA2) throw new Error('dia: ' + await page.inputValue('.ov #vD'));
        if (await page.inputValue('.ov #vI') !== '19:00' || await page.inputValue('.ov #vF') !== '20:00') throw new Error('horário padrão');
        if (await page.$('.ov #vVis')) throw new Error('a escolha "só no painel" continuou');
        if (!/só para clientes avulsos e novos/.test(await page.textContent('.ov #vVisH'))) throw new Error('explicação: ' + await page.textContent('.ov #vVisH'));
        await page.click('.ov #vOk'); await toast(/Vaga criada/); await semModal();
        const v = await q("select to_char(inicio,'HH24:MI') i, to_char(fim,'HH24:MI') f, visivel from ag_vagas where barbeiro_id=$1 and data=$2", [DAVI, DIA2]);
        if (v.length !== 1 || v[0].i !== '19:00' || v[0].f !== '20:00' || v[0].visivel !== 'avulso') throw new Error(JSON.stringify(v));
        await page.waitForSelector('#agCols .slot.vaga');
        const t = await page.textContent('#agCols .slot.vaga'); if (t !== '19:00EncaixarAvulso ou membro ausente') throw new Error('a vaga não diz para quem é: ' + t);
        if (await page.$('#agCols .vgh')) throw new Error('a faixa da vaga continuou');
        for (const h of ['19:00', '19:15', '19:30', '19:45']) if (!(await page.$(`.slot.vaga[data-b="${DAVI}"][data-livre="${h}"]`))) throw new Error('sem a vaga das ' + h);
        if (await page.$(`.slot[data-b="${DAVI}"][data-livre="20:00"]`)) throw new Error('passou do fim da vaga');
        const site = await m.rpc('ag_horarios_site', { p_barbearia: BARBEARIA, p_barbeiro: DAVI, p_data: DIA2, p_duracao: 15, p_avulso: true });
        if (!(site || []).some(h => String(h).startsWith('19:'))) throw new Error('o avulso não vê a vaga no site');
        await page.$eval('#agCols .slot.vaga', e => e.scrollIntoView({ block: 'center' })); await espera(200); await page.screenshot({ path: OUT + 'admin-vaga.png' });
      });
      await passo('horários livres: texto por profissional, com e sem vaga a mais, dia, semana e copiar', async () => {
        await page.click('#agLiv'); await page.waitForSelector('.ov #hlX');
        const pronto = async () => { await page.waitForFunction(() => /horário/.test(document.querySelector('.ov #hlN').textContent) && !/Procurando/.test(document.querySelector('.ov #hlN').textContent)); return page.inputValue('.ov #hlX'); };
        const todos = await pronto(); if (!(await page.$('.ov #hlQ [data-k="dia"].on')) || await page.inputValue('.ov #hlD') !== DIA2) throw new Error('não veio no dia da agenda');
        if (!/Davi: /.test(todos) || (todos.match(/^\S.*: \d\d:\d\d/gm) || []).length < 3) throw new Error('todos: ' + todos);
        // sem preferência: os mesmos horários de todos juntos, cada um uma vez, em ordem e sem nome de profissional
        await page.click('.ov #hlS [data-k="1"]'); const sp = await pronto(), hs = t => t.match(/\d\d:\d\d/g) || [];
        if (JSON.stringify(hs(sp)) !== JSON.stringify([...new Set(hs(todos))].sort())) throw new Error('sem preferência: ' + sp);
        if (hs(todos).length <= hs(sp).length || (await page.evaluate(() => barbAtivos().map(b => bnome(b)))).some(n => sp.includes(n))) throw new Error('repetiu horário ou disse o nome: ' + sp);
        if (!(await page.textContent('.ov #hlN')).startsWith(hs(sp).length + ' horários')) throw new Error('contagem: ' + await page.textContent('.ov #hlN'));
        await espera(200); await page.screenshot({ path: OUT + 'admin-horarios-sem-preferencia.png' });
        await page.click('.ov #hlS [data-k="0"]'); if (await pronto() !== todos) throw new Error('não voltou a dizer o barbeiro');
        await page.click(`.ov #hlB [data-b="${DAVI}"]`); const so = await pronto();
        if (await page.isVisible('.ov #hlS')) throw new Error('a escolha continuou com um profissional só');
        if (!/disponíveis com Davi/.test(so) || /19:\d\d/.test(so)) throw new Error('só os disponíveis: ' + so);
        // igual à agenda: todo horário do texto está livre na tela, e cabem 30 minutos
        const H = t => t.match(/\d\d:\d\d/g) || [], tela = await page.$$eval(`#agCols .slot[data-b="${DAVI}"]:not(.vaga)`, e => e.map(x => x.dataset.livre));
        if (!H(so).length || H(so).some(h => !tela.includes(h))) throw new Error('fora da agenda: ' + JSON.stringify([H(so), tela]));
        await page.click('.ov #hlT [data-k="15"]'); const t15 = H(await pronto()); if (JSON.stringify(t15) !== JSON.stringify(tela)) throw new Error('15 min diferente da agenda: ' + JSON.stringify([t15, tela]));
        await page.click('.ov #hlT [data-k="30"]'); await pronto();
        const ocup = await q("select to_char(inicio,'HH24:MI') i, to_char(fim,'HH24:MI') f from ag_agendamentos where barbeiro_id=$1 and data=$2 and status in ('confirmado','concluido')", [DAVI, DIA2]);
        const mn = h => +h.slice(0, 2) * 60 + +h.slice(3); if (H(so).some(h => ocup.some(o => mn(o.i) < mn(h) + 30 && mn(o.f) > mn(h)))) throw new Error('ofereceu horário ocupado');
        await page.click('.ov #hlV [data-k="1"]'); const cv = await pronto();
        for (const h of ['19:00', '19:15', '19:30']) if (!H(cv).includes(h)) throw new Error('sem a vaga das ' + h + ': ' + cv);
        if (H(cv).includes('19:45')) throw new Error('19:45 não cabe em 30 minutos'); if (!/vagas a mais/.test(await page.textContent('.ov #hlN'))) throw new Error('não contou as vagas');
        await espera(200); await page.screenshot({ path: OUT + 'admin-horarios-livres.png' });
        await page.evaluate(() => { window.__c = ''; window.copiar0 = copiar; copiar = async t => { window.__c = t; }; }); await page.click('.ov #hlC');
        if (await page.evaluate(() => { copiar = window.copiar0; return window.__c; }) !== cv) throw new Error('não copiou a mensagem');
        await page.click('.ov #hlQ [data-k="semana"]'); const sem = await pronto(); if ((sem.match(/^\*.+\d\d\/\d\d\*$/gm) || []).length < 3) throw new Error('semana: ' + sem);
        await page.click('.ov [data-x]'); await semModal();
      });
      await passo('vagas a mais: tocar nela dá agendar, editar e excluir; vaga antiga do painel vai para o site ao salvar', async () => {
        await page.click(`.slot.vaga[data-b="${DAVI}"][data-livre="19:00"]`); await page.waitForSelector('.ov #vgAg');
        if (!/19:00 – 20:00/.test(await page.textContent('.ov .vgcab')) || !(await page.$('.ov #vgEd')) || !(await page.$('.ov #vgDel'))) throw new Error('menu da vaga: ' + await page.textContent('.ov .sheet'));
        await espera(200); await page.screenshot({ path: OUT + 'admin-vaga-menu.png' });
        await page.click('.ov #vgAg'); await page.waitForSelector('.ov .vginfo');
        await page.waitForSelector('.ov #fTel');
        await page.fill('#fTel', '35999990801'); await espera(500); await page.fill('#fNome', 'Cliente Vaga');
        await page.check(`#fServs input[data-s="${CORTE}"]`); await page.click('#fOk'); await toast(/Agendado/); await semModal();
        const a = await q("select to_char(inicio,'HH24:MI') i, encaixe from ag_agendamentos where cliente_chave=ag_chave('35999990801')");
        if (a.length !== 1 || a[0].i !== '19:00' || a[0].encaixe !== false) throw new Error(JSON.stringify(a));
        await q("update ag_vagas set visivel='painel' where barbeiro_id=$1 and data=$2", [DAVI, DIA2]); await recarregarDia();   // como as criadas antes da mudança
        const vaga1945 = `.slot.vaga[data-b="${DAVI}"][data-livre="19:45"]`;
        await page.click(vaga1945 + '.pnl'); await page.waitForSelector('.ov #vgEd'); await page.click('.ov #vgEd'); await page.waitForSelector('.ov #vOk');
        if (!/era só do painel: ao salvar/.test(await page.textContent('.ov #vVisH'))) throw new Error('explicação: ' + await page.textContent('.ov #vVisH'));
        await page.click('.ov #vOk'); await toast(/Vaga salva/); await semModal();
        const v = await q('select visivel from ag_vagas where barbeiro_id=$1 and data=$2', [DAVI, DIA2]); if (v[0].visivel !== 'avulso') throw new Error(JSON.stringify(v));
        const tem = (l, h) => (l || []).some(x => String(x).slice(0, 5) === h);
        const av = await m.rpc('ag_horarios_site', { p_barbearia: BARBEARIA, p_barbeiro: DAVI, p_data: DIA2, p_duracao: 15, p_avulso: true });
        const cl = await m.rpc('ag_horarios_site', { p_barbearia: BARBEARIA, p_barbeiro: DAVI, p_data: DIA2, p_duracao: 15, p_avulso: false });
        if (!tem(av, '19:45')) throw new Error('o avulso não vê a vaga: ' + JSON.stringify((av || []).slice(-4)));
        if (tem(cl, '19:45')) throw new Error('o clube viu a vaga');
        await page.waitForSelector(vaga1945 + ':not(.pnl)');
        await page.click(vaga1945); await page.waitForSelector('.ov #vgDel'); await page.click('.ov #vgDel'); await confirma(0); await toast(/Vaga excluída/); await semModal();
        if ((await q('select count(*)::int n from ag_vagas'))[0].n !== 0) throw new Error('a vaga ficou');
        await page.waitForFunction(() => !document.querySelector('#agCols .slot.vaga'));
        if ((await q("select status from ag_agendamentos where cliente_chave=ag_chave('35999990801')"))[0].status !== 'confirmado') throw new Error('apagar a vaga mexeu no horário marcado');
      });
      await passo('vagas a mais: vários horários na mesma janela (07:30, 12:00 e 19:00)', async () => {
        await page.click(`#agCols .vgadd[data-vgb="${DAVI}"]`); await page.click('#vgDig'); await page.waitForSelector('.ov #vMais');
        const linhas = async () => page.$$eval('.ov #vHs .vgrow', rs => rs.map(r => [...r.querySelectorAll('input')].map(i => i.value).join('-')));
        const botao = async () => (await page.textContent('.ov #vOk')).trim();
        if (!/Criar vaga/.test(await botao())) throw new Error('botão: ' + await botao());
        await page.fill('.ov #vI', '07:30'); await page.fill('.ov #vF', '08:00');
        await page.click('.ov #vMais');
        let l = await linhas(); if (l.join(' ') !== '07:30-08:00 08:00-08:30') throw new Error('linha nova: ' + l.join(' '));
        if (!/Criar 2 vagas/.test(await botao())) throw new Error('botão: ' + await botao());
        await page.fill('.ov #vHs .vgrow:nth-child(2) [data-i]', '12:00'); await page.fill('.ov #vHs .vgrow:nth-child(2) [data-f]', '12:30');
        await page.click('.ov #vMais'); await page.click('.ov #vMais');
        l = await linhas(); if (l.length !== 4 || l[2] !== '12:30-13:00' || l[3] !== '13:00-13:30') throw new Error('linhas: ' + l.join(' '));
        await page.click('.ov #vHs .vgrow:nth-child(4) [data-rm]');
        if (!/Criar 3 vagas/.test(await botao())) throw new Error('tirar a linha: ' + await botao());
        await espera(200); await page.screenshot({ path: OUT + 'admin-vaga-varios.png' });
        await page.fill('.ov #vHs .vgrow:nth-child(3) [data-i]', '12:15'); await page.fill('.ov #vHs .vgrow:nth-child(3) [data-f]', '12:45');
        await page.click('.ov #vOk'); await page.waitForFunction(() => /se cruzam/.test(document.querySelector('.ov #vErr').textContent));
        if ((await q('select count(*)::int n from ag_vagas'))[0].n !== 0) throw new Error('criou com horários que se cruzam');
        await page.fill('.ov #vHs .vgrow:nth-child(3) [data-i]', '19:00'); await page.fill('.ov #vHs .vgrow:nth-child(3) [data-f]', '19:30');
        await page.click('.ov #vOk'); await toast(/3 vagas criadas/); await semModal();
        const v = await q("select to_char(inicio,'HH24:MI')||'-'||to_char(fim,'HH24:MI') h, recorrencia_id r from ag_vagas where barbeiro_id=$1 and data=$2 order by inicio", [DAVI, DIA2]);
        if (v.map(x => x.h).join(' ') !== '07:30-08:00 12:00-12:30 19:00-19:30' || v.some(x => x.r)) throw new Error(JSON.stringify(v));
        await page.waitForSelector(`.slot.vaga[data-b="${DAVI}"][data-livre="07:30"]`);
        await q('delete from ag_vagas where barbeiro_id=$1 and data=$2', [DAVI, DIA2]); await recarregarDia();
        await page.waitForFunction(() => !document.querySelector('#agCols .slot.vaga'));
      });
      let VGT = null;   // os 3 horários seguidos que viraram vaga no passo de baixo
      const minH = h => +h.slice(0, 2) * 60 + +h.slice(3);
      const caixas = async () => page.$$eval(`#agCols .slot[data-vs][data-b="${DAVI}"]`, es => es.map(e => ({ h: e.dataset.livre, fora: e.classList.contains('fora') })));
      const toque = async h => page.click(`#agCols .slot[data-vs][data-b="${DAVI}"][data-livre="${h}"]`);
      await passo('vagas a mais: "+ Vaga" liga a escolha na agenda e os horários seguidos viram uma vaga só', async () => {
        await page.click(`#agCols .vgadd[data-vgb="${DAVI}"]`); await page.waitForSelector('#vgTopo'); await page.waitForSelector('.vgbar');
        if (await page.$('#fabAg')) throw new Error('os botões Agendar e Encaixe continuaram na tela');
        if (!(await page.isDisabled('#vgOk'))) throw new Error('"Continuar" liberado sem nada escolhido');
        if (!/Nenhum horário escolhido/.test(await page.textContent('#vgN'))) throw new Error('barra: ' + await page.textContent('#vgN'));
        const cx = await caixas(), dentro = cx.filter(x => !x.fora).map(x => x.h);
        // o Cliente Vaga está às 19:00 (45 min): esses horários não viram caixa; os de depois, sim
        if (cx.some(x => ['19:00', '19:15', '19:30'].includes(x.h))) throw new Error('horário ocupado virou caixa de marcar');
        if (!cx.some(x => x.fora && x.h === '19:45') || !cx.some(x => x.fora && x.h === '20:00')) throw new Error('faltaram os horários de depois de fechar: ' + cx.filter(x => x.fora).map(x => x.h).join(' '));
        if (!cx.some(x => x.fora && minH(x.h) < minH(dentro[0]))) throw new Error('faltaram os horários de antes de abrir');
        const i3 = dentro.findIndex((h, i) => i + 2 < dentro.length && minH(dentro[i + 2]) - minH(h) === 30);
        if (i3 < 0) throw new Error('sem 3 horários livres seguidos: ' + dentro.join(' '));
        VGT = dentro.slice(i3, i3 + 3);
        const solta = dentro.find(h => minH(h) > minH(VGT[2]) + 30); if (!solta) throw new Error('sem horário solto depois de ' + VGT[2]);
        // a comanda fica parada enquanto escolhe (não abre nem arrasta)
        if (await page.$eval('#agCols .ev.conf', e => getComputedStyle(e).pointerEvents) !== 'none') throw new Error('a comanda continuou clicável');
        for (const h of [...VGT, solta, '19:45', '20:00']) await toque(h);
        if (!/6 horários escolhidos/.test(await page.textContent('#vgN'))) throw new Error('barra: ' + await page.textContent('#vgN'));
        await toque(solta);
        if (!/5 horários escolhidos/.test(await page.textContent('#vgN'))) throw new Error('tirar um: ' + await page.textContent('#vgN'));
        if (await page.$(`#agCols .slot.vsel[data-b="${DAVI}"][data-livre="${solta}"]`)) throw new Error('o horário tirado continuou marcado');
        await page.focus(`#agCols .slot[data-vs][data-b="${DAVI}"][data-livre="${solta}"]`); await page.keyboard.press('Enter');   // pelo teclado também marca
        const fimT = (h, n) => { const t = minH(h) + n; return String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0'); };
        const esperado = [VGT[0] + ' – ' + fimT(VGT[0], 45), solta + ' – ' + fimT(solta, 15), '19:45 – 20:15'];
        const barra = await page.textContent('#vgR'); if (barra !== 'Davi: ' + esperado.join(', ')) throw new Error('resumo da barra: ' + barra);
        if (await page.getAttribute(`#agCols .slot.vsel[data-b="${DAVI}"][data-livre="${VGT[0]}"]`, 'aria-checked') !== 'true') throw new Error('aria-checked');
        await espera(200); await page.screenshot({ path: OUT + 'admin-vaga-escolher.png' });
        await page.click('#vgOk'); await page.waitForSelector('.ov #vsRes');
        const res = (await page.textContent('.ov #vsRes')).replace(/\s+/g, ' '); if (!esperado.every(x => res.includes(x)) || !/Davi/.test(res)) throw new Error('resumo da janela: ' + res);
        if (!/Criar 3 vagas/.test(await page.textContent('.ov #vOk'))) throw new Error('botão: ' + await page.textContent('.ov #vOk'));
        if (await page.$('.ov #vVis') || !(await page.$eval('.ov #vsRepW', e => e.hidden))) throw new Error('padrão: sem "onde aparece" e sem repetir');
        await page.click('.ov #vOk'); await toast(/3 vagas criadas/); await semModal();
        const v = await q("select to_char(inicio,'HH24:MI')||' – '||to_char(fim,'HH24:MI') h, visivel, recorrencia_id r from ag_vagas where barbeiro_id=$1 and data=$2 order by inicio", [DAVI, DIA2]);
        if (v.map(x => x.h).join(', ') !== esperado.join(', ') || v.some(x => x.r || x.visivel !== 'avulso')) throw new Error(JSON.stringify(v));
        await page.waitForSelector('#fabAg'); await page.waitForSelector(`.slot.vaga[data-b="${DAVI}"][data-livre="${VGT[1]}"]`);
        if (await page.$('.vgbar') || await page.$('#vgTopo') || await page.$('#agCols [data-vs]')) throw new Error('não saiu do modo de escolher');
      });
      await passo('vagas a mais: escolher e repetir em dois dias da semana, no site só para avulsos', async () => {
        await page.click(`#agCols .vgadd[data-vgb="${DAVI}"]`); await page.waitForSelector('.vgbar');
        if (await page.$(`#agCols .slot[data-vs][data-b="${DAVI}"][data-livre="${VGT[0]}"]`)) throw new Error('quem já é vaga virou caixa de marcar');
        if (!/vaga a mais/.test(await page.getAttribute(`#agCols .slot.vaga[data-b="${DAVI}"][data-livre="${VGT[0]}"]`, 'aria-label'))) throw new Error('o leitor de tela não sabe que é vaga');
        const dentro = (await caixas()).filter(x => !x.fora).map(x => x.h), h = dentro[dentro.length - 1];
        await toque(h); await page.click('#vgOk'); await page.waitForSelector('.ov #vsRep');
        await page.check('.ov #vsRep');
        if (await page.$eval('.ov #vsRepW', e => e.hidden)) throw new Error('a repetição não abriu');
        const dw = new Date(DIA2 + 'T12:00:00').getDay(), outro = (dw + 1) % 7;
        if (!(await page.$(`.ov #vsDw [data-k="${dw}"].on[data-fixo]`))) throw new Error('o dia escolhido não veio marcado');
        await page.click(`.ov #vsDw [data-k="${dw}"]`);
        if (!(await page.$(`.ov #vsDw [data-k="${dw}"].on`))) throw new Error('deu para tirar o dia escolhido');
        await page.click(`.ov #vsDw [data-k="${outro}"]`);
        await setData('.ov #vsAte', maisDias(DIA2, 14));
        const dica = await page.textContent('.ov #vsRepH'); if (!/em 5 dias/.test(dica)) throw new Error('conta dos dias: ' + dica);
        await page.screenshot({ path: OUT + 'admin-vaga-escolher-repetir.png' });
        await page.click('.ov #vOk'); await toast(/5 vagas criadas/); await semModal();
        const v = await q("select to_char(data,'YYYY-MM-DD') d, visivel, recorrencia_id r from ag_vagas where barbeiro_id=$1 and to_char(inicio,'HH24:MI')=$2 order by data", [DAVI, h]);
        const dias = [0, 1, 7, 8, 14].map(n => maisDias(DIA2, n));
        if (v.map(x => x.d).join(' ') !== dias.join(' ') || v.some(x => x.visivel !== 'avulso' || !x.r) || new Set(v.map(x => x.r)).size !== 1) throw new Error(JSON.stringify(v));
        const tem = (l, x) => (l || []).some(y => String(y).slice(0, 5) === x);
        const av = await m.rpc('ag_horarios_site', { p_barbearia: BARBEARIA, p_barbeiro: DAVI, p_data: DIA2, p_duracao: 15, p_avulso: true });
        const cl = await m.rpc('ag_horarios_site', { p_barbearia: BARBEARIA, p_barbeiro: DAVI, p_data: DIA2, p_duracao: 15, p_avulso: false });
        if (!tem(av, h) || tem(cl, h)) throw new Error('site: avulso ' + tem(av, h) + ', clube ' + tem(cl, h));
        if (tem(cl, VGT[0])) throw new Error('o clube viu a vaga dentro do horário');
      });
      await passo('vagas a mais: trocar de dia zera a escolha, "Cancelar" volta a agenda e dia que já passou não entra', async () => {
        await page.click(`#agCols .vgadd[data-vgb="${DAVI}"]`); await page.waitForSelector('.vgbar');
        await toque((await caixas()).filter(x => !x.fora)[0].h);
        if (!/1 horário escolhido/.test(await page.textContent('#vgN'))) throw new Error('barra: ' + await page.textContent('#vgN'));
        await irDia(maisDias(DIA2, 2));
        if (!(await page.$('.vgbar')) || !/Nenhum horário escolhido/.test(await page.textContent('#vgN'))) throw new Error('trocar de dia: ' + (await page.$('.vgbar') ? await page.textContent('#vgN') : 'sem barra'));
        if (await page.$('#agCols .slot.vsel')) throw new Error('a escolha do outro dia continuou marcada');
        await page.click('#vgX');
        await page.waitForSelector('#fabAg');
        if (await page.$('.vgbar') || await page.$('#agCols [data-vs]') || await page.$('#agCols.vgmode')) throw new Error('"Cancelar" não voltou a agenda');
        // sair pela troca de tela também desliga o modo
        await page.click(`#agCols .vgadd[data-vgb="${DAVI}"]`); await page.waitForSelector('.vgbar');
        await page.goto(HOST + '#clientes'); await page.waitForFunction(() => rotaAtual === 'clientes');
        if (await page.$('.vgbar')) throw new Error('a barra ficou em outra tela');
        await page.goto(HOST + '#agenda'); await page.waitForSelector('#agCols .colb');
        if (await page.$('.vgbar') || await page.evaluate(() => VG.on)) throw new Error('voltou para a agenda ainda escolhendo');
        await page.evaluate(() => { AG.data = addD(hojeSP(), -1); return carregarDia(); }); await page.waitForSelector('#agCols .vgadd');
        await page.click('#agCols .vgadd'); await toast(/já passou/);
        if (await page.$('.vgbar')) throw new Error('entrou no modo num dia que já passou');
        await q('delete from ag_vagas where barbeiro_id=$1', [DAVI]);
        await irDia(DIA2); await page.waitForFunction(() => !document.querySelector('#agCols .slot.vaga'));
      });
      await passo('bloqueio que se repete: toda quarta por 3 semanas; apagar "só este dia" e depois "este e os próximos"', async () => {
        await page.click(`.slot[data-b="${DAVI}"][data-livre="11:00"]`); await page.click('.ov #fBloq'); await page.waitForSelector('.ov #aRep');
        if (!(await page.$eval('.ov #aRepW', e => e.hidden))) throw new Error('"Repetir até" aparece sem repetir');
        await page.selectOption('.ov #aRep', '1');
        if (await page.$eval('.ov #aRepW', e => e.hidden)) throw new Error('"Repetir até" não apareceu');
        await page.fill('.ov #aRepAte', maisDias(DIA2, 14)); await page.fill('.ov #aMot', 'Reunião semanal');
        if (!/repete/.test(await page.textContent('.ov #aBq'))) throw new Error('o botão não diz que repete');
        await page.click('.ov #aBq'); await toast(/3 dias bloqueados/); await semModal();
        const k = await q("select to_char(data,'YYYY-MM-DD') d, recorrencia_id r from ag_bloqueios where motivo='Reunião semanal' order by data");
        if (k.length !== 3 || k[0].d !== DIA2 || k[2].d !== maisDias(DIA2, 14) || !k[0].r || new Set(k.map(x => x.r)).size !== 1) throw new Error(JSON.stringify(k));
        await page.waitForSelector('#agCols .ev.bloq:has-text("Reunião semanal")');
        await page.click('#agCols .ev.bloq:has-text("Reunião semanal")'); await page.waitForSelector('.ov #bDelP');
        if (!/bloqueio recorrente/.test(await page.textContent('.ov .sheet'))) throw new Error('não disse que repete');
        await page.click('.ov #bDel'); await confirma(0); await toast(/Desbloqueado/); await semModal();
        let n = (await q("select count(*)::int n from ag_bloqueios where motivo='Reunião semanal'"))[0].n; if (n !== 2) throw new Error('depois de "só este dia": ' + n);
        await irDia(maisDias(DIA2, 7));
        await page.click('#agCols .ev.bloq:has-text("Reunião semanal")'); await page.waitForSelector('.ov #bDelP');
        await page.click('.ov #bDelP'); await confirma(0); await toast(/2 bloqueios apagados/); await semModal();
        n = (await q("select count(*)::int n from ag_bloqueios where motivo='Reunião semanal'"))[0].n; if (n !== 0) throw new Error('sobrou ' + n);
        await irDia(DIA2);
      });
      await passo('comanda: o "x" cancela a mensagem do WhatsApp que está na fila', async () => {
        const ag = (await q("select id from ag_agendamentos where cliente_chave=ag_chave('35999990801')"))[0].id;
        const wid = String((await q("select ag_wa_por($1, 'lembrete', $2, null, null, '35999990801', 'Cliente Vaga', 'Lembrete de teste', now() + interval '1 day', now() + interval '2 days', false) id", [BARBEARIA, ag]))[0].id);
        await page.click('#agCols .ev.conf:has-text("Cliente Vaga")'); await page.click('.ov .cma.wa'); await page.waitForSelector(`.ov [data-wax="${wid}"]`);
        await page.click(`.ov [data-wax="${wid}"]`); await confirma(0); await toast(/Envio cancelado/);
        const s = (await q('select status from ag_wa_saida where id=$1', [wid]))[0].status; if (s !== 'cancelado') throw new Error('status=' + s);
        await page.waitForFunction(i => !document.querySelector('.ov [data-wax="' + i + '"]') && /Cancelada/.test(document.querySelector('.ov #agWa').textContent), wid);
        await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); await semModal();
      });
      await passo('a receber: finalizar com "Cliente vai pagar depois" deixa a comanda a receber', async () => {
        const r = await page.evaluate(d => adm('agendar', d), { barbeiro_id: DAVI, data: DIA2, inicio: '14:00', servicos: [CORTE], cliente_nome: 'Cliente Receber', cliente_telefone: REC_TEL, obs: '' });
        if (!r || !r.ok) throw new Error('agendar: ' + JSON.stringify(r));
        await recarregarDia(); await page.waitForSelector('#agCols .ev.conf:has-text("Cliente Receber")');
        await page.click('#agCols .ev.conf:has-text("Cliente Receber")'); await page.waitForSelector('.ov #cRec');
        await page.check('.ov #cRec');
        const f = await page.textContent('.ov #cFalta'); if (!/Fica a receber: R\$\s?40,00/.test(f)) throw new Error('falta=' + f);
        await finaliza(); await toast(/a receber R\$\s?40,00/); await semModal();
        const a = await q("select status, a_receber::text ar from ag_agendamentos where cliente_nome='Cliente Receber'");
        if (a.length !== 1 || a[0].status !== 'concluido' || a[0].ar !== '40.00') throw new Error(JSON.stringify(a));
        const p = await q("select count(*)::int n from ag_pagamentos p join ag_agendamentos a on a.id=p.agendamento_id where a.cliente_nome='Cliente Receber'");
        if (p[0].n !== 0) throw new Error('lançou pagamento: ' + p[0].n);
        await page.click('#agCols .ev.concl:has-text("Cliente Receber")'); await page.waitForSelector('.ov [data-a="rcob"]');
        if (!(await page.$('.ov [data-a="rbx"]'))) throw new Error('sem "Recebi" na comanda');
        await page.keyboard.press('Escape'); await semModal();
      });
      await passo('a receber: chave Pix em Configurações e "Cobrar" com Pix copia e cola (valor certo e CRC)', async () => {
        await page.goto(HOST + '#config'); await page.waitForSelector('#cardRec #rgOk');
        await page.selectOption('#rgPt', 'email'); await page.fill('#rgPc', 'pix@barbearia.test'); await page.fill('#rgPn', 'Barbearia Teste'); await page.fill('#rgPd', 'Pouso Alegre');
        await page.click('#rgM [data-v="pix"]'); await page.click('#rgOk'); await toast(/Crédito e a receber salvos/);
        const c = (await q('select receber_pix_tipo t, receber_pix_chave k, receber_mandar mm from ag_config'))[0];
        if (c.t !== 'email' || c.k !== 'pix@barbearia.test' || c.mm !== 'pix') throw new Error(JSON.stringify(c));
        await page.goto(HOST + '#receber'); await page.waitForSelector('#rcL .rcit');
        const s = await page.textContent('#rcL .rcsum'); if (!/40,00/.test(s) || !/1 comanda a receber/.test(s)) throw new Error(s);
        if (!/ainda não cobrado/.test(await page.textContent('#rcL .rcit'))) throw new Error('deveria dizer "ainda não cobrado"');
        await page.click('#rcL [data-c]'); await page.waitForSelector('.ov #rcPx');
        const px = await page.inputValue('.ov #rcPx');
        if (!px.startsWith('000201') || !px.includes('pix@barbearia.test') || !px.includes('540540.00') || !px.includes('5915BARBEARIA TESTE') || !px.includes('6012POUSO ALEGRE')) throw new Error(px);
        const crc = s => { let c = 0xFFFF; for (const b of Buffer.from(s, 'utf8')) { c ^= b << 8; for (let i = 0; i < 8; i++) c = (c & 0x8000) ? ((c << 1) ^ 0x1021) & 0xFFFF : (c << 1) & 0xFFFF; } return c.toString(16).toUpperCase().padStart(4, '0'); };
        if (crc(px.slice(0, -4)) !== px.slice(-4)) throw new Error('CRC do Pix não confere');
        const t = await page.inputValue('.ov #rcT'); if (!/Cliente/.test(t) || !/40,00/.test(t) || !/Pix copia e cola vai na próxima mensagem/.test(t)) throw new Error(t);
        const href = await page.getAttribute('.ov #rcWa', 'href'); if (!/5511900000301/.test(href || '')) throw new Error('link do WhatsApp: ' + href);
        await espera(200); await page.screenshot({ path: OUT + 'admin-cobrar.png' });
        await page.click('.ov #rcAuto'); await toast(/Cobrança enviada/); await semModal();
        const w = await q("select texto from ag_wa_saida where tipo='cobranca_comanda' order by id");
        if (w.length !== 2 || !/40,00/.test(w[0].texto) || w[1].texto !== px) throw new Error(JSON.stringify(w.map(x => x.texto.slice(0, 40))));
        await page.waitForFunction(() => /cobrado 1x/.test((document.querySelector('#rcL .rcit') || {}).textContent || ''));
      });
      await passo('a receber: "Recebi" de uma parte e depois do resto quita a comanda', async () => {
        await page.click('#rcL [data-b]'); await page.waitForSelector('.ov #rbV');
        if (await page.inputValue('.ov #rbV') !== '40,00') throw new Error('valor sugerido ' + await page.inputValue('.ov #rbV'));
        await page.fill('.ov #rbV', '15,00'); await page.click('.ov #rbOk'); await toast(/Ainda faltam R\$\s?25,00/); await semModal();
        await page.waitForFunction(() => /25,00/.test((document.querySelector('#rcL .rcsum') || {}).textContent || ''));
        await page.click('#rcL [data-b]'); await page.waitForSelector('.ov #rbV'); await page.click('.ov #rbOk'); await toast(/Comanda quitada/); await semModal();
        await page.waitForFunction(() => /Nenhuma comanda a receber/.test(document.querySelector('#rcL').textContent));
        const a = (await q("select a_receber::text ar, (select sum(valor)::text from ag_pagamentos p where p.agendamento_id=a.id) pg from ag_agendamentos a where cliente_nome='Cliente Receber'"))[0];
        if (a.ar !== '0.00' || a.pg !== '40.00') throw new Error(JSON.stringify(a));
      });
      await passo('crédito: comanda paga "Cancelar e virar crédito" e aparece em A receber › Créditos', async () => {
        await irDia(DIA2);
        await page.click('#agCols .ev.concl:has-text("Cliente Receber")'); await page.waitForSelector('.ov [data-a="canccred"]');
        await page.click('.ov [data-a="canccred"]'); await confirma(0); await toast(/virou crédito do cliente/); await semModal();
        const k = await q("select valor::text v, saldo::text s, status, (expira_em - ag_hoje()) dias from ag_creditos");
        if (k.length !== 1 || k[0].v !== '40.00' || k[0].s !== '40.00' || k[0].status !== 'aberto' || k[0].dias !== 7) throw new Error(JSON.stringify(k));
        if ((await q("select status from ag_agendamentos where cliente_nome='Cliente Receber'"))[0].status !== 'cancelado') throw new Error('não cancelou');
        await page.goto(HOST + '#receber'); await page.waitForSelector('#rcAba [data-a="creditos"]'); await page.click('#rcAba [data-a="creditos"]');
        await page.waitForSelector('#rcL .rcsum.cred'); const t = await page.textContent('#rcL');
        if (!/Cliente Receber/.test(t) || !/Disponível/.test(t) || !/40,00/.test(t)) throw new Error(t);
        if (!(await page.$('#rcL [data-rb]'))) throw new Error('sem "Devolver o dinheiro"');
      });
      await passo('crédito: novo horário do mesmo cliente usa o crédito sozinho e a comanda fecha sem cobrar', async () => {
        await irDia(DIA2);
        await page.click(`.slot[data-b="${DAVI}"][data-livre="15:00"]`); await page.waitForSelector('.ov #fTel');
        await page.fill('#fTel', REC_TEL);
        await page.waitForFunction(() => /Crédito R\$\s?40,00/.test(document.querySelector('#fCli').textContent));
        if (await page.inputValue('#fNome') !== 'Cliente Receber') throw new Error('nome: ' + await page.inputValue('#fNome'));
        await page.check(`#fServs input[data-s="${CORTE}"]`); await page.click('#fOk'); await toast(/Agendado/); await semModal();
        const a = await q("select credito_usado::text c from ag_agendamentos where cliente_nome='Cliente Receber' and status='confirmado'");
        if (a.length !== 1 || a[0].c !== '40.00') throw new Error(JSON.stringify(a));
        const k = (await q('select saldo::text s, status from ag_creditos'))[0]; if (k.s !== '0.00' || k.status !== 'usado') throw new Error(JSON.stringify(k));
        await page.waitForSelector('#agCols .ev.conf:has-text("Cliente Receber")'); await page.click('#agCols .ev.conf:has-text("Cliente Receber")');
        await page.waitForSelector('.ov .credbx2'); await page.waitForSelector('.ov #cCrV');
        if (!/40,00/.test(await page.textContent('.ov #cCrV'))) throw new Error('crédito na comanda: ' + await page.textContent('.ov #cCrV'));
        if (!/confere/.test(await page.textContent('.ov #cFalta'))) throw new Error('falta: ' + await page.textContent('.ov #cFalta'));
        await finaliza(); await toast(/finalizado/); await semModal();
        const f = await q("select status, a_receber::text ar from ag_agendamentos where cliente_nome='Cliente Receber' and credito_usado > 0");
        if (f[0].status !== 'concluido' || f[0].ar !== '0.00') throw new Error(JSON.stringify(f));
      });
      await passo('produtos: "Vender produto" pergunta quem ofereceu; comissão só para o profissional', async () => {
        await page.goto(HOST + '#produtos'); await page.waitForSelector('#pdV'); await page.click('#pdV'); await page.waitForSelector('.ov #vB');
        const opt = await page.$eval('.ov #vA', s => [...s.options].find(o => /Pomada/.test(o.text)).value); await page.selectOption('.ov #vA', opt);
        await page.click('.ov #vOk'); if (!/Escolha quem ofereceu/.test(await page.textContent('.ov #vE'))) throw new Error('vendeu sem dizer quem ofereceu');
        await page.selectOption('.ov #vB', DAVI); await page.click('.ov #vOk'); await toast(/Venda registrada/); await semModal();
        const v = await q('select barbeiro_id b, comissao_valor::text c from ag_vendas_produtos where agendamento_id is null order by criado_em desc limit 1');
        if (v[0].b !== DAVI || v[0].c !== '7.00') throw new Error(JSON.stringify(v));
        await page.click('#main .it:has-text("Pomada Teste")'); await page.waitForSelector('.ov #oV'); await page.click('.ov #oV'); await page.waitForSelector('.ov #vB');
        if (!/Pomada Teste/.test(await page.textContent('.ov #vI'))) throw new Error('o produto não veio escolhido');
        await page.selectOption('.ov #vB', 'casa'); await page.click('.ov #vOk'); await toast(/Venda registrada/); await semModal();
        const w = await q('select barbeiro_id b, comissao_valor::text c from ag_vendas_produtos where agendamento_id is null order by criado_em desc limit 1');
        if (w[0].b !== null || w[0].c !== '0.00') throw new Error(JSON.stringify(w));
      });
      await passo('produtos: venda com preço mudado e "Dar 10% de desconto"; comissão sobre o valor com desconto', async () => {
        await page.goto(HOST + '#produtos'); await page.waitForSelector('#pdV'); await page.click('#pdV'); await page.waitForSelector('.ov #vB');
        const opt = await page.$eval('.ov #vA', s => [...s.options].find(o => /Pomada/.test(o.text)).value); await page.selectOption('.ov #vA', opt);
        const pu = '.ov #vI [data-p="0"]'; await page.waitForSelector(pu);
        if (await page.inputValue(pu) !== '35,00') throw new Error('preço inicial: ' + await page.inputValue(pu));
        await page.fill(pu, '40'); await page.press(pu, 'Tab');
        await page.waitForFunction(() => /preço mudado/.test(document.querySelector('.ov #vI').textContent));
        await page.check('.ov #vD10');
        await page.waitForFunction(() => /36,00/.test(document.querySelector('.ov #vT').textContent));
        const sub = await page.textContent('.ov #vSub');
        if (!/Subtotal\s*R\$\s*40,00/.test(sub) || !/Desconto de 10%\s*−\s*R\$\s*4,00/.test(sub)) throw new Error('resumo: ' + sub);
        await page.fill(pu, 'abc'); await page.click('.ov #vOk');
        if (!/Confira o preço/.test(await page.textContent('.ov #vE'))) throw new Error('aceitou preço errado: ' + await page.textContent('.ov #vE'));
        await page.fill(pu, '40'); await page.press(pu, 'Tab'); await page.waitForFunction(() => /36,00/.test(document.querySelector('.ov #vT').textContent));
        await page.selectOption('.ov #vB', DAVI); await page.click('.ov #vOk'); await toast(/Venda registrada: R\$\s*36,00/); await semModal();
        const v = await q('select preco_unit::text p, total::text t, valor_final::text f, comissao_valor::text c from ag_vendas_produtos where agendamento_id is null order by criado_em desc limit 1');
        if (v[0].p !== '40.00' || v[0].t !== '40.00' || v[0].f !== '36.00' || v[0].c !== '7.20') throw new Error(JSON.stringify(v));
      });
      // ---------------------------------------------------------------- 042: cliente sem telefone e desconto de membro nos produtos
      {
        const DIA5 = maisDias(DIA, 35);
        const lin = async nome => (await q("select coalesce(cliente_telefone,'') t, left(cliente_chave,4) k from ag_agendamentos where cliente_nome=$1 order by criado_em desc limit 1", [nome]))[0];
        const cfg042 = async () => (await q('select agendar_sem_telefone s, clube_desc_produtos::text p from ag_config where barbearia_id=$1', [BARBEARIA]))[0];
        await passo('sem telefone: agendar só com o nome; a comanda mostra "Sem telefone", sem WhatsApp, e aceita pôr e tirar o número', async () => {
          await irDia(DIA5);
          await page.click('#fabAg'); await page.waitForSelector('.ov #fTel');
          if (!/deixe vazio/.test(await page.textContent('.ov label:has-text("Telefone")'))) throw new Error('o rótulo não avisa que pode ficar vazio');
          await page.selectOption('#fBarb', DAVI); await page.fill('#fData', DIA5); await page.fill('#fHora', '09:00');
          await page.check(`#fServs input[data-s="${CORTE}"]`);
          await page.click('#fOk');
          if (!/coloque o nome/.test(await page.textContent('#fErr'))) throw new Error('marcou sem nome e sem telefone: ' + await page.textContent('#fErr'));
          await page.fill('#fNome', 'Sem Fone Painel'); await page.fill('#fTel', '3599'); await espera(500); await page.click('#fOk');
          if (!/Telefone inválido/.test(await page.textContent('#fErr'))) throw new Error('aceitou número curto: ' + await page.textContent('#fErr'));
          await page.fill('#fTel', ''); await espera(500); await page.fill('#fNome', 'Sem Fone Painel'); await page.check(`#fServs input[data-s="${CORTE}"]`);
          await page.click('#fOk'); await toast(/Agendado/); await semModal();
          let l = await lin('Sem Fone Painel'); if (!l || l.t !== '' || l.k !== 'sem:') throw new Error('gravou: ' + JSON.stringify(l));
          await (await evCom('Sem Fone Painel')).click(); await page.waitForSelector('.ov [data-a="cli"]');
          const ph = await page.textContent('.ov .agcli .muted'); if (ph.trim() !== 'Sem telefone') throw new Error('comanda: ' + ph);
          if (await page.$('.ov .cma.wa')) throw new Error('comanda sem telefone mostra o WhatsApp');
          await espera(250); await page.screenshot({ path: OUT + 'admin-sem-telefone.png' });
          // põe o número: passa a ser um cliente normal
          await page.click('.ov [data-a="cli"]'); await page.waitForSelector('.ov:last-of-type #eaT');
          if (!/deixe vazio/.test(await page.textContent('.ov:last-of-type .hint'))) throw new Error('a janela não avisa que pode ficar vazio');
          await page.fill('.ov:last-of-type #eaT', '35999990562'); await page.click('.ov:last-of-type #eaOk'); await toast(/Cliente atualizado/);
          await page.waitForFunction(() => { const s = document.querySelector('.ov .agcli .muted'); return s && /99999-0562/.test(s.textContent); });
          l = await lin('Sem Fone Painel'); if (!/0562$/.test(l.t.replace(/\D/g, '')) || l.k === 'sem:') throw new Error('com número: ' + JSON.stringify(l));
          // tira o número: volta a ficar sem telefone
          await page.click('.ov [data-a="cli"]'); await page.waitForSelector('.ov:last-of-type #eaT');
          await page.fill('.ov:last-of-type #eaT', ''); await page.click('.ov:last-of-type #eaOk'); await toast(/Cliente atualizado/);
          await page.waitForFunction(() => { const s = document.querySelector('.ov .agcli .muted'); return s && s.textContent.trim() === 'Sem telefone'; });
          l = await lin('Sem Fone Painel'); if (l.t !== '' || l.k !== 'sem:') throw new Error('sem número de novo: ' + JSON.stringify(l));
          await page.keyboard.press('Escape'); await semModal();
        });
        await passo('sem telefone: com a opção desligada em Configurações, o painel pede o telefone', async () => {
          await page.goto(HOST + '#config'); await page.waitForSelector('#gSt');
          if (!(await page.isChecked('#gSt'))) throw new Error('a opção deveria vir ligada');
          await page.uncheck('#gSt'); await page.click('#gOk'); await toast(/Configurações salvas/);
          if ((await cfg042()).s !== false) throw new Error('não desligou');
          await irDia(DIA5);
          await page.click('#fabAg'); await page.waitForSelector('.ov #fTel');
          if (/deixe vazio/.test(await page.textContent('.ov label:has-text("Telefone")'))) throw new Error('desligada, mas o rótulo ainda diz que pode ficar vazio');
          await page.selectOption('#fBarb', DAVI); await page.fill('#fData', DIA5); await page.fill('#fHora', '11:00');
          await page.fill('#fNome', 'Sem Fone Recusado'); await page.check(`#fServs input[data-s="${CORTE}"]`); await page.click('#fOk');
          if (!/Telefone inválido/.test(await page.textContent('#fErr'))) throw new Error('marcou sem telefone com a opção desligada: ' + await page.textContent('#fErr'));
          await page.keyboard.press('Escape'); await semModal();
          if (await lin('Sem Fone Recusado')) throw new Error('gravou mesmo assim');
          await page.goto(HOST + '#config'); await page.waitForSelector('#gSt'); await page.check('#gSt'); await page.click('#gOk'); await toast(/Configurações salvas/);
          if ((await cfg042()).s !== true) throw new Error('não religou');
          await q("delete from ag_agendamentos where cliente_nome='Sem Fone Painel'");
        });
        await passo('produtos: membro do clube ganha o desconto geral (10%) sozinho na venda e na comanda', async () => {
          const MB = '35999990563', CH = (await q('select ag_chave($1) c', [MB]))[0].c;
          const r0 = (await q("select ag_adm($1,$2,'assinante_salvar', jsonb_build_object('novo',true,'nome','Membro Produto','telefone',$3::text,'plano_id',(select id from ag_planos where barbearia_id=$1 and ativo and preco>0 order by preco, nome limit 1),'cobranca','manual','desde',ag_hoje()::text,'recorrencia','mensal','status','ativo')) r", [BARBEARIA, PIN, MB]))[0].r;
          if (!r0.ok) throw new Error('cadastro: ' + JSON.stringify(r0));
          await q("update ag_produtos set estoque=20, desconto_clube=null where nome='Pomada Teste'");
          await page.evaluate(() => carregarDados()); await page.goto(HOST + '#produtos'); await page.evaluate(() => refazer('produtos')); await page.waitForSelector('#pdV');
          const it = await page.textContent('#main .it:has-text("Pomada Teste")'); if (!/Membro −10%/.test(it)) throw new Error('lista de produtos: ' + it);
          await page.click('#pdV'); await page.waitForSelector('.ov #vB');
          const opt = await page.$eval('.ov #vA', s => [...s.options].find(o => /Pomada/.test(o.text)).value); await page.selectOption('.ov #vA', opt);
          const pu = '.ov #vI [data-p="0"]'; await page.waitForSelector(pu);
          if (await page.inputValue(pu) !== '35,00') throw new Error('preço sem cliente: ' + await page.inputValue(pu));
          await page.fill('.ov #vCli', MB); await page.waitForSelector('.ov #vSug .sgi');
          if (!/Clube/.test(await page.textContent('.ov #vSug .sgi'))) throw new Error('sugestão sem a etiqueta do clube');
          await page.click('.ov #vSug .sgi');
          await page.waitForFunction(s => document.querySelector(s).value === '31,50', pu);
          if (!(await page.$eval('.ov #vD10L', e => e.hidden))) throw new Error('"Dar 10% de desconto" deveria sumir para o membro');
          if (!/membro −10%/.test(await page.textContent('.ov #vI'))) throw new Error('linha do produto: ' + await page.textContent('.ov #vI'));
          if (!/Desconto de membro já no preço/.test(await page.textContent('.ov #vCliI'))) throw new Error('aviso: ' + await page.textContent('.ov #vCliI'));
          if (!/31,50/.test(await page.textContent('.ov #vT'))) throw new Error('total: ' + await page.textContent('.ov #vT'));
          await espera(250); await page.screenshot({ path: OUT + 'admin-venda-membro.png' });
          // tirar o cliente volta ao preço cheio e devolve a caixa dos 10%
          await page.fill('.ov #vCli', ''); await page.waitForFunction(s => document.querySelector(s).value === '35,00', pu);
          if (await page.$eval('.ov #vD10L', e => e.hidden)) throw new Error('"Dar 10% de desconto" deveria voltar');
          await page.fill('.ov #vCli', MB); await page.waitForSelector('.ov #vSug .sgi'); await page.click('.ov #vSug .sgi');
          await page.waitForFunction(s => document.querySelector(s).value === '31,50', pu);
          await page.selectOption('.ov #vB', DAVI); await page.click('.ov #vOk'); await toast(/Venda registrada: R\$\s*31,50/); await semModal();
          const v = await q('select preco_unit::text p, valor_final::text f, comissao_valor::text c from ag_vendas_produtos where agendamento_id is null order by criado_em desc limit 1');
          if (v[0].p !== '31.50' || v[0].f !== '31.50' || v[0].c !== '6.30') throw new Error(JSON.stringify(v));
          // na comanda do membro, o produto já entra com o desconto
          const r1 = await page.evaluate(d => adm('agendar', d), { barbeiro_id: DAVI, data: DIA5, inicio: '14:00', servicos: [CORTE], cliente_nome: 'Membro Produto', cliente_telefone: MB, obs: '' });
          if (!r1 || !r1.ok) throw new Error('agendar: ' + JSON.stringify(r1));
          await irDia(DIA5); await recarregarDia();
          await (await evCom('Membro Produto')).click(); await page.waitForSelector('.ov #cOk'); await page.waitForSelector('#cAddPr');
          await page.click('#cAddPr'); await page.click('.ov:last-of-type #esL .pkb:has-text("Pomada")'); await page.click('.ov:last-of-type #esOk');
          await page.waitForFunction(() => /31,50 cada · membro −10%/.test(document.querySelector('#cPr').textContent));
          await page.keyboard.press('Escape'); await espera(200); if (await page.$('.ov')) { await page.keyboard.press('Escape'); } await semModal();
          await q("delete from ag_agendamentos where cliente_nome='Membro Produto'");
          await q('delete from ag_cobrancas where assinante_chave=$1', [CH]); await q('delete from ag_assinantes where telefone_chave=$1', [CH]); await q('delete from ag_clientes where chave=$1', [CH]);
        });
        await passo('produtos: desconto próprio do produto (20%, 0 e vazio) e o desconto geral em Configurações', async () => {
          const dc = async () => (await q("select desconto_clube::text d from ag_produtos where nome='Pomada Teste'"))[0].d;
          const salva = async (v, re, some) => { await page.click('#main .it:has-text("Pomada Teste")'); await page.waitForSelector('.ov #oDc'); await page.fill('.ov #oDc', v); await page.click('.ov #oOk'); await toast(/Produto salvo/); await semModal();
            // a lista só é redesenhada depois de buscar os dados de novo: espera a etiqueta do desconto ficar como deve
            await page.waitForFunction(([src, some]) => { const e = [...document.querySelectorAll('#main .it')].find(x => /Pomada Teste/.test(x.textContent)); return !!e && (new RegExp(src).test(e.textContent) === some); },
              [re.source, !some], { timeout: 5000 }).catch(() => {}); };
          const linha = () => page.textContent('#main .it:has-text("Pomada Teste")');
          await page.goto(HOST + '#produtos'); await page.waitForSelector('#main .it:has-text("Pomada Teste")');
          await page.click('#main .it:has-text("Pomada Teste")'); await page.waitForSelector('.ov #oDc');
          const ph = await page.getAttribute('.ov #oDc', 'placeholder'); if (!/usa o geral \(10%\)/.test(ph) || await page.inputValue('.ov #oDc') !== '') throw new Error('campo: ' + ph + ' / ' + await page.inputValue('.ov #oDc'));
          await page.fill('.ov #oDc', '150'); await page.click('.ov #oOk');
          if (!/0 a 100/.test(await page.textContent('.ov #oErr'))) throw new Error('aceitou 150%');
          await page.keyboard.press('Escape'); await semModal();
          await salva('20', /Membro −20%/); if (await dc() !== '20.00' || !/Membro −20%/.test(await linha())) throw new Error('20%: ' + await dc() + ' / ' + await linha());
          await salva('0', /Membro −/, true); if (await dc() !== '0.00' || /Membro −/.test(await linha())) throw new Error('0%: ' + await dc() + ' / ' + await linha());
          await page.click('#main .it:has-text("Pomada Teste")'); await page.waitForSelector('.ov #oDc');
          if (await page.inputValue('.ov #oDc') !== '0') throw new Error('o 0 não aparece no cadastro: ' + await page.inputValue('.ov #oDc'));
          await page.keyboard.press('Escape'); await semModal();
          await salva('', /Membro −10%/); if (await dc() !== null || !/Membro −10%/.test(await linha())) throw new Error('vazio: ' + await dc() + ' / ' + await linha());
          // desconto geral
          await page.goto(HOST + '#config'); await page.waitForSelector('#gDp');
          if (await page.inputValue('#gDp') !== '10') throw new Error('geral: ' + await page.inputValue('#gDp'));
          await page.fill('#gDp', '150'); await page.click('#gOk');
          await page.waitForFunction(() => /0 a 100/.test(document.querySelector('#gE').textContent));
          await page.fill('#gDp', '15'); await page.click('#gOk'); await toast(/Configurações salvas/);
          if ((await cfg042()).p !== '15.00') throw new Error('não gravou 15: ' + JSON.stringify(await cfg042()));
          await page.goto(HOST + '#produtos'); await page.waitForSelector('#main .it:has-text("Pomada Teste")');
          if (!/Membro −15%/.test(await linha())) throw new Error('lista com 15%: ' + await linha());
          await page.goto(HOST + '#config'); await page.waitForSelector('#gDp'); await page.fill('#gDp', '10'); await page.click('#gOk'); await toast(/Configurações salvas/);
          if ((await cfg042()).p !== '10.00') throw new Error('não voltou a 10');
        });
      }
      // ---------------------------------------------------------------- 043: histórico de vendas de produtos (editar e cancelar) e apagar vários bloqueios
      {
        let refV = null, linV = null;
        await passo('produtos: o histórico mostra a venda de balcão; editar muda a quantidade, o desconto e o pagamento', async () => {
          await q("update ag_produtos set estoque=20, desconto_clube=null, ativo=true where nome='Pomada Teste'");
          await page.evaluate(() => carregarDados()); await page.goto(HOST + '#produtos'); await page.evaluate(() => { PD.aba = 'prod'; refazer('produtos'); }); await page.waitForSelector('#pdV');
          if (!(await page.$('#pdAba [data-a="hist"]'))) throw new Error('sem a aba Histórico de vendas');
          // a venda: 2 pomadas, oferecidas pelo Davi, em dinheiro
          await page.click('#pdV'); await page.waitForSelector('.ov #vB');
          const opt = await page.$eval('.ov #vA', s => [...s.options].find(o => /Pomada/.test(o.text)).value); await page.selectOption('.ov #vA', opt);
          await page.waitForSelector('.ov #vI [data-q="0"]'); await page.fill('.ov #vI [data-q="0"]', '2');
          await page.selectOption('.ov #vB', DAVI);
          const din = await page.$eval('.ov #vF', s => [...s.options].find(o => /Dinheiro/i.test(o.text)).value); await page.selectOption('.ov #vF', din);
          await page.click('.ov #vOk'); await toast(/Venda registrada: R\$\s*70,00/); await semModal();
          const v0 = (await q('select venda_ref::text r, data::text d from ag_vendas_produtos where agendamento_id is null order by criado_em desc limit 1'))[0];
          refV = v0.r; linV = '#vhL .it[data-ref="' + refV + '"]';
          // o histórico, no dia da venda
          await page.evaluate(d => { PD.de = d; PD.ate = d; PD.prod = ''; PD.barb = ''; PD.aba = 'hist'; refazer('produtos'); }, v0.d);
          await page.waitForSelector(linV);
          const tx = await page.textContent(linV);
          if (!/2x Pomada Teste/.test(tx) || !/Davi/.test(tx) || !/Dinheiro/.test(tx) || !/Balcão/.test(tx) || !/70,00/.test(tx) || /Editada/.test(tx)) throw new Error('linha: ' + tx);
          const kp = await page.textContent('#vhL .kpis'); if (!/Vendas/.test(kp) || !/Total vendido/.test(kp) || !/Comissão/.test(kp)) throw new Error('resumo: ' + kp);
          await espera(200); await page.screenshot({ path: OUT + 'admin-vendas-historico.png' });
          // filtro "Barbearia (sem comissão)": a venda do Davi some; sem filtro, volta
          await page.selectOption('#vhB', 'casa'); await page.waitForSelector('#vhL .kpis'); if (await page.$(linV)) throw new Error('o filtro de quem ofereceu não filtrou');
          await page.selectOption('#vhB', ''); await page.waitForSelector(linV);
          // abre a venda e edita
          await page.click(linV); await page.waitForSelector('.ov #vxEd');
          const det = await page.textContent('.ov'); if (!/Quem ofereceu/.test(det) || !/Comissão/.test(det) || !/venda no balcão/.test(det) || !/Dinheiro/.test(det)) throw new Error('detalhe: ' + det);
          await page.click('.ov #vxEd'); await page.waitForSelector('.ov #vDv');
          if (!/Editar venda/.test(await page.textContent('.ov'))) throw new Error('a janela não é a de editar');
          if (await page.inputValue('.ov #vI [data-q="0"]') !== '2' || await page.inputValue('.ov #vI [data-p="0"]') !== '35,00') throw new Error('produto da venda: ' + await page.inputValue('.ov #vI [data-q="0"]') + ' x ' + await page.inputValue('.ov #vI [data-p="0"]'));
          if (await page.inputValue('.ov #vB') !== DAVI || await page.inputValue('.ov #vF') !== din || await page.inputValue('.ov #vDt') !== v0.d) throw new Error('quem ofereceu, pagamento ou dia não vieram da venda');
          if (await page.$('.ov #vCli') || await page.$('.ov #vD10')) throw new Error('editando não tem cliente do clube nem a caixa dos 10%');
          await page.fill('.ov #vI [data-q="0"]', '3'); await page.fill('.ov #vDv', '500'); await page.click('.ov #vOk');
          await page.waitForFunction(() => /Confira o desconto/.test(document.querySelector('.ov #vE').textContent));
          await page.fill('.ov #vDv', '5');
          await page.waitForFunction(() => /100,00/.test(document.querySelector('.ov #vT').textContent));
          const pix = await page.$eval('.ov #vF', s => [...s.options].find(o => /Pix/i.test(o.text)).value); await page.selectOption('.ov #vF', pix);
          await page.click('.ov #vOk'); await toast(/Venda atualizada: R\$\s*100,00/); await semModal();
          const v = await q("select qtd, valor_final::text f, barbeiro_id::text b, data::text d, (select estoque from ag_produtos where nome='Pomada Teste') e from ag_vendas_produtos where venda_ref=$1", [refV]);
          if (v.length !== 1 || v[0].qtd !== 3 || v[0].f !== '100.00' || v[0].b !== DAVI || v[0].d !== v0.d || v[0].e !== 17) throw new Error('venda editada: ' + JSON.stringify(v));
          const pg = await q('select forma_nome n, valor::text v from ag_pagamentos where venda_ref=$1', [refV]);
          if (pg.length !== 1 || !/Pix/i.test(pg[0].n) || pg[0].v !== '100.00') throw new Error('pagamento: ' + JSON.stringify(pg));
          await page.waitForFunction(s => { const e = document.querySelector(s); return e && /3x Pomada Teste/.test(e.textContent); }, linV);
          const tx2 = await page.textContent(linV);
          if (!/Editada/.test(tx2) || !/desconto/.test(tx2) || !/Pix/.test(tx2) || !/100,00/.test(tx2)) throw new Error('linha depois de editar: ' + tx2);
        });
        await passo('produtos: cancelar a venda pelo histórico devolve o estoque, tira o pagamento e deixa registrado', async () => {
          if (!refV) throw new Error('sem a venda do passo anterior');
          await page.click(linV); await page.waitForSelector('.ov #vxCa');
          if (!/Editada por Dono/.test(await page.textContent('.ov'))) throw new Error('o detalhe não diz quem editou: ' + await page.textContent('.ov'));
          // "Voltar" não cancela nada
          await page.click('.ov #vxCa'); await page.waitForSelector('.ov:last-of-type [data-i="1"]'); await confirma(1); await espera(300);
          if ((await q('select count(*)::int n from ag_vendas_produtos where venda_ref=$1', [refV]))[0].n !== 1) throw new Error('"Voltar" cancelou a venda');
          await page.click('.ov #vxCa'); await page.waitForSelector('.ov:last-of-type [data-i="0"]'); await confirma(0); await toast(/Venda cancelada/); await semModal();
          const d = (await q("select (select count(*)::int from ag_vendas_produtos where venda_ref=$1) v, (select count(*)::int from ag_pagamentos where venda_ref=$1) p, (select estoque from ag_produtos where nome='Pomada Teste') e", [refV]))[0];
          if (d.v !== 0 || d.p !== 0 || d.e !== 20) throw new Error('depois de cancelar: ' + JSON.stringify(d));
          const lg = await q('select acao, quem from ag_vendas_log where venda_ref=$1 order by criado_em, id', [refV]);
          if (lg.map(x => x.acao).join(',') !== 'editada,cancelada' || lg.some(x => x.quem !== 'Dono')) throw new Error('registro: ' + JSON.stringify(lg));
          await page.waitForSelector('#vhCan'); if (await page.$(linV)) throw new Error('a venda cancelada continua na lista');
          await page.click('#vhCan summary'); const c = await page.textContent('#vhCan');
          if (!/3x Pomada Teste/.test(c) || !/cancelada por Dono/.test(c) || !/100,00/.test(c)) throw new Error('canceladas: ' + c);
          await espera(200); await page.screenshot({ path: OUT + 'admin-vendas-canceladas.png' });
          await q('delete from ag_vendas_log where venda_ref=$1', [refV]);
          await page.evaluate(() => { PD.aba = 'prod'; PD.de = null; PD.ate = null; });
        });
        await passo('bloqueios: selecionar vários e apagar de uma vez, com as próximas repetições', async () => {
          const D1 = maisDias(DIA, 56), D2 = maisDias(DIA, 57), dow = new Date(D2 + 'T12:00:00').getDay();
          const cria = d => page.evaluate(x => adm('bloquear', x), d);
          const ra = await cria({ barbeiro_id: DAVI, data: D1, inicio: '10:00', fim: '10:30', motivo: 'Lote Teste A' });
          const rb = await cria({ barbeiro_id: CAIQUE, data: D1, inicio: '11:00', fim: '11:30', motivo: 'Lote Teste B' });
          const rc = await cria({ barbeiro_id: DAVI, data: D2, data_fim: maisDias(D2, 14), dias_semana: [dow], inicio: '15:00', fim: '15:30', motivo: 'Lote Teste C' });
          if (!ra.ok || !rb.ok || !rc.ok || rc.criados !== 3) throw new Error('preparo: ' + JSON.stringify([ra, rb, rc]));
          const conta = async () => (await q("select count(*) filter (where motivo like 'Lote Teste%')::int m, count(*)::int t from ag_bloqueios where barbearia_id=$1", [BARBEARIA]))[0];
          const c0 = await conta(); if (c0.m !== 5) throw new Error('preparo: ' + JSON.stringify(c0));
          await page.goto(HOST + '#bloqueios'); await page.evaluate(() => { BQ.aba = 'bloq'; BQ.sel = null; BQ.barb = ''; BQ.longe = false; refazer('bloqueios'); });
          await page.waitForSelector('#kL .it:has-text("Lote Teste A")');
          // o filtro por profissional
          await page.selectOption('#bqB', CAIQUE);
          if (await page.$('#kL .it:has-text("Lote Teste A")') || !(await page.$('#kL .it:has-text("Lote Teste B")'))) throw new Error('o filtro por profissional não filtrou');
          await page.selectOption('#bqB', '');
          // modo de seleção
          await page.click('#bqSel'); await page.waitForSelector('#bqBar');
          if (!(await page.$eval('#bqDel', b => b.disabled))) throw new Error('"Apagar selecionados" deveria começar desligado');
          await page.click('#bqTodos');
          const nl = await page.$$eval('#kL .it', a => a.length), nt = await page.$$eval('#kL .it.sel', a => a.length);
          if (nt !== nl || nt < 5 || !(await page.textContent('#bqDel')).includes('(' + nt + ')') || !/Limpar seleção/.test(await page.textContent('#bqTodos'))) throw new Error('selecionar todos: ' + nt + ' de ' + nl);
          await page.click('#bqTodos'); if (await page.$$eval('#kL .it.sel', a => a.length) !== 0) throw new Error('"Limpar seleção" não limpou');
          // escolhe 3: o A, o B e a primeira data do que se repete
          await page.click('#kL .it:has-text("Lote Teste A")'); await page.click('#kL .it:has-text("Lote Teste B")'); await page.click('#kL .it:has-text("Lote Teste C") >> nth=0');
          if (!(await page.textContent('#bqDel')).includes('(3)') || await page.$$eval('#kL .it.sel .bqc:checked', a => a.length) !== 3) throw new Error('contagem: ' + await page.textContent('#bqDel'));
          await espera(200); await page.screenshot({ path: OUT + 'admin-bloqueios-varios.png' });
          // "Voltar" não apaga
          await page.click('#bqDel'); await page.waitForSelector('.ov:last-of-type [data-i="2"]');
          if (!/Apagar 3 bloqueios/.test(await page.textContent('.ov:last-of-type')) || !/Um deles se repete/.test(await page.textContent('.ov:last-of-type'))) throw new Error('pergunta: ' + await page.textContent('.ov:last-of-type'));
          await confirma(2); await semModal(); if ((await conta()).m !== 5) throw new Error('"Voltar" apagou');
          // apaga os 3 e as próximas repetições: saem os 5
          await page.click('#bqDel'); await page.waitForSelector('.ov:last-of-type [data-i="1"]'); await confirma(1); await toast(/5 bloqueios apagados/);
          const c1 = await conta(); if (c1.m !== 0 || c1.t !== c0.t - 5) throw new Error('depois de apagar: ' + JSON.stringify(c1) + ' antes ' + JSON.stringify(c0));
          await page.waitForFunction(() => !document.querySelector('#bqBar') && !!document.querySelector('#bqPer'));
          if (await page.$('#kL .it:has-text("Lote Teste")')) throw new Error('os bloqueios apagados continuam na lista');
          // lista de 12 meses
          await page.selectOption('#bqPer', '1'); await page.waitForFunction(() => document.querySelector('#bqPer') && document.querySelector('#bqPer').value === '1' && !document.querySelector('#kL .spin'));
          await page.evaluate(() => { BQ.longe = false; BQ.sel = null; });
        });
      }
      // ---------------------------------------------------------------- 035: brinde do app, cartaz com QR code e etiqueta "tem o app"
      {
        const cr = require('crypto');
        const chaveP = () => cr.generateKeyPairSync('ec', { namedCurve: 'prime256v1' }).publicKey.export({ format: 'der', type: 'spki' }).subarray(-65).toString('base64url');
        const DIA4 = maisDias(DIA, 21), T1 = '35999990503', T2 = '35999990504', T3 = '35999990505', T4 = '35999990506', T5 = '35999990507', T6 = '35999990508';
        const bcfg = async () => (await q('select modo, brinde_ativo a, brinde_tipo t, brinde_servico_id s, brinde_valor::text v, brinde_validade_dias d, convite_grande g, etiqueta_comanda e from ag_app_config where barbearia_id = $1', [BARBEARIA]))[0];
        // "tem o app": instalou e tem um celular com os avisos ligados
        const comApp = async (tel, barb) => {
          const ins = (await q(`insert into ag_app_inscricoes(barbearia_id, chave, endpoint, p256dh, auth, aparelho, avisos)
            values ($1, ag_chave($2), $3, $4, $5, 'Android · Chrome', true) returning id`,
            [BARBEARIA, tel, 'https://fcm.googleapis.com/fcm/send/teste-painel-brd-' + tel, chaveP(), cr.randomBytes(16).toString('base64url')]))[0].id;
          await q('insert into ag_app_instalacoes(barbearia_id, chave, inscricao_id, aparelho, barbeiro_id) values ($1, ag_chave($2), $3, $4, $5)', [BARBEARIA, tel, ins, 'Android · Chrome', barb || null]);
        };
        const brinde = (tel, tipo) => q(`insert into ag_app_brindes(barbearia_id, chave, tipo, servico_id, nome, valor, texto, expira_em)
          values ($1, ag_chave($2), $3, $4, $5, $6, $7, ag_hoje() + 30)`,
          tipo === 'valor' ? [BARBEARIA, tel, 'valor', null, 'Desconto', 15, 'R$ 15,00 de desconto'] : [BARBEARIA, tel, 'servico', SOBR, 'Sobrancelha', 0, 'Sobrancelha grátis']);
        const marca = async (nome, tel, hora, svs) => {
          const r = await page.evaluate(d => adm('agendar', d), { barbeiro_id: DAVI, data: DIA4, inicio: hora, servicos: svs || [CORTE], cliente_nome: nome, cliente_telefone: tel, obs: '' });
          if (!r || !r.ok) throw new Error('agendar ' + nome + ': ' + JSON.stringify(r)); };
        try {
          // estes passos conferem o brinde guardado, que entra ao finalizar: a chave nova (039) fica desligada aqui
          await q('insert into ag_app_config(barbearia_id, brinde_no_agendamento) values ($1, false) on conflict (barbearia_id) do update set brinde_no_agendamento = false', [BARBEARIA]);
          await passo('brinde do app: abas Brinde e Divulgar; liga com um adicional e recusa brinde incompleto', async () => {
            await q("update ag_app_config set modo = 'todos' where barbearia_id = $1", [BARBEARIA]);
            await page.goto(HOST + '#appcli'); await page.waitForSelector('#apcTabs [data-k="brinde"]');
            const abas = await page.$$eval('#apcTabs [data-k]', els => els.map(e => e.dataset.k).join(','));
            if (abas !== 'inicio,avisos,brinde,divulgar,enviar') throw new Error('abas: ' + abas);
            await page.click('#apcTabs [data-k="brinde"]'); await page.waitForSelector('#abOn');
            if (await page.isChecked('#abOn') || !/Desligado/.test(await page.textContent('#apcBody .card h3'))) throw new Error('o brinde deveria começar desligado');
            if (await page.$('#abOf')) throw new Error('mostrou a oferta com o brinde desligado');
            await page.check('#abOn'); await page.waitForSelector('#abNs', { state: 'visible' });
            await page.click('#abOk'); if (!/Escolha o serviço do brinde/.test(await page.textContent('#abE'))) throw new Error('ligou sem adicional: ' + await page.textContent('#abE'));
            if ((await bcfg()).a) throw new Error('salvou brinde incompleto');
            const ops = await page.$$eval('#abSv option', els => els.map(e => e.textContent).join(' | '));
            if (/Clube/.test(ops) || !/^Escolha… \| (Sobrancelha|Pezinho|Depilação)/.test(ops)) throw new Error('opções do brinde: ' + ops);
            const grupos = await page.$$eval('#abSv optgroup', els => els.map(e => e.label + ':' + e.children.length).join(' | '));
            if (!/^Adicionais:[1-9]\d* \| Outros serviços:[1-9]\d*$/.test(grupos)) throw new Error('grupos do brinde: ' + grupos);
            await page.selectOption('#abSv', SOBR); await page.selectOption('#abDias', '60'); await page.click('#abOk'); await toast(/Brinde ligado/);
            let c = await bcfg(); if (!c.a || c.t !== 'servico' || c.s !== SOBR || c.d !== 60) throw new Error(JSON.stringify(c));
            await page.waitForSelector('#abOf'); if (!/Instale o app e ganhe Sobrancelha grátis/.test(await page.textContent('#abOf'))) throw new Error('oferta: ' + await page.textContent('#abOf'));
            await page.waitForSelector('#abNs', { state: 'hidden' });
            // 039: a chave "marcar o brinde junto com o horário" (só com brinde de serviço) liga e desliga na hora
            const noH = async () => (await q('select brinde_no_agendamento v from ag_app_config where barbearia_id = $1', [BARBEARIA]))[0].v;
            if (await page.isChecked('#abNoH')) throw new Error('a chave do brinde no horário devia estar desligada aqui');
            await page.check('#abNoH'); await toast(/o brinde entra sozinho no horário do cliente/);
            if (!(await noH())) throw new Error('não ligou no banco');
            await page.waitForSelector('#abNoH:checked'); if (!/entra sozinho, de graça/.test(await page.textContent('#abNoHt'))) throw new Error(await page.textContent('#abNoHt'));
            await page.uncheck('#abNoH'); await toast(/volta a entrar só ao finalizar/);
            if (await noH()) throw new Error('não desligou no banco');
            // desconto em reais: menos de R$ 1,00 não liga
            await page.click('#abTipo [data-t="valor"]'); await page.waitForSelector('#abVal');
            await page.fill('#abVal', '0,50'); await page.click('#abOk'); if (!/pelo menos R\$ 1,00/.test(await page.textContent('#abE'))) throw new Error('aceitou R$ 0,50');
            await page.fill('#abVal', '15'); await page.click('#abOk'); await toast(/Brinde ligado/);
            c = await bcfg(); if (c.t !== 'valor' || c.v !== '15.00') throw new Error(JSON.stringify(c));
            await page.waitForFunction(() => /15,00 de desconto/.test((document.querySelector('#abOf') || {}).textContent || ''));
            await page.click('#abTipo [data-t="servico"]'); await page.waitForSelector('#abSv');
            if ((await page.inputValue('#abSv')) !== SOBR) throw new Error('perdeu o adicional escolhido');
            await page.click('#abOk'); await toast(/Brinde ligado/);
            c = await bcfg(); if (c.t !== 'servico' || c.s !== SOBR) throw new Error(JSON.stringify(c));
            await page.screenshot({ path: OUT + 'admin-app-brinde.png', fullPage: true });
          });
          await passo('divulgar: cartaz com o QR code certo (escuro e claro), link, baixar e imprimir', async () => {
            await page.click('#apcTabs [data-k="divulgar"]'); await page.waitForSelector('#adCv[data-pronto^="escuro|Sobrancelha grátis"]');
            if ((await page.textContent('#adUrl')) !== 'https://agendar.demoibarbearia.com.br/?app=1') throw new Error('link: ' + await page.textContent('#adUrl'));
            // cada quadradinho do QR code desenhado confere com o código do link
            const qr = () => page.evaluate(() => { const cv = document.querySelector('#adCv'), x = cv.getContext('2d'), k = qrcode(0, 'M'); k.addData(SITE_URL + '/?app=1'); k.make();
              const n = k.getModuleCount(), L = 640, QX = (1240 - L) / 2, QY = 740, cel = Math.floor(L / (n + 8)), tam = cel * n, ox = Math.round(QX + (L - tam) / 2), oy = Math.round(QY + (L - tam) / 2);
              let erros = 0; for (let r = 0; r < n; r++) for (let c = 0; c < n; c++){ const p = x.getImageData(ox + c * cel + (cel >> 1), oy + r * cel + (cel >> 1), 1, 1).data; if ((p[0] < 128) !== k.isDark(r, c)) erros++; }
              const f = x.getImageData(20, 1000, 1, 1).data, mg = x.getImageData(QX + 10, QY + 320, 1, 1).data, tp = x.getImageData(20, 20, 1, 1).data;
              return { n, cel, erros, fundo: [f[0], f[1], f[2]].join(','), margem: [mg[0], mg[1], mg[2]].join(','), topo: [tp[0], tp[1], tp[2]].join(',') }; });
            let r = await qr(); if (r.erros || r.n < 25 || r.cel < 12 || r.margem !== '255,255,255' || r.fundo === '255,255,255') throw new Error('cartaz escuro: ' + JSON.stringify(r));
            await page.screenshot({ path: OUT + 'admin-app-divulgar.png', fullPage: true });
            await page.$eval('#adCv', cv => cv.toDataURL('image/png')).then(u => require('fs').writeFileSync(OUT + 'cartaz-escuro.png', Buffer.from(u.split(',')[1], 'base64')));
            await page.click('#adTema [data-t="claro"]'); await page.waitForSelector('#adCv[data-pronto^="claro|"]');
            r = await qr(); if (r.erros || r.fundo !== '255,255,255' || r.topo === '255,255,255') throw new Error('cartaz claro: ' + JSON.stringify(r));
            await page.$eval('#adCv', cv => cv.toDataURL('image/png')).then(u => require('fs').writeFileSync(OUT + 'cartaz-claro.png', Buffer.from(u.split(',')[1], 'base64')));
            const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#adDown')]);
            if (dl.suggestedFilename() !== 'cartaz-app-demoi.png') throw new Error('arquivo: ' + dl.suggestedFilename());
            const [pop] = await Promise.all([page.waitForEvent('popup'), page.click('#adPrint')]);
            await pop.waitForSelector('img'); const src = await pop.getAttribute('img', 'src'); await pop.close();
            if (!/^data:image\/png;base64,/.test(src) || src.length < 20000) throw new Error('impressão sem o cartaz');
            await page.click('#adTema [data-t="escuro"]'); await page.waitForSelector('#adCv[data-pronto^="escuro|"]');
          });
          await passo('divulgar: instalações por profissional e as chaves do convite grande e da etiqueta', async () => {
            await comApp(T1, DAVI); await comApp(T3, null);
            await page.click('#topActs .icobtn'); await page.waitForFunction(() => /Davi/.test((document.querySelector('#adPP') || {}).textContent || ''));
            const k = await page.$$eval('#apcBody .kpi', els => els.map(e => e.querySelector('.k').textContent + '=' + e.querySelector('.v').textContent));
            for (const e of ['Instalaram este mês=2', 'Mês passado=0', 'Total=2']) if (!k.includes(e)) throw new Error(k.join(' | '));
            const pp = await page.textContent('#adPP'); if (!/Davi\s*1 no mês · 1 no total/.test(pp) || !/Sem horário no dia\s*1 no mês · 1 no total/.test(pp)) throw new Error('por profissional: ' + pp);
            await page.click('#adGr'); await toast(/Convite grande desligado/); if ((await bcfg()).g !== false) throw new Error('não desligou o convite grande');
            await page.waitForSelector('#adGr:not(:checked)'); await page.click('#adGr'); await toast(/Convite grande ligado/); if ((await bcfg()).g !== true) throw new Error('não religou o convite grande');
            await page.waitForSelector('#adEt:checked'); await page.click('#adEt'); await toast(/Etiqueta na comanda desligada/); if ((await bcfg()).e !== false) throw new Error('não desligou a etiqueta');
            await page.waitForSelector('#adEt:not(:checked)'); await page.click('#adEt'); await toast(/Etiqueta na comanda ligada/); if ((await bcfg()).e !== true) throw new Error('não religou a etiqueta');
            if (!(await bcfg()).a) throw new Error('as chaves desligaram o brinde');
          });
          await passo('brinde parado: o serviço do brinde foi desativado; a aba avisa e as chaves de Divulgar continuam salvando', async () => {
            await q('update ag_servicos set ativo = false where id = $1', [SOBR]);
            try {
              await page.reload(); await page.waitForSelector('#apcTabs [data-k="brinde"]'); await page.click('#apcTabs [data-k="brinde"]'); await page.waitForSelector('#abSem');
              if (!/Parado/.test(await page.textContent('#apcBody .card h3')) || await page.$('#abOf')) throw new Error('não avisou que o brinde parou: ' + await page.textContent('#apcBody .card h3'));
              if (!/não pode ser brinde/.test(await page.$eval('#abSv option:checked', e => e.textContent))) throw new Error('não marcou o serviço desativado na lista');
              await page.click('#apcTabs [data-k="divulgar"]'); await page.waitForSelector('#adGr:checked');
              await page.click('#adGr'); await toast(/Convite grande desligado/); if ((await bcfg()).g !== false) throw new Error('não salvou com o brinde parado');
              await page.waitForSelector('#adGr:not(:checked)'); await page.click('#adGr'); await toast(/Convite grande ligado/);
              const c = await bcfg(); if (c.g !== true || !c.a || c.s !== SOBR) throw new Error(JSON.stringify(c));
            } finally { await q('update ag_servicos set ativo = true where id = $1', [SOBR]); }
            await page.reload(); await page.waitForSelector('#apcTabs [data-k="brinde"]'); await page.click('#apcTabs [data-k="brinde"]'); await page.waitForSelector('#abOf');
            if (await page.$('#abSem') || !/Ligado/.test(await page.textContent('#apcBody .card h3'))) throw new Error('o aviso não saiu depois de reativar');
          });
          await passo('agenda: etiqueta "Brinde" no horário; a comanda mostra o brinde e quem tem o app', async () => {
            await brinde(T1, 'servico'); await brinde(T3, 'valor'); await comApp(T4, null); await brinde(T4, 'servico'); await brinde(T5, 'servico'); await brinde(T6, 'valor');
            await page.goto(HOST + '#agenda'); await page.waitForSelector('#agCols .colb');
            await marca('Cliente Brinde', T1, '10:00'); await marca('Cliente Sem App', T2, '11:00'); await marca('Cliente Desconto', T3, '15:00'); await marca('Cliente Corrida', T4, '16:00');
            await marca('Cliente Na Comanda', T5, '17:00', [CORTE, SOBR]); await marca('Cliente Pago Online', T6, '09:00');
            await irDia(DIA4); await recarregarDia();
            await page.waitForSelector('#agCols .ev.conf:has-text("Cliente Brinde") .tag.pres');
            if (await page.$('#agCols .ev.conf:has-text("Cliente Sem App") .tag.pres')) throw new Error('etiqueta de brinde em quem não tem');
            await page.screenshot({ path: OUT + 'admin-agenda-brinde.png' });
            await page.click('#agCols .ev.conf:has-text("Cliente Brinde")'); await page.waitForSelector('.ov #agBrd');
            const t = await page.textContent('.ov .sheet'); if (!/Brinde do app: Sobrancelha grátis/.test(t) || !/Tem o app/.test(t)) throw new Error(t.slice(0, 300));
            await espera(400); await page.screenshot({ path: OUT + 'admin-comanda-brinde.png' });
            await page.keyboard.press('Escape'); await semModal();
            await page.click('#agCols .ev.conf:has-text("Cliente Sem App")'); await page.waitForSelector('.ov #cOk');
            const s = await page.textContent('.ov .sheet'); if (!/Sem app/.test(s) || /Brinde do app/.test(s)) throw new Error(s.slice(0, 300));
            await page.keyboard.press('Escape'); await semModal();
          });
          await passo('finalizar com o brinde: o adicional entra de graça, uma vez só, e a comanda concluída mostra', async () => {
            await page.click('#agCols .ev.conf:has-text("Cliente Brinde")'); await page.waitForSelector('.ov #cBrd:checked');
            if (!/Entra na comanda como "Sobrancelha \(brinde do app\)", sem cobrança/.test(await page.textContent('.ov #cBrdH'))) throw new Error('dica: ' + await page.textContent('.ov #cBrdH'));
            if (!/40,00/.test(await page.textContent('.ov #cTot'))) throw new Error('total: ' + await page.textContent('.ov #cTot'));
            await espera(400); await page.screenshot({ path: OUT + 'admin-finalizar-brinde.png' });
            await page.uncheck('.ov #cBrd'); if (!/fica guardado/.test(await page.textContent('.ov #cBrdH'))) throw new Error('dica desmarcado: ' + await page.textContent('.ov #cBrdH'));
            await page.check('.ov #cBrd'); await finaliza(); await toast(/brinde do app usado/); await semModal();
            const b = (await q('select status, usado_valor::text v, item_id is not null item from ag_app_brindes where chave = ag_chave($1)', [T1]))[0];
            if (b.status !== 'usado' || !(Number(b.v) > 0) || !b.item) throw new Error(JSON.stringify(b));
            const it = await q("select i.nome, i.preco::text p, i.comissao_valor::text c from ag_agendamento_servicos i join ag_agendamentos a on a.id = i.agendamento_id where a.cliente_nome = 'Cliente Brinde'");
            const g = it.find(x => x.nome === 'Sobrancelha (brinde do app)');
            if (it.length !== 2 || !g || g.p !== '0.00' || g.c !== '0.00') throw new Error(JSON.stringify(it));
            await page.waitForSelector('#agCols .ev.concl:has-text("Cliente Brinde")');
            if (await page.$('#agCols .ev:has-text("Cliente Brinde") .tag.pres')) throw new Error('a etiqueta de brinde ficou no horário concluído');
            await page.click('#agCols .ev.concl:has-text("Cliente Brinde")'); await page.waitForSelector('.ov #agBrdU');
            if (!/Sobrancelha grátis/.test(await page.textContent('.ov #agBrdU'))) throw new Error('comanda concluída sem o brinde');
            await page.keyboard.press('Escape'); await semModal();
          });
          await passo('finalizar com brinde em reais: desconta do total e soma com o desconto digitado', async () => {
            await page.click('#agCols .ev.conf:has-text("Cliente Desconto")'); await page.waitForSelector('.ov #cBrd:checked');
            if (!/Desconto de R\$\s?15,00 nesta comanda/.test(await page.textContent('.ov #cBrdH')) || !/25,00/.test(await page.textContent('.ov #cTot')))
              throw new Error((await page.textContent('.ov #cBrdH')) + ' | ' + await page.textContent('.ov #cTot'));
            await page.fill('.ov #cDesc', '5'); if (!/20,00/.test(await page.textContent('.ov #cTot'))) throw new Error('total com os dois descontos: ' + await page.textContent('.ov #cTot'));
            if (!/confere/.test(await page.textContent('.ov #cFalta'))) throw new Error('pagamento: ' + await page.textContent('.ov #cFalta'));
            await finaliza(); await toast(/finalizado: R\$\s?20,00.*brinde do app usado/); await semModal();
            const a = (await q("select total::text t, desconto::text d from ag_agendamentos where cliente_nome = 'Cliente Desconto'"))[0];
            const b = (await q('select status, usado_valor::text v from ag_app_brindes where chave = ag_chave($1)', [T3]))[0];
            if (a.t !== '20.00' || a.d !== '20.00' || b.status !== 'usado' || b.v !== '15.00') throw new Error(JSON.stringify({ a, b }));
          });
          await passo('finalizar com o brinde que já está na comanda: essa linha sai de graça, sem comissão, e desfazer devolve o preço', async () => {
            const linhas = () => q("select i.nome, i.preco::text p, i.valor_final::text vf, coalesce(i.comissao_valor, 0)::text c, i.comissao_pct::text pct from ag_agendamento_servicos i join ag_agendamentos a on a.id = i.agendamento_id where a.cliente_nome = 'Cliente Na Comanda' order by i.preco desc, i.nome");
            const pSob = Number((await linhas()).find(x => x.nome === 'Sobrancelha').p);
            if (!(pSob > 0)) throw new Error('a Sobrancelha deveria ter preço: ' + JSON.stringify(await linhas()));
            await page.click('#agCols .ev.conf:has-text("Cliente Na Comanda")'); await page.waitForSelector('.ov #cBrd:checked');
            const dica = await page.textContent('.ov #cBrdH');
            if (!/"Sobrancelha" sai de graça nesta comanda/.test(dica) || !/sem comissão/.test(dica) || !/40,00/.test(await page.textContent('.ov #cTot'))) throw new Error(dica + ' | ' + await page.textContent('.ov #cTot'));
            await finaliza(); await toast(/finalizado: R\$\s?40,00.*brinde do app usado/); await semModal();
            let it = await linhas(); const a = (await q("select id, total::text t, desconto::text d from ag_agendamentos where cliente_nome = 'Cliente Na Comanda'"))[0];
            const g = it.find(x => x.nome === 'Sobrancelha (brinde do app)'), co = it.find(x => x.nome === 'Corte de cabelo');
            if (it.length !== 2 || !g || g.p !== '0.00' || g.vf !== '0.00' || Number(g.c) !== 0 || !co || co.vf !== '40.00' || Math.abs(Number(co.c) - 40 * Number(co.pct) / 100) > 0.011 || a.t !== '40.00' || a.d !== '0.00')
              throw new Error(JSON.stringify({ it, a }));
            let b = (await q('select status, usado_valor::text v, item_da_comanda dc from ag_app_brindes where chave = ag_chave($1)', [T5]))[0];
            if (b.status !== 'usado' || Number(b.v) !== pSob || !b.dc) throw new Error(JSON.stringify(b));
            // desfazer pela comanda: a linha volta ao preço e o brinde volta para o cliente
            await page.click('#agCols .ev.concl:has-text("Cliente Na Comanda")'); await page.click('.ov [data-a="desf"]'); await confirma(0); await toast(/desfeito/); await semModal();
            await page.waitForSelector('#agCols .ev.conf:has-text("Cliente Na Comanda")');
            it = await linhas(); b = (await q('select status, item_id is null sem, item_da_comanda dc from ag_app_brindes where chave = ag_chave($1)', [T5]))[0];
            if (it.length !== 2 || !it.find(x => x.nome === 'Sobrancelha' && Number(x.p) === pSob) || b.status !== 'disponivel' || !b.sem || b.dc) throw new Error(JSON.stringify({ it, b }));
            await page.waitForSelector('#agCols .ev.conf:has-text("Cliente Na Comanda") .tag.pres');
          });
          await passo('finalizar comanda já paga online: o brinde entra desmarcado; marcado, avisa para desmarcar e não fecha', async () => {
            const ag = (await q("select id from ag_agendamentos where cliente_nome = 'Cliente Pago Online'"))[0].id;
            await q("insert into ag_pagamentos(barbearia_id, agendamento_id, data, forma_nome, valor, checkout_id) values ($1, $2, ag_hoje(), 'Pix online', 40, gen_random_uuid())", [BARBEARIA, ag]);
            await recarregarDia();
            await page.click('#agCols .ev.conf:has-text("Cliente Pago Online")'); await page.waitForSelector('.ov #cBrd');
            if (await page.isChecked('.ov #cBrd') || !/fica guardado/.test(await page.textContent('.ov #cBrdH')) || !/40,00/.test(await page.textContent('.ov #cTot')))
              throw new Error('o brinde deveria entrar desmarcado: ' + (await page.textContent('.ov #cBrdH')) + ' | ' + await page.textContent('.ov #cTot'));
            await page.check('.ov #cBrd');
            if (!/a mais que o total\. Desmarque o brinde do app/.test(await page.textContent('.ov #cFalta'))) throw new Error('aviso: ' + await page.textContent('.ov #cFalta'));
            await finaliza(); await page.waitForFunction(() => /Desmarque "Usar o brinde do app" para fechar/.test(document.querySelector('.ov #cErr').textContent));
            if ((await q('select status from ag_agendamentos where id = $1', [ag]))[0].status !== 'confirmado') throw new Error('fechou a comanda');
            await espera(300); await page.screenshot({ path: OUT + 'admin-finalizar-brinde-pago-online.png' });
            await page.uncheck('.ov #cBrd'); await finaliza(); await toast(/finalizado: R\$\s?40,00/); await semModal();
            const b = (await q('select status from ag_app_brindes where chave = ag_chave($1)', [T6]))[0];
            if (b.status !== 'disponivel' || (await q('select status from ag_agendamentos where id = $1', [ag]))[0].status !== 'concluido') throw new Error('brinde: ' + JSON.stringify(b));
          });
          await passo('finalizar: brinde que já foi usado em outro lugar avisa e não fecha a comanda', async () => {
            await page.click('#agCols .ev.conf:has-text("Cliente Corrida")'); await page.waitForSelector('.ov #cBrd:checked');
            await q("update ag_app_brindes set status = 'usado', usado_em = now() where chave = ag_chave($1)", [T4]);
            await finaliza(); await page.waitForFunction(() => /não está mais disponível/.test(document.querySelector('.ov #cErr').textContent));
            if ((await q("select status from ag_agendamentos where cliente_nome = 'Cliente Corrida'"))[0].status !== 'confirmado') throw new Error('fechou a comanda');
            await page.uncheck('.ov #cBrd'); await finaliza(); await toast(/finalizado: R\$\s?40,00/); await semModal();
            if ((await q("select count(*)::int n from ag_agendamento_servicos i join ag_agendamentos a on a.id = i.agendamento_id where a.cliente_nome = 'Cliente Corrida'"))[0].n !== 1) throw new Error('entrou item de brinde sem brinde');
          });
          await passo('etiqueta desligada some da comanda; a fila de espera mostra quem tem o app', async () => {
            await q('update ag_app_config set etiqueta_comanda = false where barbearia_id = $1', [BARBEARIA]);
            await recarregarDia(); await page.click('#agCols .ev.conf:has-text("Cliente Sem App")'); await page.waitForSelector('.ov #cOk');
            if (/Sem app|Tem o app/.test(await page.textContent('.ov .sheet'))) throw new Error('a etiqueta continuou na comanda');
            await page.keyboard.press('Escape'); await semModal();
            await q('update ag_app_config set etiqueta_comanda = true where barbearia_id = $1', [BARBEARIA]);
            for (const [tel, nome] of [[T1, 'Fila Com App'], [T2, 'Fila Sem App']]){
              const r = await page.evaluate(d => adm('fila_add', d), { cliente_telefone: tel, cliente_nome: nome, data: null, barbeiro_id: null, servico_id: CORTE, horario: 'qualquer', obs: '' });
              if (!r || !r.ok) throw new Error('fila: ' + JSON.stringify(r)); }
            await page.goto(HOST + '#fila'); await page.waitForSelector('#fL [data-f]:has-text("Fila Com App") .tag.grn:has-text("Tem o app")');
            if (await page.$('#fL [data-f]:has-text("Fila Sem App") .tag.grn')) throw new Error('"Tem o app" em quem não tem');
            await page.screenshot({ path: OUT + 'admin-fila-app.png' });
            // app desligado: nenhuma etiqueta aparece (nem na fila, nem na agenda)
            await q("update ag_app_config set modo = 'desligado' where barbearia_id = $1", [BARBEARIA]);
            await page.goto(HOST + '#agenda'); await irDia(DIA4); await recarregarDia();
            await page.click('#agCols .ev.conf:has-text("Cliente Sem App")'); await page.waitForSelector('.ov #cOk');
            if (/Sem app|Tem o app/.test(await page.textContent('.ov .sheet'))) throw new Error('etiqueta com o app desligado');
            await page.keyboard.press('Escape'); await semModal();
          });
        } finally {
          await q("update ag_app_config set modo = 'desligado', brinde_ativo = false, brinde_tipo = 'servico', brinde_servico_id = null, brinde_valor = 0, brinde_validade_dias = 30, convite_grande = true, etiqueta_comanda = true where barbearia_id = $1", [BARBEARIA]);
          await q('delete from ag_app_brindes where barbearia_id = $1', [BARBEARIA]);
          await q('delete from ag_app_instalacoes where barbearia_id = $1', [BARBEARIA]);
          await q("delete from ag_app_inscricoes where endpoint like 'https://fcm.googleapis.com/fcm/send/teste-painel-brd-%'");
          await q('delete from ag_fila_espera where cliente_chave in (ag_chave($1), ag_chave($2))', [T1, T2]);
        }
      }
      const DIA3 = maisDias(DIA, 14);
      await passo('comanda do assinante em dia: mostra o vencimento do plano, recebe a mensalidade adiantada e a taxa da forma vai para o Relatório', async () => {
        const AD = '35999990670', CH = (await q('select ag_chave($1) c', [AD]))[0].c;
        const r0 = (await q("select ag_adm($1,$2,'assinante_salvar', jsonb_build_object('novo',true,'nome','Adiantado Painel','telefone',$3::text,'plano_id',(select id from ag_planos where barbearia_id=$1 and ativo and preco>0 order by preco, nome limit 1),'cobranca','manual','desde',ag_hoje()::text,'recorrencia','mensal','status','ativo')) r", [BARBEARIA, PIN, AD]))[0].r;
        if (!r0.ok) throw new Error('cadastro: ' + JSON.stringify(r0));
        // a 1ª mensalidade (vence hoje) já foi recebida no Pix: o plano está em dia
        const r1 = (await q("select ag_adm($1,$2,'cobranca_pagar', jsonb_build_object('chave',$3::text,'competencia',ag_mes(ag_hoje())::text,'data',ag_hoje()::text,'forma_nome','Pix')) r", [BARBEARIA, PIN, CH]))[0].r;
        if (!r1.ok || Number(r1.taxa_valor) !== 0) throw new Error('1ª mensalidade: ' + JSON.stringify(r1));
        const prox = async () => (await q("select to_char(c.vencimento,'DD/MM/YYYY') d, (c.vencimento > ag_hoje()) futuro from ag_cob_ciclos($1, ag_hoje()-400, ag_hoje()+400, $2) c where c.tipo='mensalidade' and c.status in ('aberta','vencida') order by c.vencimento limit 1", [BARBEARIA, CH]))[0];
        const p1 = await prox(); if (!p1.futuro) throw new Error('a próxima deveria ser futura: ' + JSON.stringify(p1));
        // horário antes do vencimento: a comanda não tem o aviso de cobrança em aberto
        const DIAC = maisDias(DIA, 14);
        const r2 = await page.evaluate(d => adm('agendar', d), { barbeiro_id: DAVI, data: DIAC, inicio: '15:00', servicos: [CABCLUBE], cliente_nome: 'Adiantado Painel', cliente_telefone: AD, obs: '' });
        if (!r2 || !r2.ok) throw new Error('agendar: ' + JSON.stringify(r2));
        await irDia(DIAC); await recarregarDia();
        await (await evCom('Adiantado Painel')).click(); await page.waitForSelector('.ov #agPlB');
        const cx = await page.textContent('.ov #agPlB');
        if (!cx.includes('Vence dia ' + p1.d) || !/Mensalidade de R\$\s*79,90/.test(cx) || !/Clube · /.test(cx)) throw new Error('plano na comanda: ' + cx);
        if (!(await page.$('.ov #agPlB.emdia')) || await page.$('.ov #agCob')) throw new Error('em dia deveria ser a caixa azul, sem o aviso vermelho');
        if (!(await page.isVisible('.ov #agPlC'))) throw new Error('sem "Ver cobranças"');
        await espera(200); await page.screenshot({ path: OUT + 'admin-comanda-plano-vencimento.png' });
        // receber adiantado: abre a mensalidade que ainda vai vencer; no crédito mostra a taxa da forma
        await page.click('.ov #agPlR'); await page.waitForSelector('.ov #cgOk');
        if (await page.isVisible('.ov #cgTx')) throw new Error('sem forma escolhida não deveria mostrar taxa');
        await page.selectOption('.ov #cgF', 'Cartão Crédito');
        await page.waitForFunction(() => { const e = document.querySelector('.ov #cgTx'); return e && !e.hidden && /Taxa dessa forma: 2,5% = R\$\s*2,00/.test(e.textContent); });
        await page.selectOption('.ov #cgF', 'Pix'); await page.waitForFunction(() => document.querySelector('.ov #cgTx').hidden);
        await page.selectOption('.ov #cgF', 'Cartão Crédito'); await espera(200); await page.screenshot({ path: OUT + 'admin-cobranca-taxa.png' });
        await page.click('.ov #cgOk'); await toast(/Cobrança recebida\. Taxa da forma: R\$\s*2,00/);
        const rc = await q("select r.valor::text v, r.taxa_pct::text p, r.taxa_valor::text t, r.forma_nome f, (r.data = ag_hoje()) hoje, (c.vencimento > ag_hoje()) adiantada from ag_cobrancas c join ag_clube_receb r on r.id = c.receb_id where c.assinante_chave=$1 order by c.vencimento desc limit 1", [CH]);
        if (rc[0].v !== '79.90' || rc[0].p !== '2.50' || rc[0].t !== '2.00' || rc[0].f !== 'Cartão Crédito' || !rc[0].hoje || !rc[0].adiantada) throw new Error('recebimento: ' + JSON.stringify(rc));
        // a comanda reabre já com o vencimento seguinte
        const p2 = await prox(); if (p2.d === p1.d) throw new Error('a próxima não andou');
        await page.waitForFunction(d => { const e = document.querySelector('.ov #agPlB'); return e && e.textContent.includes('Vence dia ' + d); }, p2.d);
        await page.keyboard.press('Escape'); await semModal();
        // Relatório: a taxa do clube aparece separada e as mensalidades vêm por forma de pagamento.
        // 047: pelo vencimento (padrão, igual ao Agenda Serviço), a mensalidade paga adiantada conta no dia em que vai vencer
        const hj = (await q('select ag_hoje()::text d'))[0].d;
        const vd = (await q("select c.vencimento::text d, r.id from ag_cobrancas c join ag_clube_receb r on r.id = c.receb_id where c.assinante_chave=$1 order by c.vencimento desc limit 1", [CH]))[0];
        const relDia = async (dia) => {
          await page.goto(HOST + '#relatorio'); await page.waitForSelector('#rGo');
          await page.evaluate(() => { const e = document.querySelector('#rC'); if (e) e.innerHTML = ''; });
          await page.fill('#rDe', dia); await page.fill('#rAte', dia); await page.click('#rGo');
          await page.waitForSelector('#rC #rFC');
        };
        const esp = async (dia) => (await q("select coalesce(replace(sum(x.taxa_valor)::text, '.', ','), '0,00') t, coalesce(replace((sum(x.valor) filter (where x.forma_nome = 'Cartão Crédito'))::text, '.', ','), '') cv, coalesce(replace((sum(x.taxa_valor) filter (where x.forma_nome = 'Cartão Crédito'))::text, '.', ','), '') ct, (count(*) filter (where x.id = $3))::int tem from ag_clube_receb_ref($1, $2::date, $2::date) x", [BARBEARIA, dia, vd.id]))[0];
        if ((await q('select clube_valor_por p from ag_config where barbearia_id=$1', [BARBEARIA]))[0].p !== 'vencimento') throw new Error('a regra deveria nascer "vencimento"');
        const ev = await esp(vd.d), eh = await esp(hj);
        if (ev.tem !== 1 || eh.tem !== 0 || vd.d === hj) throw new Error('pelo vencimento a adiantada conta no vencimento: ' + JSON.stringify({ ev, eh, vd, hj }));
        await relDia(vd.d);
        let kp = await page.textContent('#rC .kpis'); if (!new RegExp('clube R\\$\\s*' + ev.t).test(kp) || !/mensalidades com vencimento no período/.test(kp)) throw new Error('Taxas no topo (vencimento): ' + kp);
        let ln = await page.textContent('#rC #rFC tr:has-text("Cartão Crédito")'); if (!ln.includes(ev.cv) || !ln.includes(ev.ct)) throw new Error('linha do crédito no vencimento: ' + ln + ' / ' + JSON.stringify(ev));
        if (!/Mensalidades com vencimento no período que já foram recebidas \(igual à tela Assinatura do Agenda Serviço\)/.test(await page.textContent('#rC #rFC .hint'))) throw new Error('explicação do cartão (vencimento): ' + await page.textContent('#rC #rFC .hint'));
        await espera(200); await page.screenshot({ path: OUT + 'admin-relatorio-clube-vencimento.png' });
        // hoje, pelo vencimento: só a 1ª mensalidade (venceu hoje, no Pix); a do crédito não aparece
        await relDia(hj);
        const fcHoje = await page.textContent('#rC #rFC');
        if (eh.cv === '' ? /Cartão Crédito/.test(fcHoje) : !fcHoje.includes(eh.cv)) throw new Error('hoje, pelo vencimento: ' + fcHoje + ' / ' + JSON.stringify(eh));
        // Clube: o quadro diz que o recebido é o das mensalidades com vencimento no período
        await page.goto(HOST + '#clube'); await page.waitForSelector('#cbTabs');
        await page.waitForFunction(() => /mensalidades com vencimento no período/.test(document.querySelector('#main').textContent));
        // equipe sem Relatório, mês com horas de clube do Agenda Serviço e valor daqui: sem valor-hora nesta tela
        const cu = await page.evaluate(() => cardUso({ parcial: true, so_horas: true, recebido: 70, previsto: 70, minutos: 60, atendimentos: 1, clientes: 1, valor_hora: 0, valor_hora_previsto: 0 }, true));
        if (!/Valor-hora<\/div><div class="v">—<\/div><div class="s">com as horas do Agenda Serviço, fica no Relatório/.test(cu) || /lançado fora dos dias do Agenda Serviço/.test(cu) || !/O valor-hora usa as horas todas e fica no Relatório/.test(cu)) throw new Error('equipe sem Relatório, horas de lá: ' + cu);
        const cp = await page.evaluate(() => cardUso({ parcial: true, recebido: 20, previsto: 0, minutos: 60, atendimentos: 1, clientes: 1, valor_hora: 20, valor_hora_previsto: 0 }, true));
        if (!/lançado aqui ÷ horas daqui/.test(cp) || !/lançado fora dos dias do Agenda Serviço/.test(cp) || /fica no Relatório/.test(cp)) throw new Error('equipe sem Relatório, dias de lá: ' + cp);
        try {
          // Configurações › Clube: trocar para "Pelo dia do pagamento" (como era): a do crédito volta a contar hoje
          await page.goto(HOST + '#config'); await page.waitForSelector('#gVp');
          if (!(await page.$('#gVp [data-v="vencimento"].on')) || await page.$('#gVp [data-v="pagamento"].on')) throw new Error('a opção não veio em "Pelo vencimento"');
          await espera(150); await page.locator('#gVp').scrollIntoViewIfNeeded(); await page.screenshot({ path: OUT + 'admin-config-valor-clube.png' });
          await page.click('#gVp [data-v="pagamento"]'); await page.click('#gOk'); await toast(/Configurações salvas/);
          if ((await q('select clube_valor_por p from ag_config where barbearia_id=$1', [BARBEARIA]))[0].p !== 'pagamento') throw new Error('não gravou "pagamento"');
          const tot = (await q("select replace(sum(taxa_valor)::text, '.', ',') t from ag_clube_receb where data = ag_hoje()"))[0].t;
          const cr = (await q("select replace(sum(valor)::text, '.', ',') v, replace(sum(taxa_valor)::text, '.', ',') t from ag_clube_receb where data = ag_hoje() and forma_nome = 'Cartão Crédito'"))[0];
          await relDia(hj);
          kp = await page.textContent('#rC .kpis'); if (!new RegExp('clube R\\$\\s*' + tot).test(kp) || /mensalidades com vencimento no período/.test(kp)) throw new Error('Taxas no topo (pagamento): ' + kp);
          ln = await page.textContent('#rC #rFC tr:has-text("Cartão Crédito")'); if (!ln.includes(cr.v) || !ln.includes(cr.t)) throw new Error('linha do crédito: ' + ln + ' / ' + JSON.stringify(cr));
          if (!/Tudo que foi pago no período, de qualquer vencimento \(igual ao Relatório do Agenda Serviço\)/.test(await page.textContent('#rC #rFC .hint'))) throw new Error('explicação do cartão (pagamento): ' + await page.textContent('#rC #rFC .hint'));
          await espera(200); await page.screenshot({ path: OUT + 'admin-relatorio-taxa-clube.png' });
          await page.goto(HOST + '#clube'); await page.waitForSelector('#cbTabs');
          await page.waitForFunction(() => /lançado no período/.test(document.querySelector('#main').textContent) && !/mensalidades com vencimento no período/.test(document.querySelector('#main').textContent));
          // e de volta para "Pelo vencimento"
          await page.goto(HOST + '#config'); await page.waitForSelector('#gVp');
          if (!(await page.$('#gVp [data-v="pagamento"].on'))) throw new Error('a opção não ficou em "Pelo dia do pagamento"');
          await page.click('#gVp [data-v="vencimento"]'); await page.click('#gOk'); await toast(/Configurações salvas/);
          if ((await q('select clube_valor_por p from ag_config where barbearia_id=$1', [BARBEARIA]))[0].p !== 'vencimento') throw new Error('não voltou para "vencimento"');
        } finally {
          await q("update ag_config set clube_valor_por = 'vencimento' where barbearia_id = $1", [BARBEARIA]);
        }
        // Clube › Recebimentos mostra a taxa na linha
        await page.goto(HOST + '#clube'); await page.waitForSelector('#cbTabs'); await page.click('#cbTabs [data-a="receb"]');
        await page.waitForSelector('#rL .it:has-text("Adiantado Painel")');
        const lr = await page.textContent('#rL .it:has-text("Cartão Crédito"):has-text("Adiantado Painel")'); if (!/taxa R\$\s*2,00/.test(lr)) throw new Error('linha do recebimento: ' + lr);
        await q("delete from ag_agendamentos where cliente_nome='Adiantado Painel'");
        await q('delete from ag_cobrancas where assinante_chave=$1', [CH]); await q('delete from ag_clube_receb where assinante_chave=$1', [CH]);
        await q('delete from ag_assinantes where telefone_chave=$1', [CH]); await q('delete from ag_clientes where chave=$1', [CH]);
      });
      await passo('configurações: "Horas do clube" nasce no tempo padrão do serviço; trocar para o tempo de cada barbeiro muda o valor-hora do Relatório, e volta', async () => {
        // 048: uma comanda de clube de mentira em 10/09/2018, com o tempo próprio do profissional (padrão + 15 min), e R$ 120 de clube no dia
        if ((await q('select clube_horas_por p from ag_config where barbearia_id=$1', [BARBEARIA]))[0].p !== 'padrao') throw new Error('a regra deveria nascer "padrao"');
        const sv = (await q('select id, nome, duracao_min d from ag_servicos where barbearia_id=$1 and is_clube and ativo and duracao_min > 0 order by duracao_min, nome limit 1', [BARBEARIA]))[0];
        const bb = (await q('select id from ag_barbeiros where barbearia_id=$1 and ativo order by ordem, nome limit 1', [BARBEARIA]))[0].id;
        const D = Number(sv.d), E = D + 15, DIA = '2018-09-10';
        const reais = v => v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
        const relHoras = async () => {
          await page.goto(HOST + '#relatorio'); await page.waitForSelector('#rGo');
          await page.evaluate(() => { const e = document.querySelector('#rC'); if (e) e.innerHTML = ''; });
          await page.fill('#rDe', DIA); await page.fill('#rAte', DIA); await page.click('#rGo');
          await page.waitForSelector('#rC #rHoras');
          return page.evaluate(() => document.querySelector('#rC #rHoras').closest('.card').textContent);
        };
        try {
          const ag = (await q("insert into ag_agendamentos(barbearia_id, barbeiro_id, cliente_nome, cliente_telefone, cliente_chave, data, inicio, fim, duracao_min, is_clube, origem, status, total) values ($1, $2, 'Horas Painel 048', '', 'as:horas painel 048', $3, '10:00', '11:00', $4, true, 'agenda_servico', 'concluido', 0) returning id", [BARBEARIA, bb, DIA, E]))[0].id;
          await q("insert into ag_agendamento_servicos(agendamento_id, servico_id, nome, duracao_min, preco, tipo, is_clube, valor_final) values ($1, $2, $3, $4, 0, 'principal', true, 0)", [ag, sv.id, sv.nome, E]);
          await q("insert into ag_clube_receb(barbearia_id, data, valor, forma_nome, descricao) values ($1, $2, 120, 'Pix', 'Teste horas 048')", [BARBEARIA, DIA]);
          // tempo padrão: R$ 120 ÷ o tempo padrão do serviço
          let t = await relHoras();
          if (!/tempo padrão do serviço, igual para todos os profissionais, como no Agenda Serviço/.test(t)) throw new Error('explicação (padrão): ' + t);
          if (!new RegExp('Valor da hora do clube\\s*R\\$\\s*' + reais(120 / (D / 60)).replace('.', '\\.')).test(t)) throw new Error('valor-hora (padrão), esperado ' + reais(120 / (D / 60)) + ': ' + t);
          await espera(150); await page.screenshot({ path: OUT + 'admin-relatorio-horas-clube.png' });
          // Configurações: a opção vem em "Pelo tempo padrão do serviço"; troca para o tempo de cada barbeiro
          await page.goto(HOST + '#config'); await page.waitForSelector('#gHp');
          if (!(await page.$('#gHp [data-v="padrao"].on')) || await page.$('#gHp [data-v="barbeiro"].on')) throw new Error('a opção não veio em "Pelo tempo padrão do serviço"');
          await espera(150); await page.locator('#gHp').scrollIntoViewIfNeeded(); await page.screenshot({ path: OUT + 'admin-config-horas-clube.png' });
          await page.click('#gHp [data-v="barbeiro"]'); await page.click('#gOk'); await toast(/Configurações salvas/);
          const cf = (await q('select clube_horas_por p, clube_valor_por v from ag_config where barbearia_id=$1', [BARBEARIA]))[0];
          if (cf.p !== 'barbeiro' || cf.v !== 'vencimento') throw new Error('não gravou "barbeiro" (ou mexeu no valor do clube): ' + JSON.stringify(cf));
          t = await relHoras();
          if (!/conta o tempo que ocupou na agenda do profissional/.test(t)) throw new Error('explicação (barbeiro): ' + t);
          if (!new RegExp('Valor da hora do clube\\s*R\\$\\s*' + reais(120 / (E / 60)).replace('.', '\\.')).test(t)) throw new Error('valor-hora (barbeiro), esperado ' + reais(120 / (E / 60)) + ': ' + t);
          await page.goto(HOST + '#clube'); await page.waitForSelector('#cbTabs');
          await page.waitForFunction(() => /pelo tempo de cada barbeiro/.test(document.querySelector('#main').textContent));
          // e de volta para o tempo padrão
          await page.goto(HOST + '#config'); await page.waitForSelector('#gHp');
          if (!(await page.$('#gHp [data-v="barbeiro"].on'))) throw new Error('a opção não ficou em "Pelo tempo de cada barbeiro"');
          await page.click('#gHp [data-v="padrao"]'); await page.click('#gOk'); await toast(/Configurações salvas/);
          if ((await q('select clube_horas_por p from ag_config where barbearia_id=$1', [BARBEARIA]))[0].p !== 'padrao') throw new Error('não voltou para "padrao"');
          await page.goto(HOST + '#clube'); await page.waitForSelector('#cbTabs');
          await page.waitForFunction(() => /pelo tempo padrão de cada serviço/.test(document.querySelector('#main').textContent));
        } finally {
          await q("update ag_config set clube_horas_por = 'padrao' where barbearia_id = $1", [BARBEARIA]);
          await q("delete from ag_agendamento_servicos where agendamento_id in (select id from ag_agendamentos where cliente_nome = 'Horas Painel 048')");
          await q("delete from ag_agendamentos where cliente_nome = 'Horas Painel 048'");
          await q("delete from ag_clube_receb where descricao = 'Teste horas 048'");
          await q("delete from ag_clientes where chave = 'as:horas painel 048'");
        }
      });
      await passo('configurações: "Parte de cada profissional" nasce igual ao relatório de lá; num mês fechado do relatório a fatia é a do relatório, e "Pelas horas do painel" volta a conta de antes', async () => {
        // 050: maio/2017 de mentira, vindo do relatório do Agenda Serviço: valor do clube R$ 900; o profissional 1 fez 1 h e tem
        // R$ 500 no relatório, o profissional 2 fez 2 h e tem R$ 400 (pelas horas seriam R$ 300 e R$ 600)
        if ((await q('select clube_partes_por p from ag_config where barbearia_id=$1', [BARBEARIA]))[0].p !== 'relatorio') throw new Error('a regra deveria nascer "relatorio"');
        const bs = await q('select id, coalesce(apelido, nome) rot from ag_barbeiros where barbearia_id=$1 and ativo order by ordem, nome limit 2', [BARBEARIA]);
        const fatia = nome => page.evaluate(n => { const tr = [...document.querySelectorAll('#rC table.tb tr')].find(r => r.cells.length >= 10 && r.cells[0].textContent.trim() === n); return tr ? tr.cells[7].textContent.trim() : null; }, nome);
        const rel = async () => {
          await page.goto(HOST + '#relatorio'); await page.waitForSelector('#rGo');
          await page.evaluate(() => { const e = document.querySelector('#rC'); if (e) e.innerHTML = ''; });
          await page.fill('#rDe', '2017-05-01'); await page.fill('#rAte', '2017-05-31'); await page.click('#rGo');
          await page.waitForSelector('#rC #rHoras');
          return { txt: await page.evaluate(() => document.querySelector('#rC #rHoras').closest('.card').textContent), f1: await fatia(bs[0].rot), f2: await fatia(bs[1].rot) };
        };
        const limpar = async () => {
          await q(`do $$ begin perform set_config('ag.imp', 'on', true);
            delete from ag_agendamento_servicos where agendamento_id in (select id from ag_agendamentos where cliente_nome = 'Partes Painel 050');
            delete from ag_agendamentos where cliente_nome = 'Partes Painel 050';
            delete from ag_imp_meses where arquivo = 'Teste painel 050'; end $$`);
          await q("delete from ag_clientes where chave like 'as:partes painel 050 %'");
          await q("update ag_config set clube_partes_por = 'relatorio' where barbearia_id = $1", [BARBEARIA]);
        };
        try {
          await limpar();
          await q(`do $$ declare m0 uuid; a1 uuid; a2 uuid; begin perform set_config('ag.imp', 'on', true);
            insert into ag_imp_meses(barbearia_id, origem, mes, inicio, fim, arquivo, total, na_agenda, agenda_em, agenda_resumo)
            values ('${BARBEARIA}', 'agenda_servico', '2017-05-01', '2017-05-01', '2017-05-31', 'Teste painel 050', '{}', true, now(), '{"clube_pool": 900, "clube_min": 180}') returning id into m0;
            insert into ag_imp_resumo(mes_id, ordem, profissional, assinaturas)
            values (m0, 1, (select nome from ag_barbeiros where id = '${bs[0].id}'), 500), (m0, 2, (select nome from ag_barbeiros where id = '${bs[1].id}'), 400);
            insert into ag_agendamentos(barbearia_id, barbeiro_id, cliente_nome, cliente_telefone, cliente_chave, data, inicio, fim, duracao_min, is_clube, origem, status, total, imp_mes_id)
            values ('${BARBEARIA}', '${bs[0].id}', 'Partes Painel 050', '', 'as:partes painel 050 a', '2017-05-10', '10:00', '11:00', 60, true, 'agenda_servico', 'concluido', 0, m0) returning id into a1;
            insert into ag_agendamentos(barbearia_id, barbeiro_id, cliente_nome, cliente_telefone, cliente_chave, data, inicio, fim, duracao_min, is_clube, origem, status, total, imp_mes_id)
            values ('${BARBEARIA}', '${bs[1].id}', 'Partes Painel 050', '', 'as:partes painel 050 b', '2017-05-20', '10:00', '12:00', 120, true, 'agenda_servico', 'concluido', 0, m0) returning id into a2;
            insert into ag_agendamento_servicos(agendamento_id, nome, duracao_min, preco, tipo, is_clube, valor_final)
            values (a1, 'CABELO CLUBE TESTE 050', 60, 0, 'principal', true, 0), (a2, 'CABELO CLUBE TESTE 050', 120, 0, 'principal', true, 0); end $$`);
          // igual ao relatório de lá: R$ 500 e R$ 400, com a explicação no cartão do clube
          let r = await rel();
          if (!/Neste período há 1 mês fechado que veio do relatório do Agenda Serviço/.test(r.txt) || !/a fatia de cada profissional é a que está no relatório de lá/.test(r.txt)) throw new Error('explicação (relatório): ' + r.txt);
          if (!/R\$\s*500,00/.test(r.f1 || '') || !/R\$\s*400,00/.test(r.f2 || '')) throw new Error('fatias (relatório): ' + JSON.stringify(r));
          if (!/Valor da hora do clube\s*R\$\s*300,00/.test(r.txt)) throw new Error('valor-hora: ' + r.txt);
          await espera(150); await page.screenshot({ path: OUT + 'admin-relatorio-partes-clube.png' });
          // Configurações: a opção vem em "Igual ao relatório de lá"; troca para as horas do painel
          await page.goto(HOST + '#config'); await page.waitForSelector('#gPp');
          if (!(await page.$('#gPp [data-v="relatorio"].on')) || await page.$('#gPp [data-v="horas"].on')) throw new Error('a opção não veio em "Igual ao relatório de lá"');
          await espera(150); await page.locator('#gPp').scrollIntoViewIfNeeded(); await page.screenshot({ path: OUT + 'admin-config-partes-clube.png' });
          await page.click('#gPp [data-v="horas"]'); await page.click('#gOk'); await toast(/Configurações salvas/);
          const cf = (await q('select clube_partes_por p, clube_horas_por h, clube_valor_por v from ag_config where barbearia_id=$1', [BARBEARIA]))[0];
          if (cf.p !== 'horas' || cf.h !== 'padrao' || cf.v !== 'vencimento') throw new Error('não gravou "horas" (ou mexeu nas outras escolhas do clube): ' + JSON.stringify(cf));
          r = await rel();
          if (/Neste período há/.test(r.txt)) throw new Error('pelas horas não devia falar do relatório de lá: ' + r.txt);
          if (!/R\$\s*300,00/.test(r.f1 || '') || !/R\$\s*600,00/.test(r.f2 || '')) throw new Error('fatias (horas): ' + JSON.stringify(r));
          // e de volta para o relatório de lá
          await page.goto(HOST + '#config'); await page.waitForSelector('#gPp');
          if (!(await page.$('#gPp [data-v="horas"].on'))) throw new Error('a opção não ficou em "Pelas horas do painel"');
          await page.click('#gPp [data-v="relatorio"]'); await page.click('#gOk'); await toast(/Configurações salvas/);
          if ((await q('select clube_partes_por p from ag_config where barbearia_id=$1', [BARBEARIA]))[0].p !== 'relatorio') throw new Error('não voltou para "relatorio"');
        } finally { await limpar(); }
      });
      await passo('promoções: criar "segunda a quarta" com Corte a R$ 30; ligar e desligar', async () => {
        await page.goto(HOST + '#promocoes'); await page.waitForSelector('#pmNova');
        await page.click('#pmNova'); await page.waitForSelector('.ov #pOk');
        if (await page.inputValue('.ov #pN') !== 'Promoção de segunda a quarta') throw new Error('nome: ' + await page.inputValue('.ov #pN'));
        const dias = await page.$$eval('.ov #pD .pill.on', els => els.map(e => e.textContent).join(',')); if (dias !== 'Seg,Ter,Qua') throw new Error('dias: ' + dias);
        await page.click('.ov #pOk'); if (!/Marque pelo menos um serviço/.test(await page.textContent('.ov #pE'))) throw new Error('salvou sem serviço: ' + await page.textContent('.ov #pE'));
        await page.check(`.ov [data-sc="${CORTE}"]`);
        if (await page.inputValue(`.ov [data-sp="${CORTE}"]`) !== '32,00') throw new Error('sugestão: ' + await page.inputValue(`.ov [data-sp="${CORTE}"]`));
        await page.fill(`.ov [data-sp="${CORTE}"]`, '45'); await page.click('.ov #pOk');
        if (!/menor que R\$\s*40,00/.test(await page.textContent('.ov #pE'))) throw new Error('aceitou preço maior: ' + await page.textContent('.ov #pE'));
        await page.fill(`.ov [data-sp="${CORTE}"]`, '30');
        if (!/−25%/.test(await page.textContent(`.ov [data-pc="${CORTE}"]`))) throw new Error('sem o −25%');
        await page.click('.ov #pOk'); await toast(/Promoção salva\. Já vale no site e no painel/); await semModal();
        await page.waitForSelector('#main .pmit');
        const t = await page.textContent('#main .pmit');
        if (!/Ligada/.test(t) || !/Corte de cabelo\s*R\$\s*40,00\s*R\$\s*30,00\s*−25%/.test(t) || !/Seg, Ter, Qua · todos os profissionais/.test(t)) throw new Error('lista: ' + t);
        const r = await q("select ativo, array_to_string(dias, ',') d, cardinality(barbeiros) nb, (precos->>$1)::numeric::text p from ag_promocoes", [CORTE]);
        if (r.length !== 1 || !r[0].ativo || r[0].d !== '1,2,3' || r[0].nb !== 0 || r[0].p !== '30.00') throw new Error(JSON.stringify(r));
        await page.click('#main [data-tg]'); await toast(/Promoção desligada/); await page.waitForSelector('#main .pmit .tag.cin');
        await page.click('#main [data-tg]'); await toast(/Promoção ligada/); await page.waitForSelector('#main .pmit .tag.grn');
      });
      await passo('promoções: no agendamento o Corte sai R$ 30,00 na quarta e R$ 40,00 na quinta', async () => {
        await page.goto(HOST + '#agenda'); await page.waitForSelector('#agCols .colb');
        await page.click('#fabAg'); await page.waitForSelector('.ov #fServs');
        await page.selectOption('#fBarb', CAIQUE); await setData('#fData', DIA3); await page.fill('#fHora', '11:00');
        const linha = () => page.$eval(`#fServs input[data-s="${CORTE}"]`, e => e.closest('label').textContent);
        await page.waitForFunction(c => /promoção/.test(document.querySelector(`#fServs input[data-s="${c}"]`).closest('label').textContent), CORTE);
        let t = await linha(); if (!/R\$\s*40,00\s*R\$\s*30,00/.test(t)) throw new Error('quarta: ' + t);
        await page.check(`#fServs input[data-s="${CORTE}"]`);
        if (!/30,00/.test(await page.textContent('#fTot'))) throw new Error('total na quarta: ' + await page.textContent('#fTot'));
        await setData('#fData', maisDias(DIA3, 1));
        await page.waitForFunction(c => !/promoção/.test(document.querySelector(`#fServs input[data-s="${c}"]`).closest('label').textContent), CORTE);
        t = await linha(); if (/30,00/.test(t) || !/40,00/.test(t)) throw new Error('quinta: ' + t);
        if (!/40,00/.test(await page.textContent('#fTot'))) throw new Error('total na quinta: ' + await page.textContent('#fTot'));
        await setData('#fData', DIA3); await page.waitForFunction(() => /30,00/.test(document.querySelector('#fTot').textContent));
        await page.fill('#fTel', '35999990910'); await page.fill('#fNome', 'Cliente Promo');
        await page.click('#fOk'); await toast(/Agendado/); await semModal();
        const r = await q("select i.preco::text p from ag_agendamento_servicos i join ag_agendamentos a on a.id = i.agendamento_id where a.cliente_chave = ag_chave('35999990910')");
        if (r.length !== 1 || r[0].p !== '30.00') throw new Error(JSON.stringify(r));
      });
      await passo('promoções: apagar a promoção (o horário marcado continua com R$ 30)', async () => {
        await page.goto(HOST + '#promocoes'); await page.waitForSelector('#main .pmit');
        await page.click('#main .pmit .mn'); await page.waitForSelector('.ov #pX');
        await page.click('.ov #pX'); await confirma(0); await toast(/Promoção apagada/); await page.waitForSelector('#pmNova');
        if ((await q('select count(*)::int n from ag_promocoes'))[0].n !== 0) throw new Error('a promoção ficou');
        const r = await q("select i.preco::text p from ag_agendamento_servicos i join ag_agendamentos a on a.id = i.agendamento_id where a.cliente_chave = ag_chave('35999990910')");
        if (r[0].p !== '30.00') throw new Error('o preço do horário mudou: ' + r[0].p);
      });
      await passo('clube: "Telefones do plano" com nome; o telefone a mais é reconhecido pelo plano do titular', async () => {
        await page.goto(HOST + '#clube'); await page.waitForSelector('#cbTabs [data-a="contratos"]'); await page.click('#cbTabs [data-a="contratos"]'); await page.waitForSelector('#aL .list');
        await page.click(`#aL [data-a="${NOVO}"]`); await page.waitForFunction(() => { const h = document.querySelector('#fichaBox .fh h2'); return h && h.textContent === 'Assinante Novo'; });
        if (!/Outros telefones/.test(await page.textContent('#fichaBox'))) throw new Error('sem "Outros telefones" no contrato');
        await page.click('#fFo'); await page.waitForSelector('.ov #foOk');
        await page.fill('.ov #foL [data-n="0"]', 'Pedro (filho)'); await page.fill('.ov #foL [data-t="0"]', '35999990802');
        await page.click('.ov #foAdd'); await page.fill('.ov #foL [data-n="1"]', 'Repetido'); await page.fill('.ov #foL [data-t="1"]', '35999990050');
        await page.click('.ov #foOk'); await page.waitForFunction(() => /Telefone repetido/.test(document.querySelector('.ov #foE').textContent));
        if (!/Número: \(35\) 99999-0050\.$/.test(await page.textContent('.ov #foE'))) throw new Error('aviso: ' + await page.textContent('.ov #foE'));
        await page.click('.ov #foL [data-x="1"]'); await page.click('.ov #foOk'); await toast(/Telefones salvos \(1\)/); await semModal();
        const f = await q("select nome, telefone_chave = ag_chave('35999990802') ok from ag_assinante_fones"); if (f.length !== 1 || f[0].nome !== 'Pedro (filho)' || !f[0].ok) throw new Error(JSON.stringify(f));
        await page.waitForFunction(() => /Pedro \(filho\)/.test(document.querySelector('#fichaBox').textContent));
        const rec = await m.rpc('ag_reconhecer', { p_barbearia: BARBEARIA, p_telefone: '35999990802' });
        if (!rec || !rec.assinante || rec.nome !== 'Pedro') throw new Error(JSON.stringify(rec).slice(0, 200));   // o site cumprimenta pelo primeiro nome
        await page.click('#fFo'); await page.waitForSelector('.ov #foL [data-x="0"]'); await page.click('.ov #foL [data-x="0"]'); await page.click('.ov #foOk'); await toast(/só com o titular/); await semModal();
        if ((await q('select count(*)::int n from ag_assinante_fones'))[0].n !== 0) throw new Error('o telefone ficou');
      });
      await passo('menu: 3 telas à vista, o resto em "Mais"; cada tela aparece uma vez só', async () => {
        await irDia(DIA2);
        const v = await page.evaluate(() => { document.querySelector('#menu').classList.remove('tudo');
          const vis = s => [...document.querySelectorAll(s)].filter(e => e.getClientRects().length).map(e => e.dataset.r);
          const antes = vis('#nav a[data-r]'); document.querySelector('#navMais').click(); const dep = vis('#nav a[data-r]'); return { antes, dep, todos: ROTAS.filter(r => r.id && rotaOk(r.id)).length }; });
        if (v.antes.join() !== 'agenda,caixa,clube') throw new Error('à vista: ' + v.antes);
        if (v.dep.length !== v.todos || new Set(v.dep).size !== v.dep.length) throw new Error('em Mais: ' + v.dep);
      });
      await passo('agenda: resumo do dia (agenda cheia, próximo e recebido) e tocar na situação destaca só ela', async () => {
        await irDia(DIA2); await page.waitForSelector('#dia3 .dcard');
        const t = (await page.textContent('#dia3')).replace(/\s+/g, ' '); if (!/\d+%agenda cheia\d+ de \d+finalizadas/.test(t) || !/Próximo cliente/.test(t) || !/Entrou no dia/.test(t)) throw new Error(t);
        // conta de novo, por fora: 2 horas de trabalho, 30 min bloqueados e 45 marcados = 50%
        const pc = await page.evaluate(() => { const b = barbAtivos()[0], g = D.barbeiros; const so = [{ ...b, horarios: [{ dow: 3, inicio: '09:00', fim: '11:00' }] }]; D.barbeiros = so;
          try { return cheioDoDia({ dow: 3, vagas: [], bloqueios: [{ barbeiro_id: b.id, inicio: '10:30', fim: '11:00' }], agendamentos: [{ barbeiro_id: b.id, status: 'confirmado', inicio: '09:00', fim: '09:45' }] }); } finally { D.barbeiros = g; } });
        if (pc !== 50) throw new Error('agenda cheia: ' + pc);
        await page.click('#resumo [data-fil="b"]'); if (await page.$eval('#resumo [data-fil="b"]', e => e.getAttribute('aria-pressed')) !== 'true' || !(await page.$('#agCols.fil-b'))) throw new Error('não destacou');
        await page.click('#resumo [data-fil="b"]'); if (await page.$('#agCols.fil-b')) throw new Error('não voltou ao normal');
      });
      await passo('tema: "Tema claro" no topo deixa o painel claro, continua depois de recarregar e volta ao escuro', async () => {
        await irDia(DIA2);
        if (!/Tema claro/.test(await page.textContent('#lnkTema'))) throw new Error('botão: ' + await page.textContent('#lnkTema'));
        await page.click('#lnkTema'); await page.waitForFunction(() => document.documentElement.classList.contains('claro'));
        if (await page.evaluate(() => localStorage.getItem('ag_tema')) !== 'claro') throw new Error('não guardou a escolha');
        const lum = s => { const v = (s.match(/[\d.]+/g) || []).map(Number); return 0.299 * v[0] + 0.587 * v[1] + 0.114 * v[2]; };
        const col = await page.$eval('#agCols .colb', e => getComputedStyle(e).backgroundColor); if (!(lum(col) > 200)) throw new Error('coluna não ficou clara: ' + col);
        const txt = await page.$eval('#agCols .colh .cn', e => getComputedStyle(e).color); if (!(lum(txt) < 80)) throw new Error('texto não ficou escuro: ' + txt);
        await page.waitForFunction(() => { const v = getComputedStyle(document.querySelector('#menu #nav a:not(.on)')).color.match(/[\d.]+/g).map(Number); return 0.299 * v[0] + 0.587 * v[1] + 0.114 * v[2] < 110; }, null, { timeout: 3000 }).catch(() => { throw new Error('o menu não acompanhou o tema claro'); });
        await espera(300); await page.screenshot({ path: OUT + 'admin-agenda-claro.png' });
        await page.reload(); await page.waitForSelector('#agCols .colb');
        if (!(await page.evaluate(() => document.documentElement.classList.contains('claro')))) throw new Error('voltou ao escuro depois de recarregar');
        if (!/Tema escuro/.test(await page.textContent('#lnkTema'))) throw new Error('o botão não mudou: ' + await page.textContent('#lnkTema'));
        await page.click('#lnkTema'); await page.waitForFunction(() => !document.documentElement.classList.contains('claro'));
        if (await page.evaluate(() => localStorage.getItem('ag_tema')) !== 'escuro') throw new Error('não guardou o escuro');
      });
      await page.screenshot({ path: OUT+'admin-config.png', fullPage: false });
      await page.goto(HOST + '#agenda'); await page.waitForSelector('#agCols .colb'); await setData('#dPick', DIA); await page.waitForSelector('.ev'); await espera(300);
      await page.screenshot({ path: OUT+'admin-agenda-desktop.png' });
    } else {
      await passo('celular: menu abre e navega', async () => {
        await page.click('#tabs [data-t="mais"]'); await page.waitForSelector('#menu.on'); await page.click('#nav a[data-r="clientes"]');
        await page.waitForSelector('#cL'); if (await page.$('#menu.on')) throw new Error('menu não fechou');
      });
      await passo('celular: agenda com um profissional por vez', async () => {
        await page.click('#tabs [data-t="agenda"]'); await page.waitForSelector('#chips .chipb.on');
        await setData('#dPick', DIA); await page.waitForSelector('#agCols .colb');
        const n = await page.$$eval('#agCols .colb', e => e.length); if (n !== 1) throw new Error('colunas=' + n);
        await page.click(`#chips [data-b="${DAVI}"]`); await page.waitForSelector('.ev'); await espera(300);
        await page.screenshot({ path: OUT+'admin-agenda-celular.png' });
        await page.click('.ev.conf'); await page.waitForSelector('.ov .sheet'); await espera(250);
        const det = await page.textContent('.ov .sheet'); if (/undefined/.test(det) || !det.includes(DIA_BR)) throw new Error('data errada no detalhe');
        await page.screenshot({ path: OUT+'admin-detalhe-celular.png' });
        await page.click('.ov [data-x]');
      });
      await passo('celular: arrastar na mesma coluna mostra para onde vai (sem tapar o destino)', async () => {
        await semModal();
        // um agendamento do Davi com um horário livre perto (2 a 5 linhas acima ou abaixo), pra não precisar rolar
        const par = await page.evaluate((b) => {
          const linhas = [...document.querySelectorAll('#agCols .ev.conf[data-ag], #agCols .slot[data-livre]')].map(e => ({ e, top: e.getBoundingClientRect().top + scrollY }));
          const perto = (ev, l) => l.e.matches(`.slot[data-livre][data-b="${b}"]`) && Math.abs(l.top - ev.top) >= 100 && Math.abs(l.top - ev.top) <= 260;
          for (const ev of linhas.filter(l => l.e.matches('.ev.conf'))) {
            const s = linhas.find(l => perto(ev, l) && l.top > ev.top) || linhas.find(l => perto(ev, l));
            if (s) return { ag: ev.e.dataset.ag, hora: s.e.dataset.livre, top: s.top };
          }
          return { erro: linhas.map(l => (l.e.dataset.livre || 'ev') + '@' + Math.round(l.top)).join(' ') };
        }, DAVI);
        if (!par || par.erro) throw new Error('não achei agendamento com horário livre perto: ' + (par && par.erro));
        const antes = (await q("select cliente_nome n, to_char(inicio,'HH24:MI') h, barbeiro_id b from ag_agendamentos where id=$1", [par.ag]))[0];
        await page.evaluate((t) => window.scrollTo(0, t - 420), par.top); await espera(150); // destino no meio da tela, longe das bordas que rolam sozinhas
        const ev = await page.$(`#agCols .ev.conf[data-ag="${par.ag}"]`); const a = await ev.boundingBox();
        const x0 = a.x + a.width / 2, y0 = a.y + a.height / 2;
        const cdp = await ctx.newCDPSession(page);
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x0, y: y0 }] });
        await espera(650);
        if (!(await page.$('.drag-pill'))) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); throw new Error('segurar não começou o arraste'); }
        const alvo = await (await page.$(`#agCols .slot[data-livre="${par.hora}"][data-b="${DAVI}"]:not(.tmp)`)).boundingBox();
        const x1 = alvo.x + alvo.width / 2, y1 = alvo.y + alvo.height / 2;
        for (let i = 1; i <= 8; i++){ await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x0 + (x1 - x0) * i / 8, y: y0 + (y1 - y0) * i / 8 }] }); await espera(30); }
        await espera(80);
        const e = await page.evaluate(([x, y]) => {
          const g = document.querySelector('.drag-pill').getBoundingClientRect(), d = document.querySelector('#agCols .slot.drop');
          const r = d ? d.getBoundingClientRect() : null, cruza = (A, B) => A.left < B.right && B.left < A.right && A.top < B.bottom && B.top < A.bottom;
          return { txt: document.querySelector('.drag-pill').textContent.replace(/\s+/g, ' '), alvo: d ? d.dataset.livre : null, lv: d ? d.textContent.replace(/\s+/g, ' ') : '',
            dedo: x >= g.left && x <= g.right && y >= g.top && y <= g.bottom, tapa: r ? cruza(g, r) : true, acima: g.bottom < y, faixa: document.querySelectorAll('#agCols .slot.drop-span').length };
        }, [x1, y1]);
        const ok = e.alvo === par.hora && /Solte aqui · até \d\d:\d\d/.test(e.lv) && e.txt.includes(antes.n) && !e.txt.includes('→') &&
          e.txt.includes(par.hora + ' – ') && !e.dedo && !e.tapa && e.acima;
        if (!ok) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); throw new Error('destino no celular: ' + JSON.stringify(e)); }
        await page.screenshot({ path: OUT + 'admin-arrastar-celular-coluna.png' });
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        await page.waitForSelector('.ov .sheet'); const t = (await page.textContent('.ov .sheet')).replace(/\s+/g, ' ');
        if (!t.includes('Mover ' + antes.n + ' para as ' + par.hora)) throw new Error('confirmação: ' + t);
        await confirma(1); await semModal(); // "Voltar": não move
        const depois = (await q("select to_char(inicio,'HH24:MI') h, barbeiro_id b from ag_agendamentos where id=$1", [par.ag]))[0];
        if (depois.h !== antes.h || depois.b !== antes.b) throw new Error('moveu mesmo com Voltar: ' + JSON.stringify(depois));
        if (await page.$('.drag-pill, .slot.drop, .slot.drop-span, .slot.tmp')) throw new Error('sobrou marca do arraste na tela');
      });
      await passo('celular: segurar e arrastar até a foto do Caique muda o profissional', async () => {
        await semModal();
        const ag = (await q("select id from ag_agendamentos where cliente_nome='Encaixe Tarde'"))[0].id;
        const ev = await page.waitForSelector(`#agCols .ev.conf[data-ag="${ag}"]`); await ev.scrollIntoViewIfNeeded();
        const cdp = await ctx.newCDPSession(page);
        const a = await ev.boundingBox(); const x0 = a.x + a.width / 2, y0 = a.y + a.height / 2;
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x0, y: y0 }] });
        await espera(650);
        if (!(await page.$('.drag-pill'))) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); throw new Error('segurar não começou o arraste'); }
        await page.evaluate(() => window.scrollTo(0, 0)); await espera(100);
        const c = await (await page.$(`#chips .chipb[data-b="${CAIQUE}"]`)).boundingBox(); const x1 = c.x + c.width / 2, y1 = c.y + c.height / 2;
        for (let i = 1; i <= 10; i++){ await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x0 + (x1 - x0) * i / 10, y: Math.max(y1, y0 + (y1 - y0) * i / 10) }] }); await espera(30); }
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x1, y: y1 }] }); await espera(80);
        const e = await page.evaluate(([x, y]) => { const g = document.querySelector('.drag-pill'); const r = g.getBoundingClientRect();
          return { txt: g.textContent.replace(/\s+/g, ' '), cobre: x >= r.left && x <= r.right && y >= r.top && y <= r.bottom, ambar: !!document.querySelector('#chips .chipb.drop.warn') }; }, [x1, y1]);
        if (!/Encaixe Tarde → Caique/.test(e.txt) || !/19:15 – \d\d:\d\d/.test(e.txt) || e.cobre || !e.ambar) {
          await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); throw new Error('etiqueta no celular: ' + JSON.stringify(e)); }
        await page.screenshot({ path: OUT + 'admin-arrastar-celular.png' });
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        await page.waitForSelector('.ov .sheet'); const t = await page.textContent('.ov .sheet');
        if (!/Mover Encaixe Tarde para Caique às 19:15/.test(t.replace(/\s+/g, ' '))) throw new Error('confirmação: ' + t);
        await confirma(0);
        await page.waitForFunction(() => /mesmo assim/.test(document.querySelector('.ov:last-of-type .sheet') ? document.querySelector('.ov:last-of-type .sheet').textContent : ''));
        await confirma(0); await toast(/Remarcado: Caique às 19:15/);
        const r = await q("select b.nome, to_char(a.inicio,'HH24:MI') h from ag_agendamentos a join ag_barbeiros b on b.id=a.barbeiro_id where a.id=$1", [ag]);
        if (r[0].nome !== 'Caique' || r[0].h !== '19:15') throw new Error(JSON.stringify(r[0]));
        if (await page.$('.drag-pill')) throw new Error('a etiqueta do arraste ficou na tela');
      });
      await passo('celular: clube com quadros deslizando e ficha', async () => {
        await semModal(); await page.evaluate(() => window.scrollTo(0, 0));
        await page.click('#tabs [data-t="clube"]'); await page.waitForSelector('#cbRes .cbl');
        const w = await page.evaluate(() => { const c = document.querySelector('#cbCar'); return [c.scrollWidth, c.clientWidth, document.documentElement.scrollWidth, innerWidth]; });
        if (!(w[0] > w[1])) throw new Error('os quadros não deslizam: ' + w);
        if (w[2] > w[3]) throw new Error('a página ficou mais larga que a tela: ' + w);
        await page.click('#cbDots [data-i="3"]'); await page.waitForFunction(() => document.querySelector('#cbN').textContent === '4/4');
        await page.waitForSelector('#pnA svg'); await espera(300);
        await page.screenshot({ path: OUT + 'admin-clube-celular-panorama.png' });
        await page.click('#cbDots [data-i="0"]'); await page.waitForFunction(() => document.querySelector('#cbN').textContent === '1/4'); await espera(300);
        await page.screenshot({ path: OUT + 'admin-clube-celular.png' });
        await page.click('#cbTabs [data-a="contratos"]'); await page.waitForSelector('#aL .list');
        const nv = (await q("select ag_chave('35999990050') c"))[0].c;
        await page.click(`#aL [data-a="${nv}"]`); await page.waitForFunction(() => { const h = document.querySelector('#fichaBox .fh h2'); return h && h.textContent === 'Assinante Novo'; });
        await page.waitForSelector('#fT [data-c]'); await espera(250);
        const lg = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]); if (lg[0] > lg[1]) throw new Error('a ficha ficou mais larga que a tela: ' + lg);
        await page.screenshot({ path: OUT + 'admin-clube-celular-ficha.png', fullPage: true });
        await page.click('#fVolta'); await page.waitForSelector('#cbTabs');
        await page.click('#cbTabs [data-a="msgs"]'); await page.waitForSelector('#cmBox .cmsg[data-t="clube_recusa"]'); await espera(250);
        const lm = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]); if (lm[0] > lm[1]) throw new Error('Clube › Mensagens ficou mais larga que a tela: ' + lm);
        await page.screenshot({ path: OUT + 'admin-clube-mensagens-celular.png', fullPage: true });
        await page.click('#cbTabs [data-a="cobrancas"]'); await page.waitForSelector('#cbC .list, #cbC .empty');
      });
      await passo('celular: horário livre abre o agendamento com "Bloquear horário"; vaga com vários horários e setas dos serviços cabem na tela', async () => {
        await page.goto(HOST + '#agenda'); await page.waitForSelector('#chips .chipb.on'); await setData('#dPick', DIA);
        await page.click(`#chips [data-b="${DAVI}"]`); await page.waitForSelector(`#agCols .slot[data-b="${DAVI}"][data-livre]`);
        const dentro = async sel => page.$$eval(sel, es => es.length > 0 && es.every(e => { const r = e.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth + 1; }));
        const h = await page.$eval(`#agCols .slot[data-b="${DAVI}"][data-livre]`, e => e.dataset.livre);
        await page.click(`#agCols .slot[data-b="${DAVI}"][data-livre="${h}"]`); await page.waitForSelector('.ov #fTel'); await espera(250);
        if (!(await dentro('.ov .fslot, .ov #fBloq'))) throw new Error('a faixa "Não é agendamento?" saiu da tela');
        await page.screenshot({ path: OUT + 'admin-livre-agendar-celular.png' });
        await page.click('.ov #fBloq'); await page.waitForSelector('.ov #aBq'); await espera(250);
        if (!(await dentro('.ov #aMais, .ov #aVolta'))) throw new Error('botões do bloqueio fora da tela');
        await page.screenshot({ path: OUT + 'admin-livre-bloquear-celular.png' });
        await page.keyboard.press('Escape'); await semModal();
        const v0 = (await q('select count(*)::int n from ag_vagas'))[0].n;
        await page.click(`#agCols .vgadd[data-vgb="${DAVI}"]`); await page.click('#vgDig'); await page.waitForSelector('.ov #vMais');
        await page.click('.ov #vMais'); await page.click('.ov #vMais'); await espera(250);
        if ((await page.$$('.ov #vHs .vgrow')).length !== 3 || !(await dentro('.ov #vHs .vgrow'))) throw new Error('linhas de horário fora da tela');
        await page.screenshot({ path: OUT + 'admin-vaga-varios-celular.png' });
        await page.keyboard.press('Escape'); await semModal();
        if ((await q('select count(*)::int n from ag_vagas'))[0].n !== v0) throw new Error('criou vaga sem querer');
        await page.goto(HOST + '#servicos'); await page.waitForSelector('#svOrd'); await page.click('#svOrd'); await page.waitForSelector('#main [data-dn]'); await espera(200);
        if (!(await dentro('#main .svar, #svOrd'))) throw new Error('setas fora da tela');
        await page.screenshot({ path: OUT + 'admin-servicos-ordem-celular.png' });
        await page.click('#svOrd'); await page.waitForFunction(() => !document.querySelector('#main [data-dn]'));
      });
      await passo('celular: comanda com observação e botões de editar cabem na tela', async () => {
        await page.goto(HOST + '#agenda'); await page.waitForSelector('#chips .chipb.on'); await setData('#dPick', SEXTA);
        await page.click(`#chips [data-b="${CAIQUE}"]`);
        const ev = await page.waitForSelector('#agCols .ev:has-text("Comanda Renomeada")');
        if (!(await ev.$('.obsi'))) throw new Error('sem o ícone da observação');
        await ev.evaluate(e => e.scrollIntoView({ block: 'center', behavior: 'instant' })); await espera(150);
        await page.screenshot({ path: OUT + 'admin-agenda-obs-celular.png' });
        await ev.click(); await page.waitForSelector('.ov #agObs'); await page.waitForSelector('.ov [data-a="cli"]'); await page.waitForSelector('.ov [data-a="srv"]');
        const lg = await page.evaluate(() => { const s = document.querySelector('.ov .sb'); return [s.scrollWidth, s.clientWidth]; }); if (lg[0] > lg[1] + 1) throw new Error('comanda mais larga que a tela: ' + lg);
        await espera(250); await page.screenshot({ path: OUT + 'admin-comanda-celular.png' });
        await page.click('.ov [data-x]'); await semModal();
      });
      await passo('celular: sino de avisos no topo', async () => {
        if (!(await page.isVisible('#btnNotif'))) throw new Error('sino escondido');
        await page.click('#btnNotif'); await page.waitForSelector('#ntLista'); await page.click('.ov [data-x]'); await semModal();
      });
      await passo('celular: tela do WhatsApp cabe na tela', async () => {
        await page.goto(HOST + '#whatsapp'); await page.waitForSelector('#waBody .wast');
        for (const k of ['inicio', 'enviadas', 'respostas', 'textos', 'ajustes']){
          await page.click('#waTabs [data-k="' + k + '"]'); await espera(150);
          const lg = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]); if (lg[0] > lg[1]) throw new Error(k + ' ficou mais larga que a tela: ' + lg);
        }
        await page.click('#waTabs [data-k="inicio"]'); await espera(200); await page.screenshot({ path: OUT + 'admin-wa-celular.png', fullPage: true });
      });
      await passo('celular: sair volta para o login', async () => {
        await page.goto(HOST + '#config'); await page.click('#gSair'); await page.waitForSelector('#login:not([hidden])');
      });
    }
    await ctx.close();
  }
  // ===== acesso da equipe (018): o dono cria, o barbeiro entra e vê só o que pode =====
  if (!process.env.SO_PUSH) {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: +(process.env.DPR || 1) });
    page = await ctx.newPage(); page.setDefaultTimeout(8000);
    page.on('pageerror', e => erros.push('equipe pageerror: ' + e.message));
    page.on('console', c => { if (c.type() === 'error') erros.push('equipe console: ' + c.text()); });
    page.on('dialog', d => d.dismiss());
    await m.rotear(page); await m.servir(page, HOST, ARQ);
    await page.goto(HOST);
    await passo('equipe: dono libera o acesso do Davi na ficha (aba Acesso) e o WhatsApp vira o usuário', async () => {
      await page.fill('#pin', PIN); await page.click('#btnEntrar'); await page.waitForSelector('#app:not([hidden]) .dbar');
      const menu = await page.$$eval('#nav a[data-r]', els => els.map(e => e.dataset.r));
      if (menu.includes('equipe') || !menu.includes('profissionais')) throw new Error('menu do dono: ' + menu.join(','));
      await page.goto(HOST + '#profissionais'); await page.waitForSelector('#pfCp');
      if (!/Sem acesso ao painel/.test(await page.textContent(`#pfL [data-b="${DAVI}"]`))) throw new Error('o Davi deveria estar sem acesso');
      await page.click(`#pfL [data-b="${DAVI}"]`); await page.click('#pfTabs [data-a="ac"]'); await page.check('#pfAc');
      const marcadas = await page.$$eval('#pfAcB [data-p]', els => els.filter(e => e.checked).map(e => e.dataset.p).sort().join(','));
      if (marcadas !== 'agendar,bloquear,faturamento,finalizar,remarcar') throw new Error('permissões padrão: ' + marcadas);
      if (!/Coloque o WhatsApp em Dados/.test(await page.textContent('#pfUsu'))) throw new Error('usuário sem WhatsApp: ' + await page.textContent('#pfUsu'));
      await page.fill('#pfS', 'tesoura1'); await page.click('#pfOk');
      await page.waitForFunction(() => /coloque o WhatsApp \(ele é o usuário\)/.test(document.querySelector('#pfE').textContent));
      if (!(await page.isVisible('#bT'))) throw new Error('não voltou para a aba Dados');
      await page.fill('#bT', '35999990120'); await page.click('#pfTabs [data-a="ac"]');
      if (!/99999-0120/.test(await page.textContent('#pfUsu'))) throw new Error('usuário: ' + await page.textContent('#pfUsu'));
      await page.click('#pfOk'); await toast(/Profissional salvo\. Passe o WhatsApp e a senha para Davi/);
      await page.waitForSelector(`#pfL [data-b="${DAVI}"]`);
      if (!/Acessa o painel/.test(await page.textContent(`#pfL [data-b="${DAVI}"]`))) throw new Error('a lista não mostra o acesso');
      const u = await q("select u.login, u.ativo, (select ag_chave('35999990120')) ch from ag_usuarios u where u.barbeiro_id = $1", [DAVI]);
      if (u.length !== 1 || u[0].login !== u[0].ch || !u[0].ativo) throw new Error(JSON.stringify(u));
    });
    await passo('equipe: Davi entra com o WhatsApp pela aba Equipe e o menu mostra só o que ele pode', async () => {
      await page.goto(HOST + '#config'); await page.click('#gSair'); await page.waitForSelector('#login:not([hidden])');
      await page.evaluate(() => localStorage.setItem('demoi_push_dica', '1'));   // o convite das notificações é testado no bloco das notificações
      await page.click('#lQuem [data-q="equipe"]'); await page.waitForSelector('#lUsu', { state: 'visible' });
      if (!/WhatsApp/.test(await page.textContent('label[for="lUsu"]'))) throw new Error('o campo não pede o WhatsApp');
      await page.fill('#lUsu', '35999990120');
      if ((await page.inputValue('#lUsu')) !== '(35) 99999-0120') throw new Error('máscara: ' + await page.inputValue('#lUsu'));
      await page.fill('#pin', 'errada99'); await page.click('#btnEntrar');
      await page.waitForFunction(() => /WhatsApp ou senha incorretos/.test(document.querySelector('#loginErr').textContent));
      await page.fill('#pin', 'tesoura1'); await page.click('#btnEntrar');
      await page.waitForSelector('#app:not([hidden]) .dbar');
      const tok = await page.evaluate(() => localStorage.getItem('demoi_adm_pin'));
      if (!/^S1\./.test(tok)) throw new Error('não guardou o código da sessão');
      const menu = await page.$$eval('#nav a[data-r]', els => els.map(e => e.dataset.r));
      if (menu.join(',') !== 'agenda,receber,relatorio,bloqueios,conta') throw new Error('menu: ' + menu.join(','));
    });
    await passo('equipe: a agenda do Davi mostra só a coluna dele, sem "Todos"', async () => {
      await setData('#dPick', DIA); await page.waitForSelector('#agCols .colb');
      await page.waitForFunction(d => typeof AG !== 'undefined' && AG.dia && AG.dia.data === d, DIA);
      const cols = await page.$$eval('#agCols .colb .cn', els => els.map(e => e.textContent.trim()));
      if (cols.join(',') !== 'Davi') throw new Error('colunas: ' + cols.join(','));
      if (await page.$('#chips [data-b="todos"]')) throw new Error('o botão Todos apareceu');
      const outros = await page.evaluate(d => AG.dia.agendamentos.filter(a => a.barbeiro_id !== d).length, DAVI);
      if (outros) throw new Error(outros + ' horários de outros profissionais chegaram ao painel');
      await page.screenshot({ path: OUT + 'admin-agenda-equipe.png' });
    });
    await passo('equipe: no topo da agenda, a comissão dele do dia (avulsos na hora, clube repartido pelas horas do mês), e não o valor das comandas', async () => {
      const cria = (dia, ini, fim, min, clube) => q(`with a as (insert into ag_agendamentos(barbearia_id, barbeiro_id, data, inicio, fim, duracao_min, cliente_nome, cliente_telefone, cliente_chave, status, origem, is_clube, total)
          values ($1, $2, $3, $4, $5, $6, 'Comissao Teste', '35999990777', ag_chave('35999990777'), 'concluido', 'painel', $7, case when $7 then 0 else 40 end) returning id)
        insert into ag_agendamento_servicos(agendamento_id, nome, duracao_min, preco, tipo, is_clube, valor_final, comissao_pct, comissao_valor)
          select id, case when $7 then 'Cabelo Clube' else 'Corte' end, $6, case when $7 then 0 else 40 end, 'principal', $7, case when $7 then 0 else 40 end, 50, case when $7 then 0 else 20 end from a`, [BARBEARIA, DAVI, dia, ini, fim, min, clube]);
      await cria('2014-03-05', '09:00', '10:00', 60, true); await cria('2014-03-05', '10:00', '10:30', 30, false); await cria('2014-03-12', '09:00', '12:00', 180, true);
      await q("insert into ag_clube_receb(barbearia_id, data, valor, assinante_chave, forma_nome) values ($1, '2014-03-20', 200, ag_chave('35999990777'), 'Pix')", [BARBEARIA]);
      const ver = async d => { await page.evaluate(x => { AG.data = x; carregarDia(); }, d); await page.waitForFunction(x => AG.com && AG.com[x] && AG.dia && AG.dia.data === x && !/calculando/.test(document.querySelector('#dCom').textContent), d);
        return page.evaluate(x => ({ c: AG.com[x], t: document.querySelector('#dia3').textContent }), d); };
      const a = await ver('2014-03-05'), b = await ver('2014-03-12'), c = await ver('2014-03-06');
      await espera(200); await ver('2014-03-05'); await page.screenshot({ path: OUT + 'admin-comissao-equipe.png' });
      await page.setViewportSize({ width: 390, height: 844 }); await espera(300); await page.screenshot({ path: OUT + 'admin-comissao-equipe-cel.png' }); await page.setViewportSize({ width: 1280, height: 900 });
      // 200 do clube, só ele atendeu, 50%: 100 no mês, 1h de 4h num dia e 3h de 4h no outro
      if (a.c.sp !== 20 || a.c.clube !== 25 || b.c.sp !== 0 || b.c.clube !== 75 || c.c.sp !== 0 || c.c.clube !== 0) throw new Error(JSON.stringify([a.c, b.c, c.c]));
      if (!/Comissão do dia\s*R\$\s*45,00/.test(a.t.replace(/\u00a0/g, ' ')) || /Entrou/.test(a.t)) throw new Error(a.t);
      await q("delete from ag_clube_receb where data = '2014-03-20'"); await q("delete from ag_agendamentos where cliente_nome = 'Comissao Teste'");
    });
    await passo('equipe: Davi não abre Configurações nem Clube pelo endereço', async () => {
      for (const r of ['config', 'clube', 'equipe', 'profissionais', 'appcli']){
        await page.goto(HOST + '#' + r); await espera(250);
        if ((await page.evaluate(() => document.body.dataset.rota)) !== 'agenda') throw new Error('abriu ' + r);
      }
    });
    await passo('equipe: relatório do Davi mostra só o faturamento dele', async () => {
      await page.goto(HOST + '#relatorio'); await page.waitForSelector('#rC .kpis, #rC .empty');
      if (await page.$('#rCl')) throw new Error('o campo do valor do clube apareceu');
      const t = await page.textContent('#rC'); if (/Fica pra casa|Faturamento bruto|Formas de pagamento/.test(t)) throw new Error('mostrou números da casa');
      await espera(400); if (await page.$('#rImp [data-im]')) throw new Error('mostrou o histórico do Agenda Serviço');
    });
    await passo('equipe: Minha conta troca a senha', async () => {
      await page.goto(HOST + '#conta'); await page.waitForSelector('#cOk');
      await page.fill('#cA', 'errada'); await page.fill('#cN', 'navalha2'); await page.click('#cOk');
      await page.waitForFunction(() => /não confere/.test(document.querySelector('#cE').textContent));
      await page.fill('#cA', 'tesoura1'); await page.click('#cOk'); await toast(/Senha trocada/);
      await page.screenshot({ path: OUT + 'admin-conta-equipe.png' });
    });
    await passo('equipe: sair encerra a sessão no servidor', async () => {
      const tok = await page.evaluate(() => localStorage.getItem('demoi_adm_pin'));
      await page.click('#cSair'); await page.waitForSelector('#login:not([hidden])');
      let n = 1; for (let i = 0; i < 20 && n; i++){ await espera(150); n = (await q("select count(*)::int n from ag_sessoes where token_hash = encode(extensions.digest($1,'sha256'),'hex')", [tok]))[0].n; }
      if (n) throw new Error('a sessão continuou valendo');
    });
    await passo('equipe: dono desliga o acesso do Davi na ficha; acesso de recepção é criado e removido', async () => {
      await page.click('#lQuem [data-q="dono"]'); await page.fill('#pin', PIN); await page.click('#btnEntrar');
      await page.waitForSelector('#app:not([hidden]) .dbar');
      const menu = await page.$$eval('#nav a[data-r]', els => els.map(e => e.dataset.r));
      if (menu.includes('equipe') || menu.includes('conta')) throw new Error('menu do dono: ' + menu.join(','));
      await page.goto(HOST + '#profissionais'); await page.waitForSelector(`#pfL [data-b="${DAVI}"]`);
      await page.screenshot({ path: OUT + 'admin-equipe.png' });
      await page.click(`#pfL [data-b="${DAVI}"]`); await page.click('#pfTabs [data-a="ac"]'); await page.waitForSelector('#pfAc');
      if (!/Ainda não entrou|Último acesso/.test(await page.textContent('[data-pn="ac"]'))) throw new Error('a aba Acesso não mostra o último acesso');
      await espera(300); await page.screenshot({ path: OUT + 'admin-equipe-acesso.png' });
      await page.uncheck('#pfAc'); await page.click('#pfOk'); await toast(/Profissional salvo/);
      await page.waitForSelector(`#pfL [data-b="${DAVI}"]`);
      if (!/Acesso desligado/.test(await page.textContent(`#pfL [data-b="${DAVI}"]`))) throw new Error('a lista não mostra o acesso desligado');
      const u = await q('select ativo from ag_usuarios where barbeiro_id = $1', [DAVI]); if (u.length !== 1 || u[0].ativo) throw new Error(JSON.stringify(u));
      // acesso de quem não é profissional (recepção): entra com o WhatsApp
      await page.click('#pfOutro'); await page.waitForSelector('.ov #uN');
      await page.fill('.ov #uN', 'Recepção Teste'); await page.fill('.ov #uS', 'balcao12'); await page.click('.ov #uOk');
      await page.waitForFunction(() => /coloque o WhatsApp/.test(document.querySelector('.ov #uE').textContent));
      await page.fill('.ov #uW', '35999990120'); await page.click('.ov #uOk');
      await page.waitForFunction(() => /já é o usuário de outro acesso/.test(document.querySelector('.ov #uE').textContent));
      await page.fill('.ov #uW', '35999990121'); await page.click('.ov #uOk'); await toast(/Acesso criado/); await semModal();
      await page.waitForSelector('#pfOu [data-u]');
      if (!/Recepção Teste/.test(await page.textContent('#pfOu'))) throw new Error('outros acessos: ' + await page.textContent('#pfOu'));
      await page.click('#pfOu [data-u]'); await page.waitForSelector('.ov #uRm'); await espera(450);
      await page.click('.ov #uRm'); await confirma(0); await toast(/Acesso removido/);
      if ((await q("select count(*)::int n from ag_usuarios where nome = 'Recepção Teste'"))[0].n !== 0) throw new Error('o acesso da recepção continuou no banco');
      await q('delete from ag_usuarios where barbeiro_id = $1', [DAVI]);   // as notificações criam o acesso do Davi de novo
    });
    await ctx.close();
  }
  // ===== notificações no celular (021): ativar, escolher, testar, resumo, desativar, sair e abrir o aviso tocado =====
  {
    const cr = require('crypto');
    const chavePub = () => cr.generateKeyPairSync('ec', { namedCurve: 'prime256v1' }).publicKey.export({ format: 'der', type: 'spki' }).subarray(-65).toString('base64url');
    const VAPID = chavePub(), P256 = chavePub(), AUTH = cr.randomBytes(16).toString('base64url');
    await q('update ag_push_sistema set vapid_publica = $1 where id = 1', [VAPID]);
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: +(process.env.DPR || 1) });
    // navegador de mentira com notificações (o serviço de push de verdade não existe aqui)
    await ctx.addInitScript(({ P256, AUTH }) => {
      const st = { sub: null, reg: null, n: 0, unsubs: 0, msg: null };
      window.__push = st;
      const b64 = u8 => btoa(String.fromCharCode(...new Uint8Array(u8))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
      const buf = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)).buffer;
      const N = function(){ throw new Error('sem aviso do sistema neste teste'); };
      N.permission = 'default';
      function Sub(chave, endpoint){ this.endpoint = endpoint || 'https://fcm.googleapis.com/fcm/send/teste-painel-' + (++st.n); this.options = { applicationServerKey: chave }; }
      // como o navegador de verdade, a inscrição e a permissão continuam depois de recarregar a página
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
    }, { P256, AUTH });
    page = await ctx.newPage(); page.setDefaultTimeout(8000);
    page.on('pageerror', e => erros.push('push pageerror: ' + e.message));
    page.on('console', c => { if (c.type() === 'error') erros.push('push console: ' + c.text()); });
    page.on('dialog', d => d.dismiss());
    await m.rotear(page); await m.servir(page, HOST, ARQ);
    await page.goto(HOST);
    const insc = () => q('select i.id, i.usuario_id, u.nome, i.disp, i.aparelho, i.endpoint, i.p256dh, i.auth, i.tipos, i.ativo from ag_push_inscricoes i left join ag_usuarios u on u.id = i.usuario_id order by i.id');
    const aviso = async (tipo, titulo, data, barb) => (await q("insert into ag_notificacoes(barbearia_id, tipo, titulo, texto, barbeiro_id, data, data_fim, origem) values ($1, $2, $3, 'Teste Push · Davi', $4, $5, $5, 'site') returning id", [BARBEARIA, tipo, titulo, barb, data]))[0].id;
    const ate = async (fn, msg, arg) => { for (let i = 0; i < 40; i++){ if (await page.evaluate(fn, arg)) return; await espera(150); } throw new Error(msg); };
    await passo('notificações: Configurações mostra "Ativar neste aparelho" sem instalar nada antes', async () => {
      await page.fill('#pin', PIN); await page.click('#btnEntrar'); await page.waitForSelector('#app:not([hidden]) .dbar');
      await page.goto(HOST + '#config'); await page.waitForSelector('#cardPush #puOn');
      if (await page.evaluate(() => window.__push.reg)) throw new Error('instalou o receptor sem ninguém pedir');
    });
    await passo('notificações: ativar pede permissão, inscreve o aparelho e mostra "Ativo"', async () => {
      await page.click('#puOn'); await toast(/Notificações ligadas/);
      await page.waitForSelector('#cardPush [data-pt="novo"]');
      const st = await page.evaluate(() => ({ url: window.__push.url, scope: window.__push.scope, chave: window.__push.chave, on: localStorage.getItem('demoi_push_on') }));
      if (st.url !== '/sw.js' || st.scope !== '/') throw new Error('receptor: ' + JSON.stringify(st));
      if (st.chave !== VAPID) throw new Error('inscreveu com outra chave');
      if (st.on !== '1') throw new Error('não lembrou que está ligado');
      const r = await insc();
      if (r.length !== 1 || r[0].usuario_id !== null || !r[0].ativo || r[0].p256dh !== P256 || r[0].auth !== AUTH || !/^https:\/\/fcm\.googleapis\.com\//.test(r[0].endpoint)) throw new Error('banco: ' + JSON.stringify(r));
      if (r[0].tipos.join(',') !== 'novo,cancelado,remarcado,fila,bloqueio,pagamento,whatsapp,resumo,meta') throw new Error('tipos: ' + r[0].tipos);
      if (!/Chrome/.test(r[0].aparelho) || !r[0].disp) throw new Error('aparelho: ' + r[0].aparelho + ' / ' + r[0].disp);
      const t = await page.textContent('#cardPush'); if (!/Ativo neste aparelho/.test(t) || !/Este/.test(t) || !/Dono/.test(t)) throw new Error('cartão: ' + t.slice(0, 200));
    });
    await passo('notificações: desmarcar "Pagamentos online" e "Fila de espera" vale só para este aparelho', async () => {
      await page.uncheck('#cardPush [data-pt="pagamento"]'); await page.uncheck('#cardPush [data-pt="fila"]'); await toast(/Preferências salvas/);
      let t = ''; for (let i = 0; i < 20; i++){ t = (await insc())[0].tipos.join(','); if (!/fila/.test(t)) break; await espera(150); }
      if (t !== 'novo,cancelado,remarcado,bloqueio,whatsapp,resumo,meta') throw new Error('tipos: ' + t);
    });
    await passo('notificações: agendamento pelo site vai para a fila de envio deste aparelho (fila de espera não)', async () => {
      const antes = (await q('select count(*)::int n from net.pedidos'))[0].n;
      const n1 = await aviso('novo', 'Novo agendamento pelo site', DIA, DAVI), n2 = await aviso('fila', 'Fila de espera', DIA, null);
      const f = await q('select notificacao_id from ag_push_fila where notificacao_id = any($1::bigint[])', [[n1, n2]]);
      if (f.length !== 1 || +f[0].notificacao_id !== +n1) throw new Error('fila de envio: ' + JSON.stringify(f));
      if ((await q('select count(*)::int n from net.pedidos'))[0].n <= antes) throw new Error('não acordou a função de envio');
    });
    await passo('notificações: "Enviar teste" entra na fila do envio', async () => {
      await page.click('#puTeste'); await toast(/Teste enviado/);
      const f = await q("select titulo, status from ag_push_fila where tag = 'teste'");
      if (f.length !== 1 || f[0].status !== 'pendente' || !/Notificações ligadas/.test(f[0].titulo)) throw new Error('fila: ' + JSON.stringify(f));
    });
    await passo('notificações: resumo do dia às 21:30', async () => {
      await page.fill('#puRh', '21:30'); await page.click('#puRok'); await toast(/Resumo do dia salvo/);
      const c = await q("select resumo_ligado, to_char(resumo_hora, 'HH24:MI') h from ag_push_config");
      if (c.length !== 1 || c[0].h !== '21:30' || !c[0].resumo_ligado) throw new Error(JSON.stringify(c));
      await page.$eval('#cardPush', el => el.scrollIntoView({ block: 'center' })); await espera(200);
      await page.screenshot({ path: OUT + 'admin-notificacoes.png' });
    });
    await passo('notificações: tocar na notificação com o painel aberto leva ao dia do agendamento', async () => {
      const n = await aviso('novo', 'Novo agendamento pelo site', QUINTA, DAVI);
      await page.evaluate(id => window.__push.msg({ data: { tipo: 'aviso', id, url: '/?aviso=' + id } }), +n);
      await ate(d => document.body.dataset.rota === 'agenda' && typeof AG !== 'undefined' && AG.dia && AG.dia.data === d, 'não abriu a agenda do dia ' + QUINTA, QUINTA);
      await page.evaluate(() => window.__push.msg({ data: { tipo: 'aviso', id: null, url: '/#relatorio' } }));
      await ate(() => document.body.dataset.rota === 'relatorio', 'o resumo não abriu o relatório');
      await page.evaluate(() => window.__push.msg({ data: { tipo: 'aviso', id: null, url: '/#naoexiste' } })); await espera(300);
      if ((await page.evaluate(() => document.body.dataset.rota)) !== 'relatorio') throw new Error('foi para uma tela que não existe');
    });
    await passo('notificações: tocar com o painel fechado abre o painel no aviso e limpa o endereço', async () => {
      const n = await aviso('cancelado', 'Cancelamento', DIA, DAVI);
      await page.goto(HOST + '?aviso=' + n);
      await ate(d => document.body.dataset.rota === 'agenda' && typeof AG !== 'undefined' && AG.dia && AG.dia.data === d, 'não abriu a agenda do dia ' + DIA, DIA);
      if ((await page.evaluate(() => location.search)) !== '') throw new Error('o ?aviso= ficou no endereço');
    });
    await passo('notificações: Davi ativa em Minha conta e o dono vê o aparelho dele', async () => {
      const r = await m.rpc('ag_adm', { p_barbearia: BARBEARIA, p_pin: PIN, p_acao: 'usuario_salvar', p_dados: { nome: 'Davi', login: 'davi.push', senha: 'tesoura1', barbeiro_id: DAVI, ativo: true, perms: { agendar: true, remarcar: true, bloquear: true, finalizar: true, faturamento: true } } });
      if (!r || !r.ok) throw new Error('não criou o acesso: ' + JSON.stringify(r));
      await page.goto(HOST + '#config'); await page.waitForSelector('#gSair'); await page.click('#gSair'); await page.waitForSelector('#login:not([hidden])');
      let n = 1; for (let i = 0; i < 20 && n; i++){ await espera(150); n = (await insc()).length; }
      if (n) throw new Error('"Sair deste aparelho" não tirou o aparelho do dono das notificações');
      await page.click('#lQuem [data-q="equipe"]'); await page.fill('#lUsu', 'davi.push'); await page.fill('#pin', 'tesoura1'); await page.click('#btnEntrar');
      await page.waitForSelector('#app:not([hidden]) .dbar');
      // primeira entrada da equipe neste aparelho: convite para ativar as notificações, que leva a Minha conta
      await page.waitForSelector('.ov:has-text("Notificações no celular")'); await confirma(0); await semModal();
      await ate(() => document.body.dataset.rota === 'conta', 'o convite não abriu Minha conta');
      await page.waitForSelector('#cardPush #puOn');
      if (!(await page.$('#cardAvisos'))) throw new Error('os avisos do painel não aparecem em Minha conta');
      await page.click('#puOn'); await toast(/Notificações ligadas/); await page.waitForSelector('#cardPush [data-pt="novo"]');
      const tipos = await page.$$eval('#cardPush [data-pt]', els => els.map(e => e.dataset.pt).join(','));
      if (tipos !== 'novo,cancelado,remarcado,bloqueio,pagamento,whatsapp,resumo,meta') throw new Error('o Davi pode escolher: ' + tipos);
      if (await page.$('#puRh')) throw new Error('o Davi vê o horário do resumo da casa');
      const b = await insc();
      if (b.length !== 1 || b[0].nome !== 'Davi' || b[0].tipos.join(',') !== tipos) throw new Error('banco: ' + JSON.stringify(b));
      await page.screenshot({ path: OUT + 'admin-notificacoes-equipe.png' });
      await page.click('#cSair'); await page.waitForSelector('#login:not([hidden])');
      n = 1; for (let i = 0; i < 20 && n; i++){ await espera(150); n = (await insc()).length; }
      if (n) throw new Error('sair não tirou o aparelho do Davi (a sessão acabou antes?)');
    });
    await passo('notificações: dono vê e remove o aparelho de outra pessoa; permissão negada mostra como liberar', async () => {
      await q("insert into ag_push_inscricoes(barbearia_id, usuario_id, aparelho, endpoint, p256dh, auth, tipos) select $1, id, 'Android · Chrome', 'https://fcm.googleapis.com/fcm/send/teste-outro-aparelho', $2, $3, array['novo'] from ag_usuarios where login = 'davi.push'", [BARBEARIA, P256, AUTH]);
      await page.click('#lQuem [data-q="dono"]'); await page.fill('#pin', PIN); await page.click('#btnEntrar'); await page.waitForSelector('#app:not([hidden]) .dbar');
      await page.goto(HOST + '#config'); await page.waitForSelector('#cardPush [data-prm]');
      const t = await page.textContent('#cardPush .list'); if (!/Android · Chrome/.test(t) || !/Davi/.test(t)) throw new Error('lista: ' + t);
      await page.click('#cardPush [data-prm]'); await confirma(0); await toast(/Aparelho removido/);
      if ((await insc()).length) throw new Error('o aparelho do Davi continuou');
      await page.evaluate(() => { Notification.permission = 'denied'; }); await page.evaluate(() => ligarCardPush());
      await page.waitForSelector('#cardPush .pgef.av'); if (!/bloqueadas/.test(await page.textContent('#cardPush'))) throw new Error('não explicou como liberar');
    });
    await ctx.close();
  }
  await browser.close();
  const rpcErros = m.LOG.filter(x => x.erro || x.motivo === 'erro');
  console.log(R.map(r => r.join(' | ')).join('\n'));
  console.log('\nRESULTADO: ' + R.filter(r => r[0] === 'ok').length + ' ok / ' + R.filter(r => r[0] !== 'ok').length + ' falhas');
  const fotos = erros.filter(e => /status of 404/.test(e)).length; erros = erros.filter(e => !/status of 404/.test(e));
  console.log('erros de página: ' + erros.length + ' (fora ' + fotos + ' fotos de mentira do banco de teste)' + (erros.length ? '\n  ' + erros.slice(0, 10).join('\n  ') : ''));
  console.log('erros no servidor: ' + rpcErros.length + (rpcErros.length ? '\n  ' + JSON.stringify(rpcErros.slice(0, 5)) : ''));
  await m.pool.end();
})().catch(async e => { console.error('ERRO GERAL', e); try { await m.pool.end(); } catch (_) {} process.exit(1); });
