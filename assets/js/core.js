/* Shared core: page list, routing, storage, events. Every other script talks to the site through window.BM.
   */
(function(){
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const HEADS = '.section-title,.part-head,.fs-title';
  const info = {
    home:{name:'Home'},
    mock:{name:'Mock exam plan', short:'Mock plan'},
    p1:{name:'Paper 1: Abraca', short:'Paper 1'},
    p3:{name:'Paper 3: Social enterprise', short:'Paper 3'},
    nov:{name:'November Test', short:'Nov test'},
    unit1:{name:'Unit 1: Introduction to business', short:'Unit 1', u:1},
    unit2:{name:'Unit 2: Human resources', short:'Unit 2', u:2},
    unit3:{name:'Unit 3: Finance and accounts', short:'Unit 3', u:3},
    unit4:{name:'Unit 4: Marketing', short:'Unit 4', u:4},
    unit5:{name:'Unit 5: Operations', short:'Unit 5', u:5},
    tools:{name:'Tools and frameworks', short:'Tools'},
    formulas:{name:'Formula sheet', short:'Formulas'},
    defs:{name:'Definitions', short:'Definitions'}
  };
  const pages = Object.keys(info);
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const reduced = () => motion.matches;

  /* ── events: pagehide {id, el}, pageshow {id, el, first}, arrive {el, page} ── */
  const handlers = {};
  const on = (name, fn) => { (handlers[name] = handlers[name] || []).push(fn); };
  const emit = (name, data) => (handlers[name] || []).forEach(fn => { try { fn(data); } catch (e) { console.error('BM ' + name + ' handler failed', e); } });

  /* ── storage that never throws (private windows, blocked storage) ── */
  const store = {
    memory:{},
    get(key, fallback){
      if (key in store.memory) return store.memory[key];
      try { const v = localStorage.getItem('bm:' + key); return v === null ? fallback : JSON.parse(v); } catch (e) { return fallback; }
    },
    set(key, value){
      try { localStorage.setItem('bm:' + key, JSON.stringify(value)); delete store.memory[key]; return true; }
      catch (e) { store.memory[key] = JSON.parse(JSON.stringify(value)); return false; }   // blocked or full: remember it for this visit
    },
    remove(key){ delete store.memory[key]; try { localStorage.removeItem('bm:' + key); } catch (e) {} },
    works(){ try { localStorage.setItem('bm:test', '1'); localStorage.removeItem('bm:test'); return true; } catch (e) { return false; } }
  };

  /* Readable text of a heading or label, without badges */
  const cleanText = el => {
    const c = el.cloneNode(true);
    c.querySelectorAll('.hl-badge,.new-badge,.booklet-tag,.off-tag,.sr-only,button,[style*="font-weight:400"]').forEach(x => x.remove());
    c.querySelectorAll('.s-num').forEach(s => { s.textContent = s.textContent + ' '; });
    return c.textContent.replace(/\s+/g, ' ').trim();
  };
  const slug = s => s.toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

  /* ── 1. section numbers become coloured pills (colour = unit) ── */
  $$('.page .section-title').forEach(h => {
    if (h.querySelector('.s-num')) return;
    const first = h.firstChild;
    if (!first || first.nodeType !== 3) return;
    const m = first.nodeValue.match(/^\s*(\d\.\d+(?:\s*\/\s*\d\.\d+)?)\s+/);
    if (!m) return;
    const pill = document.createElement('span');
    pill.className = 's-num'; pill.textContent = m[1].replace(/\s+/g, '');
    first.nodeValue = first.nodeValue.slice(m[0].length);
    h.insertBefore(pill, first);
  });
  $$('.s-num').forEach(s => { const d = s.textContent.trim().charAt(0); if ('12345'.includes(d)) s.classList.add('u' + d); });

  /* ── 2. topics not on the revised syllabus are labelled and folded, not deleted ── */
  $$('.section-title[data-off]').forEach(h => {
    const tag = document.createElement('span'); tag.className = 'off-tag'; tag.textContent = 'Not on the revised syllabus';
    h.appendChild(tag);
    const box = document.createElement('details'); box.className = 'off-wrap';
    const sum = document.createElement('summary'); sum.textContent = 'Show these notes anyway'; box.appendChild(sum);
    let n = h.nextSibling;
    while (n && !(n.nodeType === 1 && n.classList.contains('section-title'))){ const next = n.nextSibling; box.appendChild(n); n = next; }
    h.after(box);
  });
  const isOff = el => el.hasAttribute('data-off') || !!el.closest('.off-wrap');

  /* ── 3. every heading gets an address ── */
  $$('.page').forEach(pg => {
    const pid = pg.id.slice(5); let n = 0;
    $$(HEADS, pg).forEach(h => { n++; if (!h.id) h.id = pid + '-' + n; });
  });
  const headings = id => $$(HEADS, $('#page-' + id));

  /* ── 4. routing (#unit5, #u5-52 …) ── */
  let current = null;
  const pageEl = id => document.getElementById('page-' + id);

  function focusOn(el){ if (!el) return; if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '-1'); el.focus({ preventScroll:true }); }
  function flash(el){ el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash'); setTimeout(() => el.classList.remove('flash'), 1900); }

  /* Switching is instant and synchronous on purpose: nothing may delay or hide the new page */
  function showPage(id){
    if (id === current) return false;
    const old = current, first = old === null;
    if (old) emit('pagehide', { id:old, el:pageEl(old) });
    $$('.page').forEach(p => p.classList.toggle('active', p.id === 'page-' + id));
    window.scrollTo(0, 0);
    current = id;
    document.title = (id === 'home' ? '' : info[id].name + ' · ') + 'BM Revision';
    emit('pageshow', { id, el:pageEl(id), first });
    return true;
  }
  function openFolds(el){
    if (el.hasAttribute('data-off') && el.nextElementSibling && el.nextElementSibling.matches('details')) el.nextElementSibling.open = true;
    for (let d = el.closest('details'); d; d = d.parentElement && d.parentElement.closest('details')) if (d !== el) d.open = true;
  }
  function route(){
    const firstLoad = current === null;
    let h = location.hash.slice(1);
    try { h = decodeURIComponent(h); } catch (e) {}
    const target = !h || pages.includes(h) ? null : document.getElementById(h);
    const pg = target && target.closest('.page');
    if (target && !pg){ if (firstLoad) showPage('home'); focusOn(target); return; }   // e.g. the skip link
    const id = pg ? pg.id.slice(5) : (pages.includes(h) ? h : 'home');
    const switched = showPage(id);
    if (!target || target === pg){
      if (!switched) window.scrollTo(0, 0);
      if (!firstLoad) focusOn($('.page-title,h1', pageEl(id)));
      return;
    }
    openFolds(target);
    target.scrollIntoView({ block:'start', behavior:(switched || reduced()) ? 'auto' : 'smooth' });
    if (!firstLoad && !target.matches('details')) focusOn(target);
    flash(target);
    if (firstLoad && document.fonts){     // web fonts change line heights, so land again once they are in, unless the reader has moved
      let moved = false;
      ['wheel', 'touchstart', 'pointerdown', 'keydown'].forEach(t => window.addEventListener(t, () => { moved = true; }, { once:true, passive:true }));
      document.fonts.ready.then(() => { if (!moved && current === id) target.scrollIntoView({ block:'start' }); });
    }
    emit('arrive', { el:target, page:id });
  }
  function go(target){ if (location.hash === '#' + target) route(); else location.hash = target; }
  window.addEventListener('hashchange', route);
  document.addEventListener('click', e => {
    const a = e.target.closest('a[href^="#"]');
    if (a && a.getAttribute('href') === location.hash && !e.ctrlKey && !e.metaKey && !e.shiftKey){ e.preventDefault(); route(); }
  });

  /* ── 5. colour theme: light (default), dark or auto. _head.html applies the saved one before first paint ── */
  const darkOS = window.matchMedia('(prefers-color-scheme: dark)');
  const theme = {
    get:() => store.get('theme', 'light'),
    isDark:() => document.documentElement.dataset.theme === 'dark',
    apply(){
      const t = theme.get();
      document.documentElement.dataset.theme = t === 'dark' || (t === 'auto' && darkOS.matches) ? 'dark' : 'light';
      emit('theme', { dark:theme.isDark() });
    },
    set(t){ store.set('theme', t); theme.apply(); }
  };
  darkOS.addEventListener('change', () => theme.apply());

  /* ── 6. one motion scale for every script (seconds, for GSAP) ── */
  const motionScale = { fast:0.12, base:0.22, slow:0.32, ease:'power2.out' };

  /* ── 7. load a library only when needed. Rejects (never hangs) if blocked or slow; callers must cope ── */
  const loading = {};
  function load(src, integrity){
    return loading[src] = loading[src] || new Promise((ok, fail) => {
      const el = Object.assign(document.createElement('script'), { src, integrity, crossOrigin:'anonymous' });
      const stop = why => { clearTimeout(timer); delete loading[src]; el.remove(); fail(new Error(why + ': ' + src)); };
      const timer = setTimeout(() => stop('too slow'), 6000);
      el.onload = () => { clearTimeout(timer); ok(); };
      el.onerror = () => stop('blocked');
      document.head.append(el);
    });
  }

  window.BM = { pages, info, $, $$, on, emit, store, go, reduced, cleanText, slug, isOff, headings, flash, openFolds,
                current:() => current, page:pageEl, HEADS, theme, motion:motionScale, load };

  /* Deferred scripts all run before this event, so every module is listening when the first page opens */
  document.addEventListener('DOMContentLoaded', route);
})();
