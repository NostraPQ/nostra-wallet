// The address book: names for addresses, and warnings before paying an address that is new or only looks like a saved one.
// Look-alike addresses are a known trick: someone makes an address that starts and ends like one you use.
import { addressProblem, isAddress } from './money.js';

export const cleanContactName = name => String(name ?? '').replace(/[\u0000-\u001f\u007f-\u009f<>​‎‏‪-‮⁦-⁩﻿]/g, '').trim().slice(0, 40);

export function cleanBook(book) {
  const out = [], seen = new Set();
  for (const c of Array.isArray(book) ? book : []) {
    const name = cleanContactName(c?.name);
    if (!name || !isAddress(c?.address) || seen.has(c.address)) continue;
    seen.add(c.address); out.push({ name, address: c.address, added: Number(c.added) || 0, paid: Number(c.paid) || 0 });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

// One name, one address: with two contacts of the same name, Send could not say which one was meant.
function nameFree(book, name, address) {
  if (book.some(c => c.address !== address && c.name.toLowerCase() === name.toLowerCase())) throw new Error(`Another address is already saved as “${name}”. Give this one a different name.`);
}
export function addContact(book, { name, address }, now = Date.now()) {
  const n = cleanContactName(name), problem = addressProblem(address);
  if (!n) throw new Error('Give the address a name.');
  if (problem) throw new Error(problem);
  nameFree(book, n, address);
  return cleanBook([...book.filter(c => c.address !== address), { name: n, address, added: now }]);
}
export const removeContact = (book, address) => book.filter(c => c.address !== address);
export function renameContact(book, address, name) {
  const n = cleanContactName(name);
  if (!n) throw new Error('Give the address a name.');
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
  let list = [];
  try { const j = JSON.parse(text); list = Array.isArray(j) ? j : Array.isArray(j?.contacts) ? j.contacts : []; }
  catch { list = String(text).split(/\r?\n/).map(l => { const m = l.match(/^\s*"?(.*?)"?\s*[,;\t]\s*"?(0x[0-9a-f]{64})"?\s*$/i); return m && { name: m[1], address: m[2] }; }).filter(Boolean); }
  let added = 0, skipped = 0, out = book;
  for (const c of list) {
    if (out.some(x => x.address === c?.address)) { skipped++; continue; }
    try { out = addContact(out, { name: c?.name, address: String(c?.address ?? '').trim() }, now); added++; } catch { skipped++; }
  }
  return { book: out, added, skipped };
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
//   { kind: 'new' }                   it isn't in the book and looks like nothing in it
export function checkRecipient(book, address) {
  const saved = book.find(c => c.address === address);
  if (saved) return { kind: 'saved', contact: saved };
  let best = null;
  for (const c of book) {
    const differs = difference(c.address, address);
    // The ends the lists show: 0x and 4 characters, … , 4 characters (cut(address, 6, 4)). A look-alike made to match only
    // those must be caught too (report WL-08, 20 Dec): 8 characters are cheap to match by trying addresses.
    const sameEnds = c.address.slice(0, 6) === address.slice(0, 6) && c.address.slice(-4) === address.slice(-4);
    if ((differs <= 8 || sameEnds) && (!best || differs < best.differs)) best = { contact: c, differs };
  }
  return best ? { kind: 'lookalike', ...best } : { kind: 'new' };
}
