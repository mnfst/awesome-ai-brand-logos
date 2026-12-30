// The page script: theme, search, filters, brand panel, downloads, score and the hidden things.
import { CATEGORIES, categoryOf, esc, issueUrl, miniTile, panelHTML, short } from '/assets/shared.mjs';

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const store = {
  get: (key, fallback = null) => { try { return localStorage.getItem(key) ?? fallback; } catch { return fallback; } },
  set: (key, value) => { try { localStorage.setItem(key, value); } catch { /* private mode */ } },
};
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const page = document.body.dataset.page;

// ---------- Day and night ----------
$('.mode')?.addEventListener('click', () => {
  const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = next;
  store.set('theme', next);
});

// ---------- Data ----------
let data = null;
const loaded = fetch('/assets/brands.json').then((r) => r.json()).then((json) => {
  data = json;
  data.bySlug = new Map(json.brands.map((b) => [b.slug, b]));
  return data;
});

// ---------- Toast, score ----------
const toastEl = $('.toast');
let toastTimer;
function toast(text) {
  toastEl.textContent = text;
  toastEl.classList.add('is-on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('is-on'), 1600);
}
const TITLES = [[50, 'Logo hoarder'], [10, 'Collector'], [1, 'Player 1']];
const hud = $('.hud');
function showScore() {
  const score = Number(store.get('score', 0));
  if (!score) return;
  hud.classList.add('is-on');
  $('.hud-score b').textContent = String(score).padStart(4, '0');
  $('.hud-title').textContent = TITLES.find(([min]) => score >= min)?.[1] ?? '';
}
function point(from, n = 1) {
  const before = Number(store.get('score', 0));
  store.set('score', before + n);
  showScore();
  const unlocked = TITLES.find(([min]) => before < min && before + n >= min);
  if (unlocked) toast(`New title: ${unlocked[1]}`);
  if (!from || calm) return;
  const box = from.getBoundingClientRect();
  const plus = Object.assign(document.createElement('span'), { className: 'plus', textContent: `+${n}` });
  plus.style.left = `${box.left + box.width / 2 - 10}px`;
  plus.style.top = `${box.top - 6}px`;
  document.body.append(plus);
  plus.addEventListener('animationend', () => plus.remove());
}
showScore();

// ---------- Copy and download ----------
function save(blob, name) {
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
async function zip(entries, name, button) {
  const label = button.textContent;
  button.disabled = true;
  try {
    const { zipSync } = await import('/assets/fflate.js');
    const files = {};
    let done = 0;
    const queue = [...entries];
    const worker = async () => {
      for (let entry = queue.shift(); entry; entry = queue.shift()) {
        const answer = await fetch(entry.url);
        if (answer.ok) files[entry.path] = new Uint8Array(await answer.arrayBuffer());
        button.textContent = `${Math.round((++done / entries.length) * 100)}%`;
      }
    };
    await Promise.all(Array.from({ length: 10 }, worker));
    if (!Object.keys(files).length) throw new Error('No file');
    save(new Blob([zipSync(files, { level: 0 })], { type: 'application/zip' }), name);
    point(button, Math.max(1, new Set(entries.map((e) => e.path.split('/')[0])).size));
  } catch {
    toast('The download failed. Try again');
  }
  button.disabled = false;
  button.textContent = label;
}
const brandFiles = (brand, { svg = true, png = true, light = true, dark = true, shape = 'all' } = {}) => {
  const names = new Set();
  for (const [key, on] of [['light', light], ['dark', dark]]) {
    if (!on) continue;
    for (const [s, file] of Object.entries(brand[key])) if (shape === 'all' || s === shape) names.add(file);
  }
  const out = [];
  for (const file of names) {
    if (svg) out.push({ url: `${data.base}/${brand.slug}/${file}`, path: `${brand.slug}/${file}` });
    if (png) out.push({ url: `${data.base}/${brand.slug}/${file.replace(/\.svg$/, '.png')}`, path: `${brand.slug}/${file.replace(/\.svg$/, '.png')}` });
  }
  return out;
};

document.addEventListener('click', async (event) => {
  const el = event.target.closest('[data-copy],[data-copy-svg],[data-score],[data-zip-brand]');
  if (!el) return;
  if (el.dataset.copy !== undefined || el.dataset.copySvg !== undefined) {
    try {
      // The SVG button copies the code of the file itself, from its <svg> tag on, and nothing else.
      const svg = async () => {
        const answer = await fetch(el.dataset.copySvg, { cache: 'no-cache' });
        const code = answer.ok ? (await answer.text()).replace(/^[\s\S]*?(?=<svg[\s>])/, '').trim() : '';
        if (!code.startsWith('<svg')) throw new Error('Not an SVG file');
        return code;
      };
      if (!el.dataset.copySvg) await navigator.clipboard.writeText(el.dataset.copy);
      else if (window.ClipboardItem) await navigator.clipboard.write([new ClipboardItem({ 'text/plain': svg().then((code) => new Blob([code], { type: 'text/plain' })) })]);
      else await navigator.clipboard.writeText(await svg());
      toast('Copied');
      point(el);
    } catch {
      toast('Could not copy');
    }
  } else if (el.dataset.zipBrand) {
    await loaded;
    const brand = data.bySlug.get(el.dataset.zipBrand);
    zip(brandFiles(brand), `${brand.slug}-logos.zip`, el);
  } else {
    point(el);
  }
});

// ---------- The list: search and filters ----------
const grid = $('#grid');
const norm = (text) => String(text ?? '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}]+/gu, '');
function near(a, b, max) {
  // Edit distance, given up as soon as it passes max.
  if (Math.abs(a.length - b.length) > max) return false;
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      best = Math.min(best, next[j]);
    }
    if (best > max) return false;
    row = next;
  }
  return row[b.length] <= max;
}
function scoreKey(q, key) {
  if (!key) return 0;
  if (key === q) return 100;
  if (key.startsWith(q)) return 85;
  if (key.includes(q)) return 60;
  if (q.length >= 4 && near(q, key.slice(0, q.length + 1), q.length >= 7 ? 2 : 1)) return 45;
  if (q.length >= 4 && near(q, key.slice(0, q.length), 1)) return 40;
  return 0;
}

if (page === 'list') {
  const input = $('#q');
  const tiles = new Map($$('.tile[data-s]', grid).map((el) => [el.dataset.s, el]));
  const lockedTiles = new Map($$('.tile[data-w]', grid).map((el) => [el.dataset.w, el]));
  const state = { q: '', cat: document.body.dataset.cat, shapes: new Set(), dark: false, wanted: true };
  const params = new URLSearchParams(location.search);
  state.q = params.get('q') ?? '';
  for (const s of (params.get('shape') ?? '').split(',').filter(Boolean)) state.shapes.add(s);
  state.dark = params.get('dark') === '1';
  state.wanted = params.get('wanted') !== '0';
  input.value = state.q;
  for (const box of $$('[data-shape]')) box.checked = state.shapes.has(box.dataset.shape);
  $('[data-dark]').checked = state.dark;
  $('[data-wanted]').checked = state.wanted;

  const listUrl = () => {
    const out = new URLSearchParams();
    if (state.q) out.set('q', state.q);
    if (state.shapes.size) out.set('shape', [...state.shapes].join(','));
    if (state.dark) out.set('dark', '1');
    if (!state.wanted) out.set('wanted', '0');
    const path = state.cat ? `/${categoryOf(state.cat).path}/` : '/';
    return path + (out.size ? `?${out}` : '');
  };
  let keys = null;
  const keysOf = () => (keys ??= new Map(data.brands.map((b) => {
    let host = '';
    try { host = new URL(b.website).hostname.replace(/^www\./, '').split('.')[0]; } catch { /* no website */ }
    return [b.slug, { names: [short(b.name), b.name, b.slug, ...b.aliases].map(norm), host: norm(host) }];
  })));
  // The website counts for less than a name: openai.com is also the site of Sora and Codex.
  const scoreOf = (q, b) => { const k = keysOf().get(b.slug); return Math.max(...k.names.map((key) => scoreKey(q, key)), Math.min(50, scoreKey(q, k.host))); };
  let visible = [];

  function apply({ url = true } = {}) {
    if (!data) return;
    const q = norm(state.q);
    const scores = new Map();
    if (q) {
      for (const b of data.brands) {
        const s = scoreOf(q, b);
        if (s) scores.set(b.slug, s);
      }
      // A strong match also brings what that brand makes.
      for (const b of data.brands) if (b.maker && (scores.get(b.maker) ?? 0) >= 85 && !scores.has(b.slug)) scores.set(b.slug, 20);
    }
    visible = [];
    for (const b of data.brands) {
      const ok = (!q || scores.has(b.slug))
        && (!state.cat || b.categories.includes(state.cat))
        && [...state.shapes].every((s) => b.light[s])
        && (!state.dark || Object.entries(b.dark).some(([s, file]) => file !== b.light[s]));
      const el = tiles.get(b.slug);
      el.hidden = !ok;
      el.classList.toggle('is-dance', ok && b.slug === 'manifest' && q === 'manifest');
      if (ok) visible.push(b);
    }
    visible.sort((a, b) => (scores.get(b.slug) ?? 0) - (scores.get(a.slug) ?? 0));
    visible.forEach((b, n) => { tiles.get(b.slug).style.order = q ? n : ''; });
    let lockedCount = 0;
    const plain = !state.shapes.size && !state.dark && state.wanted;
    for (const w of data.wanted) {
      const ok = plain && (!state.cat || w.category === state.cat) && (!q || norm(w.name).includes(q) || norm(w.slug).includes(q));
      const el = lockedTiles.get(w.slug);
      el.hidden = !ok;
      el.style.order = q ? 9999 : '';
      if (ok) lockedCount++;
    }
    $('#result').textContent = `${visible.length} logo${visible.length === 1 ? '' : 's'}${lockedCount ? `, ${lockedCount} wanted` : ''}`;
    $('#zip-filter').hidden = !visible.length;
    const none = !visible.length && !lockedCount;
    $('#empty').hidden = !none;
    if (none) {
      $('#empty-q').textContent = state.q || 'these filters';
      $('#empty-ask').href = issueUrl(`Logo wanted: ${state.q}`, 'Website of the brand:\n\nWhere the official logo is:\n');
    }
    related(q, scores);
    for (const tab of $$('.tab')) tab.classList.toggle('is-on', tab.dataset.cat === state.cat);
    if (url) history.replaceState(history.state, '', listUrl());
  }

  // Under a search that names one brand: what it makes, who makes it, and its neighbours.
  function related(q, scores) {
    const box = $('#related');
    const top = q && visible[0] && scores.get(visible[0].slug) >= 85 ? visible[0] : null;
    if (!top) { box.hidden = true; box.innerHTML = ''; return; }
    if (box.dataset.for === top.slug && !box.hidden) return;
    const name = esc(short(top.name));
    const fold = (title, list, more = '') => (list.length ? `<details class="fold"><summary>${title} <span class="count">${list.length}</span></summary><div class="minis">${list.slice(0, 48).map((b) => miniTile(b, data.base)).join('')}</div>${more}</details>` : '');
    const made = data.brands.filter((b) => b.maker === top.slug);
    const maker = top.maker ? data.bySlug.get(top.maker) : null;
    const cat = categoryOf(top.categories[0]);
    const peers = data.brands.filter((b) => b.slug !== top.slug && b.categories.includes(cat.id));
    box.innerHTML = fold(`Models and products by ${name}`, made)
      + (maker ? fold(`${name} is made by ${esc(short(maker.name))}`, [maker, ...data.brands.filter((b) => b.maker === maker.slug && b.slug !== top.slug)]) : '')
      + fold(`Other ${cat.title.toLowerCase()}`, peers, peers.length > 48 ? `<p><a href="/${cat.path}/">See all ${cat.title.toLowerCase()}</a></p>` : '');
    box.dataset.for = top.slug;
    box.hidden = !box.innerHTML;
  }

  input.addEventListener('input', () => { state.q = input.value.trim(); apply(); });
  $('.search').addEventListener('submit', (event) => { event.preventDefault(); $('.tile:not([hidden])', grid)?.focus(); });
  for (const box of $$('[data-shape]')) box.addEventListener('change', () => { state.shapes[box.checked ? 'add' : 'delete'](box.dataset.shape); apply(); });
  $('[data-dark]').addEventListener('change', (event) => { state.dark = event.target.checked; apply(); });
  $('[data-wanted]').addEventListener('change', (event) => { state.wanted = event.target.checked; apply(); });
  for (const tab of $$('.tab')) {
    tab.addEventListener('click', (event) => {
      if (event.metaKey || event.ctrlKey || event.shiftKey) return;
      event.preventDefault();
      state.cat = tab.dataset.cat;
      history.pushState(null, '', listUrl());
      apply({ url: false });
    });
  }
  loaded.then(() => { apply({ url: false }); route(); });
  $('.tab.is-on')?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'instant' });

  const tools = $('.tools');
  addEventListener('scroll', () => tools.classList.toggle('is-stuck', tools.getBoundingClientRect().top <= 0), { passive: true });

  // Keyboard: "/" goes to the search, the arrows walk the tiles.
  addEventListener('keydown', (event) => {
    if (event.key === '/' && !/INPUT|TEXTAREA/.test(document.activeElement.tagName) && !$('dialog[open]')) { event.preventDefault(); input.focus(); input.select(); return; }
    const here = document.activeElement.closest?.('#grid .tile');
    if (!here || !event.key.startsWith('Arrow')) return;
    const shown = $$('.tile:not([hidden])', grid).sort((a, b) => (Number(a.style.order) || 0) - (Number(b.style.order) || 0));
    const columns = getComputedStyle(grid).gridTemplateColumns.split(' ').length;
    const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: columns, ArrowUp: -columns }[event.key];
    const next = shown[shown.indexOf(here) + step];
    if (next) { event.preventDefault(); next.focus(); }
  });

  // The pack of the logos the filter shows.
  const sheet = $('#zip-options');
  $('#zip-filter').addEventListener('click', () => {
    $('#zip-what').textContent = `${visible.length} brand${visible.length === 1 ? '' : 's'}, as the search and the filters show them.`;
    sheet.returnValue = '';
    sheet.showModal();
  });
  sheet.addEventListener('close', () => {
    if (sheet.returnValue !== 'go') return;
    const form = new FormData($('form', sheet));
    const options = { svg: form.has('svg'), png: form.has('png'), light: form.has('light'), dark: form.has('dark'), shape: form.get('shape') };
    if (!options.svg && !options.png) return toast('Pick SVG or PNG');
    const entries = visible.flatMap((b) => brandFiles(b, options));
    if (!entries.length) return toast('Nothing to download with these choices');
    zip(entries, `ai-brand-logos-${state.cat ? categoryOf(state.cat).path : 'pack'}.zip`, $('#zip-filter'));
  });

  // ---------- The brand panel ----------
  const panel = $('#panel');
  const body = $('.panel-body', panel);
  const homeTitle = document.title;
  const slugOf = (path) => { const m = path.match(/^\/([a-z0-9-]+)\/?$/); return m && data?.bySlug.has(m[1]) ? m[1] : null; };
  function show(slug) {
    const brand = data.bySlug.get(slug);
    body.innerHTML = panelHTML(brand, data.brands, data.base);
    body.scrollTop = 0;
    document.title = `${short(brand.name)} logo: SVG and PNG, light and dark`;
    if (!panel.open) panel.showModal();
  }
  function route() {
    const slug = slugOf(location.pathname);
    if (slug) return show(slug);
    if (panel.open) panel.close();
    document.title = homeTitle;
    const cat = CATEGORIES.find((c) => location.pathname === `/${c.path}/`);
    state.cat = cat?.id ?? '';
    apply({ url: false });
  }
  const leave = () => (history.state?.panel ? history.back() : (history.pushState(null, '', listUrl()), route()));
  addEventListener('popstate', route);
  document.addEventListener('click', (event) => {
    const link = event.target.closest('a[data-s],a[data-open]');
    if (!link || event.metaKey || event.ctrlKey || event.shiftKey || event.button) return;
    const slug = link.dataset.s ?? link.dataset.open;
    if (!data?.bySlug.has(slug)) return;
    event.preventDefault();
    if (panel.open) history.replaceState({ panel: slug }, '', `/${slug}/`);
    else history.pushState({ panel: slug }, '', `/${slug}/`);
    show(slug);
  });
  $('.panel-close').addEventListener('click', leave);
  panel.addEventListener('cancel', (event) => { event.preventDefault(); leave(); });
  panel.addEventListener('click', (event) => { if (event.target === panel) leave(); });
}

