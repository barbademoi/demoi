// Painel no navegador (063): análise do período no Relatório. Banco só dele (PGDATABASE), clientes de mentira 35 99964-xxxx.
const { chromium } = require('playwright');
const m = require('./mock.js');
const OUT = (process.env.OUT || require('os').tmpdir()) + '/';
const ARQ = require('path').join(__dirname, '..', 'admin', 'index.html');
const HOST = 'https://painel.test/', PIN = 'TROQUE-ESTA-SENHA';
const R = []; let page; const erros = [];
async function passo(nome, fn) {
  try { await fn(); R.push(['ok', nome]); } catch (e) {
    R.push(['FALHA', nome, String(e.message || e).split('\n')[0].slice(0, 700)]);
    try { await page.screenshot({ path: OUT + 'falha-rc-' + R.length + '.png' }); } catch { /* sem foto */ }
  }
}
const texto = (sel) => page.$eval(sel, (e) => e.textContent.replace(/\s+/g, ' ').trim());
const exige = (c, t) => { if (!c) throw new Error(t); };
const aba = async (n) => { await page.click(`#rmA [data-a="${n}"]`); await page.waitForSelector(`.rmp[data-p="${n}"]:not([hidden])`); };

(async () => {
  const q = async (sql, p) => (await m.pool.query(sql, p)).rows;
  const B = (await q('select barbearia_id from ag_config limit 1'))[0].barbearia_id;
  // 100 dias de agenda inventada, terça a sábado, com 4 profissionais; faltas nos últimos dias e 6 sumidos
  await q(`do $$ declare a uuid; d date; br record; h int; n int; c boolean; begin
    insert into ag_clientes(barbearia_id, nome, telefone, chave) select '${B}', (array['Alan','Bento','Ciro','Dario','Enzo','Fabio','Gil','Heitor'])[1 + i % 8] || ' Teste ' || i, '3599964' || lpad(i::text, 4, '0'), ag_chave('3599964' || lpad(i::text, 4, '0')) from generate_series(1, 140) i on conflict do nothing;
    for d in select x::date from generate_series(ag_hoje() - 100, ag_hoje() - 1, interval '1 day') x where extract(dow from x) between 2 and 6 loop
      for br in select id, row_number() over (order by ordem, nome) k from ag_barbeiros where barbearia_id = '${B}' and ativo order by ordem, nome limit 4 loop
        for h in 0..9 loop
          n := 1 + (br.k * 31 + h * 17 + (d - date '2020-01-01') * 13)::int % 140;
          continue when (h * 7 + br.k * 3 + (d - date '2020-01-01')) % 10 >= 5 + br.k or (n <= 6 and d > ag_hoje() - 60);
          c := n % 2 = 0;
          insert into ag_agendamentos(barbearia_id, barbeiro_id, cliente_nome, cliente_telefone, cliente_chave, data, inicio, fim, duracao_min, is_clube, status, origem, concluido_em)
          select '${B}', br.id, nome, telefone, chave, d, '09:00'::time + h * interval '1 hour', '09:40'::time + h * interval '1 hour', 40, c, case when n % 23 = 0 then 'nao_compareceu' else 'concluido' end, 'painel', now() from ag_clientes where barbearia_id = '${B}' and telefone = '3599964' || lpad(n::text, 4, '0')
          on conflict do nothing returning id into a;
          insert into ag_agendamento_servicos(agendamento_id, nome, duracao_min, preco, tipo, is_clube, valor_final) values (a, 'Corte', 40, case when c then 0 else 40 + br.k end, 'principal', c, case when c then 0 else 40 + br.k end);
          if n % 9 = 0 then insert into ag_vendas_produtos(barbearia_id, agendamento_id, barbeiro_id, data, nome, qtd, preco_unit, total, valor_final) values ('${B}', a, br.id, d, 'Pomada', 1, 30, 30, 30); end if;
        end loop; end loop; end loop;
    insert into ag_clube_receb(barbearia_id, data, valor, assinante_chave, forma_nome) select '${B}', ag_hoje() - (i % 60), 95, ag_chave('3599964' || lpad((i * 2)::text, 4, '0')), 'Pix' from generate_series(1, 70) i;
    end $$`);
  const [{ de, ate }] = await q("select to_char(ag_hoje() - 29, 'YYYY-MM-DD') de, to_char(ag_hoje(), 'YYYY-MM-DD') ate");
  const sql = (await q('select ag_x_relatorio_mais($1, $2) r', [B, { de, ate }]))[0].r;
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: +(process.env.DPR || 1), acceptDownloads: true });
  page = await ctx.newPage(); page.setDefaultTimeout(9000);
  page.on('pageerror', (e) => erros.push('pageerror: ' + e.message));
  page.on('console', (c) => { if (c.type() === 'error' && !/status of 404/.test(c.text())) erros.push('console: ' + c.text()); });
  await m.rotear(page); await m.servir(page, HOST, ARQ); await page.goto(HOST);
  await page.fill('#pin', PIN); await page.click('#btnEntrar'); await page.waitForSelector('#app:not([hidden]) .dbar');
  const abre = async () => { await page.goto(HOST + '#agenda'); await page.waitForSelector('#agCols'); await page.goto(HOST + '#relatorio'); await page.waitForSelector('#rGo');
    await page.fill('#rDe', de); await page.fill('#rAte', ate); await page.evaluate(() => { document.querySelector('#rC').innerHTML = ''; }); await page.click('#rGo'); await page.waitForSelector('#rmA'); };
  const brl = (v) => Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }).replace(/\s/g, ' ');

  await passo('Resumo: ticket por cliente e por atendimento, ocupação e comparação', async () => {
    await abre(); const t = await texto('.rmp[data-p="resumo"]');
    for (const k of ['av_ticket_cliente', 'av_ticket_atend', 'ticket_cliente', 'ticket_atend', 'por_hora']) exige(t.includes(brl(sql.geral[k])), k + ' ' + brl(sql.geral[k]) + ' não está em: ' + t.slice(0, 400));
    exige(t.includes(String(sql.geral.ocup_pct).replace('.', ',') + '%'), 'ocupação'); exige(/[▲▼=]/.test(t), 'sem comparação'); exige(/Clube x avulso/.test(t), 'sem clube x avulso');
  });
  await passo('Barbeiros: todos lado a lado, ordena ao tocar no título', async () => {
    await aba('barbeiros'); await page.click('#rmO [data-r="ticket_atend"]'); exige((await page.$$('.rmp[data-p="barbeiros"] .gb')).length === sql.barbeiros.length, 'barras do ranking');
    await page.click('#rmTb summary'); await page.click('#rmB [data-o="ocup_pct"]');
    const L = await page.$$eval('#rmB tr:not(.tot) td:first-child', (e) => e.map((x) => x.textContent.replace(/^\d+º\s*/, '').trim()));
    const e = sql.barbeiros.slice().sort((a, b) => b.ocup_pct - a.ocup_pct);
    exige(L.length === e.length && L[0] === e[0].nome, 'ordem ' + L + ' x ' + e.map((x) => x.nome)); exige((await texto('#rmB .tot')).includes(brl(sql.geral.bruto)), 'total');
  });
  await passo('Clientes: retorno, sumidos com WhatsApp e melhores', async () => {
    await aba('clientes'); await page.waitForSelector('#rmSum .rmli'); exige(/Taxa de retorno/.test(await texto('.rmp[data-p="clientes"]')), 'retorno');
    exige(/^https:\/\/wa\.me\/5535/.test(await page.$eval('#rmSum a.wa', (a) => a.href)), 'link do WhatsApp');
    const g = await texto('#rmMel'); await page.click('#rmS [data-m="rv"]'); exige((await texto('#rmMel')) !== g && /\dx/.test(await texto('#rmMel')), 'mais vieram');
  });
  await passo('Agenda: faltas e mapa de horários', async () => {
    await aba('agenda'); exige((await page.$$('#rmM td[data-z]')).length === sql.mapa.length, 'quadros'); await page.click('#rmM td[data-z]'); exige(/% ocupado, .*livre/.test(await texto('#rmZ')), 'detalhe');
  });
  await passo('Gráficos: anéis, colunas por dia e linha comparando; tocar mostra o valor', async () => {
    await aba('resumo'); exige((await page.$$('#rC > .gduo .ganel')).length === 2 && (await page.$$('#rmC .gdst .gds')).length === 4, 'anéis ou destaques');
    const c = await page.$$('.rmp[data-p="resumo"] .gcl'); exige(c.length === sql.dias.length, 'colunas ' + c.length + ' x ' + sql.dias.length);
    const i = sql.dias.findIndex((d) => +d.s > 0); await c[i].click(); exige((await page.$eval('.rmp[data-p="resumo"] .gsel', (e) => e.closest('.gx').querySelector('.gz').textContent)).replace(/\s/g, ' ').includes(brl(+sql.dias[i].s + +sql.dias[i].p + +sql.dias[i].v)), 'valor do dia');
    exige(await page.$('.rmp[data-p="resumo"] .gl2'), 'linha do período anterior');
    const tt = (await page.textContent('.rmp[data-p="resumo"] .gtt')).replace(/\s/g, ' '); exige(tt.includes(brl(sql.geral.bruto)) && tt.includes(brl(sql.anterior.geral.bruto)), 'total do período: ' + tt);
    const ult = page.locator('.rmp[data-p="resumo"] .ght').nth(sql.dias.length - 1); await ult.click({ position: { x: 1, y: 20 } });
    exige((await page.$eval('.rmp[data-p="resumo"] .ght.gsel', (e) => e.closest('.gx').querySelector('.gz').textContent)).replace(/\s/g, ' ').includes(brl(sql.geral.bruto)), 'a linha não termina no faturamento bruto');
  });
  await passo('Planilha leva a análise', async () => {
    const [d] = await Promise.all([page.waitForEvent('download'), page.click('#rCsv')]); const c = require('fs').readFileSync(await d.path(), 'utf8');
    exige(/"Analise";"Faturou"/.test(c) && /"Barbearia";/.test(c), 'sem a análise');
  });
  await passo('Configurações: dias de retorno gravam', async () => {
    await page.goto(HOST + '#config'); await page.waitForSelector('#gRr', { state: 'attached' }); await page.$eval('#gRr', (e) => { e.value = '60'; }); await page.$eval('#gOk', (e) => e.click());
    for (let i = 0; i < 40 && (await q('select rel_retorno_dias d from ag_config where barbearia_id = $1', [B]))[0].d !== 60; i++) await page.waitForTimeout(100);
    exige((await q('select rel_retorno_dias d from ag_config where barbearia_id = $1', [B]))[0].d === 60, 'não gravou'); await q('update ag_config set rel_retorno_dias = 45');
  });
  await passo('Celular: nada passa da largura da tela, nos dois temas', async () => {
    await page.setViewportSize({ width: 390, height: 844 }); await abre();
    for (const t of ['escuro', 'claro']) { await page.evaluate((c) => document.documentElement.classList.toggle('claro', c), t === 'claro');
      for (const a of ['resumo', 'barbeiros', 'clientes', 'agenda']) { await aba(a); if (a === 'clientes') await page.waitForSelector('#rmSum .rmli');
        const w = await page.evaluate(() => document.documentElement.scrollWidth); exige(w <= 391, a + ' largura ' + w); await page.waitForTimeout(150);
        await (await page.$('#rmC')).screenshot({ path: `${OUT}rc-${a}-${t}.png` }); } }
    // a página inteira no celular, para olhar os gráficos juntos (sem as barras fixas por cima)
    await page.addStyleTag({ content: 'header.top,#tabs,.toast,#toast{display:none!important}' });
    await aba('resumo'); await (await page.$('#rC')).screenshot({ path: `${OUT}rc-tudo-claro.png` });
    await page.setViewportSize({ width: 1280, height: 900 }); for (const a of ['resumo', 'barbeiros']) { await aba(a); await (await page.$('#rmC')).screenshot({ path: `${OUT}rc-pc-${a}.png` }); }
    await (await page.$('#rC')).screenshot({ path: `${OUT}rc-pc-tudo.png` });
  });
  for (const r of R) console.log((r[0] === 'ok' ? '  ok ' : 'FALHA ') + r.slice(1).join(' → '));
  if (erros.length) console.log('FALHA erros no navegador: ' + erros.slice(0, 4).join(' | '));
  console.log('RESULTADO: ' + R.filter((r) => r[0] === 'ok').length + ' ok / ' + (R.filter((r) => r[0] !== 'ok').length + (erros.length ? 1 : 0)) + ' falhas');
  await browser.close(); await m.pool.end();
})().catch((e) => { console.log('ERRO GERAL ' + e.message); process.exit(1); });
