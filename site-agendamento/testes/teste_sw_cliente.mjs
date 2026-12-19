// Receptor de avisos do site do cliente (app/sw.js) rodando num "navegador" de mentira:
// mostra o aviso certo e, no toque, abre o site no lugar do aviso (nunca fora do site).
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ARQ = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'app', 'sw.js');
const ORIGEM = 'https://agendar.demoibarbearia.com.br';
const R = [];
const chk = (nome, cond, info) => R.push([cond ? 'ok' : 'FALHA', nome, cond ? '' : JSON.stringify(info)]);

function carregar(janelas = [], semOpenWindow = false) {
  const ouvintes = {}, mostradas = [], abertas = [], esperas = [];
  const self = {
    location: { origin: ORIGEM },
    addEventListener: (t, f) => { ouvintes[t] = f; },
    skipWaiting: () => { self.pulou = true; },
    registration: { showNotification: async (t, op) => { mostradas.push({ t, op }); } },
    clients: {
      claim: async () => { self.assumiu = true; },
      matchAll: async (o) => { self.busca = o; return janelas; },
      openWindow: semOpenWindow ? undefined : async (u) => { abertas.push(u); },
    },
  };
  vm.runInNewContext(fs.readFileSync(ARQ, 'utf8'), { self, URL, console, String, JSON, Object });
  const disparar = (tipo, ev) => { ev.waitUntil = (p) => esperas.push(p); ouvintes[tipo](ev); return Promise.all(esperas.splice(0)); };
  return { self, ouvintes, mostradas, abertas, disparar };
}
const dados = (obj) => ({ json: () => (typeof obj === 'string' ? JSON.parse(obj) : obj), text: () => (typeof obj === 'string' ? obj : JSON.stringify(obj)) });
function janela(url, focoFalha = false) {
  const j = { url, focou: 0, msgs: [] };
  j.focus = async () => { j.focou++; if (focoFalha) throw new Error('o sistema não deixou'); return j; };
  j.postMessage = (m) => j.msgs.push(m);
  return j;
}

