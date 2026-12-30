// The hidden game: logo tiles fall from the sky and a stressed little porter catches the ones the order names in his bin.
// Keyboard only, like a console. The background and the porter are drawn pixel by pixel here, there is no image file.
import { CATEGORIES, short } from '/assets/shared.mjs';

const BAYER = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]];
const SKIES = {
  light: { sky: ['#2f5fd0', '#4f8df0', '#7fc3ff', '#b9e6ff', '#ffeec2', '#ffc98a'], sun: ['#fffbe0', '#ffd866'], far: ['#86bfae', '#5f9f98'], near: ['#46a874', '#2f7f5c'], ground: ['#2f7f5c', '#1f5a44'], cloud: ['#ffffff', '#cfe9ff'], stars: false },
  dark: { sky: ['#0e0728', '#1f1150', '#3b2184', '#6f37a6', '#b84a9c', '#f07f86', '#ffc46b'], sun: ['#fff0b8', '#ff8f6b'], far: ['#5a2d82', '#40206a'], near: ['#2a1552', '#1b0e45'], ground: ['#2a1552', '#120a2e'], cloud: ['#8f5fc4', '#6a3fa3'], stars: true },
};
const SECONDS = 30; // how long one game lasts
let running = null;
let sheet = null;

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

// The dithered scenery, one canvas pixel for four screen pixels.
function paint(canvas, theme) {
  const p = SKIES[theme] ?? SKIES.light;
  const w = canvas.width = Math.ceil(innerWidth / 4);
  const h = canvas.height = Math.ceil(innerHeight / 4);
  const ctx = canvas.getContext('2d');
  const image = ctx.createImageData(w, h);
  const horizon = Math.round(h * 0.74);
  const mix = (x, y, pair, t) => rgb(pair[t * 16 > BAYER[y & 3][x & 3] + 0.5 ? 1 : 0]);
  const sun = { x: Math.round(w * 0.72), y: Math.round(horizon * 0.66), r: Math.round(Math.min(w, h) * 0.17) };
  const far = (x) => horizon - 9 - 9 * Math.sin(x * 0.031 + 1) - 5 * Math.sin(x * 0.083);
  const near = (x) => horizon + 3 - 6 * Math.sin(x * 0.047 + 3) - 3 * Math.sin(x * 0.12 + 1);
  let seed = 7;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const stars = new Set();
  if (p.stars) for (let i = 0; i < w * 0.6; i++) stars.add(Math.floor(rand() * w) + Math.floor(rand() * horizon * 0.7) * w);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const at = Math.min(0.999, y / horizon) * (p.sky.length - 1);
      let c = mix(x, y, [p.sky[Math.floor(at)], p.sky[Math.floor(at) + 1] ?? p.sky.at(-1)], at % 1);
      if (stars.has(x + y * w)) c = [255, 255, 255];
      const dx = x - sun.x;
      const dy = y - sun.y;
      const slit = dy > 0 && (dy % 5) < Math.floor(dy / (sun.r / 3));
      if (dx * dx + dy * dy < sun.r * sun.r && !slit) c = mix(x, y, p.sun, (dy + sun.r) / (2 * sun.r));
      if (y >= far(x)) c = mix(x, y, p.far, (y - far(x)) / 26);
      if (y >= near(x)) c = mix(x, y, p.near, (y - near(x)) / 30);
      if (y >= h - 8) c = y === h - 8 ? rgb(p.ground[1]) : mix(x, y, p.ground, 0.5 + (y - h + 8) / 20);
      image.data.set([...c, 255], (x + y * w) * 4);
    }
  }
  ctx.putImageData(image, 0, 0);
  const cloud = (cx, cy, s) => {
    for (const [x, y, cw, ch, shade] of [[2, 2, 14, 3, 0], [0, 3, 18, 2, 0], [4, 1, 6, 1, 0], [5, 0, 3, 1, 0], [10, 1, 4, 1, 0], [1, 5, 16, 1, 1], [3, 6, 12, 1, 1]]) {
      ctx.fillStyle = p.cloud[shade];
      ctx.fillRect(cx + x * s, cy + y * s, cw * s, ch * s);
    }
  };
  cloud(Math.round(w * 0.08), Math.round(h * 0.2), 2);
  cloud(Math.round(w * 0.42), Math.round(h * 0.34), 1);
  cloud(Math.round(w * 0.58), Math.round(h * 0.12), 2);
  cloud(Math.round(w * 0.9), Math.round(h * 0.42), 1);
}

