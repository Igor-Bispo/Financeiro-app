// Service Worker do Servo Finanças (produção) — enxuto:
// pré-cache só do essencial; bibliotecas pesadas (XLSX, jsPDF, OCR/PDF)
// e fontes entram no cache sob demanda, no primeiro uso real.
// Atualize VERSION sempre que modificar este arquivo: a ativação apaga
// os caches das versões anteriores (inclusive o pré-cache pesado antigo).
const VERSION = 'v7.0.0-20261227-sync-metas-cartoes-pagamento';
const STATIC_CACHE = `financeiro-static-${VERSION}`;
const DYNAMIC_CACHE = `financeiro-dynamic-${VERSION}`;
// Bibliotecas de CDN com versão fixa na URL: cache próprio, preservado
// entre versões do SW para o export/OCR seguir funcionando offline
// depois do primeiro uso, sem baixar tudo de novo a cada atualização.
const LIBS_CACHE = 'servo-financas-libs-v1';
const FOTO_CACHE = 'servo-financas-foto-compartilhada';
const LOGIN_CACHE = 'servo-login-callback';
const KEEP_CACHES = [STATIC_CACHE, DYNAMIC_CACHE, LIBS_CACHE, FOTO_CACHE, LOGIN_CACHE];
const MAX_CACHE_ITEMS = 60;

// Pré-cache essencial: casca do app, página offline, manifesto e o
// ícone usado em notificações/instalação. icon-512, apple-touch-icon,
// favicon e icon-48 não entram: o navegador/iOS busca quando precisa
// e o cacheFirst abaixo guarda na primeira busca.
const ASSETS = [
  '/',
  '/offline.html',
  '/manifest.json',
  '/icon-192.png'
];

// Sob demanda (nunca no install): só estas origens/caminhos de CDN são
// interceptados e cacheados no primeiro uso. Todo o resto cross-origin
// — Google/Firebase Auth em especial — vai direto para a rede.
const ON_DEMAND_LIBS = [
  // Exportação (BackupService carrega com import() ao exportar)
  'https://cdnjs.cloudflare.com/ajax/libs/xlsx/',
  'https://cdnjs.cloudflare.com/ajax/libs/jspdf/',
  // OCR de comprovante e leitura de PDF (fotoComprovante, ao usar foto/PDF)
  'https://cdn.jsdelivr.net/npm/tesseract.js@',
  'https://cdn.jsdelivr.net/npm/tesseract.js-core@',
  'https://cdn.jsdelivr.net/npm/pdfjs-dist@',
  'https://tessdata.projectnaptha.com/',
  // Fonte Inter (CSS + arquivos woff2)
  'https://fonts.googleapis.com/',
  'https://fonts.gstatic.com/'
];

const STATIC_EXTENSIONS = ['.css', '.js', '.woff2', '.woff', '.ttf', '.png', '.jpg', '.svg', '.ico'];
const NETWORK_ONLY_PATHS = ['/api/', '/auth/'];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(STATIC_CACHE)
      .then((cache) => Promise.allSettled(ASSETS.map((url) => cache.add(url))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((key) => !KEEP_CACHES.includes(key)).map((key) => caches.delete(key))
      ))
      .then(async () => {
        await self.clients.claim();
        const clients = await self.clients.matchAll();
        clients.forEach((client) => client.postMessage({ type: 'READY', version: VERSION }));
      })
  );
});

