// Follows this device's own light or dark setting until a theme is picked (quality pass, 8 Dec). A pick is kept in
// this window's storage. (v2: a dark pick saved under the old key is not carried over.)
const KEY = 'nostra-theme-v2';
let picked = null; // this visit's pick, used only where storage is switched off
const read = () => { if (picked) return picked; try { return localStorage.getItem(KEY) || 'system'; } catch { return 'system'; } };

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