// The porter: ten frames of 32 by 32, in one strip. Idle 0-1, run 2-5, panic 6-8, hurt 9.
function sprite() {
  if (sheet) return sheet;
  const canvas = document.createElement('canvas');
  canvas.width = 320;
  canvas.height = 32;
  const ctx = canvas.getContext('2d');
  const O = '#1b1140', SKIN = '#f3c9a5', HAIR = '#17121f', TOP = '#6c7391', TOPD = '#4d5372', J = '#3558b5', JD = '#243c80', W = '#ffffff', BIN = '#2fc7b5', BIND = '#16897e', HL = '#a5f5ea';
  let ox = 0;
  const px = (x, y, w, h, c) => { ctx.fillStyle = c; ctx.fillRect(ox + x, y, w, h); };
  const leg = (x, h, c) => { px(x - 1, 25, 5, h, O); px(x, 25, 3, h, c); };
  const shoe = (x, y) => { px(x - 1, y, 7, 4, O); px(x, y + 1, 5, 2, W); };
  const LEGS = {
    stand: () => { leg(11, 3, JD); shoe(11, 28); leg(17, 3, J); shoe(17, 28); },
    strideA: () => { leg(10, 2, JD); shoe(5, 26); leg(18, 3, J); shoe(20, 28); },
    passA: () => { leg(13, 3, JD); shoe(13, 28); leg(15, 2, J); shoe(16, 26); },
    strideB: () => { leg(10, 2, J); shoe(5, 26); leg(18, 3, JD); shoe(20, 28); },
    passB: () => { leg(13, 3, J); shoe(13, 28); leg(15, 2, JD); shoe(16, 26); },
    slipA: () => { leg(9, 2, JD); shoe(4, 27); leg(19, 2, J); shoe(21, 25); },
    slipB: () => { leg(10, 1, JD); shoe(4, 24); leg(18, 3, J); shoe(20, 28); },
    slipC: () => { leg(11, 1, JD); shoe(8, 26); leg(17, 1, J); shoe(19, 25); },
  };
  const FRAMES = [
    { legs: 'stand' }, { legs: 'stand', dy: 1 },
    { legs: 'strideA', dy: 1 }, { legs: 'passA' }, { legs: 'strideB', dy: 1 }, { legs: 'passB' },
    { legs: 'slipA', dx: -1, bx: 1, by: -1, scared: true }, { legs: 'slipB', dx: -1, bx: -2, by: 0, scared: true }, { legs: 'slipC', dx: -1, bx: 0, by: -1, scared: true },
    { legs: 'stand', by: -1, scared: true },
  ];
  FRAMES.forEach(({ legs, dx = 0, dy = 0, bx = 0, by = 0, scared }, i) => {
    ox = i * 32;
    const ax = dx + bx;
    const top = dy + by;
    LEGS[legs]();
    px(10 + dx, 18 + dy, 12, 8, O); px(11 + dx, 18 + dy, 10, 7, TOP); px(11 + dx, 23 + dy, 10, 2, TOPD); px(14 + dx, 21 + dy, 4, 1, TOPD);
    for (const x of [7, 21]) { px(x + ax, 10 + top, 4, 10 + dy - top, O); px(x + 1 + ax, 11 + top, 2, 8 + dy - top, TOP); px(x + 1 + ax, 10 + top, 2, 2, SKIN); }
    px(9 + dx, 18 + dy, 2, 2, TOP); px(21 + dx, 18 + dy, 2, 2, TOP);
    px(11 + dx, 10 + dy, 10, 9, O); px(12 + dx, 11 + dy, 8, 7, SKIN); px(12 + dx, 11 + dy, 8, 2, HAIR); px(12 + dx, 13 + dy, 1, 2, HAIR);
    if (scared) { px(14 + dx, 13 + dy, 2, 2, W); px(17 + dx, 13 + dy, 2, 2, W); px(15 + dx, 14 + dy, 1, 1, O); px(18 + dx, 14 + dy, 1, 1, O); px(15 + dx, 16 + dy, 3, 2, O); }
    else { px(15 + dx, 14 + dy, 1, 1, O); px(18 + dx, 14 + dy, 1, 1, O); px(16 + dx, 16 + dy, 2, 1, '#8a4b3a'); }
    px(3 + ax, 1 + top, 26, 3, O); px(4 + ax, 2 + top, 24, 1, HL);
    px(5 + ax, 4 + top, 22, 6, O); px(6 + ax, 4 + top, 20, 5, BIN); px(7 + ax, 5 + top, 2, 3, HL);
    for (const x of [11, 15, 19, 23]) px(x + ax, 5 + top, 1, 3, BIND);
  });
  return (sheet = canvas.toDataURL());
}

