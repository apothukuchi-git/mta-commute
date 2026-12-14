// Offline shell for the commute pages. Same-origin files only: MTA feed requests go straight
// to the network, and the page keeps its own saved copy of the last good trains.
const CACHE = "mta-commute-v2";
const SHELL = [
  "./", "./index.html", "./style.css", "./routes.js", "./planner.js", "./app.js", "./schedule.json",
  "./hoyt-to-51st.html", "./union-sq-to-51st.html", "./51st-lex-to-hoyt.html", "./hoyt-to-14st.html", "./14st-to-hoyt.html",
];
const NETWORK_WAIT_MS = 4000;

self.addEventListener("install", (event) => {
  const fresh = SHELL.map((url) => new Request(url, { cache: "reload" }));
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(fresh)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET" || url.origin !== self.location.origin) return;
  event.respondWith(networkFirst(event.request));
});

// Fresh copy when the network answers quickly; the cached copy when it doesn't or is down.
// no-cache revalidates with GitHub Pages instead of trusting its 10-minute max-age, so a new
// deploy shows up on the next load; an unchanged file costs only a 304. Fetching by URL because a
// navigation request can't be copied with new options.
// A Pages deploy can briefly serve a file as an empty 200, and the browser's HTTP cache then keeps
// answering revalidation with that empty copy. An empty answer is never kept: refetch it past the
// HTTP cache, and fall back to the cached copy if it is still empty.
async function networkFirst(request) {
  const cache = await caches.open(CACHE);
  const network = fetchNonEmpty(request.url).then((response) => {
    cache.put(request, response.clone());
    return response;
  });
  const cached = await cache.match(request, { ignoreSearch: true });
  if (!cached) return network.catch(() => fetch(request.url));
  const timeout = new Promise((resolve) => setTimeout(() => resolve(cached), NETWORK_WAIT_MS));
  return Promise.race([network.catch(() => cached), timeout]);
}

async function fetchNonEmpty(url) {
  for (const mode of ["no-cache", "reload"]) {
    const response = await fetch(url, { cache: mode });
    if (!response.ok) throw new Error(`${url}: ${response.status}`);
    if ((await response.clone().arrayBuffer()).byteLength > 0) return response;
  }
  throw new Error(`${url}: empty response`);
}
