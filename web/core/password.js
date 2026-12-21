// Password rules and the scrypt settings, without scrypt itself, so screens can check a password cheaply.
export const MIN_PASSWORD = 12;
// 128 MB of memory and about a second on a laptop, so each password guess is slow.
export const KDF = { N: 2 ** 17, r: 8, p: 1 };

export function passwordProblem(password) {
  if (typeof password !== 'string' || password.trim().length < MIN_PASSWORD) return `Use at least ${MIN_PASSWORD} characters.`;
  if (/^(.)\1+$/.test(password)) return 'Use more than one kind of character.';
  // What is left after the usual words, digit runs and the row of signs above the digits are taken out has to be something of its own.
  const rest = password.toLowerCase().normalize('NFC')
    .replace(/pass ?(?:word|wort)|pass|qwerty(?:uiop)?|qwertz|azerty|asdf(?:gh(?:jkl)?)?|zxcv(?:bnm)?|йцукен(?:г(?:ш(?:щ)?)?)?|фыва(?:пролдж?)?|пароль|парола|contraseña|motdepasse|senha|密码|密碼|パスワード|비밀번호|letmein|welcome|iloveyou|admin|nostra|wallet|кошел[её]к/gu, '')
    .replace(/!?@?#?\$%\^&?\*?\(?\)?_?\+?|!@#\$?|[*(]\(?\)_?\+?/g, '').replace(/0?123456789?0?|12345678|1234567|123456|12345|1234|123/g, '');
  // Letters and digits of any script count; with symbols alone, enough different ones.
  const left = Array.from(rest.replace(/\s/g, ''));
  if (new Set(left).size < 4 || (left.filter(c => /[\p{L}\p{N}]/u.test(c)).length < 6 && new Set(left).size < 8)) return 'That password is too easy to guess. Use a few unrelated words.';
  return '';
}
