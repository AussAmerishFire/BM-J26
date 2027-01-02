/* Study tools: flashcards, formula quiz, self-marking, "go over these", progress, exam timer, syllabus ticks.
   Content is always read from the page, never kept here, so the notes stay the only source. */
(function(){
  'use strict';

  /* ══ 1. THE RULES. Plain functions with no page access, so they can be tested with Node ══════════════════════
     A rating is { r, t }: r = 0 no idea or missed, 1 unsure or partly, 2 known. t = when, in milliseconds.
     A question marked point by point also has k = the numbers of the ticked points. */
  const isObject = x => !!x && typeof x === 'object' && !Array.isArray(x);

  /* Saved data can be damaged or from another version: keep only what has the right shape */
  function cleanRatings(raw){
    const out = {};
    if (isObject(raw)) Object.keys(raw).forEach(id => {
      const v = raw[id];
      if (!isObject(v) || ![0, 1, 2].includes(v.r) || !Number.isFinite(v.t)) return;
      out[id] = { r:v.r, t:v.t };
      if (Array.isArray(v.k)) out[id].k = v.k.filter(n => Number.isInteger(n) && n >= 0);
    });
    return out;
  }
  const cleanTopics = raw => Array.isArray(raw) ? raw.filter(x => typeof x === 'string') : [];

  /* Order of a round: no idea, unsure, not tried yet, then a third of the known ones, longest ago first.
     A different third comes up each time, so known cards return less often but are never dropped. */
  function pickRound(ids, ratings, random){
    const group = [[], [], [], []];
    ids.forEach(id => group[ratings[id] ? [0, 1, 3][ratings[id].r] : 2].push(id));
    const oldest = (a, b) => ratings[a].t - ratings[b].t;
    [0, 1, 3].forEach(g => group[g].sort(oldest));
    for (let i = group[2].length - 1; i > 0; i--){ const j = Math.floor((random || Math.random)() * (i + 1)); [group[2][i], group[2][j]] = [group[2][j], group[2][i]]; }
    const learn = group[0].length + group[1].length + group[2].length, known = group[3].length;
    const check = learn ? Math.ceil(known / 3) : known;
    return { ids:[...group[0], ...group[1], ...group[2], ...group[3].slice(0, check)], learn, check, known };
  }

  /* One round. "No idea" comes back a few cards later, "Unsure" once at the end. Nothing comes straight back:
     when no other card is left the round ends. Three looks at most, so a round always ends. */
  const GAP = 4, LOOKS = 3;
  const newRound = ids => ({ queue:ids.slice(), all:ids.slice(), first:{}, last:{}, looks:{}, returned:{} });
  function answerCard(s, r){
    const id = s.queue[0];
    if (id === undefined) return s;
    const rest = s.queue.slice(1), looks = (s.looks[id] || 0) + 1, returned = Object.assign({}, s.returned);
    if (rest.length && looks < LOOKS && r === 0) rest.splice(Math.min(GAP, rest.length), 0, id);
    if (rest.length && looks < LOOKS && r === 1 && !returned[id]){ returned[id] = true; rest.push(id); }
    return { queue:rest, all:s.all, returned,
      first:id in s.first ? s.first : Object.assign({}, s.first, { [id]:r }),
      last:Object.assign({}, s.last, { [id]:r }), looks:Object.assign({}, s.looks, { [id]:looks }) };
  }
  /* A second look comes minutes after seeing the answer, so it can lift a rating by one step only */
  const settled = (s, id) => Math.min(s.last[id], s.first[id] + 1);

  const weakest = (ids, ratings, n) => ids.filter(id => ratings[id] && ratings[id].r < 2)
    .sort((a, b) => ratings[a].r - ratings[b].r || ratings[a].t - ratings[b].t).slice(0, n);
  const tally = (ids, ratings) => ({ known:ids.filter(id => ratings[id] && ratings[id].r === 2).length,
    rated:ids.filter(id => ratings[id]).length, total:ids.length });

  /* Splits a model answer after each [1]. parts = [{ t:'text', v } | { t:'mark' } | { t:'br' } | { t:'node' }].
     Returns null unless the [1]s add up to the marks for the question: then the three buttons are used instead.
     A full stop or comma after a mark stays with the point before it. Every character keeps its order. */
  function splitPoints(parts, worth){
    if (worth < 2 || parts.filter(p => p.t === 'mark').length !== worth) return null;
    const points = []; let now = [];
    parts.forEach((p, i) => {
      if (p.t === 'text' && i && parts[i - 1].t === 'mark'){
        const cut = p.v.match(/^\s*[.,;:)]*\s*/)[0].length;
        points[points.length - 1].push({ i, a:0, b:cut });
        if (cut < p.v.length) now.push({ i, a:cut, b:p.v.length });
      } else now.push({ i });
      if (p.t === 'mark'){ points.push(now); now = []; }
    });
    return { points, rest:now };
  }
  const pointsRating = (ticked, total) => ticked >= total ? 2 : ticked > 0 ? 1 : 0;

  /* Timer state: len = minutes, left = milliseconds left when not running, end = clock time it runs out (0 = not running) */
  const MIN = 60000, clampMinutes = (n, usual) => Number.isFinite(n) ? Math.min(240, Math.max(5, Math.round(n))) : usual;
  function cleanTimer(raw, usual, now){
    const fresh = { len:usual, left:usual * MIN, end:0, hidden:false };
    if (!isObject(raw) || !Number.isFinite(raw.len) || !Number.isFinite(raw.left) || !Number.isFinite(raw.end)) return fresh;
    const len = clampMinutes(raw.len, usual);
    if (raw.end && (raw.end < now - 180 * MIN || raw.end > now + len * MIN + 1000)) return Object.assign(fresh, { len, left:len * MIN });
    return { len, left:Math.min(len * MIN, Math.max(0, raw.left)), end:Math.max(0, raw.end), hidden:raw.hidden === true };
  }
  const timeLeft = (s, now) => s.end ? Math.max(0, s.end - now) : s.left;
  function clockText(ms){
    const s = Math.ceil(ms / 1000), two = n => String(n).padStart(2, '0');
    return Math.floor(s / 3600) + ':' + two(Math.floor(s / 60) % 60) + ':' + two(s % 60);
  }

  const rules = { cleanRatings, cleanTopics, pickRound, newRound, answerCard, settled, weakest, tally, splitPoints, pointsRating, cleanTimer, timeLeft, clockText, clampMinutes };
  if (typeof window === 'undefined'){ module.exports = rules; return; }      // Node, for the tests

  /* ══ 2. SAVING ══════════════════════════════════════════════════════════════════════════════════════════════ */
  const BM = window.BM, { $, $$, on, emit, store, info, slug, cleanText } = BM;
  const mounts = name => $$('[data-mount="' + name + '"]');
  const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many || one + 's');
  let saves = store.works();
  let ratings = cleanRatings(store.get('ratings', {}));

  function change(edit){
    if (saves) ratings = cleanRatings(store.get('ratings', {}));             // another tab may have saved since
    edit(ratings);
    if (saves && !store.set('ratings', ratings)) saves = false;              // full or blocked: carry on in memory
    emit('study', {});
  }
  const rate = (id, r, k) => change(all => { all[id] = { r, t:Date.now() }; if (k) all[id].k = k; });
  const unrate = id => change(all => { delete all[id]; });

  /* Small DOM helper: make('p', 'class', child, 'text', …) */
  function make(tag, cls, ...kids){
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (tag === 'button') el.type = 'button';
    el.append(...kids.filter(k => k !== null && k !== undefined && k !== ''));
    return el;
  }
  const button = (cls, label, onClick) => { const b = make('button', cls, label); b.addEventListener('click', onClick); return b; };
  const link = (cls, label, id) => { const a = make('a', cls, label); a.href = '#' + id; return a; };

  /* One sign for each rating, everywhere: empty, half and full circle. Shape and words carry it, not only colour */
  function sign(r){
    const s = document.createElement('span');
    s.className = 'st-sign r' + r;
    s.innerHTML = '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6.25" fill="none" stroke="currentColor" stroke-width="1.8"/>' +
      (r === 1 ? '<path d="M8 1.75a6.25 6.25 0 0 0 0 12.5z" fill="currentColor"/>' : r === 2 ? '<circle cx="8" cy="8" r="6.25" fill="currentColor"/>' : '') + '</svg>';
    return s;
  }

  /* ══ 3. WHAT CAN BE RATED ═══════════════════════════════════════════════════════════════════════════════════
     Saved ids: d:<term>, f:<formula>, q:<page>-<question number>. */
  const items = new Map();
  function addItem(prefix, name, item){
    let id = prefix + name, n = 2;
    while (items.has(id)) id = prefix + name + '-' + n++;
    if (!item.el.id) item.el.id = id.replace(':', '-');
    items.set(id, Object.assign(item, { id }));
    return id;
  }

  /* Which notes explain which term. Headings on the definitions page give only the unit */
  const NOTES = {
    'u1-11':'business entrepreneur adding-value primary-sector secondary-sector tertiary-sector quaternary-sector',
    'u1-12':'limited-liability unlimited-liability cooperative non-governmental-organisation-ngo private-sector public-sector social-enterprise sole-trader partnership privately-held-company publicly-held-company',
    'u1-13':'csr vision-statement mission-statement strategic-objective tactical-objective ethical-objective shareholder-value',
    'u1-14':'stakeholder internal-stakeholder external-stakeholder',
    'u1-15':'merger joint-venture strategic-alliance franchising acquisition takeover horizontal-integration vertical-integration internal-growth external-growth',
    'u1-15b':'economies-of-scale diseconomies-of-scale',
    'u1-16':'multinational-corporation-mnc',
    'u2-21':'human-resource-planning gig-economy redundancy dismissal human-resource-management demographic-change labour-mobility flexi-time resistance-to-change',
    'u2-22':'delegation chain-of-command centralisation decentralisation bureaucracy span-of-control delayering organisation-chart levels-of-hierarchy tall-structure flat-structure matrix-structure project-based-organisation shamrock-organisation',
    'u2-23':'leadership management autocratic-leadership paternalistic-leadership democratic-leadership laissez-faire-leadership situational-leadership scientific-management intuitive-management',
    'u2-24':'motivation hygiene-factors motivators self-actualisation scientific-management-taylor hierarchy-of-needs-maslow two-factor-theory-herzberg acquired-needs-theory-mcclelland self-determination-theory-deci-and-ryan equity-theory expectancy-theory',
    'unit2-5':'job-enrichment job-enlargement empowerment salary time-rate piece-rate commission performance-related-pay-prp profit-related-pay employee-share-ownership-scheme fringe-payments job-rotation teamwork purpose',
    'unit2-6':'labour-turnover appraisal formative-appraisal summative-appraisal 360-degree-feedback self-appraisal',
    'unit2-7':'internal-recruitment external-recruitment induction-training on-the-job-training off-the-job-training',
    'u2-25':'organisational-culture culture-clash',
    'u2-26':'formal-communication barrier-to-communication informal-communication',
    'u2-27':'collective-bargaining work-to-rule strike lockout conciliation arbitration no-strike-agreement single-union-agreement industrial-democracy',
    'u3-31':'capital-expenditure revenue-expenditure',
    'u3-32':'loan-capital share-capital business-angel personal-funds retained-profit sale-of-assets overdraft trade-credit crowdfunding leasing microfinance-provider',
    'u3-33':'direct-cost indirect-cost-overhead revenue-stream total-revenue profit',
    'u3-34':'intangible-asset gross-profit net-profit depreciation statement-of-profit-or-loss statement-of-financial-position non-current-asset current-asset current-liability non-current-liability net-assets retained-earnings debtors trade-creditors cost-of-sales goodwill residual-value straight-line-method units-of-production-method',
    'u3-35':'liquidity gross-profit-margin profit-margin return-on-capital-employed-roce capital-employed current-ratio acid-test-ratio',
    'u3-36':'stock-turnover debtor-days creditor-days gearing-ratio insolvency bankruptcy',
    'u3-37':'working-capital cash-flow cash-flow-forecast net-cash-flow liquidity-position',
    'u3-38':'payback-period investment-appraisal average-rate-of-return-arr net-present-value-npv discount-factor',
    'unit3-8':'budget variance cost-centre profit-centre',
    'u4-41':'marketing market-share market-orientation product-orientation market-growth market-leader',
    'u4-42':'usp market-segmentation target-market positioning niche-market mass-market marketing-planning position-map differentiation',
    'u4-43':'sales-forecasting trend seasonal-variation cyclical-variation random-variation moving-average',
    'u4-44':'primary-research secondary-research qualitative-research sample market-research quantitative-research focus-group quota-sampling random-sampling convenience-sampling survey interview observation',
    'u4-45':'marketing-mix brand-loyalty brand-awareness brand-development brand-value',
    'unit4-6':'product-life-cycle product-portfolio extension-strategy',
    'unit4-7':'penetration-pricing price-skimming loss-leader price-elasticity-of-demand cost-plus-pricing premium-pricing predatory-pricing dynamic-pricing competitive-pricing contribution-pricing',
    'unit4-8':'above-the-line-promotion below-the-line-promotion through-the-line-promotion social-media-marketing',
    'unit4-9':'distribution-channel',
    'unit4-10':'people processes physical-evidence',
    'u4-46':'international-marketing global-localisation',
    'u5-51':'operations-management',
    'u5-52':'job-production batch-production mass-flow-production mass-customisation',
    'u5-53':'lean-production kaizen just-in-time-jit cradle-to-cradle quality-control quality-assurance quality-circle benchmarking total-quality-management-tqm',
    'u5-54':'outsourcing-subcontracting offshoring insourcing reshoring',
    'u5-55':'break-even-point contribution margin-of-safety fixed-costs variable-costs target-price total-contribution break-even-chart target-profit target-profit-output',
    'u5-56':'capacity-utilisation just-in-case-jic supply-chain buffer-stock lead-time reorder-level reorder-quantity defect-rate labour-productivity capital-productivity operating-leverage',
    'u5-57':'crisis-management contingency-planning',
    'u5-58':'research-and-development-r-and-d incremental-innovation disruptive-innovation patent copyright trademark',
    'u5-59':'management-information-system-mis data-analytics big-data data-mining cybercrime cloud-computing internet-of-things artificial-intelligence-ai digital-taylorism',
    'tl-swot':'swot-analysis',
    'tl-ansoff':'ansoff-matrix',
    'tl-steeple':'steeple-analysis',
    'tl-bcg':'bcg-matrix',
    'tl-plan':'business-plan',
    'tl-tree':'decision-tree expected-value',
    'nt-stats':'mean median mode quartiles standard-deviation',
    'tl-cbm':'circular-business-model',
    'tl-gantt':'gantt-chart',
    'tl-porter':'porter-s-generic-strategies',
    'tl-hofstede':'hofstede-s-cultural-dimensions',
    'nt-ffa':'force-field-analysis',
    'nt-contrib':'contribution-costing absorption-costing cost-to-buy-cost-to-make',
    'nt-cpa':'critical-path-analysis critical-path total-float free-float',
    'nt-reg':'simple-linear-regression scatter-diagram line-of-best-fit correlation extrapolation'
  };
  const notesFor = {};
  Object.keys(NOTES).forEach(id => NOTES[id].split(' ').forEach(term => { notesFor[term] = id; }));

  function readDefinitions(){
    let u = 0, group = '';
    $$('#page-defs .section-title, #page-defs .def-card').forEach(el => {
      if (el.matches('.section-title')){ const m = el.textContent.match(/Unit\s+([1-5])/); u = m ? +m[1] : 0; group = u ? 'Unit ' + u : /toolkit/i.test(el.textContent) ? 'Toolkit' : ''; return; }
      const term = $('.term', el), defn = $('.defn', el);
      if (!term || !defn || !group) return;
      const title = cleanText(term), notes = document.getElementById(notesFor[slug(title)] || '');
      addItem('d:', slug(title), { kind:'Definition', title, where:group, u, el, notes, off:!!notes && BM.isOff(notes),
        back:() => make('p', 'st-answer', defn.textContent.trim()) });
    });
  }

  function readFormulas(){
    $$('#page-formulas .formula-block').forEach(el => {
      const eq = $('.eq', el), name = eq && eq.firstElementChild;
      if (!name || name.matches('.equals,.frac')) return;
      const group = el.closest('.fs-group'), note = $('.formula-note', el), title = cleanText(name);
      addItem('f:', slug(title), { kind:'Formula', title, where:'Formula sheet', el, notes:null,
        given:el.classList.contains('booklet'), off:!!(group && $('.fs-title .off-tag', group)),
        back:() => {
          const right = eq.cloneNode(true), box = make('div', 'st-answer st-formula', right, note && note.cloneNode(true));
          right.firstElementChild.remove();                                   // the name is already the heading of the card
          $$('[id]', box).forEach(x => x.removeAttribute('id'));
          return box;
        } });
    });
  }

  const ROUNDS = { mock:'Number drill' };
  function readQuestions(){
    $$('details.qa').forEach(el => {
      const sum = $('summary', el), pg = el.closest('.page');
      if (!sum || !pg) return;
      const page = pg.id.slice(5), c = sum.cloneNode(true), marks = $('.marks', c);
      const worth = marks ? parseInt(marks.textContent.replace(/\D/g, ''), 10) || 0 : 0;
      if (marks) marks.remove();
      const text = cleanText(c), no = (text.match(/^(\d+)\.|^\(([a-z])\)/) || []).slice(1).find(Boolean) || slug(text).slice(0, 40);
      addItem('q:', page + '-' + no, { kind:'Question', title:(ROUNDS[page] || info[page].short || info[page].name) + ', question ' + no,
        where:text.replace(/^(\d+\.|\([a-z]\))\s*/, ''), el, worth });
    });
  }

  const itemsOf = test => Array.from(items.values()).filter(test);
  const idsOf = test => itemsOf(test).map(i => i.id);

  /* Syllabus ticks. The older version of the site kept them under another key: bring them across once */
  const boxes = $$('.syl input[data-topic]');
  const OLD_TICKS = 'bm-syllabus-done';
  function savedTopics(){
    if (store.get('syllabus', null) === null && saves){
      let old = [];
      try { old = cleanTopics(JSON.parse(localStorage.getItem(OLD_TICKS))); } catch (e) {}
      old = old.filter(t => boxes.some(b => b.dataset.topic === t));
      if (old.length) store.set('syllabus', old);
    }
    return cleanTopics(store.get('syllabus', []));
  }
  const topics = u => {
    const mine = boxes.filter(b => !u || b.dataset.topic.charAt(0) === String(u));
    return { done:mine.filter(b => b.checked).length, total:mine.length };
  };

  /* ══ 4. FOR THE OTHER SCRIPTS ═══════════════════════════════════════════════════════════════════════════════
     stats and totals count definitions that are on the revised syllabus. start() without a unit opens the choice. */
  const onSyllabus = u => i => i.kind === 'Definition' && !i.off && (!u || i.u === Number(u));
  let startCards = null;
  BM.study = {
    weak:() => weakest(Array.from(items.keys()), ratings, 5).map(id => {
      const i = items.get(id);
      return { title:i.title, kind:i.kind, href:'#' + i.el.id, where:i.where, r:ratings[id].r, u:i.u || 0 };
    }),
    stats:u => tally(idsOf(onSyllabus(u)), ratings),
    totals:() => tally(idsOf(onSyllabus()), ratings),
    topics,
    start:u => { if (startCards) startCards(u); else BM.go('defs'); }
  };

  /* ══ 5. CARDS: one tool for definitions and formulas ════════════════════════════════════════════════════════
     opts: page, title, lead, cardWord, groupName, decks = [{ key, name, sub, u, ids }], extra = { label, ids } */
  const CHOICES = [[2, 'Know it', 1], [1, 'Unsure', 2], [0, 'No idea', 3]];
  const key = text => { const k = make('kbd', 'st-key', text); k.setAttribute('aria-hidden', 'true'); return k; };

  function cardTool(mount, opts){
    const page = BM.page(opts.page), saveKey = 'deck-' + opts.page;
    const saved = store.get(saveKey, null);
    let chosen = isObject(saved) && opts.decks.find(d => d.key === saved.deck) || opts.decks[0];
    let extra = isObject(saved) && saved.extra === true;
    let round = null, shown = false, shownAt = 0, waiting = null;

    const deckIds = d => extra && opts.extra ? d.ids.concat(d.more) : d.ids;
    const hasExtra = opts.decks.some(d => d.more.length);

    /* ── choosing ── */
    function panel(message){
      endFocus(); round = null;
      const box = make('div', 'st-panel');
      box.append(make('h2', 'st-h', opts.title), make('p', 'st-lead', opts.lead));
      const set = make('fieldset', 'st-decks' + (opts.decks.length === 2 ? ' is-two' : ''));
      set.append(make('legend', 'sr-only', opts.groupName));
      const go = make('button', 'btn primary st-start'), plan = make('p', 'st-plan');

      const counts = [];
      opts.decks.forEach(d => {
        const input = make('input'), count = make('span', 'st-deck-n');
        input.type = 'radio'; input.name = 'st-' + opts.page; input.value = d.key; input.checked = d === chosen;
        input.addEventListener('change', () => { chosen = d; keep(); });
        counts.push(() => {
          const t = tally(deckIds(d), ratings);
          count.textContent = t.known ? t.known + ' of ' + t.total + ' known' : plural(t.total, 'card');
        });
        set.append(make('label', 'st-deck' + (d.u ? ' u' + d.u : ''), input, make('span', 'st-deck-name', d.name), make('span', 'st-deck-sub', d.sub), count));
      });
      box.append(set);

      if (hasExtra){
        const tick = make('input'), words = make('span');
        tick.type = 'checkbox'; tick.checked = extra;
        tick.addEventListener('change', () => { extra = tick.checked; keep(); });
        const row = make('label', 'st-extra', tick, words);
        counts.push(() => {
          const n = chosen.more.length;
          row.hidden = !n;
          words.textContent = 'Include ' + plural(n, opts.cardWord) + ' not on the revised syllabus';
        });
        box.append(row);
      }

      function keep(){ store.set(saveKey, { deck:chosen.key, extra }); update(); }
      function update(){
        counts.forEach(f => f());
        const p = pickRound(deckIds(chosen), ratings);
        go.textContent = p.ids.length ? 'Start ' + plural(p.ids.length, 'card') : 'No cards here yet';
        go.disabled = !p.ids.length;
        plan.textContent = !p.known ? '' : !p.learn ? 'You knew all of these last time. Check that they have stuck.'
          : plural(p.learn, 'card') + ' to learn first, then ' + p.check + ' of the ' + p.known + ' you already know.';
      }
      go.addEventListener('click', () => begin(pickRound(deckIds(chosen), ratings).ids));
      box.append(make('div', 'st-go', go, plan));
      if (message) box.append(make('p', 'st-note', message));
      mount.replaceChildren(box);
      update();
      panel.update = update; panel.go = go;
    }

    /* ── a round: the rest of the page is hidden, because the answers are on it ── */
    function begin(ids){
      if (!ids.length) return;
      round = newRound(ids);
      page.classList.add('st-testing'); mount.classList.add('st-live');
      window.scrollTo(0, 0);
      card();
    }
    const toTop = () => mount.scrollIntoView({ block:'start' });
    function endFocus(){ page.classList.remove('st-testing'); mount.classList.remove('st-live'); }
    const stopped = () => Object.keys(round.first).length ? 'Stopped. Your ratings so far are kept.' : '';
    function leave(){
      panel(stopped());
      toTop();
      panel.go.focus({ preventScroll:true });
    }

    function frame(item, face, actions, turned){
      const left = round.queue.length;
      const stop = button('btn quiet st-leave', 'Leave', leave); stop.append(key('Esc'));
      const count = make('p', 'st-left', plural(left, 'card') + ' left'); count.id = 'st-left-' + opts.page;
      const stack = make('div', 'st-stack', make('div', 'st-card' + (turned ? ' is-turned' : ''), ...face));
      stack.dataset.under = Math.min(2, left - 1);
      const box = make('div', 'st-round' + (item.u ? ' u' + item.u : ''),
        make('div', 'st-bar', make('h2', 'st-where', item.u ? info['unit' + item.u].name : item.kind === 'Definition' ? 'Business management toolkit' : item.given ? 'Given in the exam' : 'Memorise this'), count, stop),
        stack, make('div', 'st-actions', ...actions));
      mount.replaceChildren(box);
    }
    function term(item){ const t = make('h3', 'st-term', item.title); t.id = 'st-term-' + opts.page; return t; }

    function card(){
      const item = items.get(round.queue[0]);
      shown = false;
      const show = button('btn primary st-show', 'Show ' + opts.answerWord, turn); show.append(key('Space'));
      show.setAttribute('aria-describedby', 'st-term-' + opts.page + ' st-left-' + opts.page);
      frame(item, [term(item)], [show], false);
      show.focus({ preventScroll:true });
    }
    function turn(){
      if (shown) return;
      const item = items.get(round.queue[0]);
      shown = true; shownAt = performance.now();
      const back = item.back(); back.tabIndex = -1;
      const pick = CHOICES.map(([r, label, n]) => {
        const b = button('btn st-pick r' + r, sign(r), e => { if (e.detail && performance.now() - shownAt < 350) return; grade(r); });  // the second tap of a double tap
        b.append(label, key(n)); b.setAttribute('aria-keyshortcuts', n);
        return b;
      });
      frame(item, [term(item), back], pick, true);
      back.focus({ preventScroll:true });
    }
    function grade(r){
      if (!round || !shown) return;
      const id = round.queue[0];
      round = answerCard(round, r);
      rate(id, settled(round, id));
      if (round.queue.length) card(); else finish();
    }

    /* ── the end ── */
    function finish(){
      const s = round, by = r => s.all.filter(id => settled(s, id) === r);
      const knew = by(2), over = by(0).concat(by(1)), all = s.all.length;
      endFocus(); round = null;
      const head = make('h2', 'st-h', !over.length ? 'You knew all ' + all : knew.length ? 'You knew ' + knew.length + ' of ' + all : all === 1 ? 'This one needs another look' : 'All ' + all + ' need another look');
      head.tabIndex = -1;
      const box = make('div', 'st-panel st-end', head);
      const go = make('div', 'st-go');
      if (over.length){
        box.append(make('p', 'st-lead', over.length === 1 ? 'Read this one again, then test yourself on it.' : 'Read these ' + over.length + ' again, then test yourself on them.'));
        const list = make('ul', 'st-over');
        over.forEach(id => {
          const i = items.get(id), r = settled(s, id);
          const word = s.last[id] > r ? 'No idea at first' : CHOICES.find(c => c[0] === r)[1];
          const to = i.notes ? link('st-to', 'Notes: ' + cleanText(i.notes), i.notes.id) : link('st-to', opts.onPage, i.el.id);
          const back = i.back();
          list.append(make('li', i.u ? 'u' + i.u : '', make('div', 'st-over-t', make('strong', '', i.title), make('span', 'st-was', sign(r), word)), make('div', 'st-over-d', back, to)));
        });
        box.append(list);
        go.append(button('btn primary', over.length === 1 ? 'Go again with the one you missed' : 'Go again with the ones you missed', () => begin(over)));
      } else box.append(make('p', 'st-lead', 'Try them once more tomorrow, to check that they have stuck.'));
      if (knew.length && over.length) box.append(make('p', 'st-knew', make('strong', '', 'You knew: '), knew.map(id => items.get(id).title).join(', ') + '.'));
      go.append(button('btn' + (over.length ? '' : ' primary'), opts.another, () => { panel(); toTop(); panel.go.focus({ preventScroll:true }); }));
      box.append(go);
      mount.replaceChildren(box);
      toTop();
      head.focus({ preventScroll:true });
    }

    /* ── keys: only while a card is up, and never while the reader is typing or in another window of the page ── */
    document.addEventListener('keydown', e => {
      if (!round || BM.current() !== opts.page || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
      const at = e.target;
      if (document.querySelector('dialog[open]') || !(at === document.body || mount.contains(at))) return;
      if (e.key === 'Escape'){ e.preventDefault(); leave(); return; }
      const press = e.key === ' ' || e.key === 'Enter', pick = CHOICES.find(c => String(c[2]) === e.key);
      if (e.repeat && (press || pick)){ e.preventDefault(); return; }          // a held key must not run through the cards
      if (press && !(at.closest && at.closest('button,a'))){ e.preventDefault(); turn(); }
      if (pick && shown){ e.preventDefault(); grade(pick[0]); }
    });

    /* A link to something on this page ends the round, because the page is hidden behind it */
    on('arrive', ({ el }) => { if (round && page.contains(el) && !mount.contains(el)){ panel(stopped()); el.scrollIntoView({ block:'start' }); } });
    document.addEventListener('click', e => {
      const a = e.target.closest('a[href="#' + opts.page + '"]');
      if (a && round && BM.current() === opts.page) panel();
    });
    on('study', () => { if (!round && panel.update && mount.contains(panel.go)) panel.update(); });
    on('pageshow', ({ id }) => {
      if (id !== opts.page) return;
      if (waiting){ const f = waiting; waiting = null; f(); }
      else if (round) ($('.st-show', mount) || $('.st-answer', mount)).focus({ preventScroll:true });
    });

    panel();
    return deck => {
      const d = opts.decks.find(x => x.key === String(deck));
      const run = () => {
        if (d) chosen = d;
        panel();
        if (d) begin(pickRound(deckIds(d), ratings).ids); else panel.go.focus({ preventScroll:true });
      };
      if (BM.current() === opts.page) run(); else { waiting = run; BM.go(opts.page); }
    };
  }

  function flashcards(){
    const mount = mounts('flashcards')[0], defs = itemsOf(i => i.kind === 'Definition');
    if (!mount || !defs.length) return;
    const deck = (k, name, sub, u, mine) => ({ key:k, name, sub, u, ids:mine.filter(i => !i.off).map(i => i.id), more:mine.filter(i => i.off).map(i => i.id) });
    const decks = [1, 2, 3, 4, 5].map(u => deck(String(u), 'Unit ' + u, info['unit' + u].name.split(': ')[1], u, defs.filter(i => i.u === u)));
    decks.push(deck('kit', 'Toolkit', 'The 15 tools', 0, defs.filter(i => !i.u)), deck('all', 'Everything', 'All units and the toolkit', 0, defs));
    startCards = cardTool(mount, { page:'defs', title:'Test yourself', groupName:'Choose a unit', decks, extra:true,
      lead:'You see the term. Say or write what it means, then check.', cardWord:'term', answerWord:'definition', onPage:'Definition on this page', another:'Choose another unit' });
  }

  function formulaQuiz(){
    const mount = mounts('formula-quiz')[0], all = itemsOf(i => i.kind === 'Formula');
    if (!mount || !all.length) return;
    const deck = (k, name, sub, mine) => ({ key:k, name, sub, u:0, ids:mine.filter(i => !i.off).map(i => i.id), more:mine.filter(i => i.off).map(i => i.id) });
    cardTool(mount, { page:'formulas', title:'Test yourself', groupName:'Choose which formulas', extra:true,
      decks:[deck('learn', 'The ones I must memorise', 'Not printed in the exam', all.filter(i => !i.given)), deck('all', 'All formulas', 'Includes those given in the exam', all)],
      lead:'You see the name. Write the formula down, then check.', cardWord:'formula', answerWord:'formula', onPage:'See it on this page', another:'Choose again' });
  }

  /* ══ 6. MARKING YOUR OWN ANSWERS ════════════════════════════════════════════════════════════════════════════ */
  const QWORDS = ['Missed it', 'Partly', 'Got it'];
  const refreshers = [];

  function splitAnswer(ans, worth){
    const nodes = [];
    Array.from(ans.childNodes).forEach(n => { if (n.nodeName === 'P') nodes.push(document.createElement('br'), ...n.childNodes); else nodes.push(n); });
    const parts = nodes.map(n => n.nodeType === 3 ? { t:'text', v:n.nodeValue } : n.nodeName === 'BR' ? { t:'br' }
      : n.nodeType === 1 && /^\[1\]$/.test(n.textContent.trim()) ? { t:'mark' } : { t:'node' });
    const cut = splitPoints(parts, worth);
    if (!cut) return null;
    const build = (segs, into) => {
      let begun = false;
      segs.forEach(g => {
        const n = nodes[g.i];
        if (!begun && n.nodeName === 'BR') return;                            // each point starts on its own line already
        begun = true;
        into.append('a' in g ? document.createTextNode(n.nodeValue.slice(g.a, g.b)) : n);
      });
      return into;
    };
    const list = make('div', 'st-points'), ticks = [];
    list.setAttribute('role', 'group'); list.setAttribute('aria-label', 'Tick each point you made');
    cut.points.forEach(segs => {
      const box = make('input'); box.type = 'checkbox'; ticks.push(box);
      list.append(make('label', 'st-point', box, build(segs, make('span'))));
    });
    const rest = build(cut.rest, make('p', 'st-rest'));
    ans.replaceChildren(list, ...(rest.textContent.trim() ? [rest] : []));
    return ticks;
  }

  function question(item){
    const { el, id, worth } = item, ans = $('.ans', el), sum = $('summary', el);
    if (!ans) return;
    const state = make('span', 'st-state'); sum.append(state);                // its words come from CSS, so search never reads them
    const ticks = splitAnswer(ans, worth), bar = make('div', 'st-marking');
    let draw;

    if (ticks){
      const total = make('p', 'st-total'), none = button('btn st-none', 'I had none of these', () => { const was = ratings[id]; was && was.r === 0 ? unrate(id) : rate(id, 0, []); });
      total.setAttribute('role', 'status');
      ticks.forEach(t => t.addEventListener('change', () => {
        const k = ticks.map((x, i) => x.checked ? i : -1).filter(i => i >= 0);
        k.length ? rate(id, pointsRating(k.length, ticks.length), k) : unrate(id);
      }));
      bar.append(total, none);
      draw = now => {
        const k = now ? now.k || (now.r === 2 ? ticks.map((x, i) => i) : []) : [];
        ticks.forEach((t, i) => { t.checked = k.includes(i); });
        const n = ticks.filter(t => t.checked).length, text = n + ' of ' + ticks.length + ' points';
        if (total.textContent !== text) total.textContent = text;
        none.hidden = n > 0; none.setAttribute('aria-pressed', String(!!now && n === 0));
        return text;
      };
    } else {
      const picks = [2, 1, 0].map(r => {
        const b = button('btn st-pick r' + r, sign(r), () => { const was = ratings[id]; was && was.r === r ? unrate(id) : rate(id, r); });
        b.append(QWORDS[r]); b.dataset.r = r;
        return b;
      });
      const row = make('div', 'st-picks', ...picks), ask = make('p', 'st-ask', 'How did you do?');
      ask.id = 'st-ask-' + id.slice(2); row.setAttribute('role', 'group'); row.setAttribute('aria-labelledby', ask.id);
      bar.append(ask, row);
      draw = now => { picks.forEach(b => b.setAttribute('aria-pressed', String(!!now && now.r === +b.dataset.r))); return now ? QWORDS[now.r] : ''; };
    }
    ans.append(bar);
    refreshers.push(() => {
      const now = ratings[id], text = draw(now);
      state.replaceChildren(...(now ? [sign(now.r)] : []));
      state.dataset.text = now ? text : 'Write your answer first';
      state.classList.toggle('is-rated', !!now);
    });
  }

  function questions(){
    const all = itemsOf(i => i.kind === 'Question');
    all.forEach(i => { try { question(i); } catch (e) { console.error('Study: question ' + i.id, e); } });
    const seen = new Set();
    all.forEach(({ el }) => {
      const pg = el.closest('.page');
      if (seen.has(pg)) return; seen.add(pg);
      const before = el.previousElementSibling && el.previousElementSibling.matches('.qa-tools') ? el.previousElementSibling : el;
      before.before(make('p', 'st-self', 'After you open a question, mark your own answer. This is a self-check, not an official mark.'));
    });
    const draw = () => refreshers.forEach(f => f());
    on('study', draw); draw();
    /* Following a link to a question: focus it, but leave it closed so the answer is not given away */
    on('arrive', ({ el }) => { if (el.matches('details.qa') && arrived) $('summary', el).focus({ preventScroll:true }); });
  }
  let arrived = false;
  on('pageshow', () => setTimeout(() => { arrived = true; }, 0));

  /* ══ 7. SYLLABUS TICKS ══════════════════════════════════════════════════════════════════════════════════════ */
  function syllabus(){
    const label = $('#syl-count');
    const draw = () => { if (label) label.textContent = topics().done + ' of ' + boxes.length + ' done.'; };
    const read = () => { const done = savedTopics(); boxes.forEach(b => { b.checked = done.includes(b.dataset.topic); }); draw(); };
    boxes.forEach(b => {
      b.addEventListener('change', () => { if (saves) store.set('syllabus', boxes.filter(x => x.checked).map(x => x.dataset.topic)); draw(); emit('study', {}); });
    });
    read();
    syllabus.read = read;
  }

  /* ══ 8. HOME: GO OVER THESE, AND PROGRESS ═══════════════════════════════════════════════════════════════════ */
  function weakList(){
    const mount = mounts('weak-list')[0];
    if (!mount) return;
    const draw = () => {
      const weak = BM.study.weak();
      if (!weak.length){ mount.replaceChildren(); return; }
      const list = make('ul', 'st-weak');
      weak.forEach(w => {
        const a = link('', '', w.href.slice(1));
        a.append(sign(w.r), make('strong', '', w.title), make('span', 'st-weak-k', w.kind === 'Question' ? w.where : w.kind + (w.u ? ', ' + w.where : '')));
        list.append(make('li', w.u ? 'u' + w.u : '', a));
      });
      mount.replaceChildren(make('h2', 'st-h', 'Go over these'), list);
    };
    on('study', draw); draw();
  }

  function progress(){
    const mount = mounts('progress')[0];
    if (!mount) return;
    let asking = false;
    const meter = (n, total, what) => {
      const fill = make('span', 'st-fill'); fill.style.width = (total ? n / total * 100 : 0) + '%';
      const track = make('span', 'st-track', fill); track.setAttribute('aria-hidden', 'true');
      const num = make('span', 'st-num', make('b', '', String(n)), ' of ' + total);
      const cell = make('td', '', make('span', 'st-cell', num, track)); cell.dataset.what = what;
      return cell;
    };
    function footer(){
      const box = make('div', 'st-saved');
      const text = make('p', '', saves ? 'Saved only in this browser.' : 'Your browser is not saving this, so it lasts until you close or reload the page.');
      if (!asking){
        box.append(text, button('btn quiet st-clear', 'Clear my progress', () => { asking = true; draw(); $('.st-keep', mount).focus(); }));
      } else {
        box.append(make('p', '', make('strong', '', 'Clear every rating, mark and topic tick? '), 'You cannot undo this.'),
          button('btn st-wipe', 'Clear everything', clear),
          button('btn st-keep', 'Keep my progress', () => { asking = false; draw(); $('.st-clear', mount).focus(); }));
      }
      return box;
    }
    function clear(){
      asking = false;
      if (saves) store.set('syllabus', []);                                   // an empty list, not no list: the old ticks must not come back
      boxes.forEach(b => { b.checked = false; });
      change(all => Object.keys(all).forEach(id => { delete all[id]; }));
      if (syllabus.read) syllabus.read();
      const first = $('.st-h', mount); if (first){ first.tabIndex = -1; first.focus({ preventScroll:true }); }
    }
    function draw(){
      const any = Object.keys(ratings).some(id => items.has(id)) || topics().done > 0;
      if (!any){
        mount.replaceChildren(make('h2', 'st-h', 'Your progress'), make('p', 'st-invite', 'Nothing here yet. ',
          button('st-textlink', 'Start with the flashcards', () => BM.study.start()), ' and this fills in as you rate yourself.'));
        return;
      }
      const table = make('table', 'st-progress');
      table.append(make('caption', 'sr-only', 'Your progress in each unit'));
      const heads = make('tr');
      ['Unit', 'Definitions you know', 'Topics you ticked'].forEach(t => { const th = make('th', '', t); th.scope = 'col'; heads.append(th); });
      const body = make('tbody');
      [1, 2, 3, 4, 5].forEach(u => {
        const d = BM.study.stats(u), t = topics(u), th = make('th', '', link('', info['unit' + u].name, 'unit' + u)); th.scope = 'row';
        body.append(make('tr', 'u' + u, th, meter(d.known, d.total, 'Definitions you know'), meter(t.done, t.total, 'Topics you ticked')));
      });
      table.append(make('thead', '', heads), body);
      mount.replaceChildren(make('h2', 'st-h', 'Your progress'),
        make('p', 'st-lead', 'Only what you rate or tick counts, and only topics on the revised syllabus.'), table, footer());
    }
    on('study', draw); draw();
  }

  /* ══ 9. EXAM TIMER: reads the clock each time, so a sleeping tab or a reload cannot make it wrong ════════════ */
  function timers(){ mounts('timer').forEach(m => { try { timer(m); } catch (e) { console.error('Study: timer', e); } }); }
  function timer(mount){
    const pageId = mount.closest('.page').id.slice(5), name = 'timer-' + pageId;
    const usual = clampMinutes(parseInt(mount.dataset.minutes, 10), 90);
    let s = cleanTimer(store.get(name, null), usual, Date.now()), wake = 0;
    const save = () => store.set(name, s);

    const time = make('p', 'st-clock'); time.setAttribute('role', 'timer'); time.setAttribute('aria-live', 'off'); time.setAttribute('aria-label', 'Time left');
    const says = make('p', 'st-says'); says.setAttribute('role', 'status');
    const len = make('input'); len.type = 'number'; len.min = 5; len.max = 240; len.step = 5; len.inputMode = 'numeric';
    const length = make('label', 'st-length', make('span', '', 'Length'), len, make('span', '', 'minutes'));
    len.addEventListener('change', () => { const n = clampMinutes(parseFloat(len.value), s.len); s = { len:n, left:n * MIN, end:0, hidden:s.hidden }; save(); draw(); });
    const main = button('btn primary st-run', '', () => {
      const now = Date.now();
      s = s.end ? Object.assign({}, s, { left:timeLeft(s, now), end:0 }) : Object.assign({}, s, { end:now + s.left });
      save(); draw();
    });
    const reset = button('btn', 'Reset', () => { s = { len:s.len, left:s.len * MIN, end:0, hidden:s.hidden }; save(); draw(); main.focus({ preventScroll:true }); });
    const hide = button('btn quiet', '', () => { s.hidden = !s.hidden; save(); draw(); });
    mount.replaceChildren(make('div', 'st-timer', time, says, length, make('div', 'st-timer-b', main, reset, hide)));

    function draw(){
      clearTimeout(wake);
      const left = timeLeft(s, Date.now()), full = s.left === s.len * MIN && !s.end, done = left <= 0, running = !!s.end && !done;
      time.textContent = clockText(left); time.hidden = s.hidden && !done;
      const last = !done && !full && left <= 10 * MIN && s.len > 10;
      const text = done ? 'Time is up. Finish your sentence, then mark your work.' : last ? 'Last 10 minutes' : !full && !running ? 'Paused' : s.hidden ? (running ? 'Timer running' : 'Timer hidden') : '';
      if (says.textContent !== text) says.textContent = text;
      mount.classList.toggle('is-on', running || (!full && !done)); mount.classList.toggle('is-last', last); mount.classList.toggle('is-done', done);
      length.hidden = !full; if (document.activeElement !== len || full) len.value = s.len;
      main.hidden = done; main.textContent = running ? 'Pause' : full ? 'Start timer' : 'Carry on';
      reset.hidden = running || full;                                         // pause first: no reset by a slip of the finger
      hide.hidden = done; hide.textContent = s.hidden ? 'Show time' : 'Hide time';
      if (running) wake = setTimeout(draw, left % 1000 || 1000);
    }
    document.addEventListener('visibilitychange', () => { if (!document.hidden) draw(); });
    on('pageshow', ({ id }) => { if (id === pageId) draw(); });
    draw();
  }

  /* ══ 10. START. One tool failing must never stop the others, or the site ════════════════════════════════════ */
  [readDefinitions, readFormulas, readQuestions, syllabus, flashcards, formulaQuiz, questions, weakList, progress, timers].forEach(f => {
    try { f(); } catch (e) { console.error('Study: ' + f.name + ' did not start', e); }
  });

  /* Another tab rated or ticked something */
  window.addEventListener('storage', e => {
    if (e.key !== null && !/^bm:(ratings|syllabus)$/.test(e.key)) return;
    ratings = cleanRatings(store.get('ratings', {}));
    if (syllabus.read) syllabus.read();
    emit('study', {});
  });

  /* Storage blocked: say so once, on the first page where it matters */
  if (!saves){
    let told = false;
    on('pageshow', ({ id, el }) => {
      const at = told ? null : $('[data-mount="flashcards"],[data-mount="formula-quiz"],[data-mount="timer"],.st-self,.syl', el);
      if (!at || id === 'home') return;                                       // the home page says it under the progress table
      told = true;
      at.before(make('p', 'st-blocked', 'Your browser is not saving anything for this site, so ratings and ticks last only until you close or reload this page.'));
    });
  }
})();
