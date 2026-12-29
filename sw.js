/* Plano Básico — Service Worker para PWA e Notificações em Segundo Plano */
const CACHE_NAME = 'plano-basico-pwa-v1';
const REMINDERS_CACHE_URL = './__plano_basico_reminders__.json';
const ICON_URL = './Screenshot%20at%20Dec%2029%2003-11-38.png';
const APP_URL = './Plano%20Basico%20Gemini.html';

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll([ICON_URL]).catch(() => {}))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

/* Recebe notificações Web Push mesmo com o app/navegador fechado */
self.addEventListener('push', (event) => {
  let payload = {
    title: 'Plano Básico',
    body: 'Você tem um lembrete agendado.',
    tag: 'plano-basico-push',
    url: APP_URL
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      payload = Object.assign(payload, parsed || {});
    } catch {
      const txt = event.data.text();
      if (txt) payload.body = txt;
    }
  }

  event.waitUntil(
    self.registration.showNotification(payload.title || 'Plano Básico', {
      body: payload.body || '',
      icon: payload.icon || ICON_URL,
      badge: payload.badge || ICON_URL,
      tag: payload.tag || 'plano-basico-push',
      renotify: true,
      vibrate: [180, 80, 180],
      data: { url: payload.url || APP_URL }
    })
  );
});

/* Ao tocar na notificação, abre ou foca o Plano Básico */
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || APP_URL;

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    })
  );
});

/* Sincronização periódica em segundo plano (Android Chrome PWA) */
self.addEventListener('periodicsync', (event) => {
  if (event.tag === 'plano-basico-reminders') {
    event.waitUntil(checkStoredRemindersInBackground());
  }
});

/* Mensagens vindas da página para sincronizar lembretes e disparar alertas via SW */
self.addEventListener('message', (event) => {
  const msg = event.data || {};
  if (msg.type === 'SYNC_REMINDERS' && Array.isArray(msg.reminders)) {
    event.waitUntil(
      caches.open(CACHE_NAME).then((cache) =>
        cache.put(
          REMINDERS_CACHE_URL,
          new Response(JSON.stringify({ updatedAt: Date.now(), reminders: msg.reminders }), {
            headers: { 'Content-Type': 'application/json' }
          })
        )
      )
    );
  } else if (msg.type === 'SHOW_NOTIFICATION' && msg.payload) {
    const p = msg.payload;
    event.waitUntil(
      self.registration.showNotification(p.title || 'Plano Básico', {
        body: p.body || '',
        icon: p.icon || ICON_URL,
        badge: ICON_URL,
        tag: p.tag || 'plano-basico-local',
        renotify: !!p.force,
        vibrate: [150, 70, 150],
        data: { url: APP_URL }
      })
    );
  }
});

async function checkStoredRemindersInBackground() {
  try {
    const cache = await caches.open(CACHE_NAME);
    const resp = await cache.match(REMINDERS_CACHE_URL);
    if (!resp) return;
    const data = await resp.json();
    const reminders = Array.isArray(data?.reminders) ? data.reminders : [];
    const now = Date.now();

    for (const item of reminders) {
      if (!item || !item.dueAt) continue;
      if (item.dueAt <= now && !item.sent) {
        await self.registration.showNotification(item.title || 'Lembrete — Plano Básico', {
          body: item.body || '',
          icon: ICON_URL,
          badge: ICON_URL,
          tag: item.tag || `bg-${item.id || now}`,
          vibrate: [180, 80, 180],
          data: { url: APP_URL }
        });
        item.sent = true;
      }
    }

    await cache.put(
      REMINDERS_CACHE_URL,
      new Response(JSON.stringify({ updatedAt: Date.now(), reminders }), {
        headers: { 'Content-Type': 'application/json' }
      })
    );
  } catch {
    // Ignora falhas silenciosas em segundo plano
  }
}
