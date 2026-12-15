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
async function setData(sel, v){ await page.$eval(sel, (el, v) => { el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); }, v); }
async function semModal(){ await page.waitForFunction(() => !document.querySelector('.ov'), null, { timeout: 5000 }); }

(async () => {
  const q = async (sql, p) => (await m.pool.query(sql, p)).rows;
  const id = async (t, nome) => (await q(`select id from ${t} where nome=$1`, [nome]))[0].id;
  const DAVI = await id('ag_barbeiros','Davi'), CAIQUE = await id('ag_barbeiros','Caique');
  const CORTE = await id('ag_servicos','Corte de cabelo'), SOBR = await id('ag_servicos','Sobrancelha'), CABCLUBE = await id('ag_servicos','Cabelo Clube');
  const DIA = '2026-12-16'; // quarta

  const browser = await chromium.launch();
  for (const vp of [{ nome: 'desktop', width: 1280, height: 900 }, { nome: 'celular', width: 390, height: 844 }]) {
    const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: 1 });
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
      await passo('agenda: vai para quarta 16/12 e mostra 8 colunas', async () => {
        await setData('#dPick', DIA);
        await page.waitForSelector(`.slot[data-b="${DAVI}"][data-livre="10:00"]`, { timeout: 6000 });
        const n = await page.$$eval('#agCols .colb', e => e.length); if (n !== 8) throw new Error('colunas=' + n);
        const intervalo = await page.$$eval('.gap', e => e.length); if (intervalo < 1) throw new Error('sem linha de intervalo');
      });
      await passo('agendar pelo horário livre (corte + sobrancelha)', async () => {
        await page.click(`.slot[data-b="${DAVI}"][data-livre="10:00"]`);
        await page.click('#aAg');
        await page.fill('#fTel', '35999990001'); await espera(500);
        await page.fill('#fNome', 'Teste Ponta');
        await page.check(`#fServs input[data-s="${CORTE}"]`); await page.check(`#fServs input[data-s="${SOBR}"]`);
        const fim = await page.textContent('#fFim'); if (fim.trim() !== '10:55') throw new Error('fim=' + fim);
        const tot = await page.textContent('#fTot'); if (!/50,00/.test(tot)) throw new Error('total=' + tot);
        await page.click('#fOk'); await toast(/Agendado/); await semModal();
        await page.waitForSelector('.ev.conf', { timeout: 5000 });
      });
      await passo('choque de horário bloqueia segundo agendamento', async () => {
        await page.click('.fab .btn.sec'); // Agendar
        await page.selectOption('#fBarb', DAVI); await page.fill('#fData', DIA); await page.fill('#fHora', '10:30');
        await page.fill('#fTel', '35999990002'); await page.fill('#fNome', 'Outro Cliente');
        await page.check(`#fServs input[data-s="${CORTE}"]`); await page.click('#fOk');
        await page.waitForFunction(() => document.querySelector('#fErr').textContent.length > 3);
        const t = await page.textContent('#fErr'); if (!/choca/.test(t)) throw new Error(t);
        await page.click('.ov [data-x]'); await semModal();
      });
      await passo('finalizar atendimento (Pix R$ 50) e ver "Serviço realizado"', async () => {
        await page.click('.ev.conf'); await page.click('[data-a="fin"]');
        const tot = await page.textContent('#cTot'); if (!/50,00/.test(tot)) throw new Error('total=' + tot);
        const f = await page.textContent('#cFalta'); if (!/confere/.test(f)) throw new Error('falta=' + f);
        await page.click('#cOk'); await toast(/finalizado/); await semModal();
        await page.waitForSelector('.ev.concl'); await page.click('.ev.concl');
        const txt = await page.textContent('.ov .sheet'); if (!/Serviço realizado/.test(txt) || !/Pix/.test(txt)) throw new Error('detalhe sem serviço realizado/pix');
      });
      await passo('desfazer registro volta para agendado', async () => {
        await page.click('[data-a="desf"]'); await confirma(0); await toast(/desfeito/); await semModal();
        await page.waitForSelector('.ev.conf');
        const pg = await q('select count(*)::int n from ag_pagamentos'); if (pg[0].n !== 0) throw new Error('pagamentos=' + pg[0].n);
      });
      await passo('faltou e voltar para agendado', async () => {
        await page.click('.ev.conf'); await page.click('[data-a="falta"]'); await confirma(0); await toast(/falta/); await semModal();
        await page.waitForSelector('.ev.falta'); await page.click('.ev.falta'); await page.click('[data-a="reat"]'); await toast(/agendado/i); await semModal();
      });
      await passo('cancelar some da agenda e aparece no botão "cancelado(s)"', async () => {
        await page.click('.ev.conf'); await page.click('[data-a="canc"]'); await confirma(0); await toast(/Cancelado/); await semModal();
        await page.waitForSelector('#tgCanc'); if (await page.$('.ev.conf')) throw new Error('ainda aparece');
        await page.click('#tgCanc'); await page.waitForSelector('.ev.canc');
      });
      await passo('clube: assinante marca Cabelo Clube (preço 0, tag Clube)', async () => {
        await page.click(`.slot[data-b="${CAIQUE}"][data-livre="09:00"]`); await page.click('#aAg');
        await page.fill('#fTel', '35900000002'); await page.waitForFunction(() => /Clube/.test(document.querySelector('#fCli').textContent), null, { timeout: 4000 });
        await page.check(`#fServs input[data-s="${CABCLUBE}"]`);
        await page.click('#fOk'); await toast(/Agendado/); await semModal();
        await page.waitForSelector(`.ev.conf .tag.clube`);
      });
      await passo('clube: telefone sem plano é recusado', async () => {
        await page.click(`.slot[data-b="${CAIQUE}"][data-livre="15:00"]`); await page.click('#aAg');
        await page.fill('#fTel', '35999990077'); await page.fill('#fNome', 'Sem Plano');
        await page.check(`#fServs input[data-s="${CABCLUBE}"]`); await page.click('#fOk');
        await page.waitForFunction(() => document.querySelector('#fErr').textContent.length > 3);
        const t = await page.textContent('#fErr'); if (!/plano ativo/.test(t)) throw new Error(t);
        await page.click('.ov [data-x]'); await semModal();
      });
      await passo('recorrente: 3 semanas seguidas', async () => {
        await page.click(`.slot[data-b="${DAVI}"][data-livre="16:00"]`); await page.click('#aAg');
        await page.fill('#fTel', '35999990003'); await page.fill('#fNome', 'Fixo Semanal');
        await page.check(`#fServs input[data-s="${CORTE}"]`); await page.selectOption('#fRep', '1'); await page.fill('#fVezes', '3');
        await page.click('#fOk'); await toast(/Agendado|agendado/); await semModal();
        const n = await q("select count(*)::int n from ag_agendamentos where cliente_nome='Fixo Semanal' and status='confirmado'"); if (n[0].n !== 3) throw new Error('n=' + n[0].n);
        await page.waitForSelector('.ev.conf .tag.cin');
      });
      await passo('bloquear pelo horário livre (Almoço teste)', async () => {
        await page.click(`.slot[data-b="${DAVI}"][data-livre="11:15"]`); await page.click('#aBq');
        await page.fill('#kM', 'Almoço teste'); await page.click('#kOk'); await toast(/bloqueio/); await semModal();
        await page.waitForSelector('.ev.bloq'); const t = await page.textContent('.ev.bloq'); if (!/Almoço teste/i.test(t)) throw new Error(t);
      });
      await passo('folga: bloquear o dia inteiro do Rangel', async () => {
        const RANGEL = (await q("select id from ag_barbeiros where nome='Rangel'"))[0].id;
        await page.click(`.slot[data-b="${RANGEL}"][data-livre="08:30"]`); await page.click('#aDia');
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
        await page.click('.fab .btn:not(.sec)'); // Encaixe
        await page.selectOption('#fBarb', DAVI); await page.fill('#fData', DIA); await page.fill('#fHora', '19:15');
        await page.fill('#fTel', '35999990004'); await page.fill('#fNome', 'Encaixe Tarde'); await page.check(`#fServs input[data-s="${CORTE}"]`);
        await page.click('#fOk'); await toast(/Agendado/); await semModal(); await page.waitForSelector('.ev .tag.amar');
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
      await passo('profissional: Davi não faz Luzes, Caique faz em 60 min', async () => {
        await page.goto(HOST + '#profissionais'); await page.click(`#main [data-b="${DAVI}"]`);
        const sid = (await q("select id from ag_servicos where nome='Luzes Teste'"))[0].id;
        await page.uncheck(`[data-faz="${sid}"]`); await page.click('#bOk'); await toast(/Profissional salvo/); await semModal();
        await page.click(`#main [data-b="${CAIQUE}"]`); await page.fill(`[data-dur="${sid}"]`, '60'); await page.click('#bOk'); await toast(/Profissional salvo/);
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
      await passo('clube: novo assinante e importar lista', async () => {
        await page.goto(HOST + '#clube'); await page.waitForSelector('#aL .list, #aL .empty');
        await page.click('#topActs .icobtn'); await page.fill('#sN', 'Assinante Novo'); await page.fill('#sT', '35999990050');
        const pl = await page.$eval('#sP', s => [...s.options].find(o => /^Cabelo \(/i.test(o.text)).value); await page.selectOption('#sP', pl);
        await page.click('#sOk'); await toast(/Assinante salvo/); await semModal();
        await page.click('#aImp'); await page.fill('#iT', 'Fulano Import; (35) 99999-0060; CABELO + BARBA CLUBE\nBeltrano; 35 99999-0061; BARBA CLUBE');
        await page.click('#iOk'); await page.waitForSelector('.ov [data-i]'); const t = await page.textContent('.ov .sheet');
        if (!/2 novo/.test(t)) throw new Error(t); await confirma(0);
        const n = await q("select count(*)::int n from ag_assinantes where status='ativo'"); if (n[0].n !== 5) throw new Error('ativos=' + n[0].n);
      });
      await passo('clube: lançar recebimento', async () => {
        await page.click('#cbTabs [data-a="receb"]'); await page.waitForSelector('#rL .kpi'); await page.click('#topActs .icobtn');
        await page.fill('#nD', '2026-12-14'); await page.fill('#nV', '1.000,00'); await page.fill('#nX', 'Total dezembro'); await page.click('#nOk'); await toast(/Lançado/);
        const v = await q("select valor::text v from ag_clube_receb"); if (v[0].v !== '1000.00') throw new Error(v[0].v);
      });
      await passo('fila: adicionar, abrir e agendar a partir dela', async () => {
        await page.goto(HOST + '#fila'); await page.waitForSelector('#fL'); await page.click('#topActs .icobtn');
        await page.fill('#qT', '35999990070'); await page.fill('#qN', 'Na Fila'); await setData('#qD', '2026-12-17');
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
        await page.goto(HOST + '#clientes'); await page.fill('#cB', 'Teste Ponta'); await page.waitForSelector('#cL [data-c]');
        await page.click('#cL [data-c]'); await page.waitForSelector('.ov'); const t = await page.textContent('.ov .sheet'); if (!/Histórico/.test(t) || !/Cancelado/.test(t)) throw new Error('histórico incompleto');
        await page.click('.ov [data-x]');
      });
      await passo('relatório do mês calcula sem erro', async () => {
        await page.goto(HOST + '#relatorio'); await page.waitForSelector('#rC .kpis', { timeout: 6000 });
        const t = await page.textContent('#rC'); if (!/Comissões por profissional/.test(t)) throw new Error('sem tabela');
      });
      await passo('bloqueios: lista e apaga', async () => {
        await page.goto(HOST + '#bloqueios'); await page.waitForSelector('#kL [data-k]'); await page.click('#kL [data-k]'); await confirma(0); await toast(/apagado/);
        await page.waitForSelector('#kL [data-k]'); await page.$$eval('.toast', els => els.forEach(e => e.remove())); await page.click('#kL [data-k]'); await confirma(0); await toast(/apagado/);
        const n = await q('select count(*)::int n from ag_bloqueios'); if (n[0].n !== 0) throw new Error('bloqueios=' + n[0].n);
      });
      await passo('mensagens: criar modelo livre', async () => {
        await page.goto(HOST + '#templates'); await page.click('#topActs .icobtn'); await page.fill('#tN', 'Promo teste'); await page.fill('#tX', 'Oi {primeiro_nome}, promoção!');
        const pv = await page.textContent('#tP'); if (!/Oi João/.test(pv)) throw new Error(pv); await page.click('#tOk'); await toast(/Mensagem salva/);
      });
      await passo('config: salvar regras e forma de pagamento', async () => {
        await page.goto(HOST + '#config'); await page.fill('#gL', '3'); await page.click('#gOk'); await toast(/Configurações salvas/);
        const c = await q('select clube_limite from ag_config'); if (c[0].clube_limite !== 3) throw new Error('limite=' + c[0].clube_limite);
        await page.click('#gFp [data-f]'); await page.fill('#wT', '1,5'); await page.click('#wOk'); await toast(/Forma salva/);
        await page.fill('#gL', '2'); await page.click('#gOk'); await toast(/Configurações salvas/);
      });
      await passo('config: senha curta é recusada', async () => {
        await page.fill('#sA', PIN); await page.fill('#sN', '123'); await page.click('#sOk');
        const t = await page.textContent('#sE'); if (!/8 caracteres/.test(t)) throw new Error(t);
      });
      await page.screenshot({ path: OUT+'admin-config.png', fullPage: false });
      await page.goto(HOST + '#agenda'); await page.waitForSelector('#agCols .colb'); await setData('#dPick', DIA); await page.waitForSelector('.ev'); await espera(300);
      await page.screenshot({ path: OUT+'admin-agenda-desktop.png' });
    } else {
      await passo('celular: menu abre e navega', async () => {
        await page.click('#btnMenu'); await page.waitForSelector('#menu.on'); await page.click('#nav a[data-r="clientes"]');
        await page.waitForSelector('#cL'); if (await page.$('#menu.on')) throw new Error('menu não fechou');
      });
      await passo('celular: agenda com um profissional por vez', async () => {
        await page.click('#btnMenu'); await page.click('#nav a[data-r="agenda"]'); await page.waitForSelector('#chips .chipb.on');
        await setData('#dPick', DIA); await page.waitForSelector('#agCols .colb');
        const n = await page.$$eval('#agCols .colb', e => e.length); if (n !== 1) throw new Error('colunas=' + n);
        await page.click(`#chips [data-b="${DAVI}"]`); await page.waitForSelector('.ev'); await espera(300);
        await page.screenshot({ path: OUT+'admin-agenda-celular.png' });
        await page.click('.ev.conf'); await page.waitForSelector('.ov .sheet'); await espera(250);
        const det = await page.textContent('.ov .sheet'); if (/undefined/.test(det) || !/16\/12\/2026/.test(det)) throw new Error('data errada no detalhe');
        await page.screenshot({ path: OUT+'admin-detalhe-celular.png' });
        await page.click('.ov [data-x]');
      });
      await passo('celular: sair volta para o login', async () => {
        await page.goto(HOST + '#config'); await page.click('#gSair'); await page.waitForSelector('#login:not([hidden])');
      });
    }
    await ctx.close();
  }
  await browser.close();
  const rpcErros = m.LOG.filter(x => x.erro || x.motivo === 'erro');
  console.log(R.map(r => r.join(' | ')).join('\n'));
  console.log('\nRESULTADO: ' + R.filter(r => r[0] === 'ok').length + ' ok / ' + R.filter(r => r[0] !== 'ok').length + ' falhas');
  console.log('erros de página: ' + erros.length + (erros.length ? '\n  ' + erros.slice(0, 10).join('\n  ') : ''));
  console.log('erros no servidor: ' + rpcErros.length + (rpcErros.length ? '\n  ' + JSON.stringify(rpcErros.slice(0, 5)) : ''));
  await m.pool.end();
})().catch(async e => { console.error('ERRO GERAL', e); try { await m.pool.end(); } catch (_) {} process.exit(1); });
