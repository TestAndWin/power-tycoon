// Prints the base image for the Docker build: the newest Alpine image of the pinned Node major version
// that has been on Docker Hub for at least COOLDOWN_DAYS days, as "node:<tag>@<digest>".
// Falls back to the pinned image (argument) if nothing newer is old enough or Docker Hub does not answer.
// Run by deploy.sh inside the pinned image, so the server needs nothing but Docker.
const COOLDOWN_DAYS = 7;
const PAGES = 3;
const HUB = process.env.HUB_URL ?? 'https://hub.docker.com';

const pinned = process.argv[2] ?? '';
const pin = /^node:(\d+)\.(\d+)\.(\d+)-alpine[\d.]*@sha256:[0-9a-f]{64}$/.exec(pinned);
if (!pin) {
  console.error(`Not a pinned node image: "${pinned}"`);
  process.exit(1);
}
const major = pin[1];
const rank = (m) => Number(m[1]) * 1e6 + Number(m[2]) * 1e3 + Number(m[3]);

async function newestMature() {
  const cutoff = Date.now() - COOLDOWN_DAYS * 86400_000;
  let best = null;
  for (let page = 1; page <= PAGES; page++) {
    const url = `${HUB}/v2/repositories/library/node/tags?name=${major}.&page_size=100&page=${page}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(15_000) });
    if (!res.ok) throw new Error(`Docker Hub answered ${res.status}`);
    const { results, next } = await res.json();
    for (const t of results) {
      const m = /^(\d+)\.(\d+)\.(\d+)-alpine$/.exec(t.name);
      if (!m || m[1] !== major || !/^sha256:[0-9a-f]{64}$/.test(t.digest ?? '')) continue;
      // a rebuilt tag gets a new date, so it has to wait again; an unreadable date counts as too new
      if (!(Date.parse(t.last_updated) <= cutoff)) continue;
      if (!best || rank(m) > best.rank) best = { rank: rank(m), image: `node:${t.name}@${t.digest}` };
    }
    if (!next) break;
  }
  return best;
}

let image = pinned;
try {
  const best = await newestMature();
  // the same version may have been rebuilt with a newer Alpine; an older one is never used
  if (best && best.rank >= rank(pin)) image = best.image;
} catch (e) {
  console.error(`Using the pinned base image: ${e.message}`);
}
console.log(image);
