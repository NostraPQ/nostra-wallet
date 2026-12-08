// Runs the "mine only when idle or charging" rule while the wallet window is open. When the owner starts the
// miner, its settings are remembered here ("armed"); the rule then pauses and resumes it. Stopping it disarms it.
import { shouldMine } from '../../core/minerule.js';
import { host, state } from './state.js';

const ARMED = 'nostra-mine-armed';
let last = Date.now(), battery = null, pausedByRule = false;
for (const e of ['pointerdown', 'pointermove', 'keydown', 'wheel']) addEventListener(e, () => { last = Date.now(); }, { passive: true });
navigator.getBattery?.().then(b => { battery = b; }).catch(() => {});

export const arm = settings => sessionStorage.setItem(ARMED, JSON.stringify(settings));
export const disarm = () => { sessionStorage.removeItem(ARMED); pausedByRule = false; };
export const ruleState = () => ({ paused: pausedByRule, charging: battery ? battery.charging : null });

async function tick() {
  const m = host.miner, rule = state.settings?.mineWhen ?? 'always', armed = JSON.parse(sessionStorage.getItem(ARMED) ?? 'null');
  if (!m || !armed || rule === 'always') { pausedByRule = false; return; }
  const want = shouldMine({ rule, quietFor: Date.now() - last, hidden: document.hidden, charging: battery ? battery.charging : null });
  try {
    const s = await m.state();
    if (want && !s.on) { await m.start(armed); pausedByRule = false; dispatchEvent(new Event('mining')); }
    else if (!want && s.on) { await m.stop(); pausedByRule = true; dispatchEvent(new Event('mining')); }
  } catch { /* the miner will say what's wrong on its screen */ }
}
export function startMineRule() { setInterval(tick, 5_000); }
