// The website wallet's offline helper. It keeps one whole version of the wallet, so it opens without a connection (it can
// show the locked wallet and its address; sending needs the node). It never stores anything from /api, and never touches the
// wallet file, which lives in IndexedDB.
// Every file of this version and its hash, filled in by the build. The first is the page itself.
/* files */
const CACHE = 'nostra-wallet-3ad5d44812880b55';
const WORKER = '/ui/js/keys-worker.js?v=4f1d239cdd6c9288';
const FILES = {
 "/": "sha384-YQikiuZgL6mm4/NRkwzkheEmbjuCnzrYy0wYcDanbShbZX15REOR0q4HSDYjuvFl",
 "/chain/address.js": "sha384-S3uCze0pvFTSP5D8udTLTd++NGYu8g0O1vMEqSlNvSMlTD21TztwLBsYFBv9SZFv",
 "/chain/backup.js": "sha384-Syw4TPGbHyNhGUkLtRhFIPbkjlpx7P9fVI+llVqHSyFummGLoFPBzb3S5+1VnsSI",
 "/chain/bytes.js": "sha384-f9ktmUPNRkc5q5Tn5Ip8Bwh9BRVBqO9Bltc4SmmjiV/u2ISqT09bf2I8tO6dHQgg",
 "/chain/payment.js": "sha384-fMIMUQ7iC9XNoCkQ1v19yNM4TL1UdNhW88PU0IVkOH6A922vFxaiY2/cnz5CIrYB",
 "/chain/refused.js": "sha384-Wkt9Khh98FfUsBK4Y1gsj/2/+PdakOVqaoBpZ0zOQ0KAx3M8x3rRF+BJv2IYNvxQ",
 "/chain/rules.js": "sha384-iyFyOdkEBvLavep4zxzaoxBjSYGpQXmeDnMuq51ZwxSX3a66wnXG818X692xL0N0",
 "/chain/scrypt.js": "sha384-Fgi1hwG/t2rq9QI8Lx+lteHcm4tN0Vacmok02kb4/MLb8VtCtMnxTqFFWbSJYmxZ",
 "/clavis/vendor/curves/abstract/fft.js": "sha384-BhhrVK9q8Q/ZSggdCXKcsDdWI95d1YMTRlhDT/+x3xiTKgWWWw2ird6lgr+1oJ1u",
 "/clavis/vendor/curves/abstract/modular.js": "sha384-82uDC/BX6Z1igdN8CQhLzmHmUoYUx2Dx5RKwlpYTlaPMdQ5nsKrokOSb8CJd2oIJ",
 "/clavis/vendor/curves/utils.js": "sha384-BFUOjEF7uUm16A2m5WsoVqtI/s0aJM5eQ6OgbvhXmDJUlyqQerml7bsk4WYnvIPD",
 "/clavis/vendor/hashes/_md.js": "sha384-NB7SXBZtU3URJlOAPhjmQ4Jh01GerAZuW3SBnh5rZjNdfAi6hT9SSz/8fz8tdxkx",
 "/clavis/vendor/hashes/_u64.js": "sha384-SPLtaj6mblQ3NtLCy4eidRByUQWvhD8+J1MpyW8ejRRfwyGrzdElsKxcrcBmGjZY",
 "/clavis/vendor/hashes/hmac.js": "sha384-T+vGWnGryWubEFH8lQdk8LN00eOX+mpsmHwdXuC6L6KIIn46POY/2hauzVrdjZNH",
 "/clavis/vendor/hashes/legacy.js": "sha384-0jB24bW9lAVeQ6N+1J5hDmWtio1Pn5vx3+RMWQ8C6TUHpnILHsRDC0RdvP99O52Q",
 "/clavis/vendor/hashes/sha2.js": "sha384-YXgpTrphhgj/WMtfF9PcPZQOE57vqATkv4wTjdFflOBTMR5ro2T6S/MkCc9vVH5q",
 "/clavis/vendor/hashes/sha3.js": "sha384-IT/CA0UQxCI3fLDdZcqKlKmr/XVBDPGkB4SxGvCqwmzqdmr35J4qqRxH5WsqYYtB",
 "/clavis/vendor/hashes/utils.js": "sha384-3Mwrwn3OKl3SRaNCPdVKndB+/9x8I65reUgPedf6MR8m08vxnQVNZehhVpNAerGy",
 "/clavis/vendor/post-quantum/_crystals.js": "sha384-9IypkmhFfl7xT4i5j3/hcJKBL8nbmt71hywy7XPfCNQaZj+c+FhMEfazquYLWDWJ",
 "/clavis/vendor/post-quantum/ml-dsa.js": "sha384-S8tQiwFGrJdCI06r/74wdGkXCh+2xDcWepH7A4ILXVQwg4Kfkb8uRgLXGNUParZd",
 "/clavis/vendor/post-quantum/slh-dsa.js": "sha384-rBdfqlWyuK+C+i1hYUNOCJJV8SwydVcDoMZ/VVR0grRVNp1HVNOEuY+/iEpNpG04",
 "/clavis/vendor/post-quantum/utils.js": "sha384-z6MifzxPalF1DtQ/GyicoQX2tAylvFy19k+d+icYUppAIVCEofpMzqkDvLs+ZzY7",
 "/core/accounts.js": "sha384-nPJkDyDN2flO00kOMwpfAJEQVzNT2C2VEF/ceOdSeqRmnZdH5E7aOz530ZTD3Sft",
 "/core/backup-words.js": "sha384-835EOt70tsNZyyy7/ZpoffcRrnE+qr6PQ9cvXMv/CGRDh4UuDqpQ5LhPtZ+BcsBo",
 "/core/book.js": "sha384-TKV/hrWcEVtqndI5VTF/j6NNfGRlnmynRkvY5+V0bUR829UyMVnQQX9J1Q5aTLmY",
 "/core/csv.js": "sha384-3kSHU0oVpGcKOEjRB3bULs4BeQ2tVDGcMfeHCwjs03bX1sGEksESnMIL7zQ0INzq",
 "/core/exposure.js": "sha384-qJ+pPueuXolqvFHFAjk+b/qtDSY9EoA8OTXDoQscyaV4Og9+XLnsnexNjO4aWRIY",
 "/core/fees.js": "sha384-h+7YhFEcAFZOO7M5fq3XoeQbjoThyNRXtqZM5ipY1g+ISTTNubIehX/J4SNf3Bof",
 "/core/fileproof.js": "sha384-Xae3YEoMIotnFyudwVtjUmvQDyutDG/aSmRjfFzDltFExI2Ww8X7FctNhWA2CYdr",
 "/core/history.js": "sha384-i/Yjv5Z/155ncI+XineuykWmQ7iOb0jjcbYlzhhCu4HnVhKIE5X4Zv6UTATJX5pQ",
 "/core/keychange.js": "sha384-zpAwIVoEhP//p34Dy+pbDcI5mjQO+6+nY+TnOSGKjOpum6z15Ocxwm6sf/R5b10f",
 "/core/minerule.js": "sha384-ShINIhLFD+cppYMfgaSppBDBqaVeo3Fh08tZkLFqFr3u0Or6XPjG9rOD57oXO6ki",
 "/core/money.js": "sha384-BsaMj1jh+GVMc0ihDKDdfktM9XTswHus0idP09FqIGyQGufl32D+azhD5h/qIm9H",
 "/core/networks.js": "sha384-Ux1uK53o994AmvOIehw7yE/GLMbLUbK5b4LsiEoG4cD40/5ewulaIlw6XlyX3qRC",
 "/core/node.js": "sha384-vjPSygtusA0ewpvKi5Aacm2DGXBEC7eDyikth6NytL7StShwdHpgY6vSJwd7sAtM",
 "/core/password.js": "sha384-KA3m03RxoLL7ffmHh475dhNTGTehgv3OYjpW+ZoxhcFYTSQFE0ZVYnxe5BNvxpRo",
 "/core/phrase.js": "sha384-v43je9Y/ZHDvDouXyjQtbc6OqDw5xXQ+Xk0o4UQZT5M9AeP6CyY14tD7TxipKNpn",
 "/core/qr.js": "sha384-FVXFOCxxDJqUIB0JcCb4eczfnHbW251rFEbcG2V+bGhkj3428TbRTHhsSiCS+Qb7",
 "/core/recovery.js": "sha384-aRcXIPBZaKY3NKZJ2WWc1qfr4fwuz7y0jO4lu/6+IfcedqWqR9jzO8lVLx7POeau",
 "/core/trust.js": "sha384-PcoLkptTzjMv+6FTpCZITNQWkkcWMJiXUdBRPXz/VfwLfQEOenN0LSvDHjkOpFop",
 "/core/vault.js": "sha384-Zu4WHE5qDQhspxRteZarSACD2zVhJiKynkws/beOhLVZDlLXESO3BZ6BWzgPteEW",
 "/core/words.js": "sha384-MgI+RKRxoJ0HdyuLotF3NvXN2qVAmECqyYvMmU3sKB0dfuP4qmohi3jqDu7AVS0Y",
 "/ui/buttons.js": "sha384-B/SiwJ5dcIiIl6SXKby5hzKt/uLkd212RdprgbePGjocsHHHjpsOe2j0HWNUv3X9",
 "/ui/js/app.js": "sha384-9u7XVk/zKScflewczWDW+kLa/N5rWGvqHunUZBim5/MDcOtRlDrV4OkOJiQ/TsmS",
 "/ui/js/boot-theme.js": "sha384-n6I9S1zgIsN6evlqkeJmz6uxNBLhPuh9gsHVRgpbcMtTxHgJepiRBAp0wz+ksRHO",
 "/ui/js/charts.js": "sha384-cFaH8dE+uCpdeZoTM8aCSHjL0DX3cSxcs/ZgmMRqvZzWWAntPQ1gww5Ge9RGlVFl",
 "/ui/js/dom.js": "sha384-YoF/bMUlWMbnr/iO6c52qSMmqW8FLkoCqsKUU8ZKPDT6gqio66vBToiTgxIIWOxz",
 "/ui/js/host.js": "sha384-50FKZwtQOQjabQbra1Rj0th2zDC3T5RMyWFVoD585oFwx0GWpwcWUKTYf6sxv1KU",
 "/ui/js/idb.js": "sha384-tpjCHFIdHcfhFEWggrcfUEr8HjS9f46HozYB8+ZRHuROuBFkZizaiZ4S0eIhMxmy",
 "/ui/js/keys-worker.js": "sha384-eW3rLf+Ss0BHjkeuZ+OEXkuyXDg68HvFxEYWP5acc2MKtAEyngf+onwq7rafrsnB",
 "/ui/js/keys.js": "sha384-yN23SNXR9C36JBWJt/76utOoYUs1/ovo1jtEyv51nPypCu3FmxfJKF4SC1ZLQlAU",
 "/ui/js/load.js": "sha384-zLoVK4KzCFpF1zqWCDp/DJTuXGkpGaHfZ+8ABkPfHIKKJubdBnUAD5+u2mVutnCy",
 "/ui/js/mine-worker.js": "sha384-8dAqGqKIoISrEeB85m78XlVDOeONObOkOCaLgpkYSny78LAQfo+o0kIcS1Qz06So",
 "/ui/js/minerule.js": "sha384-Acq7oI2Vk20s/7H2N4uidsZGqB07gvPCvZ1CidQ24XEhaRT18qdK/oDpC89Sh10W",
 "/ui/js/scene.js": "sha384-1ConbpWXWlGgO5/PeT4IJIuu69TztcVZBXO08K52cpQP8IpI+IauHUC+3GyXPfm+",
 "/ui/js/screens/mine.js": "sha384-979qA9Rg1G2hJ3B/idtaXdCVgQw4SkV03+u4jP2DQ292iNylJGaCS+/u5wJSLezb",
 "/ui/js/screens/overview.js": "sha384-13sk3dOf4rl/75iPZK29Mat0qIjvTZLs5NNmuKfD6EWKin4GLgDHf4Towdt064ta",
 "/ui/js/screens/portfolio.js": "sha384-u0L2h24C/pWaRQaDWdfgTx9gvGi2VtESVMacwztWo4Ydrk8bBwJ7Dnzz022VyTDE",
 "/ui/js/screens/security.js": "sha384-RQB0J1d/O2s6FtBegqlW37mvc/fhRlCE0saOsgYUmJEuHtsHt4H14Vh7dZtsije3",
 "/ui/js/screens/settings.js": "sha384-y7RFfAVHTz5HzAUA4mQAhCoQvmhtZGn/lz0tOXE6eikjA+c6b74AEnAVL2vTnPKe",
 "/ui/js/screens/start.js": "sha384-DUr/sp86wnrr3yMuMuZyPQwjdgZPNrvMIanJ2fgqL6i0eI+I83ZRXx/3yInXgyFT",
 "/ui/js/screens/wallet.js": "sha384-ZA6k4Pk9fywRr7ByN+M/qAE5GG1Pjmw+6YNMPvC+CgK8OkMZlvSZ156eLfNuKSOc",
 "/ui/js/sigil.js": "sha384-WwlWRP45LFkFOUHig91vJ8xPw3AJUwZRTxMTRM3+fZ/OPyA/md5q/aJdZB2UKipn",
 "/ui/js/state.js": "sha384-eB3ovXQ6ECKbFpCVGRusmVQ629qwmtD57xxHx8LPN0bEMCM1Ik+RCqp0ypLuIgCw",
 "/ui/js/theme.js": "sha384-2TbLB8P26SmMupjn4uhr1UetJKhZixTn/0R5w+OExwexhL2KHYsfqMml6AMlkTiF",
 "/ui/js/wallets.js": "sha384-gKynfLW48b3r7Dum7rkiISB4rqBrfI3mcfBndtwRVeC/+8DHohN7k3wNyywKWhfR",
 "/ui/js/web-miner.js": "sha384-gyP3aVMwTs6fUi5pU+kDy0pWjzRQLnkJP21vqtTUf1hSjFr/RoWo8YcgdGK2s6bz",
 "/ui/kit.css": "sha384-P5ctP6RRkqkx/XDGCg7RptBsyKD4jJ/1iUW49N2j4o361nC+FgQsXfN2wp1O7TZE",
 "/ui/style.css": "sha384-oKm3opmQhmbP9fIatuvvBOX9zg6RgjWHWLjQrV08zhYVDrmG8iYQNziVHZe8gc2V",
 "/vendor/hashes/_md.js": "sha384-+inj+kU2SrziXaCzySRcSf7kOiLEfScN7pI3vq97++FGKDRSw3MJ0t0l37dQWmKc",
 "/vendor/hashes/_u64.js": "sha384-SPLtaj6mblQ3NtLCy4eidRByUQWvhD8+J1MpyW8ejRRfwyGrzdElsKxcrcBmGjZY",
 "/vendor/hashes/hmac.js": "sha384-T+vGWnGryWubEFH8lQdk8LN00eOX+mpsmHwdXuC6L6KIIn46POY/2hauzVrdjZNH",
 "/vendor/hashes/pbkdf2.js": "sha384-WO4WbsYHGdJIcIXS/DJ+onOMytASrP5MvrN1GxVSH1X6agi0co4mv/3M0ddU3KSR",
 "/vendor/hashes/scrypt.js": "sha384-y2qbEsCTUrjstzyb1y3rEXZkN6BxxkCzDZp+EiyG8hSQQRdU/J0Ogg6vQWR/M8X9",
 "/vendor/hashes/sha2.js": "sha384-YXgpTrphhgj/WMtfF9PcPZQOE57vqATkv4wTjdFflOBTMR5ro2T6S/MkCc9vVH5q",
 "/vendor/hashes/utils.js": "sha384-YFMR8BWPimRHARZs0bAtgjKOWPQL0ND/lZk6QwHVzhzx71FWSqzQb1ToPgVtqapB",
 "/ui/fonts/geist.woff2": "sha384-6HQ1hrhcDq2hG6F0L8ploYxFM7/BkbxV5VyNRxW74Ee5x1ZhF4k3PDdJK7POY4nR",
 "/ui/fonts/instrument.woff2": "sha384-JGZMtwCkhH5gpfnST3LehZtcZB0f1yFT0ck2iiXyZmcpNIV2sBUweh3hOyGcO9b/",
 "/ui/fonts/instrument-italic.woff2": "sha384-7qZz/OUjsh8tl9vcHwMrEFK06adKU5Hssjs68UGT/lVLMTWRqmTfPEPXXD0ACndc",
 "/ui/fonts/schibsted.woff2": "sha384-9HTNPya0pX+OWnozxefDKexcr3BFyYMDTdDMBxXjvf+VKZjR1wJjzVofjyfB0Xza",
 "/ui/favicon.svg": "sha384-slqfOEsKMf4iESDgnkrQEK8S9STYrc7Kl/QEfultGwHIkLUcnPF4UaEyqkqwTVoa",
 "/ui/icon.png": "sha384-EtXXJntTc4cv66kSyLCbKOlZGhTIAEuQbLX99DfMnkG3bFfBNUSWLq6bb0oZPfvC",
 "/ui/icon-192.png": "sha384-w0pkBpYrzaiwM4FNz0VMDc5MA9sWlfwcDQOqQSmTLOUuQqBUJd7Sg0UhNDSPxyV0",
 "/manifest.webmanifest": "sha384-bW4J0hzp1IJNfnQCLOSgKUT0yovf6blnvdcCLVewEpwJHFwCJhgKki/97CzS4mZM",
 "/ui/art/scena-claustrum.webp": "sha384-JYJLh8qlcu8ZIl+WTDFKhvKnONfcpiE+AMqE9zBiRLzQY5oOvJpMQTLsXIZ/GEqr",
 "/ui/art/scena-claustrum-t.webp": "sha384-/Mh4EFn2+s64fWOqqb2JA3sEulbrz1SbYZ2nNl9LyWzJg4UTMqWLhprM1EcxHTQa"
};
/* end of files */
const CODE = /\.(?:m?js|css|html)$/, WORKER_FILE = WORKER.split('?')[0];

