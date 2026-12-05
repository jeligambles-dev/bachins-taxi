// Opening film (homepage, first visit per session). <html class="has-intro"> is set in
// <head>. The film plays inside the hero while it fills the screen; then the hero
// shrinks to its usual height and the page comes in. The last frame is the hero
// photo, so after a full play the film stays as the background. Any click, key or
// scroll skips it, and it never waits long on a slow connection.
(() => {
  const root = document.documentElement;
  const v = document.querySelector('.intro-video');
  if (!v || !root.classList.contains('has-intro')) {
    root.classList.remove('has-intro');
    v?.parentNode.querySelector('.intro-ui')?.remove();
    v?.remove();
    return;
  }
  const frame = v.closest('.hero-frame');
  const bar = frame.querySelector('.intro-bar i');
  // the logo reveal: the nav's own logo image, shown big over the last second of the film
  const navLogo = document.querySelector('.site-nav .brand-logo');
  const logo = navLogo ? Object.assign(new Image(), { src: navLogo.currentSrc || navLogo.src, alt: '', className: 'intro-logo' }) : null;
  if (logo) document.body.append(logo);
  let logoOn = false;
  const showLogo = () => { if (logo && !logoOn) { logoOn = true; frame.classList.add('intro-shade'); logo.classList.add('is-on'); } };
  const tall = matchMedia('(max-aspect-ratio: 1/1)').matches;
  v.classList.toggle('is-tall', tall);
  v.src = tall ? v.dataset.tall : v.dataset.wide;
  const events = ['pointerdown', 'keydown', 'wheel', 'touchstart'];
  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    events.forEach((t) => removeEventListener(t, finish));
    try { sessionStorage.setItem('bchIntro', '1'); } catch (e) { /* private mode */ }
    const played = v.ended || (v.duration && v.currentTime >= v.duration - 0.15);
    if (played) root.classList.add('intro-kept');   // hold the last frame while the hero settles
    else { v.pause(); v.classList.add('is-hidden'); }  // skipped: fade to the hero photo
    // shrink the hero from full screen to its natural height
    const full = frame.offsetHeight;
    frame.style.minHeight = '0px';
    const natural = frame.offsetHeight;
    frame.style.minHeight = full + 'px';
    void frame.offsetHeight;
    frame.style.transition = 'min-height 1s cubic-bezier(.65,0,.35,1)';
    frame.style.minHeight = natural + 'px';
    if (logo && logoOn) {
      // glide the big logo into its place in the nav, then hand over to the real one
      const to = navLogo.getBoundingClientRect();
      const from = logo.getBoundingClientRect();
      // pin it where it is in plain pixels, then move it with a transform
      Object.assign(logo.style, { left: `${from.left}px`, top: `${from.top}px`, width: `${from.width}px`, marginLeft: '0', translate: 'none' });
      void logo.offsetWidth;
      logo.classList.add('is-flying');
      logo.style.transform = `translate(${to.left - from.left}px, ${to.top - from.top}px) scale(${to.width / from.width})`;
      setTimeout(() => { root.classList.add('intro-logo-home'); logo.remove(); }, 1000);
    } else {
      logo?.remove();
      root.classList.add('intro-logo-home');
    }
    frame.classList.remove('intro-shade');
    root.classList.add('intro-done');
    // once the hero has settled, cross-fade the film's last frame into the sharper photo
    if (played) setTimeout(() => v.classList.add('is-hidden'), 1100);
    setTimeout(() => {
      root.classList.remove('has-intro', 'intro-kept');
      frame.style.transition = '';
      frame.style.minHeight = '';
      frame.querySelector('.intro-ui')?.remove();
      v.remove();
    }, 2200);
  };
  events.forEach((t) => addEventListener(t, finish, { passive: true }));
  v.addEventListener('timeupdate', () => {
    if (!v.duration) return;
    bar.style.transform = `scaleX(${v.currentTime / v.duration})`;
    if (v.currentTime >= v.duration - 1.1) showLogo();
  });
  v.addEventListener('ended', () => { showLogo(); setTimeout(finish, 700); });
  v.addEventListener('error', finish);
  const slow = setTimeout(finish, 2500);                // not playing yet: don't make anyone wait
  v.addEventListener('playing', () => clearTimeout(slow), { once: true });
  setTimeout(finish, 8500);                             // hard cap
  const go = v.play();
  if (go && go.catch) go.catch(finish);                 // autoplay refused (e.g. iPhone Low Power Mode)
})();

// Mobile menu
const navToggle = document.querySelector('.nav-toggle');
const navLinks = document.querySelector('.nav-links');
if (navToggle && navLinks) {
  navToggle.addEventListener('click', () => {
    const open = navLinks.classList.toggle('open');
    navToggle.setAttribute('aria-expanded', String(open));
    navToggle.textContent = open ? 'Close' : 'Menu';
  });
  navLinks.querySelectorAll('a').forEach(link => link.addEventListener('click', () => {
    navLinks.classList.remove('open');
    navToggle.setAttribute('aria-expanded', 'false');
    navToggle.textContent = 'Menu';
  }));
}

// Homepage tour tabs: show one kind of tour at a time; hide tabs with no tours.
const tabs = [...document.querySelectorAll('.tour-tabs [data-kind]')];
if (tabs.length) {
  const cards = [...document.querySelectorAll('.tours-scroll .tour-card')];
  const show = (kind) => {
    tabs.forEach(t => t.setAttribute('aria-pressed', String(t.dataset.kind === kind)));
    // At most six per kind here; "See all tours" leads to the full lists.
    let n = 0;
    cards.forEach(c => { c.hidden = c.dataset.kind !== kind || ++n > 6; });
    const scroller = document.querySelector('.tours-scroll');
    if (scroller) scroller.scrollLeft = 0;
  };
  tabs.forEach(t => {
    if (!cards.some(c => c.dataset.kind === t.dataset.kind)) t.hidden = true;
    t.addEventListener('click', () => show(t.dataset.kind));
  });
  document.querySelectorAll('[data-tour-tab]').forEach(a => a.addEventListener('click', () => {
    const t = tabs.find(x => x.dataset.kind === a.dataset.tourTab && !x.hidden);
    if (t) show(t.dataset.kind);
  }));
  const first = tabs.find(t => !t.hidden);
  if (first) show(first.dataset.kind);
  if (tabs.filter(t => !t.hidden).length < 2) document.querySelector('.tour-tabs').hidden = true;
}

// ── Booking forms ──
// Contact details come from js/config.js (generated per build); tolerate it missing.
const CFG = window.BCH || {};
// Our own server saves the request and emails it (server/bookings.py).
const FORM_ENDPOINT = '/api/enquiry';
const WHATSAPP = 'https://wa.me/' + (CFG.waNumber || '') + '?text=';
const MAX_PAX = Number(CFG.maxPax) || 8;
const form = document.getElementById('contact-form');
const today = new Date().toISOString().slice(0, 10);
document.querySelectorAll('input[type="date"]').forEach(el => { el.min = today; });
// Empty date/time fields show "Add date" / "Add time" (CSS) instead of the
// browser's dd/mm/yyyy pattern; the native pickers stay.
function markEmpty(el) { el.classList.toggle('is-empty', !el.value); }
document.querySelectorAll('input[type="date"], input[type="time"]').forEach(el => {
  markEmpty(el);
  ['input', 'change', 'blur'].forEach(ev => el.addEventListener(ev, () => markEmpty(el)));
});
document.addEventListener('reset', (e) => setTimeout(() => e.target.querySelectorAll('input[type="date"], input[type="time"]').forEach(markEmpty)), true);

