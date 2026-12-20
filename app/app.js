/* app.js — interface for the DNA pattern matcher. Algorithms live in engine.js. */
{
const E = window.DNAEngine;
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const n0 = x => Number(x).toLocaleString('en-US');
const PCOL = ['#ff2e7e', '#7a5cff', '#00a6a6', '#ff8a00', '#2b9348', '#3a86ff', '#c2185b', '#8d6e63', '#00897b', '#5e35b1'];
const pcol = i => PCOL[i % PCOL.length];
const ALGO_IDS = E.ALGOS.map(a => a.id);
const NAME = Object.fromEntries(E.ALGOS.map(a => [a.id, a.name]));
const BIG = 200000;           // above this many characters the sequence is shown as a file chip
const VIZ_MAX = 5000;         // "How it works" uses at most this many bases
const STORE = 'dnapm.v1';
const calm = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (_) { return false; } };

const st = {
  raw: '', text: '', fileName: '', patterns: [], algos: Object.fromEntries(ALGO_IDS.map(a => [a, true])),
  rebuild: true, runs: 1, sum: null, ranText: '', ranPats: [], page: 0, cur: null, all: null,
  how: { algo: 'bmh', pat: 0, step: 0 }, sample: ''
};
const icon = {
  ok: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
  no: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" aria-hidden="true"><path d="M12 7v6M12 17h.01"/></svg>',
  x: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.4" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  play: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>',
  pause: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 5h4v14H7zM13 5h4v14h-4z"/></svg>'
};

/* ---------- samples ---------- */
function randomDNA(n, seed) {
  const a = 'ACGT', out = new Array(n);
  let x = seed >>> 0;
  for (let i = 0; i < n; i++) { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; out[i] = a[x >>> 30]; }
  return out.join('');
}
const SAMPLES = {
  repo: { raw: 'ATATATATAT', name: 'dna.txt', pats: ['AT', 'TA'], info: 'The sample file from the repository' },
  '5k': { raw: () => randomDNA(5000, 2026), name: '', pats: ['ATG', 'TATA', 'GAATTC', 'CCG'], info: 'Random sample sequence made in the browser' },
  '1m': { raw: () => randomDNA(1000000, 7), name: 'Random 1,000,000 bases', pats: ['GATTACA', 'TATA', 'GAATTC', 'ACGTACGT', 'CCC'], info: 'Random sample made in the browser, for timing' }
};

/* ---------- sequence input ---------- */
function setRaw(raw, fileName) {
  st.raw = raw; st.fileName = fileName || '';
  const big = raw.length > BIG;
  $('seq').hidden = big; $('fileChip').classList.toggle('on', big);
  if (big) {
    $('fileName').textContent = st.fileName || 'Large sequence';
    $('fileInfo').textContent = ' ' + n0(raw.length) + ' characters, too long to show in the box';
  } else if ($('seq').value !== raw) $('seq').value = raw;
  parseSeq();
}
function parseSeq() {
  st.text = E.loadDNA(st.raw);
  const m = $('seqMsg');
  m.className = 'msg'; m.innerHTML = '';
  const bad = E.firstInvalid(st.text);
  if (!st.text.length) {
    $('seqStat').textContent = '';
    if (st.raw.trim().length) showSeqErr('No DNA sequence loaded. Only header lines (starting with &gt;) were found.');
  } else if (bad !== -1) {
    let others = 0; for (const c of st.text) if (!'ACGT'.includes(c)) others++;
    const ch = st.text[bad];
    const shown = ch === ' ' ? 'a space' : ch === '\t' ? 'a tab' : '“' + esc(ch) + '”';
    showSeqErr(`The sequence has ${n0(others)} character${others > 1 ? 's' : ''} other than A, C, G, T. The first is ${shown} at position ${n0(bad)}. The C++ program stops on a file like this with “The DNA file must contain only A, C, G and T.”`, true);
    $('seqStat').textContent = n0(st.text.length) + ' characters';
  } else {
    $('seqStat').textContent = n0(st.text.length) + ' bases';
  }
  drawHelix();
  save();
}
function showSeqErr(html, fix) {
  const m = $('seqMsg');
  m.className = 'msg err on';
  m.innerHTML = html + (fix ? '<br><button class="small" type="button" id="strip">Remove other characters</button>' : '');
  if (fix) $('strip').onclick = () => setRaw(st.text.replace(/[^ACGT]/g, ''), st.fileName);
}
let tSeq;
$('seq').addEventListener('input', e => { clearTimeout(tSeq); const v = e.target.value; tSeq = setTimeout(() => { st.sample = ''; setRaw(v, ''); }, 150); });
$('fileClear').onclick = () => { st.sample = ''; setRaw('', ''); $('seq').focus(); };
$('upload').onclick = () => $('file').click();
$('file').onchange = e => { if (e.target.files[0]) readFile(e.target.files[0]); e.target.value = ''; };
function readFile(f) {
  const r = new FileReader();
  r.onload = () => { st.sample = ''; setRaw(String(r.result), f.name); };
  r.onerror = () => showSeqErr('That file could not be read.');
  r.readAsText(f);
}
const drop = $('drop');
['dragenter', 'dragover'].forEach(t => drop.addEventListener(t, e => { e.preventDefault(); drop.classList.add('over'); }));
['dragleave', 'drop'].forEach(t => drop.addEventListener(t, e => { e.preventDefault(); drop.classList.remove('over'); }));
drop.addEventListener('drop', e => { const f = e.dataTransfer.files[0]; if (f) readFile(f); });
document.querySelectorAll('[data-sample]').forEach(b => b.onclick = () => loadSample(b.dataset.sample, true));
function loadSample(key, run) {
  const s = SAMPLES[key];
  st.sample = key;
  setRaw(typeof s.raw === 'function' ? s.raw() : s.raw, s.name);
  st.patterns = s.pats.slice(); s.pats.forEach(p => freshChips.add(p)); renderChips();
  $('patIn').value = ''; $('patMsg').className = 'msg err';
  showSampleNote(s.info);
  if (run) runSearch();
}
function showSampleNote(t) { const m = $('seqMsg'); if (m.classList.contains('err')) return; m.className = 'msg ok on'; m.textContent = t + '.'; }

