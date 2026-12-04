(() => {
'use strict';

const doc = document;
const root = doc.documentElement;
const $ = (s, r = doc) => r.querySelector(s);
const $$ = (s, r = doc) => Array.from(r.querySelectorAll(s));
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const ease = t => 1 - Math.pow(1 - t, 3);

const fitViewport = () => {
  const w = window.innerWidth;
  const h = window.innerHeight;
  const u = Math.min(w / 400, h / 720);
  const wide = w / h > 1.15;
  root.classList.toggle('wide', wide);
  root.style.setProperty('--app-w', w + 'px');
  root.style.setProperty('--app-h', h + 'px');
  root.style.setProperty('--spread', String(clamp((w / u - 400) * 0.23, 0, 320).toFixed(1)));
  root.style.setProperty('--lu', (wide ? h / 430 : u).toFixed(4) + 'px');
  root.style.setProperty('--lc', wide ? '327' : '215');
};
fitViewport();
window.addEventListener('resize', fitViewport);
window.addEventListener('orientationchange', () => setTimeout(fitViewport, 250));

doc.addEventListener('touchmove', e => {
  if (!e.target.closest || !e.target.closest('.scrollable')) e.preventDefault();
}, { passive: false });
['gesturestart', 'gesturechange', 'gestureend'].forEach(n => doc.addEventListener(n, e => e.preventDefault()));

const content = $('#content');
const read = sel => ($(sel, content)?.textContent || '').trim();
const cfg = {
  intro: read('[data-intro-dialog]'),
  firstLog: read('[data-first-log-dialog]'),
  secondLog: read('[data-second-log-dialog]'),
  lastGift: read('[data-last-gift-dialog]'),
  sweet: $$('[data-sweet-dialogs] li', content).map(li => li.textContent.trim()).filter(Boolean),
  tempStart: Number($('[data-temperature]', content).dataset.start),
  tempEnd: Number($('[data-temperature]', content).dataset.end),
  lockTime: $('[data-lockscreen]', content).dataset.time,
  lockDate: $('[data-lockscreen]', content).dataset.date,
  telegram: $('[data-telegram]', content).dataset.username,
  volume: Number(read('[data-music-volume]')),
  welcomeTitle: read('[data-welcome-title]'),
  welcomeButton: read('[data-welcome-button]'),
  character: $('[data-character]', content).dataset.src,
  characterName: $('[data-character]', content).dataset.name,
  opening: $$('[data-opening-dialogs] li', content).map(li => li.textContent.trim()).filter(Boolean),
  songs: $$('[data-playlist] li', content).map(li => ({ ...li.dataset })),
  letter: (() => {
    const el = $('[data-doll-letter]', content);
    return { title: el.dataset.title, label: el.dataset.label, paragraphs: $$('p', el).map(p => p.textContent.trim()) };
  })(),
  gallery: $$('[data-gallery-photos] li', content).map(li => ({ src: li.dataset.src })),
  notes: $$('[data-notes] article', content).map(a => ({
    title: a.dataset.title,
    date: a.dataset.date,
    paragraphs: $$('p', a).map(p => p.textContent.trim())
  }))
};

const Sound = (() => {
  const AC = window.AudioContext || window.webkitAudioContext;
  let ctx = null;
  let master = null;
  let wind = null;
  let windLevel = 0;
  let windSoft = false;
  let enabled = false;
  let muffle = null;

  const build = () => {
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.9;
    master.connect(ctx.destination);
    const length = ctx.sampleRate * 4;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < length; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.99765 * b0 + w * 0.099046;
      b1 = 0.963 * b1 + w * 0.2965164;
      b2 = 0.57 * b2 + w * 1.0526913;
      data[i] = (b0 + b1 + b2 + w * 0.1848) * 0.3;
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 520;
    band.Q.value = 0.6;
    const sweep = ctx.createOscillator();
    sweep.frequency.value = 0.09;
    const sweepDepth = ctx.createGain();
    sweepDepth.gain.value = 260;
    sweep.connect(sweepDepth);
    sweepDepth.connect(band.frequency);
    const gust = ctx.createGain();
    gust.gain.value = 0.7;
    const gustLfo = ctx.createOscillator();
    gustLfo.frequency.value = 0.06;
    const gustDepth = ctx.createGain();
    gustDepth.gain.value = 0.3;
    gustLfo.connect(gustDepth);
    gustDepth.connect(gust.gain);
    wind = ctx.createGain();
    wind.gain.value = 0;
    src.connect(band);
    band.connect(gust);
    gust.connect(wind);
    muffle = ctx.createBiquadFilter();
    muffle.type = 'lowpass';
    muffle.frequency.value = 20000;
    muffle.Q.value = 0.5;
    wind.connect(muffle);
    muffle.connect(master);
    src.start();
    sweep.start();
    gustLfo.start();
  };

  const applyWind = () => {
    if (!ctx || !wind) return;
    const t = ctx.currentTime;
    wind.gain.cancelScheduledValues(t);
    wind.gain.setTargetAtTime(windLevel, t, windLevel === 0 ? 0.35 : 0.8);
    muffle.frequency.cancelScheduledValues(t);
    muffle.frequency.setTargetAtTime(windSoft ? 300 : 20000, t, 0.5);
  };

  const unlock = () => {
    if (!AC || !enabled) return;
    if (!ctx) build();
    if (ctx.state !== 'running') ctx.resume().then(applyWind).catch(() => {});
    else applyWind();
  };

  ['pointerdown', 'touchend', 'click', 'keydown'].forEach(n => doc.addEventListener(n, unlock, { passive: true }));

  const tone = (f, f2, dur, gain, type = 'sine', at = 0) => {
    if (!ctx || ctx.state !== 'running') return;
    const t = ctx.currentTime + at;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f, t);
    if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g);
    g.connect(master);
    o.start(t);
    o.stop(t + dur + 0.03);
  };

  return {
    enable() { enabled = true; unlock(); },
    route(el) {
      if (!ctx) return null;
      try {
        const src = ctx.createMediaElementSource(el);
        const g = ctx.createGain();
        src.connect(g);
        g.connect(master);
        return g;
      } catch (_) {
        return null;
      }
    },
    wind(level, soft = false) { windLevel = level; windSoft = soft; applyWind(); },
    tap() { tone(720, 520, 0.06, 0.035, 'triangle'); },
    pop() { tone(420, 780, 0.11, 0.05); tone(880, 1100, 0.09, 0.018, 'sine', 0.03); },
    chime() { tone(880, null, 0.5, 0.025, 'sine', 0.05); tone(1320, null, 0.6, 0.018, 'sine', 0.14); },
    thud(v = 1) { tone(150, 60, 0.2, 0.1 * v); },
    whoomp() { tone(120, 50, 0.4, 0.11); tone(240, 120, 0.3, 0.03, 'triangle', 0.05); },
    tick() { tone(1040, 1400, 0.08, 0.03, 'triangle'); },
    flap() { tone(380, 560, 0.07, 0.025, 'triangle'); },
    jingle(pan, vol) {
      if (!ctx || ctx.state !== 'running') return;
      const t = ctx.currentTime;
      const out = ctx.createGain();
      out.gain.value = vol;
      let node = out;
      if (ctx.createStereoPanner) {
        const p = ctx.createStereoPanner();
        p.pan.value = pan;
        out.connect(p);
        node = p;
      }
      node.connect(master);
      const base = 2300 + Math.random() * 900;
      [1, 1.51, 2.13, 2.77, 3.4].forEach((m, i) => {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        const d = 0.55 - i * 0.07 + Math.random() * 0.15;
        o.type = 'sine';
        o.frequency.value = base * m;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.075 / (1 + i * 0.7), t + 0.004);
        g.gain.exponentialRampToValueAtTime(0.0001, t + d);
        o.connect(g);
        g.connect(out);
        o.start(t);
        o.stop(t + d + 0.05);
      });
    }
  };
})();

