// Password rules and the scrypt settings, without scrypt itself, so screens can check a password cheaply.
export const MIN_PASSWORD = 12;
// 128 MB of memory and about a second on a laptop, so each password guess is slow.
export const KDF = { N: 2 ** 17, r: 8, p: 1 };

export function passwordProblem(password) {
  if (typeof password !== 'string' || password.trim().length < MIN_PASSWORD) return `Use at least ${MIN_PASSWORD} characters.`;
  if (/^(.)\1+$/.test(password)) return 'Use more than one kind of character.';
  // What is left after the usual words and digit runs are taken out has to be something of its own.
  const rest = password.toLowerCase().replace(/pass ?word|qwerty|letmein|welcome|iloveyou|admin|nostra|wallet/g, '').replace(/0?123456789?0?|12345678|1234567|123456|12345|1234|123/g, '');
  if (rest.replace(/[^a-z0-9]/g, '').length < 6) return 'That password is too easy to guess. Use a few unrelated words.';
  return '';
}