// Floating panels (calendar, time, dropdowns) open in the top layer as popovers,
// inside the dialog when their field is in one, so a modal can't cover or freeze them.
function show(pop, field) {
  const host = field.closest('dialog') || document.body;
  if (pop.parentElement !== host) host.appendChild(pop);
  if (pop.showPopover && !pop.matches(':popover-open')) pop.showPopover();
  pop.classList.add('is-open');
}
function hide(pop) {
  pop.classList.remove('is-open');
  setTimeout(() => {
    if (!pop.classList.contains('is-open') && pop.hidePopover && pop.matches(':popover-open')) pop.hidePopover();
  }, 220);
}

// ── Date picker ──
// Our own calendar instead of the browser's: the real <input type="date"> keeps
// the value (YYYY-MM-DD) and its validation; a click/tap or Enter/Space/Alt+↓
// opens the calendar, typing a date by hand still works.
(function () {
  const pad = (n) => String(n).padStart(2, '0');
  const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parse = (s) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ''); return m ? new Date(+m[1], m[2] - 1, +m[3]) : null; };
  const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const DOW = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];
  const fmtLong = (d) => d.toLocaleDateString('en-IE', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

  let pop = null, input = null, view = null, focusDay = null;

  function build() {
    pop = document.createElement('div');
    pop.className = 'dp';
    pop.setAttribute('role', 'dialog');
    pop.setAttribute('aria-label', 'Choose a date');
    pop.innerHTML =
      '<div class="dp-quick"></div>' +
      '<div class="dp-head"><button type="button" class="dp-nav dp-prev" aria-label="Previous month"></button>' +
      '<p class="dp-title" aria-live="polite"></p>' +
      '<button type="button" class="dp-nav dp-next" aria-label="Next month"></button></div>' +
      '<div class="dp-dow" aria-hidden="true">' + DOW.map(d => `<span>${d}</span>`).join('') + '</div>' +
      '<div class="dp-grid" role="grid"></div>';
    if (pop.showPopover) pop.setAttribute('popover', 'manual');
    document.body.appendChild(pop);
    pop.querySelector('.dp-prev').addEventListener('click', () => shift(-1));
    pop.querySelector('.dp-next').addEventListener('click', () => shift(1));
    pop.addEventListener('click', (e) => {
      const b = e.target.closest('[data-date]');
      if (b && !b.disabled) choose(parse(b.dataset.date));
    });
    pop.addEventListener('keydown', (e) => { pop.classList.remove('by-pointer'); onKey(e); });
  }

  const minDate = () => parse(input.min);
  const maxDate = () => parse(input.max);
  const allowed = (d) => { const lo = minDate(), hi = maxDate(); return !(lo && d < lo) && !(hi && d > hi); };

  function render(slide) {
    const y = view.getFullYear(), m = view.getMonth();
    const today = parse(iso(new Date()));
    const sel = parse(input.value);
    pop.querySelector('.dp-title').textContent = `${MONTHS[m]} ${y}`;
    const lo = minDate(), hi = maxDate();
    pop.querySelector('.dp-prev').disabled = !!lo && new Date(y, m, 0) < lo;
    pop.querySelector('.dp-next').disabled = !!hi && new Date(y, m + 1, 1) > hi;
    const first = new Date(y, m, 1);
    const start = addDays(first, -((first.getDay() + 6) % 7));
    const weeks = Math.ceil((((first.getDay() + 6) % 7) + new Date(y, m + 1, 0).getDate()) / 7);
    let html = '';
    for (let i = 0; i < weeks * 7; i++) {
      const d = addDays(start, i);
      if (i % 7 === 0) html += '<div class="dp-row" role="row">';
      const out = d.getMonth() !== m, ok = allowed(d), isSel = sel && +d === +sel;
      const cls = ['dp-day', out && 'is-out', +d === +today && 'is-today', isSel && 'is-sel'].filter(Boolean).join(' ');
      html += `<button type="button" role="gridcell" class="${cls}" data-date="${iso(d)}" tabindex="${+d === +focusDay ? 0 : -1}"` +
        `${ok ? '' : ' disabled'} aria-label="${fmtLong(d)}"${isSel ? ' aria-selected="true"' : ''}>${d.getDate()}</button>`;
      if (i % 7 === 6) html += '</div>';
    }
    const grid = pop.querySelector('.dp-grid');
    grid.innerHTML = html;
    if (slide) { grid.classList.remove('slide-l', 'slide-r'); void grid.offsetWidth; grid.classList.add(slide > 0 ? 'slide-l' : 'slide-r'); }
    // quick picks
    const sat = addDays(today, (6 - today.getDay() + 7) % 7);
    const quick = [['Today', today], ['Tomorrow', addDays(today, 1)], [+sat === +today ? 'Today' : 'Saturday', sat]];
    if (+sat === +today || +sat === +addDays(today, 1)) quick[2] = ['Next week', addDays(today, 7)];
    pop.querySelector('.dp-quick').innerHTML = quick.map(([t, d]) =>
      `<button type="button" class="dp-chip${sel && +d === +sel ? ' is-sel' : ''}" data-date="${iso(d)}"${allowed(d) ? '' : ' disabled'}>` +
      `<b>${t}</b><small>${d.toLocaleDateString('en-IE', { weekday: 'short', day: 'numeric', month: 'short' })}</small></button>`).join('');
  }

  function shift(n) {
    view = new Date(view.getFullYear(), view.getMonth() + n, 1);
    const last = new Date(view.getFullYear(), view.getMonth() + 1, 0).getDate();
    focusDay = new Date(view.getFullYear(), view.getMonth(), Math.min(focusDay.getDate(), last));
    if (!allowed(focusDay)) focusDay = minDate() && minDate() > focusDay ? minDate() : focusDay;
    render(n);
  }

  const fieldOf = (el) => el.closest('.field, .form-field') || el;

  function place() {
    const r = fieldOf(input).getBoundingClientRect();
    const w = pop.offsetWidth, h = pop.offsetHeight, gap = 8, vw = document.documentElement.clientWidth;
    const left = Math.min(Math.max(12, r.left), vw - w - 12);
    let top = r.bottom + gap;
    const up = top + h > innerHeight - 8 && r.top - gap - h > 8;
    if (up) top = r.top - gap - h;
    pop.classList.toggle('is-above', up);
    pop.style.left = `${left}px`;
    pop.style.top = `${top}px`;
  }

  function open(el, byKey) {
    if (!pop) build();
    pop.classList.toggle('by-pointer', !byKey);
    if (input === el && pop.classList.contains('is-open')) return;
    input = el;
    const base = parse(el.value) || minDate() || parse(iso(new Date()));
    view = new Date(base.getFullYear(), base.getMonth(), 1);
    focusDay = base;
    render();
    show(pop, el);
    place();
    el.setAttribute('aria-expanded', 'true');
    (pop.querySelector('.dp-day[tabindex="0"]') || pop.querySelector('.dp-day:not(:disabled)')).focus({ preventScroll: true });
  }

  function close(refocus) {
    if (!pop || !pop.classList.contains('is-open')) return;
    hide(pop);
    input.setAttribute('aria-expanded', 'false');
    if (refocus) input.focus({ preventScroll: true });
  }

  function choose(d) {
    if (!d || !allowed(d)) return;
    input.value = iso(d);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
    render();
    const el = input, byKey = !pop.classList.contains('by-pointer');
    setTimeout(() => {
      close(false);
      // carry on to the pickup time when it sits right next to the date
      const row = el.closest('.field-row, .step-1, form');
      const next = row && row.querySelector('input[type="time"]');
      if (next && !next.value) next.dispatchEvent(new Event('tp:open'));
      else if (byKey) el.focus({ preventScroll: true });
    }, 160);
  }

  function onKey(e) {
    if (e.key === 'Escape') { e.preventDefault(); close(true); return; }
    if (e.key === 'Tab') {
      const f = [...pop.querySelectorAll('button:not(:disabled)')].filter(b => !b.classList.contains('dp-day') || b.tabIndex === 0);
      const i = f.indexOf(document.activeElement);
      if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); }
      else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); }
      return;
    }
    if (!e.target.classList.contains('dp-day')) return;
    const steps = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
    let d = null;
    if (steps[e.key]) d = addDays(focusDay, steps[e.key]);
    else if (e.key === 'PageUp' || e.key === 'PageDown') d = new Date(focusDay.getFullYear(), focusDay.getMonth() + (e.key === 'PageUp' ? -1 : 1), focusDay.getDate());
    else if (e.key === 'Home') d = addDays(focusDay, -((focusDay.getDay() + 6) % 7));
    else if (e.key === 'End') d = addDays(focusDay, 6 - ((focusDay.getDay() + 6) % 7));
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); choose(focusDay); return; }
    if (!d) return;
    e.preventDefault();
    if (!allowed(d)) return;
    const n = d.getFullYear() * 12 + d.getMonth() - (view.getFullYear() * 12 + view.getMonth());
    focusDay = d;
    if (n) { view = new Date(d.getFullYear(), d.getMonth(), 1); render(n); } else render();
    pop.querySelector('.dp-day[tabindex="0"]').focus();
  }

  document.querySelectorAll('input[type="date"]').forEach(el => {
    el.classList.add('dp-input');
    el.setAttribute('aria-haspopup', 'dialog');
    el.setAttribute('aria-expanded', 'false');
    const field = fieldOf(el);
    let touchY = null;
    // the whole field opens our calendar, never the browser's
    field.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch' || e.button !== 0) return;
      e.preventDefault(); open(el);
    });
    field.addEventListener('touchstart', (e) => { touchY = e.touches[0].clientY; }, { passive: true });
    field.addEventListener('touchend', (e) => {
      const moved = touchY !== null && Math.abs(e.changedTouches[0].clientY - touchY) > 10;
      touchY = null;
      if (moved || !e.cancelable) return;
      e.preventDefault(); open(el);
    }, { passive: false });
    field.addEventListener('click', (e) => { if (e.target === el || e.target.tagName === 'LABEL') e.preventDefault(); });
    el.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ' || e.key === 'F4' || (e.altKey && e.key === 'ArrowDown')) { e.preventDefault(); open(el, true); }
    });
  });

  document.addEventListener('pointerdown', (e) => {
    if (!pop || !pop.classList.contains('is-open') || pop.contains(e.target)) return;
    if (fieldOf(input).contains(e.target)) return;
    close(false);
  });
  addEventListener('resize', () => { if (pop && pop.classList.contains('is-open')) place(); });
  addEventListener('scroll', () => {
    if (!pop || !pop.classList.contains('is-open')) return;
    const r = fieldOf(input).getBoundingClientRect();
    if (r.bottom < 0 || r.top > innerHeight) close(false); else place();
  }, { passive: true });
})();

