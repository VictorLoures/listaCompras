// Service worker da Lista de Compras: deixa o app abrir sem internet.
// - Instalação: guarda no cache todos os arquivos do build (JS, CSS, fontes dos
//   ícones), então o app já funciona offline depois da primeira visita.
// - Navegação: tenta a rede, mas se ela não responder em poucos segundos (sinal
//   fraco no mercado) ou falhar, abre o index.html do cache.
// - Demais arquivos e fontes: servidos do cache e atualizados em segundo plano.

// Preenchidos pelo plugin "precacheDoBuild" do vite.config.js no build. A cada
// deploy o BUILD muda, o que troca o nome do cache e limpa o antigo.
const BUILD = "dev";
const ARQUIVOS_DO_BUILD = [];

const CACHE = `lista-compras-${BUILD}`;
const TEMPO_LIMITE_REDE = 3000;
const ESSENCIAIS = [
  "./",
  "./index.html",
  "./manifest.json",
  "./basket.svg",
  "./favicon.ico",
  "./logo192.png",
  "./logo512.png",
  ...ARQUIVOS_DO_BUILD,
];

self.addEventListener("install", (evento) => {
  evento.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(ESSENCIAIS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (evento) => {
  evento.waitUntil(
    caches
      .keys()
      .then((chaves) =>
        Promise.all(
          chaves
            .filter(
              (chave) => chave.startsWith("lista-compras-") && chave !== CACHE
            )
            .map((chave) => caches.delete(chave))
        )
      )
      .then(() => self.clients.claim())
  );
});

const podeCachear = (url) =>
  url.origin === self.location.origin ||
  url.hostname === "fonts.googleapis.com" ||
  url.hostname === "fonts.gstatic.com";

self.addEventListener("fetch", (evento) => {
  const { request } = evento;
  if (request.method !== "GET") {
    return;
  }

  if (request.mode === "navigate") {
    evento.respondWith(abrirPagina(evento));
    return;
  }

  const url = new URL(request.url);
  if (!podeCachear(url)) {
    return;
  }

  // Stale-while-revalidate.
  evento.respondWith(
    caches.open(CACHE).then((cache) =>
      buscarNoCache(cache, request, url).then((emCache) => {
        const daRede = fetch(request)
          .then((resposta) => {
            if (resposta.ok || resposta.type === "opaque") {
              cache.put(request, resposta.clone());
            }
            return resposta;
          })
          .catch(() => emCache);
        return emCache || daRede;
      })
    )
  );
});

// ignoreVary: alguns servidores mandam "Vary: Origin" e o pedido de um script
// module (com Origin) deixaria de bater com a cópia guardada na instalação.
// ignoreSearch (só para o próprio site): o CSS dos ícones pede a fonte com
// "?hash" no fim, mas a guardada na instalação não tem; os nomes dos arquivos
// do build já têm hash, então ignorar a query não mistura versões.
async function buscarNoCache(cache, request, url) {
  const exato = await cache.match(request, { ignoreVary: true });
  if (exato || url.origin !== self.location.origin) {
    return exato;
  }
  return cache.match(request, { ignoreVary: true, ignoreSearch: true });
}

// Rede primeiro, mas sem deixar o app preso carregando com sinal fraco: se a
// rede não responder em TEMPO_LIMITE_REDE, usa o index.html do cache.
async function abrirPagina(evento) {
  const daRede = fetch(evento.request).then((resposta) => {
    if (resposta.ok) {
      const copia = resposta.clone();
      evento.waitUntil(
        caches.open(CACHE).then((cache) => cache.put("./index.html", copia))
      );
    }
    return resposta;
  });

  const emCache = await caches.match("./index.html", { ignoreVary: true });
  if (!emCache) {
    return daRede;
  }

  const limite = new Promise((resolver) =>
    setTimeout(() => resolver(emCache), TEMPO_LIMITE_REDE)
  );
  return Promise.race([daRede.catch(() => emCache), limite]);
}