// instala e já vale (versão nova sem fechar o app); não mexe na navegação nem guarda cache
{
  const w = carregar();
  w.ouvintes.install({}); chk('instala e já vale (skipWaiting)', w.self.pulou === true);
  await w.disparar('activate', {}); chk('assume as abas abertas (clients.claim)', w.self.assumiu === true);
  chk('não intercepta a navegação (sem fetch)', !w.ouvintes.fetch, Object.keys(w.ouvintes));
  const src = fs.readFileSync(ARQ, 'utf8');
  chk('não usa cache', !/caches\s*\.|CacheStorage/.test(src));
}
// aviso de horário (lembrete): título, texto, ícone do app e para onde ir
{
  const w = carregar();
  await w.disparar('push', { data: dados({ t: 'Seu horário é daqui a 2 horas', b: 'Corte · hoje 15:00 com Davi', u: '/?horarios=1', g: 'ag-9' }) });
  const n = w.mostradas[0] || { op: {} };
  chk('mostra título e texto', n.t === 'Seu horário é daqui a 2 horas' && n.op.body === 'Corte · hoje 15:00 com Davi', n);
  chk('ícone e selo do app do cliente', n.op.icon === '/midia/app-192.png' && n.op.badge === '/midia/badge-72.png', n.op);
  chk('em português', n.op.lang === 'pt-BR', n.op);
  chk('mesma etiqueta substitui e avisa de novo', n.op.tag === 'ag-9' && n.op.renotify === true, n.op);
  chk('guarda para onde ir no toque', n.op.data.u === ORIGEM + '/?horarios=1', n.op.data);
}
// vaga na fila: o endereço com o dia e o profissional vai inteiro
{
  const w = carregar();
  const u = '/?vaga=2026-12-21&prof=0f8fad5b-d9cb-469f-a165-70867728950e';
  await w.disparar('push', { data: dados({ t: 'Abriu um horário!', b: 'seg 21/12 às 10:00 com Davi', u, g: 'fila-3' }) });
  chk('aviso da fila leva ao dia e ao profissional', w.mostradas[0].op.data.u === ORIGEM + u, w.mostradas[0].op.data);
}
// sem etiqueta não pode ter renotify (o Chrome recusa a notificação)
{
  const w = carregar();
  await w.disparar('push', { data: dados({ t: 'Notificações ligadas ✓', b: 'Pronto!', u: '/' }) });
  const op = (w.mostradas[0] || {}).op || {};
  chk('sem etiqueta: sem renotify', !('tag' in op) && !('renotify' in op), op);
}
// conteúdo estranho ou vazio ainda mostra algo (o iPhone desliga os avisos de quem recebe sem mostrar)
{
  const w = carregar();
  await w.disparar('push', { data: { json: () => { throw new Error('não é JSON'); }, text: () => 'texto solto' } });
  await w.disparar('push', { data: null });
  await w.disparar('push', { data: dados('null') });
  await w.disparar('push', { data: dados('"só texto"') });
  const [a, b, c, d] = w.mostradas;
  chk('texto que não é JSON vira o corpo', a && a.t === 'Demôi' && a.op.body === 'texto solto', a);
  chk('sem dados: título padrão', b && b.t === 'Demôi' && b.op.body === '', b);
  chk('"null": título padrão', c && c.t === 'Demôi', c);
  chk('JSON que não é objeto: título padrão', d && d.t === 'Demôi' && d.op.body === '', d);
  chk('sempre mostra um aviso por envio', w.mostradas.length === 4, w.mostradas.length);
}
// títulos e textos longos são cortados; endereço de fora vira o início do site
{
  const w = carregar();
  await w.disparar('push', { data: dados({ t: 'T'.repeat(300), b: 'B'.repeat(900), u: 'https://site-malicioso.example/roubo', g: 'g'.repeat(100) }) });
  const op = w.mostradas[0].op;
  chk('título até 120 letras', w.mostradas[0].t.length === 120 && w.mostradas[0].t.endsWith('…'), w.mostradas[0].t.length);
  chk('texto até 600 letras', op.body.length === 600, op.body.length);
  chk('etiqueta até 64 letras', op.tag.length === 64, op.tag.length);
  chk('endereço de outro site vira o início', op.data.u === ORIGEM + '/', op.data.u);
  const w2 = carregar();
  await w2.disparar('push', { data: dados({ t: 'x', u: 'javascript:alert(1)' }) });
  chk('javascript: também vira o início', w2.mostradas[0].op.data.u === ORIGEM + '/', w2.mostradas[0].op.data.u);
  const w3 = carregar();
  await w3.disparar('push', { data: dados({ t: 'x', u: '//site-malicioso.example/x' }) });
  chk('endereço sem protocolo de outro site vira o início', w3.mostradas[0].op.data.u === ORIGEM + '/', w3.mostradas[0].op.data.u);
}
// toque com o site aberto: traz para a frente e manda ir para o aviso (sem abrir outra janela)
{
  const outra = janela('https://outro.example/'), site = janela(ORIGEM + '/');
  const w = carregar([outra, site]);
  let fechou = false;
  await w.disparar('notificationclick', { notification: { data: { u: ORIGEM + '/?horarios=1' }, close: () => { fechou = true; } } });
  chk('fecha a notificação', fechou);
  chk('procura as janelas do site (inclusive as que ainda não controla)', w.self.busca && w.self.busca.type === 'window' && w.self.busca.includeUncontrolled === true, w.self.busca);
  chk('traz o site para a frente', site.focou === 1 && outra.focou === 0);
  chk('manda ir para Meus horários', site.msgs.length === 1 && site.msgs[0].tipo === 'aviso' && site.msgs[0].url === '/?horarios=1' && !('id' in site.msgs[0]), site.msgs);
  chk('não abre outra janela', w.abertas.length === 0, w.abertas);
}
// se o sistema não deixar trazer para a frente, ainda manda o aviso para a janela
{
  const site = janela(ORIGEM + '/?origem=app', true);
  const w = carregar([site]);
  await w.disparar('notificationclick', { notification: { data: { u: ORIGEM + '/?pagar=1' }, close() {} } });
  chk('sem foco, ainda manda ir para a mensalidade', site.msgs.length === 1 && site.msgs[0].url === '/?pagar=1', site.msgs);
}
// toque com o site fechado: abre o site já no aviso
{
  const w = carregar([janela('https://outro.example/')]);
  await w.disparar('notificationclick', { notification: { data: { u: ORIGEM + '/?pagar=1' }, close() {} } });
  chk('abre o site no endereço do aviso', w.abertas.length === 1 && w.abertas[0] === ORIGEM + '/?pagar=1', w.abertas);
  const w2 = carregar([]);
  await w2.disparar('notificationclick', { notification: { data: { u: 'https://site-malicioso.example/' }, close() {} } });
  chk('nunca abre outro site', w2.abertas[0] === ORIGEM + '/', w2.abertas);
  const w3 = carregar([]);
  await w3.disparar('notificationclick', { notification: { data: null, close() {} } });
  chk('sem dados: abre o início do site', w3.abertas[0] === ORIGEM + '/', w3.abertas);
  const w4 = carregar([], true);
  let erro = null;
  try { await w4.disparar('notificationclick', { notification: { data: { u: '/' }, close() {} } }); } catch (e) { erro = e; }
  chk('navegador sem openWindow não quebra', erro === null, String(erro));
}

console.log(R.map((r) => r.filter(Boolean).join(' | ')).join('\n'));
console.log('\nRESULTADO: ' + R.filter((r) => r[0] === 'ok').length + ' ok / ' + R.filter((r) => r[0] !== 'ok').length + ' falhas');
