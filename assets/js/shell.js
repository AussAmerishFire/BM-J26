/* Sidebar, phone top bar and panels, section lists, previous and next, reading progress, place keeping.
   Adds BM.sections(pageId) -> [{id, el, num, title, off, part}]. */
(function(){
  'use strict';
  const { $, $$, info, headings, cleanText, isOff, on, theme } = window.BM;
  const doc = document.documentElement;
  const sidebar = $('#sidebar'), navBox = $('#sidebar .nav'), scrim = $('#scrim'), menuBtn = $('#menu-btn');
  const secBtn = $('#sec-btn'), secPanel = $('#sec-panel'), progress = $('#progress'), totop = $('#totop');
  const phone = window.matchMedia('(max-width:900px)');
  const order = $$('.nav-item').map(a => a.dataset.page);
  const make = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
  const unitClass = id => info[id].u ? 'u' + info[id].u : '';

  /* ── 1. one description of every page's sections, used by the sidebar, the phone panel, the page top and search ── */
  const offNumbers = new Set($$('.section-title[data-off] .s-num').map(s => s.textContent.trim()));
  const known = {};
  function sections(id){
    return known[id] = known[id] || headings(id).map(el => {
      const pill = $('.s-num', el), num = pill ? pill.textContent.replace(/\s+/g, '') : '';
      const title = cleanText(el).replace(/^\d\.\d+(\s*\/\s*\d\.\d+)?\s+/, '');
      const off = isOff(el) || !!$('.off-tag', el) || (!!num && num.split('/').every(n => offNumbers.has(n)));
      return { id:el.id, el, num, title, off, part:el.classList.contains('part-head') };
    });
  }
  window.BM.sections = sections;

  function sectionList(id, cls){
    const ul = make('ul', cls); let last = '';
    sections(id).forEach(s => {
      const li = make('li', s.part ? 'part' : s.off ? 'off' : ''), a = make('a');
      a.href = '#' + s.id;
      if (s.num) a.append(make('span', 'n' + (s.num === last ? ' same' : ''), s.num.replace('/', '/\u200b')), ' ');   // a double number may wrap
      const t = make('span', 't', s.title);
      if (s.off) t.append(' ', make('span', 'off-note', 'Not on the revised syllabus'));
      a.append(t); li.append(a); ul.append(li); last = s.num;
    });
    return ul;
  }

  /* ── 2. the top and the end of every page ── */
  order.forEach((id, i) => {
    if (id === 'home') return;
    const pg = window.BM.page(id), start = $('.page-subtitle', pg) || $('.page-title', pg);
    if (start && sections(id).length > 2 && !$('.toc', pg)){
      const box = make('nav', 'on-page'); box.setAttribute('aria-label', 'On this page');
      box.append(make('div', 'on-page-label', 'On this page'), sectionList(id));
      /* Definitions and Formula sheet: testing yourself comes first, then the list */
      const test = $('[data-mount="flashcards"],[data-mount="formula-quiz"]', pg);
      (test || start).after(box);
    }
    const ends = make('nav', 'page-ends'); ends.setAttribute('aria-label', 'Previous and next page');
    [[order[i - 1], 'Previous'], [order[i + 1], 'Next']].forEach(([to, word]) => {
      if (!to) return;
      const a = make('a', 'end-' + word.toLowerCase() + ' ' + unitClass(to)); a.href = '#' + to;
      a.append(make('span', 'end-word', word), ' ', make('span', 'end-name', info[to].name));
      ends.append(a);
    });
    pg.append(ends);
  });

  /* ── 3. phone menu: the sidebar as a panel. Everything behind it is inert, so focus stays inside ── */
  const behind = ['.skip', '#topbar', '#main', '#totop'].map(s => $(s)).filter(Boolean);
  const menuOpen = () => sidebar.classList.contains('open');
  function openMenu(){
    sidebar.classList.add('open'); scrim.classList.add('on'); menuBtn.setAttribute('aria-expanded', 'true');
    behind.forEach(x => { x.inert = true; });
    const here = $('.nav-item[aria-current]', sidebar) || $('.nav-item', sidebar);
    navBox.scrollTop += here.getBoundingClientRect().top - navBox.getBoundingClientRect().top - 90;
    here.focus({ preventScroll:true }); edges();
  }
  function closeMenu(refocus){
    if (!menuOpen()) return;
    sidebar.classList.remove('open'); scrim.classList.remove('on'); menuBtn.setAttribute('aria-expanded', 'false');
    behind.forEach(x => { x.inert = false; });
    if (refocus !== false) menuBtn.focus({ preventScroll:true });
  }
  menuBtn.addEventListener('click', openMenu);
  $('#menu-close').addEventListener('click', closeMenu);
  scrim.addEventListener('click', closeMenu);
  sidebar.addEventListener('click', e => { if (e.target.closest('a[href]') && !e.ctrlKey && !e.metaKey && !e.shiftKey) closeMenu(); });
  sidebar.addEventListener('keydown', e => {
    if (e.key !== 'Tab' || !menuOpen()) return;
    const stops = $$('a[href],button,input:checked', sidebar).filter(x => x.offsetParent);
    const edge = e.shiftKey ? stops[0] : stops[stops.length - 1];
    if (document.activeElement === edge){ e.preventDefault(); (e.shiftKey ? stops[stops.length - 1] : stops[0]).focus(); }
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeMenu(); });
  phone.addEventListener('change', () => { closeMenu(false); closeSections(); tick(); });
  window.BM.closeMenu = closeMenu;

  /* ── 4. phone section list ── */
  function openSections(){
    const box = $('.sec-scroll', secPanel); box.textContent = '';
    const ul = sectionList(page, 'sec-list ' + unitClass(page)); box.append(ul);
    markLinks(ul);
    secPanel.showModal(); secBtn.setAttribute('aria-expanded', 'true');
    const here = $('[aria-current]', ul) || $('a', ul);
    here.focus({ preventScroll:true });
    box.scrollTop += here.getBoundingClientRect().top - box.getBoundingClientRect().top - box.clientHeight / 3;
  }
  function closeSections(){ if (secPanel.open) secPanel.close(); secBtn.setAttribute('aria-expanded', 'false'); }
  secBtn.addEventListener('click', openSections);
  secPanel.addEventListener('close', () => secBtn.setAttribute('aria-expanded', 'false'));
  secPanel.addEventListener('click', e => {
    if (e.target === secPanel || e.target.closest('[data-close]') || (e.target.closest('a[href]') && !e.ctrlKey && !e.metaKey && !e.shiftKey)) closeSections();
  });

  /* ── 5. which section is being read ── */
  let page = null, here = null, jump = null, lastY = 0;
  const markLinks = root => $$('a', root).forEach(a => {
    const is = !!here && a.getAttribute('href') === '#' + here.id;
    a.classList.toggle('on', is);
    is ? a.setAttribute('aria-current', 'location') : a.removeAttribute('aria-current');
  });
  /* While a test round is running the study tools hide the notes: a heading with no box is not a place to be */
  const shown = s => s.el.getClientRects().length > 0;
  const sectionOf = el => sections(page).reduce((found, s) => s.el === el || (s.el.compareDocumentPosition(el) & 4) ? s : found, null);

  /* The reading line sits near the top. Over the last screen of a page it slides to the bottom,
     so short last sections, which can never reach the top, still get their turn. */
  function measure(){
    const view = window.innerHeight, max = doc.scrollHeight - view, top = (phone.matches ? 58 : 0) + 110;
    const span = Math.min(view, max), t = span > 0 ? Math.min(1, Math.max(0, (window.scrollY - (max - span)) / span)) : 0;
    const line = top + t * (view - top);
    let now = null;
    for (const s of sections(page).filter(shown)){ if (s.el.getBoundingClientRect().top < line) now = s; else break; }
    return now;
  }
  function keepInView(link){
    if (!link || phone.matches) return;
    const r = link.getBoundingClientRect(), b = navBox.getBoundingClientRect();
    if (r.top < b.top + 48) navBox.scrollTop -= b.top + 48 - r.top;
    else if (r.bottom > b.bottom - 48) navBox.scrollTop += r.bottom - b.bottom + 48;
  }
  const edges = () => {
    navBox.classList.toggle('more-up', navBox.scrollTop > 2);
    navBox.classList.toggle('more-down', navBox.scrollTop + navBox.clientHeight < navBox.scrollHeight - 2);
  };
  navBox.addEventListener('scroll', edges, { passive:true });

  function showSection(s, force){
    if (s === here && !force) return;
    here = s;
    const sub = $('.nav-sub'); if (sub){ markLinks(sub); keepInView($('.on', sub)); }
    $('.tb-page', secBtn).textContent = info[page].name;
    $('.tb-sec', secBtn).textContent = s ? (s.num ? s.num + ' ' : '') + s.title : '';
    secBtn.classList.toggle('deep', !!s);
    secBtn.setAttribute('aria-label', 'Sections on this page. You are at: ' + (s ? (s.num ? s.num + ' ' : '') + s.title : info[page].name));
  }
  const cssProgress = window.CSS && CSS.supports('animation-timeline: scroll()');
  function tick(){
    if (!page) return;
    const y = window.scrollY, max = doc.scrollHeight - window.innerHeight;
    if (!cssProgress) progress.style.transform = 'scaleX(' + (max > 0 ? Math.min(1, y / max) : 0) + ')';
    if (Math.abs(y - lastY) > 4 || y < 900){ totop.classList.toggle('show', y > 900 && (y < lastY || y > max - 300)); lastY = y; }
    /* After a jump the place asked for counts as "here" until the reader scrolls away from it */
    if (jump && jump.y !== null && Math.abs(y - jump.y) > 24) jump = null;
    showSection(jump && (!jump.section || shown(jump.section)) ? jump.section : measure());
  }
  function jumpedTo(section){ jump = { section, y:null }; rested(); landed(); tick(); }
  const landed = () => { lastY = window.scrollY; totop.classList.remove('show'); };     // "Back to top" is for a reader who turns back, not for a jump
  let restTimer = 0;
  const rested = () => { clearTimeout(restTimer); restTimer = setTimeout(() => { if (jump && jump.y === null) jump.y = window.scrollY; }, 160); };
  const interrupt = () => { if (jump && jump.y === null) jump.y = window.scrollY; };
  ['wheel', 'touchmove'].forEach(t => window.addEventListener(t, interrupt, { passive:true }));

  let waiting = false;
  window.addEventListener('scroll', () => {
    remember();
    if (jump && jump.y === null) rested();
    if (!waiting){ waiting = true; requestAnimationFrame(() => { waiting = false; tick(); }); }
  }, { passive:true });
  window.addEventListener('resize', () => { showBlock(); keepInView($('.nav-sub .on')); tick(); edges(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) tick(); });
  if (window.ResizeObserver) new ResizeObserver(() => tick()).observe($('#main'));   // notes folded out
  const pageState = new MutationObserver(() => tick());                              // a test round hides or shows the notes
  $$('.page').forEach(p => pageState.observe(p, { attributes:true, attributeFilter:['class'] }));

  on('pageshow', ({ id }) => {
    page = id; here = null; jump = null; lastY = 0;
    $$('.nav-sub').forEach(x => x.remove());
    $$('.nav-item').forEach(a => {
      const is = a.dataset.page === id;
      a.parentNode.classList.toggle('here', is);
      is ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current');
      if (is && sections(id).length > 1) a.after(sectionList(id, 'nav-sub'));
    });
    const list = sections(id).length > 1;
    secBtn.hidden = !list; $('.tb-logo').hidden = list;
    progress.className = unitClass(id);
    showBlock(); showSection(null, true); tick(); edges();
  });
  function showBlock(){                        // the whole open tab in view if it fits, otherwise its start
    if (phone.matches || !page) return;
    const li = $('li.here', navBox).getBoundingClientRect(), b = navBox.getBoundingClientRect();
    if (li.bottom > b.bottom || li.top < b.top) navBox.scrollTop += Math.min(li.bottom - b.bottom + 24, li.top - b.top - 48);
  }
  on('arrive', ({ el }) => jumpedTo(sectionOf(el)));

  function toTop(){
    window.scrollTo(0, 0); jump = null; tick();
    const h = $('.page-title,h1', window.BM.page(page)); if (!h) return;
    h.setAttribute('tabindex', '-1'); h.focus({ preventScroll:true });
  }
  totop.addEventListener('click', toTop);

  /* Skip link: move focus into the text without touching the address */
  const skip = $('.skip');
  if (skip) skip.addEventListener('click', e => {
    e.preventDefault(); e.stopPropagation();
    const to = (here && here.el) || $('.page-title,h1', window.BM.page(page)); if (!to) return;
    to.setAttribute('tabindex', '-1'); to.focus({ preventScroll:true });
    to.scrollIntoView({ block:'start', behavior:'instant' });
  });

  /* ── 6. Back, Forward and refresh return the reader to where they were ──
     Every history entry gets a key. The place is the paragraph, row or card at the reading line, and how far into it the line is,
     so it survives a change of width or font. The section heading is the fallback. */
  const SPOTS = 'bm:spots';
  let spots = {}, entry = null, entryHash = '', moved = false, width = window.innerWidth;
  const pressed = {};                          // the link used on each entry, so focus can return to it
  try { spots = JSON.parse(sessionStorage.getItem(SPOTS)) || {}; } catch (e) {}
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
  const BLOCKS = 'p,li,tr,dt,dd,summary,h1,h2,h3,h4,h5,.def-card,.formula-block,.case-box,.diagram-wrap', ADDED = '[data-mount],.on-page,.page-ends,.scroll-hint';
  const blockOf = new WeakMap();               // place -> its element, while the page stays loaded
  const readingLine = () => (phone.matches ? 58 : 0) + 64;
  /* Asks the browser what is at the reading line, so the cost does not grow with the page */
  function blockAtLine(line){
    const pg = window.BM.page(page), r = pg.getBoundingClientRect(), x = r.left + r.width * .3;
    for (const d of [0, 16, -16, 32, -32, 52, -52, 76, 104, 136]){
      const hit = document.elementFromPoint(x, line + d), b = hit && pg.contains(hit) && !hit.closest(ADDED) && hit.closest(BLOCKS);
      if (b && pg.contains(b)) return b;
    }
    return null;
  }
  function remember(force){
    if (!entry || !page || window.innerWidth !== width || (force !== true && location.hash !== entryHash)) return;
    const old = spots[entry], y = window.scrollY, line = readingLine(), b = blockAtLine(line);
    if (!b && old && old.page === page && Math.abs(old.y - y) < 1) return;       // a panel covers the page: the place has not changed
    const s = here && shown(here) ? here : null, spot = { page, y, sec:s ? s.id : null, dy:s ? s.el.getBoundingClientRect().top : 0, here:here ? here.id : null };
    if (b){
      const r = b.getBoundingClientRect(), into = (line - r.top) / r.height;
      if (into >= 0 && into <= 1) spot.into = into; else spot.off = r.top - line;
      blockOf.set(spot, b);
    }
    spots[entry] = spot;
  }
  const blocksIn = id => $$(BLOCKS, window.BM.page(id)).filter(b => !b.closest(ADDED)), sign = b => b.textContent.trim().slice(0, 40);
  function findBlock(spot){
    let b = blockOf.get(spot);
    if (!b && spot.i >= 0){                    // after a refresh: same position, same first words
      const all = blocksIn(spot.page); b = all[spot.i];
      if (!b || sign(b) !== spot.t) b = all.map((x, i) => [x, Math.abs(i - spot.i)]).filter(x => sign(x[0]) === spot.t).sort((p, q) => p[1] - q[1]).map(x => x[0])[0];
      if (b) blockOf.set(spot, b);
    }
    return b && b.isConnected && b.getClientRects().length ? b : null;
  }
  on('pagehide', () => remember(true));
  function save(){
    const keys = Object.keys(spots), all = {}; keys.slice(0, Math.max(0, keys.length - 60)).forEach(k => delete spots[k]);
    Object.values(spots).forEach(s => { const b = blockOf.get(s); if (b){ s.i = (all[s.page] = all[s.page] || blocksIn(s.page)).indexOf(b); s.t = sign(b); } });
    try { sessionStorage.setItem(SPOTS, JSON.stringify(spots)); } catch (e) {}
  }
  window.addEventListener('pagehide', () => { remember(); save(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden){ remember(); save(); } });
  ['click', 'keydown'].forEach(t => document.addEventListener(t, e => {
    if (t === 'keydown' && e.key !== 'Enter') return;
    remember();
    const a = e.target.closest && e.target.closest('a[href^="#"]'); if (a && entry) pressed[entry] = a;
  }, true));

  /* The reader moved if the page scrolled while its height stayed the same. Otherwise the layout moved under them */
  let height = 0, ownY = 0, at = null, until = 0;
  window.addEventListener('scroll', () => {
    const h = doc.scrollHeight; if (h === height && Math.abs(window.scrollY - ownY) > 2) moved = true; height = h;
  }, { passive:true });
  /* Keeps one place while the layout settles: after a load (web fonts) or a change of width (a turned phone), until the reader moves */
  function hold(){
    if (!moved && at && at.page === page && location.hash === entryHash && performance.now() < until){ putBack(at); tick(); }
    height = doc.scrollHeight;
  }
  window.addEventListener('resize', () => {
    if (window.innerWidth === width) return; width = window.innerWidth;
    if (moved || !at || performance.now() > until){ at = spots[entry]; moved = false; }
    until = Math.max(until, performance.now() + 700); hold();
  });
  function putBack(s){
    const b = s.y > 0 && findBlock(s), el = s.sec && document.getElementById(s.sec), r = b && b.getBoundingClientRect(), line = readingLine();
    const top = s.y <= 0 ? 0 : b ? window.scrollY + r.top + (s.into >= 0 ? s.into * r.height : -s.off) - line : el && shown({ el }) ? window.scrollY + el.getBoundingClientRect().top - s.dy : s.y;
    window.scrollTo({ top, behavior:'instant' });
    ownY = window.scrollY; landed();
  }
  function settle(first){
    const state = history.state, key = state && state.bmAt, spot = key && spots[key];
    if (!key){
      entry = Date.now().toString(36) + Math.random().toString(36).slice(2, 7); entryHash = location.hash;
      try { history.replaceState(Object.assign({}, state, { bmAt:entry }), ''); } catch (e) {}
      remember(); return;
    }
    entry = key; entryHash = location.hash;
    if (!spot || spot.page !== page) return;
    putBack(spot);
    $$('.flash').forEach(x => x.classList.remove('flash'));
    const list = sections(page), back = list.find(s => s.id === spot.here) || null;
    jumpedTo(back);
    if (first) return;
    const link = pressed[key];
    const to = link && link.isConnected && link.offsetParent && !link.closest('#sidebar,dialog') ? link : (back && back.el);
    if (to){ if (!to.matches('a,button')) to.setAttribute('tabindex', '-1'); to.focus({ preventScroll:true }); }
  }
  window.addEventListener('hashchange', () => { moved = true; closeMenu(false); closeSections(); settle(false); });
  on('arrive', () => { moved = true; });
  ['wheel', 'touchstart', 'keydown', 'pointerdown', 'click', 'input', 'toggle'].forEach(t => window.addEventListener(t, () => { moved = true; }, { passive:true, capture:true }));
  document.addEventListener('DOMContentLoaded', () => {
    settle(true); moved = false; at = spots[entry]; until = 4000; ownY = window.scrollY; height = doc.scrollHeight;
    window.addEventListener('load', hold, { once:true });
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(hold);
    if (window.ResizeObserver) new ResizeObserver(hold).observe($('#main'));
  });

  /* ── 7. light, dark or auto ── */
  const picks = $$('#theme-pick input');
  const showTheme = () => picks.forEach(p => { p.checked = p.value === theme.get(); });
  picks.forEach(p => p.addEventListener('change', () => { if (p.checked) theme.set(p.value); }));
  on('theme', showTheme); showTheme();
})();
