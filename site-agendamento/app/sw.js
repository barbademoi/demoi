/* Site da Demôi: recebe os avisos no celular do cliente (horário marcado, lembrete, vaga na fila, mensalidade),
   mesmo com o site fechado. Não guarda nada em cache e não mexe na navegação: só mostra o aviso
   e, no toque, abre o site no lugar certo. */
'use strict';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

const corta = (s, n) => { s = String(s == null ? '' : s); return s.length > n ? s.slice(0, n - 1) + '…' : s; };

// Só abre endereços do próprio site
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
    icon: '/midia/app-192.png',
    badge: '/midia/badge-72.png',
    lang: 'pt-BR',
    data: { u: destino(d.u).href },
  };
  if (d.g) { op.tag = corta(d.g, 64); op.renotify = true; }
  // sempre mostra (o iPhone desliga os avisos de quem recebe sem mostrar)
  e.waitUntil(self.registration.showNotification(corta(d.t || 'Demôi', 120), op));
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
      j.postMessage({ tipo: 'aviso', url: alvo.pathname + alvo.search + alvo.hash });
      return;
    }
    if (self.clients.openWindow) await self.clients.openWindow(alvo.href);
  })());
});