// ── Time picker ──
// Same look as the calendar: pick the hour, then the minutes. The real
// <input type="time"> keeps the value (HH:MM) and its validation. When the date
// next to it is today, times already gone are greyed out.
(function () {
  const pad = (n) => String(n).padStart(2, '0');
  const MINS = Array.from({ length: 12 }, (_, i) => i * 5);
  let pop = null, input = null, hour = null, minute = null;

  const fieldOf = (el) => el.closest('.field, .form-field') || el;

  function build() {
    pop = document.createElement('div');
    pop.className = 'dp tp';
    pop.setAttribute('role', 'dialog');
    pop.setAttribute('aria-label', 'Choose a time');
    pop.innerHTML =
      '<div class="dp-head tp-head"><p class="dp-title tp-title" aria-live="polite"></p></div>' +
      '<p class="tp-label">Hour</p><div class="tp-grid tp-hours" role="listbox" aria-label="Hour"></div>' +
      '<p class="tp-label">Minutes</p><div class="tp-grid tp-mins" role="listbox" aria-label="Minutes"></div>';
    if (pop.showPopover) pop.setAttribute('popover', 'manual');
    document.body.appendChild(pop);
    pop.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b || b.disabled) return;
      if (b.dataset.h !== undefined) pickHour(+b.dataset.h);
      else if (b.dataset.m !== undefined) pickMinute(+b.dataset.m);
    });
    pop.addEventListener('keydown', (e) => { pop.classList.remove('by-pointer'); onKey(e); });
  }

  // earliest allowed minute-of-day: now (rounded up to 5) when the date beside it is today
  function floor() {
    const form = input.closest('form, .step-1, .field-row');
    const date = form && form.querySelector('input[type="date"]');
    const now = new Date();
    const todayIso = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
    if (!date || date.value !== todayIso) return -1;
    return Math.ceil((now.getHours() * 60 + now.getMinutes()) / 5) * 5;
  }

  function render() {
    const lo = floor();
    const t = pop.querySelector('.tp-title');
    t.innerHTML = `<span class="${hour === null ? 'is-dim' : ''}">${hour === null ? '--' : pad(hour)}</span>:` +
      `<span class="${minute === null ? 'is-dim' : ''}">${minute === null ? '--' : pad(minute)}</span>`;
    pop.querySelector('.tp-hours').innerHTML = Array.from({ length: 24 }, (_, h) => {
      const off = h * 60 + 55 < lo;
      return `<button type="button" role="option" class="dp-day tp-cell${h === hour ? ' is-sel' : ''}" data-h="${h}"` +
        ` tabindex="-1"${off ? ' disabled' : ''} aria-selected="${h === hour}">${pad(h)}</button>`;
    }).join('');
    pop.querySelector('.tp-mins').innerHTML = MINS.map(m => {
      const off = hour !== null && hour * 60 + m < lo;
      return `<button type="button" role="option" class="dp-day tp-cell${m === minute ? ' is-sel' : ''}" data-m="${m}"` +
        ` tabindex="-1"${off ? ' disabled' : ''} aria-selected="${m === minute}">:${pad(m)}</button>`;
    }).join('');
    pop.classList.toggle('needs-hour', hour === null);
    const cur = pop.querySelector(hour === null ? '.tp-hours .is-sel, .tp-hours button:not(:disabled)' : '.tp-mins .is-sel, .tp-mins button:not(:disabled)');
    if (cur) cur.tabIndex = 0;
  }

  function commit() {
    if (hour === null) return;
    input.value = `${pad(hour)}:${pad(minute === null ? 0 : minute)}`;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }

  function pickHour(h) {
    hour = h;
    if (minute !== null && hour * 60 + minute < floor()) minute = null;
    commit();
    render();
    const m = pop.querySelector('.tp-mins .is-sel') || pop.querySelector('.tp-mins button:not(:disabled)');
    if (m) m.focus({ preventScroll: true });
  }

  function pickMinute(m) {
    if (hour === null) return;
    minute = m;
    commit();
    render();
    // keyboard users get focus back on the field; a click or tap just closes
    setTimeout(() => close(!pop.classList.contains('by-pointer')), 160);
  }

  function place() {
    const r = fieldOf(input).getBoundingClientRect();
    const w = pop.offsetWidth, h = pop.offsetHeight, gap = 8, vw = document.documentElement.clientWidth;
    const left = Math.min(Math.max(12, r.left), vw - w - 12);
    let top = r.bottom + gap;
    const up = top + h > innerHeight - 8 && r.top - gap - h > 8;
    if (up) top = r.top - gap - h;
    pop.classList.toggle('is-above', up);
    pop.style.left = `${left}px`;
    pop.style.top = `${top}px`;
  }

  function open(el, byKey) {
    if (!pop) build();
    if (input === el && pop.classList.contains('is-open')) return;
    input = el;
    pop.classList.toggle('by-pointer', !byKey);
    const m = /^(\d{2}):(\d{2})/.exec(el.value || '');
    hour = m ? +m[1] : null;
    minute = m ? Math.round(+m[2] / 5) * 5 % 60 : null;
    render();
    show(pop, el);
    place();
    el.setAttribute('aria-expanded', 'true');
    const first = pop.querySelector('.tp-hours .is-sel') || pop.querySelector('.tp-hours button:not(:disabled)');
    if (first) first.focus({ preventScroll: true });
  }

  function close(refocus) {
    if (!pop || !pop.classList.contains('is-open')) return;
    hide(pop);
    input.setAttribute('aria-expanded', 'false');
    if (refocus) input.focus({ preventScroll: true });
  }

  function onKey(e) {
    if (e.key === 'Escape') { e.preventDefault(); close(true); return; }
    const b = e.target.closest('.tp-cell');
    if (e.key === 'Tab') {
      const f = [...pop.querySelectorAll('.tp-cell:not(:disabled)')];
      const hrs = f.filter(x => x.dataset.h !== undefined), mins = f.filter(x => x.dataset.m !== undefined);
      const inH = b && b.dataset.h !== undefined;
      const target = inH ? (mins.find(x => x.classList.contains('is-sel')) || mins[0]) : (hrs.find(x => x.classList.contains('is-sel')) || hrs[0]);
      if (target) { e.preventDefault(); target.focus(); }
      return;
    }
    if (!b) return;
    const steps = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -6, ArrowDown: 6 };
    if (steps[e.key] !== undefined) {
      e.preventDefault();
      const list = [...b.parentElement.querySelectorAll('.tp-cell')];
      let i = list.indexOf(b) + steps[e.key];
      while (i >= 0 && i < list.length && list[i].disabled) i += Math.sign(steps[e.key]);
      if (i >= 0 && i < list.length) list[i].focus();
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault(); b.click();
    }
  }

  document.querySelectorAll('input[type="time"]').forEach(el => {
    el.classList.add('dp-input');
    el.setAttribute('aria-haspopup', 'dialog');
    el.setAttribute('aria-expanded', 'false');
    const field = fieldOf(el);
    let touchY = null;
    field.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch' || e.button !== 0) return;
      e.preventDefault(); open(el);
    });
    field.addEventListener('touchstart', (e) => { touchY = e.touches[0].clientY; }, { passive: true });
    field.addEventListener('touchend', (e) => {
      const moved = touchY !== null && Math.abs(e.changedTouches[0].clientY - touchY) > 10;
      touchY = null;
      if (moved || !e.cancelable) return;
      e.preventDefault(); open(el);
    }, { passive: false });
    field.addEventListener('click', (e) => { if (e.target === el || e.target.tagName === 'LABEL') e.preventDefault(); });
    el.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ' || e.key === 'F4' || (e.altKey && e.key === 'ArrowDown')) { e.preventDefault(); open(el, true); }
    });
    // the calendar hands over here once a date is chosen
    el.addEventListener('tp:open', () => open(el, false));
  });

  document.addEventListener('pointerdown', (e) => {
    if (!pop || !pop.classList.contains('is-open') || pop.contains(e.target)) return;
    if (fieldOf(input).contains(e.target)) return;
    close(false);
  });
  addEventListener('resize', () => { if (pop && pop.classList.contains('is-open')) place(); });
  addEventListener('scroll', () => {
    if (!pop || !pop.classList.contains('is-open')) return;
    const r = fieldOf(input).getBoundingClientRect();
    if (r.bottom < 0 || r.top > innerHeight) close(false); else place();
  }, { passive: true });
})();