const app = $('#app');
const landing = $('#scene-landing');
const room = $('#scene-room');
const state = { scene: 'landing', level: 0, logsIn: 0, sweetIndex: 0, intro: true };

const syncWind = () => {
  if (state.scene === 'landing') Sound.wind(0.06, false);
  else Sound.wind(state.level >= 2 ? 0 : 0.03, true);
};
let introTimer = 0;
const setScene = name => {
  state.scene = name;
  app.dataset.scene = name;
  syncWind();
  Dialog.hide();
  Shift.clear();
  clearTimeout(introTimer);
  if (name === 'room' && state.intro) {
    introTimer = setTimeout(() => {
      if (state.scene === 'room' && state.intro) Dialog.say([cfg.intro], { hold: 0 });
    }, 1100);
  }
};

const buildSnow = (box, n) => {
  const frag = doc.createDocumentFragment();
  for (let i = 0; i < n; i++) {
    const f = doc.createElement('i');
    f.className = 'flake';
    const size = 2 + Math.random() * 4;
    f.style.cssText = `--s:${size.toFixed(1)}px;--x:${(Math.random() * 100).toFixed(1)}%;--dx:${(Math.random() * 60 - 30).toFixed(0)}px;--d:${(7 + Math.random() * 9).toFixed(1)}s;--o:${(0.45 + Math.random() * 0.5).toFixed(2)};animation-delay:${(-Math.random() * 16).toFixed(1)}s`;
    frag.appendChild(f);
  }
  box.appendChild(frag);
};

const setClock = () => {
  const [h, m] = $('#wall-clock').dataset.clockTime.split(':').map(Number);
  $('#clock-hour').setAttribute('transform', `rotate(${(h % 12) * 30 + m * 0.5} 30 30)`);
  $('#clock-minute').setAttribute('transform', `rotate(${m * 6} 30 30)`);
};

