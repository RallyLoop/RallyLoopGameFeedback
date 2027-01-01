const $ = id => document.getElementById(id);
const NS = 'http://www.w3.org/2000/svg';
const WIDE = matchMedia('(min-width: 1200px)');
const CALM = matchMedia('(prefers-reduced-motion: reduce)');
const STALE_HOURS = 5;
const POLL_MS = 5 * 60 * 1000;

let data = null;
let platform = '';        // '' 表示所有平台都看
let hideDone = false;     // 勾上以后只统计还没处理的
let handled = null;       // handled.json 里的记录，没读到就是 null
let selected = null;      // 类别 id
let hovered = null;
let baseline = null;      // 上次看到的数据时间，之后出现的算新增
let order = [];           // 类别顺序固定，按全部平台排，切换平台时扇形不换位置
let lastFetch = 0;
const shapes = new Map(); // id -> 扇形、数字、引线、名字按钮和当前画到哪
let anim = 0;

const el = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
};
const svg = (tag, cls) => {
  const e = document.createElementNS(NS, tag);
  e.setAttribute('class', cls);
  return e;
};
const store = (area, key, value) => {
  try { return value === undefined ? area.getItem(key) : area.setItem(key, value); } catch { return null; }
};
const themeVar = (name, prefix = 't') => `var(--${prefix}${data.themes.indexOf(name) % 4})`;
// 一条记录不写 quotes 就是整类都处理了，写了就只算列出的那几句
const isDone = (c, i) => !!handled?.some(h => h.category === c.id && (!h.quotes || h.quotes.includes(i.text)));
const spaced = p => /^[A-Za-z]/.test(p) ? ` ${p} ` : p;  // 英文名和汉字之间空一格
const onPlatform = (c, p = platform) => p ? c.items.filter(i => i.platform === p) : c.items;
const doneOf = c => onPlatform(c).filter(i => isDone(c, i));
const itemsOf = (c, p = platform) => hideDone ? onPlatform(c, p).filter(i => !isDone(c, i)) : onPlatform(c, p);
const totalShown = () => order.reduce((n, c) => n + itemsOf(c).length, 0);
const platforms = () => [...new Set(data.sources.map(s => s.platform))];
const isNew = i => baseline && i.since > baseline;
const percent = (n, all) => `${Math.round(n / all * 100)}%`;