// ── Dropdowns ──
// Our own list instead of the browser's menu, same look as the calendar. The
// real <select> stays in place: it holds the value, shows the choice, validates,
// and other code can keep filling or changing it; the list is rebuilt from it
// every time it opens (groups, disabled and hidden options included).
(function () {
  let pop = null, sel = null, anchor = null, typed = '', typedAt = 0;
  const CHECK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7"/></svg>';

  function build() {
    pop = document.createElement('div');
    pop.className = 'dp sp';
    pop.setAttribute('role', 'listbox');
    if (pop.showPopover) pop.setAttribute('popover', 'manual');
    document.body.appendChild(pop);
    pop.addEventListener('click', (e) => {
      const b = e.target.closest('.sp-opt');
      if (b && !b.disabled) choose(+b.dataset.i);
    });
    pop.addEventListener('keydown', (e) => { pop.classList.remove('by-pointer'); onKey(e); });
  }

  function render() {
    const esc = (t) => t.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    let html = '';
    const opt = (o) => {
      if (o.hidden || o.closest('[hidden]') && o.closest('[hidden]') !== sel) return '';
      const i = [...sel.options].indexOf(o), on = i === sel.selectedIndex;
      return `<button type="button" role="option" class="sp-opt${on ? ' is-sel' : ''}" data-i="${i}" tabindex="-1"` +
        `${o.disabled ? ' disabled' : ''} aria-selected="${on}"><span>${esc(o.textContent.trim())}</span>${CHECK}</button>`;
    };
    [...sel.children].forEach(c => {
      if (c.tagName === 'OPTGROUP') {
        const rows = [...c.children].map(opt).join('');
        if (rows) html += `<div class="sp-group" role="group" aria-label="${esc(c.label)}"><p class="sp-label">${esc(c.label)}</p>${rows}</div>`;
      } else html += opt(c);
    });
    pop.innerHTML = html;
    pop.setAttribute('aria-label', sel.getAttribute('aria-label') || (sel.labels[0] && sel.labels[0].textContent.trim()) || 'Choose');
  }

  function place() {
    const r = anchor.getBoundingClientRect();
    const vw = document.documentElement.clientWidth;
    pop.style.minWidth = `${Math.min(Math.max(r.width, 240), vw - 24)}px`;
    const w = pop.offsetWidth, gap = 8;
    const below = innerHeight - r.bottom - gap - 12, above = r.top - gap - 12;
    const up = below < 260 && above > below;
    pop.style.maxHeight = `${Math.max(160, Math.min(420, up ? above : below))}px`;
    const h = pop.offsetHeight;
    const left = Math.min(Math.max(12, r.left), vw - w - 12);
    const top = up ? r.top - gap - h : r.bottom + gap;
    pop.classList.toggle('is-above', up);
    pop.style.left = `${left}px`;
    pop.style.top = `${top}px`;
  }

  function focusRow(b) {
    if (!b) return;
    pop.querySelectorAll('.sp-opt').forEach(x => { x.tabIndex = -1; });
    b.tabIndex = 0;
    b.focus({ preventScroll: true });
    const pr = pop.getBoundingClientRect(), br = b.getBoundingClientRect();
    if (br.top < pr.top + 8) pop.scrollTop -= pr.top + 8 - br.top + 28;
    else if (br.bottom > pr.bottom - 8) pop.scrollTop += br.bottom - (pr.bottom - 8);
  }

  function open(el, byKey) {
    if (!pop) build();
    if (sel === el && pop.classList.contains('is-open')) { close(false); return; }
    sel = el;
    anchor = el.closest('.phone-row') ? el : (el.closest('.field, .form-field') || el);
    pop.classList.toggle('by-pointer', !byKey);
    pop.classList.toggle('sp-compact', anchor === el);
    render();
    pop.scrollTop = 0;
    show(pop, el);
    place();
    el.setAttribute('aria-expanded', 'true');
    const cur = pop.querySelector('.sp-opt.is-sel') || pop.querySelector('.sp-opt:not(:disabled)');
    if (cur) {
      focusRow(cur);
      // the chosen option starts in view, a little below the top
      pop.scrollTop = Math.max(0, cur.offsetTop - pop.clientHeight / 3);
    }
  }

  function close(refocus) {
    if (!pop || !pop.classList.contains('is-open')) return;
    hide(pop);
    sel.setAttribute('aria-expanded', 'false');
    if (refocus) sel.focus({ preventScroll: true });
  }

  function choose(i) {
    const changed = sel.selectedIndex !== i;
    sel.selectedIndex = i;
    if (changed) {
      sel.dispatchEvent(new Event('input', { bubbles: true }));
      sel.dispatchEvent(new Event('change', { bubbles: true }));
    }
    render();
    setTimeout(() => close(!pop.classList.contains('by-pointer')), 120);
  }

  function onKey(e) {
    const rows = [...pop.querySelectorAll('.sp-opt:not(:disabled)')];
    const i = rows.indexOf(document.activeElement);
    if (e.key === 'Escape' || e.key === 'Tab') { if (e.key === 'Escape') e.preventDefault(); close(true); return; }
    if (e.key === 'ArrowDown') { e.preventDefault(); focusRow(rows[Math.min(rows.length - 1, i + 1)]); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); focusRow(rows[Math.max(0, i - 1)]); }
    else if (e.key === 'Home' || e.key === 'PageUp') { e.preventDefault(); focusRow(rows[0]); }
    else if (e.key === 'End' || e.key === 'PageDown') { e.preventDefault(); focusRow(rows[rows.length - 1]); }
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (rows[i]) choose(+rows[i].dataset.i); }
    else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      // type the first letters to jump
      const now = Date.now();
      typed = (now - typedAt > 700 ? '' : typed) + e.key.toLowerCase(); typedAt = now;
      const hit = rows.find(r => r.textContent.trim().toLowerCase().startsWith(typed));
      if (hit) focusRow(hit);
    }
  }

  document.querySelectorAll('select').forEach(el => {
    if (el.multiple || el.size > 1) return;
    el.classList.add('sp-input');
    el.setAttribute('aria-haspopup', 'listbox');
    el.setAttribute('aria-expanded', 'false');
    const zone = el.closest('.phone-row') ? el : (el.closest('.field, .form-field') || el);
    let touchY = null;
    zone.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch' || e.button !== 0) return;
      if (zone !== el && e.target.closest('input, textarea, button, a') ) return;
      e.preventDefault(); open(el);
    });
    zone.addEventListener('touchstart', (e) => { touchY = e.touches[0].clientY; }, { passive: true });
    zone.addEventListener('touchend', (e) => {
      if (zone !== el && e.target.closest('input, textarea, button, a')) return;
      const moved = touchY !== null && Math.abs(e.changedTouches[0].clientY - touchY) > 10;
      touchY = null;
      if (moved || !e.cancelable) return;
      e.preventDefault(); open(el);
    }, { passive: false });
    el.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ' || e.key === 'F4' || ((e.altKey || !pop || !pop.classList.contains('is-open')) && (e.key === 'ArrowDown' || e.key === 'ArrowUp'))) {
        e.preventDefault(); open(el, true);
      }
    });
  });

  document.addEventListener('pointerdown', (e) => {
    if (!pop || !pop.classList.contains('is-open') || pop.contains(e.target) || anchor.contains(e.target)) return;
    close(false);
  });
  addEventListener('resize', () => { if (pop && pop.classList.contains('is-open')) place(); });
  addEventListener('scroll', () => {
    if (!pop || !pop.classList.contains('is-open')) return;
    const r = anchor.getBoundingClientRect();
    if (r.bottom < 0 || r.top > innerHeight) close(false); else place();
  }, { passive: true });
})();

