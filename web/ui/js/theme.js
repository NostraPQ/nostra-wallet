// Light until a theme is picked (17 Dec: white by default). A pick is kept in this window's storage.
// (v3: picks saved under the older keys, 'system' included, are not carried over, so every wallet starts light.)
const KEY = 'nostra-theme-v3';
let picked = null; // this visit's pick, used only where storage is switched off
const read = () => { if (picked) return picked; try { return localStorage.getItem(KEY) || 'light'; } catch { return 'light'; } };

export const themeChoice = read;
export const effectiveTheme = () => {
  const c = read();
  return c === 'system' ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : c;
};
export function applyTheme() {
  // <html> always carries the theme in use ("System" worked out), so every dark rule applies on "System" too
  document.documentElement.dataset.theme = effectiveTheme();
  document.documentElement.toggleAttribute('data-night', effectiveTheme() === 'dark'); // the shared kit's night switch
  // The browser's own bars (a phone's status bar and toolbar) take the page's colour, in both themes
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', effectiveTheme() === 'dark' ? '#15111f' : '#ECE9F4');
}
export function setTheme(choice) {
  try { localStorage.setItem(KEY, choice); picked = null; } catch { picked = choice; } // 'system' is saved too, so it sticks; storage off: this visit only
  applyTheme();
  dispatchEvent(new Event('theme'));
}
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if (read() === 'system') { applyTheme(); dispatchEvent(new Event('theme')); } });
