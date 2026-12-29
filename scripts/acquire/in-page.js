// Functions that run inside the browser page. Each is self-contained: Playwright sends its source.

// Finds the logo the site shows in its header and returns it as stand-alone SVG pieces.
export function findLogo(brandKey) {
  const visible = (el) => {
    const s = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    return s.display !== 'none' && s.visibility !== 'hidden' && Number(s.opacity) > 0.05 && r.width > 0 && r.height > 0;
  };
  const isHome = (a) => {
    if (!a || !a.href) return false;
    try {
      const u = new URL(a.href, location.href);
      const host = (h) => h.replace(/^www\./, '');
      if (host(u.hostname) !== host(location.hostname)) return false;
      return /^\/?([a-z]{2}([-_][a-zA-Z]{2})?\/?)?$/.test(u.pathname) && !u.hash.replace('#', '');
    } catch (e) {
      return false;
    }
  };
  const isSvgImg = (el) => el.tagName === 'IMG' && /\.svg(\?|#|$)|^data:image\/svg/i.test(el.currentSrc || el.src || '');

  const graphics = [...document.querySelectorAll('svg, img')].filter((el) => {
    if (el.closest('svg') && el.closest('svg') !== el) return false;
    const r = el.getBoundingClientRect();
    const top = r.top + scrollY;
    return visible(el) && top < 170 && r.left < innerWidth * 0.62 && r.width >= 14 && r.height >= 10 && r.height <= 150 && r.width <= 520;
  });

  const groups = new Map();
  for (const el of graphics) {
    const holder = el.closest('a') ?? el;
    if (!groups.has(holder)) groups.set(holder, []);
    groups.get(holder).push(el);
  }

  let best = null;
  for (const [holder, els] of groups) {
    const hint = [holder, ...els]
      .map((el) => ['class', 'id', 'aria-label', 'alt', 'title', 'href', 'src', 'data-testid'].map((a) => el.getAttribute?.(a) ?? '').join(' '))
      .join(' ')
      .toLowerCase();
    const flat = hint.replace(/[^a-z0-9]/g, '');
    const r = els[0].getBoundingClientRect();
    let score = 0;
    if (holder.tagName === 'A' && isHome(holder)) score += 6;
    if (holder.closest('header, nav, [role="banner"]')) score += 2;
    if (/logo|brand|wordmark/.test(hint)) score += 3;
    if (brandKey.length >= 3 && flat.includes(brandKey)) score += 2;
    if (r.left < 320 && r.top + scrollY < 110) score += 1;
    if (els.length > 4) score -= 5;
    if (!best || score > best.score || (score === best.score && r.top + r.left < best.pos)) {
      best = { holder, els, score, pos: r.top + r.left };
    }
  }
  if (!best || best.score < 5) return { ok: false, reason: 'No logo found in the header' };

  const els = best.els.filter((el) => el.tagName !== 'IMG' || isSvgImg(el)).sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left);
  if (els.length === 0) return { ok: false, reason: 'The header logo is a bitmap image, not an SVG' };
  const bitmapBeside = best.els.length > els.length;

  // The brand's name written as page text beside the symbol: the full logo cannot be taken as SVG.
  const clone = best.holder.cloneNode(true);
  clone.querySelectorAll?.('svg, img, style, script, [aria-hidden="true"], .sr-only, .visually-hidden').forEach((n) => n.remove());
  let nameAsText = false;
  if (best.holder.tagName === 'A') {
    const walker = document.createTreeWalker(best.holder, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (!node.textContent.trim() || node.parentElement.closest('svg')) continue;
      const pr = node.parentElement.getBoundingClientRect();
      if (visible(node.parentElement) && pr.width > 4 && pr.height > 4) nameAsText = true;
    }
  }

  const PROPS = ['fill', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin', 'stroke-miterlimit', 'stroke-dasharray', 'fill-opacity', 'stroke-opacity', 'fill-rule', 'clip-rule'];
  const SHAPES = 'path, rect, circle, ellipse, polygon, polyline, line, text, tspan, g, use, svg';
  const pieces = [];
  for (const el of els) {
    const rect = el.getBoundingClientRect();
    const box = { x: rect.left, y: rect.top + scrollY, w: rect.width, h: rect.height };
    if (el.tagName === 'IMG') {
      pieces.push({ kind: 'file', url: el.currentSrc || el.src, box });
      continue;
    }
    // Draw the symbols a <use> points to in place, so the piece stands alone.
    for (const use of [...el.querySelectorAll('use')]) {
      const ref = use.getAttribute('href') ?? use.getAttribute('xlink:href') ?? '';
      if (!ref.startsWith('#')) return { ok: false, reason: 'The logo is drawn from an external sprite file' };
      const target = document.getElementById(ref.slice(1));
      if (!target) return { ok: false, reason: 'The logo points to a symbol that is not in the page' };
      const NS = 'http://www.w3.org/2000/svg';
      let drawn;
      if (target.tagName.toLowerCase() === 'symbol') {
        drawn = document.createElementNS(NS, 'svg');
        for (const a of ['viewBox', 'preserveAspectRatio']) if (target.hasAttribute(a)) drawn.setAttribute(a, target.getAttribute(a));
        for (const a of ['x', 'y', 'width', 'height']) if (use.hasAttribute(a)) drawn.setAttribute(a, use.getAttribute(a));
        for (const child of target.childNodes) drawn.appendChild(child.cloneNode(true));
      } else {
        drawn = document.createElementNS(NS, 'g');
        const x = use.getAttribute('x') ?? 0;
        const y = use.getAttribute('y') ?? 0;
        drawn.setAttribute('transform', `${use.getAttribute('transform') ?? ''} translate(${x} ${y})`.trim());
        drawn.appendChild(target.cloneNode(true));
      }
      for (const a of ['class', 'style', 'fill', 'stroke']) if (use.hasAttribute(a)) drawn.setAttribute(a, use.getAttribute(a));
      use.replaceWith(drawn);
    }
    // Write what the page's CSS computes onto each element, then the classes can go.
    for (const node of [el, ...el.querySelectorAll(SHAPES)]) {
      if (node.closest('defs, clipPath, mask, pattern, symbol, linearGradient, radialGradient')) continue;
      const cs = getComputedStyle(node);
      if (cs.display === 'none' || cs.visibility === 'hidden') {
        node.setAttribute('data-drop', '1');
        continue;
      }
      if (node.tagName.toLowerCase() !== 'g' && node.tagName.toLowerCase() !== 'svg') {
        for (const p of PROPS) node.setAttribute(p, cs.getPropertyValue(p));
      }
      if (Number(cs.opacity) < 1) node.setAttribute('opacity', cs.opacity);
      if (node !== el && cs.transform && cs.transform !== 'none' && !node.hasAttribute('transform')) node.setAttribute('transform', cs.transform);
    }
    // Gradients and clips defined elsewhere in the page come along.
    const copy = el.cloneNode(true);
    copy.querySelectorAll('[data-drop]').forEach((n) => n.remove());
    const wanted = new Set();
    for (const m of copy.outerHTML.matchAll(/url\(["']?#([^"')]+)["']?\)/g)) wanted.add(m[1]);
    const NS = 'http://www.w3.org/2000/svg';
    let defs = null;
    for (const id of wanted) {
      if (copy.querySelector(`[id="${CSS.escape(id)}"]`)) continue;
      const def = document.getElementById(id);
      if (!def) continue;
      defs ??= copy.insertBefore(document.createElementNS(NS, 'defs'), copy.firstChild);
      defs.appendChild(def.cloneNode(true));
    }
    for (const node of [copy, ...copy.querySelectorAll('*')]) {
      for (const a of [...node.attributes]) {
        if (/^(class|style|data-.*|aria-.*|role|focusable|tabindex|on.*)$/i.test(a.name)) node.removeAttribute(a.name);
      }
    }
    copy.querySelectorAll('script, title, desc, style').forEach((n) => n.remove());
    if (!copy.getAttribute('viewBox')) {
      const w = parseFloat(el.getAttribute('width')) || rect.width;
      const h = parseFloat(el.getAttribute('height')) || rect.height;
      copy.setAttribute('viewBox', `0 0 ${w} ${h}`);
    }
    copy.setAttribute('xmlns', NS);
    pieces.push({ kind: 'inline', markup: copy.outerHTML, box });
  }

  const icons = [...document.querySelectorAll('link[rel~="icon"], link[rel="mask-icon"]')]
    .filter((l) => /\.svg(\?|$)/i.test(l.href) || l.type === 'image/svg+xml')
    .map((l) => l.href);
  return { ok: true, pieces, nameAsText, bitmapBeside, favicon: icons[0] ?? null, score: best.score };
}

// Lays the pieces out as the page did, measures every drawn element and cuts the logo
// into the symbol, the lettering and the full logo.
export function cutLogo(pieces) {
  const NS = 'http://www.w3.org/2000/svg';
  const x0 = Math.min(...pieces.map((p) => p.box.x));
  const y0 = Math.min(...pieces.map((p) => p.box.y));
  const W = Math.max(...pieces.map((p) => p.box.x + p.box.w)) - x0;
  const H = Math.max(...pieces.map((p) => p.box.y + p.box.h)) - y0;
  document.body.innerHTML = '';
  const root = document.createElementNS(NS, 'svg');
  root.setAttribute('xmlns', NS);
  root.setAttribute('viewBox', `0 0 ${W} ${H}`);
  root.setAttribute('width', W * 4);
  root.setAttribute('height', H * 4);
  document.body.appendChild(root);
  for (const p of pieces) {
    const holder = document.createElement('div');
    holder.innerHTML = p.markup;
    const svg = holder.querySelector('svg');
    if (!svg) return { ok: false, reason: 'A piece of the logo is not an SVG' };
    svg.setAttribute('x', p.box.x - x0);
    svg.setAttribute('y', p.box.y - y0);
    svg.setAttribute('width', p.box.w);
    svg.setAttribute('height', p.box.h);
    root.appendChild(svg);
  }
  // An <svg> inside an <svg> becomes a plain group, so a cut of the logo keeps its scale.
  for (let inner = root.querySelector('svg'); inner; inner = root.querySelector('svg')) {
    const num = (name, fallback) => (inner.hasAttribute(name) && !/%/.test(inner.getAttribute(name)) ? parseFloat(inner.getAttribute(name)) : fallback);
    const vb = (inner.getAttribute('viewBox') ?? '').trim().split(/[\s,]+/).map(Number);
    const x = num('x', 0);
    const y = num('y', 0);
    const g = document.createElementNS(NS, 'g');
    if (vb.length === 4 && vb[2] > 0 && vb[3] > 0) {
      const w = num('width', vb[2]);
      const h = num('height', vb[3]);
      if ((inner.getAttribute('preserveAspectRatio') ?? '').trim() === 'none') {
        g.setAttribute('transform', `translate(${x} ${y}) scale(${w / vb[2]} ${h / vb[3]}) translate(${-vb[0]} ${-vb[1]})`);
      } else {
        const k = Math.min(w / vb[2], h / vb[3]);
        g.setAttribute('transform', `translate(${x + (w - vb[2] * k) / 2} ${y + (h - vb[3] * k) / 2}) scale(${k}) translate(${-vb[0]} ${-vb[1]})`);
      }
    } else if (x || y) g.setAttribute('transform', `translate(${x} ${y})`);
    for (const a of ['fill', 'stroke', 'opacity', 'color']) if (inner.hasAttribute(a)) g.setAttribute(a, inner.getAttribute(a));
    while (inner.firstChild) g.appendChild(inner.firstChild);
    inner.replaceWith(g);
  }
  if (root.querySelector('image, foreignObject')) return { ok: false, reason: 'The logo embeds a bitmap image' };
  if (root.querySelector('text')) return { ok: false, reason: 'The logo writes its name with a font instead of outlines' };

  // Files bring their own <style>: write the computed paint on each element, then drop it.
  const PROPS = ['fill', 'stroke', 'stroke-width', 'fill-opacity', 'stroke-opacity', 'fill-rule', 'clip-rule', 'stroke-linecap', 'stroke-linejoin', 'stroke-miterlimit', 'stroke-dasharray'];
  const LEAF = 'path, rect, circle, ellipse, polygon, polyline, line';
  const inDefs = (n) => n.closest('defs, clipPath, mask, pattern, symbol, linearGradient, radialGradient, marker');
  for (const node of root.querySelectorAll(LEAF)) {
    if (inDefs(node)) continue;
    const cs = getComputedStyle(node);
    if (cs.display === 'none' || cs.visibility === 'hidden') { node.remove(); continue; }
    for (const p of PROPS) node.setAttribute(p, cs.getPropertyValue(p));
  }
  for (const node of root.querySelectorAll('g')) {
    const cs = getComputedStyle(node);
    if (cs.display === 'none') node.remove();
    else if (Number(cs.opacity) < 1) node.setAttribute('opacity', cs.opacity);
  }
  root.querySelectorAll('style, script, title, desc, metadata').forEach((n) => n.remove());
  for (const node of root.querySelectorAll('*')) {
    for (const a of [...node.attributes]) if (/^(class|style|data-.*|on.*)$/i.test(a.name)) node.removeAttribute(a.name);
  }

  const painted = (v) => v && v !== 'none' && !/rgba\(\s*\d+,\s*\d+,\s*\d+,\s*0\)/.test(v) && v !== 'transparent';
  const width = (b) => b.x1 - b.x0;
  const height = (b) => b.y1 - b.y0;
  let leaves = [];
  const measure = () => {
    const inverse = root.getScreenCTM().inverse();
    leaves = [];
    for (const node of root.querySelectorAll(LEAF)) {
      if (inDefs(node)) continue;
      const fill = node.getAttribute('fill');
      const stroke = node.getAttribute('stroke');
      if (!painted(fill) && !painted(stroke)) { node.remove(); continue; }
      let b;
      try { b = node.getBBox(); } catch (e) { continue; }
      const pad = painted(stroke) ? parseFloat(node.getAttribute('stroke-width')) / 2 || 0 : 0;
      const m = inverse.multiply(node.getScreenCTM());
      const pts = [[b.x - pad, b.y - pad], [b.x + b.width + pad, b.y - pad], [b.x - pad, b.y + b.height + pad], [b.x + b.width + pad, b.y + b.height + pad]]
        .map(([x, y]) => new DOMPoint(x, y).matrixTransform(m));
      const box = { x0: Math.min(...pts.map((p) => p.x)), x1: Math.max(...pts.map((p) => p.x)), y0: Math.min(...pts.map((p) => p.y)), y1: Math.max(...pts.map((p) => p.y)) };
      if (box.x1 - box.x0 <= 0 && box.y1 - box.y0 <= 0) { node.remove(); continue; }
      node.setAttribute('data-leaf', leaves.length);
      leaves.push(box);
    }
  };
  const union = (ids) => ({
    x0: Math.min(...ids.map((i) => leaves[i].x0)), x1: Math.max(...ids.map((i) => leaves[i].x1)),
    y0: Math.min(...ids.map((i) => leaves[i].y0)), y1: Math.max(...ids.map((i) => leaves[i].y1)),
  });

  // Groups of elements that touch along one axis; the widest empty band separates symbol and name.
  const split = (lo, hi) => {
    const order = leaves.map((_, i) => i).sort((a, b) => leaves[a][lo] - leaves[b][lo]);
    const clusters = [];
    for (const i of order) {
      const last = clusters.at(-1);
      if (last && leaves[i][lo] <= last.end) { last.ids.push(i); last.end = Math.max(last.end, leaves[i][hi]); }
      else clusters.push({ ids: [i], start: leaves[i][lo], end: leaves[i][hi] });
    }
    if (clusters.length < 2) return null;
    const gaps = clusters.slice(1).map((c, k) => c.start - clusters[k].end);
    const widest = gaps.indexOf(Math.max(...gaps));
    const others = gaps.filter((_, k) => k !== widest).sort((a, b) => a - b);
    const median = others.length ? others[Math.floor(others.length / 2)] : 0;
    return {
      first: clusters.slice(0, widest + 1).flatMap((c) => c.ids),
      second: clusters.slice(widest + 1).flatMap((c) => c.ids),
      clear: others.length === 0 || gaps[widest] >= 1.25 * median,
    };
  };
  const decide = () => {
    const whole = union(leaves.map((_, i) => i));
    const side = split('x0', 'x1');
    if (side && side.clear) {
      const a = union(side.first);
      const b = union(side.second);
      const ratio = width(a) / height(a);
      if (ratio > 0.45 && ratio < 1.9 && width(b) >= 1.15 * width(a) && height(a) >= 0.55 * height(whole)) return { mark: side.first, wordmark: side.second };
      // Some brands put the symbol after the name.
      const back = width(b) / height(b);
      if (back > 0.45 && back < 1.9 && width(a) >= 1.5 * width(b) && height(b) >= 0.55 * height(whole) && width(a) / height(a) > 2.2) return { mark: side.second, wordmark: side.first };
    }
    const stack = split('y0', 'y1');
    if (stack && stack.clear) {
      const a = union(stack.first);
      const b = union(stack.second);
      const ratio = width(a) / height(a);
      if (ratio > 0.5 && ratio < 1.8 && height(a) >= height(b) && width(b) / height(b) > 2) return { mark: stack.first, wordmark: stack.second };
    }
    return null;
  };

  // A logo drawn as one path holds the symbol and every letter as sub-paths. Give each
  // island of sub-paths its own <path>, so the symbol can be told from the name.
  const subpaths = (d) => {
    const subs = [];
    const n = d.length;
    let i = 0, cmd = null, cx = 0, cy = 0, sx = 0, sy = 0, cur = null;
    const skip = () => { while (i < n && /[\s,]/.test(d[i])) i++; };
    const num = () => {
      skip();
      const m = /^[-+]?(?:\d*\.\d+|\d+\.?)(?:[eE][-+]?\d+)?/.exec(d.slice(i, i + 48));
      if (!m) return NaN;
      i += m[0].length;
      return parseFloat(m[0]);
    };
    const flag = () => { skip(); return d[i++] === '1' ? 1 : 0; };
    const ARITY = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7 };
    for (;;) {
      skip();
      if (i >= n) break;
      if (/[a-zA-Z]/.test(d[i])) {
        cmd = d[i++];
        if (cmd === 'Z' || cmd === 'z') { if (cur) cur.push('Z'); cur = null; cx = sx; cy = sy; continue; }
      } else if (!cmd) return null;
      const up = cmd.toUpperCase();
      if (!(up in ARITY)) return null;
      const rel = cmd !== up;
      const a = up === 'A' ? [num(), num(), num(), flag(), flag(), num(), num()] : Array.from({ length: ARITY[up] }, num);
      if (a.some(Number.isNaN)) return null;
      const ox = rel ? cx : 0;
      const oy = rel ? cy : 0;
      if (up === 'M') {
        cx = a[0] + ox; cy = a[1] + oy; sx = cx; sy = cy;
        cur = [`M${cx} ${cy}`];
        subs.push(cur);
        cmd = rel ? 'l' : 'L';
        continue;
      }
      if (!cur) { cur = [`M${cx} ${cy}`]; subs.push(cur); }
      if (up === 'H') { cx = a[0] + ox; cur.push(`L${cx} ${cy}`); }
      else if (up === 'V') { cy = a[0] + oy; cur.push(`L${cx} ${cy}`); }
      else if (up === 'A') { cx = a[5] + ox; cy = a[6] + oy; cur.push(`A${a[0]} ${a[1]} ${a[2]} ${a[3]} ${a[4]} ${cx} ${cy}`); }
      else {
        const abs = a.map((v, k) => v + (k % 2 ? oy : ox));
        cx = abs.at(-2); cy = abs.at(-1);
        cur.push(`${up}${abs.join(' ')}`);
      }
    }
    return subs.map((s) => s.join(''));
  };
  const explode = () => {
    let done = 0;
    for (const node of [...root.querySelectorAll('path')]) {
      if (inDefs(node) || node.hasAttribute('clip-path') || node.hasAttribute('mask')) continue;
      const subs = subpaths(node.getAttribute('d') ?? '');
      if (!subs || subs.length < 2 || subs.length > 400) continue;
      const probe = node.cloneNode(false);
      node.after(probe);
      const boxes = subs.map((d) => { probe.setAttribute('d', d); return probe.getBBox(); });
      probe.remove();
      // Sub-paths whose boxes overlap belong together: a letter and its counter.
      const group = subs.map((_, k) => k);
      const find = (k) => (group[k] === k ? k : (group[k] = find(group[k])));
      for (let p = 0; p < subs.length; p++) for (let q = p + 1; q < subs.length; q++) {
        const A = boxes[p], B = boxes[q];
        if (A.x < B.x + B.width && B.x < A.x + A.width && A.y < B.y + B.height && B.y < A.y + A.height) group[find(p)] = find(q);
      }
      const islands = new Map();
      subs.forEach((d, k) => { const g = find(k); islands.set(g, (islands.get(g) ?? '') + d); });
      if (islands.size < 2) continue;
      for (const d of islands.values()) {
        const part = node.cloneNode(false);
        part.setAttribute('d', d);
        part.removeAttribute('id');
        node.before(part);
      }
      node.remove();
      done++;
    }
    return done;
  };

  measure();
  if (leaves.length === 0) return { ok: false, reason: 'The logo draws nothing' };
  let cut = decide();
  const first = union(leaves.map((_, i) => i));
  if (!cut && width(first) / height(first) >= 1.6 && explode() > 0) {
    measure();
    cut = decide();
  }
  const all = leaves.map((_, i) => i);
  const whole = union(all);
  const wholeRatio = width(whole) / height(whole);
  const shapes = {};
  if (cut) Object.assign(shapes, { mark: cut.mark, wordmark: cut.wordmark, lockup: all });
  else if (wholeRatio > 0.55 && wholeRatio < 1.6) shapes.mark = all;
  else shapes.lockup = all;

  const out = {};
  for (const [shape, ids] of Object.entries(shapes)) {
    const keep = new Set(ids.map(String));
    const copy = root.cloneNode(true);
    for (const node of copy.querySelectorAll('[data-leaf]')) if (!keep.has(node.getAttribute('data-leaf'))) node.remove();
    for (const node of copy.querySelectorAll('[data-leaf]')) node.removeAttribute('data-leaf');
    let again = true;
    while (again) {
      again = false;
      for (const g of copy.querySelectorAll('g')) {
        if (!g.closest('defs') && g.children.length === 0) { g.remove(); again = true; }
      }
    }
    let b = union(ids);
    // The symbol sits centred in a square, so every mark takes the same room.
    if (shape === 'mark') {
      const size = Math.max(width(b), height(b));
      const cx = (b.x0 + b.x1) / 2;
      const cy = (b.y0 + b.y1) / 2;
      b = { x0: cx - size / 2, x1: cx + size / 2, y0: cy - size / 2, y1: cy + size / 2 };
    }
    const r = (n) => Math.round(n * 1000) / 1000;
    copy.setAttribute('viewBox', `${r(b.x0)} ${r(b.y0)} ${r(width(b))} ${r(height(b))}`);
    copy.removeAttribute('width');
    copy.removeAttribute('height');
    out[shape] = copy.outerHTML;
  }
  return { ok: true, shapes: out, leaves: leaves.length, ratio: wholeRatio };
}