function setStatus(el, msg, cls) {
  el.textContent = msg;
  el.className = 'form-status' + (cls ? ' ' + cls : '');
}

// Labelled values from the enabled, visible fields of a form, in page order.
function collect(f) {
  const rows = [];
  f.querySelectorAll('[data-label]').forEach(el => {
    if (el.disabled || el.closest('[hidden]') || el.closest('fieldset:disabled')) return;
    let v = el.value.trim();
    if (!v) return;
    if (el.name === 'dial') return;
    if (el.name === 'phone') v = f.querySelector('[name="dial"]').value + ' ' + v;
    if (el.type === 'date') v = new Date(v + 'T00:00').toLocaleDateString('en-IE', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
    if ((el.name === 'children') && v === '0') return;
    rows.push([el.dataset.label, v]);
  });
  return rows;
}

function validate(f, statusEl) {
  let first = null;
  f.querySelectorAll('[required], [type="email"]').forEach(el => {
    const live = !el.disabled && !el.closest('[hidden]') && !el.closest('fieldset:disabled');
    const bad = live && !el.checkValidity();
    el.classList.toggle('invalid', bad);
    if (bad && !first) first = el;
  });
  if (first) {
    setStatus(statusEl, 'Please fill in the highlighted fields.', 'err');
    const det = first.closest('details');
    if (det) det.open = true;
    first.focus();
    return false;
  }
  return true;
}

async function sendEmail(f, statusEl, btn, subject, extra) {
  if (f.querySelector('[name="_honey"]').value) return;
  if (!validate(f, statusEl)) return;
  const label = btn.querySelector('.send-label');
  const original = label.textContent;
  btn.disabled = true;
  label.textContent = 'Sending…';
  setStatus(statusEl, '');
  try {
    // The server accepts only [label, text] pairs: drop empty values, stringify the rest.
    const fields = [...(extra || []), ...collect(f)]
      .filter(([, v]) => v !== null && v !== undefined && String(v).trim() !== '')
      .map(([k, v]) => [String(k), String(v)]);
    const body = { subject: subject(), fields, _honey: '' };
    const res = await fetch(FORM_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
      body: JSON.stringify(body)
    });
    const out = await res.json().catch(() => ({}));
    if (!res.ok || out.success !== true) throw new Error(out.error || 'Request failed');
    f.reset();
    f.querySelectorAll('.stepper').forEach(syncStepper);
    setStatus(statusEl, "Thanks! Your request has been sent. We'll be in touch shortly.", 'ok');
    return true;
  } catch (err) {
    setStatus(statusEl, "Sorry, that didn't send. Please " + (CFG.phoneDisplay ? 'call ' + CFG.phoneDisplay : 'call us') + ' or use WhatsApp.', 'err');
  } finally {
    btn.disabled = false;
    label.textContent = original;
  }
}

function sendWhatsApp(f, statusEl, intro, extra) {
  if (!validate(f, statusEl)) return;
  const lines = [intro, ...[...(extra || []), ...collect(f)].map(([k, v]) => k + ': ' + v)];
  setStatus(statusEl, '');
  openWhatsApp(WHATSAPP + encodeURIComponent(lines.join('\n')));
}

