// Talks to the key worker, and locks the wallet: after a quiet spell, when the window stays hidden, and after the
// computer sleeps. Locking asks the worker to zero its key bytes, then ends it.
let worker = null, jobs = new Map(), next = 0, idle = 0, hiddenTimer = 0, minutes = 10, unlocked = false, onLock = () => {};
export const HIDDEN_GRACE = 60_000; // a minute away from the window locks it
const SLEPT = 30_000; // a gap this long in a 5-second tick means the computer was asleep

export function ask(job, args) {
  if (!worker) {
    worker = new Worker(new URL('./keys-worker.js?v=a2c1dc918f79f737', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data: { id, answer, error } }) => { const j = jobs.get(id); jobs.delete(id); if (error) j?.no(new Error(error)); else j?.yes(answer); };
    worker.onerror = e => { e.preventDefault?.(); for (const j of jobs.values()) j.no(new Error('The wallet can’t run here. Try a newer browser.')); jobs.clear(); worker = null; };
  }
  return new Promise((yes, no) => { jobs.set(++next, { yes, no }); worker.postMessage({ id: next, job, args }); });
}

// Zeroes the keys inside the worker, then ends it. If the worker doesn't answer in a few seconds, it is ended anyway.
// The page stops using it at once either way.
export function lock() {
  const w = worker; worker = null;
  for (const j of jobs.values()) j.no(new Error('The wallet was locked.'));
  jobs.clear(); clearTimeout(idle); clearTimeout(hiddenTimer);
  if (w) {
    const end = () => w.terminate();
    w.onmessage = end; setTimeout(end, 4000); // long enough for a signature under way to finish, so the wipe runs before the end
    w.postMessage({ id: 0, job: 'wipe' });
  }
  const was = unlocked; unlocked = false;
  if (was) onLock();
}

export const isUnlocked = () => unlocked;
export function setUnlocked() { unlocked = true; awake(); }
export function setAutoLock(m) { minutes = m; awake(); }
export const autoLockMinutes = () => minutes;
export function whenLocked(f) { onLock = f; }

function awake() {
  if (!unlocked) return;
  clearTimeout(idle);
  idle = setTimeout(() => (jobs.size ? awake() : lock()), minutes * 60_000);
}
for (const e of ['pointerdown', 'keydown', 'wheel']) addEventListener(e, awake, { passive: true });

// Hidden for a minute: lock. Back in time: carry on. A job the key worker is still doing then (a signature check, say)
// delays the lock by a few seconds at a time, never skips it (report WL-07, 20 Dec).
const lockIfHidden = () => {
  if (!document.hidden || !unlocked) return;
  if (jobs.size) hiddenTimer = setTimeout(lockIfHidden, 5_000); else lock();
};
document.addEventListener('visibilitychange', () => {
  clearTimeout(hiddenTimer);
  if (document.hidden && unlocked) hiddenTimer = setTimeout(lockIfHidden, HIDDEN_GRACE);
});
// Timers stop while a computer sleeps, so a long gap between ticks means it slept: lock.
let tick = Date.now();
setInterval(() => { const now = Date.now(); if (now - tick > SLEPT && unlocked) lock(); tick = now; }, 5_000);
