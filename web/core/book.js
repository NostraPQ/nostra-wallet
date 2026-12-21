// The address book: names for addresses, and warnings before paying an address that is new or only looks like a saved one.
// Look-alike addresses are a known trick: someone makes an address that starts and ends like one you use.
import { addressProblem, cutText, isAddress } from './money.js';

export const cleanContactName = name => cutText(String(name ?? '').normalize('NFC').replace(/[\u00ad\u061c\u200b\u200e\u200f\u2060-\u206f\u2800\u3164]/g, '').replace(/[\u0000-\u001f\u007f-\u009f<>​‎‏‪-‮⁦-⁩﻿]/g, '').trim(), 40);

export function cleanBook(book) {
  const out = [], seen = new Set();
  for (const c of Array.isArray(book) ? book : []) {
    const name = cleanContactName(c?.name);
    if (!name || !isAddress(c?.address) || seen.has(c.address)) continue;
    seen.add(c.address); out.push({ name, address: c.address, added: Number(c.added) || 0, paid: Number(c.paid) || 0 });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

// Words this wallet uses for your own accounts, or a name that reads as an address: a contacts file could carry them.
const plainName = name => String(name).replace(/[\u200c\u200d]/g, '').toLowerCase(); // names are compared without joiners nobody sees
const ownWords = name => /^(?:your account(?:\s|$)|this account$|to yourself$|you$|0x[0-9a-f]*(?:…|\.\.)[0-9a-f.…]*$|0x[0-9a-f ]{8,}$)/i.test(plainName(name));
const OWN_WORDS = 'This wallet uses that name itself, or it reads like an address. Give the contact another name.';
// One name, one address: with two contacts of the same name, Send could not say which one was meant.
function nameFree(book, name, address) {
  if (!plainName(name).trim()) throw new Error('Give the address a name.');
  if (book.some(c => c.address !== address && plainName(c.name) === plainName(name))) throw new Error(`Another address is already saved as “${name}”. Give this one a different name.`);
}
export function addContact(book, { name, address }, now = Date.now()) {
  const n = cleanContactName(name), problem = addressProblem(address);
  if (!n) throw new Error('Give the address a name.');
  if (ownWords(n)) throw new Error(OWN_WORDS);
  if (problem) throw new Error(problem);
  nameFree(book, n, address);
  return cleanBook([...book.filter(c => c.address !== address), { name: n, address, added: now, paid: book.find(c => c.address === address)?.paid ?? 0 }]);
}
export const removeContact = (book, address) => book.filter(c => c.address !== address);
export function renameContact(book, address, name) {
  const n = cleanContactName(name);
  if (!n) throw new Error('Give the address a name.');
  if (ownWords(n)) throw new Error(OWN_WORDS);
  nameFree(book, n, address);
  return cleanBook(book.map(c => c.address === address ? { ...c, name: n } : c));
}
// Remembered so the book can be sorted by who was paid last.
export const markPaid = (book, address, now = Date.now()) => book.map(c => c.address === address ? { ...c, paid: now } : c);
// Sorted copies: by name, or most recently paid first (never-paid ones after, by name).
export const sortBook = (book, by = 'name') => [...book].sort((a, b) => by === 'paid' ? (b.paid || 0) - (a.paid || 0) || a.name.localeCompare(b.name) : a.name.localeCompare(b.name));
// Search over names and addresses (an address matches with or without its 0x).
export function searchBook(book, query) {
  const q = String(query ?? '').trim().toLowerCase().replace(/^0x/, '');
  return q ? book.filter(c => c.name.toLowerCase().includes(q) || c.address.slice(2).includes(q)) : book;
}

// A contacts file: JSON, { kind: 'nostra-contacts', contacts: [{ name, address }] }.
export const exportContacts = book => JSON.stringify({ kind: 'nostra-contacts', version: 1, contacts: book.map(({ name, address }) => ({ name, address })) }, null, 2) + '\n';
// Reads a contacts file (that JSON, a bare list, or CSV lines "name,address"). Returns the merged book and counts.
export function importContacts(book, text, now = Date.now()) {
  let list = [], lost = 0; // `lost`: lines with something in them that can't be read as a contact
  text = String(text).replace(/^\ufeff/, '');
  try { const j = JSON.parse(text); list = Array.isArray(j) ? j : Array.isArray(j?.contacts) ? j.contacts : []; }
  catch { list = text.split(/\r?\n/).map((l, i) => { const m = l.match(/^\s*"?(.*?)"?\s*[,;\t]\s*"?(0x[0-9a-f]{64})"?\s*$/i); if (!m && l.trim() && (i || /0x/i.test(l))) lost++; return m && { name: m[1].replaceAll('""', '"'), address: m[2] }; }).filter(Boolean); }
  // Checked against names and addresses kept in sets, and sorted once at the end: a list of thousands stays quick.
  const names = new Set(book.map(c => plainName(c.name))), known = new Set(book.map(c => c.address)), fresh = [];
  let skipped = lost;
  for (const c of list) {
    const address = String(c?.address ?? '').trim().toLowerCase(), name = cleanContactName(c?.name);
    if (!plainName(name).trim() || ownWords(name) || !isAddress(address) || known.has(address) || names.has(plainName(name))) { skipped++; continue; }
    known.add(address); names.add(plainName(name)); fresh.push({ name, address, added: now });
  }
  return { book: fresh.length ? cleanBook([...book, ...fresh]) : book, added: fresh.length, skipped };
}
export const nameFor = (book, address) => book.find(c => c.address === address)?.name ?? '';

// How many of the 64 characters differ.
export function difference(a, b) {
  let n = 0;
  for (let i = 2; i < 66; i++) if (a[i] !== b[i]) n++;
  return n;
}

// What to warn about before paying `address`:
//   { kind: 'saved', contact }        it's in the address book
//   { kind: 'lookalike', contact, differs }  it isn't, but it's close to a saved one (a few characters, or the same start and end)
//   { kind: 'lookalike', paid, differs }     the same, close to an address this account paid before (`paid`: [address]). A
//                                     tiny payment from a look-alike puts it in the history, ready to be copied by mistake
//   { kind: 'new' }                   it isn't in the book and looks like nothing in it
export function checkRecipient(book, address, paid = []) {
  const saved = book.find(c => c.address === address);
  if (saved) return { kind: 'saved', contact: saved };
  let best = null;
  for (const c of [...book, ...paid.filter(a => a !== address && !book.some(c => c.address === a)).map(a => ({ address: a, paid: true }))]) {
    const differs = difference(c.address, address);
    // The ends the lists show: 0x and 4 characters, … , 4 characters (cut(address, 6, 4)). A look-alike made to match only
    // those must be caught too (a private report, 20 Dec): 8 characters are cheap to match by trying addresses.
    const sameEnds = c.address.slice(0, 6) === address.slice(0, 6) && c.address.slice(-4) === address.slice(-4);
    if ((differs <= 8 || sameEnds) && (!best || differs < best.differs)) best = c.paid === true ? { paid: c.address, differs } : { contact: c, differs };
  }
  return best ? { kind: 'lookalike', ...best } : { kind: 'new' };
}