async function hash(bytes) { return `sha384-${btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest('SHA-384', bytes))))}`; }

// All or nothing: first every file is fetched and has its hash, then they are stored. If one is missing, broken off or not
// this version's, nothing is stored, the helper that was there stays with its own files, and the next visit tries again.
async function takeAll() {
  const all = await Promise.all(Object.entries(FILES).map(async ([path, want]) => {
    const r = await fetch(path, { cache: 'no-cache' });
    if (!r.ok || await hash(await r.clone().arrayBuffer()) !== want) throw new Error(`${path} isn’t this version’s`);
    return [path, r];
  }));
  const cache = await caches.open(CACHE);
  try { await Promise.all(all.map(([path, r]) => cache.put(path, r))); } catch (e) { await caches.delete(CACHE); throw e; }
}
self.addEventListener('install', e => { e.waitUntil(takeAll().then(() => self.skipWaiting())); });
// Older versions' files go only now, when this version is here whole.
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });

// This version's file, if its bytes still have their hash.
async function kept(path) {
  try {
    const r = await (await caches.open(CACHE)).match(path, { ignoreVary: true });
    return r && await hash(await r.clone().arrayBuffer()) === FILES[path] ? r : null;
  } catch { return null; }
}
// Which open pages and key workers run this version. The key worker's own imports carry no hash, so they go by this.
const ours = new Map(); let last = false;
const mark = (id, yes) => { if (!id) return; if (ours.size > 99) ours.clear(); ours.set(id, yes); };

