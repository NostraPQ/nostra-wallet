// Light like the website unless dark is chosen. Kept in this window's storage. (v2: everyone starts on light
// again; a dark pick saved under the old key is not carried over.)
const KEY = 'nostra-theme-v2';
const read = () => { try { return localStorage.getItem(KEY) || 'light'; } catch { return 'light'; } };

export const themeChoice = read;
export const effectiveTheme = () => {
  const c = read();
  return c === 'system' ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : c;
};
export function applyTheme() {
  const c = read();
  if (c === 'system') document.documentElement.removeAttribute('data-theme');
  else document.documentElement.dataset.theme = c;
  document.documentElement.toggleAttribute('data-night', effectiveTheme() === 'dark'); // the shared kit's night switch
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', effectiveTheme() === 'dark' ? '#0C0A14' : '#1E1833');
}
export function setTheme(choice) {
  try { localStorage.setItem(KEY, choice); } catch { /* storage off: this session only */ } // 'system' is saved too, so it sticks
  if (choice !== 'system') document.documentElement.dataset.theme = choice;
  applyTheme();
  dispatchEvent(new Event('theme'));
}
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if (read() === 'system') { applyTheme(); dispatchEvent(new Event('theme')); } });
