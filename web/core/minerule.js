// "Mine only when idle or charging": decides, every few seconds, whether the miner should run.
//   always    whenever the miner is switched on
//   idle      only after no clicks or keys for `idleAfter`, or while the window is hidden
//   charging  only while plugged in (where the system tells the app; if it can't, it's treated as plugged in)
//   either    idle or charging
export const RULES = ['always', 'idle', 'charging', 'either'];
export const IDLE_AFTER = 2 * 60_000;

export function shouldMine({ rule = 'always', quietFor = 0, hidden = false, charging = null, idleAfter = IDLE_AFTER }) {
  const idle = hidden || quietFor >= idleAfter;
  const plugged = charging !== false; // unknown counts as plugged in
  if (rule === 'idle') return idle;
  if (rule === 'charging') return plugged;
  if (rule === 'either') return idle || plugged;
  return true;
}

// Average time to a block for this miner: tries needed divided by tries a second.
export const timeToBlock = (difficulty, speed) => (difficulty > 0 && speed > 0 ? difficulty / speed : null);
