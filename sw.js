/* Rodagem: service worker (funciona sem internet depois da primeira visita) */
const CACHE = 'rodagem-3738909fb3';
const AUDIO = 'rodagem-audio'; // narração gravada: não é apagada nas atualizações
const ARQUIVOS = ['./', './index.html', './manifest.webmanifest', './icon-192.png', './icon-512.png', './icon-maskable-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ARQUIVOS)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('rodagem-') && k !== CACHE && k !== AUDIO).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
function comPrazo(p, ms) {
  return new Promise((ok, falha) => {
    const t = setTimeout(() => falha(new Error('sem sinal')), ms);
    p.then(v => { clearTimeout(t); ok(v); }, e => { clearTimeout(t); falha(e); });
  });
}
// apaga do celular as partes de áudio que o índice novo não usa mais
function limparAudio(resp) {
  resp.json().then(idx => {
    const usados = new Set();
    Object.values(idx).forEach(c => (c.partes || []).forEach(a => usados.add(a)));
    caches.open(AUDIO).then(c => c.keys().then(ks => ks.forEach(k => {
      const p = new URL(k.url).pathname;
      if (p.endsWith('.pack') && ![...usados].some(a => p.endsWith('/' + a))) c.delete(k);
    })));
  }).catch(() => {});
}
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  if (req.mode === 'navigate') {
    // Página: tenta a rede por 3 s (para pegar atualizações) e cai no que está salvo.
    e.respondWith(
      comPrazo(fetch(req), 3000)
        .then(resp => { if (resp && resp.ok) { const cp = resp.clone(); caches.open(CACHE).then(c => c.put('./index.html', cp)); } return resp; })
        .catch(() => caches.match('./index.html'))
    );
    return;
  }
  const url = new URL(req.url);
  if (url.pathname.indexOf('/audio/') !== -1) {
    if (url.pathname.endsWith('indice.json')) {
      // índice: rede primeiro (para achar narração nova), salvo como reserva
      e.respondWith(comPrazo(fetch(req), 4000)
        .then(resp => { if (resp.ok) { const cp = resp.clone(); limparAudio(resp.clone()); caches.open(AUDIO).then(c => c.put(url.pathname, cp)); } return resp; })
        .catch(() => caches.open(AUDIO).then(c => c.match(url.pathname)).then(r => r || new Response('{}', {headers: {'Content-Type': 'application/json'}}))));
    } else {
      // arquivos de áudio: guardados na primeira vez, depois saem do celular
      e.respondWith(caches.open(AUDIO).then(c => c.match(url.pathname).then(r => r || fetch(req).then(resp => { if (resp.ok) c.put(url.pathname, resp.clone()); return resp; }))));
    }
    return;
  }
  e.respondWith(caches.match(req, {ignoreSearch: true}).then(r => r || fetch(req)));
});