function clock(iso) {
  const d = new Date(iso), now = new Date();
  const days = Math.round((new Date(now).setHours(0, 0, 0, 0) - new Date(d).setHours(0, 0, 0, 0)) / 864e5);
  const day = days === 0 ? '今天' : days === 1 ? '昨天' : `${d.getMonth() + 1} 月 ${d.getDate()} 日`;
  return `${day} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/* ---------- 取数据 ---------- */

async function load(file) {
  const r = await fetch(`${file}?t=${Math.floor(Date.now() / 60000)}`, { cache: 'no-store' });
  if (!r.ok) throw new Error(r.status);
  return r.json();
}

async function refresh() {
  lastFetch = Date.now();
  try {
    // 处理记录读不到时饼图照常显示，只是不能去掉已处理的
    const [next, log] = await Promise.all([load('data.json'), load('handled.json').then(j => j.handled, () => handled)]);
    const changed = JSON.stringify(log) !== JSON.stringify(handled);
    handled = log;
    if (!data || changed || next.updatedAt !== data.updatedAt) accept(next);
    notice();
  } catch {
    notice(data ? `没连上，现在显示的是${clock(data.updatedAt)}的数据。` : '没读到数据，请检查网络。', true);
    if (!data) $('headline').textContent = '玩家反馈暂时打不开';
  }
}

function accept(next) {
  const first = !data;
  data = next;
  if (first) {
    baseline = store(sessionStorage, 'baseline') || store(localStorage, 'lastSeen') || data.updatedAt;
    store(sessionStorage, 'baseline', baseline);
  }
  store(localStorage, 'lastSeen', data.updatedAt);
  const size = c => c.items.length;
  order = [...data.categories].sort((a, b) =>
    data.themes.indexOf(a.theme) - data.themes.indexOf(b.theme) || (a.id === 'other') - (b.id === 'other') || size(b) - size(a));
  if (first) {
    const wanted = location.hash.slice(1);
    selected = order.some(c => c.id === wanted) ? wanted : WIDE.matches ? biggest()[0]?.id ?? null : null;
  }
  if (!order.some(c => c.id === selected)) selected = null;
  if (!order.some(c => c.items.some(i => isDone(c, i)))) hideDone = false;
  reselect();
  buildParts();
  render(!first);
}

function biggest() {
  const real = order.filter(c => c.id !== 'other');
  const max = Math.max(...real.map(c => itemsOf(c).length));
  return max > 0 ? real.filter(c => itemsOf(c).length === max) : [];
}

/* ---------- 文字部分 ---------- */

function notice(text = '', retry = false) {
  const n = $('notice');
  if (!text && data) {
    // 有了新视频以后旧视频就不再读，所以每个平台只看最近一次
    const late = platforms().map(p => [p, data.sources.filter(s => s.platform === p).map(s => s.checkedAt).sort().at(-1)])
      .filter(([, t]) => Date.now() - Date.parse(t) > STALE_HOURS * 36e5);
    if (late.length) text = `${late.map(([p, t]) => `${p}的评论停在${clock(t)}`).join('，')}，之后的还没读到。`;
    if (!handled) text += '没读到处理记录，暂时不能去掉已处理的。';
  }
  n.hidden = !text;
  n.textContent = text;
  if (retry) {
    const b = el('button', '', '重试');
    b.type = 'button';
    b.onclick = () => { b.textContent = '正在重试'; refresh(); };
    n.append(b);
  }
}

function words() {
  const top = biggest(), all = totalShown(), who = platform ? `${spaced(platform)}玩家`.trim() : '玩家';
  // 类别名整块换行，窄屏上不会把一个词拆到两行
  const lead = hideDone ? `还没处理的建议里，${who}提得最多的是` : `${who}提得最多的是`;
  const none = !hideDone ? `${who}还没有提建议` : all ? '还没处理的只剩零散建议' : `${who}提的建议都处理了`;
  $('headline').replaceChildren(top.length ? lead : none,
    ...top.slice(0, 2).flatMap((c, i) => [i ? '和' : '', el('span', 'keep', c.name)]));
  const fresh = order.reduce((n, c) => n + itemsOf(c).filter(isNew).length, 0);
  const done = order.reduce((n, c) => n + doneOf(c).length, 0);
  $('summary').textContent = `玩家一共提了 ${hideDone ? all + done : all} 次建议，${hideDone ? `去掉已处理的 ${done} 次，还剩 ${all} 次，` : ''}数据更新到${clock(data.updatedAt)}，每 2 小时更新一次。${fresh ? `你上次看过以后多了 ${fresh} 次。` : ''}`;

  const seg = $('platforms');
  const choices = [['', '全部'], ...platforms().map(p => [p, p])];
  if (seg.children.length !== choices.length) {
    seg.replaceChildren(...choices.map(([value]) => {
      const b = el('button');
      b.type = 'button';
      b.onclick = () => choosePlatform(value);
      return b;
    }));
  }
  choices.forEach(([value, label], i) => {
    const n = data.categories.reduce((a, c) => a + itemsOf(c, value).length, 0);
    seg.children[i].textContent = `${label} ${n}`;
    seg.children[i].setAttribute('aria-pressed', String(value === platform));
  });

  $('done').hidden = !order.some(c => c.items.some(i => isDone(c, i)));
  $('done-box').checked = hideDone;
  $('done-text').textContent = `去掉已处理 ${done}`;

  const count = t => order.filter(c => c.theme === t).reduce((n, c) => n + itemsOf(c).length, 0);
  $('legend').replaceChildren(...data.themes.filter(count).map(t => {
    const li = el('li'), dot = el('i');
    dot.style.setProperty('--c', themeVar(t));
    li.append(dot, `${t} ${count(t)}`);
    return li;
  }));
  for (const h of document.querySelectorAll('.theme')) {
    h.hidden = !count(h.dataset.theme);
    h.lastChild.textContent = `${h.dataset.theme} ${count(h.dataset.theme)} 次`;
  }

  // 有标题的是视频，没标题的（TapTap）读的是整个游戏的评价和论坛
  const src = data.sources.map(s => s.title ? `${s.platform}视频《${s.title}》的评论 ${s.read} 条` : `${s.platform} 的评价和论坛 ${s.read} 条`).join('，');
  $('foot').replaceChildren(el('p', '', `读的是${src}。同一个人重复提同一件事算 1 次，一条评论提到两件事各算 1 次，纯夸赞和问在哪玩的不算。`));
}

/* ---------- 饼图和名字 ---------- */

function buildParts() {
  const pie = $('pie'), cats = $('cats');
  const layers = ['leads', 'slices', 'nums', 'hits'].map(k => svg('g', k));
  const [leads, slices, nums, hits] = layers;
  pie.replaceChildren(...layers);
  $('board').append($('detail'));
  const nodes = [];
  let theme = null;
  for (const c of order) {
    if (c.theme !== theme) {
      theme = c.theme;
      const h = el('div', 'theme'), dot = el('i');
      dot.style.setProperty('--c', themeVar(theme));
      h.dataset.theme = theme;
      h.append(dot, '');
      nodes.push(h);
    }
    const s = { lead: svg('polyline', 'lead'), slice: svg('path', 'slice'), num: svg('text', 'num'), hit: svg('path', 'hit'), now: shapes.get(c.id)?.now || null };
    s.slice.style.fill = themeVar(c.theme);
    s.num.style.fill = themeVar(c.theme, 'on');
    leads.append(s.lead); slices.append(s.slice); nums.append(s.num); hits.append(s.hit);

    const b = el('button', 'cat');
    b.type = 'button';
    b.dataset.id = c.id;
    b.style.setProperty('--c', themeVar(c.theme));
    b.setAttribute('aria-controls', 'detail');
    b.append(el('span', 'dot'), el('span', 'name', c.name), el('b'), el('span', 'pct'));
    s.button = b;
    for (const target of [b, s.hit]) {
      target.addEventListener('click', () => choose(c.id, target === b));
      target.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') hover(c.id); });
      target.addEventListener('pointerleave', () => hover(null));
    }
    nodes.push(b);
    shapes.set(c.id, s);
  }
  for (const id of shapes.keys()) if (!order.some(c => c.id === id)) shapes.delete(id);
  cats.replaceChildren(...nodes);
}

function fillButtons() {
  const all = totalShown();
  for (const c of order) {
    const { button } = shapes.get(c.id), list = itemsOf(c), fresh = list.filter(isNew).length;
    button.hidden = !list.length;
    button.setAttribute('aria-expanded', String(c.id === selected));
    button.querySelector('b').textContent = list.length;
    button.querySelector('.pct').textContent = percent(list.length, all || 1);
    button.querySelector('.new')?.remove();
    if (fresh) button.querySelector('.name').after(el('span', 'new', `新增 ${fresh}`));
  }
}

let geo = { w: 0, h: 0, cx: 0, cy: 0, r: 0 };

function targets() {
  const wide = WIDE.matches, w = $('chart').clientWidth, all = totalShown() || 1;
  const live = order.filter(c => itemsOf(c).length);
  let r, h;
  if (wide) {
    const label = Math.max(120, ...live.map(c => shapes.get(c.id).button.offsetWidth));
    r = Math.max(120, Math.min(250, (w - 2 * label - 84) / 2, innerHeight * 0.31));
    h = Math.max(2 * r + 76, live.length * 19 + 60);
  } else {
    r = w / 2 - 16;
    h = w;
  }
  geo = { w, h, cx: w / 2, cy: h / 2, r };
  const out = new Map();
  let a = 0;
  for (const c of order) {
    const span = itemsOf(c).length / all * Math.PI * 2;
    out.set(c.id, { a0: a, a1: a + span, off: c.id === selected && span < 6.28 ? 13 : 0, lx: 0, ly: 0 });
    a += span;
  }
  if (wide) {
    for (const side of [1, -1]) {
      const row = live.map(c => out.get(c.id)).filter(t => (Math.sin((t.a0 + t.a1) / 2) >= 0 ? 1 : -1) === side);
      row.sort((p, q) => Math.cos((q.a0 + q.a1) / 2) - Math.cos((p.a0 + p.a1) / 2));
      const ys = row.map(t => geo.cy - Math.cos((t.a0 + t.a1) / 2) * (r + 22));
      const gap = Math.min(36, (h - 30) / Math.max(1, row.length));
      for (let k = 0; k < 200; k++) for (let i = 0; i + 1 < ys.length; i++) {
        const d = gap - (ys[i + 1] - ys[i]);
        if (d > 0.01) { ys[i] -= d / 2; ys[i + 1] += d / 2; }
      }
      const up = Math.max(0, 16 - ys[0]), down = Math.max(0, ys.at(-1) - (h - 16));
      row.forEach((t, i) => { t.ly = ys[i] + up - down; t.lx = geo.cx + side * (r + 42); });
    }
  }
  return out;
}

const spot = (a, d, ox = 0, oy = 0) => [geo.cx + ox + Math.sin(a) * d, geo.cy + oy - Math.cos(a) * d];
const pt = p => p.map(v => v.toFixed(2)).join(' ');

function wedge(a0, a1, r, ox, oy) {
  if (a1 - a0 > 6.2831) return `M${pt(spot(0, r, ox, oy))}A${r} ${r} 0 1 1 ${pt(spot(Math.PI, r, ox, oy))}A${r} ${r} 0 1 1 ${pt(spot(0, r, ox, oy))}Z`;
  return `M${pt(spot(0, 0, ox, oy))}L${pt(spot(a0, r, ox, oy))}A${r} ${r} 0 ${a1 - a0 > Math.PI ? 1 : 0} 1 ${pt(spot(a1, r, ox, oy))}Z`;
}

function paint() {
  const wide = WIDE.matches;
  for (const c of order) {
    const s = shapes.get(c.id), t = s.now, span = t.a1 - t.a0, mid = (t.a0 + t.a1) / 2, n = itemsOf(c).length;
    const ox = Math.sin(mid) * t.off, oy = -Math.cos(mid) * t.off, seen = span > 0.002;
    s.slice.setAttribute('d', seen ? wedge(t.a0, t.a1, geo.r, ox, oy) : '');
    s.hit.setAttribute('d', seen ? wedge(t.a0, t.a1, geo.r + 15, 0, 0) : '');
    const room = span * geo.r * 0.8;
    s.num.textContent = n && room > 15 ? n : '';
    const [x, y] = spot(mid, geo.r * 0.8, ox, oy);
    s.num.setAttribute('x', x); s.num.setAttribute('y', y);
    s.num.setAttribute('font-size', room > 30 ? 18 : 14);
    if (wide && n) {
      const side = t.lx >= geo.cx ? 1 : -1;
      s.lead.setAttribute('points', [spot(mid, geo.r + 3, ox, oy), spot(mid, geo.r + 18, ox, oy), [t.lx - side * 2, t.ly]].map(pt).join(' '));
      s.button.classList.toggle('left', side < 0);
      s.button.style.top = `${t.ly}px`;
      s.button.style.left = side > 0 ? `${t.lx}px` : 'auto';
      s.button.style.right = side < 0 ? `${geo.w - t.lx}px` : 'auto';
    } else {
      s.lead.setAttribute('points', '');
    }
  }
}

/* 每次都从当前画到的位置接着动，所以中途再点不会跳 */
function move(animate, ms) {
  const to = targets(), pie = $('pie');
  pie.setAttribute('viewBox', `0 0 ${geo.w} ${geo.h}`);
  pie.style.height = `${geo.h}px`;
  $('cats').style.minHeight = WIDE.matches ? `${geo.h}px` : '';
  cancelAnimationFrame(anim);
  const from = new Map();
  for (const c of order) {
    const s = shapes.get(c.id), t = to.get(c.id);
    if (!s.now) s.now = { ...t, a1: t.a0 };
    if (!s.now.lx || !itemsOf(c).length) { s.now.lx = t.lx; s.now.ly = t.ly; }
    from.set(c.id, { ...s.now });
  }
  const finish = () => { for (const c of order) shapes.get(c.id).now = { ...to.get(c.id) }; paint(); };
  if (!animate || CALM.matches || document.hidden) return finish();
  const t0 = performance.now();
  const step = now => {
    const k = Math.min(1, Math.max(0, now - t0) / ms), e = 1 - (1 - k) ** 3;
    if (k >= 1) return finish();
    for (const c of order) {
      const a = from.get(c.id), b = to.get(c.id), s = shapes.get(c.id).now;
      for (const key in b) s[key] = a[key] + (b[key] - a[key]) * e;
    }
    paint();
    anim = requestAnimationFrame(step);
  };
  paint();
  anim = requestAnimationFrame(step);
}

/* ---------- 点开后的原话 ---------- */

function detail() {
  const box = $('detail'), c = order.find(x => x.id === selected), wide = WIDE.matches;
  const cap = $('caption');
  if (!c) {
    cap.textContent = totalShown() ? '点一块饼，看玩家原话' : '';
    box.hidden = !wide;
    if (box.parentElement !== $('board')) $('board').append(box);
    box.replaceChildren(el('p', 'placeholder', totalShown() ? '点一块饼或一个名字，看玩家原话。' : ''));
    return;
  }
  const list = [...itemsOf(c)].sort((a, b) => isNew(b) - isNew(a) || (a.since < b.since) - (a.since > b.since));
  const head = el('div', 'detail-top');
  const done = doneOf(c).length, where = platform ? `在${spaced(platform)}里` : '';
  const share = `${list.length} 次，占 ${percent(list.length, totalShown())}`;
  head.append(el('h2', '', c.name), el('p', 'share', hideDone ? `${where}还没处理的有 ${share}` : `${where}提了 ${share}${done ? `，已处理 ${done} 次` : ''}`));
  const ul = el('ul', 'quotes');
  for (const i of list) {
    const li = el('li', 'quote', i.text);
    if (!platform) li.append('\u2002', el('span', 'from', i.platform));
    if (isNew(i)) li.append(el('span', 'new', '新增'));
    ul.append(li);
  }
  const shut = el('button', 'close', '收起');
  shut.type = 'button';
  shut.onclick = () => close();
  box.replaceChildren(head, ul, shut);
  box.hidden = false;
  box.scrollTop = 0;
  if (wide) { if (box.parentElement !== $('board')) $('board').append(box); } else shapes.get(c.id).button.after(box);

  const go = el('button', '', `${c.name} ${list.length} 次，看原话`);
  go.type = 'button';
  go.tabIndex = -1;
  go.style.setProperty('--c', themeVar(c.theme));
  go.onclick = () => shapes.get(c.id).button.scrollIntoView({ behavior: CALM.matches ? 'auto' : 'smooth', block: 'start' });
  cap.replaceChildren(go);
}

/* ---------- 操作 ---------- */

function mark() {
  for (const [id, s] of shapes) for (const e of [s.slice, s.num]) e.classList.toggle('dim', !!hovered && hovered !== id);
}
function hover(id) { hovered = id; mark(); }

function choose(id, fromName) {
  const anchor = fromName && !WIDE.matches ? shapes.get(id).button : null;
  const before = anchor?.getBoundingClientRect().top;
  selected = selected === id ? null : id;
  history.replaceState(null, '', selected ? `#${selected}` : location.pathname + location.search);
  fillButtons();
  detail();
  move(true, 180);
  // 上面那一类收起后列表会变短，把刚点的那一行留在手指下面
  if (anchor) scrollBy(0, anchor.getBoundingClientRect().top - before);
}