export function start({ brands, base }) {
  if (running) return;
  const pool = brands.filter((b) => b.light.mark);
  const cats = CATEGORIES.map((c) => c.id).filter((id) => pool.filter((b) => b.categories.includes(id)).length >= 8);
  const root = document.createElement('div');
  root.className = 'game';
  root.setAttribute('role', 'application');
  root.setAttribute('aria-label', 'Catch the logos');
  root.innerHTML = `<canvas class="game-bg"></canvas>
    <div class="game-bar"><span>SCORE <b class="g-score">0</b></span><b class="g-time">${SECONDS}</b><span class="game-lives">${'<img src="/assets/heart.png" alt="">'.repeat(3)}</span></div>
    <div class="game-order"></div><b class="game-count"></b><p class="game-hint">← → TO MOVE</p><button class="game-quit" type="button">ESC TO QUIT</button>
    <div class="player"><div class="guy"></div></div>
    <button class="pad pad-l" type="button" aria-label="Left">◀</button><button class="pad pad-r" type="button" aria-label="Right">▶</button>`;
  document.body.append(root);
  document.documentElement.style.overflow = 'hidden';
  const order = root.querySelector('.game-order');
  const player = root.querySelector('.player');
  const guy = root.querySelector('.guy');
  const scoreEl = root.querySelector('.g-score');
  const timeEl = root.querySelector('.g-time');
  const countEl = root.querySelector('.game-count');
  const lifeEls = [...root.querySelectorAll('.game-lives img')];
  const bg = root.querySelector('.game-bg');
  guy.style.backgroundImage = `url(${sprite()})`;

  let u = 4;
  const layout = () => {
    u = innerWidth < 600 ? 3 : 4;
    root.style.setProperty('--u', `${u}px`);
    paint(bg, document.documentElement.dataset.theme);
  };
  layout();

  const state = { score: 0, lives: 3, cat: null, x: innerWidth / 2, v: 0, dir: 0, face: 1, panic: 0, hurt: 0, sweatIn: 0, pose: '', held: [], seen: [], drops: [], last: 0, spawnIn: 0.2, intro: 3.6, time: 0, raf: 0 };
  const pick = (list) => list[Math.floor(Math.random() * list.length)];
  function newOrder() {
    state.cat = pick(cats.filter((id) => id !== state.cat));
    order.innerHTML = `CATCH <u>ONLY</u> THE <b>${state.cat.toUpperCase()}</b> LOGOS`;
    order.classList.remove('is-new');
    void order.offsetWidth;
    order.classList.add('is-new');
  }
  function spawn() {
    const right = Math.random() < 0.5;
    // Four times out of ten a logo already seen in this game comes back, so the player learns it.
    const again = state.seen.filter((b) => b.categories.includes(state.cat) === right);
    const brand = again.length >= 3 && Math.random() < 0.4 ? pick(again) : pick(pool.filter((b) => b.categories.includes(state.cat) === right));
    if (!state.seen.includes(brand)) state.seen.push(brand);
    const el = document.createElement('div');
    el.className = 'drop';
    const face = document.createElement('canvas');
    face.width = face.height = 26;
    el.append(face);
    // The logo is drawn small and shown big, so it comes out in pixels like the rest.
    const img = new Image();
    img.onload = () => {
      const ratio = (img.naturalWidth || 1) / (img.naturalHeight || 1);
      const w = ratio >= 1 ? 26 : Math.round(26 * ratio);
      const h = ratio >= 1 ? Math.round(26 / ratio) : 26;
      face.getContext('2d').drawImage(img, (26 - w) / 2, (26 - h) / 2, w, h);
    };
    img.src = `${base}/${brand.slug}/${brand.light.mark}`;
    root.append(el);
    state.drops.push({ el, brand, x: 16 + Math.random() * (innerWidth - 104), y: -80, speed: 150 + state.time * 7 + Math.random() * 50 });
  }
  function float(text, x, y, colour) {
    const el = Object.assign(document.createElement('span'), { className: 'pts', textContent: text });
    Object.assign(el.style, { left: `${x}px`, top: `${y}px`, color: colour });
    root.append(el);
    el.addEventListener('animationend', () => el.remove());
  }
  function sweat(count, away) {
    for (let i = 0; i < count; i++) {
      const el = document.createElement('i');
      el.className = 'sweat';
      el.style.setProperty('--sx', `${away * (4 + Math.random() * 12) * u}px`);
      el.style.setProperty('--sy', `${-(2 + Math.random() * 7) * u}px`);
      el.style.left = `${(away > 0 ? 21 : 9) * u}px`;
      player.append(el);
      el.addEventListener('animationend', () => el.remove());
    }
  }
  function end() {
    cancelAnimationFrame(state.raf);
    state.held = [];
    guy.className = 'guy is-hurt';
    let best = 0;
    try { best = Math.max(state.score, Number(localStorage.getItem('best') ?? 0)); localStorage.setItem('best', best); } catch { best = state.score; }
    const box = document.createElement('div');
    box.className = 'game-end';
    box.innerHTML = `<h2>${state.lives > 0 ? 'TIME IS UP' : 'GAME OVER'}</h2><p>You caught <b>${state.score}</b> logo${state.score === 1 ? '' : 's'}</p><p>Best: ${best}</p>
      <div class="row"><button class="btn btn-main" data-do="again">Play again</button><button class="btn" data-do="share">Copy my score</button><button class="btn btn-ghost" data-do="quit">Back to the logos</button></div>`;
    root.append(box);
    box.querySelector('[data-do=again]').focus();
    box.addEventListener('click', async (event) => {
      const what = event.target.dataset.do;
      if (what === 'quit') stop();
      if (what === 'again') { stop(); start({ brands, base }); }
      if (what === 'share') {
        try { await navigator.clipboard.writeText(`I caught ${state.score} AI logos in the hidden game of Awesome AI Brand Logos. Find the way in: ${location.origin}`); event.target.textContent = 'Copied'; } catch { event.target.textContent = 'Could not copy'; }
      }
    });
  }
  function tick(now) {
    const dt = Math.min(0.05, (now - (state.last || now)) / 1000);
    state.last = now;
    // Before the game the order sits in the middle of the screen over a 3, 2, 1 count, so there is time to read it.
    if (state.intro > 0) {
      state.intro -= dt;
      const count = state.intro > 0.6 ? String(Math.ceil(state.intro - 0.6)) : 'GO!';
      if (count !== state.count) {
        countEl.textContent = state.count = count;
        countEl.classList.remove('is-new');
        void countEl.offsetWidth;
        countEl.classList.add('is-new');
      }
      if (state.intro <= 0) root.classList.add('is-on');
    } else state.time += dt;
    const left = Math.max(0, Math.ceil(SECONDS - state.time));
    if (left !== state.left) { timeEl.textContent = state.left = left; timeEl.classList.toggle('is-low', left <= 5); }
    const half = 16 * u;

    // He panics when he sets off and each time he turns round: his feet slip before he gets going.
    const want = state.held.at(-1) ?? 0;
    if (want !== state.dir) {
      if (want !== 0) { state.panic = 0.17; state.face = want; sweat(3, -want); }
      state.dir = want;
    }
    state.panic = Math.max(0, state.panic - dt);
    state.hurt = Math.max(0, state.hurt - dt);
    const top = Math.min(700, innerWidth * 0.95);
    const pull = (want === 0 ? 4600 : state.panic > 0 ? 1300 : 5400) * dt;
    state.v += Math.max(-pull, Math.min(pull, want * top - state.v));
    state.x += state.v * dt;
    if (state.x < half || state.x > innerWidth - half) { state.x = Math.max(half, Math.min(innerWidth - half, state.x)); state.v = 0; }
    if (want !== 0 && (state.sweatIn -= dt) <= 0) { sweat(1, -want); state.sweatIn = 0.4; }
    const pose = state.hurt > 0 ? 'is-hurt' : state.panic > 0 ? 'is-panic' : want !== 0 || Math.abs(state.v) > 60 ? 'is-run' : 'is-idle';
    if (pose !== state.pose) guy.className = `guy ${state.pose = pose}`;
    guy.style.transform = `scaleX(${state.face})`;
    player.style.transform = `translateX(${Math.round((state.x - half) / u) * u}px)`;

    if (state.intro <= 0 && (state.spawnIn -= dt) <= 0) { spawn(); state.spawnIn = Math.max(0.4, 0.9 - state.time * 0.017); }
    const rim = innerHeight - 32 - 31 * u;
    for (const drop of state.drops) {
      drop.y += drop.speed * dt;
      drop.el.style.transform = `translate(${Math.round(drop.x / 2) * 2}px, ${Math.round(drop.y / 2) * 2}px)`;
      const centre = drop.x + 36;
      if (!drop.done && drop.y + 72 >= rim + 2 * u && drop.y + 72 < rim + 12 * u && Math.abs(centre - state.x) < 13 * u + 22) {
        drop.done = true;
        drop.el.remove();
        if (drop.brand.categories.includes(state.cat)) {
          scoreEl.textContent = ++state.score;
          float('+1', centre, rim - 20, '#fff');
        } else {
          state.lives--;
          lifeEls[state.lives]?.classList.add('is-lost');
          const is = CATEGORIES.find((c) => c.id === drop.brand.categories[0]).one;
          float(`${short(drop.brand.name)} is ${/^[aeiou]/.test(is) ? 'an' : 'a'} ${is}`.toUpperCase(), Math.max(10, Math.min(innerWidth - 260, centre - 110)), rim - 30, '#ff3d77');
          state.hurt = 0.5;
          sweat(4, 1);
          sweat(4, -1);
        }
      } else if (drop.y > innerHeight) { drop.done = true; drop.el.remove(); }
    }
    state.drops = state.drops.filter((d) => !d.done);
    if (state.lives <= 0 || state.time >= SECONDS) return end();
    state.raf = requestAnimationFrame(tick);
  }

  const press = (dir, down) => {
    state.held = state.held.filter((d) => d !== dir);
    if (down) state.held.push(dir);
  };
  const onKey = (event) => {
    if (event.key === 'Escape') return stop();
    const dir = { ArrowLeft: -1, ArrowRight: 1, KeyA: -1, KeyD: 1 }[event.code];
    if (dir === undefined || root.querySelector('.game-end')) return;
    event.preventDefault();
    if (!event.repeat) press(dir, event.type === 'keydown');
  };
  const onBlur = () => { state.held = []; };
  for (const [selector, dir] of [['.pad-l', -1], ['.pad-r', 1]]) {
    const pad = root.querySelector(selector);
    pad.addEventListener('pointerdown', (event) => { event.preventDefault(); press(dir, true); });
    for (const type of ['pointerup', 'pointercancel', 'pointerleave']) pad.addEventListener(type, () => press(dir, false));
  }
  function stop() {
    cancelAnimationFrame(state.raf);
    removeEventListener('keydown', onKey, true);
    removeEventListener('keyup', onKey, true);
    removeEventListener('blur', onBlur);
    removeEventListener('resize', layout);
    document.documentElement.style.overflow = '';
    root.remove();
    running = null;
  }
  addEventListener('keydown', onKey, true);
  addEventListener('keyup', onKey, true);
  addEventListener('blur', onBlur);
  addEventListener('resize', layout);
  root.querySelector('.game-quit').addEventListener('click', stop);
  running = { stop };
  newOrder();
  state.raf = requestAnimationFrame(tick);
}
