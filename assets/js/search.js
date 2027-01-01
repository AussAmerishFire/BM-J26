/* Search palette.
   BM.openSearch(query?) opens it; so does any element with data-open-search, Ctrl+K, Cmd+K and "/".
   BM.find(query, limit) returns plain results without opening anything. */
(function(){
  'use strict';
  const { $, $$, info, pages, go, cleanText, isOff, slug, store, load, on, sections } = window.BM;
  const MINI = ['https://cdnjs.cloudflare.com/ajax/libs/minisearch/7.3.0/umd/index.min.js',
    'sha512-rjbHD3hGL59yhe90toe3NH1UU8v/WBkBBU+Hvnee3yCHHgKzOYQxZvB20G/Qk6lMFCoxox+Zk7eIYrFcLifElw=='];

  /* ── 1. words ── */
  const BLOCK = /<(?:br|\/?(?:p|div|li|ul|ol|td|th|tr|table|h\d|details|summary|section))\b[^>]*>/gi;
  const ENT = { '&amp;':'&', '&lt;':'<', '&gt;':'>', '&nbsp;':' ' };
  const tidy = s => s.replace(/\s+/g, ' ').trim();
  const BADGE = /<span class="(?:hl-badge|new-badge|booklet-tag|star|marks|off-tag)[^>]*>[^<]*<\/span>/g;
  const text = el => tidy(el.innerHTML.replace(BADGE, ' ').replace(BLOCK, ' ').replace(/<[^>]+>/g, '').replace(/&(?:amp|lt|gt|nbsp);/g, m => ENT[m]));
  const clip = (s, n) => s.length <= n ? s : s.slice(0, n).replace(/[\s,;:.(]+\S*$/, '') + '…';
  const COMPOUND = [[/\bcash ?flow/g, 'cash flow'], [/\bbreak ?even/g, 'break even'], [/\bstock ?out/g, 'stock out'], [/\bco operative/g, 'cooperative'], [/\bnon profit/g, 'nonprofit']];
  /* One spelling for everything: lower case, no accents or punctuation, British endings */
  const plain = s => {
    s = s.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/['\u2019]/g, '').replace(/&/g, ' and ')
      .replace(/[^a-z0-9%$]+/g, ' ').replace(/iz(e|ed|es|er|ers|ing|ation|ations|ational)\b/g, 'is$1').trim();
    for (const [a, b] of COMPOUND) s = s.replace(a, b);
    return s;
  };
  const stemWord = w => w.length < 4 || /(ss|us|is)$/.test(w) ? w : w.endsWith('ies') ? w.slice(0, -3) + 'y' : /(ss|x|ch|sh)es$/.test(w) ? w.slice(0, -2) : w.endsWith('s') ? w.slice(0, -1) : w;
  const stem = s => s.split(' ').map(stemWord).join(' ');
  const STOP = new Set('a an and are as at by do does for from how i in is it me of on or the to vs what when which who why with define explain'.split(' '));
  /* What students type, and what the notes call it */
  const ALSO = { 'bep':'break even point', 'mos':'margin of safety', 'gpm':'gross profit margin', 'npm':'profit margin', 'wc':'working capital', 'hr':'human resources', 'hrm':'human resource management',
    '7ps':'seven ps', '7 ps':'seven ps', '4ps':'marketing mix', '4 ps':'marketing mix', 'balance sheet':'statement of financial position', 'income statement':'statement of profit or loss',
    'profit and loss':'statement of profit or loss', 'p and l':'statement of profit or loss', 'quick ratio':'acid test', 'staff turnover':'labour turnover', 'ped':'price elasticity', 'stp':'segmentation targeting positioning', 'boston matrix':'bcg matrix', 'p1':'paper 1', 'p2':'paper 2', 'p3':'paper 3' };

  /* ── 2. the index: pages, sections, topics, table rows, definitions, formulas, case studies, practice questions ── */
  const KINDS = { page:['Page', 'Pages'], section:['Section', 'Sections'], topic:['Topic', 'Topics'], definition:['Definition', 'Definitions'], formula:['Formula', 'Formulas'],
    row:['Topic', 'Topics'], 'case':['Case study', 'Case studies'], question:['Practice question', 'Practice questions'] };
  const LIFT = { page:9, section:7, definition:6, formula:5, topic:4, row:2, 'case':1, question:0 };
  const index = [], byId = {}, byEl = new Map();

  function names(full){                        // "Net present value (NPV)" also answers to "NPV" and to "Net present value"
    const out = [[full, 200]], m = full.match(/^(.*?)\s*\(([^)]+)\)\s*(.*)$/);
    if (m){ const short = /^[A-Z][A-Za-z]{0,2}[A-Z]s?$/.test(m[2]); out.push([tidy(m[1] + ' ' + m[3]), short ? 190 : 86], [m[2], short ? 190 : 86]); }
    full.split(/\s*[:·/]\s*/).forEach((p, i, all) => { if (all.length > 1 && p.length > 2) out.push([p, 190]); });
    const tail = full.match(/^(.{3,}?)\s+(?:analysis|matrix|model|theory|chart|types)$/i), owner = full.match(/^([A-Z][a-z]{3,})['’]s?\s/);
    if (tail) out.push([tail[1], 190]);        // "SWOT Analysis" answers to "SWOT", "Maslow's Hierarchy" to "Maslow"
    if (owner) out.push([owner[1], 190]);
    return out.map(([n, v]) => { const p = plain(n); return { p:' ' + p, s:' ' + stem(p), v }; }).filter((n, i, all) => n.p.length > 1 && all.findIndex(o => o.p === n.p) === i);
  }
  function add(el, title, kind, page, where, extra, more){
    title = tidy(title || ''); if (title.length < 2) return null;
    if (!el.id && kind !== 'page'){
      const base = page + '-' + (slug(title).slice(0, 48).replace(/-$/, '') || kind); let id = base, n = 2;
      while (document.getElementById(id)) id = base + '-' + n++;
      el.id = id;
    }
    extra = tidy(extra || '');
    const it = { id:kind === 'page' ? page : el.id, el, title:clip(title, 110), kind, page, where:where || null, extra, names:names(title), body:'', off:isOff(el) || !!(where && where.off) };
    (more || []).forEach(n => it.names.push(...names(n)));
    it.n = index.length; index.push(it); if (!byId[it.id]) byId[it.id] = it; if (!byEl.has(el)) byEl.set(el, it);
    return it;
  }
  const eqText = eq => tidy(Array.from(eq.children).map(s => s.classList.contains('frac') ? '(' + $$('.num,.den', s).map(x => x.textContent).join(' ÷ ') + ')' : s.textContent).join(' ')).replace(/= \((.*)\)$/, (m, x) => /[()]/.test(x) ? m : '= ' + x);

  pages.forEach(page => {
    if (page === 'home') return;
    const pg = window.BM.page(page), meta = info[page], bySec = new Map(sections(page).map(s => [s.el, s]));
    const label = $('.nav-item[data-page="' + page + '"]');
    add(pg, meta.name, 'page', page, null, ($('.page-subtitle', pg) || {}).textContent, [meta.short || '', label ? cleanText(label).replace(/^(\d|P\d)(?=[A-Z])/, '') : '']);
    let sec = null, sub = null; const seen = new Set();
    const once = t => { const k = plain(t); if (!k || seen.has(k)) return false; seen.add(k); return true; };
    const where = () => sec ? { title:(sec.num ? sec.num + ' ' : '') + sec.title, sub:sub, off:sec.off } : null;
    const rows = [];
    $$('.section-title,.part-head,.fs-title,.sub-title,.def-card,.formula-block,.case-box,.statement-head .title,details.qa,tr', pg).forEach(el => {
      if (bySec.has(el)){
        sec = bySec.get(el); sub = null; once(sec.title);
        const it = add(el, (sec.num ? sec.num + ' ' : '') + sec.title, 'section', page, { title:'', off:sec.off }, '', [sec.title]);
        it.num = sec.num; it.title = clip(sec.title, 110); it.names.sort((a, b) => a.p.length - b.p.length);
        const halves = !meta.u || sec.title.includes(':') ? [] : sec.title.split(/\s*(?:,|&|\band\b)\s*/);      // "Costs and Revenues" answers to "Revenues"
        if (halves.length > 1) halves.filter(h => h.length > 2).forEach(h => it.names.push(Object.assign(names(h)[0], { v:130 })));
      } else if (el.matches('.sub-title')){
        sub = cleanText(el); if (once(sub)) add(el, sub, 'topic', page, where());
      } else if (el.matches('.statement-head .title')){
        if (once(cleanText(el))) add(el, cleanText(el), 'topic', page, where());
      } else if (el.matches('.def-card')){
        const t = $('.term', el), d = $('.defn', el); if (t) { once(cleanText(t)); add(el, cleanText(t), 'definition', page, where(), d ? text(d) : ''); }
      } else if (el.matches('.case-box')){
        const c = $('.case-label', el); if (!c) return;
        const all = text(el), name = tidy(c.textContent), rest = tidy(all.slice(name.length));
        add(el, /^Applied Example$/i.test(name) ? clip(rest, 70) : name.replace(/^(Applied|Case)\s*,\s*/i, '').replace(/^./, m => m.toUpperCase()), 'case', page, where(), rest);
      } else if (el.matches('details.qa')){
        const c = $('summary', el).cloneNode(true); c.querySelectorAll('.marks,.hl-badge').forEach(x => x.remove()); add(el, c.textContent, 'question', page, where());
      } else if (el.matches('.formula-block') || $('.eq', el)){
        $$('.eq', el).forEach(eq => {
          const s = eq.firstElementChild; if (!s || s.classList.contains('frac')) return;
          const t = tidy(s.textContent).split('=')[0].trim(); if (t.length < 2 || seen.has('= ' + plain(t))) return; seen.add('= ' + plain(t));
          add(el, t, 'formula', page, where(), eqText(eq));
        });
      } else if (el.cells && el.cells.length > 1) rows.push([el, where()]);
    });
    /* Tables last, so a heading or definition with the same name wins. Tables with an empty corner compare things across the top; the rest list them down the side */
    rows.forEach(([tr, at]) => {
      const first = tr.closest('table').rows[0], across = !tidy(first.cells[0].textContent), cells = Array.from(tr.cells);
      if (across){
        if (tr === first) cells.slice(1).forEach((c, i) => { const t = cleanText(c), below = first.parentNode.rows || tr.closest('table').rows; if (/[a-z]{3}/i.test(t) && once(t)) add(c, t, 'row', page, at, below[1] && below[1].cells[i + 1] ? text(below[1].cells[i + 1]) : ''); });
        return;
      }
      if (cells.every(c => c.tagName === 'TH') || cells[0].colSpan > 1) return;
      const t = cleanText(cells[0]); if (!/[a-z]{3}/i.test(t) || /^(total|year|y\d)\b/i.test(t) || !once(t)) return;
      const rest = cells.slice(1).map(text).filter(Boolean).join(' · ');
      add(tr, t, 'row', page, at, /[a-z]{4}/i.test(rest) ? rest : '');
    });
  });

  /* Running text, gathered the first time it is needed: every passage belongs to the heading above it */
  let ready = false;
  function prepare(){
    if (ready) return; ready = true;
    const INLINE = /^(STRONG|EM|B|I|SPAN|A|SUP|SUB|SMALL|U|MARK)$/;
    pages.forEach(page => {
      if (page === 'home') return;
      let at = byId[page];
      const walk = document.createTreeWalker(window.BM.page(page), NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, { acceptNode(n){
        return n.nodeType === 1 && (n.matches('.on-page,.page-ends,.toc,[data-mount],button,script,style,details.qa,.off-tag,.hl-badge,.new-badge,.booklet-tag,.star') || n.tagName === 'svg') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT; } });
      for (let n = walk.nextNode(); n; n = walk.nextNode()){
        if (n.nodeType === 3) at.body += n.nodeValue;
        else {
          if (n.matches('.section-title,.part-head,.fs-title,.sub-title') && byEl.has(n)) at = byEl.get(n);
          if (/^(TD|TH|LI)$/.test(n.tagName)) at.body += ' · '; else if (!INLINE.test(n.tagName)) at.body += ' ';
        }
      }
    });
    index.forEach(it => {
      if (it.kind === 'question'){ const a = $('.ans', it.el); it.body = a ? text(a) : ''; }
      it.body = tidy(it.body).replace(/(· )+/g, '· ').replace(/^· /, '');
      it.x = ' ' + stem(plain(it.extra)); it.b = ' ' + stem(plain(it.body));
      it.w = ' ' + stem(plain((it.where ? it.where.title + ' ' + (it.where.sub || '') : '') + ' ' + info[it.page].name));
    });
  }

  /* ── 3. ranking. Exact names always win, then names that start with or contain the words, then the text ── */
  function ask(q){
    const p = plain(q), words = p.split(' ').filter(Boolean), strong = words.filter(w => !STOP.has(w));
    const forms = [p]; if (strong.length && strong.length < words.length) forms.push(strong.join(' '));
    if (ALSO[p]) forms.push(plain(ALSO[p]));
    const noun = /^[a-z]{4,}e$/.test(p) ? p.slice(0, -1) + 'ing' : '', num = q.trim().match(/^\d\.\d+$/);   // "franchise" also means "franchising"
    return { q:p, num:num ? num[0] : '', forms:forms.map(f => ({ p:f, s:stem(f) })), noun:noun ? [{ p:noun, s:noun }] : [], words:(strong.length ? strong : words).map(stemWord) };
  }
  const hasNum = (it, num) => it.kind === 'section' && !!it.num && it.num.split('/').includes(num);
  const starts = (hay, w) => hay.includes(' ' + w);
  function nameScore(it, query){
    let best = 0; const row = it.kind === 'row';      // a table row called "Cost" is not a page about cost
    query.forms.concat(query.noun).forEach((f, fi) => it.names.forEach(n => ['p', 's'].forEach(k => {
      const t = n[k], q = f[k]; let s = 0;
      if (t === ' ' + q) s = Math.min(n.v, row ? (n.v === 200 ? 120 : 66) : query.noun.includes(f) ? 150 : 200) - fi * 4;
      else if (t.startsWith(' ' + q)) s = (row ? 60 : 80) + 10 * q.length / t.length;
      else if (starts(t, q)) s = (row ? 52 : 65) + 10 * q.length / t.length;
      else if (q.length > 3 && t.includes(q)) s = 45;
      else if (q.length > 5 && t.replace(/ /g, '').includes(q.replace(/ /g, ''))) s = 50;
      if (s > best) best = s;
    })));
    if (best < 58 && query.words.length > 1 && it.names.some(n => query.words.every(w => starts(n.s, w)))) best = 58;
    return best;
  }
  const count = (hay, w) => hay.split(w).length - 1;
  function baseScore(it, query){
    const title = nameScore(it, query); if (title >= 45) return title;
    const q = ' ' + query.forms[query.forms.length > 1 && query.words.length ? 1 : 0].s, ws = query.words; if (!ws.length || q.length < 3) return 0;
    const inName = ws.filter(w => it.names.some(n => starts(n.s, w))).length;
    if (ws.length > 1 && inName && ws.every(w => starts(it.w, w) || starts(it.x, w) || it.names.some(n => starts(n.s, w)))) return 36 + 6 * inName / ws.length;
    if (it.x.includes(q)) return 32;
    if (it.b.includes(q)) return 23 + Math.min(6, count(it.b, q));
    if (ws.length > 1 && ws.every(w => starts(it.x, w) || starts(it.b, w))) return 8;   // the words are there, but not together
    return 0;
  }

  /* One wrong, missing, extra or swapped letter; two in a long word */
  function near(a, b){
    const most = a.length > 7 ? 2 : 1; if (a[0] !== b[0] || Math.abs(a.length - b.length) > most) return false;
    let two = [], one = Array.from({ length:b.length + 1 }, (_, j) => j);
    for (let i = 1; i <= a.length; i++){
      const row = [i];
      for (let j = 1; j <= b.length; j++){
        row[j] = Math.min(one[j] + 1, row[j - 1] + 1, one[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) row[j] = Math.min(row[j], two[j - 2] + 1);
      }
      two = one; one = row;
    }
    return one[b.length] <= most;
  }

  let mini = null, asked = false;
  function fetchMini(){
    if (asked) return; asked = true;
    load(MINI[0], MINI[1]).then(() => {
      const m = new window.MiniSearch({ idField:'n', fields:['title', 'extra', 'where', 'body'], tokenize:s => s.split(' ').filter(Boolean), processTerm:t => STOP.has(t) ? null : t });
      m.addAll(index.map(it => ({ n:it.n, title:it.names.map(n => n.s).join(' '), extra:it.x, where:it.w, body:it.b })));
      mini = m; if (box.open && input.value.trim()) update(true);
    }).catch(() => { asked = false; });        // blocked or slow: the built-in ranking carries on, and the next opening tries again
  }
  function miniFind(query){
    const q = query.words.join(' '), last = query.words.length - 1, found = new Map();
    const run = (fuzzy, weight, how) => mini.search(q, { combineWith:how, boost:{ title:8, extra:2, where:1.5 }, prefix:(t, i) => i === last && t.length > 1, fuzzy:t => t.length > 3 ? fuzzy : false, maxFuzzy:2, weights:{ fuzzy:0.5, prefix:0.6 } })
      .forEach(r => { const old = found.get(r.id); if (!old || old.score < r.score * weight) found.set(r.id, { score:r.score * weight, terms:r.terms }); });
    run(0.2, 1, 'AND'); run(0.34, 0.9, 'AND');
    if (!found.size) run(0.34, 0.8, 'OR');
    return found;
  }

  function rank(q, limit){
    prepare();
    const query = ask(q); if (!query.q) return { list:[], words:[] };
    const scored = new Map(), words = new Set(query.forms.concat(query.noun).map(f => f.s).concat(query.words));
    /* A section number: that section first, unit notes before other pages, then what is inside it */
    const numbered = query.num && index.some(it => hasNum(it, query.num));
    index.forEach(it => {
      const s = !numbered ? baseScore(it, query) : hasNum(it, query.num) ? (info[it.page].u ? 260 : 220) - it.n / 1000 : it.where && it.where.title.startsWith(query.num + ' ') ? 50 : 0;
      if (s) scored.set(it, { s, terms:null });
    });
    const strong = Array.from(scored.values()).some(x => x.s >= 45), plainly = Array.from(scored.values()).some(x => x.s > 8);
    if (mini && query.q.length > 2 && !strong){
      const found = miniFind(query), top = Math.max(1, ...Array.from(found.values(), r => r.score));
      const sure = plainly;
      found.forEach((r, n) => { const it = index[n], s = (sure ? 0 : 10) + (sure ? 20 : 30) * r.score / top, old = scored.get(it); if (!old || old.s < s) scored.set(it, { s, terms:r.terms }); });
    }
    if (!plainly && query.words.length > 1)      // nothing has the words together: also offer names that have some of them
      index.forEach(it => { const n = query.words.filter(w => w.length > 2 && it.names.some(x => starts(x.s, w))).length, old = scored.get(it), s = 18 * n / query.words.length; if (n && (!old || old.s < s)) scored.set(it, { s, terms:null, name:true }); });
    if (!scored.size) index.forEach(it => {      // a slip of the keys, when MiniSearch is not there to catch it
      const all = it.names.map(n => n.s).join(' ').split(' ').filter(Boolean);
      const n = query.words.filter(w => w.length > 3 && all.some(t => near(w, t))).length; if (n) scored.set(it, { s:30 * n / query.words.length, terms:null, name:true });
    });
    const close = !plainly && scored.size > 0;
    const PAGE = { nov:15, p1:12, p3:12, mock:12 };     // the notes come before old tests and exam plans
    const named = (it, r) => r.name || r.s >= 30 && !r.terms || (r.terms || []).some(t => it.names.some(n => starts(n.s, t)));
    const list = Array.from(scored, ([it, r]) => ({ it, terms:r.terms, text:!named(it, r) && /^(page|section|topic|question)$/.test(it.kind),
        s:r.s + LIFT[it.kind] - (it.kind !== 'page' && PAGE[it.page] || 0) * (r.s < 45 ? .3 : 1) - (!it.off ? 0 : r.s >= 180 ? 8 : r.s >= 45 ? (it.kind === 'row' ? 60 : 30) : 5) }))
      .sort((a, b) => b.s - a.s || a.it.title.length - b.it.title.length || a.it.n - b.it.n);
    const kept = [], per = {};
    for (const r of list){                     // no more than five of a kind, so one long list cannot hide the rest
      if (kept.length >= limit) break;
      const k = r.text ? 'text' : KINDS[r.it.kind][1]; if ((per[k] || 0) >= 5) continue;
      per[k] = (per[k] || 0) + 1; kept.push(r);
    }
    kept.forEach(r => (r.terms || []).forEach(t => words.add(t)));
    return { list:kept, words:Array.from(words).filter(w => w.length > 1), close, query };
  }
  window.BM.find = (q, limit) => rank(q, limit || 10).list.map(r => r.it);
  /* Ready before the first opening, but only in a quiet moment: never while a page is being opened */
  let quiet = 0;
  const later = () => { clearTimeout(quiet); quiet = setTimeout(() => window.requestIdleCallback ? requestIdleCallback(prepare, { timeout:4000 }) : prepare(), 2000); };
  window.addEventListener('load', later);
  window.BM.on('pageshow', ({ first }) => { if (!first && !ready) later(); });

  /* Finds the searched words in ordinary text: allows plurals, hyphens, apostrophes and both spellings */
  function matcher(words, phrasesOnly){
    if (phrasesOnly) words = words.filter(w => w.includes(' '));
    const one = w => w.split('').map(c => c === ' ' ? "['’]?[\\s\\-–/&,]+" : c === 's' || c === 'z' ? '[sz]' : c.replace(/[$%]/, '\\$&')).join("['’]?").replace(/y$/, '(?:y|ies?)');
    const list = Array.from(new Set(words)).filter(w => w.length > 1 && !STOP.has(w)).sort((a, b) => b.length - a.length).map(one);
    if (!list.length) return null;
    const body = '(?:' + list.join('|') + ')[a-z]{0,3}';
    try { return new RegExp('(?<![a-z0-9])' + body, 'gi'); } catch (e) { return new RegExp(body, 'gi'); }   // older Safari has no lookbehind
  }

  /* ── 4. the palette ── */
  const box = $('#palette'), input = $('#pal-input'), listEl = $('#pal-list'), status = $('#pal-status');
  const small = window.matchMedia('(max-width:900px)');
  const make = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
  let options = [], active = -1, lastWords = [];
  /* The whole phrase if the text has it, otherwise the separate words */
  const choose = (str, res) => { const hit = res && res[0] && str.search(res[0]) >= 0; if (res && res[0]) res[0].lastIndex = 0; return hit ? res[0] : res && res[1]; };

  function marked(el, str, res){
    const re = choose(str, res); let at = 0;
    if (re) for (const m of str.matchAll(re)){ el.append(str.slice(at, m.index), make('mark', '', m[0])); at = m.index + m[0].length; }
    el.append(str.slice(at)); return el;
  }
  function around(str, res, n){                // the part of a passage that holds the match
    const re = choose(str, res), m = re && re.exec(str); if (re) re.lastIndex = 0;
    if (!m || m.index < n * 0.6) return clip(str, n);
    const from = str.indexOf(' ', Math.max(0, m.index - Math.round(n * 0.35))) + 1;
    return '… ' + clip(str.slice(from), n);
  }
  function option(r, i, re, top){
    const it = r.it, unit = info[it.page].u, a = make('a', 'pal-item' + (top ? ' top' : '') + (it.off ? ' off' : '') + (unit ? ' u' + unit : ''));
    a.href = '#' + it.id; a.id = 'pal-' + i; a.tabIndex = -1; a.setAttribute('role', 'option'); a.setAttribute('aria-selected', 'false');
    const from = $('.nav-item[data-page="' + it.page + '"] .nav-mark'), mark = from ? from.cloneNode(true) : make('span', 'nav-mark'); mark.setAttribute('aria-hidden', 'true');
    const main = make('span', 'pal-main'), title = make('span', 'pal-title');
    if (it.num) title.append(make('span', 'pal-num', it.num), ' ');
    marked(title, it.title, r.plain ? null : re);
    const place = r.here ? '' : [it.kind === 'page' ? '' : info[it.page].name, it.where && it.where.title].filter(Boolean).join(' · ');
    const at = make('span', 'pal-where', (top && it.kind !== 'page' ? KINDS[it.kind][0] + ' in ' : '') + (it.page === 'defs' && it.kind === 'definition' ? it.where.title || place : place));
    if (it.kind === 'page') at.textContent = it.extra ? clip(it.extra, 90) : '';
    main.append(title);
    const snip = r.plain || it.kind === 'page' ? '' : r.text ? it.body : it.extra;
    if (snip && it.kind !== 'question') main.append(marked(make('span', 'pal-snip'), around(snip, re, top ? 230 : 110), re));
    if (at.textContent) main.append(at);
    if (it.off) main.append(make('span', 'pal-off', 'Not on the revised syllabus'));
    a.append(mark, main); a.bm = r;
    return a;
  }
  function group(label, rows, re, top){
    if (!rows.length) return;
    const g = make('div', 'pal-group'), id = 'pal-g' + listEl.childElementCount, h = make('div', 'pal-label', label);
    g.setAttribute('role', 'group'); g.setAttribute('aria-labelledby', id); h.id = id; g.append(h);
    rows.forEach(r => { const a = option(r, options.length, re, top); options.push(a); g.append(a); });
    listEl.append(g);
  }
  function note(str){ const n = make('p', 'pal-note', str); n.setAttribute('role', 'presentation'); listEl.append(n); }
  function pick(i, scroll){
    if (options[active]){ options[active].classList.remove('sel'); options[active].setAttribute('aria-selected', 'false'); }
    active = i; const a = options[i];
    if (!a){ input.removeAttribute('aria-activedescendant'); return; }
    a.classList.add('sel'); a.setAttribute('aria-selected', 'true'); input.setAttribute('aria-activedescendant', a.id);
    if (!scroll) return;
    const r = a.getBoundingClientRect(), b = listEl.getBoundingClientRect(), label = a.previousElementSibling && a.previousElementSibling.matches('.pal-label') ? 40 : 8;
    if (r.top - label < b.top) listEl.scrollTop -= b.top - r.top + label; else if (r.bottom + 8 > b.bottom) listEl.scrollTop += r.bottom + 8 - b.bottom;
  }
  let sayTimer = 0;
  const say = str => { clearTimeout(sayTimer); sayTimer = setTimeout(() => { status.textContent = str; }, 350); };
  const asRows = ids => ids.map(id => byId[id]).filter(Boolean).map(it => ({ it, plain:true }));

  function update(keep){
    const q = input.value.trim(), was = keep && options[active] && active > 0 ? options[active].bm.it : null, y = listEl.scrollTop;
    listEl.textContent = ''; options = []; active = -1; input.removeAttribute('aria-activedescendant');
    if (!q){
      const recent = store.get('recent', []), page = window.BM.current();
      group('Opened recently', asRows(Array.isArray(recent) ? recent.slice(0, 7) : []));
      const here = sections(page);
      if (here.length) group('On this page', asRows(here.map(s => s.id)).map(r => Object.assign(r, { here:true })));
      else group('Pages', asRows(pages.slice(1)));
      lastWords = []; say('');
    } else {
      const found = rank(q, small.matches ? 8 : 10), re = [matcher(found.words, true), matcher(found.words)]; lastWords = found.words;
      if (!found.list.length){
        note('Nothing found for “' + clip(q, 40) + '”. Check the spelling, or try one word, such as “ratio” or “cost”. You can also look here:');
        group('Lists to look through', asRows(['defs', 'formulas', 'tools']));
        say('No results. Try one word, or look through the lists below.');
      } else {
        if (found.close) note('Nothing matches “' + clip(q, 40) + '” exactly. These are the closest.');
        const [first, ...rest] = found.list, sets = new Map();
        group('Top result', [first], re, true);
        rest.forEach(r => { const k = r.text ? 'In the notes' : KINDS[r.it.kind][1]; if (!sets.has(k)) sets.set(k, []); sets.get(k).push(r); });
        sets.forEach((rows, k) => group(k, rows, re));
        const n = found.list.length;
        say((found.close ? 'No exact match. ' : '') + n + (n === 1 ? ' result' : ' results') + '. Top result: ' + first.it.title + ', ' + KINDS[first.it.kind][0].toLowerCase() + ', ' + info[first.it.page].name + '.');
        const again = was ? options.findIndex(o => o.bm.it === was) : -1;
        pick(again > 0 ? again : 0);
      }
    }
    input.setAttribute('aria-expanded', String(options.length > 0));
    listEl.scrollTop = keep ? y : 0;
  }

  function open(query){
    prepare(); fetchMini();
    if (window.BM.closeMenu) window.BM.closeMenu();
    if (typeof query === 'string') input.value = query; else if (!box.open) input.value = '';
    if (!box.open){ status.textContent = ''; fit(); box.showModal(); }
    update(); input.focus({ preventScroll:true }); input.select();
  }
  window.BM.openSearch = open;
  const shut = () => { if (box.open) box.close(); };
  function opened(r){                          // called just before the address changes
    const recent = store.get('recent', []);
    store.set('recent', [r.it.id].concat((Array.isArray(recent) ? recent : []).filter(x => x !== r.it.id)).slice(0, 7));
    wanted = r.plain || !lastWords.length ? null : { id:r.it.id, kind:r.it.kind, words:lastWords };
  }

  input.addEventListener('input', () => update());
  input.addEventListener('keydown', e => {
    if (e.isComposing) return;
    const n = options.length;
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && n){
      e.preventDefault(); pick(e.key === 'ArrowDown' ? (active + 1) % n : (active <= 0 ? n : active) - 1, true);
    } else if (e.key === 'Enter'){
      e.preventDefault(); const a = options[active]; if (!a) return;
      opened(a.bm);
      if (e.ctrlKey || e.metaKey) window.open(a.href, '_blank', 'noopener');
      else { shut(); go(a.bm.it.id); }
    }
  });
  listEl.addEventListener('pointermove', e => { const a = e.target.closest('.pal-item'); if (a && e.pointerType === 'mouse' && options[active] !== a) pick(options.indexOf(a)); });
  listEl.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse' && e.button === 0) e.preventDefault(); });   // keep the caret in the box
  let pressedOutside = false;
  box.addEventListener('pointerdown', e => { pressedOutside = e.target === box; });
  box.addEventListener('click', e => {
    const a = e.target.closest('.pal-item');
    if (a){ opened(a.bm); if (!e.ctrlKey && !e.metaKey && !e.shiftKey) shut(); return; }
    if (e.target.closest('[data-close]') || (e.target === box && pressedOutside)) shut();
  });
  window.addEventListener('hashchange', shut);

  document.addEventListener('click', e => {
    const b = e.target.closest('[data-open-search]'); if (!b) return;
    e.preventDefault(); open(b.dataset.openSearch || undefined);
  });
  document.addEventListener('keydown', e => {
    if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k'){ e.preventDefault(); open(); return; }
    if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]')) return;
    if (e.target.closest && e.target.closest('input:not([type=radio]):not([type=checkbox]),textarea,select,[contenteditable]')) return;
    e.preventDefault(); open();
  });
  if (/Mac|iPhone|iPad/.test(navigator.platform)) $$('[data-search-key]').forEach(k => { k.textContent = '⌘ K'; });

  /* On phones, keep the list above the on-screen keyboard */
  const view = window.visualViewport;
  const fit = () => { if (view) box.style.setProperty('--shell-view', Math.round(view.height) + 'px'); };
  if (view) view.addEventListener('resize', () => { if (box.open) fit(); });

  /* ── 5. on arrival, mark the searched words ── */
  let wanted = null, paintTimer = 0;
  const canPaint = window.CSS && CSS.highlights && window.Highlight;
  const clear = () => { clearTimeout(paintTimer); if (canPaint) CSS.highlights.delete('bm-match'); };
  on('pagehide', clear);
  on('arrive', ({ el }) => {
    clear(); const want = wanted; wanted = null;
    if (!canPaint || !want || want.id !== el.id) return;
    const phrase = matcher(want.words, true), single = matcher(want.words); if (!single) return;
    const heading = '.section-title,.part-head,.fs-title,.sub-title', whole = el.matches(heading);
    const walk = document.createTreeWalker(whole ? el.closest('.page') : el, NodeFilter.SHOW_TEXT, { acceptNode:n => n.parentElement.closest('button,script,style,svg,.on-page,.page-ends,.toc,[data-mount]') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT });
    const phrases = [], singles = [];
    if (whole) walk.currentNode = el;
    for (let n = walk.nextNode(); n && singles.length < 60; n = walk.nextNode()){
      if (whole && !el.contains(n)){ const h = n.parentElement.closest(heading); if (h) break; }
      [[phrase, phrases], [single, singles]].forEach(([re, into]) => { if (re) for (const m of n.nodeValue.matchAll(re)){ const r = new Range(); r.setStart(n, m.index); r.setEnd(n, m.index + m[0].length); into.push(r); } });
    }
    const ranges = phrases.length ? phrases : singles;
    if (!ranges.length) return;
    CSS.highlights.set('bm-match', new window.Highlight(...ranges));
    paintTimer = setTimeout(clear, 8000);
    /* If the words sit far below the heading, go to the words */
    const seen = ranges.map(r => r.getBoundingClientRect()).find(r => r.height);
    if (seen && seen.top - el.getBoundingClientRect().top > window.innerHeight * 0.7) window.scrollTo({ top:window.scrollY + seen.top - window.innerHeight * 0.3, behavior:'instant' });
  });
})();
