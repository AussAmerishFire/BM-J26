/* Small reading helpers: scrolling tables you can reach by keyboard, aligned negatives,
   open and close all answers, answers printed in full. */
(function(){
  'use strict';
  const { $, $$, on, cleanText } = window.BM;
  const SCROLLERS = '.tbl-wrap,.statement,.diagram-wrap';

  /* ── 1. (4,000) in a money column: mark it so the bracket hangs and the digits line up ── */
  $$('td.num-col').forEach(td => { if (/^\(.*\)$/.test(td.textContent.trim())) td.classList.add('neg'); });

  /* ── 2. boxes that scroll sideways ── */
  function nameFor(box){
    const own = $('.title', box);
    if (own) return cleanText(own);
    let name = '';
    for (const h of $$('h1,h2,h3', box.closest('.page'))){
      if (h.compareDocumentPosition(box) & Node.DOCUMENT_POSITION_FOLLOWING) name = cleanText(h); else break;
    }
    return name;
  }
  function addHint(box){
    if (box._hint) return;
    const p = document.createElement('p');
    p.className = 'scroll-hint'; p.setAttribute('aria-hidden', 'true');
    p.innerHTML = '<svg viewBox="0 0 20 10" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 1.5 1 5l3.5 3.5M15.5 1.5 19 5l-3.5 3.5M1 5h18"/></svg>Scroll sideways to see it all';
    box.prepend(p); box._hint = p;
  }
  function edge(box){ box.classList.toggle('more-right', box.scrollLeft + box.clientWidth < box.scrollWidth - 2); }
  /* Measure every box first and change them afterwards: taking turns makes the browser lay the page out again each time */
  function look(box){
    const room = box ? box.clientWidth : 0;
    if (!room) return null;                             // on a hidden page or in a closed fold
    const over = box.scrollWidth > room + 1, first = over && !box._over ? $('tr > td:first-child', box) : null;
    return { box, over, more:box.scrollLeft + room < box.scrollWidth - 2,
             // keep the row names in view, unless they would fill the screen or are only figures
             stick:!!first && first.parentElement.children.length > 2 && first.offsetWidth < room * .45 };
  }
  function change({ box, over, more, stick }){
    if (over && !box._over){
      const what = nameFor(box);
      box.tabIndex = 0;
      box.setAttribute('role', 'region');
      box.setAttribute('aria-label', (what ? what + ', ' : '') + 'scrolls sideways');
      if (!box.matches('.diagram-wrap')) addHint(box);
      if (stick) box.classList.add('stick-first');
    } else if (!over && box._over){
      ['tabindex', 'role', 'aria-label'].forEach(a => box.removeAttribute(a));
      box.classList.remove('stick-first');
      if (box._hint){ box._hint.remove(); box._hint = null; }
    }
    box._over = over;
    box.classList.toggle('more-right', over && more);
  }
  const check = boxes => Array.from(new Set(boxes), look).filter(Boolean).forEach(change);
  $$(SCROLLERS).forEach(box => box.addEventListener('scroll', () => edge(box), { passive:true }));
  const watch = 'ResizeObserver' in window ? new ResizeObserver(list => check(list.map(e => e.target.closest(SCROLLERS)))) : null;
  on('pageshow', ({ el }) => {
    if (watch) watch.disconnect();
    const boxes = $$(SCROLLERS, el);
    check(boxes);
    if (watch) boxes.forEach(box => { watch.observe(box); const inner = $('table,svg', box); if (inner) watch.observe(inner); });
  });

  /* ── 3. open or close every answer on a page ── */
  $$('.page').forEach(page => {
    const all = $$('details.qa', page);
    if (all.length < 3) return;
    const row = document.createElement('div'), btn = document.createElement('button');
    row.className = 'qa-tools'; btn.type = 'button'; btn.className = 'btn quiet'; row.append(btn);
    all[0].before(row);
    const allOpen = () => all.every(d => d.open);
    const label = () => { btn.textContent = allOpen() ? 'Close all answers' : 'Open all answers'; };
    btn.addEventListener('click', () => { const open = !allOpen(); all.forEach(d => { d.open = open; }); label(); });
    all.forEach(d => d.addEventListener('toggle', label));
    label();
  });

  /* ── 4. print the answers too, then fold them again ── */
  let opened = [];
  window.addEventListener('beforeprint', () => { opened = $$('.page.active details.qa:not([open])'); opened.forEach(d => { d.open = true; }); });
  window.addEventListener('afterprint', () => { opened.forEach(d => { d.open = false; }); opened = []; });
})();
