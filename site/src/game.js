// The hidden game: logo tiles fall from the sky and the sunglasses catch the ones the order names.
import { CATEGORIES, short } from '/assets/shared.mjs';

const WORD = { lab: 'labs', provider: 'providers', gateway: 'gateways', model: 'models', agent: 'agents', app: 'apps' };
let running = null;

export function start({ brands, base }) {
  if (running) return;
  const pool = brands.filter((b) => b.light.mark);
  const cats = CATEGORIES.map((c) => c.id).filter((id) => pool.filter((b) => b.categories.includes(id)).length >= 8);
  const root = document.createElement('div');
  root.className = 'game';
  root.setAttribute('role', 'application');
  root.setAttribute('aria-label', 'Catch the logos');
  root.innerHTML = `<div class="game-bar"><span>SCORE <b class="g-score">0</b></span><button class="game-quit" type="button">Esc to quit</button><span class="game-lives">${'<img src="/assets/heart.png" alt="">'.repeat(3)}</span></div>
    <div class="game-order"></div><div class="player"><img src="/assets/glasses-hearts.png" alt=""></div><div class="game-ground"></div>`;
  document.body.append(root);
  document.documentElement.style.overflow = 'hidden';
  const order = root.querySelector('.game-order');
  const player = root.querySelector('.player');
  const scoreEl = root.querySelector('.g-score');
  const lifeEls = [...root.querySelectorAll('.game-lives img')];

  const state = { score: 0, lives: 3, cat: null, x: innerWidth / 2, key: 0, drops: [], last: 0, spawnIn: 0.6, orderIn: 0, time: 0, over: false, raf: 0 };
  const pick = (list) => list[Math.floor(Math.random() * list.length)];
  function newOrder() {
    state.cat = pick(cats.filter((id) => id !== state.cat));
    state.orderIn = 13;
    order.textContent = `Catch the ${WORD[state.cat]}`;
    order.classList.remove('is-new');
    void order.offsetWidth;
    order.classList.add('is-new');
  }
  function spawn() {
    const right = Math.random() < 0.5;
    const brand = pick(pool.filter((b) => b.categories.includes(state.cat) === right));
    const el = document.createElement('div');
    el.className = 'drop';
    el.innerHTML = `<img alt="${short(brand.name)}" src="${base}/${brand.slug}/${brand.light.mark}">`;
    root.append(el);
    state.drops.push({ el, brand, x: 20 + Math.random() * (innerWidth - 116), y: -90, speed: 150 + Math.min(260, state.time * 5) + Math.random() * 60 });
  }
  function float(text, x, y, colour) {
    const el = Object.assign(document.createElement('span'), { className: 'pts', textContent: text });
    Object.assign(el.style, { left: `${x}px`, top: `${y}px`, color: colour });
    root.append(el);
    el.addEventListener('animationend', () => el.remove());
  }
  function end() {
    state.over = true;
    cancelAnimationFrame(state.raf);
    let best = 0;
    try { best = Math.max(state.score, Number(localStorage.getItem('best') ?? 0)); localStorage.setItem('best', best); } catch { best = state.score; }
    const box = document.createElement('div');
    box.className = 'game-end';
    box.innerHTML = `<h2>GAME OVER</h2><p>You caught <b>${state.score}</b> logo${state.score === 1 ? '' : 's'}</p><p>Best: ${best}</p>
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
    state.time += dt;
    state.x = Math.max(75, Math.min(innerWidth - 75, state.x + state.key * 620 * dt));
    player.style.transform = `translateX(${state.x - 75}px)`;
    if ((state.orderIn -= dt) <= 0) newOrder();
    if ((state.spawnIn -= dt) <= 0) { spawn(); state.spawnIn = Math.max(0.38, 0.95 - state.time * 0.012); }
    const catchY = innerHeight - 26 - 84;
    for (const drop of state.drops) {
      drop.y += drop.speed * dt;
      drop.el.style.transform = `translate(${drop.x}px, ${drop.y}px)`;
      const centre = drop.x + 38;
      if (!drop.done && drop.y + 76 >= catchY && drop.y < catchY + 50 && Math.abs(centre - state.x) < 86) {
        drop.done = true;
        drop.el.remove();
        if (drop.brand.categories.includes(state.cat)) {
          scoreEl.textContent = ++state.score;
          float('+1', centre, catchY - 20, 'var(--teal)');
        } else {
          state.lives--;
          lifeEls[state.lives]?.classList.add('is-lost');
          const is = CATEGORIES.find((c) => c.id === drop.brand.categories[0]).one;
          float(`${short(drop.brand.name)} is ${/^[aeiou]/.test(is) ? 'an' : 'a'} ${is}`, Math.max(10, centre - 90), catchY - 30, 'var(--pink)');
          player.classList.remove('is-hurt');
          void player.offsetWidth;
          player.classList.add('is-hurt');
        }
      } else if (drop.y > innerHeight) { drop.done = true; drop.el.remove(); }
    }
    state.drops = state.drops.filter((d) => !d.done);
    if (state.lives <= 0) return end();
    state.raf = requestAnimationFrame(tick);
  }
  const onMove = (event) => { state.x = event.clientX; };
  const onKey = (event) => {
    if (event.key === 'Escape') return stop();
    const dir = { ArrowLeft: -1, ArrowRight: 1, a: -1, d: 1 }[event.key];
    if (dir === undefined) return;
    event.preventDefault();
    if (event.type === 'keydown') state.key = dir;
    else if (state.key === dir) state.key = 0;
  };
  function stop() {
    cancelAnimationFrame(state.raf);
    removeEventListener('pointermove', onMove);
    removeEventListener('keydown', onKey, true);
    removeEventListener('keyup', onKey, true);
    document.documentElement.style.overflow = '';
    root.remove();
    running = null;
  }
  addEventListener('pointermove', onMove);
  addEventListener('keydown', onKey, true);
  addEventListener('keyup', onKey, true);
  root.querySelector('.game-quit').addEventListener('click', stop);
  running = { stop };
  newOrder();
  state.raf = requestAnimationFrame(tick);
}
