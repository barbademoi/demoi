// "Ler o Relatório" com a EXTENSÃO DE VERDADE carregada no Chromium, contra uma tela de Relatório de mentira
// (mesma estrutura da de lá: rótulos fora da tabela, uma tabela por aba, carregada ao clicar). Nada sai para a internet.
const { chromium } = require('playwright');
const crypto = require('crypto'); const fs = require('fs'); const os = require('os'); const path = require('path');
const EXT = path.resolve(__dirname, '..', '..', 'extensao-agenda-servico');
const BASE = 'https://agendas.link';
const REL = BASE + '/painel-adm/public/pages/relatorio/relatorio.php';
const R = [];
const chk = (nome, cond, info) => R.push([cond ? 'ok' : 'FALHA', nome, cond ? '' : JSON.stringify(info)]);
// o armazenamento do Chrome muda a ordem dos campos: compara com as chaves em ordem
const igual = (x) => JSON.stringify(x, (k, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort()) : v));
const idDaExtensao = (dir) => crypto.createHash('sha256').update(dir).digest('hex').slice(0, 32).replace(/[0-9a-f]/g, (c) => 'abcdefghijklmnop'[parseInt(c, 16)]);

const pagina = () => `<!doctype html><html><head><meta charset="utf-8"><title>AGENDA SERVIÇO</title></head><body>
<input type="date" id="data_inicio" value="2030-03-01"><input type="date" id="data_fim" value="2030-03-27">
${['1', '2', '3'].map((i) => `<input type="checkbox" class="check_funcionario" name="faturamento_individual[]" value="${i}" checked>`).join('')}
<button id="tT">Total</button><button id="tP">Produtos</button><button id="tA">Assinaturas</button><button id="excluir">Excluir</button><div id="area"></div>
<script>
window.__cliques = []; document.addEventListener('click', (e) => window.__cliques.push(e.target.id || e.target.tagName), true);
window.__pedidos = 0;
const P = ['Beto', 'Nando', 'Tico'];
const d = window.__d = { serv: [1000, 40, 0], prod: [57, 0, 81], ass: [800.40, 50.10, 0], com: [911.60, 0, 16.2], assTotal: null, casa: 0 };
const f = (v) => v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const soma = (a) => a.reduce((x, y) => x + y, 0);
const th = '<thead><tr>' + [...P, 'Casa'].map((n) => '<th class="center"><div class="d-flex"><img class="rounded-circle"></div> ' + n + '</th>').join('') + '</tr></thead>';
const din = (id, a, erro) => '<tr id="' + id + '">' + [...a, soma(a) + (erro || 0)].map((v) => '<td>R$' + f(v) + '</td>').join('') + '</tr>';
const rot = (c, ts) => ts.map((t) => '<div class="' + c + '">' + t + '</div>').join('');
function poe(html) { const a = document.getElementById('area'); a.innerHTML = '<div>Carregando…</div>'; setTimeout(() => { a.innerHTML = html; }, 60); }
const abas = {
  T: () => rot('infoTableTotal infoServico', ['Serviços']) + '<div class="contentTable"><table class="table">' + th + '<tbody>' + din('servicoTotalTable', d.serv) + din('produtoTotalTable', d.prod)
    + din('assinaturaTotalTable', d.assTotal || d.ass) + din('rendimentoBTotalTable', d.serv.map((v, i) => v + d.prod[i] + d.ass[i])) + din('totalCTotalTable', d.com) + din('rendimentoLTotalTable', [1, 1, 1]) + '</tbody></table></div>',
  P: () => '<div class="infoTableProduto TitleInfoProduto p-1">Produto</div>' + rot('infoTableProduto infoProduto', ['Pomada Modeladora (R$ 30,00)', 'Óleo de Barba (R$ 36,00)']) + rot('infoTableProduto infoTotalV', ['Total vendidos'])
    + '<div class="contentTable"><table class="table">' + th + '<tbody>'
    + '<tr class="produtoNameProduto"><td>2 (R$ 57,00)</td><td>0 (R$ 0,00)</td><td>1 (R$ 45,00)</td><td>3 (R$ 102,00)</td></tr>'
    + '<tr class="produtoNameProduto"><td>0 (R$ 0,00)</td><td>0 (R$ 0,00)</td><td>1 (R$ 36,00)</td><td>1 (R$ 36,00)</td></tr>'
    + '<tr id="produtoTotalV"><td>2</td><td>0</td><td>2</td><td>4</td></tr>' + din('produtoFaturamentoB', d.prod) + din('produtoTotalC', d.prod.map((v) => v / 5)) + din('produtoRendimentoT', d.prod) + '</tbody></table></div>',
  A: () => '<div class="infoTableAssinatura infoAssinatura toggleButton" data-id="4"><div></div>Plano Duplo</div><div class="4PAC max-h-0"><div class="infoTableAssinatura infoAssinatura">CABELO CLUBE</div></div>'
    + '<div class="infoTableAssinatura infoAssinatura toggleButton" data-id="15">Plano Especial</div>' + '<div class="contentTable"><table class="table" id="minhaTabela">' + th + '<tbody>'
    + '<tr class="assinaturaNameAssinatura" id="4"><td>12 (7h15min)</td><td>' + (d.horas || '0 (0h00min)') + '</td><td>0 (0h00min)</td><td>12 (7h15min)</td></tr>'
    + '<tr class="4PAC assinaturaNameAssinatura d-none" style="display:none"><td>12 (7h15min)</td><td>0 (0h00min)</td><td>0 (0h00min)</td><td>12 (7h15min)</td></tr>'
    + '<tr class="assinaturaNameAssinatura" id="15"><td>0 (0h00min)</td><td>2 (1h30min)</td><td>0 (0h00min)</td><td>2 (1h30min)</td></tr>'
    + din('assinaturaFaturamentoB', d.ass, d.casa) + din('assinaturaTotalC', [400.20, 0, 0]) + din('assinaturaRendimentoT', d.ass) + '</tbody></table></div>',
};
for (const k of ['T', 'P', 'A']) document.getElementById('t' + k).onclick = () => poe(abas[k]());
poe(abas.T());
</script></body></html>`;