function close() {
  if (!selected) return;
  const b = shapes.get(selected).button;
  choose(selected, true);
  b.focus({ preventScroll: true });
  const top = b.getBoundingClientRect().top;
  if (top < 0) scrollBy(0, top - 16);
}

// 换了过滤条件以后，选中的那一类可能一条都不剩
function reselect() {
  const cur = order.find(c => c.id === selected);
  if (cur && !itemsOf(cur).length) selected = WIDE.matches ? biggest()[0]?.id ?? null : null;
}

function choosePlatform(value) {
  if (value === platform) return;
  platform = value;
  reselect();
  render(true);
}

$('done-box').addEventListener('change', e => {
  hideDone = e.target.checked;
  reselect();
  render(true);
});

function render(animate) {
  words();
  fillButtons();
  detail();
  move(animate, 320);
}

addEventListener('keydown', e => {
  if (e.key === 'Escape') return close();
  const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
  if (!step || !document.activeElement?.classList.contains('cat')) return;
  e.preventDefault();
  const list = [...document.querySelectorAll('.cat:not([hidden])')];
  list.at((list.indexOf(document.activeElement) + step) % list.length).focus();
});
addEventListener('hashchange', () => {
  const id = location.hash.slice(1);
  if (data && id !== selected && order.some(c => c.id === id)) choose(id, false);
});
let width = innerWidth;
addEventListener('resize', () => {
  if (!data || innerWidth === width && !WIDE.matches) return; // 手机地址栏收放只改高度，不用重画
  width = innerWidth;
  detail();
  move(false);
});
WIDE.addEventListener('change', () => { if (data) render(false); });
document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - lastFetch > 60000) refresh(); });
setInterval(() => { if (!document.hidden) refresh(); }, POLL_MS);
refresh();
