// Price calculator. Prices come from build/data.py via the #calc-data JSON block.
(() => {
  const calc = document.getElementById('calc-form');
  if (!calc) return;

  const DATA = JSON.parse(document.getElementById('calc-data').textContent);
  const $ = (id) => document.getElementById(id);
  const tourSel = $('calc-tour');
  const multiSel = $('calc-multi');
  const daysWrap = calc.querySelector('.calc-days');
  const airSel = $('calc-air');
  const dirSel = $('calc-dir');
  const statusEl = $('calc-status');
  const eur = (n) => '€' + n.toLocaleString('en-IE');
  const DIR_LABEL = { to: 'to Dublin Airport', from: 'from Dublin Airport', both: 'to & from Dublin Airport' };

  // Line items for the current selection: [label, amount]
  function lines() {
    const out = [];
    const tour = DATA.tours.find(t => t.slug === tourSel.value);
    if (tour) out.push([tour.name + ' day tour', tour.price]);

    if (multiSel.value === 'custom') {
      const days = Number($('calc-days').value);
      out.push([`Custom multi-day tour, ${days} days × ${eur(DATA.dayRate)}`, days * DATA.dayRate]);
    } else if (multiSel.value) {
      const m = DATA.multi.find(x => x.slug === multiSel.value);
      out.push([`${m.name}, ${m.days} days × ${eur(DATA.dayRate)}`, m.days * DATA.dayRate]);
    }

    if (airSel.value !== '') {
      const a = DATA.airport[Number(airSel.value)];
      const dir = dirSel.value;
      const price = dir === 'to' ? a.to : dir === 'from' ? a.from : a.to + a.from;
      out.push([`Airport transfer, ${a.area} ${DIR_LABEL[dir]}`, price]);
    }

    const hours = Number($('calc-hours').value);
    if (hours) out.push([`Extra hours, ${hours} × ${eur(DATA.hourRate)}`, hours * DATA.hourRate]);
    return out;
  }

  // the total counts to its new value instead of jumping
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let shown = 0, anim = 0;
  const totalEls = [$('calc-total'), ...document.querySelectorAll('.calc-bar-total')];
  function countTo(to) {
    cancelAnimationFrame(anim);
    const from = shown, t0 = performance.now(), D = 600;
    if (still || from === to) { shown = to; totalEls.forEach(el => { el.textContent = eur(to); }); return; }
    const step = (t) => {
      const k = Math.min(1, (t - t0) / D), e = 1 - Math.pow(1 - k, 3);
      shown = Math.round(from + (to - from) * e);
      totalEls.forEach(el => { el.textContent = eur(shown); });
      if (k < 1) anim = requestAnimationFrame(step);
    };
    anim = requestAnimationFrame(step);
  }
  const tiles = [...calc.querySelectorAll('.calc-tile')];
  let prevLabels = [];

  function render() {
    daysWrap.hidden = multiSel.value !== 'custom';
    dirSel.hidden = airSel.value === '';
    tiles.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.tour === tourSel.value)));
    // a step that has something chosen lights up
    calc.querySelectorAll('.calc-row').forEach((row, i) => {
      const on = [tourSel.value !== '', multiSel.value !== '', airSel.value !== '', Number($('calc-hours').value) > 0, true][i];
      row.classList.toggle('is-set', !!on && i < 4);
    });
    const items = lines();
    const total = items.reduce((n, [, p]) => n + p, 0);
    const pax = Number($('calc-pax').value);
    const list = $('calc-lines');
    list.innerHTML = '';
    if (!items.length) {
      list.innerHTML = '<li class="calc-empty">Choose a tour, trip or transfer to see your price.</li>';
    }
    items.forEach(([label, price]) => {
      const li = document.createElement('li');
      li.innerHTML = '<span></span><strong></strong>';
      li.firstChild.textContent = label;
      li.lastChild.textContent = eur(price);
      if (!prevLabels.includes(label)) li.classList.add('is-new');
      list.appendChild(li);
    });
    prevLabels = items.map(([l]) => l);
    countTo(total);
    calc.classList.toggle('has-total', total > 0);
    $('calc-pp').textContent = total
      ? `${pax} ${pax === 1 ? 'passenger' : 'passengers'}, about ${eur(Math.round(total / pax))} per person`
      : '';
    return { items, total, pax };
  }

  // photo tiles pick the day tour (the select stays the source of truth)
  tiles.forEach(b => b.addEventListener('click', () => {
    tourSel.value = tourSel.value === b.dataset.tour ? '' : b.dataset.tour;
    tourSel.dispatchEvent(new Event('change', { bubbles: true }));
  }));
  if (tiles.length) calc.querySelector('.calc-tiles').hidden = false;
  calc.addEventListener('change', render);
  calc.addEventListener('paxchange', render);
  calc.addEventListener('reset', () => setTimeout(render));

  // Arriving from a tour page: ?tour=cliffs-of-moher
  const pre = new URLSearchParams(location.search).get('tour');
  if (pre && DATA.tours.some(t => t.slug === pre)) tourSel.value = pre;
  render();

  function quoteRows() {
    const { items, total, pax } = render();
    return [
      ...items.map(([label, price]) => [label, eur(price)]),
      ['Passengers', String(pax)],
      ['Estimated total', eur(total)],
    ];
  }

  function hasSelection() {
    if (render().items.length) return true;
    setStatus(statusEl, 'Choose at least one tour, trip or transfer first.', 'err');
    return false;
  }

  calc.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!hasSelection()) return;
    sendEmail(calc, statusEl, $('calc-send'),
      () => `Quote request (${eur(render().total)}) from ${calc.name.value.trim()}`, quoteRows());
  });

  $('calc-wa').addEventListener('click', () => {
    if (!hasSelection()) return;
    sendWhatsApp(calc, statusEl, "Hi BCH Group, I'd like a fixed quote for:", quoteRows());
  });
})();

// Phones: show the floating total while the quote panel is off screen
(() => {
  const bar = document.querySelector('.calc-bar');
  const quote = document.getElementById('calc-quote');
  if (!bar || !quote || !('IntersectionObserver' in window)) return;
  bar.removeAttribute('aria-hidden');
  new IntersectionObserver(([en]) => bar.classList.toggle('is-on', !en.isIntersecting), { threshold: 0.05 }).observe(quote);
  bar.querySelector('a').addEventListener('click', (e) => {
    e.preventDefault();
    quote.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
  });
})();