const Temp = (() => {
  const out = $('#temp-value');
  let shown = cfg.tempStart;
  let raf = 0;
  const fmt = v => `${Math.round(v) < 0 ? '\u2212' : ''}${Math.abs(Math.round(v))}\u00b0C`;
  const to = (target, ms = 2400) => {
    cancelAnimationFrame(raf);
    const from = shown;
    const t0 = performance.now();
    const step = now => {
      const k = clamp((now - t0) / ms, 0, 1);
      shown = lerp(from, target, ease(k));
      const txt = fmt(shown);
      if (out.textContent !== txt) out.textContent = txt;
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
  };
  out.textContent = fmt(shown);
  return { to };
})();

const Dialog = (() => {
  const box = $('#vn');
  const typed = $('#vn-typed');
  const rest = $('#vn-rest');
  const portrait = $('#vn-portrait');
  $('#vn-name').textContent = cfg.characterName;
  if (cfg.character) {
    portrait.addEventListener('error', () => { portrait.hidden = true; });
    portrait.src = cfg.character;
  } else {
    portrait.hidden = true;
  }
  let lines = [];
  let index = 0;
  let chars = [];
  let pos = 0;
  let opts = {};
  let typeTimer = 0;
  let nextTimer = 0;
  let open = false;

  const clear = () => {
    clearTimeout(typeTimer);
    clearTimeout(nextTimer);
  };
  const paint = () => {
    typed.textContent = chars.slice(0, pos).join('');
    rest.textContent = chars.slice(pos).join('');
  };
  const hide = () => {
    clear();
    open = false;
    box.classList.remove('show', 'done');
  };
  const finish = () => {
    clearTimeout(typeTimer);
    pos = chars.length;
    paint();
    box.classList.add('done');
    const last = index >= lines.length - 1;
    if (!last && opts.auto) nextTimer = setTimeout(next, 1600 + chars.length * 30);
    else if (last && opts.hold) nextTimer = setTimeout(hide, opts.hold);
  };
  const tick = () => {
    pos += 1;
    paint();
    if (pos >= chars.length) finish();
    else typeTimer = setTimeout(tick, 30);
  };
  const play = () => {
    clear();
    chars = Array.from(lines[index]);
    pos = 0;
    paint();
    box.classList.remove('done');
    typeTimer = setTimeout(tick, 30);
  };
  const next = () => {
    if (index >= lines.length - 1) return;
    index += 1;
    play();
  };
  const say = (list, o = {}) => {
    clear();
    lines = list.filter(Boolean);
    if (!lines.length) return hide();
    index = 0;
    opts = o;
    open = true;
    box.classList.add('show');
    play();
  };
  const advance = () => {
    if (!open) return false;
    if (pos < chars.length) {
      finish();
    } else if (index < lines.length - 1) {
      clearTimeout(nextTimer);
      next();
    } else {
      const onEnd = opts.onEnd;
      hide();
      if (onEnd) onEnd();
    }
    return true;
  };

  return { say, hide, advance };
})();

const Shift = (() => {
  const ghosts = new Set();
  const clear = () => {
    ghosts.forEach(g => g.remove());
    ghosts.clear();
  };
  const align = (from, to) => {
    if (!doc.getAnimations) return;
    const a = [from, ...from.querySelectorAll('*')];
    const b = [to, ...to.querySelectorAll('*')];
    if (a.length !== b.length) return;
    const ia = new Map(a.map((n, i) => [n, i]));
    const ib = new Map(b.map((n, i) => [n, i]));
    const key = (an, map) => {
      const e = an.effect;
      const t = e && e.target;
      return t && map.has(t) ? `${map.get(t)}|${e.pseudoElement || ''}|${an.animationName}` : null;
    };
    const live = new Map();
    const copies = [];
    doc.getAnimations().forEach(an => {
      if (an.animationName === undefined) return;
      const ka = key(an, ia);
      if (ka) live.set(ka, an);
      const kb = key(an, ib);
      if (kb) copies.push([kb, an]);
    });
    copies.forEach(([k, an]) => {
      const src = live.get(k);
      if (!src) return;
      if (src.startTime !== null) an.startTime = src.startTime;
      else if (src.currentTime !== null) an.currentTime = src.currentTime;
    });
  };
  const snap = () => {
    if (state.scene !== 'room') return;
    const g = room.cloneNode(true);
    g.removeAttribute('id');
    $$('[id]', g).forEach(n => n.removeAttribute('id'));
    g.classList.add('ghost');
    g.setAttribute('aria-hidden', 'true');
    room.after(g);
    ghosts.add(g);
    void g.offsetWidth;
    align(room, g);
    $$('.hud', g).forEach(n => n.remove());
    g.classList.add('fading');
    setTimeout(() => {
      g.remove();
      ghosts.delete(g);
    }, 2900);
  };
  return { snap, clear };
})();

const Fire = (() => {
  const logs = $$('.log');
  const zone = $('.fire-zone');
  const fireBox = $('.fire');
  const levelWarm = [0, 0.55, 1];
  const levelTemp = [0, 0.45, 1];
  let drag = null;
  let frame = 0;

  const center = el => {
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  };
  const baseRot = el => parseFloat(el.style.getPropertyValue('--r')) || 0;

  const isPickable = log => {
    if (log.classList.contains('gone') || log.dataset.busy) return false;
    return !logs.some(o => o !== log && !o.classList.contains('gone') && o.dataset.col === log.dataset.col && Number(o.dataset.row) > Number(log.dataset.row));
  };

  const over = el => {
    const c = center(el);
    const r = zone.getBoundingClientRect();
    const pad = 14;
    return c.x > r.left - pad && c.x < r.right + pad && c.y > r.top - pad && c.y < r.bottom + pad;
  };

  const proximity = el => {
    const c = center(el);
    const z = center(zone);
    const zr = zone.getBoundingClientRect();
    const reach = Math.max(zr.width, zr.height) * 1.1;
    return clamp(1 - Math.hypot(c.x - z.x, c.y - z.y) / reach, 0, 1);
  };

  const paint = () => {
    frame = 0;
    if (!drag) return;
    drag.el.style.transform = `translate3d(${drag.x}px,${drag.y}px,0) rotate(${drag.base + drag.tilt}deg) scale(1.12)`;
    if (state.level < 2) room.style.setProperty('--fire-hint', proximity(drag.el).toFixed(3));
  };
  const schedule = () => { if (!frame) frame = requestAnimationFrame(paint); };

  const setLevel = () => {
    Shift.snap();
    const lvl = state.logsIn;
    state.level = lvl;
    room.dataset.level = String(lvl);
    landing.dataset.smoke = lvl > 0 ? 'on' : 'off';
    room.style.setProperty('--warm', String(levelWarm[lvl]));
    Temp.to(lerp(cfg.tempStart, cfg.tempEnd, levelTemp[lvl]), 2600);
    const burning = $$('.fire-log')[lvl - 1];
    if (burning) burning.classList.add('in');
    syncWind();
    if (lvl === 1 && cfg.firstLog) Dialog.say([cfg.firstLog], { hold: 3400 });
    if (lvl === 2 && cfg.secondLog) Dialog.say([cfg.secondLog], { hold: 4200 });
    if (lvl >= 2) Music.start();
  };

  const sendHome = el => {
    el.dataset.busy = '1';
    el.classList.add('returning');
    el.style.transform = '';
    setTimeout(() => {
      el.classList.remove('returning');
      delete el.dataset.busy;
      Sound.thud(0.5);
    }, 600);
  };

  const feed = (el, x, y, rot) => {
    el.dataset.busy = '1';
    const a = center(el);
    const b = center(fireBox);
    const slot = state.logsIn;
    el.classList.add('feeding');
    el.style.transform = `translate3d(${x + (b.x - a.x)}px,${y + (b.y - a.y) + 6}px,0) rotate(${rot + (slot ? 10 : -10)}deg) scale(.55)`;
    Sound.whoomp();
    setTimeout(() => {
      el.classList.remove('feeding');
      el.classList.add('gone');
      delete el.dataset.busy;
      state.logsIn += 1;
      setLevel();
    }, 480);
  };

  const showSweet = () => {
    if (!cfg.sweet.length) return;
    const msg = cfg.sweet[state.sweetIndex % cfg.sweet.length];
    state.sweetIndex += 1;
    Dialog.say([msg], { hold: 3400 });
  };

  const refuse = el => {
    el.dataset.busy = '1';
    el.classList.add('wobbling');
    Sound.tap();
    showSweet();
    setTimeout(() => {
      el.classList.remove('wobbling');
      sendHome(el);
    }, 520);
  };

  const down = e => {
    const log = e.currentTarget;
    if (drag || !isPickable(log)) return;
    e.preventDefault();
    try { log.setPointerCapture(e.pointerId); } catch (_) {}
    log.classList.remove('returning');
    log.classList.add('dragging');
    drag = { el: log, id: e.pointerId, sx: e.clientX, sy: e.clientY, x: 0, y: -14, base: baseRot(log), tilt: -9, lastX: e.clientX, lastT: performance.now() };
    state.intro = false;
    Dialog.hide();
    Sound.tap();
    schedule();
  };

  const move = e => {
    if (!drag || e.pointerId !== drag.id) return;
    const now = performance.now();
    const vx = (e.clientX - drag.lastX) / Math.max(1, now - drag.lastT);
    drag.lastX = e.clientX;
    drag.lastT = now;
    drag.x = e.clientX - drag.sx;
    drag.y = e.clientY - drag.sy - 14;
    const target = -9 + clamp(vx * 22, -14, 14);
    drag.tilt += (target - drag.tilt) * 0.3;
    schedule();
  };

  const up = e => {
    if (!drag || e.pointerId !== drag.id) return;
    if (frame) { cancelAnimationFrame(frame); paint(); }
    const d = drag;
    drag = null;
    d.el.classList.remove('dragging');
    room.style.setProperty('--fire-hint', '0');
    if (!over(d.el)) return sendHome(d.el);
    if (state.logsIn < 2) return feed(d.el, d.x, d.y, d.base + d.tilt);
    refuse(d.el);
  };

  logs.forEach(l => {
    l.addEventListener('pointerdown', down);
    l.addEventListener('pointermove', move);
    l.addEventListener('pointerup', up);
    l.addEventListener('pointercancel', up);
  });
})();

const createSlider = (viewport, track, onChange) => {
  let index = 0;
  let down = false;
  let id = null;
  let startX = 0;
  let dx = 0;
  let t0 = 0;
  let width = 1;
  const count = () => track.children.length;
  const place = animate => {
    track.style.transition = animate ? 'transform .42s cubic-bezier(.22,.9,.28,1)' : 'none';
    track.style.transform = `translate3d(${-index * 100}%,0,0)`;
  };
  const go = (i, animate = true) => {
    index = clamp(i, 0, Math.max(0, count() - 1));
    place(animate);
    if (onChange) onChange(index);
  };
  viewport.addEventListener('pointerdown', e => {
    if (e.target.closest('button')) return;
    down = true;
    id = e.pointerId;
    startX = e.clientX;
    dx = 0;
    t0 = performance.now();
    width = viewport.clientWidth || 1;
    try { viewport.setPointerCapture(id); } catch (_) {}
    track.style.transition = 'none';
  });
  viewport.addEventListener('pointermove', e => {
    if (!down || e.pointerId !== id) return;
    dx = e.clientX - startX;
    let o = dx;
    if ((index === 0 && dx > 0) || (index === count() - 1 && dx < 0)) o = dx * 0.3;
    track.style.transform = `translate3d(calc(${-index * 100}% + ${o}px),0,0)`;
  });
  const end = e => {
    if (!down || e.pointerId !== id) return;
    down = false;
    const v = dx / Math.max(1, performance.now() - t0);
    let next = index;
    if (Math.abs(dx) > width * 0.2 || Math.abs(v) > 0.5) next += dx < 0 ? 1 : -1;
    go(next, true);
  };
  viewport.addEventListener('pointerup', end);
  viewport.addEventListener('pointercancel', end);
  return { go, next: () => go(index + 1), prev: () => go(index - 1), get index() { return index; } };
};

const hueFor = i => (i * 47 + 18) % 360;
const appendImage = (parent, src) => {
  const img = new Image();
  img.alt = '';
  img.decoding = 'async';
  img.draggable = false;
  img.addEventListener('error', () => img.remove());
  img.src = src;
  parent.appendChild(img);
};
const fallbackNode = i => {
  const s = doc.createElement('span');
  s.className = 'photo-fallback';
  s.style.setProperty('--h', hueFor(i));
  return s;
};

const Music = (() => {
  const audio = new Audio();
  audio.preload = 'metadata';
  const card = $('#music-card');
  const img = $('#music-cover-img');
  const title = $('#music-title');
  const artist = $('#music-artist');
  const fill = $('#seek-fill');
  const thumb = $('#seek-thumb');
  const now = $('#time-now');
  const total = $('#time-total');
  const seek = $('#music-seek');
  const queue = $('#music-queue');
  const volRow = $('#music-volume');
  const volSeek = $('#music-vol');
  const volFill = $('#vol-fill');
  const volThumb = $('#vol-thumb');
  const btnMute = $('#btn-mute');
  const songs = cfg.songs;
  let index = 0;
  let seeking = false;
  let started = false;
  const startVol = Number.isFinite(cfg.volume) ? clamp(cfg.volume / 100, 0, 1) : 0.7;
  let vol = startVol;
  let lastVol = startVol || 0.7;
  let gain = null;
  let routed = false;
  const fixedVolume = (() => {
    const t = new Audio();
    t.volume = 0.5;
    return t.volume !== 0.5;
  })();

  const applyVolume = () => {
    const lvl = vol * vol;
    if (gain) gain.gain.value = lvl;
    else if (!fixedVolume) audio.volume = lvl;
    const pct = Math.round(vol * 100);
    volFill.style.width = `${pct}%`;
    volThumb.style.left = `${pct}%`;
    volRow.dataset.level = vol === 0 ? 'mute' : vol < 0.5 ? 'low' : 'high';
    volSeek.setAttribute('aria-valuenow', String(pct));
    btnMute.setAttribute('aria-label', vol === 0 ? 'Bunyikan' : 'Bisukan');
  };
  const setVol = v => {
    vol = clamp(v, 0, 1);
    if (vol > 0) lastVol = vol;
    applyVolume();
  };
  const route = () => {
    if (!fixedVolume || routed) return;
    routed = true;
    gain = Sound.route(audio);
    applyVolume();
  };

  const fmt = s => {
    if (!isFinite(s)) return '0:00';
    const m = Math.floor(s / 60);
    const r = Math.floor(s % 60);
    return `${m}:${String(r).padStart(2, '0')}`;
  };

  const paintRatio = r => {
    fill.style.width = `${r * 100}%`;
    thumb.style.left = `${r * 100}%`;
    if (isFinite(audio.duration)) now.textContent = fmt(r * audio.duration);
  };

  const mark = () => $$('i', queue).forEach((d, i) => d.classList.toggle('on', i === index));

  const load = (i, autoplay) => {
    if (!songs.length) return;
    route();
    index = (i + songs.length) % songs.length;
    const s = songs[index];
    card.style.setProperty('--ca', s.colorA || '#8f3b3f');
    card.style.setProperty('--cb', s.colorB || '#d9a45b');
    title.textContent = s.title || '';
    artist.textContent = s.artist || '';
    img.hidden = true;
    if (s.cover) {
      img.onload = () => { img.hidden = false; };
      img.onerror = () => { img.hidden = true; };
      img.src = s.cover;
    }
    audio.src = s.src;
    now.textContent = '0:00';
    total.textContent = '0:00';
    paintRatio(0);
    mark();
    if (autoplay) audio.play().catch(() => {});
  };

  const toggle = () => {
    route();
    if (!audio.src) load(index, true);
    else if (audio.paused) audio.play().catch(() => {});
    else audio.pause();
  };

  audio.addEventListener('play', () => { card.dataset.playing = 'true'; });
  audio.addEventListener('pause', () => { card.dataset.playing = 'false'; });
  audio.addEventListener('loadedmetadata', () => { total.textContent = fmt(audio.duration); });
  audio.addEventListener('timeupdate', () => {
    if (seeking || !isFinite(audio.duration) || !audio.duration) return;
    paintRatio(audio.currentTime / audio.duration);
    now.textContent = fmt(audio.currentTime);
  });
  audio.addEventListener('ended', () => load(index + 1, true));

  const ratioFrom = e => {
    const r = seek.getBoundingClientRect();
    return clamp((e.clientX - r.left) / r.width, 0, 1);
  };
  seek.addEventListener('pointerdown', e => {
    seeking = true;
    try { seek.setPointerCapture(e.pointerId); } catch (_) {}
    paintRatio(ratioFrom(e));
  });
  seek.addEventListener('pointermove', e => { if (seeking) paintRatio(ratioFrom(e)); });
  const endSeek = e => {
    if (!seeking) return;
    seeking = false;
    if (isFinite(audio.duration)) audio.currentTime = ratioFrom(e) * audio.duration;
  };
  seek.addEventListener('pointerup', endSeek);
  seek.addEventListener('pointercancel', endSeek);

  const volFrom = e => {
    const r = volSeek.getBoundingClientRect();
    return clamp((e.clientX - r.left) / r.width, 0, 1);
  };
  let volDrag = false;
  volSeek.addEventListener('pointerdown', e => {
    volDrag = true;
    try { volSeek.setPointerCapture(e.pointerId); } catch (_) {}
    setVol(volFrom(e));
  });
  volSeek.addEventListener('pointermove', e => { if (volDrag) setVol(volFrom(e)); });
  const endVol = () => { volDrag = false; };
  volSeek.addEventListener('pointerup', endVol);
  volSeek.addEventListener('pointercancel', endVol);
  btnMute.addEventListener('click', () => {
    Sound.tap();
    setVol(vol > 0 ? 0 : lastVol);
  });
  applyVolume();

  $('#btn-play').addEventListener('click', () => { Sound.tap(); toggle(); });
  $('#btn-next').addEventListener('click', () => { Sound.tap(); load(index + 1, !audio.paused || !started); });
  $('#btn-prev').addEventListener('click', () => {
    Sound.tap();
    if (audio.currentTime > 3) audio.currentTime = 0;
    else load(index - 1, !audio.paused || !started);
  });

  songs.forEach(() => queue.appendChild(doc.createElement('i')));
  card.dataset.playing = 'false';
  if (songs.length) {
    const s = songs[0];
    card.style.setProperty('--ca', s.colorA || '#8f3b3f');
    card.style.setProperty('--cb', s.colorB || '#d9a45b');
    title.textContent = s.title || '';
    artist.textContent = s.artist || '';
    mark();
  }

  return {
    start() {
      if (!started) {
        started = true;
        load(0, true);
      }
    },
    onOpen() {
      this.start();
    }
  };
})();

const Doll = (() => {
  const card = $('#doll-card');
  const paper = $('#doll-paper');
  const title = $('#doll-title');
  const text = $('#doll-text');
  const envelope = $('#doll-envelope');
  title.textContent = cfg.letter.title;
  $('#doll-label').textContent = cfg.letter.label;
  cfg.letter.paragraphs.forEach(t => {
    const p = doc.createElement('p');
    p.textContent = t;
    text.appendChild(p);
  });
  const open = () => {
    if (card.dataset.open === 'true') return;
    card.dataset.open = 'true';
    paper.scrollTop = 0;
    Sound.pop();
    Sound.chime();
  };
  const fold = () => {
    if (card.dataset.open !== 'true') return;
    card.dataset.open = 'false';
    Sound.tap();
  };
  envelope.addEventListener('click', open);
  envelope.addEventListener('keydown', e => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      open();
    }
  });
  $('#doll-paper-close').addEventListener('click', fold);
  return {
    reset() {
      card.dataset.open = 'false';
      paper.scrollTop = 0;
    }
  };
})();