/* ---------- patterns ---------- */
function addPatterns(str) {
  const toks = str.split(/[\s,;]+/).filter(Boolean);
  const bad = [];
  for (const t of toks) {
    const p = E.normalizePattern(t);
    if (!E.isValidDNA(p) || st.patterns.includes(p)) bad.push(t);
    else { st.patterns.push(p); freshChips.add(p); }
  }
  const m = $('patMsg');
  if (bad.length) { m.className = 'msg err on'; m.textContent = `Patterns must use only A, C, G, T and be different from each other. Not added: ${bad.join(', ')}.`; }
  else { m.className = 'msg err'; }
  renderChips();
  return bad.length === 0;
}
const freshChips = new Set();
function renderChips() {
  $('chips').innerHTML = st.patterns.length ? st.patterns.map((p, i) =>
    `<span class="chip${freshChips.has(p) ? ' new' : ''}" style="--pc:${pcol(i)}"><i></i>${esc(p)}<button type="button" data-rm="${i}" aria-label="Remove ${esc(p)}">${icon.x}</button></span>`).join('')
    : '<span class="hint">No patterns yet. Add at least one.</span>';
  freshChips.clear();
  save();
}
$('chips').addEventListener('click', e => {
  const b = e.target.closest('[data-rm]'); if (!b) return;
  st.patterns.splice(+b.dataset.rm, 1); renderChips(); $('patIn').focus();
});
$('addForm').addEventListener('submit', e => {
  e.preventDefault();
  const v = $('patIn').value.trim(); if (!v) return;
  if (addPatterns(v)) $('patIn').value = '';
});

/* ---------- options ---------- */
$('algos').innerHTML = E.ALGOS.map(a => `<label><input type="checkbox" id="al-${a.id}" data-al="${a.id}" checked> ${a.name}</label>`).join('');
$('algos').addEventListener('change', e => { const id = e.target.dataset.al; if (id) { st.algos[id] = e.target.checked; save(); } });
$('rebuild').onchange = e => { st.rebuild = e.target.checked; save(); };
$('runs').onchange = e => { st.runs = +e.target.value; save(); };

