/*
  engine.js — the DNA pattern matching project's algorithms, ported from the team's C++ code
  (github.com/hamza-hamzaa/DNA-pattern-matching) to JavaScript so they run in the browser.

  Each function keeps the logic of its C++ original:
    loadDNA / isValidDNA ........ main.cpp
    searchBMH declaration ....... BMH.h
    bruteForceSearch ............ bruteforce.cpp
    rabinKarpSearch ............. rabinkarp.cpp   (BASE 256, MOD 1e9+7, rolling hash)
    HashTable ................... HashTable.cpp   (open addressing, linear probing, cap 53, MAX_LOAD 0.7)
    searchBMH ................... BMH.cpp         (shift table stored in HashTable)
    AhoCorasick, TrieNode, Queue  Aho-Corasick.tpp, Trie.tpp, Queue.tpp
    suffixArrayBuilder,
    countPattern ................ SuffixArray.cpp (prefix doubling + merge sort, two binary searches)

  The C++ functions only return counts. These ports also collect match positions and a few
  counters (character comparisons, hash hits, trie steps) for the app; the counts are computed
  exactly as in the C++ code.
*/
function DNAEngineFactory(root) {
  'use strict';

  /* ---------- main.cpp helpers ---------- */

  // loadDNA: read line by line, skip FASTA header lines ('>'), drop '\r', lowercase -> uppercase.
  function loadDNA(raw) {
    const lines = raw.split('\n');
    // getline() does not return a final empty line after a trailing '\n'
    if (lines.length && lines[lines.length - 1] === '') lines.pop();
    let out = [];
    for (const line of lines) {
      if (line.length && line[0] === '>') continue;
      for (let k = 0; k < line.length; k++) {
        let c = line[k];
        if (c === '\r') continue;
        if (c >= 'a' && c <= 'z') c = c.toUpperCase();
        out.push(c);
      }
    }
    return out.join('');
  }

  // isValidDNA: only A, C, G, T (either case). Returns the first bad index, or -1.
  function firstInvalid(s) {
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (c !== 'A' && c !== 'T' && c !== 'G' && c !== 'C' &&
          c !== 'a' && c !== 't' && c !== 'g' && c !== 'c') return i;
    }
    return -1;
  }
  function isValidDNA(s) { return firstInvalid(s) === -1; }

  // Patterns: lowercase is read as uppercase; must be ACGT and different from each other.
  function normalizePattern(p) {
    let s = '';
    for (const ch of p) s += (ch >= 'a' && ch <= 'z') ? ch.toUpperCase() : ch;
    return s;
  }

  /* ---------- bruteforce.cpp ---------- */

  function bruteForceSearch(text, pattern) {
    const n = text.length, m = pattern.length;
    const positions = [];
    let count = 0, comparisons = 0;
    if (m === 0 || m > n) return { count: 0, positions, comparisons };
    for (let i = 0; i + m <= n; i++) {
      let j = 0;
      while (j < m) {
        comparisons++;
        if (text.charCodeAt(i + j) !== pattern.charCodeAt(j)) break;
        j++;
      }
      if (j === m) { count++; positions.push(i); }
    }
    return { count, positions, comparisons };
  }

  /* ---------- rabinkarp.cpp ---------- */

  const RK_BASE = 256, RK_MOD = 1000000007;

  function rabinKarpSearch(text, pattern) {
    const n = text.length, m = pattern.length;
    const positions = [];
    let count = 0, comparisons = 0, hashHits = 0;
    if (m === 0 || m > n) return { count: 0, positions, comparisons, hashHits, spurious: 0, patternHash: 0, power: 0 };

    let power = 1;
    for (let k = 1; k < m; k++) power = (power * RK_BASE) % RK_MOD;

    let patternHash = 0, windowHash = 0;
    for (let k = 0; k < m; k++) {
      patternHash = (patternHash * RK_BASE + pattern.charCodeAt(k)) % RK_MOD;
      windowHash = (windowHash * RK_BASE + text.charCodeAt(k)) % RK_MOD;
    }

    for (let i = 0; i + m <= n; i++) {
      if (windowHash === patternHash) {
        hashHits++;
        let j = 0;
        while (j < m) {
          comparisons++;
          if (text.charCodeAt(i + j) !== pattern.charCodeAt(j)) break;
          j++;
        }
        if (j === m) { count++; positions.push(i); }
      }
      if (i + m < n) {
        const outgoing = mulMod(text.charCodeAt(i), power);
        windowHash = (windowHash - outgoing + RK_MOD) % RK_MOD;
        windowHash = (windowHash * RK_BASE + text.charCodeAt(i + m)) % RK_MOD;
      }
    }
    return { count, positions, comparisons, hashHits, spurious: hashHits - count, patternHash, power };
  }
  // (c * power) % MOD; c < 256 and power < MOD, so the product stays below 2^53 and is exact.
  function mulMod(a, b) { return (a * b) % RK_MOD; }

  // Rolling hash of text[i..i+m) computed directly, for the step-through view.
  function rkHash(s, from, m) {
    let h = 0;
    for (let k = 0; k < m; k++) h = (h * RK_BASE + s.charCodeAt(from + k)) % RK_MOD;
    return h;
  }

  /* ---------- HashTable.cpp ---------- */

  class HashTable {
    constructor(initialCapacity = 53) {
      this.MAX_LOAD = 0.7;
      this.capacity = initialCapacity > 0 ? initialCapacity : 1;
      this.size = 0;
      this.table = Array.from({ length: this.capacity }, () => ({ key: '', value: 0, occupied: false }));
      this.probes = 0;
    }
    hash(key) { return (key.charCodeAt(0) & 255) % this.capacity; }
    rehash(newCapacity) {
      const old = this.table, oldCap = this.capacity;
      this.table = Array.from({ length: newCapacity }, () => ({ key: '', value: 0, occupied: false }));
      this.capacity = newCapacity;
      for (let i = 0; i < oldCap; i++) {
        if (old[i].occupied) {
          let index = this.hash(old[i].key);
          while (this.table[index].occupied) index = (index + 1) % this.capacity;
          this.table[index] = { ...old[i] };
        }
      }
    }
    insertOrUpdate(key, value) {
      let index = this.hash(key);
      while (this.table[index].occupied) {
        if (this.table[index].key === key) { this.table[index].value = value; return; }
        index = (index + 1) % this.capacity;
      }
      if ((this.size + 1) / this.capacity > this.MAX_LOAD) {
        this.rehash(this.capacity * 2 + 1);
        index = this.hash(key);
        while (this.table[index].occupied) index = (index + 1) % this.capacity;
      }
      this.table[index] = { key, value, occupied: true };
      this.size++;
    }
    get(key) { // returns the value, or undefined when absent (C++: bool + out parameter)
      let index = this.hash(key);
      while (this.table[index].occupied) {
        this.probes++;
        if (this.table[index].key === key) return this.table[index].value;
        index = (index + 1) % this.capacity;
      }
      return undefined;
    }
    contains(key) { return this.get(key) !== undefined; }
    clear() { for (const s of this.table) s.occupied = false; this.size = 0; }
    getSize() { return this.size; }
  }

  /* ---------- BMH.cpp ---------- */

  function isValidDNABMH(s) {
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (c !== 'A' && c !== 'C' && c !== 'G' && c !== 'T') return false;
    }
    return true;
  }

  function buildShiftTable(pattern) {
    const shifts = new HashTable(53);
    const m = pattern.length;
    for (let i = 0; i < m - 1; i++) shifts.insertOrUpdate(pattern[i], m - 1 - i);
    return shifts;
  }

  function searchBMH(text, pattern) {
    const n = text.length, m = pattern.length;
    const positions = [];
    if (m === 0 || !isValidDNABMH(text) || !isValidDNABMH(pattern)) return { count: -1, positions, comparisons: 0, alignments: 0, table: null };
    if (m > n) return { count: 0, positions, comparisons: 0, alignments: 0, table: buildShiftTable(pattern) };

    const shifts = buildShiftTable(pattern);
    let matches = 0, position = 0, comparisons = 0, alignments = 0;
    while (position <= n - m) {
      alignments++;
      let j = m - 1;
      while (j >= 0) {
        comparisons++;
        if (pattern.charCodeAt(j) !== text.charCodeAt(position + j)) break;
        j--;
      }
      if (j < 0) { matches++; positions.push(position); }
      let shift = m;
      const stored = shifts.get(text[position + m - 1]);
      if (stored !== undefined) shift = stored;
      position += shift;
    }
    return { count: matches, positions, comparisons, alignments, table: shifts };
  }

  /* ---------- Queue.tpp (linked list FIFO) ---------- */

  class Queue {
    constructor() { this.head = null; this.tail = null; }
    empty() { return this.head === null; }
    enqueue(d) {
      const node = { data: d, next: null };
      if (this.head === null) { this.head = this.tail = node; return; }
      this.tail.next = node; this.tail = node;
    }
    top() { return this.head ? this.head.data : null; }
    dequeue() {
      if (!this.head) return;
      this.head = this.head.next;
      if (!this.head) this.tail = null;
    }
  }

  /* ---------- Trie.tpp ---------- */

  const SIZE = 4;
  const LETTERS = ['A', 'T', 'C', 'G']; // index order used by validateCharToIndex

  function validateCharToIndex(ch) {
    switch (ch) { case 'A': return 0; case 'T': return 1; case 'C': return 2; case 'G': return 3; default: return -1; }
  }

  class TrieNode {
    constructor(id, depth, label) {
      this.children = [null, null, null, null];
      this.failure = null;
      this.output = null;
      this.seqID = -1;
      this.patternLength = 0;
      this.id = id; this.depth = depth; this.label = label; // for the trie drawing only
    }
  }

  /* ---------- Aho-Corasick.tpp ---------- */

  class AhoCorasick {
    constructor() { this.nodes = []; this.root = this.newNode(0, ''); this.bfsOrder = []; }
    newNode(depth, label) { const n = new TrieNode(this.nodes.length, depth, label); this.nodes.push(n); return n; }
    insert(sequence, tag) {
      if (sequence === '') return;
      let current = this.root;
      for (const letter of sequence) {
        const num = validateCharToIndex(letter);
        if (num === -1) return;
        if (current.children[num] === null) current.children[num] = this.newNode(current.depth + 1, current.label + letter);
        current = current.children[num];
      }
      current.seqID = tag;
      current.patternLength = sequence.length;
    }
    createTrie(patterns) {
      for (let i = 0; i < patterns.length; i++) this.insert(patterns[i], i);
      this.failAndOutLinkage();
    }
    failAndOutLinkage() {
      const q = new Queue();
      const root = this.root;
      for (let i = 0; i < SIZE; i++) {
        if (root.children[i] !== null) { root.children[i].failure = root; q.enqueue(root.children[i]); }
      }
      while (!q.empty()) {
        const cur = q.top(); q.dequeue();
        this.bfsOrder.push(cur.id);
        for (let i = 0; i < SIZE; i++) {
          const child = cur.children[i];
          if (child !== null) {
            let f = cur.failure;
            while (f !== null && f.children[i] === null) f = f.failure;
            child.failure = (f === null) ? root : f.children[i];
            if (child.failure.seqID !== -1) child.output = child.failure;
            else child.output = child.failure.output;
            q.enqueue(child);
          }
        }
      }
    }
    // Returns the total count like the C++ search(), plus every match as [patternIndex, start].
    search(sequence) {
      let count = 0, steps = 0;
      const hits = [];
      const root = this.root;
      let current = root;
      for (let j = 0; j < sequence.length; j++) {
        const index = validateCharToIndex(sequence[j]);
        if (index === -1) { current = root; continue; }
        while (current !== root && current.children[index] === null) { current = current.failure; steps++; }
        if (current.children[index] !== null) current = current.children[index];
        steps++;
        if (current.seqID !== -1) { count++; hits.push(current.seqID, j - current.patternLength + 1); }
        let t = current.output;
        while (t !== null) { count++; hits.push(t.seqID, j - t.patternLength + 1); t = t.output; }
      }
      return { count, hits, steps };
    }
  }

  /* ---------- SuffixArray.cpp ---------- */

  function getBaseRank(c) {
    if (c === '$') return 0; if (c === 'A') return 1; if (c === 'C') return 2;
    if (c === 'G') return 3; if (c === 'T') return 4; return -1;
  }

  // Top-down merge sort with the same split (middle = length/2) and the same stable comparison
  // as merge() in SuffixArray.cpp: by left rank, then right rank, left side first on ties.
  // It sorts an array of suffix indices using rank arrays, with one scratch buffer instead of
  // new[] in every call, which gives the same order.
  function mergeSortTuples(idx, lr, rr, tmp, lo, len) {
    if (len <= 1) return;
    const mid = len >> 1;
    mergeSortTuples(idx, lr, rr, tmp, lo, mid);
    mergeSortTuples(idx, lr, rr, tmp, lo + mid, len - mid);
    let l = lo, r = lo + mid, i = lo;
    const lEnd = lo + mid, rEnd = lo + len;
    while (l < lEnd && r < rEnd) {
      const a = idx[l], b = idx[r];
      if (lr[a] < lr[b] || (lr[a] === lr[b] && rr[a] <= rr[b])) { tmp[i++] = a; l++; }
      else { tmp[i++] = b; r++; }
    }
    while (l < lEnd) tmp[i++] = idx[l++];
    while (r < rEnd) tmp[i++] = idx[r++];
    for (let k = lo; k < rEnd; k++) idx[k] = tmp[k];
  }

  function suffixArrayBuilder(word, onRound) {
    const length = word.length;
    const idx = new Int32Array(length), lr = new Int32Array(length), rr = new Int32Array(length);
    const tmp = new Int32Array(length);
    for (let i = 0; i < length; i++) {
      idx[i] = i;
      lr[i] = getBaseRank(word[i]);
      rr[i] = (i + 1 < length) ? getBaseRank(word[i + 1]) : -1;
    }
    mergeSortTuples(idx, lr, rr, tmp, 0, length);
    let rounds = 1;
    const newRanks = new Int32Array(length);
    for (let L = 2; L < length; L *= 2) {
      let currentRank = 0;
      newRanks[idx[0]] = currentRank;
      for (let i = 1; i < length; i++) {
        const a = idx[i], b = idx[i - 1];
        if (lr[a] !== lr[b] || rr[a] !== rr[b]) currentRank++;
        newRanks[a] = currentRank;
      }
      for (let i = 0; i < length; i++) {
        idx[i] = i;
        lr[i] = newRanks[i];
        rr[i] = (i + L < length) ? newRanks[i + L] : -1;
      }
      mergeSortTuples(idx, lr, rr, tmp, 0, length);
      rounds++;
      if (onRound) onRound(L);
    }
    return { sa: idx, rounds };
  }

  function compareSuffix(word, start, pattern, counter) {
    const wl = word.length, pl = pattern.length;
    for (let i = 0; i < pl; i++) {
      if (start + i >= wl) return -1;
      counter.c++;
      const w = word.charCodeAt(start + i), p = pattern.charCodeAt(i);
      if (w < p) return -1;
      if (w > p) return 1;
    }
    return 0;
  }

  function countPattern(word, sa, length, pattern) {
    const counter = { c: 0 };
    let first = -1, last = -1, probes = 0;
    let low = 0, high = length - 1;
    while (low <= high) {
      const mid = low + ((high - low) >> 1); probes++;
      const cmp = compareSuffix(word, sa[mid], pattern, counter);
      if (cmp === 0) { first = mid; high = mid - 1; }
      else if (cmp < 0) low = mid + 1;
      else high = mid - 1;
    }
    if (first === -1) return { count: 0, first: -1, last: -1, comparisons: counter.c, probes };
    low = first; high = length - 1;
    while (low <= high) {
      const mid = low + ((high - low) >> 1); probes++;
      const cmp = compareSuffix(word, sa[mid], pattern, counter);
      if (cmp === 0) { last = mid; low = mid + 1; }
      else if (cmp < 0) low = mid + 1;
      else high = mid - 1;
    }
    return { count: last - first + 1, first, last, comparisons: counter.c, probes };
  }

  /* ---------- running a full comparison, like main() ---------- */

  const ALGOS = [
    { id: 'aho', name: 'Aho-Corasick', cpp: 'AHO-CORASICK:' },
    { id: 'bf', name: 'Brute force', cpp: 'BRUTE FORCE:' },
    { id: 'rk', name: 'Rabin-Karp', cpp: 'RABIN KARP:' },
    { id: 'bmh', name: 'Boyer-Moore-Horspool', cpp: 'BOYER MOORE HORSPOOL:' },
    { id: 'sa', name: 'Suffix array', cpp: 'SUFFIX ARRAY:' },
  ];

  const now = (typeof performance !== 'undefined' && performance.now) ? () => performance.now() : () => Date.now();
  function median(a) { const s = [...a].sort((x, y) => x - y); return s[s.length >> 1]; }

  // opts: { algos: [ids], runs: number, rebuildSA: bool, keepPositions: bool }
  function runAll(text, patterns, opts, progress) {
    const o = Object.assign({ algos: ALGOS.map(a => a.id), runs: 1, rebuildSA: true }, opts || {});
    const results = {};
    const total = o.algos.length;
    let done = 0;
    for (const a of ALGOS) {
      if (!o.algos.includes(a.id)) continue;
      if (progress) progress({ algo: a.id, done, total });
      const times = [];
      let res;
      for (let r = 0; r < o.runs; r++) {
        const t0 = now();
        res = runOne(a.id, text, patterns, o, r === 0 ? progress : null);
        times.push(now() - t0);
      }
      res.ms = median(times);
      res.times = times;
      results[a.id] = res;
      done++;
    }
    if (progress) progress({ algo: null, done, total });
    return results;
  }

  function runOne(id, text, patterns, o, progress) {
    const per = patterns.map(() => ({ count: 0, positions: [] }));
    let total = 0;
    const extra = {};
    if (id === 'aho') {
      const aho = new AhoCorasick();
      aho.createTrie(patterns);
      const r = aho.search(text);
      total = r.count;
      for (let k = 0; k < r.hits.length; k += 2) { const p = per[r.hits[k]]; p.count++; p.positions.push(r.hits[k + 1]); }
      for (const p of per) p.positions.sort((x, y) => x - y);
      extra.steps = r.steps; extra.nodes = aho.nodes.length;
      return { total, per, extra };
    }
    if (id === 'sa') {
      let built = null; let comparisons = 0, rounds = 0;
      for (let i = 0; i < patterns.length; i++) {
        if (!built || o.rebuildSA) { built = suffixArrayBuilder(text); rounds = built.rounds; }
        const r = countPattern(text, built.sa, text.length, patterns[i]);
        per[i].count = r.count; total += r.count; comparisons += r.comparisons;
        if (r.count > 0) { const ps = []; for (let k = r.first; k <= r.last; k++) ps.push(built.sa[k]); ps.sort((x, y) => x - y); per[i].positions = ps; }
        if (progress && o.rebuildSA) progress({ algo: 'sa', sub: (i + 1) / patterns.length });
      }
      extra.comparisons = comparisons; extra.rounds = rounds; extra.builds = o.rebuildSA ? patterns.length : 1;
      return { total, per, extra };
    }
    let comparisons = 0, hashHits = 0, spurious = 0, alignments = 0;
    for (let i = 0; i < patterns.length; i++) {
      let r;
      if (id === 'bf') r = bruteForceSearch(text, patterns[i]);
      else if (id === 'rk') { r = rabinKarpSearch(text, patterns[i]); hashHits += r.hashHits; spurious += r.spurious; }
      else { r = searchBMH(text, patterns[i]); alignments += r.alignments; }
      per[i].count = r.count; per[i].positions = r.positions; total += r.count; comparisons += r.comparisons;
    }
    extra.comparisons = comparisons;
    if (id === 'rk') { extra.hashHits = hashHits; extra.spurious = spurious; }
    if (id === 'bmh') extra.alignments = alignments;
    return { total, per, extra };
  }

  // Formats a double the way `cout << x` does by default (6 significant digits, %g style).
  function cppDouble(x) {
    if (x === 0) return '0';
    if (!isFinite(x)) return String(x);
    const exp = Math.floor(Math.log10(Math.abs(x)));
    if (exp < -5 || exp >= 6) {
      let [m, e] = x.toExponential(5).split('e');
      m = m.replace(/\.?0+$/, '');
      const ev = parseInt(e, 10);
      return m + 'e' + (ev < 0 ? '-' : '+') + String(Math.abs(ev)).padStart(2, '0');
    }
    let s = x.toPrecision(6);
    if (s.includes('.')) s = s.replace(/\.?0+$/, '');
    return s;
  }

  // The table that main() prints, built from these results.
  function cppReport(results) {
    const lines = ['ALGORITHM:' + '                OCCURRENCES               TIMES'];
    const pad = { aho: 'AHO-CORASICK:                   ', bf: 'BRUTE FORCE:                    ', rk: 'RABIN KARP:                     ', bmh: 'BOYER MOORE HORSPOOL:           ', sa: 'SUFFIX ARRAY:                   ' };
    for (const id of ['aho', 'bf', 'rk', 'bmh', 'sa']) {
      if (!results[id]) continue;
      lines.push(pad[id] + results[id].total + '                  ' + cppDouble(results[id].ms));
    }
    lines.push('', '', 'EXPECTED:' + (results.bf ? results.bf.total : '?'));
    return lines.join('\n');
  }

  // Checks every algorithm against brute force (the project's EXPECTED baseline), pattern by
  // pattern, on both the count and the exact match positions. Keeps brute force's positions only.
  function summarize(results, patterns) {
    const ref = results.bf;
    const out = { algos: {}, patterns: patterns.map((p, i) => ({ pattern: p, count: ref ? ref.per[i].count : null, positions: ref ? ref.per[i].positions : [] })) };
    for (const id in results) {
      const r = results[id];
      let agree = true;
      const counts = r.per.map(x => x.count);
      if (ref) r.per.forEach((x, i) => {
        const a = x.positions, b = ref.per[i].positions;
        if (x.count !== ref.per[i].count || a.length !== b.length) { agree = false; return; }
        for (let k = 0; k < a.length; k++) if (a[k] !== b[k]) { agree = false; return; }
      });
      if (ref && r.total !== ref.total) agree = false;
      out.algos[id] = { total: r.total, ms: r.ms, times: r.times, counts, extra: r.extra, agree };
    }
    if (!ref) { // no baseline selected: positions from the first algorithm that ran
      const first = Object.values(results)[0];
      if (first) out.patterns.forEach((p, i) => { p.count = first.per[i].count; p.positions = first.per[i].positions; });
    }
    return out;
  }

  const api = {
    summarize,
    loadDNA, isValidDNA, firstInvalid, normalizePattern,
    bruteForceSearch, rabinKarpSearch, rkHash, RK_BASE, RK_MOD,
    HashTable, buildShiftTable, searchBMH,
    Queue, TrieNode, AhoCorasick, LETTERS, validateCharToIndex,
    getBaseRank, suffixArrayBuilder, countPattern,
    ALGOS, runAll, cppReport, cppDouble,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.DNAEngine = api;
  return api;
}
// The whole engine is one function so the app can also start it inside a Web Worker.
DNAEngineFactory(typeof self !== 'undefined' ? self : globalThis);
if (typeof self !== 'undefined') self.DNAEngineFactory = DNAEngineFactory;