const Gallery = (() => {
  const grid = $('#gallery-grid');
  const viewer = $('#gallery-viewer');
  const track = $('#gallery-track');
  const scroller = $('.gallery-scroll');
  const slider = createSlider(viewer, track);
  const close = () => viewer.classList.remove('open');
  const open = i => {
    viewer.classList.add('open');
    slider.go(i, false);
    Sound.tap();
  };
  cfg.gallery.forEach((p, i) => {
    const cell = doc.createElement('button');
    cell.type = 'button';
    cell.className = 'gallery-cell';
    cell.appendChild(fallbackNode(i));
    appendImage(cell, p.src);
    cell.addEventListener('click', () => open(i));
    grid.appendChild(cell);
    const slide = doc.createElement('div');
    slide.className = 'gallery-slide';
    slide.appendChild(fallbackNode(i));
    appendImage(slide, p.src);
    track.appendChild(slide);
  });
  $('#gallery-back').addEventListener('click', () => { Sound.tap(); close(); });
  return {
    hide() { close(); },
    reset() { close(); scroller.scrollTop = 0; }
  };
})();

const Notes = (() => {
  const view = $('[data-app-view="note"]');
  const list = $('#note-list');
  const title = $('#note-title');
  const date = $('#note-date');
  const text = $('#note-text');
  const body = $('.note-body');
  const open = n => {
    title.textContent = n.title;
    date.textContent = n.date;
    text.textContent = '';
    n.paragraphs.forEach(p => {
      const el = doc.createElement('p');
      el.textContent = p;
      text.appendChild(el);
    });
    body.scrollTop = 0;
    view.classList.add('detail');
    Sound.tap();
  };
  cfg.notes.forEach(n => {
    const row = doc.createElement('button');
    row.type = 'button';
    row.className = 'note-row';
    const b = doc.createElement('b');
    b.textContent = n.title;
    const span = doc.createElement('span');
    const t = doc.createElement('time');
    t.textContent = n.date;
    span.appendChild(t);
    span.appendChild(doc.createTextNode('  ' + (n.paragraphs[0] || '')));
    row.appendChild(b);
    row.appendChild(span);
    row.addEventListener('click', () => open(n));
    list.appendChild(row);
  });
  $('#note-back').addEventListener('click', () => { Sound.tap(); view.classList.remove('detail'); });
  return {
    hide() {},
    reset() { view.classList.remove('detail'); list.scrollTop = 0; }
  };
})();