self.addEventListener('fetch', (e) => {
  const { request } = e;
  const url = new URL(request.url);

  // Login Google em modo redirect oficial (GIS ux_mode:'redirect'):
  // o Google faz POST (credential + g_csrf_token) para este endpoint
  // apos a escolha de conta em pagina inteira, sem popup. Nao ha
  // servidor (Functions exigiria Blaze), entao o service worker e o
  // endpoint: confere o CSRF double-submit quando o cookie vem no
  // request, guarda o token no aparelho e volta para o app, que
  // confere o nonce, apaga o token e entra no Firebase
  // (src/js/auth.js processGoogleIdentityCallback).
  if (request.method === 'POST' && url.pathname === '/auth/google-callback') {
    e.respondWith((async () => {
      try {
        const form = await request.formData();
        const credential = form.get('credential');
        const csrfBody = form.get('g_csrf_token');
        const cookie = request.headers.get('cookie') || '';
        const csrfCookie = (cookie.match(/(?:^|;\s*)g_csrf_token=([^;]+)/) || [])[1];
        if (csrfCookie && csrfBody && decodeURIComponent(csrfCookie) !== csrfBody) {
          return Response.redirect('/?entrar=erro-csrf', 303);
        }
        if (credential) {
          const cache = await caches.open(LOGIN_CACHE);
          await cache.put('/google-credential-pendente', new Response(JSON.stringify({
            credential: String(credential),
            selectBy: String(form.get('select_by') || ''),
            em: Date.now(),
          }), { headers: { 'Content-Type': 'application/json' } }));
          return Response.redirect('/?entrar=callback', 303);
        }
      } catch {}
      return Response.redirect('/?entrar=erro', 303);
    })());
    return;
  }

  // Foto compartilhada do WhatsApp (share target do manifest): guarda a
  // imagem no aparelho e volta para o app, que abre a prévia ao entrar.
  if (request.method === 'POST' && url.pathname === '/compartilhar-foto') {
    e.respondWith((async () => {
      try {
        const form = await request.formData();
        const foto = form.get('foto');
        if (foto && foto.size) {
          const cache = await caches.open(FOTO_CACHE);
          await cache.put('/foto-compartilhada-pendente', new Response(foto, {
            headers: { 'Content-Type': foto.type || 'image/jpeg', 'X-Servo-Foto-Em': String(Date.now()) },
          }));
        }
      } catch {}
      return Response.redirect('/?foto-compartilhada=1#/dashboard', 303);
    })());
    return;
  }

  if (request.method !== 'GET') return;

  // Cross-origin: só as bibliotecas/fontes sob demanda acima passam
  // pelo cache. NUNCA interceptar login/Google/Firebase Auth
  // (apis.google.com, accounts.google.com, identitytoolkit,
  // securetoken): vão direto para a rede, sem cache.
  if (url.origin !== self.location.origin) {
    if (ON_DEMAND_LIBS.some((prefix) => url.href.startsWith(prefix))) {
      e.respondWith(cacheFirst(request, LIBS_CACHE));
    }
    return;
  }

  if (url.pathname.startsWith('/__/') ||
      NETWORK_ONLY_PATHS.some((path) => url.pathname.startsWith(path))) return;

  if (url.pathname === '/manifest.json' || url.pathname === '/favicon.ico') {
    e.respondWith(staleWhileRevalidate(request));
  } else if (isStaticAsset(url.pathname)) {
    e.respondWith(cacheFirst(request, STATIC_CACHE));
  } else {
    // HTML/navegação: rede primeiro (app sempre atualizado quando
    // online), com a casca pré-cacheada como fallback offline.
    e.respondWith(networkFirstWithFallback(request));
  }
});

function isStaticAsset(pathname) {
  return pathname.startsWith('/assets/') ||
    STATIC_EXTENSIONS.some((ext) => pathname.endsWith(ext));
}

async function cacheFirst(request, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  if (cached) return cached;
  // no-cache: ícone sem hash no nome não pode vir velho do cache HTTP.
  const response = await fetch(request, { cache: 'no-cache' });
  // opaque (status 0): script de CDN sem CORS; também pode guardar.
  if (response.ok || response.type === 'opaque') {
    await putAndTrim(cache, request, response.clone());
  }
  return response;
}

async function staleWhileRevalidate(request) {
  const cache = await caches.open(DYNAMIC_CACHE);
  const cached = await cache.match(request);
  const update = fetch(request, { cache: 'no-cache' })
    .then(async (response) => {
      if (response.ok) await putAndTrim(cache, request, response.clone());
      return response;
    })
    .catch((error) => cached || Promise.reject(error));
  return cached || update;
}

async function networkFirstWithFallback(request) {
  try {
    const response = await fetch(request, { cache: 'no-cache' });
    if (response.ok) {
      const cache = await caches.open(DYNAMIC_CACHE);
      await putAndTrim(cache, request, response.clone());
    }
    return response;
  } catch (error) {
    const cached = (await (await caches.open(STATIC_CACHE)).match(request)) ||
      (await (await caches.open(DYNAMIC_CACHE)).match(request));
    if (cached) return cached;
    if (request.destination === 'document') {
      // Casca do app cobre /index.html e rotas internas offline.
      return (await caches.match('/')) || caches.match('/offline.html');
    }
    throw error;
  }
}

async function putAndTrim(cache, request, response) {
  try {
    await cache.put(request, response);
    const keys = await cache.keys();
    if (keys.length > MAX_CACHE_ITEMS) {
      await Promise.all(keys.slice(0, keys.length - MAX_CACHE_ITEMS).map((key) => cache.delete(key)));
    }
  } catch {}
}

self.addEventListener('message', (e) => {
  const data = e.data || {};
  if (data.type === 'SKIP_WAITING' || data.action === 'skipWaiting') {
    self.skipWaiting();
  } else if (data.type === 'UPDATE_CONTENT') {
    e.waitUntil(self.clients.matchAll().then((clients) => {
      clients.forEach((client) => client.postMessage({ type: 'UPDATE_AVAILABLE', timestamp: Date.now() }));
    }));
  } else if (data.action === 'clearCache') {
    e.waitUntil(caches.delete(DYNAMIC_CACHE));
  } else if (data.action === 'getCacheStatus' && e.ports[0]) {
    e.ports[0].postMessage({ static: STATIC_CACHE, dynamic: DYNAMIC_CACHE, version: VERSION });
  }
});

self.addEventListener('push', (e) => {
  let data = {};
  try { data = e.data ? e.data.json() : {}; } catch {}
  e.waitUntil(self.registration.showNotification(data.title || 'Servo Finanças', {
    body: data.body,
    icon: '/icon-192.png',
    badge: '/icon-192.png',
    vibrate: [100, 50, 100],
    data: { url: data.url || '/' }
  }));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(clients.openWindow((e.notification.data && e.notification.data.url) || '/'));
});