// Phones (and in-app browsers like Facebook's, which block new tabs) go straight
// to WhatsApp in this tab; desktops get a new tab, or this tab if it was blocked.
// No 'noopener' feature: with it window.open returns null even on success, so a
// blocked popup couldn't be detected.
function openWhatsApp(url) {
  const touch = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
  if (!touch) {
    const w = window.open(url, '_blank');
    if (w) { try { w.opener = null; } catch (e) { /* cross-origin already */ } return; }
  }
  window.location.href = url;
}

// Steppers. Passenger counters (adults/children/passengers) share the van's seats (CFG.maxPax).
const PAX_FIELDS = ['adults', 'children', 'passengers'];
function syncStepper(stepper) {
  const f = stepper.closest('form');
  const pax = [...f.querySelectorAll('.stepper input')].filter(el => PAX_FIELDS.includes(el.name));
  const total = pax.reduce((n, el) => n + Number(el.value), 0);
  f.querySelectorAll('.stepper').forEach(st => {
    const input = st.querySelector('input');
    const isPax = PAX_FIELDS.includes(input.name);
    st.querySelector('[data-step="-1"]').disabled = Number(input.value) <= Number(input.min);
    st.querySelector('[data-step="1"]').disabled =
      Number(input.value) >= Number(input.max) || (isPax && total >= MAX_PAX);
  });
  // Full van: point larger groups to extra vehicles.
  f.querySelectorAll('.pax-more').forEach(el => { el.hidden = total < MAX_PAX; });
  f.dispatchEvent(new Event('paxchange'));
}

document.querySelectorAll('.stepper').forEach(st => {
  st.querySelectorAll('[data-step]').forEach(b => b.addEventListener('click', () => {
    const input = st.querySelector('input');
    input.value = Math.min(Number(input.max), Math.max(Number(input.min), Number(input.value) + Number(b.dataset.step)));
    syncStepper(st);
  }));
  syncStepper(st);
});

document.querySelectorAll('[required], [type="email"]').forEach(el => el.addEventListener('input', () => el.classList.remove('invalid')));

const euro = n => '€' + Number(n).toLocaleString('en-IE');

// Google Maps pins for picked addresses, so the driver gets an exact location.
function mapLinks(f) {
  const out = [];
  if (!window.BCHPlaces) return out;
  [['pickup', 'Pickup map'], ['destination', 'Drop-off map']].forEach(([n, label]) => {
    const el = f.querySelector(`[name="${n}"]`);
    const url = el && !el.closest('[hidden]') ? window.BCHPlaces.mapLink(el) : '';
    if (url) out.push([label, url]);
  });
  return out;
}

if (form) {
  // Homepage booking card: step 1 (trip) -> step 2 (instant price + contact).
  const statusEl = document.getElementById('cf-status');
  const sendBtn = document.getElementById('cf-send');
  const step1 = form.querySelector('.step-1');
  const tourSel = document.getElementById('cf-tour');
  // Fixed airport fares (owner's fare table) matched from the From / To addresses.
  let FARES = { airport: [], long: [] };
  try { FARES = JSON.parse(document.getElementById('fare-data').textContent); } catch (e) { /* no table: quote by hand */ }
  const P = window.BCHPlaces, F = window.BCHFares;
  const placeOf = (el) => (P ? P.placeOf(el) : { label: el.value.trim() });
  const TOUR_SERVICE = { day: 'Day tour', pub: 'Rural pub tour', golf: 'Golf trip' };
  const vehicleSel = document.getElementById('cf-vehicle');
  const vehicleHint = document.getElementById('cf-vehicle-hint');
  const vehicleOpt = () => (vehicleSel && vehicleSel.value ? vehicleSel.selectedOptions[0] : null);
  // The fixed prices are for the van (data-fixed); other vehicles are quoted by us.
  const otherVehicle = () => { const o = vehicleOpt(); return o && !o.dataset.fixed ? o : null; };
  const mode = () => form.dataset.mode;
  const tourOpt = () => tourSel.selectedOptions[0];

  function syncCard() {
    const tours = mode() === 'tours';
    form.querySelectorAll('.card-tabs [data-mode]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.mode === mode())));
    form.querySelectorAll('.only-taxi').forEach(el => { el.hidden = tours; });
    form.querySelectorAll('.only-tours').forEach(el => { el.hidden = !tours; });
    if (tours && tourOpt()) form.service.value = TOUR_SERVICE[tourOpt().dataset.kind] || 'Day tour';
    // Instant price hint in step 1 (the full quote opens in step 2).
    const q = quote(), hint = document.getElementById('cf-hint');
    hint.textContent = q.price ? q.price + (q.short ? ' ' + q.short : '') : (otherVehicle() ? q.note : '');
    hint.hidden = !hint.textContent;
    // More people than the chosen vehicle takes.
    const v = vehicleOpt(), pax = Number(form.passengers.value);
    if (vehicleHint) {
      vehicleHint.textContent = v && pax > Number(v.dataset.pax)
        ? 'This vehicle takes up to ' + v.dataset.pax + ", so we'll suggest a bigger one or a second vehicle." : '';
      vehicleHint.hidden = !vehicleHint.textContent;
    }
  }
  function setMode(m) { form.dataset.mode = m; syncCard(); }
  function setStep(n) {
    form.dataset.cardStep = String(n);
    setStatus(statusEl, '');
  }
  form.querySelectorAll('.card-tabs [data-mode]').forEach(b => b.addEventListener('click', () => setMode(b.dataset.mode)));
  // No published tours: drop the Tours tab rather than offer an empty picker.
  if (!tourSel.options.length) form.querySelector('.card-tabs').hidden = true;
  form.service.addEventListener('change', syncCard);
  tourSel.addEventListener('change', syncCard);
  form.addEventListener('placechange', syncCard);
  if (vehicleSel) vehicleSel.addEventListener('change', syncCard);
  form.addEventListener('paxchange', syncCard);
  form.pickup.addEventListener('input', syncCard);
  form.destination.addEventListener('input', syncCard);

  // The instant price shown at the top of step 2.
  function quote() {
    const q = fareQuote(), o = otherVehicle();
    return o ? { title: q.title + ', ' + o.textContent, price: '', note: "We'll confirm the price for this vehicle." } : q;
  }
  function fareQuote() {
    if (mode() === 'tours') {
      const o = tourOpt();
      if (!o) return { title: 'Your tour', price: '', note: "We'll confirm a fixed price within the hour." };
      return o.dataset.price
        ? { title: o.value, price: euro(o.dataset.price), short: o.dataset.unit, note: 'Fixed price ' + o.dataset.unit + ', up to ' + MAX_PAX + ' people.' }
        : { title: o.value, price: 'Price on request', note: "We'll confirm a fixed price within the hour." };
    }
    const m = F && F.matchFare(placeOf(form.pickup), placeOf(form.destination), FARES);
    if (m) {
      const title = 'Dublin Airport ⇄ ' + m.area;
      return m.dir === 'to'
        ? { title, price: euro(m.price), short: 'to the airport', note: 'Fixed price to the airport, for the whole vehicle.' }
        : { title, price: euro(m.price), short: 'from the airport', note: 'Fixed price from the airport, for the whole vehicle.' };
    }
    return { title: form.service.value, price: '', note: "We'll confirm a fixed price within the hour." };
  }
  const quoteText = () => { const q = quote(); return q.price ? q.price + ' (' + q.title + ')' : 'To be confirmed'; };
  const extra = () => [
    ...(mode() === 'tours' ? [['Service', form.service.value]] : []),
    ...(vehicleOpt() ? [['Vehicle', vehicleOpt().textContent]] : []),
    ['Quoted price', quoteText()],
    ...mapLinks(form),
  ];

  function stepOneValid() {
    let first = null;
    step1.querySelectorAll('[required]').forEach(el => {
      const bad = !el.closest('[hidden]') && !el.checkValidity();
      el.classList.toggle('invalid', bad);
      if (bad && !first) first = el;
    });
    if (first) {
      first.focus();
      return false;
    }
    return true;
  }
  function goNext() {
    if (!stepOneValid()) return;
    const q = quote();
    document.getElementById('cf-quote-title').textContent = q.title;
    document.getElementById('cf-quote-price').textContent = q.price;
    document.getElementById('cf-quote-price').hidden = !q.price;
    document.getElementById('cf-quote-note').textContent = q.note;
    setStep(2);
    document.getElementById('cf-quote').focus({ preventScroll: true });
    if (form.getBoundingClientRect().top < 0) form.scrollIntoView({ block: 'start' });
  }
  document.getElementById('cf-next').addEventListener('click', goNext);
  document.getElementById('cf-back').addEventListener('click', () => { setStep(1); document.getElementById('cf-next').focus(); });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (form.dataset.cardStep === '1') { goNext(); return; }
    const sent = await sendEmail(form, statusEl, sendBtn,
      () => `New ${form.service.value.toLowerCase()} booking from ${form.elements.name.value.trim()}`, extra());
    if (sent) syncCard();
  });
  document.getElementById('cf-wa').addEventListener('click', () => {
    sendWhatsApp(form, statusEl, "Hi BCH Group, I'd like to book: " + form.service.value, extra());
  });

  // Buttons elsewhere on the page pick a service and jump to the card.
  function pickService(service) {
    const kind = Object.keys(TOUR_SERVICE).find(k => TOUR_SERVICE[k] === service);
    const opt = kind && [...tourSel.options].find(o => o.dataset.kind === kind);
    if (opt) { tourSel.value = opt.value; setMode('tours'); }
    else { setMode('taxi'); form.service.value = service; syncCard(); }
    setStep(1);
  }
  document.querySelectorAll('[data-service]').forEach(btn => {
    btn.addEventListener('click', () => {
      pickService(btn.dataset.service);
      form.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
      setTimeout(() => document.getElementById('cf-date').focus({ preventScroll: true }), 500);
    });
  });

  // Prefill from links on other pages, e.g. index.html?service=School%20transport#booking
  const wanted = new URLSearchParams(location.search).get('service');
  const wantedVehicle = new URLSearchParams(location.search).get('vehicle');
  if (vehicleSel && wantedVehicle && [...vehicleSel.options].some(o => o.value === wantedVehicle)) vehicleSel.value = wantedVehicle;
  if (wanted && [...form.service.options].some(o => o.value === wanted)) pickService(wanted);
  else syncCard();
  // From the business quote bar and the "Book now" cards on other pages.
  const params = new URLSearchParams(location.search);
  if (params.get('date')) form.date.value = params.get('date');
  if (params.get('pickup')) form.pickup.value = params.get('pickup');
  if (params.get('destination')) form.destination.value = params.get('destination');
  ['pickup', 'destination'].forEach(n => ['lat', 'lon', 'postcode', 'locality', 'sublocality', 'county', 'is_airport', 'city', 'district', 'type'].forEach(k => {
    const h = form.querySelector(`input[type="hidden"][name="${n}_${k}"]`);
    if (h && params.get(n + '_' + k)) h.value = params.get(n + '_' + k);
  }));
  if (params.get('topic')) form.message.value = 'About: ' + params.get('topic');
  if (params.get('date') || params.get('pickup') || params.get('destination')) syncCard();
  form.querySelectorAll('input[type="date"], input[type="time"]').forEach(markEmpty);
}

