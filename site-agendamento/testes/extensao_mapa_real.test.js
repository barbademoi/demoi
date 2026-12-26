// O "mapa das telas" com a EXTENSÃO DE VERDADE carregada no Chromium (manifesto, tela mapa.html e
// chrome.scripting), contra um painel de mentira. Nada sai para a internet.
// Confere: a extensão carrega com o manifesto novo; "Ligar" instala o mapa na aba aberta sem recarregar;
// nas telas seguintes ele entra sozinho; "Ver", "Baixar" e "Desligar e apagar" funcionam.
const { chromium } = require('playwright');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const EXT = path.resolve(__dirname, '..', '..', 'extensao-agenda-servico');
const BASE = 'https://agendas.link';
const AGENDA = BASE + '/painel-adm/public/pages/agenda/agenda.php';
const ASSIN = BASE + '/painel-adm/public/pages/assinatura/assinatura.php';
const R = [];
const chk = (nome, cond, info) => R.push([cond ? 'ok' : 'FALHA', nome, cond ? '' : JSON.stringify(info)]);
// id de uma extensão sem empacotar: vem do caminho da pasta
const idDaExtensao = (dir) => crypto.createHash('sha256').update(dir).digest('hex').slice(0, 32).replace(/[0-9a-f]/g, (c) => 'abcdefghijklmnop'[parseInt(c, 16)]);