const Flappy = (() => {
  const view = $('[data-app-view="flappy"]');
  const canvas = $('#flappy-canvas');
  const c = canvas.getContext('2d');
  const overlay = $('#flappy-over');
  const overScore = $('#over-score');
  const overBest = $('#over-best');
  const VW = 300;
  const GRAVITY = 1150;
  const FLAP = -355;
  const SPEED = 96;
  const GAP = 160;
  const PW = 48;
  const SPACING = 176;
  const GROUND = 70;
  const BX = 84;
  const BR = 12;

  let VH = 640;
  let groundY = VH - GROUND;
  let scale = 1;
  let dpr = 1;
  let mode = 'ready';
  let bird = { y: 280, vy: 0 };
  let pipes = [];
  let score = 0;
  let best = 0;
  let time = 0;
  let offset = 0;
  let deadAt = 0;
  let raf = 0;
  let last = 0;
  let skyGrad = null;
  let running = false;
  const flakes = Array.from({ length: 30 }, () => ({ x: Math.random() * VW, y: Math.random() * 640, r: 0.8 + Math.random() * 1.8, v: 14 + Math.random() * 26 }));
  const stars = Array.from({ length: 26 }, () => ({ x: Math.random() * VW, y: Math.random() * 360, r: 0.6 + Math.random() * 1.1 }));

  try { best = Number(localStorage.getItem('flappy-best')) || 0; } catch (_) {}

  const resize = () => {
    const w = view.clientWidth || 300;
    const h = view.clientHeight || 640;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    scale = w / VW;
    VH = h / scale;
    groundY = VH - GROUND;
    skyGrad = c.createLinearGradient(0, 0, 0, groundY);
    skyGrad.addColorStop(0, '#1f2f4d');
    skyGrad.addColorStop(0.6, '#4a5f86');
    skyGrad.addColorStop(1, '#a9a6bd');
  };

  const reset = () => {
    mode = 'ready';
    bird = { y: VH * 0.45, vy: 0 };
    pipes = [];
    score = 0;
    overlay.classList.remove('show');
  };

  const spawn = x => {
    const min = 120 + GAP / 2;
    const max = groundY - 70 - GAP / 2;
    pipes.push({ x, gapY: min + Math.random() * Math.max(10, max - min), passed: false });
  };

  const die = () => {
    if (mode === 'dead') return;
    mode = 'dead';
    deadAt = performance.now();
    Sound.thud(0.8);
    if (score > best) {
      best = score;
      try { localStorage.setItem('flappy-best', String(best)); } catch (_) {}
    }
    overScore.textContent = String(score);
    overBest.textContent = String(best);
    setTimeout(() => { if (mode === 'dead') overlay.classList.add('show'); }, 650);
  };

  const input = () => {
    if (mode === 'ready') {
      mode = 'play';
      bird.vy = FLAP;
      spawn(VW + 40);
      Sound.flap();
    } else if (mode === 'play') {
      bird.vy = FLAP;
      Sound.flap();
    } else if (mode === 'dead' && performance.now() - deadAt > 700) {
      reset();
    }
  };

  const update = dt => {
    time += dt;
    flakes.forEach(f => {
      f.y += f.v * dt;
      f.x += Math.sin(time + f.r * 4) * 6 * dt;
      if (f.y > VH) { f.y = -4; f.x = Math.random() * VW; }
    });
    if (mode === 'ready') {
      bird.y = VH * 0.45 + Math.sin(time * 4) * 6;
      offset += SPEED * 0.5 * dt;
      return;
    }
    if (mode === 'play') {
      offset += SPEED * dt;
      bird.vy += GRAVITY * dt;
      bird.y += bird.vy * dt;
      if (bird.y - BR < 0) { bird.y = BR; bird.vy = 0; }
      pipes.forEach(p => { p.x -= SPEED * dt; });
      if (pipes.length && pipes[0].x < -PW - 10) pipes.shift();
      const lastPipe = pipes[pipes.length - 1];
      if (!lastPipe || lastPipe.x < VW - SPACING) spawn(VW + 10);
      pipes.forEach(p => {
        if (!p.passed && p.x + PW < BX - BR) {
          p.passed = true;
          score += 1;
          Sound.tick();
        }
        if (BX + BR - 3 > p.x && BX - BR + 3 < p.x + PW) {
          if (bird.y - BR + 3 < p.gapY - GAP / 2 || bird.y + BR - 3 > p.gapY + GAP / 2) die();
        }
      });
      if (bird.y + BR > groundY) { bird.y = groundY - BR; die(); }
    } else if (mode === 'dead') {
      if (bird.y + BR < groundY) {
        bird.vy += GRAVITY * dt;
        bird.y = Math.min(groundY - BR, bird.y + bird.vy * dt);
      }
    }
  };

  const hills = (off, color, base, amp, k) => {
    c.fillStyle = color;
    c.beginPath();
    c.moveTo(0, groundY);
    for (let x = 0; x <= VW; x += 10) {
      const y = base - amp * (Math.sin((x + off) * k) * 0.6 + Math.sin((x + off) * k * 2.3 + 1) * 0.4);
      c.lineTo(x, y);
    }
    c.lineTo(VW, groundY);
    c.closePath();
    c.fill();
  };

  const pine = (x, y, h, color) => {
    c.fillStyle = color;
    c.beginPath();
    c.moveTo(x, y - h);
    c.lineTo(x + h * 0.22, y - h * 0.5);
    c.lineTo(x + h * 0.12, y - h * 0.5);
    c.lineTo(x + h * 0.32, y - h * 0.12);
    c.lineTo(x - h * 0.32, y - h * 0.12);
    c.lineTo(x - h * 0.12, y - h * 0.5);
    c.lineTo(x - h * 0.22, y - h * 0.5);
    c.closePath();
    c.fill();
    c.fillRect(x - h * 0.04, y - h * 0.12, h * 0.08, h * 0.12);
  };

  const pipeBody = (x, y, h) => {
    c.save();
    c.beginPath();
    c.rect(x, y, PW, h);
    c.clip();
    c.fillStyle = '#f4eee2';
    c.fillRect(x, y, PW, h);
    c.strokeStyle = '#a33a42';
    c.lineWidth = 9;
    for (let i = -PW; i < h + PW; i += 22) {
      c.beginPath();
      c.moveTo(x - 4, y + i + PW * 0.5);
      c.lineTo(x + PW + 4, y + i - PW * 0.5);
      c.stroke();
    }
    c.fillStyle = 'rgba(0,0,0,.09)';
    c.fillRect(x + PW * 0.72, y, PW * 0.28, h);
    c.restore();
  };

  const drawPipe = p => {
    const topH = p.gapY - GAP / 2;
    const botY = p.gapY + GAP / 2;
    pipeBody(p.x, 0, topH);
    pipeBody(p.x, botY, groundY - botY);
    c.fillStyle = '#8a2f38';
    c.fillRect(p.x - 4, topH - 18, PW + 8, 18);
    c.fillRect(p.x - 4, botY, PW + 8, 18);
    c.fillStyle = 'rgba(255,255,255,.22)';
    c.fillRect(p.x - 4, topH - 18, PW + 8, 4);
    c.fillRect(p.x - 4, botY, PW + 8, 4);
    c.fillStyle = '#eef4fa';
    c.beginPath();
    c.ellipse(p.x + PW / 2, botY - 1, PW / 2 + 6, 6, 0, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#cfe0ee';
    for (let i = 0; i < 3; i++) {
      const ix = p.x + 4 + i * 16;
      c.beginPath();
      c.moveTo(ix, topH);
      c.lineTo(ix + 5, topH);
      c.lineTo(ix + 2.5, topH + 10 + (i % 2) * 5);
      c.closePath();
      c.fill();
    }
  };

  const drawBird = () => {
    const rot = mode === 'ready' ? 0 : clamp(bird.vy / 520, -0.45, 1.2);
    const wing = Math.sin(time * (mode === 'play' ? 22 : 8)) * 0.6;
    c.save();
    c.translate(BX, bird.y);
    c.rotate(rot);
    c.scale(1.12, 1.12);
    c.fillStyle = '#e8963f';
    c.beginPath();
    c.ellipse(-3, 12.5, 4.2, 2.4, 0, 0, Math.PI * 2);
    c.ellipse(5, 12.5, 4.2, 2.4, 0, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#2f3b52';
    c.beginPath();
    c.ellipse(0, 0, 11, 13, 0, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#f3ece0';
    c.beginPath();
    c.ellipse(2.5, 3, 7, 9, 0, 0, Math.PI * 2);
    c.fill();
    c.save();
    c.translate(-7, -1);
    c.rotate(wing);
    c.fillStyle = '#242e43';
    c.beginPath();
    c.ellipse(0, 5, 3.6, 8, 0.2, 0, Math.PI * 2);
    c.fill();
    c.restore();
    c.fillStyle = '#a33a42';
    c.beginPath();
    c.ellipse(1, -8.5, 11, 2.8, 0, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#fff';
    c.beginPath();
    c.arc(5, -3.5, 3.2, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#1c2231';
    c.beginPath();
    c.arc(6, -3.5, 1.5, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#e8963f';
    c.beginPath();
    c.moveTo(9, -1.2);
    c.lineTo(17, 1.2);
    c.lineTo(9, 3.6);
    c.closePath();
    c.fill();
    c.fillStyle = '#a33a42';
    c.beginPath();
    c.moveTo(-9, -9);
    c.lineTo(8, -11);
    c.lineTo(-6, -25);
    c.closePath();
    c.fill();
    c.fillStyle = '#fff';
    c.beginPath();
    c.ellipse(-0.5, -10, 10, 2.8, -0.1, 0, Math.PI * 2);
    c.fill();
    c.beginPath();
    c.arc(-6, -25, 3.2, 0, Math.PI * 2);
    c.fill();
    c.restore();
  };

  const draw = () => {
    const s = scale * dpr;
    c.setTransform(s, 0, 0, s, 0, 0);
    c.fillStyle = skyGrad;
    c.fillRect(0, 0, VW, VH);
    c.fillStyle = '#fff';
    stars.forEach(st => {
      c.globalAlpha = 0.5 + 0.4 * Math.sin(time * 2 + st.x);
      c.beginPath();
      c.arc(st.x, st.y, st.r, 0, Math.PI * 2);
      c.fill();
    });
    c.globalAlpha = 1;
    hills(offset * 0.12, '#7f93b6', groundY - 110, 26, 0.018);
    hills(offset * 0.3, '#5d7599', groundY - 60, 20, 0.026);
    for (let i = 0; i < 6; i++) {
      const x = ((i * 70 - offset * 0.3) % (VW + 70) + VW + 70) % (VW + 70) - 20;
      pine(x, groundY - 8, 44 + (i % 3) * 10, '#35496b');
    }
    pipes.forEach(drawPipe);
    c.fillStyle = '#eef3f8';
    c.fillRect(0, groundY, VW, VH - groundY);
    c.fillStyle = '#d3dfeb';
    c.fillRect(0, groundY, VW, 6);
    c.fillStyle = '#c3d2e2';
    for (let x = -((offset * 1) % 40); x < VW; x += 40) {
      c.beginPath();
      c.ellipse(x + 14, groundY + 24, 12, 3, 0, 0, Math.PI * 2);
      c.fill();
      c.beginPath();
      c.ellipse(x + 32, groundY + 44, 9, 2.4, 0, 0, Math.PI * 2);
      c.fill();
    }
    drawBird();
    c.fillStyle = 'rgba(255,255,255,.8)';
    flakes.forEach(f => {
      c.beginPath();
      c.arc(f.x, f.y, f.r, 0, Math.PI * 2);
      c.fill();
    });
    if (mode !== 'ready') {
      c.font = '800 46px -apple-system, "SF Pro Display", sans-serif';
      c.textAlign = 'center';
      c.lineWidth = 6;
      c.strokeStyle = 'rgba(20,30,50,.55)';
      c.strokeText(String(score), VW / 2, 104);
      c.fillStyle = '#fff';
      c.fillText(String(score), VW / 2, 104);
    }
  };

  const frame = now => {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.033, (now - last) / 1000 || 0.016);
    last = now;
    update(dt);
    draw();
  };

  view.addEventListener('pointerdown', e => {
    e.preventDefault();
    input();
  });
  view.addEventListener('zonetap', input);

  return {
    beforeShow() {
      resize();
      reset();
    },
    show() {
      if (running) return;
      running = true;
      last = performance.now();
      raf = requestAnimationFrame(frame);
    },
    hide() {
      running = false;
      cancelAnimationFrame(raf);
      overlay.classList.remove('show');
      mode = 'ready';
    }
  };
})();

const Phone = (() => {
  const phone = $('#phone');
  const screen = $('#phone-screen');
  const lock = $('#lock');
  const home = $('#home');
  const win = $('#app-window');
  const zone = $('#home-zone');
  const views = {};
  $$('[data-app-view]').forEach(v => { views[v.dataset.appView] = v; });
  const icons = {};
  $$('[data-app-open]').forEach(i => { icons[i.dataset.appOpen] = i; });
  const apps = { gallery: Gallery, note: Notes, flappy: Flappy };
  const theme = { gallery: 'dark', note: 'dark', flappy: 'light' };
  const boxes = {};
  let mode = 'lock';
  let current = null;
  let busy = false;
  let gest = null;

  $('#lock-time').textContent = cfg.lockTime;
  $('#widget-time').textContent = cfg.lockTime;
  $('#status-time').textContent = cfg.lockTime;
  $('#lock-date').textContent = cfg.lockDate;
  $('#widget-date').textContent = cfg.lockDate;
  $('#app-telegram').href = `https://t.me/${cfg.telegram}`;
  $('#app-telegram').addEventListener('click', () => Sound.pop());

  const setMode = m => {
    mode = m;
    phone.dataset.state = m;
    phone.dataset.status = m === 'app' && current ? theme[current] : 'light';
  };

  const art = id => icons[id].querySelector('.app-icon-art');
  const boxFor = id => {
    const sr = screen.getBoundingClientRect();
    const ir = art(id).getBoundingClientRect();
    const k = sr.width / screen.offsetWidth || 1;
    const t = (ir.top - sr.top) / k;
    const l = (ir.left - sr.left) / k;
    const r = screen.offsetWidth - (ir.right - sr.left) / k;
    const b = screen.offsetHeight - (ir.bottom - sr.top) / k;
    const rad = parseFloat(getComputedStyle(art(id)).borderTopLeftRadius) || 14;
    return `inset(${t}px ${r}px ${b}px ${l}px round ${rad}px)`;
  };

  const open = id => {
    if (busy || mode !== 'home' || !views[id]) return;
    busy = true;
    current = id;
    boxes[id] = boxFor(id);
    Object.keys(views).forEach(k => views[k].classList.toggle('active', k === id));
    win.dataset.app = id;
    win.style.transition = 'none';
    win.style.transform = 'none';
    win.style.clipPath = boxes[id];
    win.classList.remove('content', 'closing');
    win.classList.add('shown');
    void win.offsetWidth;
    win.style.transition = 'clip-path .5s cubic-bezier(.22,.9,.28,1)';
    win.style.clipPath = 'inset(0px 0px 0px 0px round 0px)';
    win.classList.add('content');
    setMode('app');
    Sound.pop();
    if (apps[id].beforeShow) apps[id].beforeShow();
    setTimeout(() => {
      busy = false;
      if (apps[id].show) apps[id].show();
    }, 520);
  };

  const close = () => {
    if (mode !== 'app' || !current) return;
    busy = true;
    const id = current;
    win.classList.add('closing');
    win.classList.remove('content');
    win.style.transition = 'clip-path .46s cubic-bezier(.3,.8,.3,1), transform .46s cubic-bezier(.3,.8,.3,1)';
    win.style.transform = 'none';
    win.style.clipPath = boxes[id] || boxFor(id);
    current = null;
    setMode('home');
    if (apps[id].hide) apps[id].hide();
    Sound.tap();
    setTimeout(() => {
      win.classList.remove('shown', 'closing');
      win.style.cssText = '';
      views[id].classList.remove('active');
      busy = false;
    }, 480);
  };

  Object.keys(icons).forEach(id => icons[id].addEventListener('click', () => open(id)));

  const paintGesture = () => {
    if (!gest) return;
    const h = screen.offsetHeight;
    if (mode === 'lock') {
      const p = clamp(gest.dy / (h * 0.6), 0, 1);
      lock.style.transform = `translate3d(0,${-gest.dy}px,0)`;
      lock.style.opacity = String(1 - p * 0.9);
      home.style.opacity = String(0.2 + p * 0.8);
      home.style.transform = `scale(${1.08 - 0.08 * p})`;
    } else if (mode === 'app') {
      const p = clamp(gest.dy / (h * 0.5), 0, 1);
      win.style.transform = `translate3d(0,${-gest.dy * 0.35}px,0) scale(${1 - p * 0.3})`;
      win.style.clipPath = `inset(0px round ${p * 44}px)`;
    }
  };

  zone.addEventListener('pointerdown', e => {
    if (busy || mode === 'home') return;
    try { zone.setPointerCapture(e.pointerId); } catch (_) {}
    gest = {
      id: e.pointerId,
      sy: e.clientY,
      dy: 0,
      lastY: e.clientY,
      lastT: performance.now(),
      v: 0,
      moved: false,
      k: screen.getBoundingClientRect().width / screen.offsetWidth || 1
    };
    lock.style.transition = 'none';
    home.style.transition = 'none';
    win.style.transition = 'none';
  });

  zone.addEventListener('pointermove', e => {
    if (!gest || e.pointerId !== gest.id) return;
    const now = performance.now();
    gest.dy = Math.max(0, (gest.sy - e.clientY) / gest.k);
    const inst = (gest.lastY - e.clientY) / gest.k / Math.max(1, now - gest.lastT);
    gest.v = gest.v * 0.6 + inst * 0.4;
    gest.lastY = e.clientY;
    gest.lastT = now;
    if (gest.dy > 4) gest.moved = true;
    paintGesture();
  });

  const endGesture = e => {
    if (!gest || e.pointerId !== gest.id) return;
    const g = gest;
    gest = null;
    const h = screen.offsetHeight;
    lock.style.transition = '';
    home.style.transition = '';
    if (mode === 'lock') {
      lock.style.transform = '';
      lock.style.opacity = '';
      home.style.opacity = '';
      home.style.transform = '';
      if (g.moved && (g.dy > h * 0.22 || g.v > 0.55)) {
        setMode('home');
        Sound.pop();
      }
    } else if (mode === 'app') {
      if (!g.moved) {
        win.style.transition = '';
        if (current === 'flappy') views.flappy.dispatchEvent(new CustomEvent('zonetap'));
        return;
      }
      if (g.dy > h * 0.18 || g.v > 0.55) {
        close();
      } else {
        win.style.transition = 'clip-path .35s ease, transform .35s cubic-bezier(.22,.9,.28,1)';
        win.style.transform = 'none';
        win.style.clipPath = 'inset(0px 0px 0px 0px round 0px)';
      }
    }
  };
  zone.addEventListener('pointerup', endGesture);
  zone.addEventListener('pointercancel', endGesture);

  const reset = () => {
    busy = false;
    current = null;
    gest = null;
    win.classList.remove('shown', 'content', 'closing');
    win.style.cssText = '';
    Object.keys(views).forEach(k => views[k].classList.remove('active'));
    lock.style.cssText = '';
    home.style.cssText = '';
    setMode('lock');
    Gallery.reset();
    Notes.reset();
    Flappy.hide();
  };

  return { reset };
})();

const Overlay = (() => {
  const layer = $('#overlay');
  const popups = { music: $('#popup-music'), doll: $('#popup-doll'), phone: $('#popup-phone') };
  const hooks = {
    music: { onOpen: () => Music.onOpen() },
    doll: {
      onClose: () => { setTimeout(Doll.reset, 500); }
    },
    phone: {
      onOpen: () => { Phone.reset(); },
      onClose: () => { setTimeout(Phone.reset, 500); }
    }
  };
  let current = null;
  let activeGift = null;
  let downOnBackdrop = false;

  const isBackdrop = t => t === layer || t.classList.contains('overlay-backdrop');

  const open = (name, gift) => {
    if (current) return;
    Dialog.hide();
    current = name;
    activeGift = gift;
    const r = gift.getBoundingClientRect();
    const el = popups[name];
    el.style.setProperty('--ox', `${r.left + r.width / 2}px`);
    el.style.setProperty('--oy', `${r.top + r.height / 2}px`);
    layer.classList.add('open');
    root.classList.add('ov');
    requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add('show')));
    if (hooks[name].onOpen) hooks[name].onOpen();
  };

  const close = () => {
    if (!current) return;
    const name = current;
    current = null;
    popups[name].classList.remove('show');
    layer.classList.remove('open');
    root.classList.remove('ov');
    if (hooks[name].onClose) hooks[name].onClose();
    if (activeGift) {
      const g = activeGift;
      activeGift = null;
      setTimeout(() => g.classList.remove('opening'), 250);
    }
  };
  $$('.popup-close', layer).forEach(b => b.addEventListener('click', () => {
    Sound.tap();
    close();
  }));
  const canDismiss = e => {
    if (current !== 'phone') return true;
    const r = $('#phone').getBoundingClientRect();
    return e.clientY >= r.top && e.clientY <= r.bottom && (e.clientX < r.left || e.clientX > r.right);
  };
  layer.addEventListener('pointerdown', e => { downOnBackdrop = isBackdrop(e.target) && canDismiss(e); });
  layer.addEventListener('pointerup', e => {
    if (downOnBackdrop && isBackdrop(e.target) && canDismiss(e)) close();
    downOnBackdrop = false;
  });

  return { open, close };
})();

const openedGifts = new Set();
const phoneGift = $('.gift-open[data-gift="phone"]');
const phoneReady = () => openedGifts.has('music') && openedGifts.has('doll');
const syncPhoneLock = () => phoneGift.classList.toggle('locked', !phoneReady());
syncPhoneLock();

$$('.gift-open').forEach(g => {
  g.addEventListener('click', () => {
    if (state.level < 2 || g.classList.contains('opening')) return;
    const name = g.dataset.gift;
    if (name === 'phone' && !phoneReady()) {
      Sound.tap();
      Dialog.say([cfg.lastGift], { hold: 2800 });
      g.classList.remove('nope');
      void g.offsetWidth;
      g.classList.add('nope');
      setTimeout(() => g.classList.remove('nope'), 450);
      return;
    }
    openedGifts.add(name);
    syncPhoneLock();
    g.classList.add('opening');
    Sound.pop();
    Sound.chime();
    setTimeout(() => Overlay.open(name, g), 700);
  });
});

const Opening = (() => {
  const needSecond = !!cfg.opening[1];
  let firstDone = !cfg.opening[0];
  let secondDone = !needSecond;
  let secondShown = false;
  let dropped = false;

  const showSecond = () => {
    if (secondShown || !needSecond) return;
    secondShown = true;
    firstDone = true;
    Dialog.say([cfg.opening[1]], { hold: 0, onEnd: () => { secondDone = true; } });
  };

  return {
    ready: () => firstDone && secondDone,
    start() {
      if (state.scene !== 'landing' || !cfg.opening[0]) return;
      Dialog.say([cfg.opening[0]], {
        hold: 0,
        onEnd: () => {
          firstDone = true;
          if (dropped) showSecond();
        }
      });
    },
    drop() {
      if (dropped) return;
      dropped = true;
      if (root.classList.contains('wide') || firstDone) showSecond();
    }
  };
})();

$('.door-hit').addEventListener('click', () => {
  if (!Opening.ready()) {
    if (Dialog.advance()) Sound.tap();
    return;
  }
  Sound.tap();
  setScene('room');
});
landing.addEventListener('click', e => {
  if (e.target.closest('.door-hit')) return;
  if (Dialog.advance()) Sound.tap();
});
room.addEventListener('click', e => {
  if (e.target.closest('.gift-open, .log, .hud-exit, #btn-exit')) return;
  if (Dialog.advance()) Sound.tap();
});
$('#btn-exit').addEventListener('click', () => {
  Sound.tap();
  setScene('landing');
});

const Santa = (() => {
  const el = $('#santa');
  let anim = null;
  let beat = 0;
  let timer = 0;
  let dustBeat = 0;
  let dropped = false;
  const dust = $('#santa-dust');
  const NS = 'http://www.w3.org/2000/svg';

  const drop = (cx, cy) => {
    if (!dust || dust.childElementCount > 12) return;
    const g = doc.createElementNS(NS, 'g');
    const size = 6 + Math.random() * 9;
    const u = doc.createElementNS(NS, 'use');
    u.setAttribute('href', '#decor-sparkle');
    u.setAttribute('x', String(-size / 2));
    u.setAttribute('y', String(-size / 2));
    u.setAttribute('width', size.toFixed(1));
    u.setAttribute('height', size.toFixed(1));
    g.style.color = Math.random() < 0.3 ? '#fff6cf' : '#f0d48a';
    g.style.pointerEvents = 'none';
    g.appendChild(u);
    dust.appendChild(g);
    const sx = cx + 16 + Math.random() * 26;
    const sy = cy;
    const tx = clamp(sx + (200 - sx) * (0.3 + Math.random() * 0.35) + (Math.random() * 30 - 15), 66, 334);
    const ty = 286 + Math.random() * 110;
    const mx = sx + (tx - sx) * 0.5 + (Math.random() * 26 - 13);
    const my = sy + (ty - sy) * 0.35;
    const dur = 1500 + Math.random() * 1300;
    const a = g.animate([
      { transform: `translate(${sx}px,${sy}px) scale(.3) rotate(0deg)`, opacity: 0 },
      { transform: `translate(${mx}px,${my}px) scale(1) rotate(90deg)`, opacity: 1, offset: 0.35 },
      { transform: `translate(${tx}px,${ty}px) scale(.85) rotate(200deg)`, opacity: 0.9, offset: 0.82 },
      { transform: `translate(${tx}px,${ty + 6}px) scale(.2) rotate(260deg)`, opacity: 0 }
    ], { duration: dur, easing: 'ease-in', fill: 'forwards' });
    a.onfinish = () => g.remove();
  };

  const plan = ms => {
    clearTimeout(timer);
    timer = setTimeout(fly, ms);
  };

  const jingleStep = (p, span) => {
    if (state.scene !== 'landing' || doc.hidden) return;
    const env = Math.min(1, p * 7, (1 - p) * 7);
    if (env <= 0) return;
    const pan = clamp(span * 2 - 1, -1, 1) * 0.8;
    const n = 2 + Math.floor(Math.random() * 3);
    for (let i = 0; i < n; i++) setTimeout(() => Sound.jingle(pan, (0.55 + Math.random() * 0.45) * env), i * 55 + Math.random() * 30);
  };

  const fly = () => {
    if (state.scene !== 'landing' || doc.hidden) return plan(3000);
    const wide = root.classList.contains('wide');
    const u = parseFloat(getComputedStyle(root).getPropertyValue('--lu')) || 1;
    const half = window.innerWidth / u / 2;
    const left = 200 - half;
    const right = 200 + half;
    const x0 = left - 170;
    const x1 = right + 80;
    const y = wide ? 158 : -30;
    const dur = clamp((x1 - x0) / 62, 10, 26) * 1000;
    el.style.visibility = 'visible';
    anim = el.animate(
      [{ transform: `translate(${x0}px,${y}px)` }, { transform: `translate(${x1}px,${y}px)` }],
      { duration: dur, easing: 'linear' }
    );
    clearInterval(beat);
    beat = setInterval(() => {
      const p = clamp((anim.currentTime || 0) / dur, 0, 1);
      const cx = x0 + (x1 - x0) * p;
      jingleStep(p, clamp((cx - left) / (right - left), 0, 1));
    }, 250);
    clearInterval(dustBeat);
    dustBeat = setInterval(() => {
      if (state.scene !== 'landing' || doc.hidden) return;
      const p = clamp((anim.currentTime || 0) / dur, 0, 1);
      const cx = x0 + (x1 - x0) * p;
      if (Math.abs(cx + 40 - 200) > 230) return;
      if (!dropped) {
        dropped = true;
        Opening.drop();
      }
      const k = 1;
      for (let i = 0; i < k; i++) drop(cx, y + 30);
    }, 240);
    anim.onfinish = () => {
      clearInterval(beat);
      clearInterval(dustBeat);
      el.style.visibility = 'hidden';
      plan(12000 + Math.random() * 10000);
    };
  };

  return { start() { plan(1500); } };
})();

buildSnow($('#snow'), 24);
buildSnow($('#splash-snow'), 14);
setClock();
syncWind();

const splash = $('#splash');
const splashBtn = $('#splash-btn');
$('#splash-title').textContent = cfg.welcomeTitle;
splashBtn.textContent = cfg.welcomeButton;
splashBtn.addEventListener('click', () => {
  if (!root.classList.contains('pre')) return;
  Sound.enable();
  Music.start();
  splash.classList.add('leaving');
  root.classList.remove('pre');
  syncWind();
  Santa.start();
  setTimeout(() => Opening.start(), 1000);
  setTimeout(() => splash.remove(), 1000);
});
})();