// Repaints the ink that would vanish on the other kind of page: near-white on a light page,
// near-black on a dark one. Ink drawn on top of another shape (a white letter on a blue tile) stays.
export function adaptLogo({ markup, page }) {
  document.body.innerHTML = markup;
  const root = document.body.querySelector('svg');
  root.setAttribute('width', 800);
  const lum = (value) => {
    const m = /rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,/\s]+([\d.]+))?/.exec(value ?? '');
    if (!m || (m[4] !== undefined && Number(m[4]) < 0.2)) return null;
    const [r, g, b] = [m[1], m[2], m[3]].map((v) => {
      const c = Number(v) / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const sat = (value) => {
    const m = /rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/.exec(value ?? '');
    if (!m) return 1;
    const v = [m[1], m[2], m[3]].map(Number);
    return (Math.max(...v) - Math.min(...v)) / 255;
  };
  const vanishes = (value) => {
    const l = lum(value);
    if (l === null) return false;
    // A dark navy is as lost on a dark page as black is; a pale colour still reads on white.
    return page === 'light' ? l > 0.72 && sat(value) <= 0.25 : l < 0.06;
  };
  const inDefs = (n) => n.closest('defs, clipPath, mask, pattern, symbol, linearGradient, radialGradient, marker');
  const leaves = [...root.querySelectorAll('path, rect, circle, ellipse, polygon, polyline, line')].filter((n) => !inDefs(n));
  const boxes = leaves.map((n) => n.getBoundingClientRect());
  let changed = 0;
  let total = 0;
  leaves.forEach((node, i) => {
    for (const attr of ['fill', 'stroke']) {
      const value = getComputedStyle(node).getPropertyValue(attr);
      if (lum(value) !== null) total++;
      if (!vanishes(value)) continue;
      const b = boxes[i];
      const onTop = leaves.slice(0, i).some((other, k) => {
        const o = boxes[k];
        const fill = getComputedStyle(other).fill;
        if (lum(fill) === null || vanishes(fill)) return false;
        const w = Math.min(b.right, o.right) - Math.max(b.left, o.left);
        const h = Math.min(b.bottom, o.bottom) - Math.max(b.top, o.top);
        return w > 0 && h > 0 && (w * h) / (b.width * b.height || 1) > 0.9;
      });
      if (onTop) continue;
      const paint = page === 'light' ? 'rgb(0, 0, 0)' : 'rgb(255, 255, 255)';
      node.setAttribute(attr, paint);
      // A stylesheet inside the file wins over the attribute.
      if (getComputedStyle(node).getPropertyValue(attr) !== paint) node.style.setProperty(attr, paint);
      changed++;
    }
  });
  root.removeAttribute('width');
  return { markup: root.outerHTML, changed, total };
}