(async () => {
  const perfil = fs.mkdtempSync(path.join(os.tmpdir(), 'mapa-ext-'));
  let ctx;
  try {
    ctx = await chromium.launchPersistentContext(perfil, {
      channel: 'chromium', headless: true, acceptDownloads: true,
      args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`],
    });
    const pedidos = [];
    await ctx.route(BASE + '/**', async (rota) => {
      const u = new URL(rota.request().url());
      if (rota.request().resourceType() !== 'document') pedidos.push(u.pathname);
      if (u.pathname.endsWith('.ajax.php')) {
        return rota.fulfill({ contentType: 'text/html; charset=UTF-8', body: JSON.stringify({ nome_cliente: 'Fulano Um', telefone: '(11)90000-0932', forma: 'Pix', confirmado: '1' }) });
      }
      return rota.fulfill({ contentType: 'text/html; charset=utf-8', body: `<!doctype html><html><head><meta charset="utf-8"><title>Painel</title></head><body>
        <table><thead><tr><th>Cliente</th></tr></thead><tbody><tr class="finalizado" onclick="toggleModalAgendar(this, '20', '09:00:10', '2030-03-04', 'finalizado', '9001')"><td>Fulano Um (11)90000-0932</td></tr></tbody></table></body></html>` });
    });
    const painel = await ctx.newPage();
    const erros = [];
    painel.on('pageerror', (e) => erros.push(String(e)));
    await painel.goto(AGENDA);
    const chamar = () => painel.evaluate(() => new Promise((ok) => {
      const x = new XMLHttpRequest();
      x.open('POST', '/painel-adm/app/ajax/getDadosAgenda.ajax.php');
      x.setRequestHeader('Content-Type', 'application/x-www-form-urlencoded');
      x.onloadend = () => ok(x.responseText);
      x.send('id=9001');
    }));
    const na = () => painel.evaluate(() => ({ fn: typeof window.__demoiMapaFn, ligado: localStorage.getItem('__demoi_mapa_ligado'), dados: localStorage.getItem('__demoi_mapa_dados') }));
    await chamar();
    const e0 = await na();
    chk('extensão carregada e mapa desligado: nada instalado na página do painel', e0.fn === 'undefined' && e0.ligado === null && e0.dados === null, e0);

    const tela = await ctx.newPage();
    const errosTela = [];
    tela.on('pageerror', (e) => errosTela.push(String(e)));
    await tela.goto(`chrome-extension://${idDaExtensao(EXT)}/mapa.html`);
    await tela.waitForFunction(() => /encontrada/.test(document.getElementById('aba').textContent), null, { timeout: 15000 });
    chk('tela do mapa: acha a aba do painel e começa desligada', await tela.evaluate(() => !document.getElementById('ligar').disabled
      && document.getElementById('baixar').disabled && /Desligado/.test(document.getElementById('estado').textContent)), await tela.evaluate(() => document.body.innerText));
    await tela.click('#ligar');
    await tela.waitForFunction(() => /Mapa ligado/.test(document.getElementById('msg').textContent), null, { timeout: 15000 });
    const e1 = await na();
    chk('"Ligar": instala na aba aberta, sem recarregar a página', e1.fn === 'object' && e1.ligado === '1', e1);
    const resp = await chamar();
    await painel.waitForTimeout(700);
    await tela.click('#ver');
    await tela.waitForFunction(() => !document.getElementById('texto').hidden && document.getElementById('texto').value.length > 50, null, { timeout: 15000 });
    const visto = await tela.evaluate(() => document.getElementById('texto').value);
    chk('"Ver o mapa": mostra o formato, sem nome nem telefone, e o painel recebeu a resposta inteira', /getDadosAgenda\.ajax\.php {3}\(1 vez\)/.test(visto)
      && /forma: <texto 3>  = 'Pix'/.test(visto) && /nome_cliente: <texto 9>/.test(visto) && !/Fulano|90000/.test(visto) && JSON.parse(resp).forma === 'Pix', visto.slice(0, 700));

    await painel.goto(ASSIN);   // outra tela do painel: o mapa entra sozinho, antes da página
    const e2 = await na();
    await chamar();
    await painel.waitForTimeout(700);
    chk('outra tela do painel: o mapa entra sozinho e continua de onde parou', e2.fn === 'object'
      && await painel.evaluate(() => /getDadosAgenda\.ajax\.php {3}\(2 vezes\)/.test(window.__demoiMapaFn.texto())), e2);
    await tela.waitForFunction(() => /Ligado\. Já anotou 1 tipo/.test(document.getElementById('estado').textContent), null, { timeout: 15000 });
    const baixa = tela.waitForEvent('download', { timeout: 20000 });
    await tela.click('#baixar');
    const arq = await baixa;
    const conteudo = fs.readFileSync(await arq.path(), 'utf8');
    chk('"Baixar o mapa": arquivo de texto com o mapa, a tela da agenda anotada e nenhum dado de cliente', /^mapa-agenda-servico-\d{8}-\d{4}\.txt$/.test(arq.suggestedFilename())
      && /=== MAPA DO AGENDA SERVIÇO/.test(conteudo) && /TELA \/painel-adm\/public\/pages\/agenda\/agenda\.php/.test(conteudo)
      && /x1 tr\.finalizado onclick=toggleModalAgendar\(this, <int txt>, <hora>, <data aaaa-mm-dd>, finalizado, <int txt>\)/.test(conteudo)
      && !/Fulano|90000/.test(conteudo), conteudo.slice(0, 900));
    await tela.click('#desligar');
    await tela.waitForFunction(() => /desligado e apagado/.test(document.getElementById('msg').textContent), null, { timeout: 15000 });
    const antes = pedidos.length;
    await chamar();
    await painel.waitForTimeout(500);
    const e3 = await na();
    chk('"Desligar e apagar": some do navegador e para de anotar', e3.ligado === null && e3.dados === null
      && await painel.evaluate(() => /tipos de chamada: 0/.test(window.__demoiMapaFn.texto())) && pedidos.length === antes + 1, e3);
    await painel.reload();
    const e4 = await na();
    chk('depois de desligar, a página do painel volta a carregar sem o mapa', e4.fn === 'undefined' && e4.dados === null, e4);
    chk('nenhum erro na página do painel nem na tela da extensão', erros.length === 0 && errosTela.length === 0, { erros, errosTela });
    chk('o mapa não fez nenhum pedido próprio (só os 4 do teste)', pedidos.length === 4, pedidos);
  } catch (e) {
    chk('o teste rodou até o fim', false, String(e && e.stack || e).slice(0, 1500));
  } finally {
    if (ctx) await ctx.close().catch(() => {});
    fs.rmSync(perfil, { recursive: true, force: true });
  }
  for (const [s, n, i] of R) if (s !== 'ok') console.log('FALHA', n, String(i).slice(0, 2000));
  console.log(`RESULTADO ${R.filter((x) => x[0] === 'ok').length} ok / ${R.filter((x) => x[0] !== 'ok').length} falhas`);
  process.exit(R.some((x) => x[0] !== 'ok') ? 1 : 0);
})();
