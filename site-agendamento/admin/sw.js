/* Painel Demôi: recebe as notificações no celular, mesmo com o painel fechado.
   Não guarda nada em cache e não mexe na navegação: só mostra a notificação
   e, no toque, abre o painel no aviso certo. */
'use strict';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

const corta = (s, n) => { s = String(s == null ? '' : s); return s.length > n ? s.slice(0, n - 1) + '…' : s; };

// Só abre endereços do próprio painel
function destino(u) {
  try { const x = new URL(u || '/', self.location.origin); if (x.origin === self.location.origin) return x; } catch (e) { /* endereço inválido */ }
  return new URL('/', self.location.origin);
}

self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (x) { try { d = { b: e.data.text() }; } catch (y) { d = {}; } }
  if (!d || typeof d !== 'object') d = {};
  const op = {
    body: corta(d.b, 600),
    icon: '/icone-192.png',
    badge: '/badge-72.png',
    lang: 'pt-BR',
    data: { u: destino(d.u).href, i: d.i || null },
  };
  if (d.g) { op.tag = corta(d.g, 64); op.renotify = true; }
  e.waitUntil(self.registration.showNotification(corta(d.t || 'Painel Demôi', 120), op));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const d = e.notification.data || {};
  const alvo = destino(d.u);
  e.waitUntil((async () => {
    const janelas = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const j = janelas.find((c) => { try { return new URL(c.url).origin === self.location.origin; } catch (x) { return false; } });
    if (j) {
      try { await j.focus(); } catch (x) { /* o sistema não deixou trazer para a frente */ }
      j.postMessage({ tipo: 'aviso', id: d.i || null, url: alvo.pathname + alvo.search + alvo.hash });
      return;
    }
    if (self.clients.openWindow) await self.clients.openWindow(alvo.href);
  })());
});