// ---------- Hidden things ----------
const KONAMI = ['ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowLeft', 'ArrowRight', 'b', 'a'];
let typed = [];
addEventListener('keydown', (event) => {
  typed = [...typed, event.key.length === 1 ? event.key.toLowerCase() : event.key].slice(-KONAMI.length);
  if (typed.join() !== KONAMI.join()) return;
  const on = document.body.classList.toggle('party');
  toast(on ? 'Party mode' : 'Party over');
  if (!on) $('.shades')?.remove();
});
document.addEventListener('mouseover', (event) => {
  if (!document.body.classList.contains('party')) return;
  const face = event.target.closest('.tile-face');
  if (!face) return;
  const shades = $('.shades') ?? document.body.appendChild(Object.assign(document.createElement('img'), { className: 'shades', src: '/assets/glasses.png', alt: '' }));
  const box = face.getBoundingClientRect();
  shades.style.left = `${box.left + box.width / 2 - 37}px`;
  shades.style.top = `${box.top + box.height / 2 - 34}px`;
});

function rain(count = 28) {
  if (calm) return;
  for (let n = 0; n < count; n++) {
    const drop = Object.assign(document.createElement('img'), { className: 'rain', src: '/assets/heart.png', alt: '' });
    drop.style.left = `${Math.random() * 100}vw`;
    drop.style.animationDuration = `${1.4 + Math.random() * 1.8}s`;
    drop.style.animationDelay = `${Math.random() * 0.8}s`;
    document.body.append(drop);
    drop.addEventListener('animationend', () => drop.remove());
  }
}
let taps = [];
$('.glasses-img')?.addEventListener('click', () => {
  const now = Date.now();
  taps = [...taps.filter((t) => now - t < 2500), now];
  if (taps.length >= 5) { taps = []; rain(); }
});

