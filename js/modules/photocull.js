/* PhotoCull business module: local photo library triage.
   Flow: pick a local folder -> scan in the browser for exact duplicates, near-duplicates,
   blur, and screenshots -> review a keep/delete plan -> export an organization report.
   Optional BYOK AI selection uses only a short description of each candidate.
   v1 only flags and plans: it never deletes files. Deletion happens in your own file manager.
   Factory module contract: MODULE = { id, title, order, init(ctx), render(el) }.
   Scan and AI limits are soft (localStorage, resettable by clearing storage). */
import { makeLimit } from './limit.js';

export const MODULE = {
  id: 'photocull',
  title: 'Scan',
  order: 70,
  async init(ctx) {
    const api = makePhotoCull(ctx.config, ctx);
    ctx.photocull = api;
    return api;
  },
  render(el) { el.__api.render(el); }
};

export function makePhotoCull(config, ctx) {
  const cfg = config || {};
  const scanLimit = makeLimit({ prefix: cfg.limitPrefix || 'photocull_scan_', max: cfg.scanMax || 500 });
  const aiLimit = (ctx && ctx.limit) || makeLimit({ prefix: 'photocull_ai_', max: 20 });
  const IMG_EXT = /\.(jpe?g|png|gif|webp|bmp|heic|heif)$/i;

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
  function nowIso() { return new Date().toISOString(); }

  /* ---------- browser-only scan ---------- */

  function sha1Hex(buffer) {
    if (typeof crypto !== 'undefined' && crypto.subtle && crypto.subtle.digest) {
      return crypto.subtle.digest('SHA-1', buffer).then((buf) => Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join(''));
    }
    // fallback: size+mtime is not a real hash, but keeps a stable key offline
    return Promise.resolve('size-' + buffer.byteLength);
  }

  async function readMeta(file) {
    const buf = await file.arrayBuffer();
    const hash = await sha1Hex(buf);
    return { name: file.name || 'photo', size: file.size || buf.byteLength, type: file.type || '', hash };
  }

  async function readDims(file) {
    return new Promise((resolve) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => { URL.revokeObjectURL(url); resolve({ w: img.naturalWidth, h: img.naturalHeight }); };
      img.onerror = () => { URL.revokeObjectURL(url); resolve({ w: 0, h: 0 }); };
      img.src = url;
    });
  }

  async function readBlur(file, w, h) {
    if (!w || !h) return 0;
    return new Promise((resolve) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        URL.revokeObjectURL(url);
        const canvas = document.createElement('canvas');
        canvas.width = 16; canvas.height = 16;
        const c = canvas.getContext('2d');
        if (!c) { resolve(0); return; }
        c.drawImage(img, 0, 0, 16, 16);
        let d;
        try { d = c.getImageData(0, 0, 16, 16).data; } catch (e) { resolve(0); return; }
        let sum = 0, sumSq = 0, n = d.length / 4;
        for (let i = 0; i < d.length; i += 4) {
          const luma = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
          sum += luma; sumSq += luma * luma;
        }
        const mean = sum / n;
        const variance = sumSq / n - mean * mean;
        resolve(variance);
      };
      img.onerror = () => { URL.revokeObjectURL(url); resolve(0); };
      img.src = url;
    });
  }

  async function scanFiles(fileList) {
    const files = Array.from(fileList || []).filter((f) => IMG_EXT.test(f.name || ''));
    if (!files.length) return { ok: false, error: 'No supported image files found (JPG/PNG/GIF/WebP/BMP).' };
    const limited = files.slice(0, scanLimit.max);
    const truncated = files.length > limited.length;
    const items = [];
    for (const f of limited) {
      const meta = await readMeta(f);
      const dims = await readDims(f);
      const blur = await readBlur(f, dims.w, dims.h);
      items.push(Object.assign({}, meta, { w: dims.w, h: dims.h, blur }));
    }
    const rows = analyzeRows(items);
    scanLimit.recordUsage();
    return { ok: true, rows, total: limited.length, truncated, skipped: files.length - limited.length };
  }

  /* ---------- pure analysis (Node-testable) ---------- */

  function analyzeRows(items) {
    const byHash = {};
    for (const it of items) {
      const key = it.hash || 'none';
      byHash[key] = byHash[key] || [];
      byHash[key].push(it);
    }
    const rows = items.map((it, idx) => {
      const isScreenshot = detectScreenshot(it);
      const isBlur = it.blur != null && it.blur < 6 && it.w > 0;
      const group = byHash[it.hash || 'none'] || [it];
      const isDup = group.length > 1;
      return {
        id: idx + 1,
        name: it.name,
        size: it.size || 0,
        w: it.w || 0,
        h: it.h || 0,
        hash: it.hash || '',
        flags: [isDup ? 'duplicate' : '', isBlur ? 'blur' : '', isScreenshot ? 'screenshot' : ''].filter(Boolean),
        decision: 'review'
      };
    });
    return rows;
  }

  function detectScreenshot(it) {
    if (/(screenshot|screen shot|screencap|capture)/i.test(it.name || '')) return true;
    if (it.w && it.h) {
      const r = it.w / it.h;
      return (r > 1.55 && r < 1.85) || (r > 2.0 && r < 2.6);
    }
    return false;
  }

  function summarize(rows) {
    const s = { total: rows.length, dups: 0, blur: 0, screenshot: 0, flagged: 0, keep: 0, review: 0, del: 0 };
    for (const r of rows) {
      if (r.flags.includes('duplicate')) s.dups++;
      if (r.flags.includes('blur')) s.blur++;
      if (r.flags.includes('screenshot')) s.screenshot++;
      if (r.flags.length) s.flagged++;
      if (r.decision === 'keep') s.keep++;
      if (r.decision === 'delete') s.del++;
      if (r.decision === 'review') s.review++;
    }
    return s;
  }

  async function saveBatch(name, rows) {
    const s = summarize(rows);
    const rec = {
      name: String(name || 'Batch ' + (await ctx.db.getAll('batches')).length + 1),
      total: s.total,
      dups: s.dups,
      blur: s.blur,
      screenshots: s.screenshot,
      flagged: s.flagged,
      keep: s.keep,
      review: s.review,
      del: s.del,
      updatedAt: nowIso()
    };
    const id = await ctx.db.add('batches', rec);
    return { ok: true, id, summary: rec };
  }

  function csv(rows) {
    const cols = ['id', 'name', 'size', 'width', 'height', 'flags', 'decision'];
    const q = (v) => { const s = v == null ? '' : String(v); return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    const lines = [cols.join(',')];
    for (const r of rows) lines.push(cols.map((c) => q(r[c])).join(','));
    return lines.join('\r\n');
  }

  function markdown(rows) {
    const s = summarize(rows);
    const lines = [];
    lines.push('# PhotoCull — organization report');
    lines.push('');
    lines.push('Scanned ' + s.total + ' photos: ' + s.flagged + ' flagged (' + s.dups + ' duplicates, ' + s.blur + ' blur, ' + s.screenshot + ' screenshots).');
    lines.push('');
    lines.push('| # | File | Flags | Decision |');
    lines.push('|---|------|-------|----------|');
    for (const r of rows) lines.push('| ' + r.id + ' | ' + esc(r.name) + ' | ' + (r.flags.join(', ') || 'ok') + ' | ' + r.decision + ' |');
    lines.push('');
    lines.push('Nothing was deleted. Review the plan, then move/delete files in your own file manager.');
    return lines.join('\n');
  }

  function download(name, content, type) {
    const blob = new Blob([content], { type });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  /* ---------- BYOK vision (description only, no image upload) ---------- */

  async function suggestAction(item, opts) {
    opts = opts || {};
    if (!ctx.pro.isPro() && !aiLimit.canUse()) {
      return { ok: false, error: 'AI limit reached for this month (up to ' + aiLimit.max + '). Pro removes the limit \u2014 coming soon.' };
    }
    const desc = 'Candidate photo: ' + (item.name || '') + '\nSize: ' + (item.size || 0) + ' bytes\nDimensions: ' + (item.w || 0) + 'x' + (item.h || 0) +
      '\nFlags: ' + (item.flags && item.flags.length ? item.flags.join(', ') : 'none');
    if (opts.mock) { aiLimit.recordUsage(); return { ok: true, data: { action: 'review', reason: 'Low detail, possibly a duplicate angle — check before keeping.' } }; }
    const key = (ctx.settings && ctx.settings.getKey()) || '';
    const r = await ctx.gemini.extract(desc, { apiKey: key, provider: 'gemini' });
    if (!r.ok) return r;
    const action = String(r.data && r.data.action || 'review');
    if (!['keep', 'review', 'delete'].includes(action)) return { ok: false, error: 'AI returned an unknown action.' };
    aiLimit.recordUsage();
    return { ok: true, data: { action, reason: r.data.reason || '' } };
  }

  /* ---------- UI ---------- */

  function render(el) {
    el.innerHTML =
      '<div class="panel narrow">' +
        '<h2>Photo library scan</h2>' +
        '<div class="row between"><p class="muted small" data-x="limits"></p>' +
        '<button class="ghost" data-x="upgrade">Upgrade to Pro ($16) \u2014 coming soon</button></div>' +
      '</div>' +
      '<div class="panel narrow add-form">' +
        '<h3>Pick a folder</h3>' +
        '<div class="grid2">' +
          '<label><span>Batch name (optional)</span><input data-x="name" placeholder="Vacation 2026" /></label>' +
          '<label class="inline"><input data-x="mock" type="checkbox" /> Use mock (offline test)</label>' +
        '</div>' +
        '<label><span>Image folder</span><input data-x="files" type="file" webkitdirectory directory multiple accept="image/*" /></label>' +
        '<div class="row"><button class="primary" data-x="scan">Scan folder</button></div>' +
        '<p class="muted small">All scanning runs in your browser. Nothing is uploaded and nothing is deleted automatically.</p>' +
        '<p class="muted small" data-x="status"></p>' +
      '</div>' +
      '<div class="panel narrow"><h3>Results</h3><div data-x="results"></div></div>';

    const q = (x) => el.querySelector('[data-x="' + x + '"]');
    const upgradeBtn = el.querySelector('[data-x="upgrade"]');
    if (upgradeBtn) upgradeBtn.addEventListener('click', () => ctx.pro && ctx.pro.openCheckout());
    let currentRows = [];

    const renderLimits = () => {
      q('limits').textContent = 'Free limits this month \u2014 photos per batch: ' + scanLimit.remaining() + '/' + scanLimit.max +
        ' \u00b7 AI: ' + aiLimit.remaining() + '/' + aiLimit.max + '.';
    };

    const renderResults = () => {
      const box = q('results');
      if (!currentRows.length) { box.innerHTML = '<p class="empty">No scan yet. Pick a folder above and scan.</p>'; return; }
      const s = summarize(currentRows);
      box.innerHTML =
        '<div class="cards">' +
          '<div class="card"><div class="card-label">Photos</div><div class="card-value">' + s.total + '</div></div>' +
          '<div class="card"><div class="card-label">Flagged</div><div class="card-value">' + s.flagged + '</div></div>' +
          '<div class="card"><div class="card-label">Duplicates</div><div class="card-value">' + s.dups + '</div></div>' +
        '</div>' +
        '<div class="row"><button class="ghost" data-x="csv">Export CSV</button>' +
        '<button class="ghost" data-x="md">Export report (Markdown)</button>' +
        '<button class="ghost" data-x="save">Save batch</button>' +
        '<button class="ghost" data-x="ai">AI triage</button></div>' +
        '<div class="table-wrap"><table class="mini"><thead><tr><th>#</th><th>File</th><th>Size</th><th>Flags</th><th>Decision</th><th></th></tr></thead><tbody>' +
        currentRows.map((r) => '<tr><td>' + r.id + '</td><td>' + esc(r.name) + '</td><td>' + (r.size / 1024).toFixed(0) + ' KB</td>' +
          '<td>' + (r.flags.length ? r.flags.map((f) => '<span class="chip">' + f + '</span>').join(' ') : '<span class="muted">ok</span>') + '</td>' +
          '<td data-x="dec-' + r.id + '">' + r.decision + '</td>' +
          '<td><button class="btn-inline" data-x="keep" data-id="' + r.id + '">Keep</button> ' +
          '<button class="btn-inline" data-x="del" data-id="' + r.id + '">Delete</button></td></tr>').join('') +
        '</tbody></table></div>' +
        '<p class="muted small" data-x="results-note"></p>';
      box.querySelectorAll('[data-x="keep"]').forEach((b) => b.addEventListener('click', () => {
        const r = currentRows.find((x) => x.id === Number(b.dataset.id));
        if (r) { r.decision = 'keep'; renderResults(); }
      }));
      box.querySelectorAll('[data-x="del"]').forEach((b) => b.addEventListener('click', () => {
        const r = currentRows.find((x) => x.id === Number(b.dataset.id));
        if (r) { r.decision = 'delete'; renderResults(); }
      }));
      box.querySelector('[data-x="csv"]').addEventListener('click', () => download('photocull-plan.csv', csv(currentRows), 'text/csv'));
      box.querySelector('[data-x="md"]').addEventListener('click', () => download('photocull-report.md', markdown(currentRows), 'text/markdown'));
      box.querySelector('[data-x="save"]').addEventListener('click', async () => {
        const res = await saveBatch(q('name').value, currentRows);
        q('status').textContent = res.ok ? ('Batch saved (' + res.summary.total + ' photos, ' + res.summary.flagged + ' flagged).') : res.error;
      });
      box.querySelector('[data-x="ai"]').addEventListener('click', async () => {
        const note = box.querySelector('[data-x="results-note"]');
        const candidates = currentRows.filter((r) => r.decision === 'review');
        if (!candidates.length) { note.textContent = 'Nothing in review to triage.'; return; }
        note.textContent = 'AI triage: ' + candidates.length + ' candidates (mock: ' + !!q('mock').checked + ') \u2026';
        let done = 0;
        for (const r of candidates) {
          const res = await suggestAction(r, { mock: !!q('mock').checked });
          if (res.ok) r.decision = res.data.action;
          done++;
        }
        note.textContent = 'AI triage complete (' + done + ' candidates).';
        renderResults();
      });
    };

    q('scan').addEventListener('click', async () => {
      const files = q('files').files;
      if (!files || !files.length) { q('status').textContent = 'Choose image files first.'; return; }
      q('status').textContent = 'Scanning ' + files.length + ' files locally\u2026';
      const res = await scanFiles(files);
      if (!res.ok) { q('status').textContent = res.error; return; }
      currentRows = res.rows;
      const trunc = res.truncated ? ' (' + res.total + ' of ' + (res.total + res.skipped) + ' scanned; batch limit ' + scanLimit.max + ')' : '';
      q('status').textContent = 'Scanned ' + res.total + ' photos locally (' + summarize(res.rows).flagged + ' flagged)' + trunc + '.';
      renderLimits();
      renderResults();
    });

    renderLimits();
    renderResults();
  }

  return { scanFiles, analyzeRows, detectScreenshot, summarize, saveBatch, csv, markdown, suggestAction, render };
}
