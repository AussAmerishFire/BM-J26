/* Home page next step, the "Continue" link, ticks in the contents list, and today's row in the mock plan.
   Everything is filled in place, so the HTML already makes sense without this file. */
(function(){
  'use strict';
  const BM = window.BM, { $, $$, on, store, info, pages, cleanText } = BM;

  /* ── 1. THE RULES: what the next-step block says ──────────────────────────
     All dates are the reader's own calendar day. An exam day counts as over at 17:00,
     so on Monday evening the page moves on to Paper 2, as the plan does.

     The suggested task is the first of these that fits:
       a. On an exam day, before 17:00: the short read for that paper. Nothing new.
       b. More than three days before the exams, and after them: the first thing the reader was not sure of
          (BM.study.weak()). From Friday to Sunday the plan leads, because one unsure flashcard should not push
          a practice paper aside. The weak list sits right under this block anyway.
       c. The matching day in the plan, which starts on Saturday 2 January (mock.html). Keep the two in step.
       d. After the exams: the syllabus list, to see what is left. */
  const EXAM_OVER = 17;
  const dayNumber = (y, m, d) => Date.UTC(y, m - 1, d) / 864e5;       // whole days, so clock changes cannot shift a date
  const PAPER_1_3 = dayNumber(2027, 1, 4);                            // Monday. Paper 2 is the day after

  const TASKS = {
    early: { task:'Revision starts on Saturday 2 January', note:'Until then, tick off the topics you can already explain.', go:'See the plan', href:'#mk-plan' },
    fri:   { task:'Revision starts tomorrow', note:'Saturday is the Abraca case and Paper 1. Sunday is Paper 3, then the number drill.', go:'See the plan', href:'#mk-plan' },
    sat:   { task:'Read the Abraca case and learn its key terms', note:'This afternoon, do the Paper 1 practice on paper, with a timer.', go:'Open the Abraca case', href:'#p1-case' },
    sun:   { task:'Learn the Paper 3 structure, then do CoolCrate', note:'This afternoon, the Paper 2 number drill. Tonight, read your Abraca notes once more. Then sleep.', go:'Open the Paper 3 structure', href:'#p3-q3' },
    mon:   { task:'Read the Abraca summary once more', note:'Then the Paper 3 structure. Leave anything new for later.', go:'Open the Abraca summary', href:'#p1-case' },
    eve:   { task:'Go over the numbers for Paper 2', note:'Statement layouts first. Then ratios, cash flow, payback and ARR, and break-even.', go:'Open the statement layouts', href:'#u3-34' },
    tue:   { task:'Look over the formula sheet', note:'In the exam, write the formula down every time.', go:'Open the formula sheet', href:'#formulas' },
    after: { task:'Find the topics you still need', note:'Tick each one you can explain without looking. What is left is your list.', go:'Open the syllabus list', href:'#mk-syl' }
  };

  function step(now, weak){
    const days = PAPER_1_3 - dayNumber(now.getFullYear(), now.getMonth() + 1, now.getDate());
    const over = now.getHours() >= EXAM_OVER;
    let when, title;
    if (days > 6)                       { when = 'early'; title = 'Papers 1 and 3 are on Monday 4 January, in ' + days + ' days'; }
    else if (days > 1)                  { when = days === 3 ? 'fri' : days === 2 ? 'sat' : 'early'; title = 'Papers 1 and 3 are on Monday, in ' + days + ' days'; }
    else if (days === 1)                { when = 'sun'; title = 'Papers 1 and 3 are tomorrow'; }
    else if (days === 0 && !over)       { when = 'mon'; title = 'Papers 1 and 3 are today'; }
    else if (days === 0)                { when = 'eve'; title = 'Paper 2 is tomorrow'; }
    else if (days === -1 && !over)      { when = 'tue'; title = 'Paper 2 is today'; }
    else                                { when = 'after'; title = 'What do you want to revise?'; }

    let todo = TASKS[when];
    const first = weak && weak[0], weakLeads = ['early', 'after'].includes(when);
    if (weakLeads && first && first.title && first.href){
      const more = weak.length - 1, kind = /^(Question|Definition|Formula)$/.test(first.kind) ? first.kind.toLowerCase() : 'notes';
      todo = {
        task:kind === 'question' ? 'Try ' + first.title + ' again' : 'Go over \u201c' + first.title + '\u201d',
        note:'You were not sure of this last time.' + (more ? ' ' + more + ' more ' + (more === 1 ? 'is' : 'are') + ' listed below.' : ''),
        go:'Go to the ' + kind,
        href:'#' + String(first.href).replace(/^#/, '')
      };
    }
    return Object.assign({ when, title, over:when === 'after' }, todo);
  }

  /* ── 2. Put it on the page. Only changed words are touched, so focus and screen readers are left alone ── */
  const slot = name => $('#page-home [data-next="' + name + '"]');
  const say = (el, text) => { if (el && el.textContent !== text) el.textContent = text; };
  const weakItems = () => { try { return BM.study && BM.study.weak ? BM.study.weak() || [] : []; } catch (e) { return []; } };

  function showNext(){
    const s = step(new Date(), weakItems()), go = slot('go'), back = slot('continue');
    say(slot('title'), s.title); say(slot('task'), s.task); say(slot('note'), s.note); say(go, s.go);
    if (go) go.setAttribute('href', s.href);
    say(slot('sheet'), s.over ? 'The three exam papers' : 'Mock exams, January 2027');
    $$('#page-home .pg-day').forEach(r => { r.hidden = s.over; });

    const last = lastPlace(), same = last && '#' + last.id === s.href;
    if (back){
      back.hidden = !last || same;
      if (last){ say(back, 'Continue: ' + last.title); back.setAttribute('href', '#' + last.id); }
    }
  }

  /* Ticks from the syllabus list (mock.html), shown beside the same topics in the contents */
  function showTicks(){
    const done = new Set($$('.syl input[data-topic]').filter(b => b.checked).map(b => b.dataset.topic));
    $$('#page-home .pg-unit li a').forEach(a => {
      const is = done.has($('b', a).textContent), mark = $('.pg-done', a);
      if (is === !!mark) return;
      if (mark){ mark.remove(); return; }
      const m = document.createElement('span');
      m.className = 'pg-done';
      m.innerHTML = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 8.5l3.5 3.5 7.5-8.5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg><span class="sr-only">ticked</span>';
      $('span', a).after(m);
    });
  }

  /* ── 3. Last place: saved as the reader moves, offered only as a link ── */
  const exists = id => pages.includes(id) || !!document.getElementById(id);
  function lastPlace(){
    const p = store.get('last-place', null);
    return p && p.id && p.title && p.id !== 'home' && exists(p.id) ? p : null;
  }
  /* "3.7 Cash flow" says enough. "Section B" does not, so the page comes first and a bracket at the end goes */
  const placeName = (pageId, h) => $('.s-num', h) ? cleanText(h) : (info[pageId].short || info[pageId].name) + ': ' + cleanText(h).replace(/\s*\([^)]*\)$/, '');
  function savePlace(pageId, heading){
    if (!pageId || pageId === 'home' || !info[pageId]) return;
    store.set('last-place', heading && heading.id ? { id:heading.id, title:placeName(pageId, heading) } : { id:pageId, title:info[pageId].name });
  }
  /* The section on screen: the last heading above the upper part of the window */
  function readingNow(pageId){
    let now = null;
    for (const h of BM.headings(pageId)){ if (h.getBoundingClientRect().top < 160) now = h; else break; }
    return now;
  }
  /* The heading a link target belongs to, for targets that are not headings themselves */
  const headingOf = (el, pageId) => BM.headings(pageId).filter(h => h === el || h.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING).pop();
  const saveReading = () => { const id = BM.current(); if (id && id !== 'home') savePlace(id, readingNow(id)); };

  /* ── 4. Mock plan: mark today's row in words as well as in colour ── */
  function markToday(){
    const d = new Date(), two = n => String(n).padStart(2, '0');
    const today = d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate());
    $$('#page-mock [data-date]').forEach(row => {
      const is = row.dataset.date === today, tag = $('.pg-today-tag', row);
      row.classList.toggle('pg-today', is);
      is ? row.setAttribute('aria-current', 'date') : row.removeAttribute('aria-current');
      if (is && !tag) $('td,th', row).append(' ', Object.assign(document.createElement('span'), { className:'pg-today-tag', textContent:'Today' }));
      if (!is && tag) tag.remove();
    });
  }

  /* ── 5. When to refresh ── */
  const refresh = () => { showNext(); showTicks(); markToday(); };
  on('pageshow', ({ id }) => { if (id !== 'home') savePlace(id); refresh(); });
  on('arrive', ({ el, page }) => savePlace(page, headingOf(el, page)));
  on('pagehide', saveReading);
  on('study', refresh);
  document.addEventListener('change', e => { if (e.target.closest('.syl')) showTicks(); });
  document.addEventListener('visibilitychange', () => { document.hidden ? saveReading() : refresh(); });
  window.addEventListener('pagehide', saveReading);
  setInterval(refresh, 60000);          // a page left open still turns over at midnight and at 17:00
  refresh();

  BM.home = { step };                   // for date tests
})();