// The entrance of the game: a heart dropped into the sliding tile.
async function play() {
  await loaded;
  const game = await import('/assets/game.js');
  game.start({ brands: data.brands, base: data.base, onPoint: () => {} });
}
const slot = $('#slot');
for (const heart of $$('.heart')) {
  heart.addEventListener('click', () => {
    if (heart.classList.contains('is-gone') || !slot) return;
    const from = heart.getBoundingClientRect();
    const fall = document.createElement('span');
    fall.className = 'falling';
    fall.innerHTML = '<img src="/assets/heart.png" alt="">';
    Object.assign(fall.style, { left: `${from.left}px`, top: `${from.top}px`, width: `${from.width}px` });
    document.body.append(fall);
    heart.classList.add('is-gone');
    heart.classList.remove('is-back');
    const startScroll = scrollY;
    const startTop = from.top;
    const T = calm ? 500 : 1900;
    const t0 = performance.now();
    const centre = from.left + from.width / 2;
    const regrow = () => setTimeout(() => { heart.classList.remove('is-gone'); heart.classList.add('is-back'); }, 2600);
    const frame = (now) => {
      const k = Math.min(1, (now - t0) / T);
      const target = slot.getBoundingClientRect();
      const end = target.top + target.height / 2 - from.height * 0.25;
      const top = startTop - (scrollY - startScroll) + (end - (startTop - (scrollY - startScroll))) * k * k;
      fall.style.top = `${top}px`;
      fall.style.transform = `scale(${1 - 0.5 * k}) rotate(${k * 20}deg)`;
      if (k < 1) return requestAnimationFrame(frame);
      // Forgiving on purpose: a heart that lands on the tile or just beside it counts.
      const hit = Math.abs(target.left + target.width / 2 - centre) <= target.width / 2 + 28;
      if (hit) {
        fall.remove();
        slot.classList.add('is-hit');
        store.set('found', '1');
        footHeart();
        setTimeout(() => { play(); slot.classList.remove('is-hit'); regrow(); }, 650);
      } else {
        fall.animate([{ translate: '0 0', opacity: 1 }, { translate: '0 -34px', opacity: 1, offset: 0.35 }, { translate: '0 10px', opacity: 0 }], { duration: 600, easing: 'ease-out' }).finished.then(() => fall.remove());
        regrow();
      }
    };
    requestAnimationFrame(frame);
  });
}
function footHeart() {
  const link = $('.foot-heart');
  if (!link || store.get('found') !== '1') return;
  link.hidden = false;
  link.onclick = (event) => { event.preventDefault(); play(); };
}
footHeart();
