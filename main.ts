'use strict';
// Fastest Top-10 Word Frequency Sprint in Node.
//
// One pass over the raw bytes with a custom open-addressing hash table
// (stride 3 in a single Int32Array: hash, start offset, (len << 20) | count).
// No string is allocated per word occurrence: identity is hash + length +
// a full byte comparison against the first occurrence, so hash collisions
// (including the crafted equal-hash pairs) can never merge distinct words.
// Words longer than 32 letters hash their first 32 letters during the scan
// and then mix in the length, the last 16 letters and three interior
// letters; the byte comparison still decides identity, so the sampled hash
// only affects bucket placement, never correctness. The native
// Buffer.compare decides equality for long words (shared 2,999-letter
// prefixes), a short JS loop for the rest.
// Spec bounds used by the packing: word length <= 3,000 (< 2^12) and
// count <= 131,074 (< 2^20).
const fs = require('fs');

const name = fs.readdirSync('/input')[0];
const buf = fs.readFileSync('/input/' + name);
const b = new Uint8Array(buf.buffer, buf.byteOffset, buf.length);
const n = b.length;

let cap = n < 262144 ? 32768 : 131072;
let mask = cap - 1;
let tab = new Int32Array(cap * 3);
let distinct = new Int32Array(cap);
let nd = 0;

let i = 0;
while (i < n) {
  let c = b[i];
  if (c < 97 || c > 122) { i++; continue; }
  const st = i;
  let h = 5381;
  const lim = st + 32 < n ? st + 32 : n;
  while (i < lim) {
    c = b[i];
    if (c < 97 || c > 122) break;
    h = ((h << 5) + h) ^ c;
    i++;
  }
  if (i === lim && i < n && b[i] >= 97 && b[i] <= 122) {
    while (i < n) {
      c = b[i];
      if (c < 97 || c > 122) break;
      i++;
    }
    const len0 = i - st;
    h ^= len0;
    for (let j = 1; j <= 16; j++) h = Math.imul(h, 33) ^ b[i - j];
    h = Math.imul(h, 33) ^ b[st + (len0 >> 2)];
    h = Math.imul(h, 33) ^ b[st + (len0 >> 1)];
    h = Math.imul(h, 33) ^ b[st + ((len0 * 3) >> 2)];
  }
  const len = i - st;
  let idx = (h ^ (h >>> 13)) & mask;
  for (;;) {
    const o = idx * 3;
    const packed = tab[o + 2];
    if (packed === 0) {
      tab[o] = h;
      tab[o + 1] = st;
      tab[o + 2] = (len << 20) | 1;
      distinct[nd++] = idx;
      if (nd * 10 > cap * 7) {
        const ot = tab, od = distinct, ond = nd;
        cap *= 2;
        mask = cap - 1;
        tab = new Int32Array(cap * 3);
        distinct = new Int32Array(cap);
        nd = 0;
        for (let q = 0; q < ond; q++) {
          const o2 = od[q] * 3, hh = ot[o2];
          let j = (hh ^ (hh >>> 13)) & mask;
          while (tab[j * 3 + 2] !== 0) j = (j + 1) & mask;
          const no = j * 3;
          tab[no] = hh;
          tab[no + 1] = ot[o2 + 1];
          tab[no + 2] = ot[o2 + 2];
          distinct[nd++] = j;
        }
      }
      break;
    }
    if (tab[o] === h && (packed >>> 20) === len) {
      const s2 = tab[o + 1];
      let eq;
      if (len > 16) {
        eq = buf.compare(buf, s2, s2 + len, st, st + len) === 0;
      } else {
        eq = true;
        for (let j = 0; j < len; j++) {
          if (b[st + j] !== b[s2 + j]) { eq = false; break; }
        }
      }
      if (eq) { tab[o + 2]++; break; }
    }
    idx = (idx + 1) & mask;
  }
}

// Keep the best ten: count descending, then word ascending byte by byte
// (a word that begins another comes first). A candidate tied with the
// current 10th must also win the lexicographic comparison to enter.
const top = [];
for (let k = 0; k < nd; k++) {
  const slot = distinct[k];
  const o = slot * 3;
  const cnt = tab[o + 2] & 1048575;
  if (top.length === 10) {
    const lo = top[9] * 3;
    const lcnt = tab[lo + 2] & 1048575;
    if (cnt < lcnt) continue;
    if (cnt === lcnt) {
      const la = tab[o + 2] >>> 20, lb = tab[lo + 2] >>> 20;
      const sa = tab[o + 1], sb = tab[lo + 1];
      const m = la < lb ? la : lb;
      let d = 0;
      for (let j = 0; j < m; j++) { d = b[sa + j] - b[sb + j]; if (d) break; }
      if (d > 0 || (d === 0 && la > lb)) continue;
    }
  }
  let t = top.length < 10 ? top.length : 9;
  while (t > 0) {
    const oo = top[t - 1] * 3;
    const ocnt = tab[oo + 2] & 1048575;
    if (ocnt > cnt) break;
    if (ocnt === cnt) {
      const la = tab[o + 2] >>> 20, lb = tab[oo + 2] >>> 20;
      const sa = tab[o + 1], sb = tab[oo + 1];
      const m = la < lb ? la : lb;
      let d = 0;
      for (let j = 0; j < m; j++) { d = b[sa + j] - b[sb + j]; if (d) break; }
      if (!(d < 0 || (d === 0 && la < lb))) break;
    }
    top[t] = top[t - 1];
    t--;
  }
  top[t] = slot;
  if (top.length > 10) top.length = 10;
}

let out = '';
for (let k = 0; k < top.length; k++) {
  const o = top[k] * 3;
  out += buf.toString('latin1', tab[o + 1], tab[o + 1] + (tab[o + 2] >>> 20)) +
    ' ' + (tab[o + 2] & 1048575) + '\n';
}
const id = name.endsWith('.in') ? name.slice(0, -3) : name;
fs.writeFileSync('/output/' + id + '.out', out);