// Business and partner enquiry forms: sent like the booking forms, to the same inbox.
document.querySelectorAll('form.enquiry').forEach(f => {
  f.addEventListener('submit', (e) => {
    e.preventDefault();
    sendEmail(f, f.querySelector('.form-status'), f.querySelector('[type="submit"]'),
      () => f.dataset.subject + ' ' + f.elements[f.dataset.subjectField].value.trim(),
      [['Enquiry', f.dataset.enquiry]]);
  });
});

// Tour modal (on every page that has tour "Book" buttons)
const modal = document.getElementById('tour-modal');
if (modal) {
  const tourForm = document.getElementById('tour-form');
  const tmStatus = document.getElementById('tm-status');
  let currentTour = null;

  function priceText(tour) {
    return tour.price === null ? 'Price on request' : euro(tour.price);
  }

  function updateSummary() {
    if (!currentTour) return;
    const pax = Number(tourForm.adults.value) + Number(tourForm.children.value);
    document.getElementById('tm-sub').textContent = `${currentTour.name}, ${priceText(currentTour)}${currentTour.price === null ? '' : ' ' + currentTour.unit}`;
    document.getElementById('tm-sum-tour').textContent = currentTour.name;
    document.getElementById('tm-sum-pax').textContent = pax;
    document.getElementById('tm-sum-total').textContent = priceText(currentTour);
    document.getElementById('tm-sum-label').textContent = currentTour.price === null ? 'Total' : `Total (${currentTour.unit})`;
  }
  tourForm.addEventListener('paxchange', updateSummary);

  document.querySelectorAll('.tour-book').forEach(btn => {
    btn.addEventListener('click', () => {
      currentTour = { name: btn.dataset.tour, price: btn.dataset.price === '' ? null : Number(btn.dataset.price), unit: btn.dataset.unit || 'per vehicle' };
      setStatus(tmStatus, '');
      tourForm.querySelectorAll('.invalid').forEach(el => el.classList.remove('invalid'));
      updateSummary();
      modal.showModal();
      document.body.classList.add('modal-open');
      setTimeout(() => document.getElementById('tm-name').focus(), 50);
    });
  });

  modal.addEventListener('close', () => document.body.classList.remove('modal-open'));
  modal.querySelector('[data-close]').addEventListener('click', () => modal.close());
  modal.addEventListener('click', (e) => { if (e.target === modal) modal.close(); });

  const tourExtra = () => [['Tour', currentTour.name], ['Price', currentTour.price === null ? 'Price on request' : euro(currentTour.price) + ' ' + currentTour.unit], ...mapLinks(tourForm)];
  tourForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const ok = await sendEmail(tourForm, tmStatus, document.getElementById('tm-send'),
      () => `New tour booking: ${currentTour.name} from ${tourForm.name.value.trim()}`, tourExtra());
    if (ok) updateSummary();
  });
  document.getElementById('tm-wa').addEventListener('click', () => {
    sendWhatsApp(tourForm, tmStatus, "Hi BCH Group, I'd like to book the " + currentTour.name + ' tour.', tourExtra());
  });
}

// On the homepage the booking card has its own WhatsApp button, so the floating
// shortcut stays out of the way until the card has scrolled off screen.
const fab = document.querySelector('.whatsapp-fab');
if (fab && form && 'IntersectionObserver' in window) {
  new IntersectionObserver(([entry]) => {
    fab.classList.toggle('is-hidden', entry.isIntersecting);
  }).observe(form);
}

// Header: solid once the page scrolls (it floats over the homepage hero).
const siteNav = document.querySelector('.site-nav');
if (siteNav) {
  const onScroll = () => siteNav.classList.toggle('is-top', window.scrollY <= 24);
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();
}

