// Receptor de notificações do painel (admin/sw.js) rodando num "navegador" de mentira:
// mostra a notificação certa e, no toque, abre o painel no aviso (nunca fora do painel).
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ARQ = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'admin', 'sw.js');
const ORIGEM = 'https://demoi-painel.vercel.app';
const R = [];
const chk = (nome, cond, info) => R.push([cond ? 'ok' : 'FALHA', nome, cond ? '' : JSON.stringify(info)]);

function carregar(janelas = []) {
  const ouvintes = {}, mostradas = [], abertas = [], esperas = [];
  const self = {
    location: { origin: ORIGEM },
    addEventListener: (t, f) => { ouvintes[t] = f; },
    skipWaiting: () => { self.pulou = true; },
    registration: { showNotification: async (t, op) => { mostradas.push({ t, op }); } },
    clients: {
      claim: async () => { self.assumiu = true; },
      matchAll: async (o) => { self.busca = o; return janelas; },
      openWindow: async (u) => { abertas.push(u); },
    },
  };
  vm.runInNewContext(fs.readFileSync(ARQ, 'utf8'), { self, URL, console, String, JSON, Object });
  const disparar = (tipo, ev) => { ev.waitUntil = (p) => esperas.push(p); ouvintes[tipo](ev); return Promise.all(esperas.splice(0)); };
  return { self, ouvintes, mostradas, abertas, disparar };
}
const dados = (obj) => ({ json: () => (typeof obj === 'string' ? JSON.parse(obj) : obj), text: () => (typeof obj === 'string' ? obj : JSON.stringify(obj)) });
function janela(url) {
  const j = { url, focou: 0, msgs: [] };
  j.focus = async () => { j.focou++; return j; };
  j.postMessage = (m) => j.msgs.push(m);
  return j;
}

// instala e assume o painel na hora (versão nova vale sem fechar o app)
{
  const w = carregar();
  w.ouvintes.install({}); chk('instala e já vale (skipWaiting)', w.self.pulou === true);
  await w.disparar('activate', {}); chk('assume as abas abertas (clients.claim)', w.self.assumiu === true);
  chk('não intercepta a navegação (sem fetch)', !w.ouvintes.fetch, Object.keys(w.ouvintes));
}
// notificação comum
{
  const w = carregar();
  await w.disparar('push', { data: dados({ t: 'Novo agendamento pelo site', b: 'Ana · Corte · qui 24/12 10:00 · Davi', u: '/?aviso=42', g: 'n42', i: 42 }) });
  const n = w.mostradas[0] || { op: {} };
  chk('mostra título e texto', n.t === 'Novo agendamento pelo site' && n.op.body === 'Ana · Corte · qui 24/12 10:00 · Davi', n);
  chk('ícone e selo do painel', n.op.icon === '/icone-192.png' && n.op.badge === '/badge-72.png', n.op);
  chk('mesma etiqueta substitui e avisa de novo', n.op.tag === 'n42' && n.op.renotify === true, n.op);
  chk('guarda para onde ir no toque', n.op.data.u === ORIGEM + '/?aviso=42' && n.op.data.i === 42, n.op.data);
}
// sem etiqueta não pode ter renotify (o Chrome recusa a notificação)
{
  const w = carregar();
  await w.disparar('push', { data: dados({ t: 'Notificações ligadas', b: 'Pronto!', u: '/' }) });
  const op = (w.mostradas[0] || {}).op || {};
  chk('sem etiqueta: sem renotify', !('tag' in op) && !('renotify' in op), op);
}
// conteúdo estranho ou vazio ainda mostra algo (o navegador exige mostrar toda notificação)
{
  const w = carregar();
  await w.disparar('push', { data: { json: () => { throw new Error('não é JSON'); }, text: () => 'texto solto' } });
  await w.disparar('push', { data: null });
  await w.disparar('push', { data: dados('null') });
  const [a, b, c] = w.mostradas;
  chk('texto que não é JSON vira o corpo', a && a.t === 'Painel Demôi' && a.op.body === 'texto solto', a);
  chk('sem dados: título padrão', b && b.t === 'Painel Demôi' && b.op.body === '', b);
  chk('"null": título padrão', c && c.t === 'Painel Demôi', c);
}
// títulos e textos longos são cortados; endereço de fora vira o início do painel
{
  const w = carregar();
  await w.disparar('push', { data: dados({ t: 'T'.repeat(300), b: 'B'.repeat(900), u: 'https://site-malicioso.example/roubo', g: 'g'.repeat(100) }) });
  const op = w.mostradas[0].op;
  chk('título até 120 letras', w.mostradas[0].t.length === 120 && w.mostradas[0].t.endsWith('…'), w.mostradas[0].t.length);
  chk('texto até 600 letras', op.body.length === 600, op.body.length);
  chk('etiqueta até 64 letras', op.tag.length === 64, op.tag.length);
  chk('endereço de outro site vira o painel', op.data.u === ORIGEM + '/', op.data.u);
  const w2 = carregar();
  await w2.disparar('push', { data: dados({ t: 'x', u: 'javascript:alert(1)' }) });
  chk('javascript: também vira o painel', w2.mostradas[0].op.data.u === ORIGEM + '/', w2.mostradas[0].op.data.u);
}
// toque com o painel aberto: traz para a frente e manda abrir o aviso (sem abrir outra janela)
{
  const outra = janela('https://outro.example/'), painel = janela(ORIGEM + '/#config');
  const w = carregar([outra, painel]);
  let fechou = false;
  await w.disparar('notificationclick', { notification: { data: { u: ORIGEM + '/?aviso=7', i: 7 }, close: () => { fechou = true; } } });
  chk('fecha a notificação', fechou);
  chk('procura as janelas do painel (inclusive as que ainda não controla)', w.self.busca && w.self.busca.type === 'window' && w.self.busca.includeUncontrolled === true, w.self.busca);
  chk('traz o painel para a frente', painel.focou === 1 && outra.focou === 0);
  chk('manda abrir o aviso 7', painel.msgs.length === 1 && painel.msgs[0].tipo === 'aviso' && painel.msgs[0].id === 7 && painel.msgs[0].url === '/?aviso=7', painel.msgs);
  chk('não abre outra janela', w.abertas.length === 0, w.abertas);
}
// toque com o painel fechado: abre o painel já no aviso
{
  const w = carregar([janela('https://outro.example/')]);
  await w.disparar('notificationclick', { notification: { data: { u: ORIGEM + '/#relatorio', i: null }, close() {} } });
  chk('abre o painel no endereço do aviso', w.abertas.length === 1 && w.abertas[0] === ORIGEM + '/#relatorio', w.abertas);
  const w2 = carregar([]);
  await w2.disparar('notificationclick', { notification: { data: { u: 'https://site-malicioso.example/' }, close() {} } });
  chk('nunca abre outro site', w2.abertas[0] === ORIGEM + '/', w2.abertas);
  const w3 = carregar([]);
  await w3.disparar('notificationclick', { notification: { data: null, close() {} } });
  chk('sem dados: abre o início do painel', w3.abertas[0] === ORIGEM + '/', w3.abertas);
}

console.log(R.map((r) => r.filter(Boolean).join(' | ')).join('\n'));
console.log('\nRESULTADO: ' + R.filter((r) => r[0] === 'ok').length + ' ok / ' + R.filter((r) => r[0] !== 'ok').length + ' falhas');