// The page: from the network, so an update arrives at once. Without a connection, or if it breaks off: this version's.
async function page(e) {
  try {
    const r = await fetch(e.request), bytes = await r.clone().arrayBuffer();
    mark(e.resultingClientId, r.ok && await hash(bytes) === FILES['/']);
    return r;
  } catch {
    const r = await kept('/'); if (!r) return Response.error();
    mark(e.resultingClientId, true); return r;
  }
}
// Pictures and fonts: network first, and the last copy without a connection. They aren't code.
async function picture(e, path) {
  const cache = await caches.open(CACHE).catch(() => null);
  try {
    const r = await fetch(e.request);
    if (cache && r.status === 200 && r.type === 'basic' && !FILES[path]) e.waitUntil(cache.put(e.request, r.clone()).catch(() => {}));
    return r;
  } catch { return (await cache?.match(e.request, { ignoreSearch: true, ignoreVary: true }).catch(() => null)) ?? Response.error(); }
}

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url), path = url.pathname;
  if (e.request.method !== 'GET' || url.origin !== location.origin || path.startsWith('/api/') || path.startsWith('/local/')) return;
  if (e.request.mode === 'navigate') return e.respondWith(page(e));
  if (!CODE.test(path)) return e.respondWith(picture(e, path));
  // Code: a page or key worker of this version gets this version's files, at once. Any other version's code comes from the
  // network alone, so two versions never run together.
  const asked = e.request.integrity, want = Object.hasOwn(FILES, path) ? FILES[path] : '';
  let mine;
  if (path === WORKER_FILE) { mine = last = path + url.search === WORKER; mark(e.clientId, mine); mark(e.resultingClientId, mine); }
  else mine = asked ? asked.split(/\s+/).includes(want) : ours.get(e.clientId) ?? last;
  if (want && mine) e.respondWith(kept(path).then(r => r ?? fetch(e.request)));
  else e.respondWith(fetch(e.request));
});