// Homepage fleet: tabs switch the featured vehicle (all vehicles stack without JS).
const showcaseTabs = document.querySelector('.showcase-tabs');
const showcase = document.querySelector('.showcase');
if (showcaseTabs && showcase) {
  const tabs = [...showcaseTabs.querySelectorAll('[role="tab"]')];
  // the yellow marker slides under the chosen pill
  const ink = () => {
    const t = tabs.find(x => x.getAttribute('aria-selected') === 'true');
    if (!t) return;
    showcaseTabs.style.setProperty('--ink-x', `${t.offsetLeft}px`);
    showcaseTabs.style.setProperty('--ink-w', `${t.offsetWidth}px`);
  };
  const select = (tab) => {
    if (tab.getAttribute('aria-selected') === 'true') return;
    tabs.forEach(t => { const on = t === tab; t.setAttribute('aria-selected', on); t.tabIndex = on ? 0 : -1; });
    showcase.querySelectorAll('.showcase-item').forEach(i => {
      const on = i.dataset.vehicle === tab.dataset.vehicle;
      i.classList.toggle('is-featured', on);
      i.classList.remove('is-entering');
      if (on) { void i.offsetWidth; i.classList.add('is-entering'); }
    });
    ink();
    tab.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
  };
  tabs.forEach((t, i) => {
    t.tabIndex = t.getAttribute('aria-selected') === 'true' ? 0 : -1;
    t.addEventListener('click', () => select(t));
    t.addEventListener('keydown', (e) => {
      const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (!d) return;
      e.preventDefault();
      const next = tabs[(i + d + tabs.length) % tabs.length];
      select(next); next.focus();
    });
  });
  showcaseTabs.hidden = false;
  showcase.classList.add('js-tabs');
  ink();
  requestAnimationFrame(() => showcaseTabs.classList.add('ink-ready'));
  addEventListener('resize', ink);
  if (document.fonts) document.fonts.ready.then(ink);
}

// Vehicle cards: a soft light follows the pointer
document.querySelectorAll('.fleet-mini').forEach(card => {
  card.addEventListener('pointermove', (e) => {
    const r = card.getBoundingClientRect();
    card.style.setProperty('--mx', `${e.clientX - r.left}px`);
    card.style.setProperty('--my', `${e.clientY - r.top}px`);
  });
});

// ── Fleet: vehicles slide in as you scroll, seats and suitcases count up ──
(function () {
  const sheets = document.querySelectorAll('.fleet-sheet');
  if (!sheets.length || !('IntersectionObserver' in window) || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  document.documentElement.classList.add('fx-reveal');
  const countUp = (dd) => {
    const to = Number(dd.textContent.trim());
    if (!Number.isInteger(to) || to < 2) return;
    const t0 = performance.now(), D = 900;
    const step = (t) => {
      const k = Math.min(1, (t - t0) / D);
      dd.textContent = String(Math.round(to * (1 - Math.pow(1 - k, 3))));
      if (k < 1) requestAnimationFrame(step); else dd.textContent = String(to);
    };
    dd.textContent = '0';
    requestAnimationFrame(step);
  };
  const io = new IntersectionObserver((entries) => entries.forEach(en => {
    if (!en.isIntersecting) return;
    en.target.classList.add('in-view');
    io.unobserve(en.target);
    setTimeout(() => en.target.querySelectorAll('.spec-grid dd').forEach(countUp), 450);
  }), { threshold: .2, rootMargin: '0px 0px -6% 0px' });
  sheets.forEach(s => io.observe(s));
})();

// ── Shared: pointer light on cards, calm scroll reveals ──
(function () {
  document.querySelectorAll('.tour-card, .svc-card, .multi-card, .tile').forEach(card => {
    card.addEventListener('pointermove', (e) => {
      const r = card.getBoundingClientRect();
      card.style.setProperty('--mx', `${e.clientX - r.left}px`);
      card.style.setProperty('--my', `${e.clientY - r.top}px`);
    });
  });
  if (!('IntersectionObserver' in window) || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  // section headings, cards and closing bands rise in once; siblings follow each other
  const sel = '.section-head, .bands-head, main h2:not(.cta-band h2), .tour-card, .svc-card, .multi-card, .fleet-mini, .faq-item, .cta-inner, .review, .split, .band, .tile';
  const els = [...document.querySelectorAll(sel)].filter(el => !el.closest('.hero, .page-hero, .booking-card, .fleet-sheet, dialog, .section-head, .bands-head'));
  if (!els.length) return;
  document.documentElement.classList.add('fx');
  const io = new IntersectionObserver((entries) => {
    entries.filter(en => en.isIntersecting).forEach(en => { en.target.classList.add('in'); io.unobserve(en.target); });
  }, { rootMargin: '0px 0px -8% 0px', threshold: .08 });
  els.forEach(el => {
    const sibs = el.parentElement ? [...el.parentElement.children].filter(c => els.includes(c)) : [];
    el.style.setProperty('--rv-d', `${Math.min(sibs.indexOf(el), 5) * 0.07}s`);
    el.classList.add('rv');
    // already on screen at load: show straight away
    const r = el.getBoundingClientRect();
    if (r.top < innerHeight && r.bottom > 0) el.classList.add('in');
    io.observe(el);
  });
})();

// ── Tours page: filter by region (cards glide into place where supported) ──
(function () {
  const bar = document.querySelector('.area-filter');
  if (!bar) return;
  const btns = [...bar.querySelectorAll('button')];
  const cards = [...document.querySelectorAll('.tours-bento > .tour-card')];
  cards.forEach((c, i) => { c.style.viewTransitionName = `tc-${i}`; c.style.viewTransitionClass = 'tourcard'; });
  const ink = () => {
    const b = btns.find(x => x.getAttribute('aria-pressed') === 'true');
    bar.style.setProperty('--ink-x', `${b.offsetLeft}px`);
    bar.style.setProperty('--ink-w', `${b.offsetWidth}px`);
  };
  const apply = (area) => {
    cards.forEach(c => { c.hidden = !!area && c.dataset.area !== area; });
    // the first visible card is the feature card
    const grid = cards[0] && cards[0].parentElement;
    const first = cards.find(c => !c.hidden);
    if (!grid) return;
    cards.forEach(c => grid.appendChild(c));   // original order back
    if (first) grid.prepend(first);
  };
  btns.forEach(b => b.addEventListener('click', () => {
    if (b.getAttribute('aria-pressed') === 'true') return;
    btns.forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    ink();
    const run = () => apply(b.dataset.area);
    if (document.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches) document.startViewTransition(run);
    else run();
  }));
  bar.hidden = false;
  ink();
  requestAnimationFrame(() => bar.classList.add('ink-ready'));
  addEventListener('resize', ink);
  if (document.fonts) document.fonts.ready.then(ink);
})();

// ── Destinations: the region pill for the section in view lights up ──
(function () {
  const jump = document.querySelector('.dest-jump');
  if (!jump || !('IntersectionObserver' in window)) return;
  const links = [...jump.querySelectorAll('a')];
  const io = new IntersectionObserver((entries) => entries.forEach(en => {
    if (!en.isIntersecting) return;
    links.forEach(a => {
      const on = a.getAttribute('href') === '#' + en.target.id;
      a.classList.toggle('is-on', on);
      if (on) jump.scrollTo({ left: a.offsetLeft - 8, behavior: 'smooth' });
    });
  }), { rootMargin: '-35% 0px -60% 0px' });
  document.querySelectorAll('.dest-group[id]').forEach(g => io.observe(g));
})();
