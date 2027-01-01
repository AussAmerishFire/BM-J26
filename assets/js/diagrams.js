/* Diagrams.
   The page already holds every finished drawing. This file adds the controls:
     a stepper (break-even, decision tree, critical path, stock control, forecast)
     sliders on the break-even chart, a "make a task late" control on the Gantt chart, highlights on the organisation charts.
   Rules kept throughout: the new state is always set at once, and movement is only added on top of it, so nothing
   waits for a library, a timer or an animation frame. */
(function(){
  'use strict';
  const { $, $$ } = BM;
  const SVG = 'http://www.w3.org/2000/svg';

  const el = (tag, props, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
  const svgEl = (tag, attrs, text) => {
    const n = document.createElementNS(SVG, tag);
    for (const k in attrs) n.setAttribute(k, attrs[k]);
    if (text !== undefined) n.textContent = text;
    return n;
  };
  const set = (n, attrs) => { for (const k in attrs) n.setAttribute(k, attrs[k]); };
  const button = (text, cls, press) => { const b = el('button', { type:'button', className:'btn' + (cls ? ' ' + cls : ''), textContent:text }); b.addEventListener('click', press); return b; };
  const num = n => Math.round(n).toLocaleString('en-US');
  const money = n => {
    const a = Math.abs(n), cents = Math.round(a * 100) % 100 !== 0;
    return (n < 0 ? '−' : '') + '$' + a.toLocaleString('en-US', { minimumFractionDigits:cents ? 2 : 0, maximumFractionDigits:cents ? 2 : 0 });
  };
  const list = a => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1];
  const days = n => n + (n === 1 ? ' day' : ' days');

  /* ── 1. MOVEMENT, added on top of a state that is already set ─────────── */
  const CDN = 'https://cdnjs.cloudflare.com/ajax/libs/gsap/3.15.1/';
  const move = {
    ready:false, asked:false, running:null, timer:0,
    /* called on the first press of any control; never awaited */
    ask(){
      if (move.asked || BM.reduced()) return;
      move.asked = true;
      BM.load(CDN + 'gsap.min.js', 'sha512-VMHB/Dy1/3d+djJPdMhxbplbZgbfPNHy+yWCxB1MSrwUEcNE+gnviL/DwlGsh9wwobnRTiQc6ChK2ZoJamshXA==')
        .then(() => BM.load(CDN + 'DrawSVGPlugin.min.js', 'sha512-D4gX9/kzlUf6tPNB0hRaeW3GQ149JsJr6LQlNVEmP9+sR7tDaa+ZD5vMqAPxY/GXCfkzBdU5DlbbG3VYKj+6Bw=='))
        .then(() => { gsap.registerPlugin(DrawSVGPlugin); move.ready = true; })
        .catch(() => {});               // blocked or slow: every step simply appears
    },
    finish(){
      clearTimeout(move.timer);
      if (!move.running) return;
      const { line, parts } = move.running;
      move.running = null;
      line.progress(1).kill();
      gsap.set(parts, { clearProps:'all' });
    },
    /* lines draw themselves, everything else fades in */
    show(parts){
      move.finish();
      if (!move.ready || !parts.length || BM.reduced() || document.hidden) return;
      const drawn = parts.filter(p => p.hasAttribute('data-draw')), rest = parts.filter(p => !p.hasAttribute('data-draw'));
      drawn.forEach(p => p.setAttribute('vector-effect', 'non-scaling-stroke'));     // DrawSVG reads the attribute, not the style
      const line = gsap.timeline();
      if (drawn.length) line.fromTo(drawn, { drawSVG:'0%' }, { drawSVG:'100%', duration:BM.motion.slow, ease:BM.motion.ease }, 0);
      if (rest.length) line.fromTo(rest, { opacity:0 }, { opacity:1, duration:BM.motion.base, ease:BM.motion.ease }, 0);
      move.running = { line, parts };
      move.timer = setTimeout(move.finish, 420);      // the finished state is certain, whatever the browser does with frames
    }
  };
  document.addEventListener('visibilitychange', () => { if (document.hidden) move.finish(); });

  /* ── 2. FRAME: controls under a drawing, and sideways scrolling that a keyboard can reach ─────────── */
  function controls(fig){
    const say = el('p', { className:'dg-say' });
    say.setAttribute('role', 'status'); say.setAttribute('aria-live', 'polite'); say.setAttribute('aria-atomic', 'true');
    const ui = el('div', { className:'dg-ui' });
    ui.dataset.mount = 'diagram';          // search skips mounts, so these instructions never turn up as notes
    fig.append(ui);
    return { ui, say };
  }
  function checkScroll(box){
    const over = box.scrollWidth > box.clientWidth + 1, next = box.nextElementSibling;
    const hint = next && next.classList.contains('dg-hint') ? next : null;
    if (over && !hint) { const p = el('p', { className:'dg-hint', textContent:'Scroll sideways to see the whole diagram.' }); p.dataset.mount = 'hint'; box.after(p); }
    if (!over && hint) hint.remove();
    if (over) set(box, { tabindex:'0', role:'region', 'aria-label':'Diagram that scrolls sideways' });
    else ['tabindex', 'role', 'aria-label'].forEach(a => box.removeAttribute(a));
  }
  /* on a phone, bring the part being explained into view */
  function bringIntoView(box, parts){
    if (box.scrollWidth <= box.clientWidth + 1 || !parts.length) return;
    const r = parts.map(p => p.getBoundingClientRect()).filter(b => b.width || b.height), f = box.getBoundingClientRect();
    if (!r.length) return;
    const left = Math.min(...r.map(b => b.left)) - f.left + box.scrollLeft, right = Math.max(...r.map(b => b.right)) - f.left + box.scrollLeft;
    const to = right - left > f.width ? left - 12 : (left + right - f.width) / 2;
    box.scrollTo({ left:to, behavior:BM.reduced() || document.hidden ? 'auto' : 'smooth' });
  }

  /* ── 3. THE STEPPER ───────────
     data-s="3"     first appears at step 3
     data-late="7"  drawn plainly until step 7, when it gets its emphasis
     .dg-extra      a working note that is only there while stepping
     Step 0 is the finished drawing with the stepper closed. */
  function stepper(fig, steps, after){
    const svg = $('svg.dg', fig), box = $('.dg-scroll', fig), total = steps.length;
    let at = 0;
    const { ui, say } = controls(fig);
    const back = button('Back', '', () => go(at - 1));
    const next = button('Next', 'primary', () => go(at === total ? 1 : at + 1));
    const all = button('Show all', 'quiet', () => go(total));
    const row = el('div', { className:'dg-row', hidden:true }, back, next, all);
    const opener = button('Build it step by step', '', () => { go(1); next.focus({ preventScroll:true }); });
    const first = el('div', { className:'dg-row' }, opener);
    ui.append(first, row, say);

    function go(n){
      move.ask(); move.finish();
      const had = document.activeElement;
      at = n;
      const fresh = [];
      $$('[data-s]', svg).forEach(p => {
        const s = +p.dataset.s, off = n ? s > n : p.classList.contains('dg-extra');
        p.classList.toggle('dg-off', off);
        if (n && s === n) fresh.push(p);
      });
      $$('[data-late]', svg).forEach(p => p.classList.toggle('dg-plain', n > 0 && n < +p.dataset.late));
      ui.classList.toggle('is-open', n > 0);
      if (first.contains(opener)) opener.hidden = n > 0 && first.children.length === 1;
      first.hidden = first.children.length === 1 && n > 0;
      row.hidden = n === 0;
      back.disabled = n <= 1; all.disabled = n === total;
      next.textContent = n === total ? 'Start again' : 'Next';
      say.replaceChildren();
      if (n) say.append(el('strong', { textContent:'Step ' + n + ' of ' + total + '. ' }), steps[n - 1]);
      if (had && had.disabled) next.focus({ preventScroll:true });      // never leave the keyboard on a dead button
      if (after) after(n);
      if (n){ bringIntoView(box, fresh); move.show(fresh); }
    }
    return { go, ui, say, first, opener, row, reset:() => { if (at) go(0); box.scrollLeft = 0; }, step:() => at };
  }

  /* ── 4. BREAK-EVEN ─────────── */
  const NOTES = { p:10, v:6, f:20000, s:7000 };          // the worked example on the page
  /* whole cents, so 9.50 − 6.50 is exactly 3.00 and the rounding up is never thrown by a stray decimal */
  function breakEven(o){
    const c = Math.round(o.p * 100) - Math.round(o.v * 100), fixed = Math.round(o.f * 100);
    const units = c > 0 ? Math.ceil(fixed / c) : null;
    return { each:c / 100, units, whole:c > 0 && fixed % c === 0, revenue:units === null ? null : units * Math.round(o.p * 100) / 100,
      safety:units === null ? null : o.s - units, profit:(o.s * c - fixed) / 100 };
  }
  function breakEvenChart(fig){
    const svg = $('svg.dg', fig), k = n => $('[data-k="' + n + '"]', svg);
    const L = 42, R = 346, T = 38, B = 238, W = 430;
    const words = {}; ['x0','x1','x2','x3','x4','y1','y2','y3','y0','unT','rvT'].forEach(n => { const e = k(n); if (e) words[n] = e.textContent; });
    /* margin of safety: the page has no words for it on the chart, so it is drawn here */
    const sold = svgEl('path', { class:'l', 'data-s':6 }), strip = svgEl('path', { class:'l l-c', 'data-s':6 }), brace = svgEl('path', { class:'l l-k', 'data-s':6 });
    const label = svgEl('text', { class:'d-b', 'text-anchor':'middle', dy:'1.3em', 'data-s':6 });
    svg.append(sold, strip, brace, label);
    /* the bracket sits just under the axis name, whose distance from the axis depends on the letter size */
    let braceAt = [0, 0], low = 290, last = null;
    function fit(){
      const size = parseFloat(getComputedStyle(label).fontSize) || 14;
      low = Math.round(B + size * 3.3 + 12);
      svg.setAttribute('viewBox', '0 0 430 ' + Math.round(low + size * 1.3 + 8));
      label.setAttribute('y', low);
      if (last) draw(last);
    }
    function setBrace(){ set(brace, { d:braceAt ? `M${braceAt[0]} ${low - 6}V${low}H${braceAt[1]}V${low - 6}` : 'M0 0' }); }

    const xs = [8000, 12000, 16000, 20000], ys = [20000, 40000, 60000, 80000, 120000, 160000, 200000, 240000, 320000, 400000];
    /* Labels: try places in order of preference and take the first that touches no line, edge or other label.
       If nowhere is clear the label is left out; the same figure is always in the panel below the chart. */
    function crosses(b, [x1, y1, x2, y2]){
      let a = 0, z = 1; const dx = x2 - x1, dy = y2 - y1;
      for (const [d, near, far] of [[dx, b[0] - x1, b[2] - x1], [dy, b[1] - y1, b[3] - y1]]){
        if (!d){ if (near > 0 || far < 0) return false; continue; }
        const t = [near / d, far / d].sort((i, j) => i - j); a = Math.max(a, t[0]); z = Math.min(z, t[1]);
        if (a > z) return false;
      }
      return true;
    }
    function place(n, spots, lines, taken){
      const t = k(n); t.classList.remove('dg-gone'); t.removeAttribute('dy');
      const size = parseFloat(getComputedStyle(t).fontSize) || 14, wide = t.getComputedTextLength ? t.getComputedTextLength() : 60;
      for (const [x, y, side] of spots(size, wide)){
        const left = side === 'end' ? x - wide : side === 'middle' ? x - wide / 2 : x, box = [left - 2, y - size * .76 - 2, left + wide + 2, y + size * .22 + 1];
        if (box[0] < 2 || box[2] > R + 6 || box[1] < 20 || box[3] > B - 1) continue;
        if (lines.some(l => crosses(box, l)) || taken.some(b => box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1])) continue;
        set(t, { x:Math.round(x * 10) / 10, y:Math.round(y * 10) / 10, 'text-anchor':side }); taken.push(box); return;
      }
      t.classList.add('dg-gone');
    }
    function draw(o){
      last = o;
      const m = breakEven(o);
      const wantX = Math.max(o.s, m.units !== null && m.units <= 20000 ? m.units : 0);
      const xMax = xs.find(v => v >= wantX) || 20000;
      const yMax = ys.find(v => v >= Math.max(o.p * xMax, o.f + o.v * xMax)) || 400000;
      const X = q => L + (R - L) * q / xMax, Y = c => B - (B - T) * c / yMax, r = n => Math.round(n * 10) / 10;
      const on = m.units !== null && m.units <= xMax;
      for (let i = 0; i < 5; i++) k('x' + i).textContent = xMax / 4 * i;
      for (let i = 0; i < 4; i++) k('y' + i).textContent = yMax / 4 * (i + 1) / 1000 + 'k';
      const end = { tr:Y(o.p * xMax), tc:Y(o.f + o.v * xMax), fc:Y(o.f) };
      set(k('tr'), { y1:B, y2:r(end.tr) }); set(k('tc'), { y1:r(Y(o.f)), y2:r(end.tc) }); set(k('fc'), { y1:r(end.fc), y2:r(end.fc) });
      /* names at the line ends, pushed apart when two lines finish close together */
      const gap = 16, ends = ['tr', 'tc', 'fc'].map(n => ({ n, y:end[n] })).sort((a, b) => a.y - b.y);
      for (let i = 1; i < 3; i++) ends[i].y = Math.max(ends[i].y, ends[i - 1].y + gap);
      for (let i = 2; i >= 0; i--) ends[i].y = Math.min(ends[i].y, B - 2 - (2 - i) * gap);
      ends.forEach(e => k(e.n + 'T').setAttribute('y', r(e.y)));
      /* areas */
      const bx = on ? X(m.units) : R, by = on ? Y(m.revenue) : 0;
      k('loss').setAttribute('d', on ? `M${L} ${B}L${r(bx)} ${r(by)}L${L} ${r(Y(o.f))}Z` : `M${L} ${B}L${R} ${r(end.tr)}V${r(end.tc)}L${L} ${r(Y(o.f))}Z`);
      k('profit').setAttribute('d', on ? `M${r(bx)} ${r(by)}L${R} ${r(end.tr)}V${r(end.tc)}Z` : 'M0 0');
      const revAt = x => Y(o.p * (x - L) / (R - L) * xMax), costAt = x => Y(o.f + o.v * (x - L) / (R - L) * xMax);
      show('drop', on); show('dot', on);
      if (on){
        set(k('drop'), { d:`M${L} ${r(by)}H${r(bx)}V${B}` }); set(k('dot'), { cx:r(bx), cy:r(by) });
        k('unT').textContent = m.units + ' units';
        k('rvT').textContent = '$' + Math.round(m.revenue / 100) / 10 + 'k';
      }
      /* margin of safety */
      const sx = X(o.s), top = Math.min(revAt(sx), costAt(sx));
      set(sold, { d:`M${r(sx)} ${B}V${r(top)}` });
      const both = on && m.safety !== 0, a = Math.min(sx, bx), z = Math.max(sx, bx);
      set(strip, { d:both ? `M${r(a)} ${B}H${r(z)}` : 'M0 0' });
      braceAt = both ? [r(a), r(z)] : null; setBrace();
      label.textContent = !on ? 'Actual sales: ' + num(o.s) + ' units' : m.safety > 0 ? 'Margin of safety: ' + num(m.safety) + ' units'
        : m.safety === 0 ? 'Sales are exactly at break-even' : num(-m.safety) + ' units short of break-even';
      const half = (label.getComputedTextLength ? label.getComputedTextLength() : 180) / 2 + 2, mid = on ? (a + z) / 2 : sx;
      set(label, { x:r(Math.max(half, Math.min(W - half, mid))) });
      strip.classList.toggle('is-neg', on && m.safety < 0);
      /* now the labels, around everything that has been drawn */
      const lines = [[L, B, R, end.tr], [L, Y(o.f), R, end.tc], [L, end.fc, R, end.fc], [sx, B, sx, top], [L, 30, L, B]], taken = [];
      if (on){
        lines.push([L, by, bx, by], [bx, by, bx, B]); taken.push([bx - 8, by - 8, bx + 8, by + 8]);
        const ups = [-9, -16, -24, -33, -44], downs = [18, 26, 36, 48];
        place('beT', () => [...ups.map(d => [bx - 12, by + d, 'end']), ...downs.map(d => [bx + 12, by + d, 'start']), ...ups.map(d => [bx, by + d - 6, 'middle']), ...downs.map(d => [bx - 12, by + d, 'end']),
          ...[24, 36, 50, 66, 84, 104].flatMap(d => [[Math.max(L + 8, bx - 8), by - d, 'start'], [Math.min(R - 4, bx + 8), by + d, 'end']])], lines, taken);
        place('unT', z => [.6, 1.9].flatMap(d => [[bx - 8, B - z * d, 'end'], [bx + 8, B - z * d, 'start']]), lines, taken);
        place('rvT', z => [[L + 8, by - z * .5, 'start'], [L + 8, by + z * 1.15, 'start'], [L + 30, by - z * .5, 'start']], lines, taken);
      } else ['beT', 'unT', 'rvT'].forEach(n => show(n, false));
      const across = (from, to, n) => Array.from({ length:n }, (_, i) => from + (to - from) * i / (n - 1));
      const names = ['trT', 'tcT', 'fcT'].map(n => { const y = +k(n).getAttribute('y'); return [R + 8, y - 8, W, y + 8]; });
      if (on && bx < R - 14) place('prT', z => [[318, costAt(318) + 13 + z * .95, 'middle'], ...across(R - 22, bx + 24, 12).flatMap(x => [[x, (revAt(x) + costAt(x)) / 2 + z * .3, 'middle'], [x, costAt(x) + 13 + z * .95, 'middle']])], lines, [...taken, ...names]);
      else show('prT', false);
      place('loT', z => [[L + 5, Y(o.f) + 14 + z * .2, 'start'], ...across(L + 24, on ? bx - 20 : R - 24, 14).flatMap(x => [.5, .3, .7].map(q => [x, revAt(x) + (costAt(x) - revAt(x)) * q + z * .3, 'middle']))], lines, taken);
      return m;
    }
    function show(n, yes){ k(n).classList.toggle('dg-gone', !yes); }
    function notes(){ draw(NOTES); for (const n in words) k(n).textContent = words[n]; }
    return { draw, notes, fit };
  }
  function slider(name, min, max, step, value, write, change){
    const out = el('output'), input = el('input', { type:'range', min, max, step, value });
    const show = () => { out.textContent = write(+input.value); input.setAttribute('aria-valuetext', write(+input.value)); };
    input.addEventListener('input', () => { move.ask(); show(); change(); });
    show();
    return { node:el('label', { className:'dg-slider' }, el('span', { className:'dg-name', textContent:name }), out, input), value:() => +input.value, to(v){ input.value = v; show(); } };
  }
  function figureBreakEven(fig){
    const chart = breakEvenChart(fig);
    chart.notes(); chart.fit();
    const S = stepper(fig, [
      'Draw the axes. Output in units goes along the bottom. Costs and revenue in dollars go up the side.',
      'Draw fixed costs as a flat line at $20,000. They stay the same however many units are made.',
      'Draw total costs. Start at $20,000, not at zero, because the fixed costs are there even when nothing is made. Each unit adds $6, so the line reaches $68,000 at 8,000 units.',
      'Draw revenue from zero. Each unit brings in $10, so the line reaches $80,000 at 8,000 units.',
      'Mark the point where revenue crosses total costs. This is break-even: 5,000 units and $50,000. To the left is a loss. To the right is a profit.',
      'Mark actual sales, 7,000 units here. The gap back to break-even is the margin of safety: 7,000 − 5,000 = 2,000 units. Sales can fall that far before there is a loss.'
    ]);
    let trying = false, timer = 0;
    const cells = {}, cell = (id, name) => { cells[id] = { v:el('dd'), w:el('dd', { className:'dg-work' }), n:el('dt', { textContent:name }) }; return el('div', {}, cells[id].n, cells[id].v, cells[id].w); };
    const results = el('dl', { className:'dg-results' }, cell('u', 'Break-even output'), cell('r', 'Break-even revenue'), cell('m', 'Margin of safety'), cell('p', 'Profit'));
    const why = el('p', { className:'dg-why' }), quiet = el('p', { className:'sr-only' });
    quiet.setAttribute('role', 'status'); quiet.setAttribute('aria-live', 'polite');
    const c = {
      p:slider('Price per unit', 1, 20, .5, NOTES.p, money, update), v:slider('Variable cost per unit', 0, 15, .5, NOTES.v, money, update),
      f:slider('Fixed costs', 1000, 50000, 1000, NOTES.f, money, update), s:slider('Actual sales', 0, 12000, 100, NOTES.s, n => num(n) + ' units', update)
    };
    const reset = button('Reset', '', () => { for (const n in c) c[n].to(NOTES[n]); update(); });
    const panel = el('div', { className:'dg-try', hidden:true }, el('div', { className:'dg-sliders' }, c.p.node, c.v.node, c.f.node, c.s.node), results, why, el('div', { className:'dg-row' }, reset), quiet);
    const tryIt = button('Try changing it', '', () => { move.ask(); setTry(!trying); });
    S.first.append(tryIt); S.ui.append(panel);
    S.opener.setAttribute('aria-expanded', 'false'); tryIt.setAttribute('aria-expanded', 'false');

    function put(id, v, w){ cells[id].v.textContent = v; cells[id].w.textContent = w; }
    function update(){
      const o = { p:c.p.value(), v:c.v.value(), f:c.f.value(), s:c.s.value() }, m = chart.draw(o);
      if (m.units === null){
        put('u', 'Never', money(o.p) + ' − ' + money(o.v) + ' = ' + money(m.each) + ' a unit');
        put('r', 'None', 'there is no break-even point'); put('m', 'None', 'there is no break-even point');
      } else {
        put('u', num(m.units) + ' units', money(o.f) + ' ÷ ' + money(m.each) + (m.whole ? '' : ', rounded up'));
        put('r', money(m.revenue), num(m.units) + ' × ' + money(o.p));
        put('m', (m.safety < 0 ? '−' : '') + num(Math.abs(m.safety)) + ' units', num(o.s) + ' − ' + num(m.units));
      }
      cells.p.n.textContent = m.profit < 0 ? 'Loss' : 'Profit';
      cells.p.v.className = m.profit < 0 ? 'bad' : m.profit > 0 ? 'good' : '';
      put('p', money(Math.abs(m.profit)), '(' + num(o.s) + ' × ' + money(m.each) + ') − ' + money(o.f));
      why.textContent = m.units === null
        ? (m.each < 0 ? 'The price is lower than the variable cost, so every unit sold makes the loss bigger. The business can never break even.'
                      : 'The price only covers the variable cost, so nothing is left to pay the fixed costs. The business can never break even.')
        : 'Each unit sold leaves ' + money(m.each) + ' to pay the fixed costs. ' +
          (m.profit > 0 ? 'Sales are past break-even, so the business makes a profit.' : m.profit < 0 ? 'Sales are ' + num(-m.safety) + ' units short of break-even, so the business makes a loss.' : 'Sales are exactly at break-even, so profit is zero.') +
          (m.units > 20000 ? ' Break-even is too far to the right to fit on this chart.' : '');
      clearTimeout(timer);
      timer = setTimeout(() => { quiet.textContent = cells.u.n.textContent + ': ' + cells.u.v.textContent + '. ' + cells.m.n.textContent + ': ' + cells.m.v.textContent + '. ' + cells.p.n.textContent + ': ' + cells.p.v.textContent + '.'; }, 700);
    }
    function setTry(yes){
      if (yes && S.step()) S.go(0);
      trying = yes; panel.hidden = !yes;
      tryIt.setAttribute('aria-expanded', yes); S.ui.classList.toggle('is-open', yes || S.step() > 0);
      clearTimeout(timer); quiet.textContent = '';
      if (yes) update(); else chart.notes();
    }
    /* the two buttons open and close their own panel, one at a time */
    S.opener.addEventListener('click', () => { if (trying) { setTry(false); S.ui.classList.add('is-open'); } sync(); });
    tryIt.addEventListener('click', sync);
    function sync(){ S.opener.setAttribute('aria-expanded', S.step() > 0); }
    return { fit:chart.fit, reset(){ for (const n in c) c[n].to(NOTES[n]); if (trying) setTry(false); S.reset(); sync(); } };
  }

  /* ── 5. CRITICAL PATH ─────────── */
  function figurePath(fig){
    const svg = $('svg.dg', fig);
    svg.append(svgEl('text', { x:98, y:186, dy:'1.3em', 'text-anchor':'middle', class:'d-b dg-extra dg-off', 'data-s':7 }, 'float 1'),
      svgEl('text', { x:240, y:78, dy:'-1.25em', 'text-anchor':'middle', class:'d-b dg-extra dg-off', 'data-s':7 }, 'float 1'));
    return stepper(fig, [
      'Each arrow is an activity, with its time in days. Each circle is a point where activities finish and the next ones can start.',
      'Forward pass: fill in the earliest start times from left to right. Node 1 is 0. Node 2 is 0 + 3 = 3.',
      'Two activities meet at node 3: 0 + 4 = 4 and 3 + 2 = 5. Take the largest, 5, because both must be finished.',
      'Node 4 is 3 + 4 = 7 or 5 + 3 = 8, so 8. Node 5 is 8 + 2 = 10. The shortest project time is 10 days.',
      'Backward pass: fill in the latest finish times from right to left. Node 5 is 10. Node 4 is 10 − 2 = 8.',
      'Node 3 is 8 − 3 = 5. Node 2 is 5 − 2 = 3 or 8 − 4 = 4. Take the smallest, 3. Node 1 is 3 − 3 = 0 or 5 − 4 = 1, so 0.',
      'Float = LFT − duration − EST. For B it is 5 − 4 − 0 = 1 day. For D it is 8 − 4 − 3 = 1 day. The others have none.',
      'The activities with no float are the critical path: A, C, E and F. If one of them is late, the whole project is late.'
    ]);
  }

  /* ── 6. GANTT CHART: the same project, with one task made late ─────────── */
  const TASKS = { A:{ d:3, after:[] }, B:{ d:4, after:[] }, C:{ d:2, after:['A'] }, D:{ d:4, after:['A'] }, E:{ d:3, after:['B', 'C'] }, F:{ d:2, after:['D', 'E'] } };
  const IDS = Object.keys(TASKS);
  function plan(task, late){
    const lag = id => id === task ? late : 0, t = {};
    IDS.forEach(id => { const s = Math.max(0, ...TASKS[id].after.map(a => t[a].end)) + lag(id); t[id] = { start:s, end:s + TASKS[id].d }; });
    const finish = Math.max(...IDS.map(id => t[id].end));
    [...IDS].reverse().forEach(id => {
      const next = IDS.filter(n => TASKS[n].after.includes(id));
      t[id].latest = next.length ? Math.min(...next.map(n => t[n].latest - TASKS[n].d - lag(n))) : finish;
      t[id].float = t[id].latest - t[id].end;
    });
    return { t, finish };
  }
  function figureGantt(fig){
    const svg = $('svg.dg', fig), base = plan('', 0), { ui, say } = controls(fig);
    const grid = $('[data-k="grid"]', svg), keys = $$('[data-k="key"]', svg), tick = d => $('[data-k="d' + d + '"]', svg);
    const home = svg.innerHTML;
    let open = false, pick = 'B', late, buttons;
    const opener = button('Make a task late', '', () => { move.ask(); start(); buttons.B.focus({ preventScroll:true }); });
    const first = el('div', { className:'dg-row' }, opener);
    const choose = el('div', { className:'dg-row dg-pick' });
    choose.setAttribute('role', 'group'); choose.setAttribute('aria-label', 'Which task is late?');
    buttons = {};
    IDS.forEach(id => { buttons[id] = button(id, '', () => { pick = id; draw(); }); buttons[id].setAttribute('aria-label', 'Task ' + id); choose.append(buttons[id]); });
    late = slider('Days late', 0, 4, 1, 0, days, draw);
    const key = el('p', { className:'dg-key' });
    key.innerHTML = '<span><i class="k-bar k-c"></i>No spare time (critical)</span><span><i class="k-bar"></i>Has spare time</span><span><i class="k-float"></i>Spare time (float)</span>';
    const close = button('Put it back', '', () => { stop(); opener.focus({ preventScroll:true }); });
    const panel = el('div', { className:'dg-try', hidden:true }, key, el('p', { className:'dg-name', textContent:'Which task is late?' }), choose, late.node, el('div', { className:'dg-row' }, close));
    ui.append(first, say, panel);

    const SPAN = 14, x = d => Math.round((54 + 364 / SPAN * d) * 10) / 10, y = i => 4 + 31 * i;
    function draw(){
      const now = plan(pick, late.value()), L = late.value(), id0 = base.t[pick].float;
      IDS.forEach((id, i) => {
        const t = now.t[id], bar = svg.querySelector('[data-task="' + id + '"]'), f = svg.querySelector('[data-float="' + id + '"]'), g = svg.querySelector('[data-ghost="' + id + '"]');
        set(bar, { x:x(t.start), width:Math.round((x(t.end) - x(t.start)) * 10) / 10, class:t.float ? 'a-bar' : 'a-c' });
        set(f, { d:t.float ? `M${x(t.end) + 2} ${y(i) + 10}H${x(t.latest)}M${x(t.latest)} ${y(i) + 4}V${y(i) + 16}` : 'M0 0' });
        const moved = t.start !== base.t[id].start;
        set(g, { x:x(base.t[id].start), width:x(base.t[id].end) - x(base.t[id].start) }); g.classList.toggle('dg-gone', !moved);
        buttons[id].setAttribute('aria-pressed', id === pick);
      });
      set(svg.querySelector('[data-k="end"]'), { d:`M${x(now.finish)} 0V188` });
      set(svg.querySelector('[data-k="was"]'), { d:now.finish > 10 ? `M${x(10)} 0V188` : 'M0 0' });
      for (let d = 0; d <= SPAN; d++) svg.querySelector('[data-k="d' + d + '"]').classList.toggle('is-end', d === now.finish);
      const others = IDS.filter(id => id !== pick && now.t[id].start !== base.t[id].start), task = 'Task ' + pick;
      const has = id0 ? 'had only ' + days(id0) + ' of spare time' : 'had no spare time';
      say.textContent = !L ? task + (id0 ? ' has ' + days(id0) + ' of spare time (float). Move the slider to make it late.' : ' has no spare time. Move the slider to make it late.')
        : now.finish === 10 ? task + ' is ' + days(L) + ' late. That uses up its spare time, but no other task moves. The project still ends on day 10.'
        : task + ' is ' + days(L) + ' late and ' + has + '. ' + (others.length ? (others.length > 1 ? 'Tasks ' : 'Task ') + list(others) + (others.length > 1 ? ' start' : ' starts') + ' late too. ' : '') + 'The project now ends on day ' + now.finish + ', not day 10.';
    }
    function start(){
      open = true; pick = 'B'; late.to(0);
      const g = $('[data-k="grid"]', svg); g.replaceChildren();
      for (let d = 0; d <= SPAN; d++) g.append(svgEl('line', { x1:x(d), x2:x(d), y1:0, y2:188, class:'l l-grid' }));
      $$('[data-k="key"]', svg).forEach(n => n.classList.add('dg-gone'));
      const days0 = $('[data-k="d10"]', svg);
      for (let d = 0; d <= SPAN; d++){
        let n = $('[data-k="d' + d + '"]', svg);
        if (!n){ n = days0.cloneNode(); n.textContent = d; n.dataset.k = 'd' + d; days0.after(n); }
        n.setAttribute('x', x(d));
      }
      g.after(svgEl('path', { class:'l l-q l-dash', 'data-k':'was', d:'M0 0' }), svgEl('path', { class:'l l-k', 'data-k':'end', d:'M0 0' }));
      IDS.forEach((id, i) => {
        const bar = $('[data-task="' + id + '"]', svg);
        bar.before(svgEl('rect', { class:'l l-q l-dot', 'data-ghost':id, y:y(i), height:20, rx:2, width:0, x:0 }));
        if (!$('[data-float="' + id + '"]', svg)) bar.after(svgEl('path', { class:'l l-k', 'data-float':id, d:'M0 0' }));
      });
      first.hidden = true; panel.hidden = false; ui.classList.add('is-open');
      draw();
    }
    function stop(){
      if (!open) return;
      open = false; svg.innerHTML = home; say.textContent = '';
      first.hidden = false; panel.hidden = true; ui.classList.remove('is-open');
    }
    return { reset:stop };
  }

  /* ── 7. ORGANISATION CHARTS: one idea at a time ─────────── */
  function figureOrg(fig){
    const box = $('.dg-org', fig), { ui, say } = controls(fig), made = [];
    const ideas = {
      levels:['Levels of hierarchy', 'Levels of hierarchy are the layers of authority from top to bottom. The tall chart has 4. The flat chart has 2.'],
      span:['Span of control', 'The span of control is the number of people who report directly to one manager. It is 2 in the tall chart and 7 in the flat chart.'],
      chain:['Chain of command', 'The chain of command is the line of authority. Orders pass down it and information passes up. It has 4 people in the tall chart and only 2 in the flat chart, so messages travel faster there.']
    };
    const b = {};
    const row = el('div', { className:'dg-row' });
    row.setAttribute('role', 'group'); row.setAttribute('aria-label', 'Highlight on the charts');
    for (const id in ideas){ b[id] = button(ideas[id][0], '', () => show(box.dataset.show === id ? '' : id)); b[id].setAttribute('aria-pressed', 'false'); row.append(b[id]); }
    ui.append(row, say);
    /* bands behind each layer, only seen with "Levels of hierarchy" */
    $$('svg.dg', box).forEach(svg => {
      const n = Math.max(...$$('[data-lv]', svg).map(r => +r.dataset.lv)), at = $('.l', svg);
      for (let i = n - 1; i >= 0; i--){ const r = svgEl('rect', { x:66, y:27 + 52 * i, width:286, height:31, rx:2, class:'a2 dg-band' }); at.before(r); made.push(r); }
    });
    function show(id){
      if (id) box.dataset.show = id; else delete box.dataset.show;
      for (const n in b) b[n].setAttribute('aria-pressed', n === id);
      say.textContent = id ? ideas[id][1] : '';
      ui.classList.toggle('is-open', !!id);
    }
    return { reset:() => show('') };
  }

  /* ── 8. WHICH FIGURE GETS WHAT ─────────── */
  const FIGURES = {
    breakeven:figureBreakEven, cpa:figurePath, gantt:figureGantt, org:figureOrg,
    tree:fig => stepper(fig, [
      'Draw the tree from left to right. Start with a square, which means a decision.',
      'Draw one branch for each option. Write what it costs under the line.',
      'End each branch with a circle, which means chance. Draw a line for each possible result, with its probability and the money it brings in. The probabilities from one circle add up to 1.',
      'Now work from right to left. Multiply each amount by its probability and add them up: (0.6 × 500) + (0.4 × 100) = 340. The expected value of launching is $340k.',
      'Do the same for the other circle: (0.7 × 250) + (0.3 × 90) = 202. The expected value of improving is $202k.',
      'Take away the cost of each option. Launch: 340 − 200 = $140k. Improve: 202 − 80 = $122k.',
      'Choose the option with the higher net value: launch, at $140k. Draw two short lines across the branch you reject.'
    ]),
    stock:fig => stepper(fig, [
      'Draw the axes. Time in weeks goes along the bottom and the stock level goes up the side.',
      'Mark the buffer stock, 200 units. It is kept in case a delivery is late or demand jumps.',
      'Mark the maximum stock, 800 units. This is the most the business wants to hold.',
      'Stock starts at 800 and is used at 100 units a week, so the line slopes down.',
      'Mark the reorder level: (100 × 2) + 200 = 400 units. Stock reaches 400 in week 4, so the order is placed then.',
      'The lead time is 2 weeks, so the delivery arrives in week 6. Stock has just reached the buffer.',
      'The delivery is the reorder quantity: 800 − 200 = 600 units. Stock jumps back to 800 and the pattern repeats.'
    ]),
    forecast:fig => stepper(fig, [
      'Plot the actual sales for each quarter. They go up and down with the seasons.',
      'Add the trend, which is the centred moving average. It smooths out the seasons. Here it rises by $2k each quarter.',
      'Carry the trend line on to Year 4 quarter 1. It reaches 79, which means $79k.',
      'Quarter 1 is usually 15 below the trend. So the forecast is 79 − 15 = $64k.'
    ])
  };
  const live = new WeakMap();
  let watcher = null;
  BM.on('pageshow', ({ el:page }) => {
    $$('.diagram-wrap[data-dg]', page).forEach(fig => {
      if (!live.has(fig)) live.set(fig, FIGURES[fig.dataset.dg] ? FIGURES[fig.dataset.dg](fig) : null);
    });
    const boxes = $$('.dg-scroll', page);
    const check = box => { const f = live.get(box.parentNode); if (f && f.fit) f.fit(); checkScroll(box); };
    boxes.forEach(check);
    if ('ResizeObserver' in window && boxes.length){
      watcher = new ResizeObserver(seen => seen.forEach(e => check(e.target)));
      boxes.forEach(b => watcher.observe(b));
    }
  });
  BM.on('pagehide', ({ el:page }) => {
    move.finish();
    if (watcher){ watcher.disconnect(); watcher = null; }
    $$('.diagram-wrap[data-dg]', page).forEach(fig => { const f = live.get(fig); if (f) f.reset(); });
  });
})();