(async () => {
  const perfil = fs.mkdtempSync(path.join(os.tmpdir(), 'rel-ext-'));
  let ctx;
  try {
    ctx = await chromium.launchPersistentContext(perfil, { channel: 'chromium', headless: true, acceptDownloads: true, args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
    const pedidos = [];
    await ctx.route(BASE + '/**', async (rota) => {
      if (rota.request().resourceType() !== 'document') pedidos.push(rota.request().url());
      return rota.fulfill({ contentType: 'text/html; charset=utf-8', body: pagina() });
    });
    const p = await ctx.newPage(); const erros = []; p.on('pageerror', (e) => erros.push(String(e)));
    await p.goto(BASE + '/painel-adm/public/pages/agenda/agenda.php');
    const tela = await ctx.newPage(); tela.on('pageerror', (e) => erros.push('tela: ' + e));
    const URLT = `chrome-extension://${idDaExtensao(EXT)}/relatorio.html`;
    await tela.goto(URLT);
    await tela.waitForFunction(() => /outra tela/.test(document.getElementById('aba').textContent), null, { timeout: 15000 });
    chk('painel em outra tela: pede para abrir o Relatório e não deixa começar', await tela.evaluate(() => document.getElementById('comecar').disabled), 0);
    await p.goto(REL); await p.waitForSelector('#totalCTotalTable');
    await tela.goto(URLT);
    await tela.waitForFunction(() => !document.getElementById('comecar').disabled, null, { timeout: 15000 });
    await tela.click('#comecar');
    await tela.waitForFunction(() => /Leitura ligada|Falta abrir/.test(document.getElementById('msg').textContent), null, { timeout: 15000 });
    const aviso = () => p.evaluate(() => { const r = document.getElementById('demoi-ler-relatorio'); if (!r) return null; const s = r.shadowRoot;
      return { per: s.getElementById('p').textContent, abas: s.getElementById('abas').textContent, m: s.getElementById('m').textContent, b: !s.getElementById('b').hidden }; });
    const espera = async (re) => { for (let i = 0; i < 40; i++) { const a = await aviso(); if (a && re.test(a.abas + ' ' + a.m)) return a; await p.waitForTimeout(100); } return aviso(); };
    const a1 = await espera(/✅Total/);
    chk('a aba que já estava aberta (Total) é lida na hora, com o período', a1.per === 'De 01/03 a 27/03' && /✅Total⬜Produtos⬜Assinaturas/.test(a1.abas) && /Falta abrir: Produtos e Assinaturas/.test(a1.m) && !a1.b, a1);
    await p.click('#tP'); const a2 = await espera(/✅Produtos/);
    await p.click('#tA'); const a3 = await espera(/Pronto/);
    chk('as três abas lidas: pronto para baixar', /✅Total✅Produtos✅Assinaturas/.test(a3.abas) && a3.b && /Falta abrir: Assinaturas/.test(a2.m), { a2, a3 });
    const baixa = p.waitForEvent('download', { timeout: 15000 });
    await p.evaluate(() => document.getElementById('demoi-ler-relatorio').shadowRoot.getElementById('b').click());
    const arq = await baixa; const j = JSON.parse(fs.readFileSync(await arq.path(), 'utf8'));
    chk('arquivo: formato, período e os valores certos', arq.suggestedFilename() === 'relatorio-agenda-servico-2030-03-01-a-2030-03-27.json' && j.formato === 'demoi-relatorio-agenda-servico' && j.versao === 1
      && j.de === '2030-03-01' && j.ate === '2030-03-27' && j.casa.clube === '850.50' && JSON.stringify(j.total[0]) === JSON.stringify({ nome: 'Beto', servicos: '1000.00', produtos: '57.00', clube: '800.40', comissoes: '911.60' })
      && JSON.stringify(j.partes) === JSON.stringify([{ nome: 'Beto', valor: '800.40', comissao: '400.20', minutos: 435 }, { nome: 'Nando', valor: '50.10', comissao: '0.00', minutos: 90 }, { nome: 'Tico', valor: '0.00', comissao: '0.00', minutos: 0 }]), j);
    chk('arquivo: planos com as horas e só os produtos vendidos', JSON.stringify(j.planos) === JSON.stringify([{ nome: 'Plano Duplo', qtd: 12, minutos: 435 }, { nome: 'Plano Especial', qtd: 2, minutos: 90 }])
      && JSON.stringify(j.produtos) === JSON.stringify([{ nome: 'Beto', produto: 'Pomada Modeladora (R$ 30,00)', qtd: 2, valor: '57.00' }, { nome: 'Tico', produto: 'Pomada Modeladora (R$ 30,00)', qtd: 1, valor: '45.00' }, { nome: 'Tico', produto: 'Óleo de Barba (R$ 36,00)', qtd: 1, valor: '36.00' }]), { pl: j.planos, pr: j.produtos });
    chk('arquivo: as horas de cada profissional em cada plano (a base dos dias seguintes), só onde houve atendimento', JSON.stringify(j.detalhe) === JSON.stringify([{ nome: 'Beto', plano: 'Plano Duplo', qtd: 12, minutos: 435 }, { nome: 'Nando', plano: 'Plano Especial', qtd: 2, minutos: 90 }]), j.detalhe);
    await tela.waitForFunction(() => /Pronto/.test(document.getElementById('msg').textContent) && !document.getElementById('baixar').hidden, null, { timeout: 15000 });
    const b2 = tela.waitForEvent('download', { timeout: 15000 }); await tela.click('#baixar');
    chk('a tela da extensão também baixa o mesmo arquivo', igual(JSON.parse(fs.readFileSync(await (await b2).path(), 'utf8'))) === igual(j), 0);

    // algo mudou entre uma aba e outra
    await p.evaluate(() => { window.__d.assTotal = [804.40, 46.10, 0]; }); await p.click('#tT');
    const a4 = await espera(/não concordam/);
    chk('Total e Assinaturas diferentes: não deixa baixar e diz quem', /Total e Assinaturas não concordam \(Beto\)/.test(a4.m) && !a4.b, a4);
    await p.evaluate(() => { window.__d.assTotal = null; }); await p.click('#tT'); await espera(/Pronto/);
    // horas que não somam a Casa: a leitura continua valendo, só sem as horas de cada um
    await p.evaluate(() => { window.__d.horas = '1 (0h45min)'; }); await p.click('#tA'); await p.waitForTimeout(1500); await espera(/Pronto/);
    const b3 = p.waitForEvent('download', { timeout: 15000 }); await p.evaluate(() => document.getElementById('demoi-ler-relatorio').shadowRoot.getElementById('b').click());
    const j3 = JSON.parse(fs.readFileSync(await (await b3).path(), 'utf8'));
    chk('horas de um plano que não somam a Casa: o arquivo sai sem as horas de cada profissional', j3.partes.every((x) => !('minutos' in x)) && j3.partes[0].valor === '800.40' && j3.planos[0].minutos === 435 && j3.detalhe.length === 0, j3.partes);
    await p.evaluate(() => { window.__d.horas = null; }); await p.click('#tA'); await p.waitForTimeout(1500); await espera(/Pronto/);
    // outro período em só uma das abas
    await p.evaluate(() => { document.getElementById('data_fim').value = '2030-03-20'; }); await p.click('#tP');
    const a5 = await espera(/períodos diferentes/);
    chk('aba de outro período: pede para abrir de novo', /períodos diferentes\. Abra de novo: Produtos \(ou Total\)/.test(a5.m) && !a5.b, a5);
    await p.evaluate(() => { document.getElementById('data_fim').value = '2030-03-27'; }); await p.click('#tP'); await espera(/Pronto/);
    // soma que não fecha com a Casa; profissional desmarcado
    await p.evaluate(() => { window.__d.casa = 10; }); await p.click('#tA');
    const a6 = await espera(/somam/);
    chk('soma dos profissionais diferente da Casa: recusa a aba', /Aba Assinaturas: na linha "Faturamento das assinaturas", os profissionais somam/.test(a6.m) && /⬜Assinaturas/.test(a6.abas) && !a6.b, a6);
    await p.evaluate(() => { window.__d.casa = 0; document.querySelector('.check_funcionario').checked = false; }); await p.click('#tA');
    const a7 = await espera(/desmarcado/);
    chk('profissional desmarcado no filtro: recusa a aba', /há profissional desmarcado/.test(a7.m) && !a7.b, a7);
    await p.evaluate(() => { document.querySelector('.check_funcionario').checked = true; }); await p.click('#tA'); const a8 = await espera(/Pronto/);
    chk('depois de corrigir, volta a ficar pronto', a8.b, a8);
    // conexão duplicada
    await p.evaluate(() => { const m = document.createElement('div'); m.className = 'modal'; m.innerHTML = 'Existem conexões diferentes abertas <button id="atualizar">Atualizar a página</button>'; document.body.appendChild(m); });
    const a9 = await espera(/Parei/);
    chk('"Existem conexões diferentes abertas": para e não deixa baixar', /Parei: apareceu "Existem conexões diferentes abertas"/.test(a9.m) && !a9.b && !/✅/.test(a9.abas), a9);
    const cl = await p.evaluate(() => window.__cliques);
    chk('a leitura não clicou em nada da página (só o teste clicou nas abas)', cl.every((c) => ['tT', 'tP', 'tA', 'A', 'demoi-ler-relatorio'].includes(c)), cl);
    chk('nenhum pedido ao Agenda Serviço', pedidos.length === 0, pedidos);
    await p.evaluate(() => document.getElementById('demoi-ler-relatorio').shadowRoot.getElementById('f').click());
    chk('"Fechar" tira o aviso da página', (await aviso()) === null, 0);
    await tela.click('#apagar'); await tela.waitForFunction(() => document.getElementById('baixar').hidden, null, { timeout: 5000 });
    chk('nenhum erro na página nem na tela da extensão', erros.length === 0, erros);
  } catch (e) { chk('o teste rodou até o fim', false, String((e && e.stack) || e).slice(0, 1500)); } finally {
    if (ctx) await ctx.close().catch(() => {}); fs.rmSync(perfil, { recursive: true, force: true });
  }
  for (const [s, n, i] of R) if (s !== 'ok') console.log('FALHA', n, String(i).slice(0, 1500));
  console.log(`RESULTADO ${R.filter((x) => x[0] === 'ok').length} ok / ${R.filter((x) => x[0] !== 'ok').length} falhas`);
  process.exit(R.some((x) => x[0] !== 'ok') ? 1 : 0);
})();
