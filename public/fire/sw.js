/* Demôi Fire · service worker dos avisos do admin.
 *
 * Separado do /sw.js do BarberMeta de propósito: a inscrição criada aqui é só
 * do app Demôi Fire. No iPhone cada app da tela de início guarda as suas, e o
 * aviso aparece com o ícone do app que se inscreveu. Venda, reembolso, Pix
 * para aprovar e o fechamento das 8h chegam só aqui, e não repetem no
 * BarberMeta, no Tarefix nem no Extrafix.
 *
 * Não faz cache de nada: a Central é dado vivo.
 */

self.addEventListener('install', () => {
  self.skipWaiting()
})

self.addEventListener('activate', (evento) => {
  evento.waitUntil(self.clients.claim())
})

self.addEventListener('push', (evento) => {
  let dado = {}
  try {
    dado = evento.data ? evento.data.json() : {}
  } catch (e) {
    dado = {}
  }

  const titulo = dado.titulo || 'Demôi Fire'
  const opcoes = {
    body: dado.corpo || '',
    icon: dado.icone || '/fire/icone-192.png',
    badge: '/fire/icone-192.png',
    // a mesma venda nunca empilha duas vezes
    tag: dado.tag || 'demoi-fire',
    renotify: true,
    data: { url: dado.url || '/admin/vendas' },
  }

  evento.waitUntil(self.registration.showNotification(titulo, opcoes))
})

self.addEventListener('notificationclick', (evento) => {
  evento.notification.close()
  const destino = (evento.notification.data && evento.notification.data.url) || '/admin/vendas'

  evento.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((abas) => {
      for (const aba of abas) {
        if (aba.url.includes(self.location.origin) && 'focus' in aba) {
          aba.focus()
          if ('navigate' in aba) return aba.navigate(destino)
          return
        }
      }
      return self.clients.openWindow(destino)
    }),
  )
})