/* ---------- running ---------- */
let worker = null, workerOk = null, running = false;
function makeWorker() {
  const handler = `
self.onmessage = e => {
  const { text, patterns, opts } = e.data;
  const res = self.DNAEngine.runAll(text, patterns, opts, p => self.postMessage({ type: 'progress', p }));
  self.postMessage({ type: 'done', sum: self.DNAEngine.summarize(res, patterns) });
};
self.postMessage({ type: 'ready' });`;
  const src = '(' + window.DNAEngineFactory.toString() + ')(self);';
  return new Promise(res => {
    let w;
    try { w = new Worker(URL.createObjectURL(new Blob([src + '\n' + handler], { type: 'text/javascript' }))); }
    catch (_) { res(null); return; }
    const t = setTimeout(() => { w.terminate(); res(null); }, 4000);
    w.onmessage = e => { if (e.data.type === 'ready') { clearTimeout(t); res(w); } };
    w.onerror = () => { clearTimeout(t); w.terminate(); res(null); };
  });
}
function prog(p) {
  if (!p) return;
  const total = p.total || 1;
  let frac = p.done / total;
  if (p.sub) frac = (ALGO_IDS.filter(a => st.algos[a]).indexOf('sa') + p.sub) / total;
  $('progBar').style.width = Math.min(100, frac * 100) + '%';
  if (p.algo) $('progText').textContent = `Running ${NAME[p.algo]}` + (p.sub ? ` (${Math.round(p.sub * 100)}% of patterns)` : '') + '…';
}
async function runSearch() {
  if (running) return;
  if (!st.text.length) { showSeqErr('No DNA sequence loaded.'); $('seq').focus(); return; }
  if (E.firstInvalid(st.text) !== -1) { $('seqMsg').scrollIntoView({ block: 'center' }); return; }
  const pending = $('patIn').value.trim();
  if (pending) { if (!addPatterns(pending)) return; $('patIn').value = ''; }
  if (!st.patterns.length) { const m = $('patMsg'); m.className = 'msg err on'; m.textContent = 'Add at least one pattern to search for.'; $('patIn').focus(); return; }
  const algos = ALGO_IDS.filter(a => st.algos[a]);
  if (!algos.length) { const m = $('patMsg'); m.className = 'msg err on'; m.textContent = 'Pick at least one algorithm.'; return; }
  running = true;
  $('run').disabled = true; $('run').classList.add('busy'); $('prog').classList.add('on'); $('progBar').style.width = '0%'; $('progText').textContent = 'Starting…';
  const text = st.text, pats = st.patterns.slice();
  const opts = { algos, runs: st.runs, rebuildSA: st.rebuild };
  let sum = null;
  if (workerOk === null) { worker = await makeWorker(); workerOk = !!worker; }
  if (worker) {
    $('stop').hidden = false;
    sum = await new Promise(res => {
      worker.onmessage = e => { if (e.data.type === 'progress') prog(e.data.p); else if (e.data.type === 'done') res(e.data.sum); };
      worker.onerror = () => res(null);
      stopper = () => res('stopped');
      worker.postMessage({ text, patterns: pats, opts });
    });
    $('stop').hidden = true;
  } else {
    await new Promise(r => setTimeout(r, 40));
    try { sum = E.summarize(E.runAll(text, pats, opts), pats); } catch (_) { sum = null; }
  }
  running = false; $('run').disabled = false; $('run').classList.remove('busy'); $('prog').classList.remove('on');
  if (sum === 'stopped') { $('progText').textContent = 'Stopped'; return; }
  if (!sum) { $('headline').textContent = 'Something went wrong while searching'; return; }
  st.sum = sum; st.ranText = text; st.ranPats = pats; st.page = 0; st.cur = null;
  buildAll(); renderResults(); renderSeq(); resetHow(); renderOut();
}
let stopper = null;
$('stop').onclick = () => { $('run').classList.remove('busy'); if (worker) { worker.terminate(); worker = null; workerOk = null; } running = false; if (stopper) stopper(); };
$('run').onclick = runSearch;
document.addEventListener('keydown', e => { if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') runSearch(); });

/* ---------- results ---------- */
function fmtMs(ms) { if (ms < 0.1) return '<0.1 ms'; if (ms < 10) return ms.toFixed(2) + ' ms'; if (ms < 1000) return ms.toFixed(1) + ' ms'; return (ms / 1000).toFixed(2) + ' s'; }
function workLine(id, x) {
  if (!x) return '';
  if (id === 'aho') return `${n0(x.steps)} trie steps, ${n0(x.nodes)} nodes`;
  if (id === 'bf') return `${n0(x.comparisons)} letter checks`;
  if (id === 'rk') return `${n0(x.hashHits)} hash hits, ${n0(x.spurious)} false`;
  if (id === 'bmh') return `${n0(x.comparisons)} letter checks, ${n0(x.alignments)} jumps`;
  if (id === 'sa') return `built ${n0(x.builds)} time${x.builds > 1 ? 's' : ''}, ${x.rounds} rounds`;
  return '';
}
function renderResults() {
  const s = st.sum, ids = Object.keys(s.algos);
  const total = s.patterns.reduce((a, p) => a + p.count, 0);
  countUp($('headline'), total, t => `${n0(t)} match${total === 1 ? '' : 'es'} in ${n0(st.ranText.length)} bases`);
  const disagree = s.algos.bf ? ids.filter(a => !s.algos[a].agree) : [];
  $('verdict').innerHTML = !s.algos.bf ? `<span class="verdict no">${icon.no}Turn on brute force to check the others against it</span>`
    : disagree.length ? `<span class="verdict no">${icon.no}${disagree.map(a => esc(NAME[a])).join(', ')} differ${disagree.length === 1 ? 's' : ''} from brute force</span>`
    : `<span class="verdict ok">${icon.ok}${ids.length > 1 ? `All ${ids.length} algorithms agree on every count and position` : 'Brute force only'}</span>`;
  const fastest = ids.reduce((a, b) => s.algos[a].ms <= s.algos[b].ms ? a : b);
  $('figs').innerHTML = [
    [n0(st.ranPats.length), 'patterns searched'],
    [NAME[fastest], 'fastest here'],
    [fmtMs(s.algos[fastest].ms), 'its time']
  ].map(([b, t]) => `<div class="fig"><b>${esc(b)}</b><span>${t}</span></div>`).join('');
  const max = Math.max(...ids.map(a => s.algos[a].ms), 0.001);
  $('bars').innerHTML = E.ALGOS.map(a => {
    const r = s.algos[a.id];
    if (!r) return `<div class="bar off"><div class="nm">${a.name}<small>Not run</small></div><div class="tr"></div><div class="ms">–</div></div>`;
    return `<div class="bar${a.id === fastest && ids.length > 1 ? ' best' : ''}"><div class="nm">${a.name}<small>${esc(workLine(a.id, r.extra))}</small></div>
      <div class="tr"><div class="fl" style="width:0" data-w="${(r.ms / max * 100).toFixed(1)}"></div></div>
      <div class="ms">${fmtMs(r.ms)}<small>${n0(r.total)} found${r.agree === false && s.algos.bf ? ' <span class="no-t">differs</span>' : ''}</small></div></div>`;
  }).join('');
  growBars();
  $('timeNote').textContent = (st.runs > 1 ? `Median of ${st.runs} runs` : 'One run') + ', in this browser';
  $('ptable').tBodies[0].innerHTML = s.patterns.map((p, i) => {
    const firsts = Array.from(p.positions.slice(0, 6)).map(n0).join(', ') + (p.count > 6 ? ', …' : '');
    const perAlgo = ids.filter(a => s.algos[a].counts[i] !== p.count);
    return `<tr style="animation-delay:${Math.min(i, 12) * 50}ms"><td><span class="chip" style="--pc:${pcol(i)};padding-right:12px"><i></i>${esc(p.pattern)}</span></td>
      <td class="num">${n0(p.count)}${perAlgo.length ? ` <span class="no-t">(${perAlgo.map(a => NAME[a] + ' ' + s.algos[a].counts[i]).join(', ')})</span>` : ''}</td>
      <td class="pos">${p.count ? firsts : 'Not found'}</td>
      <td>${p.count ? `<button class="small" type="button" data-show="${i}">Show</button>` : ''}</td></tr>`;
  }).join('');
}
$('ptable').addEventListener('click', e => {
  const b = e.target.closest('[data-show]'); if (!b) return;
  const i = +b.dataset.show, pos = st.sum.patterns[i].positions[0];
  st.cur = { p: i, pos }; showTab('seq'); jumpTo(pos); $('v-seq').scrollIntoView({ block: 'start' });
});

function countUp(el, to, fmt) {
  if (calm() || to < 2) { el.textContent = fmt(to); return; }
  const t0 = performance.now(), dur = 900, from = 0;
  const tick = now => { const k = Math.min(1, (now - t0) / dur), e = 1 - (1 - k) ** 3; el.textContent = fmt(Math.round(from + (to - from) * e)); if (k < 1) requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
}
function growBars() {
  const fills = [...document.querySelectorAll('#bars .fl[data-w]')];
  document.querySelectorAll('#bars .bar').forEach((b, i) => b.style.animationDelay = (i * 60) + 'ms');
  void document.body.offsetWidth;
  requestAnimationFrame(() => fills.forEach((f, i) => { f.style.transitionDelay = (120 + i * 90) + 'ms'; f.style.width = f.dataset.w + '%'; }));
}

/* ---------- all match starts, merged, for next/previous ---------- */
function buildAll() {
  const ps = st.sum.patterns; let n = 0; ps.forEach(p => n += p.positions.length);
  const pos = new Int32Array(n), pat = new Int16Array(n); let k = 0;
  ps.forEach((p, i) => { for (const x of p.positions) { pos[k] = x; pat[k++] = i; } });
  const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => pos[a] - pos[b] || pat[a] - pat[b]);
  st.all = { pos: Int32Array.from(order, i => pos[i]), pat: Int16Array.from(order, i => pat[i]) };
}

/* ---------- sequence viewer ---------- */
let perLine = 60; const LINES = 16;
function measure() {
  const box = $('seqView');
  const probe = document.createElement('span'); probe.textContent = 'ACGTACGTAC'; probe.style.visibility = 'hidden';
  box.appendChild(probe); const cw = probe.getBoundingClientRect().width / 10 || 9; probe.remove();
  const digits = String(Math.max(st.ranText.length, 10)).length;
  const avail = box.parentElement.clientWidth - 32 - (digits + 1.5) * cw;
  perLine = Math.max(10, Math.floor(avail / cw / 10) * 10);
}
function lowerBound(a, x) { let lo = 0, hi = a.length; while (lo < hi) { const m = (lo + hi) >> 1; if (a[m] < x) lo = m + 1; else hi = m; } return lo; }
function renderSeq() {
  const text = st.ranText || st.text, box = $('seqView');
  if (!text.length) { box.textContent = 'No sequence yet.'; $('pgInfo').textContent = ''; $('legend').innerHTML = ''; return; }
  measure();
  const size = perLine * LINES, pages = Math.ceil(text.length / size);
  st.page = Math.max(0, Math.min(st.page, pages - 1));
  const s = st.page * size, e = Math.min(text.length, s + size);
  const cov = new Int16Array(e - s), cnt = new Uint8Array(e - s), cov2 = new Int16Array(e - s);
  const pats = st.sum ? st.sum.patterns : [];
  pats.forEach((p, i) => {
    const L = p.pattern.length, arr = p.positions;
    for (let k = lowerBound(arr, s - L + 1); k < arr.length && arr[k] < e; k++) {
      for (let c = Math.max(arr[k], s); c < Math.min(arr[k] + L, e); c++) {
        const j = c - s; if (!cnt[j]) cov[j] = i + 1; else if (!cov2[j] && cov[j] !== i + 1) cov2[j] = i + 1; if (cnt[j] < 255) cnt[j]++;
      }
    }
  });
  const cur = st.cur ? [st.cur.pos, st.cur.pos + pats[st.cur.p].pattern.length] : [-1, -1];
  const digits = String(text.length).length;
  let html = '';
  for (let ls = s; ls < e; ls += perLine) {
    html += `<span class="ln" style="width:${digits}ch">${ls}</span>`;
    const le = Math.min(e, ls + perLine);
    for (let c = ls; c < le; c++) {
      const j = c - s, b = text[c], inCur = c >= cur[0] && c < cur[1];
      if (cov[j] || inCur) {
        const pc = cov[j] ? pcol(cov[j] - 1) : 'transparent', pc2 = cov2[j] ? pcol(cov2[j] - 1) : pc;
        html += `<span class="b-${b} m${cnt[j] > 1 ? ' mm' : ''}${inCur ? ' cur' : ''}" style="--pc:${pc};--pc2:${pc2}">${b}</span>`;
      } else html += `<span class="b-${b}">${b}</span>`;
    }
    html += '\n';
  }
  box.innerHTML = html;
  $('pgInfo').textContent = `Bases ${n0(s)}–${n0(e - 1)} of ${n0(text.length)}, page ${n0(st.page + 1)} of ${n0(pages)}`;
  $('pgPrev').disabled = st.page === 0; $('pgNext').disabled = st.page >= pages - 1;
  const hasM = st.all && st.all.pos.length; $('mPrev').disabled = $('mNext').disabled = !hasM;
  $('legend').innerHTML = pats.map((p, i) => `<span style="--pc:${pcol(i)}"><i></i><b class="mono">${esc(p.pattern)}</b> ${n0(p.count)}</span>`).join('') +
    (pats.length ? '<span>Double line: two matches overlap</span>' : '');
}
function jumpTo(pos) { measure(); const size = perLine * LINES; st.page = Math.floor(pos / size); renderSeq(); }
$('pgPrev').onclick = () => { st.page--; renderSeq(); };
$('pgNext').onclick = () => { st.page++; renderSeq(); };
function stepMatch(dir) {
  const A = st.all; if (!A || !A.pos.length) return;
  let k;
  if (!st.cur) k = dir > 0 ? lowerBound(A.pos, st.page * perLine * LINES) : lowerBound(A.pos, st.page * perLine * LINES) - 1;
  else {
    // find current entry, then move one
    let i = lowerBound(A.pos, st.cur.pos);
    while (i < A.pos.length && A.pos[i] === st.cur.pos && A.pat[i] !== st.cur.p) i++;
    k = i + dir;
  }
  k = (k + A.pos.length) % A.pos.length;
  st.cur = { p: A.pat[k], pos: A.pos[k] }; jumpTo(st.cur.pos);
  const p = st.sum.patterns[st.cur.p].pattern;
  $('pgInfo').textContent = `${p} at position ${n0(st.cur.pos)}. ` + $('pgInfo').textContent;
}
$('mNext').onclick = () => stepMatch(1);
$('mPrev').onclick = () => stepMatch(-1);
$('goForm').addEventListener('submit', e => {
  e.preventDefault(); const t = st.ranText || st.text; const v = parseInt($('goPos').value, 10);
  if (isNaN(v) || !t.length) return; jumpTo(Math.max(0, Math.min(t.length - 1, v)));
});
let lastW = 0;
const seqRO = new ResizeObserver(en => { const w = Math.round(en[0].contentRect.width); if (Math.abs(w - lastW) > 8) { lastW = w; const first = st.page * perLine * LINES; measure(); st.page = Math.floor(first / (perLine * LINES)); renderSeq(); } });
seqRO.observe($('v-seq'));

/* ---------- tabs ---------- */
function showTab(v) {
  document.querySelectorAll('nav.tabs button').forEach(b => b.setAttribute('aria-selected', String(b.dataset.v === v)));
  document.querySelectorAll('.view').forEach(x => x.classList.toggle('on', x.id === 'v-' + v));
  if (v === 'seq') renderSeq();
  if (v === 'how') renderHow();
}
document.querySelector('nav.tabs').addEventListener('click', e => { const b = e.target.closest('[data-v]'); if (b) showTab(b.dataset.v); });
document.querySelector('nav.tabs').addEventListener('keydown', e => {
  if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
  const bs = [...document.querySelectorAll('nav.tabs button')], i = bs.findIndex(b => b.getAttribute('aria-selected') === 'true');
  const n = bs[(i + (e.key === 'ArrowRight' ? 1 : bs.length - 1)) % bs.length]; n.focus(); showTab(n.dataset.v);
});

/* ---------- how it works ---------- */
$('howAlgo').innerHTML = E.ALGOS.map(a => `<button type="button" data-h="${a.id}" aria-pressed="false">${a.name}</button>`).join('');
$('howAlgo').addEventListener('click', e => { const b = e.target.closest('[data-h]'); if (!b) return; st.how.algo = b.dataset.h; st.how.step = 0; stopPlay(); renderHow(); });
$('howPat').onchange = e => { st.how.pat = +e.target.value; st.how.step = 0; stopPlay(); renderHow(); };
let steps = null, stepsKey = '', sideKey = '', timer = null;
function resetHow() {
  st.how.pat = Math.min(st.how.pat, st.ranPats.length - 1); st.how.step = 0; stepsKey = ''; sideKey = '';
  $('howPat').innerHTML = st.ranPats.map((p, i) => `<option value="${i}">${esc(p)}</option>`).join('');
  $('howPat').value = String(st.how.pat);
  if ($('v-how').classList.contains('on')) renderHow();
}
const vizText = () => st.ranText.slice(0, VIZ_MAX);
const cutNote = () => st.ranText.length > VIZ_MAX ? `<p class="note">This view uses the first ${n0(VIZ_MAX)} bases of the sequence.</p>` : '';

function makeSteps(algo, text, pat) {
  const n = text.length, m = pat.length, out = [], CAP = 400;
  if (m === 0 || m > n) return out;
  if (algo === 'bf' || algo === 'rk') {
    const ph = E.rkHash(pat, 0, m);
    let wh = E.rkHash(text, 0, m), found = 0;
    const pw = (() => { let p = 1; for (let k = 1; k < m; k++) p = (p * 256) % E.RK_MOD; return p; })();
    for (let i = 0; i + m <= n && out.length < CAP; i++) {
      const cmp = []; let ok = false;
      if (algo === 'bf' || wh === ph) {
        let j = 0; while (j < m) { const h = text[i + j] === pat[j]; cmp.push([j, h]); if (!h) break; j++; }
        ok = j === m;
      }
      if (ok) found++;
      out.push({ pos: i, cmp, ok, shift: 1, wh, ph, found });
      if (i + m < n) { wh = (wh - (text.charCodeAt(i) * pw) % E.RK_MOD + E.RK_MOD) % E.RK_MOD; wh = (wh * 256 + text.charCodeAt(i + m)) % E.RK_MOD; }
    }
  } else if (algo === 'bmh') {
    const tbl = E.buildShiftTable(pat); let pos = 0, found = 0;
    while (pos <= n - m && out.length < CAP) {
      const cmp = []; let j = m - 1;
      while (j >= 0) { const h = pat[j] === text[pos + j]; cmp.push([j, h]); if (!h) break; j--; }
      const ok = j < 0; if (ok) found++;
      const key = text[pos + m - 1], v = tbl.get(key), shift = v === undefined ? m : v;
      out.push({ pos, cmp, ok, shift, key, inTable: v !== undefined, found });
      pos += shift;
    }
  }
  return out;
}
function stopPlay() { if (timer) { clearInterval(timer); timer = null; } }
function renderHow() {
  if (!st.sum) { $('howMain').innerHTML = '<p>Run a search first.</p>'; $('howSide').innerHTML = ''; return; }
  document.querySelectorAll('#howAlgo button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.h === st.how.algo)));
  const a = st.how.algo, pat = st.ranPats[st.how.pat] || st.ranPats[0];
  if (a === 'aho') return renderAho();
  if (a === 'sa') return renderSA(pat);
  const text = vizText(), key = a + '|' + pat + '|' + text.length + '|' + st.ranText.slice(0, 64);
  if (key !== stepsKey) { steps = makeSteps(a, text, pat); stepsKey = key; }
  renderStepper(a, text, pat);
  if (sideKey !== key) { renderSide(a, pat); sideKey = key; }
}
function renderStepper(a, text, pat) {
  const m = pat.length;
  if (!steps.length) { $('howMain').innerHTML = `<h3>${NAME[a]}</h3><p style="margin-top:8px">The pattern is longer than the sequence, so there is nothing to compare.</p>`; return; }
  const i = Math.min(st.how.step, steps.length - 1), s = steps[i];
  const W = Math.max(m + 10, 22), vs = Math.max(0, Math.min(s.pos - 4, text.length - W)), ve = Math.min(text.length, vs + W);
  const res = new Map(s.cmp.map(([j, h]) => [j, h]));
  let top = '', bot = '';
  for (let c = vs; c < ve; c++) {
    const j = c - s.pos, inW = j >= 0 && j < m;
    let cls = 'cell b-' + text[c];
    if (inW) cls += res.has(j) ? (res.get(j) ? ' hit' : ' miss') : ' win';
    if (a === 'bmh' && c === s.pos + m - 1) cls += ' key';
    top += `<div class="${cls}">${(c % 5 === 0) ? `<small>${c}</small>` : ''}${text[c]}</div>`;
    bot += inW ? `<div class="cell b-${pat[j]}${res.has(j) ? (res.get(j) ? ' hit' : ' miss') : ''}">${pat[j]}</div>` : '<div class="cell ghost"></div>';
  }
  let say;
  const nc = s.cmp.length, last = s.cmp[nc - 1];
  if (a === 'bf') say = s.ok ? `All ${m} letters match from left to right: <b>match at position ${s.pos}</b>. Move one place right.`
    : `Compared ${nc} letter${nc > 1 ? 's' : ''} from left to right. Letter ${last[0] + 1} differs (${text[s.pos + last[0]]} in the text, ${pat[last[0]]} in the pattern). Move one place right.`;
  else if (a === 'rk') say = s.wh !== s.ph ? `Window hash ${n0(s.wh)} is not the pattern hash ${n0(s.ph)}, so no letters are compared. Roll the hash one place right.`
    : s.ok ? `Hashes are equal (${n0(s.ph)}), and checking the letters confirms it: <b>match at position ${s.pos}</b>.`
    : `Hashes are equal (${n0(s.ph)}) but the letters differ: a false hit. Move on.`;
  else say = (s.ok ? `All ${m} letters match from right to left: <b>match at position ${s.pos}</b>. `
    : `Compared ${nc} letter${nc > 1 ? 's' : ''} from right to left until a mismatch. `) +
    `The letter under the pattern's last place is <b>${s.key}</b>, ` + (s.inTable ? `and the shift table says move <b>${s.shift}</b>.` : `which is not in the shift table, so move the full pattern length, <b>${s.shift}</b>.`);
  $('howMain').innerHTML = `<h3>${NAME[a]}: step through the search</h3>
    <div class="stage"><div class="cells" style="margin-top:18px">${top}</div><div class="cells prow">${bot}</div></div>
    <p class="narr">${say}</p>
    <div class="ctr">
      <button class="small" type="button" id="sBack" ${i === 0 ? 'disabled' : ''}>Back</button>
      <button class="small" type="button" id="sPlay">${timer ? icon.pause + 'Pause' : icon.play + 'Play'}</button>
      <button class="small" type="button" id="sNext" ${i >= steps.length - 1 ? 'disabled' : ''}>Next</button>
      <button class="small" type="button" id="sReset">Restart</button>
      <span class="count">Step ${i + 1} of ${steps.length}${steps.length === 400 ? '+' : ''}, ${s.found} found</span>
    </div>${cutNote()}`;
  $('sBack').onclick = () => { stopPlay(); st.how.step = i - 1; renderHow(); };
  $('sNext').onclick = () => { stopPlay(); st.how.step = i + 1; renderHow(); };
  $('sReset').onclick = () => { stopPlay(); st.how.step = 0; renderHow(); };
  $('sPlay').onclick = () => {
    if (timer) { stopPlay(); renderHow(); return; }
    if (st.how.step >= steps.length - 1) st.how.step = 0;
    timer = setInterval(() => { if (st.how.step >= steps.length - 1 || !$('v-how').classList.contains('on')) { stopPlay(); renderHow(); return; } st.how.step++; renderHow(); $('sPlay')?.focus(); }, 750);
    renderHow(); $('sPlay').focus();
  };
}
function statGrid(items) { return `<div class="stats">${items.map(([b, t]) => `<div><b>${b}</b><span>${t}</span></div>`).join('')}</div>`; }
function renderSide(a, pat) {
  const text = st.ranText, n = text.length, m = pat.length, idx = st.how.pat, sum = st.sum;
  const count = sum.patterns[idx].count;
  let h = '';
  if (a === 'bf') {
    const r = E.bruteForceSearch(text, pat);
    h = `<h3>Brute force</h3><div class="prose" style="margin-top:8px"><p>Try every starting position and compare letter by letter. It is the baseline the other four are checked against (the <code>EXPECTED</code> line in <code>main.cpp</code>).</p></div>
      ${statGrid([[n0(count), 'matches of ' + esc(pat)], [n0(r.comparisons), 'letter checks'], [n0(Math.max(0, n - m + 1)), 'start positions tried'], ['O(n·m)', 'worst case']])}`;
  } else if (a === 'rk') {
    const r = E.rabinKarpSearch(text, pat);
    h = `<h3>Rabin-Karp</h3><div class="prose" style="margin-top:8px"><p>Each window of ${m} letters becomes one number: a base-256 hash, taken mod 1,000,000,007. The next window's hash is rolled from the current one, and letters are compared only when the hashes are equal.</p></div>
      ${statGrid([[n0(r.patternHash), 'hash of ' + esc(pat)], [n0(r.power), '256<sup>m−1</sup> mod p, removes the outgoing letter'], [n0(r.hashHits), 'windows with an equal hash'], [n0(r.spurious), 'false hits (hash equal, letters not)']])}`;
  } else if (a === 'bmh') {
    const r = E.searchBMH(text, pat), t = r.table || E.buildShiftTable(pat);
    const sh = ['A', 'C', 'G', 'T'].map(c => { const v = t.get(c); return `<div><b class="b-${c}">${c}</b><b>${v === undefined ? m : v}</b><span>${v === undefined ? 'not in table' : 'from table'}</span></div>`; }).join('');
    const slots = t.table.map((s, k) => `<div class="slot${s.occupied ? ' occ' : ''}">${k}<b>${s.occupied ? esc(s.key) + ':' + s.value : '·'}</b></div>`).join('');
    h = `<h3>Boyer-Moore-Horspool</h3><div class="prose" style="margin-top:8px"><p>Compare from the pattern's right end. After each try, look at the text letter under the pattern's last place and jump by its shift: the distance from that letter's last place in the pattern (not counting the final letter) to the end.</p></div>
      <div class="sh">${sh}<div><b>${m}</b><b>&nbsp;</b><span>default shift</span></div></div>
      ${statGrid([[n0(count), 'matches'], [n0(r.alignments), `alignments, versus ${n0(Math.max(0, n - m + 1))} for brute force`], [n0(r.comparisons), 'letter checks']])}
      <h3 style="margin-top:18px">Inside the HashTable</h3>
      <p class="note" style="margin-top:4px">${t.capacity} slots, open addressing with linear probing. Slot = character code mod ${t.capacity}. ${t.getSize()} of ${t.capacity} used.</p>
      <div class="slots">${slots}</div>`;
  }
  $('howSide').innerHTML = h;
}
function renderAho() {
  const pats = st.ranPats, aho = new E.AhoCorasick(); aho.createTrie(pats);
  const r = aho.search(st.ranText), nodes = aho.nodes, N = nodes.length;
  const cw = Math.max(320, $('howMain').clientWidth - 40);
  let svg = '';
  if (N <= 140) {
    // tidy layout: leaves in order, parents centred over their children
    let leaf = 0; const X = new Array(N), Y = new Array(N);
    const place = nd => {
      const kids = nd.children.filter(Boolean);
      if (!kids.length) X[nd.id] = leaf++;
      else { kids.forEach(place); X[nd.id] = (X[kids[0].id] + X[kids[kids.length - 1].id]) / 2; }
      Y[nd.id] = nd.depth;
    };
    place(aho.root);
    const depth = Math.max(...Y), gx = 46, gy = 70, w = Math.max(cw, leaf * gx + 40), h = depth * gy + 70;
    const px = id => 20 + gx / 2 + X[id] * gx + (w - (leaf * gx + 40)) / 2, py = id => 34 + Y[id] * gy;
    const patIdx = new Map(pats.map((p, i) => [p, i]));
    let edges = '', fails = '', outs = '', circ = '';
    for (const nd of nodes) {
      nd.children.forEach((c, k) => { if (c) edges += `<line x1="${px(nd.id)}" y1="${py(nd.id)}" x2="${px(c.id)}" y2="${py(c.id)}" style="stroke:var(--line);stroke-width:2.5"/>`; });
      if (nd.failure && nd.failure !== aho.root) {
        const x1 = px(nd.id), y1 = py(nd.id), x2 = px(nd.failure.id), y2 = py(nd.failure.id), mx = (x1 + x2) / 2 + (y1 - y2) * 0.25, my = (y1 + y2) / 2 - 24;
        fails += `<path d="M${x1} ${y1} Q${mx} ${my} ${x2} ${y2}" fill="none" style="stroke:var(--accent);stroke-width:1.6;stroke-dasharray:5 4" marker-end="url(#ah)"/>`;
      }
    }
    for (const nd of nodes) {
      const end = nd.seqID !== -1, c = end ? pcol(patIdx.get(nd.label) ?? nd.seqID) : null;
      const L = nd.label ? nd.label[nd.label.length - 1] : '';
      circ += `<g><circle cx="${px(nd.id)}" cy="${py(nd.id)}" r="16" style="fill:${end ? c : 'var(--surface)'};stroke:${end ? c : 'var(--line)'};stroke-width:2"/>` +
        `<text x="${px(nd.id)}" y="${py(nd.id) + 5}" text-anchor="middle" style="font:700 14px var(--mono);fill:${end ? '#fff' : `var(--${L || 'ink'})`}">${nd.id === 0 ? '·' : L}</text>` +
        (end ? `<text x="${px(nd.id)}" y="${py(nd.id) + 34}" text-anchor="middle" style="font:600 12px var(--mono);fill:var(--muted)">${esc(nd.label)}</text>` : '') + '</g>';
    }
    svg = `<div class="trie-wrap"><svg id="trie" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="Trie of the patterns with failure links">
      <defs><marker id="ah" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" style="fill:var(--accent)"/></marker></defs>
      ${edges}${fails}${circ}</svg></div>
      <div class="legend"><span><i style="background:var(--line)"></i>trie edge</span><span><i style="background:var(--accent)"></i>failure link (links to the root left out)</span><span>Filled node: a pattern ends here</span></div>`;
  } else svg = `<p style="margin-top:10px">The trie has ${n0(N)} nodes, too many to draw clearly. Remove some patterns to see it.</p>`;
  $('howMain').innerHTML = `<h3>Aho-Corasick: the trie it builds</h3><p class="note" style="margin:4px 0 12px">All patterns share one trie, so the text is read once for every pattern together.</p>${svg}`;
  const ends = nodes.filter(n => n.output).length;
  $('howSide').innerHTML = `<h3>Aho-Corasick</h3><div class="prose" style="margin-top:8px"><p>Patterns go into a trie with four children per node (A, T, C, G). A breadth-first pass with the project's linked-list Queue sets each node's failure link: the longest proper suffix that is also in the trie. Output links catch shorter patterns inside longer ones.</p></div>
    ${statGrid([[n0(N), 'trie nodes'], [n0(r.count), 'matches, all patterns'], [n0(r.steps), 'trie steps for ' + n0(st.ranText.length) + ' letters'], [n0(ends), 'nodes with an output link']])}
    <p class="note">BFS order: ${aho.bfsOrder.slice(0, 30).map(id => esc(nodes[id].label)).join(', ')}${aho.bfsOrder.length > 30 ? ', …' : ''}</p>`;
}
function renderSA(pat) {
  const text = vizText(), n = text.length;
  const t0 = performance.now(), b = E.suffixArrayBuilder(text), ms = performance.now() - t0;
  const r = E.countPattern(text, b.sa, n, pat);
  let lo = r.first, hi = r.last;
  if (r.count === 0) { // where it would be: first suffix not smaller than the pattern
    let L = 0, H = n; while (L < H) { const md = (L + H) >> 1; if (text.substr(b.sa[md], pat.length) < pat) L = md + 1; else H = md; } lo = L; hi = L - 1;
  }
  const from = Math.max(0, lo - 4), to = Math.min(n - 1, Math.max(hi, lo) + 4);
  const rows = [];
  for (let k = from; k <= to && rows.length < 40; k++) {
    const s = b.sa[k], suf = text.substr(s, 28);
    const inR = k >= r.first && k <= r.last && r.count;
    rows.push(`<tr class="${inR ? 'inr' : ''}"><td>${k}</td><td>${s}</td><td>${[...suf].map(c => `<span class="b-${c}">${c}</span>`).join('')}${n - s > 28 ? '…' : '$'}</td></tr>`);
  }
  $('howMain').innerHTML = `<h3>Suffix array: sorted suffixes near ${esc(pat)}</h3>
    <p class="note" style="margin:4px 0 10px">${r.count ? `Rows ${r.first} to ${r.last} start with ${esc(pat)}, so it occurs ${r.count} time${r.count > 1 ? 's' : ''}: last − first + 1.` : `No suffix starts with ${esc(pat)}. It would sit at row ${lo}.`}</p>
    <div class="scroll"><table class="satable"><thead><tr><th>Row</th><th>Starts at</th><th>Suffix</th></tr></thead><tbody>${rows.join('')}</tbody></table></div>${cutNote()}`;
  const x = st.sum.algos.sa ? st.sum.algos.sa.extra : null;
  $('howSide').innerHTML = `<h3>Suffix array</h3><div class="prose" style="margin-top:8px"><p>Every suffix of the text is sorted by prefix doubling: each round ranks prefixes of length L, then pairs two ranks to sort by length 2L, using the project's merge sort. Two binary searches then find the first and last suffix that start with the pattern.</p></div>
    ${statGrid([[n0(n), 'suffixes sorted here'], [n0(b.rounds), 'sorting rounds'], [n0(r.probes), 'binary search probes'], [ms < 1 ? '<1 ms' : ms.toFixed(1) + ' ms', 'build time here']])}
    ${x ? `<p class="note">In the full search the array was built ${n0(x.builds)} time${x.builds > 1 ? 's' : ''}${st.rebuild ? ', once per pattern like main.cpp' : ''}.</p>` : ''}`;
}

/* ---------- program output ---------- */
function renderOut() { $('cppOut').textContent = E.cppReport(st.sum.algos); }
function copy(btn, text) {
  const done = () => { const s = btn.querySelector('span'); const o = s.textContent; s.textContent = 'Copied'; setTimeout(() => s.textContent = o, 1400); };
  try { navigator.clipboard.writeText(text).then(done, () => sel(text, done)); } catch (_) { sel(text, done); }
}
function sel(text, done) { const t = document.createElement('textarea'); t.value = text; document.body.appendChild(t); t.select(); try { document.execCommand('copy'); done(); } catch (_) {} t.remove(); }
$('copyOut').onclick = () => copy($('copyOut'), $('cppOut').textContent);
$('copyBuild').onclick = () => copy($('copyBuild'), $('buildCmd').textContent);

/* ---------- helix: built once, then turns slowly; it zips together when the page opens ---------- */
const HX = { N: 34, x0: 18, x1: 582, cy: 75, amp: 52, turns: 2.3, phase: 0, k: 0, t0: 0, built: false, bases: '' };
const COMP = { A: 'T', T: 'A', C: 'G', G: 'C' };
function buildHelix() {
  const ns = 'http://www.w3.org/2000/svg', svg = $('helix');
  svg.innerHTML = '';
  const mk = (tag, css) => { const e = document.createElementNS(ns, tag); e.setAttribute('style', css); svg.appendChild(e); return e; };
  HX.back = mk('path', 'fill:none;stroke:#5f9f98;stroke-width:5;opacity:.55');
  HX.rungs = [];
  for (let i = 0; i < HX.N; i++) HX.rungs.push([mk('line', 'stroke-width:5;stroke-linecap:round'), mk('line', 'stroke-width:5;stroke-linecap:round')]);
  HX.front = mk('path', 'fill:none;stroke:#e9fbf8;stroke-width:5');
  HX.built = true;
}
function drawHelix() {
  if (!HX.built) buildHelix();
  const src = (st.text && E.isValidDNA(st.text) ? st.text : 'ACGTTGCAAGCTTCGAATGCCGATTACAGGTCAT').slice(0, HX.N);
  HX.bases = src;
  HX.rungs.forEach(([a, b], i) => { const c = src[i % src.length] || 'A'; a.style.stroke = `var(--${c})`; b.style.stroke = `var(--${COMP[c] || 'T'})`; });
  if (calm()) { HX.k = 1; paintHelix(); }
}
function paintHelix() {
  const { N, x0, x1, cy, turns, phase } = HX, amp = HX.amp * HX.k, w = x1 - x0;
  const strand = sign => { let d = ''; for (let s = 0; s <= 120; s++) { const t = s / 120; d += (s ? 'L' : 'M') + (x0 + w * t).toFixed(1) + ' ' + (cy + sign * amp * Math.sin(t * turns * 2 * Math.PI + phase)).toFixed(1); } return d; };
  HX.back.setAttribute('d', strand(-1)); HX.front.setAttribute('d', strand(1));
  for (let i = 0; i < N; i++) {
    const x = x0 + w * i / (N - 1), th = i / (N - 1) * turns * 2 * Math.PI + phase, s = Math.sin(th);
    // each rung appears in turn while the helix zips up
    const grow = Math.max(0, Math.min(1, HX.k * 1.6 - i / N * 0.6));
    const op = ((0.5 + 0.5 * Math.abs(Math.cos(th))) * grow).toFixed(2);
    const [a, b] = HX.rungs[i];
    a.setAttribute('x1', x); a.setAttribute('x2', x); a.setAttribute('y1', cy + amp * s * grow); a.setAttribute('y2', cy); a.style.opacity = op;
    b.setAttribute('x1', x); b.setAttribute('x2', x); b.setAttribute('y1', cy); b.setAttribute('y2', cy - amp * s * grow); b.style.opacity = op;
  }
}
function spinHelix(now) {
  if (!HX.t0) HX.t0 = now;
  const el = now - HX.t0;
  HX.k = 1 - (1 - Math.min(1, el / 1600)) ** 3;
  if (!document.hidden) { HX.phase = el * 0.0009; paintHelix(); }
  if (!calm()) requestAnimationFrame(spinHelix);
}

/* ---------- saving inputs ---------- */
function snap() { return { raw: st.raw.length <= BIG ? st.raw : '', sample: st.sample, fileName: st.fileName, patterns: st.patterns, algos: st.algos, rebuild: st.rebuild, runs: st.runs }; }
function save() { try { localStorage.setItem(STORE, JSON.stringify(snap())); } catch (_) {} }
window.claude?.hot?.snapshot?.(() => snap());

function start(data) {
  let d = data && data.patterns ? data : null;
  if (!d) { try { d = JSON.parse(localStorage.getItem(STORE) || 'null'); } catch (_) { d = null; } }
  if (d && (d.raw || d.sample)) {
    st.algos = Object.assign(st.algos, d.algos || {}); st.rebuild = d.rebuild !== false; st.runs = d.runs || 1;
    ALGO_IDS.forEach(a => $('al-' + a).checked = !!st.algos[a]); $('rebuild').checked = st.rebuild; $('runs').value = String(st.runs);
    if (!d.raw && d.sample && SAMPLES[d.sample]) { loadSample(d.sample, false); st.patterns = (d.patterns || []).slice(); renderChips(); }
    else { st.sample = d.sample || ''; setRaw(d.raw, d.fileName); st.patterns = (d.patterns || []).slice(); renderChips(); }
    if (st.patterns.length && st.text.length && E.isValidDNA(st.text) && st.text.length <= BIG) runSearch();
    else renderSeq();
  } else {
    loadSample('5k', true);
  }
}
window.claude?.hot?.ready ? window.claude.hot.ready(start) : start(window.claude?.hot?.data ?? {});
if (calm()) { HX.k = 1; paintHelix(); } else requestAnimationFrame(spinHelix);
}
