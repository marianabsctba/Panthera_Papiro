// Guarda o leitor para funcionar sem internet. Rede primeiro, cópia guardada quando não houver rede.
const CAIXA = 'papiro-2';
const ARQUIVOS = ['./', 'estilo.css', 'manifesto.webmanifest', 'img/icone.svg', 'fontes/MrDeHaviland-Regular.woff2',
  'nucleo/formato.js', 'nucleo/texto.js', 'externo/pdf.js', 'leitor/leitor.js', 'leitor/paginas.js', 'leitor/editor.js', 'leitor/editor-pdf.js', 'leitor/inicio.js'];

self.addEventListener('install', (e) => e.waitUntil(caches.open(CAIXA).then((c) => c.addAll(ARQUIVOS)).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(
  caches.keys().then((nomes) => Promise.all(nomes.filter((n) => n.startsWith('papiro-') && n !== CAIXA).map((n) => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request).then((r) => {
    if (r.ok && r.status === 200) { const copia = r.clone(); e.waitUntil(caches.open(CAIXA).then((c) => c.put(e.request, copia))); }
    return r;
  }).catch(async () => (await caches.match(e.request, { ignoreSearch: true })) || Response.error()));
});
