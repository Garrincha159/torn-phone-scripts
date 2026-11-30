// ==UserScript==
// @name         Torn Suite — Blackjack Advisor (PDA)
// @namespace    torn-suite
// @version      1.2.1.202611300741
// @description  Basic-strategy advisor, odds, hand tracker, tap mode and GitHub-Gist sync for Torn blackjack. Built from the Torn Suite extension.
// @match        https://www.torn.com/page.php?sid=blackjack*
// @match        https://torn.com/page.php?sid=blackjack*
// @run-at       document-start
// @updateURL   https://raw.githubusercontent.com/Garrincha159/torn-phone-scripts/main/torn-blackjack-advisor.user.js
// @downloadURL https://raw.githubusercontent.com/Garrincha159/torn-phone-scripts/main/torn-blackjack-advisor.user.js
// ==/UserScript==
(function () {
// blackjack-hook.js — MAIN world, document_start, page.php?sid=blackjack only.
// Copies each blackjackData response (plus the "step" that was sent) to the
// isolated-world advisor via window.postMessage. Read-only: never changes requests.
(function () {
  'use strict';
  if (window.__tsbjHook) return;
  window.__tsbjHook = true;

  // Fast mode (toggle in the advisor's Chart tab, stored in localStorage "tsbj:fast"):
  // Torn's blackjack script waits 300–500 ms per card / reveal before enabling the
  // buttons. Only timers created by black_jack.js with those delays are shortened.
  const fastOn = () => { try { return localStorage.getItem('tsbj:fast') !== '0'; } catch (e) { return false; } };
  const st = window.setTimeout;
  window.setTimeout = function (fn, delay) {
    if ((delay === 300 || delay === 400 || delay === 500) && typeof fn === 'function' && fastOn()) {
      const stack = (new Error().stack || '');
      if (stack.indexOf('black_jack.js') !== -1) {
        const args = Array.prototype.slice.call(arguments);
        args[1] = Math.round(delay / 10);
        return st.apply(this, args);
      }
    }
    return st.apply(this, arguments);
  };
  const markFast = () => { try { document.documentElement.classList.toggle('tsbj-fast', fastOn()); } catch (e) { /* ignore */ } };
  markFast();
  document.addEventListener('DOMContentLoaded', markFast);
  window.addEventListener('storage', markFast);
  window.addEventListener('tsbj-fast', markFast);

  const isBJ = (url) => typeof url === 'string' && url.indexOf('sid=blackjackData') !== -1;

  function stepOf(body) {
    try {
      if (typeof body === 'string') return new URLSearchParams(body).get('step');
      if (body instanceof URLSearchParams) return body.get('step');
      if (typeof FormData !== 'undefined' && body instanceof FormData) return body.get('step');
    } catch (e) { /* ignore */ }
    return null;
  }

  function emit(step, text) {
    let json;
    try { json = JSON.parse(text); } catch (e) { return; }
    window.postMessage({ __tsbj: 1, step: step ? String(step) : null, json }, location.origin);
  }

  const open = XMLHttpRequest.prototype.open;
  const send = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.open = function (method, url) {
    this.__tsbjUrl = String(url);
    return open.apply(this, arguments);
  };
  XMLHttpRequest.prototype.send = function (body) {
    if (isBJ(this.__tsbjUrl)) {
      const step = stepOf(body);
      this.addEventListener('load', () => {
        try { if (this.responseType === '' || this.responseType === 'text') emit(step, this.responseText); } catch (e) { /* ignore */ }
      });
    }
    return send.apply(this, arguments);
  };

  if (window.fetch) {
    const f = window.fetch;
    window.fetch = function (input, init) {
      const url = typeof input === 'string' ? input : input && input.url;
      const p = f.apply(this, arguments);
      if (isBJ(url)) {
        const step = stepOf(init && init.body);
        p.then((r) => r.clone().text().then((t) => emit(step, t))).catch(() => {});
      }
      return p;
    };
  }
})();
})();
// blackjack-advisor.js — Torn Blackjack (page.php?sid=blackjack) advisor + hand tracker.
// Strategy = beatingbonuses.com calculator with Torn's rules:
//   8 decks, dealer stands on soft 17, double on any 2 cards, dealer does NOT peek,
//   double after split, hit split aces, 6-card Charlie, full early surrender, per-hand optimisation.
// On top of the chart, an infinite-deck EV engine (same rules) gives the expected value of
// every option, and overrides the chart in the one multi-card spot where it is clearly wrong
// (hard 16 vs 10 with 5 cards: any non-bust card is a 6-card Charlie, so hit).
// Every round is logged (via content/blackjack-hook.js, MAIN world) to chrome.storage.local
// "bj:hands" so results can be compared with what the odds say they should be.
// Suggestion-only: it never clicks anything.
(function () {
  'use strict';

  // ======================= strategy chart (pure) =======================
  // Columns: dealer upcard 2,3,4,5,6,7,8,9,10,A
  const HARD = {
    '5-7': 'H H H H H H H H H R',
    8:     'H H H H H H H H H H',
    9:     'H D D D D H H H H H',
    10:    'D D D D D D D D H H',
    11:    'D D D D D D D D H H',
    12:    'H H S3 S3 S3 H H H H R',
    13:    'S3 S3 S4 S4 S4 H H H H R',
    14:    'S4 S4 S4 S4 S4 H H H R R',
    15:    'S4 S4 S4 S4 S4 H H H R R',
    16:    'S4 S4 S S S H H R Rs R',
    17:    'S S S S S S S S4 S4 RS4',
    '18+': 'S S S S S S S S S S',
  };
  const SOFT = { // keyed by the non-ace part: A,2 … A,10
    2:  'H H H H D H H H H H',
    3:  'H H H D D H H H H H',
    4:  'H H H D D H H H H H',
    5:  'H H D D D H H H H H',
    6:  'H D D D D H H H H H',
    7:  'S3 DS3 DS3 DS3 DS3 S4 S3 H H H',
    8:  'S4 S4 S4 S4 S4 S4 S4 S4 S3 S4',
    9:  'S4 S4 S4 S4 S4 S4 S4 S4 S4 S4',
    10: 'S4 S4 S4 S4 S4 S4 S4 S4 S4 S4',
  };
  const PAIRS = { // keyed by card value (11 = aces)
    2:  'P P P P P P H H H H',
    3:  'H P P P P P H H H R',
    4:  'H H H P P H H H H H',
    5:  'D D D D D D D D H H',
    6:  'P P P P P H H H H R',
    7:  'P P P P P P H H R R',
    8:  'P P P P P P P P Rs R',
    9:  'P P P P P S P P S S',
    10: 'S S S S S S S S S S',
    11: 'P P P P P P P P P P',
  };
  const splitRows = (o) => { const r = {}; for (const k in o) r[k] = o[k].split(' '); return r; };
  const T = { hard: splitRows(HARD), soft: splitRows(SOFT), pairs: splitRows(PAIRS) };
  const DEALER_COLS = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'A'];

  const LEGEND = {
    H: 'Hit', S: 'Stand',
    S3: 'Stand with 2–3 cards, hit with 4', S4: 'Stand with 2–4 cards, hit with 5',
    D: 'Double if possible, otherwise hit', DS3: 'Double if possible, otherwise S3',
    P: 'Split', R: 'Surrender if possible, otherwise hit',
    Rs: 'Surrender if possible, otherwise stand', RS4: 'Surrender if possible, otherwise S4',
  };

  function cardValue(rank) {
    if (rank === 'A') return 11;
    if (rank === 'J' || rank === 'Q' || rank === 'K') return 10;
    return parseInt(rank, 10);
  }
  const ev1 = (rank) => { const v = cardValue(rank); return v === 11 ? 1 : v; }; // ace = 1 for the engine
  const upLabel = (rank) => (cardValue(rank) === 11 ? 'A' : String(cardValue(rank)));

  function evalHand(ranks) {
    let sum = 0, aces = 0;
    for (const r of ranks) { const v = cardValue(r); if (v === 11) { aces++; sum += 1; } else sum += v; }
    const soft = aces > 0 && sum + 10 <= 21;
    return { total: soft ? sum + 10 : sum, soft, n: ranks.length };
  }

  function dealerCol(rank) { const v = cardValue(rank); return v === 11 ? 9 : v - 2; }

  function lookup(ranks, upRank, canSplit) {
    const col = dealerCol(upRank);
    const h = evalHand(ranks);
    if (ranks.length === 2 && canSplit && cardValue(ranks[0]) === cardValue(ranks[1])) {
      const v = cardValue(ranks[0]);
      return { table: 'pairs', row: String(v), col, code: T.pairs[v][col], hand: h };
    }
    if (h.soft) {
      if (h.total >= 13) { const k = h.total - 11; return { table: 'soft', row: String(k), col, code: T.soft[k][col], hand: h }; }
      return { table: 'soft', row: 'A,A', col, code: 'H', hand: h };
    }
    let row;
    if (h.total <= 7) row = '5-7';
    else if (h.total >= 18) row = '18+';
    else row = String(h.total);
    return { table: 'hard', row, col, code: T.hard[row][col], hand: h };
  }

  function resolve(code, n, can) {
    switch (code) {
      case 'H': return 'hit';
      case 'S': return 'stand';
      case 'S3': return n <= 3 ? 'stand' : 'hit';
      case 'S4': return n <= 4 ? 'stand' : 'hit';
      case 'D': return can.doubleDown ? 'doubleDown' : 'hit';
      case 'DS3': return can.doubleDown ? 'doubleDown' : resolve('S3', n, can);
      case 'P': return can.split ? 'split' : 'hit';
      case 'R': return can.surrender ? 'surrender' : 'hit';
      case 'Rs': return can.surrender ? 'surrender' : 'stand';
      case 'RS4': return can.surrender ? 'surrender' : resolve('S4', n, can);
    }
    return null;
  }

  // ======================= EV engine (infinite deck, same rules) =======================
  // No peek: a dealer blackjack takes every bet on the table (doubles and splits included).
  const P = [0, 1 / 13, 1 / 13, 1 / 13, 1 / 13, 1 / 13, 1 / 13, 1 / 13, 1 / 13, 1 / 13, 4 / 13];

  function dealerDist(up) {
    const memo = new Map();
    function play(s, a) {
      const t = s + (a && s + 10 <= 21 ? 10 : 0);
      if (t >= 17) { const r = [0, 0, 0, 0, 0, 0]; if (t > 21) r[5] = 1; else r[t - 17] = 1; return r; }
      const k = s * 2 + (a ? 1 : 0);
      if (memo.has(k)) return memo.get(k);
      const r = [0, 0, 0, 0, 0, 0];
      for (let c = 1; c <= 10; c++) { const sub = play(s + c, a || c === 1); for (let i = 0; i < 6; i++) r[i] += P[c] * sub[i]; }
      memo.set(k, r); return r;
    }
    const out = { bj: 0, f: [0, 0, 0, 0, 0], bust: 0 };
    for (let h = 1; h <= 10; h++) {
      if ((up === 1 && h === 10) || (up === 10 && h === 1)) { out.bj += P[h]; continue; }
      const sub = play(up + h, up === 1 || h === 1);
      for (let i = 0; i < 5; i++) out.f[i] += P[h] * sub[i];
      out.bust += P[h] * sub[5];
    }
    return out;
  }

  const engines = {};
  function engine(up) {
    if (engines[up]) return engines[up];
    const D = dealerDist(up);
    const charlie = 1 - 2 * D.bj;
    const standMemo = {};
    function stand(t) {
      if (standMemo[t] !== undefined) return standMemo[t];
      let ev = -D.bj + D.bust;
      for (let i = 0; i < 5; i++) { const f = 17 + i; ev += D.f[i] * (t > f ? 1 : t < f ? -1 : 0); }
      return (standMemo[t] = ev);
    }
    const tot = (s, a) => s + (a && s + 10 <= 21 ? 10 : 0);
    const hitMemo = new Map();
    function hit(s, a, n) {
      const k = s * 100 + (a ? 50 : 0) + n;
      if (hitMemo.has(k)) return hitMemo.get(k);
      let ev = 0;
      for (let c = 1; c <= 10; c++) {
        const s2 = s + c, a2 = a || c === 1;
        if (s2 > 21) ev -= P[c];
        else if (n + 1 >= 6) ev += P[c] * charlie;
        else ev += P[c] * Math.max(stand(tot(s2, a2)), hit(s2, a2, n + 1));
      }
      hitMemo.set(k, ev); return ev;
    }
    function dbl(s, a) {
      let ev = 0;
      for (let c = 1; c <= 10; c++) { const s2 = s + c; ev += P[c] * (s2 > 21 ? -2 : 2 * stand(tot(s2, a || c === 1))); }
      return ev;
    }
    const splitMemo = {};
    function splitEV(v) {
      if (splitMemo[v] !== undefined) return splitMemo[v];
      let ev = 0;
      for (let c = 1; c <= 10; c++) {
        const s = v + c, a = v === 1 || c === 1;
        ev += P[c] * Math.max(stand(tot(s, a)), hit(s, a, 2), dbl(s, a));
      }
      return (splitMemo[v] = 2 * ev);
    }
    // vals: 1..10 (ace = 1). Returns EV (in base bets) of every option that is open.
    function actions(vals, can) {
      let s = 0, a = false; for (const v of vals) { s += v; if (v === 1) a = true; }
      const n = vals.length, t = tot(s, a);
      const r = {};
      if (t > 21) return r;
      if (n === 2 && t === 21 && !can.afterSplit) { r.natural = 1.5 * (1 - D.bj); return r; }
      r.stand = n >= 6 ? charlie : stand(t);
      if (n < 6) r.hit = hit(s, a, n);
      if (can.doubleDown && n === 2) r.doubleDown = dbl(s, a);
      if (can.split && n === 2 && vals[0] === vals[1]) r.split = splitEV(vals[0]);
      if (can.surrender) r.surrender = -0.5;
      return r;
    }
    return (engines[up] = { D, stand, actions, charlie });
  }

  const bestOf = (ev) => Object.keys(ev).reduce((a, b) => (ev[a] >= ev[b] ? a : b), Object.keys(ev)[0]);

  // Chart advice + EVs; engine overrides the chart only for 3+ card hands where the
  // 2-card chart is clearly wrong (gap > 0.02 bets).
  function advise(ranks, upRank, can) {
    const cell = lookup(ranks, upRank, !!can.split);
    let action = resolve(cell.code, ranks.length, can);
    const ev = engine(ev1(upRank)).actions(ranks.map(ev1), can);
    let override = false;
    if (ranks.length >= 3 && ev[action] !== undefined) {
      const b = bestOf(ev);
      if (ev[b] - ev[action] > 0.02) { action = b; override = true; }
    }
    return Object.assign(cell, { action, ev, override });
  }

  // After a split Torn deals each hand with ONE card; the only sensible move is to draw.
  function splitDraw(ranks, can) {
    return { table: 'hard', row: '', col: -1, code: 'H', hand: evalHand(ranks), ev: {}, override: false, action: can.hit ? 'hit' : null, oneCard: true };
  }

  // Expected value of one round (in base bets) with perfect play under Torn's rules.
  let gameEVCache = null;
  function gameEV() {
    if (gameEVCache !== null) return gameEVCache;
    let tot = 0;
    for (let up = 1; up <= 10; up++) for (let a = 1; a <= 10; a++) for (let b = 1; b <= 10; b++) {
      const ev = engine(up).actions([a, b], { doubleDown: 1, split: 1, surrender: 1 });
      tot += P[up] * P[a] * P[b] * ev[bestOf(ev)];
    }
    return (gameEVCache = tot);
  }

  function handKey(ranks) { // key for the starting 2-card hand
    const [a, b] = ranks.map(cardValue);
    if (a === b) return a === 11 ? 'A,A' : a + ',' + a;
    if (a === 11 || b === 11) { const o = a === 11 ? b : a; return o === 10 ? 'BJ' : 'A,' + o; }
    return 'H' + (a + b);
  }


  // ======================= Torn event-log import (pure) =======================
  // Rebuilds rounds from the text of Torn's log page (Home → Log, filtered on blackjack).
  // Each entry is "HH:MM:SS - DD/MM/YY" followed by "You …". Times are read as UTC+offset
  // given by tzOffsetMin (Lisbon in winter = 0). Money: net = everything returned − everything wagered.
  const num = (x) => Number(String(x).replace(/[^0-9]/g, ''));
  const cardsOf = (x) => x.split(',').map((c) => c.trim()).filter(Boolean);
  function parseTornLog(text, tzOffsetMin) {
    const tz = (tzOffsetMin || 0) * 60000;
    const re = /(\d{2}):(\d{2}):(\d{2})\s*-\s*(\d{2})\/(\d{2})\/(\d{2})\s*\n?\s*(You [^\n]*blackjack[^\n]*)/g;
    const ev = [];
    let m;
    while ((m = re.exec(text))) {
      const t = Date.UTC(2000 + +m[6], +m[5] - 1, +m[4], +m[1], +m[2], +m[3]) - tz;
      ev.push({ t, s: m[7].trim(), i: ev.length });
    }
    ev.sort((a, b) => a.t - b.t || b.i - a.i); // the page lists newest first; same-second lines keep log order reversed
    const rounds = [];
    let r = null;
    const close = () => { if (r && r.results.length) rounds.push(r); r = null; };
    for (const e of ev) {
      const s = e.s;
      let x;
      if ((x = /started a game of blackjack with a \$([\d,]+) bet \(([^)]*) vs ([^)]*)\)/.exec(s))) {
        close();
        r = { t: e.t, bet: num(x[1]), p: cardsOf(x[2]), up: x[3].trim(), wag: num(x[1]), ret: 0, split: false, acts: [], results: [] };
      } else if (!r) continue;
      else if ((x = /split on blackjack for an extra \$([\d,]+)/.exec(s))) { r.wag += num(x[1]); r.split = true; r.acts.push({ k: 'split' }); }
      else if ((x = /doubled down on blackjack for an extra \$([\d,]+) receiving (\w+)/.exec(s))) { r.wag += num(x[1]); r.acts.push({ k: 'double', c: x[2] }); }
      else if ((x = /hit on blackjack receiving (\w+) \(([^)]*) vs/.exec(s))) r.acts.push({ k: 'hit', cards: cardsOf(x[2]) });
      else if ((x = /beat the dealer on blackjack( with a natural)?( with a \d card charlie)? and won \$([\d,]+) \(([^)]*) vs ([^)]*)\)/.exec(s))) { r.ret += num(x[3]); r.results.push({ kind: x[1] ? 'natural' : x[2] ? 'charlie' : 'won', cards: cardsOf(x[4]), dealer: cardsOf(x[5]), n: r.acts.length }); }
      else if ((x = /(lost to the dealer|went bust) on blackjack losing your \$([\d,]+) bet \(([^)]*) vs ([^)]*)\)/.exec(s))) r.results.push({ kind: x[1] === 'went bust' ? 'bust' : 'lost', cards: cardsOf(x[3]), dealer: cardsOf(x[4]), n: r.acts.length });
      else if ((x = /tied the dealer on blackjack recovering your \$([\d,]+) bet \(([^)]*) vs ([^)]*)\)/.exec(s))) { r.ret += num(x[1]); r.results.push({ kind: 'tie', cards: cardsOf(x[2]), dealer: cardsOf(x[3]), n: r.acts.length }); }
      else if ((x = /surrendered on blackjack recovering \$([\d,]+) \(([^)]*) vs ([^)]*)\)/.exec(s))) { r.ret += num(x[1]); r.results.push({ kind: 'surrender', cards: cardsOf(x[2]), dealer: cardsOf(x[3]), n: r.acts.length }); }
      if (r && r.results.length >= (r.split ? 2 : 1)) close();
    }
    close();
    return rounds.map(logRoundToRecord);
  }

  const RES_OF = { won: 'won', charlie: 'won', natural: 'wonNatural', lost: 'lost', bust: 'lost', tie: 'draw', surrender: 'surrendered' };
  function logRoundToRecord(r) {
    const up = r.up;
    const steps = [];
    const decide = (ranks, can, did, t) => {
      const adv = advise(ranks, up, can);
      const ev = adv.ev || {};
      const b = bestOf(ev);
      const c = ev[did] !== undefined && b ? Math.max(0, ev[b] - ev[did]) : 0;
      const x = ev[did] !== undefined && ev[adv.action] !== undefined ? ev[adv.action] - ev[did] : 0;
      steps.push({ s: did, h: ranks.join(','), u: upLabel(up), a: adv.action, c: +c.toFixed(4), x: +x.toFixed(4), src: 'log', t });
    };
    const first = { doubleDown: 1, surrender: 1 };
    if (cardValue(r.p[0]) === cardValue(r.p[1])) first.split = 1;
    const natural = evalHand(r.p).total === 21;
    // hands: one, or two after a split
    let ai = 0;
    if (r.split) { decide(r.p, first, 'split', r.t); ai = r.acts.findIndex((a) => a.k === 'split') + 1; }
    r.results.forEach((res, hi) => {
      const end = res.n; // actions before this result belong to this hand
      const acts = r.acts.slice(ai, end).filter((a) => a.k !== 'split');
      ai = end;
      const cards = res.cards;
      let can = r.split ? { doubleDown: 1, afterSplit: 1 } : Object.assign({}, first);
      let cur = cards.slice(0, 2);
      let doubled = false;
      for (const a of acts) {
        if (a.k === 'hit') { const before = a.cards.slice(0, -1); decide(before, can, 'hit', r.t); cur = a.cards; can = r.split ? { afterSplit: 1 } : {}; }
        else if (a.k === 'double') { decide(cur, can, 'doubleDown', r.t); doubled = true; cur = cur.concat([a.c]); }
      }
      if (res.kind === 'surrender') decide(cards.slice(0, 2), first, 'surrender', r.t);
      else if (!doubled && (res.kind === 'won' || res.kind === 'lost' || res.kind === 'tie')) {
        const h = evalHand(cards);
        if (h.total < 21 && cards.length < 6 && !(natural && !r.split)) decide(cards, can, 'stand', r.t);
      }
      void hi;
    });
    const ev = engine(ev1(up)).actions(r.p.map(ev1), Object.assign({}, first));
    const last = r.results[r.results.length - 1];
    const net = r.ret - r.wag;
    const rec = {
      v: 2, t: r.t, bet: r.bet, p: r.p.join(','), up: upLabel(up), k: handKey(r.p),
      ev0: +ev[bestOf(ev)].toFixed(4), cost: +steps.reduce((a, s2) => a + s2.c, 0).toFixed(4), steps,
      res: RES_OF[last.kind], dh: last.dealer.join(','), ph: last.cards.join(','),
      net, u: +(net / r.bet).toFixed(4), imp: 1,
    };
    if (r.split) rec.sp = 1;
    return rec;
  }

  const API = { T, LEGEND, DEALER_COLS, cardValue, evalHand, lookup, resolve, advise, engine, dealerDist, handKey, bestOf, parseTornLog, gameEV };
  if (typeof module !== 'undefined' && module.exports) { module.exports = API; return; }
  window.TSBlackjack = API;

  // ======================= page =======================
  if (window.__tsBlackjackAdvisorInstalled) return;
  window.__tsBlackjackAdvisorInstalled = true;
  const MODULE_KEY = 'blackjack-advisor';
  const DB_KEY = 'bj:hands';
  const SYNC_KEY = 'bj:sync';
  const REFILL_KEY = 'bj:refills'; // casino token refills: {id, t, pts, ppv ($ per point), u (updated), del}
  const MAX_HANDS = 50000;
  const SD_PER_HAND = 1.15; // typical blackjack standard deviation per round, in base bets

  const ACTION_LABEL = { hit: 'HIT', stand: 'STAND', doubleDown: 'DOUBLE', split: 'SPLIT', surrender: 'SURRENDER', natural: 'BLACKJACK', insurance: 'INSURANCE' };
  const ACTION_COLOR = { hit: '#3fb950', stand: '#e5534b', doubleDown: '#d29922', split: '#58a6ff', surrender: '#a371f7', natural: '#3fb950' };
  const IMG_CLASS = { hit: 'hit-me', stand: 'stand', doubleDown: 'doubleDown', split: 'split', surrender: 'surrender', insurance: 'insurance' };
  const END = new Set(['won', 'wonNatural', 'lost', 'dealerLost', 'draw', 'surrendered', 'insuranceWon', 'insuranceDraw']);
  const DECISIONS = new Set(['hit', 'stand', 'doubleDown', 'split', 'surrender', 'insurance']);

  let ui = null, observer = null, queued = false, lastKey = '', tab = 'hand', lastAdv = null;
  let hands = [];           // stored rounds
  let saveTimer = null;
  let tapBusyUntil = 0;     // tap mode: wait for Torn's reply before the next tap acts
  let lastMoney = null;     // user money from the latest response (debug only)
  // DB.user.money is live: the deal response already has the bet taken off and the
  // final response has the payout added. A round's result = final money − money on
  // the bet screen before the deal. (If either is missing, the next bet screen settles it.)
  let betScreenMoney = null;
  let pendingRec = null;     // finished round waiting for the next bet-screen balance
  let round = null;         // round being played
  let prevState = null;     // table state as of the last response (what the user decided on)
  const debugRing = [];
  let statSort = 'n';
  let statView = 'table'; // table | sync
  let sync = { token: '', gist: '', resetAt: 0, last: 0, err: '' };
  let lastAuto = null;     // {src,t}: the last click this script made (tap / key / badge)

  // In the extension the suite's module toggle decides; in the Torn PDA userscript there is none.
  const enabled = () => (window.__tsModuleEnabled ? !!window.__tsModuleEnabled(MODULE_KEY) : true);
  const hasExt = typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local;
  const hasPDA = typeof PDA_storage !== 'undefined';
  const store = hasExt ? chrome.storage.local : hasPDA ? {
    get(keys, cb) { PDA_storage.getMany(keys).then((r) => { const o = {}; for (const k of keys) if (r && r[k] !== null && r[k] !== undefined) o[k] = r[k]; cb(o); }, () => cb({})); },
    set(obj) { PDA_storage.setMany(obj).catch((e) => console.warn('[BJ Advisor] PDA_storage', e)); },
  } : {
    get(keys, cb) { const r = {}; for (const k of keys) { try { const v = localStorage.getItem('tsbj:store:' + k); if (v !== null) r[k] = JSON.parse(v); } catch (e) { /* ignore */ } } cb(r); },
    set(obj) { for (const k in obj) { try { localStorage.setItem('tsbj:store:' + k, JSON.stringify(obj[k])); } catch (e) { console.warn('[BJ Advisor] storage full?', e); } } },
  };
  const fmt$ = (x) => (x < 0 ? '-$' : '$') + Math.round(Math.abs(x)).toLocaleString('en-US');
  const pct = (x) => (x >= 0 ? '+' : '') + (x * 100).toFixed(1) + '%';
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  // ---------- storage ----------
  function load(cb) {
    store.get([DB_KEY, SYNC_KEY, REFILL_KEY], (r) => { hands = Array.isArray(r[DB_KEY]) ? r[DB_KEY] : []; refills = Array.isArray(r[REFILL_KEY]) ? r[REFILL_KEY] : []; sync = Object.assign({ token: '', gist: '', resetAt: 0, last: 0, err: '' }, r[SYNC_KEY] || {}); migrate(); cb && cb(); });
  }
  let refills = [];
  const liveRefills = (from) => refills.filter((x) => !x.del && (!from || x.t >= from));
  const refillCost = (x) => (x.pts || 0) * (x.ppv || 0);
  function saveRefills() { store.set({ [REFILL_KEY]: refills }); queueSync(); }

  function save() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      if (hands.length > MAX_HANDS) hands = hands.slice(-MAX_HANDS);
      store.set({ [DB_KEY]: hands });
    }, 400);
    queueSync();
  }
  const saveSync = () => store.set({ [SYNC_KEY]: sync });

  // ---------- DOM reading (advice) ----------
  function readCards(sel) {
    const out = [];
    document.querySelectorAll(sel + ' .cards > div').forEach((d) => {
      const m = /\bcard-(spades|clubs|diamonds|hearts)-(10|[2-9JQKA])\b/.exec(d.className);
      if (m) out.push(m[2]);
    });
    return out;
  }

  function readActions() {
    const can = {};
    document.querySelectorAll('a.action-btn-wrap[data-step], area[data-step]').forEach((a) => {
      if (!a.classList.contains('disabled')) can[a.dataset.step] = true;
    });
    for (const step in IMG_CLASS) {
      const img = document.querySelector('img.bl-btn.' + IMG_CLASS[step]);
      if (img && !img.classList.contains('disabled')) can[step] = true;
    }
    delete can.startGame;
    return can;
  }

  // ---------- XHR feed (from blackjack-hook.js) ----------
  const rankOf = (card) => String(card).split('-').pop();
  const canFrom = (DB) => {
    const can = {};
    (DB.availableActions || []).forEach((a) => { can[a] = true; });
    return can;
  };

  function onData(step, json) {
    const DB = json && json.DB;
    if (!DB) return;
    debugRing.push({
      t: Date.now(), step, result: DB.result, roundNotEnded: DB.roundNotEnded,
      player: DB.player && DB.player.hand, dealer: DB.dealer && DB.dealer.hand,
      avail: DB.availableActions, money: DB.user && DB.user.money,
      game: DB.currentGame && DB.currentGame[0] && {
        basicBet: DB.currentGame[0].basicBet, currentPot: DB.currentGame[0].currentPot,
        moneyReturned: DB.currentGame[0].moneyReturned, splited: DB.currentGame[0].splited, move: DB.currentGame[0].move,
      },
      nextGame: DB.nextGame && DB.nextGame.hand,
    });
    if (debugRing.length > 40) debugRing.shift();

    const money = DB.user && DB.user.money !== undefined ? Number(String(DB.user.money).replace(/[^0-9.-]/g, '')) : null;
    if (DB.result === 'startGame' && money !== null && Number.isFinite(money)) {
      if (pendingRec) settle(pendingRec, money);
      pendingRec = null;
      betScreenMoney = money;
    }

    // a new deal
    if (step === 'startGame' && DB.player && DB.player.hand && DB.player.hand.length >= 2 && DB.dealer && DB.dealer.hand && DB.dealer.hand.length) {
      const pr = DB.player.hand.map(rankOf);
      const up = rankOf(DB.dealer.hand[0]);
      const g0 = (DB.currentGame && DB.currentGame[0]) || {};
      const bet = Number(g0.basicBet || g0.currentPot || 0); // the deal response only has currentPot
      const ev = engine(ev1(up)).actions(pr.map(ev1), { doubleDown: 1, split: 1, surrender: 1 });
      round = {
        t: Date.now(), bet, p: pr.join(','), up: upLabel(up), k: handKey(pr),
        ev0: +ev[bestOf(ev)].toFixed(4), cost: 0, steps: [], base: betScreenMoney,
      };
    }

    if (round && !round.bet && DB.currentGame && DB.currentGame[0] && DB.currentGame[0].basicBet) round.bet = Number(DB.currentGame[0].basicBet);

    // a decision the user just made, judged on the state they saw
    if (round && DECISIONS.has(step) && prevState) {
      const adv = prevState.adv;
      let cost = 0, best = adv ? adv.action : null, vsAdv = 0;
      if (step === 'insurance') {
        const bj = engine(ev1(prevState.up)).D.bj;
        cost = vsAdv = 0.5 * (1 - 3 * bj); best = 'no insurance';
      } else if (adv && adv.ev && adv.ev[step] !== undefined) {
        const b = bestOf(adv.ev);
        cost = Math.max(0, adv.ev[b] - adv.ev[step]);
        if (adv.ev[best] !== undefined) vsAdv = adv.ev[best] - adv.ev[step];
      }
      const src = lastAuto && Date.now() - lastAuto.t < 5000 ? lastAuto.src : 'm';
      lastAuto = null;
      round.cost = +(round.cost + cost).toFixed(4);
      round.steps.push({ s: step, h: prevState.ranks.join(','), u: prevState.up, a: best, c: +cost.toFixed(4), x: +vsAdv.toFixed(4), src, t: Date.now() });
    }

    // live state for the next decision. After a split, the reply that ends the first
    // hand carries that hand's result (won/lost…) while the second hand is already
    // live, so "is there a decision" = Torn offered actions, whatever the result says.
    const liveActs = (DB.availableActions || []).filter((a) => a !== 'insurance' || DB.availableActions.length === 1);
    if (DB.roundNotEnded === false || !liveActs.length) prevState = null;
    if (DB.player && DB.player.hand && DB.dealer && DB.dealer.hand && DB.dealer.hand.length && DB.roundNotEnded !== false && liveActs.length) {
      const ranks = DB.player.hand.map(rankOf);
      const up = rankOf(DB.dealer.hand[0]);
      const can = canFrom(DB);
      if (round && round.steps.some((s) => s.s === 'split')) can.afterSplit = true;
      prevState = { ranks, up, can, adv: ranks.length >= 2 ? advise(ranks, up, can) : ranks.length === 1 ? splitDraw(ranks, can) : null };
    }

    // round finished: record now with an outcome-based estimate; the exact money
    // result replaces it at the next bet screen (see settle()).
    if (round && DB.roundNotEnded === false) {
      const b = round.bet || 1;
      let net = estimateNet(DB.result, round.steps, b), est = true;
      if (round.bet && money !== null && Number.isFinite(money) && round.base !== null && round.base !== undefined) {
        const m = money - round.base;
        if (Math.abs(m) <= b * 5.5) { net = m; est = false; }
      }
      const rec = {
        v: 2, t: round.t, bet: round.bet, p: round.p, up: round.up, k: round.k,
        ev0: round.ev0, cost: round.cost, steps: round.steps, res: DB.result,
        dh: (DB.dealer && DB.dealer.hand || []).map(rankOf).join(','),
        ph: (DB.player && DB.player.hand || []).map(rankOf).join(','),
        net, u: +(net / b).toFixed(4),
      };
      if (est) rec.est = 1;
      if (round.steps.some((x) => x.s === 'split')) rec.sp = 1;
      if (est && round.base !== null && round.base !== undefined) rec.base = round.base;
      hands.push(rec);
      pendingRec = est ? rec : null;
      save();
      round = null; prevState = null;
      if (ui && tab === 'stats') renderStats();
      else if (ui) renderFooter();
    }

    if (money !== null) lastMoney = money;
    if (step === 'startGame' || !round) { /* keep */ }
  }

  function estimateNet(result, steps, b) {
    const doubled = (steps || []).some((x) => x.s === 'doubleDown');
    const w = b * (doubled ? 2 : 1);
    return ({ won: w, dealerLost: w, wonNatural: 1.5 * b, draw: 0, insuranceDraw: 0, surrendered: -0.5 * b, lost: -w, insuranceWon: -w })[result] || 0;
  }

  function settle(rec, moneyNow) {
    if (rec.base === undefined || rec.base === null) return;
    const net = moneyNow - rec.base;
    const b = rec.bet;
    if (!b) return;
    if (!Number.isFinite(net) || Math.abs(net) > b * 5.5) return; // something else moved your money; keep the estimate
    rec.net = net; rec.u = +(net / b).toFixed(4);
    delete rec.est; delete rec.base;
    save();
    if (ui && tab === 'stats') renderStats(); else if (ui) renderFooter();
  }

  // Rounds logged before the fix used a stale mid-round balance: re-estimate them from the outcome.
  function migrate() {
    let changed = false;
    for (const h of hands) {
      if (h.v === 2) continue;
      const b = h.bet || 1;
      h.net = estimateNet(h.res, h.steps, b); h.u = +(h.net / b).toFixed(4); h.est = 1; h.v = 2;
      changed = true;
    }
    // Hands logged before the 11 Nov bet fix have bet 0. David confirmed they were all $20m bets.
    for (const h of hands) {
      if (h.bet > 0) continue;
      h.bet = 20000000; h.net = estimateNet(h.res, h.steps, h.bet); h.u = +(h.net / h.bet).toFixed(4); h.est = 1; h.fixedBet = 1;
      changed = true;
    }
    if (changed) save();
    const last = hands[hands.length - 1];
    if (last && last.base !== undefined && last.est) pendingRec = last; // reloaded before CONTINUE
  }

  // Merge rounds parsed from Torn's log. A logged round and a tracked one are the same if they
  // started within 20 s with the same cards and upcard; tracked rounds win unless their money was
  // only estimated (then the log's exact money result replaces it).
  const normP = (p) => String(p).split(',').map((c) => String(cardValue(c))).join(',');
  function importLog(text) {
    const recs = parseTornLog(text, 0); // Torn log times are TCT = UTC
    let added = 0, replaced = 0, dup = 0;
    for (const r of recs) {
      const i = hands.findIndex((h) => Math.abs(h.t - r.t) < 20000 && normP(h.p) === normP(r.p) && h.up === r.up);
      if (i < 0) { hands.push(r); added++; }
      else if (hands[i].est || !(hands[i].bet > 0)) { hands[i] = r; replaced++; }
      else dup++;
    }
    hands.sort((a, b) => a.t - b.t);
    save();
    return { found: recs.length, added, replaced, dup };
  }

  window.addEventListener('message', (e) => {
    if (e.source !== window || !e.data || e.data.__tsbj !== 1) return;
    if (!enabled()) return;
    tapBusyUntil = 0;
    try { onData(e.data.step || null, e.data.json); } catch (err) { console.warn('[BJ Advisor]', err); }
  });

  // ---------- stats ----------
  // Max drawdown: biggest fall from a running peak to a later low. The low of each hand counts
  // the money on the table: balance before the hand minus everything wagered in it
  // (bet + any double / split), because that is how far your cash drops before the result.
  const fmtWhen = (t) => new Date(t).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  function drawdown(list) {
    const sorted = list.slice().sort((a, b) => a.t - b.t);
    let cum = 0, peak = 0, peakAt = 0, peakT = 0, best = { dd: 0, peak: 0, low: 0, from: 0, to: 0, bet: 0, tFrom: 0, tTo: 0 };
    sorted.forEach((h, i) => {
      const extra = (h.steps || []).filter((x) => x.s === 'doubleDown' || x.s === 'split').length;
      const wager = (h.bet || 0) * (1 + extra);
      const low = cum - wager;
      if (peak - low > best.dd) best = { dd: peak - low, peak, low, from: peakAt, to: i + 1, bet: wager, tFrom: peakT || (sorted[0] && sorted[0].t), tTo: h.t };
      cum += h.net;
      if (cum > peak) { peak = cum; peakAt = i + 1; peakT = h.t; }
    });
    return Object.assign(best, { now: peak - cum, peakNow: peak, peakNowAt: peakAt, peakNowT: peakT, n: sorted.length });
  }

  function summarise(list) {
    const G0 = gameEV();
    const s = { n: 0, w: 0, p: 0, l: 0, bet: 0, net: 0, exp: 0, expCards: 0, expPerfect: 0, var: 0, u: 0, eu: 0, cost$: 0, dec: 0, miss: 0, miss$: 0 };
    for (const h of list) {
      s.n++; s.bet += h.bet; s.net += h.net;
      s.exp += (G0 - h.cost) * h.bet;          // before the cards: game EV at your bet, minus your move costs
      s.expCards += (h.ev0 - h.cost) * h.bet;  // after the deal: what the cards you got were worth
      s.expPerfect += h.ev0 * h.bet; s.cost$ += h.cost * h.bet;
      s.var += (SD_PER_HAND * h.bet) ** 2;
      s.u += h.u; s.eu += h.ev0 - h.cost;
      if (h.u > 0) s.w++; else if (h.u < 0) s.l++; else s.p++;
      for (const st of h.steps || []) { s.dec++; if (st.a && st.s !== st.a) { s.miss++; s.miss$ += (st.x !== undefined ? Math.max(0, st.x) : st.c) * h.bet; } }
    }
    s.luck = s.net - s.exp;
    s.cardLuck = s.expCards - s.exp;
    s.playLuck = s.net - s.expCards;
    s.sd = Math.sqrt(s.var);
    s.zCards = s.sd ? s.playLuck / s.sd : 0;
    s.z = s.sd ? s.luck / s.sd : 0;
    s.zu = s.n ? (s.u - s.eu) / (SD_PER_HAND * Math.sqrt(s.n)) : 0; // in bet units (ignores bet size)
    return s;
  }

  function verdict(z, n) {
    if (n < 30) return { t: 'too few hands to judge', c: '#9aa4b2' };
    const a = Math.abs(z);
    if (a <= 1) return { t: 'right where the odds say', c: '#3fb950' };
    if (a <= 2) return { t: z > 0 ? 'a bit lucky, still normal' : 'a bit unlucky, still normal', c: '#d29922' };
    if (a <= 3) return { t: z > 0 ? 'running hot (rare, ~1 in 20)' : 'running cold (rare, ~1 in 20)', c: '#e5534b' };
    return { t: z > 0 ? 'far above the odds (<1 in 300)' : 'far below the odds (<1 in 300)', c: '#e5534b' };
  }

  // ---------- UI ----------
  function css() {
    if (document.getElementById('tsbj-style')) return;
    const s = document.createElement('style');
    s.id = 'tsbj-style';
    s.textContent = `
  #tsbj-root{position:fixed;z-index:999980;right:16px;bottom:16px;width:270px;max-height:86vh;display:flex;flex-direction:column;background:#15171b;color:#e8e8e8;border:1px solid #2c3038;border-radius:12px;box-shadow:0 10px 32px rgba(0,0,0,.55);font:12px/1.4 -apple-system,BlinkMacSystemFont,Segoe UI,Arial,sans-serif;overflow:hidden}
  #tsbj-root.wide{width:470px}
  #tsbj-root{max-width:calc(100vw - 16px)}
  #tsbj-root td,#tsbj-root th,#tsbj-root b,#tsbj-root span,#tsbj-root div,#tsbj-root input{color:inherit}
  #tsbj-root td{color:#e8e8e8!important;background-color:transparent}
  #tsbj-root td.pos,#tsbj-root b.pos,#tsbj-root span.pos{color:#3fb950!important}
  #tsbj-root td.neg,#tsbj-root b.neg,#tsbj-root span.neg{color:#ff7b72!important}
  #tsbj-root td.dim{color:#8b949e!important}
  #tsbj-root .seg{display:flex;gap:4px;margin:6px 0}
  #tsbj-root .seg button{flex:1;background:none;border:1px solid #3a404a;color:#c9d1d9;border-radius:6px;font:11px Arial;padding:3px 0;cursor:pointer}
  #tsbj-root .seg button.on{background:#2d333b;border-color:#58a6ff;color:#fff}
  #tsbj-root .help{background:#1c1f25;border-radius:8px;padding:6px 8px;margin:0 0 8px;color:#c9d1d9;font-size:11px;line-height:1.45}
  #tsbj-root svg text{font:10px -apple-system,Arial,sans-serif}
  #tsbj-root .gwrap{position:relative;margin:4px 0 10px}
  #tsbj-root .gtip{position:absolute;pointer-events:none;background:#0b0d10;border:1px solid #3a404a;border-radius:6px;padding:4px 6px;font-size:11px;color:#e8e8e8;white-space:nowrap;display:none;z-index:2}
  #tsbj-root .glegend{display:flex;flex-wrap:wrap;gap:4px 12px;font-size:11px;color:#c9d1d9;margin:2px 0 4px}
  #tsbj-root .glegend i{display:inline-block;width:14px;height:0;border-top:2px solid;vertical-align:middle;margin-right:4px}
  #tsbj-root textarea.txt{background:#0d1117;color:#e8e8e8;border:1px solid #3a404a;border-radius:6px;font:11px ui-monospace,Menlo,monospace;padding:4px 5px;margin-top:4px;resize:vertical}
  #tsbj-root input.txt{background:#0d1117;color:#e8e8e8;border:1px solid #3a404a;border-radius:6px;font:11px ui-monospace,Menlo,monospace;padding:3px 5px;flex:1;min-width:0}
  #tsbj-root .h{display:flex;align-items:center;gap:4px;padding:6px 8px;background:#1c1f25;cursor:move;font-weight:600;font-size:11px;letter-spacing:.04em;color:#9aa4b2;text-transform:uppercase}
  #tsbj-root .h{touch-action:none;user-select:none;-webkit-user-select:none}
  #tsbj-root .h .ttl{flex:1}
  #tsbj-root .h .cur{display:none;font:800 14px/1 -apple-system,Arial,sans-serif;letter-spacing:.02em;text-transform:none;min-width:0}
  #tsbj-root.min{width:auto!important;height:auto!important;max-height:none}
  #tsbj-root.min .cur{display:inline}
  #tsbj-root.min .b,#tsbj-root.min .ft,#tsbj-root.min .grip,#tsbj-root.min .h button[data-t],#tsbj-root.min .h [data-k=keys]{display:none}
  #tsbj-root.min .h{padding:8px 10px;gap:8px}
  #tsbj-root .h [data-k=min]{font-size:13px;padding:1px 6px}
  #tsbj-root .h button,#tsbj-root .btn{background:none;border:1px solid #3a404a;color:#c9d1d9;border-radius:6px;font:11px Arial;padding:1px 7px;cursor:pointer}
  #tsbj-root .h button.on{background:#2d333b;border-color:#58a6ff}
  #tsbj-root .b{padding:10px;overflow:auto;flex:1 1 auto;min-height:0}
  #tsbj-root .ft{flex:0 0 auto}
  #tsbj-root .grip{position:absolute;right:0;bottom:0;width:18px;height:18px;cursor:nwse-resize;touch-action:none;z-index:2;background:linear-gradient(135deg,transparent 0 50%,#3a404a 50% 58%,transparent 58% 70%,#3a404a 70% 78%,transparent 78%)}
  #tsbj-root.sized{max-height:none}
  #tsbj-root .gt{font:700 15px/1.3 -apple-system,BlinkMacSystemFont,Segoe UI,Arial,sans-serif;color:#f0f3f6;margin:10px 0 4px}
  #tsbj-root .vd{font-size:14px!important}
  #tsbj-root .seg button{font-size:12px!important;font-weight:600}
  html.tsbj-fast .main-table-wrap,html.tsbj-fast .main-table-wrap *{transition-duration:0s!important;transition-delay:0s!important;animation-duration:0s!important}
  #tsbj-root .evtop{background:#1c1f25;border-radius:8px;padding:6px 8px;margin-bottom:8px}
  #tsbj-root .act{font:700 26px/1.1 -apple-system,Arial;letter-spacing:.02em}
  #tsbj-root .sub{color:#9aa4b2;margin-top:4px}
  #tsbj-root .code{display:inline-block;margin-top:6px;padding:1px 6px;border-radius:5px;background:#232730;color:#c9d1d9;font:600 11px ui-monospace,Menlo,monospace}
  #tsbj-root .note{margin-top:6px;color:#d29922}
  #tsbj-root .idle{color:#6e7681}
  #tsbj-root .evs{margin-top:8px;border-top:1px solid #2c3038;padding-top:6px}
  #tsbj-root .evr{display:flex;justify-content:space-between;padding:1px 0;color:#c9d1d9}
  #tsbj-root .evr.rec{font-weight:700;color:#fff}
  #tsbj-root .evr .bar{flex:1;margin:0 8px;align-self:center;height:4px;background:#232730;border-radius:2px;overflow:hidden}
  #tsbj-root .evr .bar i{display:block;height:100%}
  #tsbj-root .ft{padding:6px 10px;border-top:1px solid #2c3038;color:#9aa4b2;font-size:11px}
  #tsbj-root table{border-collapse:collapse;width:100%;font:10.5px ui-monospace,Menlo,monospace}
  #tsbj-root .chart td,#tsbj-root .chart th{border:1px solid #2c3038;padding:1px 2px;text-align:center}
  #tsbj-root .chart th{color:#9aa4b2;font-weight:600}
  #tsbj-root .chart td.H{background:#1d3324}#tsbj-root .chart td.S,#tsbj-root .chart td.S3,#tsbj-root .chart td.S4{background:#3a1f1f}
  #tsbj-root .chart td.D,#tsbj-root .chart td.DS3{background:#3a3118}#tsbj-root .chart td.P{background:#16304a}
  #tsbj-root .chart td.R,#tsbj-root .chart td.Rs,#tsbj-root .chart td.RS4{background:#2d2140}
  #tsbj-root .chart td.cur{outline:2px solid #fff;outline-offset:-2px;color:#fff;font-weight:700}
  #tsbj-root .chart{margin-bottom:6px}
  #tsbj-root .kpi{display:grid;grid-template-columns:1fr 1fr 1fr;gap:6px;margin-bottom:8px}
  #tsbj-root .kpi div{background:#1c1f25;border-radius:8px;padding:5px 7px}
  #tsbj-root .kpi b{display:block;font-size:13px;color:#fff}
  #tsbj-root .kpi span{color:#9aa4b2;font-size:10px}
  #tsbj-root .vd{padding:6px 8px;border-radius:8px;background:#1c1f25;margin-bottom:8px;font-weight:600}
  #tsbj-root .st th{color:#9aa4b2;text-align:right;padding:2px 4px;cursor:pointer;border-bottom:1px solid #2c3038;position:sticky;top:0;background:#15171b}
  #tsbj-root .st td{text-align:right;padding:2px 4px;border-bottom:1px solid #1f232a}
  #tsbj-root .st td:first-child,#tsbj-root .st th:first-child{text-align:left}
  #tsbj-root .pos{color:#3fb950}#tsbj-root .neg{color:#ff7b72}
  #tsbj-root .row{display:flex;gap:6px;align-items:center;margin:6px 0}
  #tsbj-root select{background:#1c1f25;color:#c9d1d9;border:1px solid #3a404a;border-radius:6px;font:11px Arial}
  #tsbj-keys{position:absolute;left:0;top:0;width:0;height:0;z-index:50}
  #tsbj-keys .tsbj-key{position:absolute;transform:translate(-50%,-50%);min-width:24px;height:24px;padding:0 6px;box-sizing:border-box;display:flex;align-items:center;justify-content:center;background:#0d1117!important;color:#ffffff!important;border:2px solid #ffffff;border-radius:6px;font:800 14px/1 -apple-system,Arial,sans-serif!important;text-shadow:none!important;filter:none!important;cursor:pointer;user-select:none;box-shadow:0 0 0 2px rgba(0,0,0,.75),0 2px 8px rgba(0,0,0,.7);z-index:51;opacity:1}
  #tsbj-keys .tsbj-key.wide{font-size:11px!important;letter-spacing:.04em}
  #tsbj-keys .tsbj-key.off{background:#30363d!important;color:#c9d1d9!important;border-color:#6e7681}
  #tsbj-keys .tsbj-key.rec{border-color:#ffffff;background:var(--tsbj-c,#3fb950)!important;color:#000000!important}
  #tsbj-keys .tsbj-key.drag{cursor:grabbing;opacity:.85;outline:2px dashed #fff}
  .tsbj-rec{outline:3px solid var(--tsbj-c,#3fb950)!important;outline-offset:2px;border-radius:6px;box-shadow:0 0 14px var(--tsbj-c,#3fb950)!important}
  `;
    document.head.appendChild(s);
  }

  function buildUI() {
    css();
    const root = document.createElement('div');
    root.id = 'tsbj-root';
    root.innerHTML = `<div class="h"><span class="ttl">BJ Advisor</span><button type="button" data-t="hand" class="on">Hand</button><button type="button" data-t="stats">Stats</button><button type="button" data-t="chart">Chart</button><button type="button" data-k="keys" title="Keyboard shortcuts on/off">⌨</button><button type="button" data-k="tap" title="Tap mode: a click/tap anywhere on the page does the suggested option">TAP</button><span class="cur"></span><button type="button" data-k="cloud" title="Sync">☁</button><button type="button" data-k="min" title="Collapse / expand">▾</button></div><div class="b"></div><div class="ft"></div><div class="grip" title="Drag to resize · double-click to reset size"></div>`;
    document.body.appendChild(root);
    try {
      const pos = JSON.parse(localStorage.getItem('tsbj:pos') || 'null');
      if (pos) { root.style.left = Math.max(0, Math.min(window.innerWidth - 60, pos.x)) + 'px'; root.style.top = Math.max(0, Math.min(window.innerHeight - 30, pos.y)) + 'px'; root.style.right = 'auto'; root.style.bottom = 'auto'; }
    } catch (e) { /* ignore */ }
    if (window.__tsRec) { window.__tsRec.register('blackjack', { label: 'Blackjack', snapshot: recSnap }); root.querySelector('.h').appendChild(window.__tsRec.button()); }
    const mb = root.querySelector('[data-k=min]');
    const setMin = (on) => {
      root.classList.toggle('min', on); mb.textContent = on ? '▸' : '▾';
      try { localStorage.setItem('tsbj:min', on ? '1' : '0'); } catch (e) { /* ignore */ }
    };
    let startMin = false; try { startMin = localStorage.getItem('tsbj:min') === '1'; } catch (e) { /* ignore */ }
    setMin(startMin);
    mb.addEventListener('click', () => setMin(!root.classList.contains('min')));
    root.querySelector('[data-k=cloud]').addEventListener('click', () => {
      if (root.classList.contains('min')) { root.classList.remove('min'); mb.textContent = '▾'; try { localStorage.setItem('tsbj:min', '0'); } catch (e) { /* ignore */ } }
      tab = 'stats'; statView = 'sync';
      root.querySelectorAll('.h button[data-t]').forEach((x) => x.classList.toggle('on', x.dataset.t === 'stats'));
      root.classList.add('wide'); applySize(root); lastKey = ''; render();
      const b = root.querySelector('.b'); if (b) b.scrollTop = 0;
    });
    paintCloud();
    const tb = root.querySelector('[data-k=tap]');
    tb.classList.toggle('on', tapOn);
    tb.addEventListener('click', () => { setTap(!tapOn); tb.classList.toggle('on', tapOn); });
    const kb = root.querySelector('[data-k=keys]');
    kb.classList.toggle('on', keysOn);
    kb.addEventListener('click', () => { setKeys(!keysOn); kb.classList.toggle('on', keysOn); });
    root.querySelectorAll('.h button[data-t]').forEach((b) => b.addEventListener('click', () => {
      tab = b.dataset.t;
      root.querySelectorAll('.h button[data-t]').forEach((x) => x.classList.toggle('on', x === b));
      root.classList.toggle('wide', tab !== 'hand');
      applySize(root);
      lastKey = '';
      render();
    }));
    const h = root.querySelector('.h');
    // drag by the header — pointer events so it works with mouse, trackpad and touch (Torn PDA)
    h.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button, input, select, a')) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      const r = root.getBoundingClientRect();
      const dx = e.clientX - r.left, dy = e.clientY - r.top;
      h.setPointerCapture(e.pointerId);
      const mv = (ev) => {
        const x = Math.max(0, Math.min(window.innerWidth - 60, ev.clientX - dx));
        const y = Math.max(0, Math.min(window.innerHeight - 30, ev.clientY - dy));
        root.style.left = x + 'px'; root.style.top = y + 'px';
        root.style.right = 'auto'; root.style.bottom = 'auto';
      };
      const up = () => {
        h.removeEventListener('pointermove', mv); h.removeEventListener('pointerup', up); h.removeEventListener('pointercancel', up);
        try { localStorage.setItem('tsbj:pos', JSON.stringify({ x: parseInt(root.style.left, 10), y: parseInt(root.style.top, 10) })); } catch (err) { /* ignore */ }
      };
      h.addEventListener('pointermove', mv); h.addEventListener('pointerup', up); h.addEventListener('pointercancel', up);
      e.preventDefault();
    });
    // resize: drag the bottom-right grip (mouse, trackpad or touch). Sizes are remembered
    // separately for the narrow Hand view and the wide Stats/Chart views.
    const grip = root.querySelector('.grip');
    grip.addEventListener('pointerdown', (e) => {
      e.preventDefault(); e.stopPropagation();
      const r = root.getBoundingClientRect();
      root.style.left = r.left + 'px'; root.style.top = r.top + 'px'; root.style.right = 'auto'; root.style.bottom = 'auto';
      const sx = e.clientX, sy = e.clientY, w0 = r.width, h0 = r.height;
      grip.setPointerCapture(e.pointerId);
      const mv = (ev) => {
        const w = Math.max(240, Math.min(window.innerWidth - r.left - 4, w0 + ev.clientX - sx));
        const h = Math.max(160, Math.min(window.innerHeight - r.top - 4, h0 + ev.clientY - sy));
        root.style.width = w + 'px'; root.style.height = h + 'px'; root.classList.add('sized');
      };
      const up = () => {
        grip.removeEventListener('pointermove', mv); grip.removeEventListener('pointerup', up); grip.removeEventListener('pointercancel', up);
        try {
          localStorage.setItem(sizeKey(), JSON.stringify({ w: parseInt(root.style.width, 10), h: parseInt(root.style.height, 10) }));
          localStorage.setItem('tsbj:pos', JSON.stringify({ x: parseInt(root.style.left, 10), y: parseInt(root.style.top, 10) }));
        } catch (err) { /* ignore */ }
        if (tab === 'stats') renderStats();
      };
      grip.addEventListener('pointermove', mv); grip.addEventListener('pointerup', up); grip.addEventListener('pointercancel', up);
    });
    grip.addEventListener('dblclick', () => { try { localStorage.removeItem(sizeKey()); } catch (e) { /* ignore */ } applySize(root); });
    applySize(root);
    root.querySelector('.b').addEventListener('click', onBodyClick);
    root.querySelector('.b').addEventListener('change', onBodyClick);
    return root;
  }

  const sizeKey = () => 'tsbj:size:' + (tab === 'hand' ? 'hand' : 'wide');
  function applySize(root) {
    let sz = null;
    try { sz = JSON.parse(localStorage.getItem(sizeKey()) || 'null'); } catch (e) { /* ignore */ }
    if (sz && sz.w && sz.h) {
      root.style.width = Math.min(sz.w, window.innerWidth - 8) + 'px';
      root.style.height = Math.min(sz.h, window.innerHeight - 8) + 'px';
      root.classList.add('sized');
    } else { root.style.width = ''; root.style.height = ''; root.classList.remove('sized'); }
  }

  // header cloud: green = synced, red = error, grey = not set up
  function paintCloud() {
    const c = ui && ui.querySelector('[data-k=cloud]') || document.querySelector('#tsbj-root [data-k=cloud]');
    if (!c) return;
    const st = !sync.token ? 'off' : sync.err ? 'err' : sync.last ? 'ok' : 'off';
    c.style.color = st === 'ok' ? '#3fb950' : st === 'err' ? '#ff7b72' : '#8b949e';
    c.style.borderColor = st === 'ok' ? '#3fb950' : st === 'err' ? '#ff7b72' : '';
    c.title = st === 'ok' ? 'Sync online' : st === 'err' ? 'Sync error: ' + sync.err : 'Sync not set up — tap to set up';
  }

  function renderFooter() {
    if (!ui) return;
    const s = summarise(hands.filter((h) => h.bet > 0));
    const v = verdict(s.z, s.n);
    ui.querySelector('.ft').innerHTML = s.n
      ? `${s.n} hands · net <span class="${s.net >= 0 ? 'pos' : 'neg'}">${fmt$(s.net)}</span> · expected ${fmt$(s.exp)} · <span style="color:${v.c}">${v.t}</span>`
      : 'No hands tracked yet.';
  }

  function render() {
    if (!ui) return;
    if (tab === 'hand') renderHand(true);
    else if (tab === 'stats') renderStats();
    else renderChart();
    renderFooter();
  }

  // collapsed header shows the current advice
  function setCur(action) {
    const c = ui && ui.querySelector('.h .cur');
    if (!c) return;
    c.textContent = action ? (ACTION_LABEL[action] || action) : '';
    c.style.color = action ? (ACTION_COLOR[action] || '#fff') : '';
  }

  function renderHand(force) {
    const player = readCards('.player-cards');
    const dealer = readCards('.dealer-cards');
    const can = readActions();
    if (round && round.steps.some((s) => s.s === 'split')) can.afterSplit = true;
    const live = can.hit || can.stand;
    const key = player.join(',') + '|' + dealer[0] + '|' + Object.keys(can).sort().join(',');
    if (!force && key === lastKey) return;
    lastKey = key;

    if (!live || player.length < 1 || !dealer.length) {
      lastAdv = null; clearHighlight(); setCur(null);
      if (tab === 'hand') ui.querySelector('.b').innerHTML = evStrip() + `<div class="idle">Waiting for a hand…</div>`;
      return;
    }
    const adv = player.length === 1 ? splitDraw(player, can) : advise(player, dealer[0], can);
    lastAdv = adv;
    highlight(adv.action);
    setCur(adv.action);
    if (tab !== 'hand') return;

    const h = adv.hand;
    const kind = adv.table === 'pairs' ? `Pair ${player[0]},${player[1]}` : `${h.soft ? 'Soft' : 'Hard'} ${h.total}`;
    let note = '';
    if (adv.override) note = '6-card Charlie override';
    const ins = can.insurance ? '<div class="note">No insurance</div>' : '';

    const evs = Object.entries(adv.ev).sort((a, b) => b[1] - a[1]);
    const evHtml = evs.length ? '<div class="evs">' + evs.map(([k, v]) => {
      const w = Math.min(100, Math.abs(v) * 100);
      const c = v >= 0 ? '#3fb950' : '#e5534b';
      return `<div class="evr${k === adv.action ? ' rec' : ''}"><span>${ACTION_LABEL[k] || k}</span><span class="bar"><i style="width:${w}%;background:${c}"></i></span><span class="${v >= 0 ? 'pos' : 'neg'}">${pct(v)}</span></div>`;
    }).join('') + '</div>' : '';

    ui.querySelector('.b').innerHTML = evStrip() +
      `<div class="act" style="color:${ACTION_COLOR[adv.action] || '#fff'}">${ACTION_LABEL[adv.action] || '?'}</div>` +
      `<div class="sub">${kind} vs ${upLabel(dealer[0])} · ${player.length} cards</div>` +
      `<span class="code" title="${LEGEND[adv.code]}">${adv.code}</span> <span class="sub">${LEGEND[adv.code]}</span>` +
      (note ? `<div class="note">${note}</div>` : '') + ins + evHtml;
  }

  // Top strip on Hand and Chart: is it worth playing on?
  function currentBet() {
    const inp = document.querySelector('.bet-action .bet');
    const v = inp ? Number(String(inp.value).replace(/[^0-9]/g, '')) : 0;
    if (v > 0) return v;
    const last = hands.filter((h) => h.bet > 0).pop();
    return last ? last.bet : 0;
  }
  function evStrip() {
    const valid = hands.filter((h) => h.bet > 0);
    const n = valid.length;
    const g = gameEV();
    const costPer = n ? valid.reduce((a, h) => a + (h.cost || 0), 0) / n : 0;
    const edge = g - costPer;              // per hand, in bets, given how you actually decide
    const bet = currentBet();
    const tokEl = document.querySelector('.bj-tokens');
    const tokens = tokEl ? Number(tokEl.textContent.replace(/[^0-9]/g, '')) : 0;
    const pos = edge > 0;
    const perHand = bet ? ` ≈ <b class="${pos ? 'pos' : 'neg'}">${edge >= 0 ? '+' : '-'}${short$(Math.abs(edge * bet)).replace('-', '')}</b> at ${short$(bet)}` : '';
    const swing = bet ? short$(SD_PER_HAND * bet) : '';
    const tok = bet && tokens ? `${tokens} tokens: ${edge >= 0 ? '+' : '-'}${short$(Math.abs(edge * bet * tokens)).replace('-', '')} ±${short$(SD_PER_HAND * bet * Math.sqrt(tokens))}` : '';
    // mini running chart: last 300 hands, actual vs expected with ±1σ/±2σ
    let mini = '';
    const list = valid.slice(-300);
    if (list.length >= 2) {
      const W = 250, H = 64, pt = 4, pb = 4;
      let cn = 0, ce = 0, cv = 0; const ser = [{ i: 0, n: 0, e: 0, sd: 0 }];
      const G0 = gameEV(); list.forEach((h, i) => { cn += h.net; ce += (G0 - h.cost) * h.bet; cv += (SD_PER_HAND * h.bet) ** 2; ser.push({ i: i + 1, n: cn, e: ce, sd: Math.sqrt(cv) }); });
      let mn = 0, mx = 0; for (const q of ser) { mn = Math.min(mn, q.n, q.e - 2 * q.sd); mx = Math.max(mx, q.n, q.e + 2 * q.sd); }
      const N = ser.length - 1, X = (i) => (i / N) * W, Y = (v) => pt + (1 - (v - mn) / (mx - mn || 1)) * (H - pt - pb);
      const band = (k) => 'M' + ser.map((q) => X(q.i).toFixed(1) + ',' + Y(q.e + k * q.sd).toFixed(1)).join(' L') + ' L' + ser.slice().reverse().map((q) => X(q.i).toFixed(1) + ',' + Y(q.e - k * q.sd).toFixed(1)).join(' L') + ' Z';
      const line = (f) => 'M' + ser.map((q) => X(q.i).toFixed(1) + ',' + Y(f(q)).toFixed(1)).join(' L');
      const last = ser[N], z = last.sd ? (last.n - last.e) / last.sd : 0;
      mini = `<svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}" preserveAspectRatio="none" role="img" aria-label="Your money versus expected over the last ${N} hands">
        <path d="${band(2)}" fill="${G.band2}"/><path d="${band(1)}" fill="${G.band1}"/>
        <line x1="0" x2="${W}" y1="${Y(0)}" y2="${Y(0)}" stroke="${G.zero}" stroke-width="1.5" stroke-dasharray="6 3" vector-effect="non-scaling-stroke"/>
        <path d="${line((q) => q.e)}" fill="none" stroke="${G.expected}" stroke-width="1.5" stroke-dasharray="4 3" vector-effect="non-scaling-stroke"/>
        <path d="${line((q) => q.n)}" fill="none" stroke="${G.actual}" stroke-width="2" vector-effect="non-scaling-stroke"/>
      </svg>
      <div class="sub" style="margin:0;display:flex;justify-content:space-between"><span><span style="color:${G.actual}">━</span> you ${short$(last.n)} <span style="color:${G.expected}">┅</span> exp. ${short$(last.e)}</span><span>${z >= 0 ? '+' : ''}${z.toFixed(1)}σ · ${N} hands</span></div>`;
    }
    return `<div class="evtop">
      <div><b class="${pos ? 'pos' : 'neg'}">EV ${pct(edge)}</b> per hand${perHand} · ±${swing || '–'}</div>
      ${(() => { const rf = liveRefills(0); if (!rf.length || !n) return ''; const per = rf.reduce((a, x) => a + refillCost(x), 0) / n; const net = edge * bet - per; return `<div class="sub" style="margin:2px 0 0">refills ≈ -${short$(per).replace('-', '')}/hand → <b class="${net >= 0 ? 'pos' : 'neg'}">${net >= 0 ? '+' : '-'}${short$(Math.abs(net)).replace('-', '')}</b> per hand after refills</div>`; })()}
      ${tok ? `<div class="sub" style="margin:2px 0 4px">${tok}</div>` : ''}
      ${mini}
    </div>`;
  }

  const fastMode = () => { try { return localStorage.getItem('tsbj:fast') !== '0'; } catch (e) { return false; } };

  function renderChart() {
    const cur = lastAdv;
    const block = (name, rows, label) => {
      let html = `<table class="chart"><tr><th>${name}</th>${DEALER_COLS.map((c) => `<th>${c}</th>`).join('')}</tr>`;
      for (const k of Object.keys(rows)) {
        html += `<tr><th>${label(k)}</th>` + rows[k].map((c, i) => {
          const isCur = cur && cur.table === name.toLowerCase() && cur.row === k && cur.col === i;
          return `<td class="${c}${isCur ? ' cur' : ''}" title="${LEGEND[c]}">${c}</td>`;
        }).join('') + '</tr>';
      }
      return html + '</table>';
    };
    const hardOrder = {};
    ['5-7', '8', '9', '10', '11', '12', '13', '14', '15', '16', '17', '18+'].forEach((k) => { hardOrder[k] = T.hard[k]; });
    ui.querySelector('.b').innerHTML = evStrip() +
      block('Hard', hardOrder, (k) => k) +
      block('Soft', T.soft, (k) => 'A,' + k) +
      block('Pairs', T.pairs, (k) => (k === '11' ? 'A,A' : k + ',' + k)) +
      `<div class="sub">${Object.entries(LEGEND).map(([k, v]) => `<b>${k}</b> ${v}`).join(' · ')}</div>` +
      `<div class="row"><span class="sub" style="margin:0">Enter bet/confirm/continue · X double · C split · V hit · B stand · N insurance · M surrender · Esc cancel</span></div>` +
      `<div class="row"><label class="sub" style="margin:0;display:flex;gap:6px;align-items:center;cursor:pointer"><input type="checkbox" data-k="autoconf" ${autoConfirm ? 'checked' : ''}> Auto-confirm double / split / insurance / surrender (skip Torn's "Are you sure?")</label></div>` +
      `<div class="row"><label class="sub" style="margin:0;display:flex;gap:6px;align-items:center;cursor:pointer"><input type="checkbox" data-k="fast" ${fastMode() ? 'checked' : ''}> Fast mode (no card animations)</label></div>` +
      `<div class="row"><button class="btn" data-k="resetkeys">Reset letter positions</button></div>`;
  }

  let statGroup = 'hand'; // hand | hand+up | up
  let statRange = 'all';
  const SRC = { t: 'tap', k: 'key', b: 'letter', m: 'manual click', log: 'Torn log' };

  // standard normal CDF (Abramowitz–Stegun)
  function phi(z) {
    const t = 1 / (1 + 0.2316419 * Math.abs(z));
    const d = 0.3989423 * Math.exp(-z * z / 2);
    const p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
    return z > 0 ? 1 - p : p;
  }
  const short$ = (x) => { const a = Math.abs(x); const sg = x < 0 ? '-' : ''; return a >= 1e9 ? sg + '$' + (a / 1e9).toFixed(a >= 1e10 ? 0 : 1) + 'b' : a >= 1e6 ? sg + '$' + (a / 1e6).toFixed(a >= 1e7 ? 0 : 1) + 'm' : a >= 1e3 ? sg + '$' + (a / 1e3).toFixed(0) + 'k' : sg + '$' + Math.round(a); };

  // ---------- token refills ----------
  let refillOpen = false;
  let refillFlash = false;
  let refillPts = 30;
  try { refillPts = Number(localStorage.getItem('tsbj:rpts')) || 30; } catch (e) { /* ignore */ }
  function addRefill(pts, ppv, t) {
    refills.push({ id: 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), t: t || Date.now(), pts, ppv, u: Date.now() });
    saveRefills();
  }
  let lastPpv = 0;
  try { lastPpv = Number(localStorage.getItem('tsbj:ppv')) || 0; } catch (e) { /* ignore */ }
  const rangeFrom = () => { const r = { all: 0, '24h': 864e5, '7d': 7 * 864e5, '30d': 30 * 864e5 }[statRange]; return r ? Date.now() - r : 0; };
  function refillPanel() {
    const now = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16);
    const list = liveRefills(0).slice().sort((a, b) => b.t - a.t);
    return `<div class="gt">Casino token refills</div>
      <div class="row" style="flex-wrap:wrap">
        <label class="sub" style="margin:0">Points per refill <input class="txt" data-k="rpts" type="number" min="1" value="${refillPts}" style="width:60px;flex:none"></label>
        <label class="sub" style="margin:0">$ per point <input class="txt" data-k="rppv" type="number" min="0" step="1000" value="${lastPpv || ''}" placeholder="e.g. 45000" style="width:100px;flex:none"></label>
        <button class="btn" data-k="rsave" style="font-weight:700">Save</button>
      </div>
      <div class="row" style="flex-wrap:wrap">
        <label class="sub" style="margin:0">Past refill on <input class="txt" data-k="rwhen" type="datetime-local" value="${now}" style="width:170px;flex:none"></label>
        <button class="btn" data-k="raddok">Add</button><button class="btn" data-k="refill">Close</button>
      </div>
      ${list.length ? `<div style="max-height:22vh;overflow:auto"><table class="st"><tr><th>When</th><th>Points</th><th>$/point</th><th>Cost</th><th></th></tr>
        ${list.map((x) => `<tr><td class="dim">${fmtWhen(x.t)}</td><td>${x.pts}</td><td>${short$(x.ppv)}</td><td class="neg">-${short$(refillCost(x)).replace('-', '')}</td><td><button class="btn" data-k="rdel" data-id="${esc(x.id)}" title="Delete">×</button></td></tr>`).join('')}
      </table></div>` : ''}`;
  }


  function filtered() {
    const now = Date.now();
    const ranges = { all: 0, '24h': 864e5, '7d': 7 * 864e5, '30d': 30 * 864e5 };
    const valid = hands.filter((h) => h.bet > 0);
    return { valid, broken: hands.length - valid.length, list: ranges[statRange] ? valid.filter((h) => now - h.t <= ranges[statRange]) : valid };
  }

  function renderStats() {
    const { broken, list } = filtered();
    const s = summarise(list);
    const v = verdict(s.z, s.n);
    const opt = (val, cur, label) => `<option value="${val}"${val === cur ? ' selected' : ''}>${label}</option>`;
    const follow = s.dec ? ((1 - s.miss / s.dec) * 100).toFixed(1) + '%' : '–';
    const pctile = s.n ? Math.round(phi(s.z) * 100) : 50;
    const seg = (k, label) => `<button data-v="${k}" class="${statView === k ? 'on' : ''}">${label}</button>`;

    let body = '';
    if (statView === 'table') body = statsTable(list);
    else if (statView === 'recent') body = recentList(list);
    else body = '';

    ui.querySelector('.b').innerHTML = `
      <div class="vd" style="color:${v.c}">${s.n ? `${v.t} — ${s.z >= 0 ? '+' : ''}${s.z.toFixed(2)}σ (better than ${pctile}% of outcomes)` : 'Play some hands — every round is logged automatically.'}</div>
      ${(() => {
        const d = drawdown(list);
        const rf = liveRefills(rangeFrom()); const rc = rf.reduce((a, x) => a + refillCost(x), 0); const pts = rf.reduce((a, x) => a + (x.pts || 0), 0);
        const preDeal = gameEV() * s.bet;           // before any card: game EV at your bets
        const dealt = s.expPerfect;                  // after the deal: your two cards + dealer card, perfect play
        const played = s.expCards;                   // after your moves
        const cls = (v) => (v >= 0 ? 'pos' : 'neg');
        return `<div class="kpi">
        <div><b>${s.n}</b><span>hands (${s.w}W ${s.p}P ${s.l}L)</span></div>
        <div><b class="${cls(preDeal)}">${fmt$(preDeal)}</b><span>expected before the deal (${pct(gameEV())} of ${short$(s.bet)} bet)</span></div>
        <div><b class="${cls(s.net - rc)}">${fmt$(s.net - rc)}</b><span>actual result${rc ? ` (games ${short$(s.net)} − refills ${short$(rc).replace('-', '')})` : ''}</span><b class="${d.dd > 0 ? 'neg' : ''}" style="margin-top:6px">${d.dd > 0 ? '-' : ''}${fmt$(d.dd).replace('-', '')}</b><span>max drawdown · hand ${d.to || '–'} · ${d.tTo ? fmtWhen(d.tTo) : '–'}</span></div>
        <div title="Standard deviation of your total result"><b>±${short$(s.sd)}</b><span>standard deviation (1σ)</span></div>
        <div><b class="${cls(dealt)}">${fmt$(dealt)}</b><span>expected from your starting hands + dealer card</span></div>
        <div><b>${short$(d.peakNow)}</b><span>best balance · hand ${d.peakNowAt || '–'} · ${d.peakNowT ? fmtWhen(d.peakNowT) : '–'}${d.now > 0 ? ` · now ${short$(-d.now)}` : ' · at peak'}</span></div>
        <div><b class="${cls(s.luck)}">${fmt$(s.luck)}</b><span>luck = starting hands <span class="${cls(s.cardLuck)}">${short$(s.cardLuck)}</span> + cards after the deal <span class="${cls(s.playLuck)}">${short$(s.playLuck)}</span></span></div>
        <div><b class="${cls(played)}">${fmt$(played)}</b><span>expected after your moves</span></div>
        <div><b class="${rc > 0 ? 'neg' : ''}">${rc > 0 ? '-' : ''}${fmt$(rc).replace('-', '')}</b><span>token refills · ${rf.length} (${pts} pts)</span> <div style="display:flex;gap:4px;margin-top:3px"><button class="btn" data-k="raddquick" title="Add a refill now: ${refillPts} pts × ${lastPpv ? short$(lastPpv) : '?'} per point" style="font-weight:700">+ refill${refillFlash ? ' ✓' : ''}</button><button class="btn" data-k="refill" title="Refill settings and list">⚙</button></div></div>
      </div>`; })()}
      ${refillOpen ? refillPanel() : ''}
      ${statView === 'sync' ? '<div class="gt">Sync</div>' + syncPanel() + (hasExt ? importPanel() : '') : statView === 'dist' ? distChart(list) : graphs(list, s)}
      <div class="seg">${seg('table', 'Hands')}${seg('recent', 'Last hands')}${seg('dist', 'Distribution')}${seg('sync', 'Sync')}</div>
      <div class="row">
        <select data-k="range">${opt('all', statRange, 'All time')}${opt('24h', statRange, 'Last 24h')}${opt('7d', statRange, 'Last 7 days')}${opt('30d', statRange, 'Last 30 days')}</select>
        ${statView === 'recent' ? `<select data-k="lastn">${[20, 50, 100, 200, 500].map((n) => opt(n, lastN, 'Last ' + n)).join('')}</select>` : ''}
        ${statView === 'table' ? `<select data-k="group">${opt('hand', statGroup, 'By starting hand')}${opt('hand+up', statGroup, 'By hand + dealer card')}${opt('up', statGroup, 'By dealer card')}</select>` : ''}
        <span style="flex:1"></span>
        <button class="btn" data-k="csv">CSV</button><button class="btn" data-k="debug">Debug</button><button class="btn" data-k="reset">Reset</button>
      </div>
      ${body}
      ${broken ? `<div class="sub">${broken} hand${broken === 1 ? '' : 's'} logged before the 11 Nov fix are ignored (their bet size wasn't recorded) — Reset clears them.</div>` : ''}`;
    wireGraphs(list);
  }

  // Starting-hand distribution: bars = how often you were dealt each hand, curve = expected count.
  let handProbCache = null;
  function handProbs() {
    if (handProbCache) return handProbCache;
    const P = [0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 4].map((x) => x / 13), out = {};
    for (let a = 1; a <= 10; a++) for (let b = 1; b <= 10; b++) {
      const va = a === 1 ? 11 : a, vb = b === 1 ? 11 : b;
      let k;
      if (va === vb) k = va === 11 ? 'A,A' : va + ',' + va;
      else if (va === 11 || vb === 11) { const o = va === 11 ? vb : va; k = o === 10 ? 'BJ' : 'A,' + o; } else k = 'H' + (va + vb);
      out[k] = (out[k] || 0) + P[a] * P[b];
    }
    return (handProbCache = out);
  }
  function distChart(list) {
    const pr = handProbs(), n = list.length, cnt = {};
    for (const h of list) if (h.k) cnt[h.k] = (cnt[h.k] || 0) + 1;
    if (!n) return '<div class="help">No hands yet.</div>';
    // most likely in the middle, then alternate right/left so it falls off like a bell
    const keys = Object.keys(pr).sort((a, b) => pr[b] - pr[a] || a.localeCompare(b, 'en', { numeric: true }));
    const arr = []; keys.forEach((k, i) => { if (i % 2) arr.unshift(k); else arr.push(k); });
    const W = 440, H = 220, pl = 30, pr2 = 6, pt = 18, pb = 40, bw = (W - pl - pr2) / arr.length;
    const exp = (k) => pr[k] * n;
    const mx = Math.max(...arr.map((k) => Math.max(cnt[k] || 0, exp(k) + 2 * Math.sqrt(exp(k) * (1 - pr[k]))))) * 1.05;
    const Y = (v) => pt + (1 - v / mx) * (H - pt - pb), cx = (i) => pl + bw * (i + 0.5);
    const pts = arr.map((k, i) => [cx(i), Y(exp(k))]);
    let curve = `M${pts[0][0].toFixed(1)},${pts[0][1].toFixed(1)}`;
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[i - 1] || pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] || p2;
      curve += ` C${(p1[0] + (p2[0] - p0[0]) / 6).toFixed(1)},${(p1[1] + (p2[1] - p0[1]) / 6).toFixed(1)} ${(p2[0] - (p3[0] - p1[0]) / 6).toFixed(1)},${(p2[1] - (p3[1] - p1[1]) / 6).toFixed(1)} ${p2[0].toFixed(1)},${p2[1].toFixed(1)}`;
    }
    const lab = (k) => (k[0] === 'H' ? k.slice(1) : k).replace(/10/g, 'T');
    let chi = 0; const info = [];
    const bars = arr.map((k, i) => {
      const c = cnt[k] || 0, e = exp(k), sd = Math.sqrt(e * (1 - pr[k])), z = sd ? (c - e) / sd : 0; chi += z * z;
      info.push({ k, c, e, p: pr[k], z, sd, x: cx(i), y: Y(Math.max(c, e)) });
      const x = pl + bw * i + 1, y = Y(c), col = z >= 2 ? '#3fb950' : z <= -2 ? '#f85149' : G.actual;
      return `<g data-i="${i}"><rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${(bw - 2).toFixed(1)}" height="${(Y(0) - y).toFixed(1)}" fill="${col}" opacity=".85"/>
        <text x="${cx(i).toFixed(1)}" y="${(y - 3).toFixed(1)}" text-anchor="middle" fill="${G.ink}" style="font-size:7px">${c}</text>
        <text transform="translate(${cx(i).toFixed(1)},${(Y(0) + 6).toFixed(1)}) rotate(-60)" text-anchor="end" fill="${G.muted}" style="font-size:8px">${lab(k)}</text></g>`;
    }).join('');
    const yt = [0.25, 0.5, 0.75, 1].map((f) => Math.round(mx * f * 0.95)).map((v) => `<line x1="${pl}" x2="${W - pr2}" y1="${Y(v)}" y2="${Y(v)}" stroke="${G.grid}" stroke-dasharray="2 3"/><text x="${pl - 3}" y="${Y(v) + 3}" text-anchor="end" fill="${G.muted}">${v}</text>`).join('');
    distChart._geo = { info, W, pl, bw, Y };
    const df = arr.length - 1, zc = (chi - df) / Math.sqrt(2 * df);
    return `<div class="gt">Starting hands dealt <span style="font-size:12px;font-weight:600;color:#8b949e">· ${n} hands · ${Math.abs(zc) < 2 ? 'normal deal' : zc > 0 ? 'unusual deal' : 'very even deal'} (χ² ${chi.toFixed(0)} / ${df})</span></div>
      <div class="glegend"><span><i style="border-top:8px solid ${G.actual};height:0"></i>times dealt</span><span><i style="border-color:${G.expected}"></i>expected</span><span><i style="border-top:8px solid #3fb950;height:0"></i>/<i style="border-top:8px solid #f85149;height:0"></i> beyond ±2σ</span></div>
      <div class="gwrap" data-gw="dist"><div class="gtip"></div><svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="How often each starting hand was dealt versus expected">
        ${yt}${bars}
        <line x1="${pl}" x2="${W - pr2}" y1="${Y(0)}" y2="${Y(0)}" stroke="${G.grid}"/>
        <path d="${curve}" fill="none" stroke="${G.expected}" stroke-width="2" pointer-events="none"/>
        <circle data-dot r="4" fill="${G.expected}" stroke="#15171b" stroke-width="2" visibility="hidden" pointer-events="none"/>
        <rect x="${pl}" y="0" width="${W - pl - pr2}" height="${H}" fill="transparent"/>
      </svg></div>`;
  }

  let lastN = 50;
  try { lastN = Number(localStorage.getItem('tsbj:lastn')) || 50; } catch (e) { /* ignore */ }
  const STEP_ABBR = { hit: 'H', stand: 'S', doubleDown: 'D', split: 'P', surrender: 'R', insurance: 'I' };
  const RES_LABEL = { won: 'Won', dealerLost: 'Won', wonNatural: 'Blackjack', lost: 'Lost', draw: 'Push', surrendered: 'Surr.', insuranceWon: 'Lost', insuranceDraw: 'Push' };
  function recentList(list) {
    const rows = list.slice().sort((a, b) => b.t - a.t).slice(0, lastN);
    if (!rows.length) return '<div class="help">No hands yet.</div>';
    const G0 = gameEV();
    return `<div style="max-height:46vh;overflow:auto"><table class="st"><tr><th>When</th><th>Cards</th><th>vs</th><th>Moves</th><th>Dealer</th><th>Result</th><th>Bet</th><th>Net</th><th>EV $</th></tr>
      ${rows.map((h) => {
        const moves = (h.steps || []).map((x) => `<span class="${x.a && x.s !== x.a ? 'neg' : ''}" title="${esc(x.h || '')}: ${esc(x.s)}${x.a && x.s !== x.a ? ' (advised ' + esc(x.a) + ')' : ''}">${STEP_ABBR[x.s] || x.s}</span>`).join(' ');
        const evc = (h.ev0 - (h.cost || 0)) * h.bet;
        return `<tr><td class="dim">${fmtWhen(h.t)}</td><td>${esc(h.ph && h.ph !== h.p ? h.ph : h.p)}</td><td>${esc(h.up)}</td><td>${moves || '–'}${h.sp ? ' <span class="dim">split</span>' : ''}</td><td class="dim">${esc(h.dh || '')}</td><td>${RES_LABEL[h.res] || esc(h.res || '')}${h.est ? '*' : ''}</td><td>${short$(h.bet)}</td><td class="${h.net > 0 ? 'pos' : h.net < 0 ? 'neg' : ''}">${short$(h.net)}</td><td class="${evc >= 0 ? 'pos' : 'neg'}" title="pre-deal EV ${short$(G0 * h.bet)}">${short$(evc)}</td></tr>`;
      }).join('')}
      </table></div>`;
  }

  function statsTable(list) {
    const groups = {};
    for (const h of list) {
      const k = statGroup === 'hand' ? h.k : statGroup === 'up' ? 'vs ' + h.up : h.k + ' vs ' + h.up;
      (groups[k] = groups[k] || []).push(h);
    }
    const rows = Object.entries(groups).map(([k, l]) => {
      const g = summarise(l);
      return { k, n: g.n, w: g.w, p: g.p, l: g.l, bet: g.bet, net: g.net, exp: g.expCards, avg: g.bet ? g.net / g.bet : 0, ev: g.bet ? g.expCards / g.bet : 0, z: g.zCards };
    });
    const sorters = { n: (a, b) => b.n - a.n, k: (a, b) => a.k.localeCompare(b.k, 'en', { numeric: true }), bet: (a, b) => b.bet - a.bet, avg: (a, b) => b.avg - a.avg, ev: (a, b) => b.ev - a.ev, exp: (a, b) => a.exp - b.exp, z: (a, b) => a.z - b.z, net: (a, b) => a.net - b.net };
    rows.sort(sorters[statSort] || sorters.n);
    const zc = (z, n) => (n < 10 ? 'dim' : Math.abs(z) > 2 ? (z > 0 ? 'pos' : 'neg') : '');
    return `<div style="max-height:40vh;overflow:auto">
      <table class="st"><tr>
        <th data-s="k">Hand</th><th data-s="n">N</th><th>W-P-L</th><th data-s="bet" title="total bet">Bet</th><th data-s="net">Net</th><th data-s="exp" title="what these starting cards were worth at your bets">EV $</th><th data-s="avg" title="net ÷ bet">Avg</th><th data-s="ev" title="EV $ ÷ bet">EV</th><th data-s="z">σ</th></tr>
        ${rows.map((r) => `<tr><td>${esc(r.k)}</td><td>${r.n}</td><td>${r.w}-${r.p}-${r.l}</td><td>${short$(r.bet)}</td><td class="${r.net >= 0 ? 'pos' : 'neg'}">${short$(r.net)}</td><td class="${r.exp >= 0 ? 'pos' : 'neg'}">${short$(r.exp)}</td><td class="${r.avg >= 0 ? 'pos' : 'neg'}">${pct(r.avg)}</td><td>${pct(r.ev)}</td><td class="${zc(r.z, r.n)}">${r.z >= 0 ? '+' : ''}${r.z.toFixed(1)}</td></tr>`).join('')}
      </table></div>`;
  }

  function mistakesList(list) {
    const rows = [];
    let total = 0;
    const bySrc = {};
    for (const h of list) for (const st of h.steps || []) {
      if (!st.a || st.s === st.a) continue;
      const cost = (st.x !== undefined ? st.x : st.c) * h.bet;
      total += Math.max(0, cost);
      const src = st.src || '?';
      bySrc[src] = (bySrc[src] || 0) + 1;
      rows.push({ t: st.t || h.t, hand: st.h, up: st.u || h.up, did: st.s, adv: st.a, cost, src });
    }
    rows.sort((a, b) => b.t - a.t);
    const lab = (x) => ACTION_LABEL[x] || x;
    if (!rows.length) return '<div class="help">All moves matched the advice.</div>';
    const srcTxt = Object.entries(bySrc).map(([k, n]) => `${n} by ${SRC[k] || 'unknown (logged before tracking)'}`).join(', ');
    return `<div class="help">${rows.length} moves differed from the advice (${srcTxt}) · cost <b>${fmt$(total)}</b></div>
      <div style="max-height:40vh;overflow:auto"><table class="st"><tr><th>When</th><th>Hand</th><th>vs</th><th>You did</th><th>Advised</th><th>Cost</th><th>By</th></tr>
      ${rows.slice(0, 300).map((r) => `<tr><td>${new Date(r.t).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</td><td>${esc(r.hand)}</td><td>${esc(r.up)}</td><td>${lab(r.did)}</td><td>${lab(r.adv)}</td><td class="${r.cost > 0 ? 'neg' : 'dim'}">${r.cost > 0 ? '-' + short$(r.cost).replace('-', '') : '≈0'}</td><td class="dim">${SRC[r.src] || '?'}</td></tr>`).join('')}
      </table></div>`;
  }

  // ---------- graphs ----------
  const G = { zero: '#f0f3f6', actual: '#4c8fe6', expected: '#8b949e', band1: 'rgba(139,148,158,.22)', band2: 'rgba(139,148,158,.10)', ink: '#c9d1d9', muted: '#8b949e', grid: '#2c3038' };
  function graphs(list, s) {
    if (s.n < 2) return '';
    const W = 440, H = 160, padL = 8, padR = 8, padT = 22, padB = 22;
    // 1) bell curve of possible totals for these hands, with you marked
    const lo = s.exp - 4 * s.sd, hi = s.exp + 4 * s.sd;
    const xr = (x) => padL + ((Math.min(hi, Math.max(lo, x)) - lo) / (hi - lo)) * (W - padL - padR);
    const pdf = (x) => Math.exp(-0.5 * ((x - s.exp) / s.sd) ** 2);
    const yr = (y) => padT + (1 - y) * (H - padT - padB);
    const pts = []; for (let i = 0; i <= 120; i++) { const x = lo + (hi - lo) * i / 120; pts.push([xr(x), yr(pdf(x))]); }
    const area = (a, b) => { const p = pts.filter(([x]) => x >= xr(a) - 0.01 && x <= xr(b) + 0.01); return `M${p[0][0]},${yr(0)} ` + p.map(([x, y]) => `L${x.toFixed(1)},${y.toFixed(1)}`).join(' ') + ` L${p[p.length - 1][0]},${yr(0)} Z`; };
    const ax = xr(s.net);
    const ticks = [-2, -1, 0, 1, 2].map((k) => `<line x1="${xr(s.exp + k * s.sd)}" x2="${xr(s.exp + k * s.sd)}" y1="${yr(0)}" y2="${yr(0) + 4}" stroke="${G.muted}"/><text x="${xr(s.exp + k * s.sd)}" y="${H - 6}" text-anchor="middle" fill="${k === 0 ? G.ink : G.muted}" ${k === 0 ? 'font-weight="700"' : ''}>${k === 0 ? 'expected ' + short$(s.exp) : (k > 0 ? '+' : '') + k + 'σ'}</text>`).join('');
    const out = s.net < lo || s.net > hi;
    const bell = `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Normal distribution of expected results with your result marked">
      <path d="${area(s.exp - 2 * s.sd, s.exp + 2 * s.sd)}" fill="${G.band2}"/>
      <path d="${area(s.exp - s.sd, s.exp + s.sd)}" fill="${G.band1}"/>
      <path d="M${pts.map(([x, y]) => x.toFixed(1) + ',' + y.toFixed(1)).join(' L')}" fill="none" stroke="${G.expected}" stroke-width="2"/>
      <line x1="${padL}" x2="${W - padR}" y1="${yr(0)}" y2="${yr(0)}" stroke="${G.grid}"/>
      ${ticks}
      <line x1="${ax}" x2="${ax}" y1="${padT - 18}" y2="${yr(0)}" stroke="${G.actual}" stroke-width="2"/>
      <circle cx="${ax}" cy="${yr(pdf(Math.min(hi, Math.max(lo, s.net))))}" r="4" fill="${G.actual}" stroke="#15171b" stroke-width="2"/>
      <text x="${ax > W / 2 ? ax - 6 : ax + 6}" y="${padT - 8}" text-anchor="${ax > W / 2 ? 'end' : 'start'}" fill="${G.ink}" font-weight="700">you: ${short$(s.net)} · ${s.z >= 0 ? '+' : ''}${s.z.toFixed(1)}σ${out ? ' (off the chart)' : ''}</text>
    </svg>`;
    // 2) running total vs expected, with the ±1σ / ±2σ band
    const sorted = list.slice().sort((a, b) => a.t - b.t);
    let cn = 0, ce = 0, cv = 0; const series = [{ i: 0, n: 0, e: 0, sd: 0 }];
    const G0 = gameEV(); sorted.forEach((h, i) => { cn += h.net; ce += (G0 - h.cost) * h.bet; cv += (SD_PER_HAND * h.bet) ** 2; series.push({ i: i + 1, n: cn, e: ce, sd: Math.sqrt(cv), h }); });
    const H2 = 180, pb = 26, pl = 46;
    let mn = 0, mx = 0; for (const p of series) { mn = Math.min(mn, p.n, p.e - 2 * p.sd); mx = Math.max(mx, p.n, p.e + 2 * p.sd); }
    const N = series.length - 1;
    const X = (i) => pl + (i / N) * (W - pl - padR), Y = (v) => padT + (1 - (v - mn) / (mx - mn || 1)) * (H2 - padT - pb);
    const band = (k) => 'M' + series.map((p) => X(p.i).toFixed(1) + ',' + Y(p.e + k * p.sd).toFixed(1)).join(' L') + ' L' + series.slice().reverse().map((p) => X(p.i).toFixed(1) + ',' + Y(p.e - k * p.sd).toFixed(1)).join(' L') + ' Z';
    const line = (f) => 'M' + series.map((p) => X(p.i).toFixed(1) + ',' + Y(f(p)).toFixed(1)).join(' L');
    const yt = [mn, mx].filter((v) => v !== 0).map((v) => `<line x1="${pl}" x2="${W - padR}" y1="${Y(v)}" y2="${Y(v)}" stroke="${G.grid}" stroke-dasharray="2 3"/><text x="${pl - 4}" y="${Y(v) + 3}" text-anchor="end" fill="${G.muted}">${short$(v)}</text>`).join('');
    const zero = `<line x1="${pl}" x2="${W - padR}" y1="${Y(0)}" y2="${Y(0)}" stroke="${G.zero}" stroke-width="1.5" stroke-dasharray="6 3"/><text x="${pl - 4}" y="${Y(0) + 3}" text-anchor="end" fill="${G.zero}" font-weight="700">$0</text>`;
    const last = series[N];
    const run = `<svg viewBox="0 0 ${W} ${H2}" width="100%" data-g="run" role="img" aria-label="Running total versus expected with normal range">
      ${yt}
      <path d="${band(2)}" fill="${G.band2}"/><path d="${band(1)}" fill="${G.band1}"/>
      ${zero}
      <path d="${line((p) => p.e)}" fill="none" stroke="${G.expected}" stroke-width="2" stroke-dasharray="5 4"/>
      <path d="${line((p) => p.n)}" fill="none" stroke="${G.actual}" stroke-width="2" stroke-linejoin="round"/>
      <circle cx="${X(N)}" cy="${Y(last.n)}" r="4" fill="${G.actual}" stroke="#15171b" stroke-width="2"/>
      <text x="${pl}" y="${H2 - 6}" fill="${G.muted}">hand 1</text><text x="${W - padR}" y="${H2 - 6}" text-anchor="end" fill="${G.muted}">hand ${N}</text>
      <line data-x x1="0" x2="0" y1="${padT}" y2="${H2 - pb}" stroke="${G.ink}" stroke-width="1" visibility="hidden"/>
      <rect x="${pl}" y="0" width="${W - pl - padR}" height="${H2}" fill="transparent" data-hit/>
    </svg>`;
    graphs._series = series; graphs._geo = { X, W, pl, padR, N };
    return `<div class="gt">Where your total sits among all likely outcomes <span style="font-size:12px;font-weight:600;color:#8b949e">· 1σ = ${short$(s.sd)}</span></div>
      <div class="gwrap">${bell}</div>
      <div class="gt">Running total vs expected</div>
      <div class="glegend"><span><i style="border-color:${G.actual}"></i>your money</span><span><i style="border-color:${G.expected};border-top-style:dashed"></i>expected</span><span><i style="border-top:8px solid ${G.band1};height:0"></i>normal range (±1σ, ±2σ)</span><span><i style="border-color:${G.zero};border-top-style:dashed"></i>$0 break-even</span></div>
      <div class="gwrap" data-gw="run">${run}<div class="gtip"></div></div>`;
  }

  function wireDist() {
    const wrap = ui.querySelector('[data-gw=dist]');
    if (!wrap || !distChart._geo) return;
    const svg = wrap.querySelector('svg'), tip = wrap.querySelector('.gtip'), dot = svg.querySelector('[data-dot]');
    const { info, W, pl, bw, Y } = distChart._geo;
    const name = (k) => (k === 'BJ' ? 'Blackjack' : k[0] === 'H' ? 'Hard ' + k.slice(1) : k);
    let cur = -1;
    const show = (e) => {
      const r = svg.getBoundingClientRect();
      const i = Math.max(0, Math.min(info.length - 1, Math.floor((((e.clientX - r.left) / r.width) * W - pl) / bw)));
      const d = info[i];
      if (i !== cur) {
        if (cur >= 0) svg.querySelector(`[data-i="${cur}"] rect`).setAttribute('opacity', '.85');
        svg.querySelector(`[data-i="${i}"] rect`).setAttribute('opacity', '1');
        cur = i;
      }
      dot.setAttribute('cx', d.x); dot.setAttribute('cy', Y(d.e)); dot.setAttribute('visibility', 'visible');
      const diff = d.c - d.e;
      tip.innerHTML = `<b>${esc(name(d.k))}</b><br>You got: <b>${d.c}×</b> (${(d.c / Math.max(1, info.reduce((a, x) => a + x.c, 0)) * 100).toFixed(2)}%)<br>Expected: <b>${d.e.toFixed(1)}×</b> (${(d.p * 100).toFixed(2)}%)<br><span class="${diff >= 0 ? 'pos' : 'neg'}">${diff >= 0 ? '+' : ''}${diff.toFixed(1)} · ${d.z >= 0 ? '+' : ''}${d.z.toFixed(1)}σ</span>`;
      tip.style.display = 'block';
      const px = (d.x / W) * r.width, tw = tip.offsetWidth;
      const left = px + 12 + tw <= r.width ? px + 12 : px - 12 - tw;
      tip.style.left = Math.max(0, Math.min(r.width - tw, left)) + 'px'; tip.style.top = '4px';
    };
    const hide = () => { tip.style.display = 'none'; dot.setAttribute('visibility', 'hidden'); if (cur >= 0) svg.querySelector(`[data-i="${cur}"] rect`).setAttribute('opacity', '.85'); cur = -1; };
    svg.addEventListener('pointermove', show);
    svg.addEventListener('pointerdown', show);
    svg.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') hide(); });
  }

  function wireGraphs() {
    wireDist();
    const wrap = ui.querySelector('[data-gw=run]');
    if (!wrap) return;
    const svg = wrap.querySelector('svg'), tip = wrap.querySelector('.gtip'), cross = svg.querySelector('[data-x]');
    const { X, W, N } = graphs._geo; const series = graphs._series;
    svg.addEventListener('mousemove', (e) => {
      const r = svg.getBoundingClientRect();
      const vx = ((e.clientX - r.left) / r.width) * W;
      let best = 0, bd = 1e9; for (const p of series) { const d = Math.abs(X(p.i) - vx); if (d < bd) { bd = d; best = p.i; } }
      const p = series[best];
      cross.setAttribute('x1', X(p.i)); cross.setAttribute('x2', X(p.i)); cross.setAttribute('visibility', 'visible');
      const zz = p.sd ? (p.n - p.e) / p.sd : 0;
      tip.innerHTML = `<b>Hand ${p.i}</b>${p.h ? ` · ${esc(p.h.k)} vs ${esc(p.h.up)}` : ''}<br>You: ${short$(p.n)}<br>Expected: ${short$(p.e)}<br>${zz >= 0 ? '+' : ''}${zz.toFixed(2)}σ`;
      tip.style.display = 'block';
      // keep the tooltip inside the chart: right of the cursor line, or left of it near the right edge
      const px = (X(p.i) / W) * r.width;
      const tw = tip.offsetWidth;
      const left = px + 10 + tw <= r.width ? px + 10 : px - 10 - tw;
      tip.style.left = Math.max(0, Math.min(r.width - tw, left)) + 'px'; tip.style.top = '4px';
    });
    svg.addEventListener('mouseleave', () => { tip.style.display = 'none'; cross.setAttribute('visibility', 'hidden'); });
    void N;
  }

  // ---------- sync (GitHub Gist: same data on desktop + Torn PDA) ----------
  const GIST_FILE = 'torn-suite-blackjack.json';
  let syncTimer = null, syncing = false;
  const keyOf = (h) => h.t + '|' + h.p + '|' + h.up + '|' + h.bet;
  function queueSync(delay) {
    if (!sync.token) return;
    clearTimeout(syncTimer);
    syncTimer = setTimeout(() => runSync().catch(() => {}), delay === undefined ? 8000 : delay);
  }
  // Torn's CSP blocks github.com from the page, so requests go through the extension's
  // background worker (GM_XHR relay) or, in Torn PDA, the app's native PDA_http* calls.
  async function http(method, url, headers, body) {
    if (hasExt && chrome.runtime && chrome.runtime.sendMessage) {
      const r = await new Promise((res) => chrome.runtime.sendMessage({ type: 'GM_XHR', payload: { method, url, headers, data: body } }, res));
      if (!r) throw new Error('extension background not reachable — reload the extension');
      return { status: r.status, text: r.body || '' };
    }
    if (typeof PDA_httpGet === 'function') {
      const fn = { GET: () => PDA_httpGet(url, headers), POST: () => PDA_httpPost(url, headers, body), PATCH: () => PDA_httpPatch(url, headers, body) }[method];
      const r = await fn();
      return { status: Number(r.status), text: r.responseText || '' };
    }
    const r = await fetch(url, { method, headers, body });
    return { status: r.status, text: await r.text() };
  }
  async function gh(path, opts) {
    const o = opts || {};
    const r = await http(o.method || 'GET', 'https://api.github.com' + path, { Authorization: 'Bearer ' + sync.token, Accept: 'application/vnd.github+json', 'Content-Type': 'application/json' }, o.body);
    if (r.status < 200 || r.status >= 300) throw new Error('GitHub ' + r.status + (r.status === 401 ? ' (token rejected)' : r.status === 404 ? ' (gist not found — check the ID / token permission)' : r.status === 403 ? ' (token lacks Gists permission)' : ''));
    return JSON.parse(r.text);
  }
  async function runSync() {
    if (!sync.token || syncing) return;
    syncing = true;
    try {
      // Find every Torn Suite gist on this GitHub account. Each device that synced before it
      // knew the gist ID created its own one; the OLDEST becomes the shared gist and the
      // hands of all of them are merged into it, so desktop and phone end up on the same ID.
      const all = await gh('/gists?per_page=100');
      const ours = (Array.isArray(all) ? all : []).filter((g) => g.files && g.files[GIST_FILE]).sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
      const ids = ours.map((g) => g.id);
      if (ours.length) sync.gist = ours[0].id;           // everyone converges on the oldest
      else if (sync.gist && !ids.includes(sync.gist)) sync.gist = '';
      const remotes = [];
      for (const g0 of ours) {
        const g = await gh('/gists/' + g0.id);
        const f = g.files && g.files[GIST_FILE];
        if (!f) continue;
        const text = f.truncated ? (await http('GET', f.raw_url, {}, undefined)).text : f.content;
        try { remotes.push(JSON.parse(text)); } catch (e) { /* ignore */ }
      }
      const resetAt = Math.max(sync.resetAt || 0, ...remotes.map((r) => r.resetAt || 0));
      const map = new Map();
      for (const r of remotes) for (const h of r.hands || []) if (h.t >= resetAt) { const k = keyOf(h); const o = map.get(k); if (!o || (o.est && !h.est)) map.set(k, h); }
      for (const h of hands) if (h.t >= resetAt) { const k = keyOf(h); const o = map.get(k); if (!o || (o.est && !h.est)) map.set(k, h); }
      const merged = [...map.values()].sort((a, b) => a.t - b.t).slice(-MAX_HANDS);
      const rmap = new Map();
      for (const x of [].concat(...remotes.map((r) => r.refills || []), refills)) { const o = rmap.get(x.id); if (!o || (x.u || 0) > (o.u || 0)) rmap.set(x.id, x); }
      refills = [...rmap.values()].sort((a, b) => a.t - b.t);
      store.set({ [REFILL_KEY]: refills });
      const body = JSON.stringify({ v: 1, updated: Date.now(), resetAt, hands: merged, refills });
      if (sync.gist) await gh('/gists/' + sync.gist, { method: 'PATCH', body: JSON.stringify({ files: { [GIST_FILE]: { content: body } } }) });
      else { const g = await gh('/gists', { method: 'POST', body: JSON.stringify({ description: 'Torn Suite blackjack stats', public: false, files: { [GIST_FILE]: { content: body } } }) }); sync.gist = g.id; }
      const keep = pendingRec;
      hands = merged;
      if (keep) pendingRec = hands.find((h) => keyOf(h) === keyOf(keep)) || null;
      store.set({ [DB_KEY]: hands });
      sync.resetAt = resetAt; sync.last = Date.now(); sync.err = '';
      sync.extra = ids.filter((id) => id !== sync.gist);   // older duplicates, already merged
    } catch (e) {
      sync.err = String(e.message || e);
    } finally {
      syncing = false; saveSync();
      if (ui) { lastKey = ''; render(); paintCloud(); }
    }
  }

  let importMsg = '';
  function importPanel() {
    return `<div class="gt">Import Torn log</div>
      <div class="sub" style="margin:0 0 4px">Torn → Log → filter Casino / Blackjack → copy the whole list → paste here.</div>
      <textarea class="txt" data-k="logtxt" rows="5" style="width:100%;box-sizing:border-box" placeholder="16:26:17 - 11/11/26&#10;You beat the dealer on blackjack and won …"></textarea>
      <div class="row"><button class="btn" data-k="doimport">Import log</button>${importMsg ? `<span class="sub" style="margin:0">${esc(importMsg)}</span>` : ''}</div>`;
  }
  let showSetup = false;
  function syncPanel() {
    const ok = sync.token && sync.gist && sync.last && !sync.err && !showSetup;
    if (ok) {
      const valid = hands.filter((h) => h.bet > 0).length;
      return `<div class="help" style="display:flex;align-items:center;gap:8px"><span style="color:#3fb950;font-size:14px">●</span><div><b>Sync online</b><br><span class="sub" style="margin:0">${syncing ? 'syncing…' : 'last sync ' + fmtWhen(sync.last)} · ${valid} hands</span></div></div>
      <div class="row"><button class="btn" data-k="dosync">${syncing ? 'Syncing…' : 'Sync now'}</button><button class="btn" data-k="setup">Change token</button><button class="btn" data-k="unsync">Disconnect</button></div>`;
    }
    return `<div class="help"><b>Sync between computer and Torn PDA</b><br>Paste a GitHub token with the <b>gist</b> permission (github.com/settings/tokens/new?scopes=gist).</div>
      <div class="row"><input class="txt" type="password" data-k="tok" placeholder="${sync.token ? 'token saved — paste a new one to replace it' : 'ghp_…'}" autocomplete="off"></div>
      <div class="row"><button class="btn" data-k="dosync">${syncing ? 'Syncing…' : 'Save & sync'}</button>${sync.token ? '<button class="btn" data-k="unsync">Disconnect</button>' : ''}${showSetup ? '<button class="btn" data-k="cancelsetup">Cancel</button>' : ''}</div>
      ${sync.err ? `<div class="note">Sync error: ${esc(sync.err)}</div>` : ''}`;
  }


  function onBodyClick(e) {
    const t = e.target;
    if (e.type === 'change' && t.dataset.k === 'range') { statRange = t.value; renderStats(); return; }
    if (e.type === 'change' && t.dataset.k === 'group') { statGroup = t.value; renderStats(); return; }
    if (e.type === 'change' && t.dataset.k === 'lastn') { lastN = Number(t.value); try { localStorage.setItem('tsbj:lastn', String(lastN)); } catch (err) { /* ignore */ } renderStats(); return; }
    if (e.type !== 'click') return;
    if (t.dataset.s) { statSort = t.dataset.s; renderStats(); return; }
    if (t.dataset.v) { statView = t.dataset.v; renderStats(); return; }
    if (t.dataset.k === 'dosync') {
      const tok = ui.querySelector('[data-k=tok]');
      if (tok && tok.value.trim()) { sync.token = tok.value.trim(); sync.err = ''; }
      showSetup = false; saveSync();
      runSync(); setTimeout(renderStats, 50); return;
    }
    if (t.dataset.k === 'setup') { showSetup = true; renderStats(); return; }
    if (t.dataset.k === 'refill') { refillOpen = !refillOpen; renderStats(); return; }
    const readRefillSettings = () => {
      const p = Number((ui.querySelector('[data-k=rpts]') || {}).value) || refillPts;
      const v = Number((ui.querySelector('[data-k=rppv]') || {}).value) || 0;
      refillPts = p; if (v > 0) lastPpv = v;
      try { localStorage.setItem('tsbj:rpts', String(refillPts)); if (lastPpv) localStorage.setItem('tsbj:ppv', String(lastPpv)); } catch (err) { /* ignore */ }
      return v > 0;
    };
    if (t.dataset.k === 'raddquick') {
      if (!(lastPpv > 0)) { refillOpen = true; renderStats(); const f = ui.querySelector('[data-k=rppv]'); if (f) f.focus(); return; }
      addRefill(refillPts, lastPpv);
      refillFlash = true; setTimeout(() => { refillFlash = false; if (tab === 'stats') renderStats(); }, 1500);
      renderStats(); renderFooter(); return;
    }
    if (t.dataset.k === 'rsave') { if (!readRefillSettings()) { const f = ui.querySelector('[data-k=rppv]'); if (f) f.focus(); return; } renderStats(); return; }
    if (t.dataset.k === 'raddok') {
      if (!readRefillSettings()) { const f = ui.querySelector('[data-k=rppv]'); if (f) f.focus(); return; }
      const when = ui.querySelector('[data-k=rwhen]').value;
      const tt = when ? new Date(when).getTime() : Date.now();
      addRefill(refillPts, lastPpv, Number.isFinite(tt) ? tt : Date.now());
      renderStats(); renderFooter(); return;
    }
    if (t.dataset.k === 'rdel') {
      const x = refills.find((r) => r.id === t.dataset.id);
      if (x) { x.del = 1; x.u = Date.now(); saveRefills(); renderStats(); renderFooter(); }
      return;
    }
    if (t.dataset.k === 'doimport') {
      const ta = ui.querySelector('[data-k=logtxt]');
      const r = importLog(ta ? ta.value : '');
      importMsg = r.found ? `Found ${r.found} rounds: ${r.added} added, ${r.replaced} updated, ${r.dup} already tracked.` : 'No blackjack rounds found in that text.';
      renderStats(); renderFooter(); return;
    }
    if (t.dataset.k === 'cancelsetup') { showSetup = false; renderStats(); return;
    }
    if (t.dataset.k === 'unsync') { sync.token = ''; sync.gist = ''; sync.err = ''; sync.last = 0; showSetup = false; saveSync(); renderStats(); return; }
    if (t.dataset.k === 'reset') {
      if (t.dataset.armed) { refills.forEach((x) => { x.del = 1; x.u = Date.now(); }); saveRefills(); hands = []; pendingRec = null; sync.resetAt = Date.now(); saveSync(); save(); renderStats(); renderFooter(); }
      else { t.dataset.armed = '1'; t.textContent = 'Sure?'; setTimeout(() => { if (t.isConnected) { delete t.dataset.armed; t.textContent = 'Reset'; } }, 3000); }
      return;
    }
    if (t.dataset.k === 'csv') {
      const head = 'time,bet,player,dealer_up,start,result,net,net_bets,ev_best,decision_cost,steps,final_player,final_dealer,estimated';
      const lines = hands.map((h) => [new Date(h.t).toISOString(), h.bet, '"' + h.p + '"', h.up, h.k, h.res, h.net, h.u, h.ev0, h.cost,
        '"' + (h.steps || []).map((s) => s.s + (s.a && s.s !== s.a ? '(advised ' + s.a + ', ' + (SRC[s.src] || '?') + ')' : '')).join(' ') + '"', '"' + h.ph + '"', '"' + h.dh + '"', h.est ? 1 : 0].join(','));
      copy([head].concat(lines).join('\n'), t, 'Copied');
      return;
    }
    if (t.dataset.k === 'resetkeys') { resetKeyPositions(); return; }
    if (t.dataset.k === 'fast') {
      try { localStorage.setItem('tsbj:fast', t.checked ? '1' : '0'); } catch (err) { /* ignore */ }
      document.documentElement.classList.toggle('tsbj-fast', !!t.checked);
      return;
    }
    if (t.dataset.k === 'autoconf') { autoConfirm = !!t.checked; try { localStorage.setItem('tsbj:autoconfirm', autoConfirm ? '1' : '0'); } catch (err) { /* ignore */ } return; }
    if (t.dataset.k === 'debug') { copy(JSON.stringify(debugRing, null, 1), t, 'Copied'); }
  }

  function copy(text, btn, label) {
    const done = () => { const o = btn.textContent; btn.textContent = label; setTimeout(() => { btn.textContent = o; }, 1200); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, () => fallbackCopy(text, done));
    else fallbackCopy(text, done);
  }
  function fallbackCopy(text, done) {
    const ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); } catch (e) { /* ignore */ }
    ta.remove(); done();
  }

  function clearHighlight() {
    document.querySelectorAll('.tsbj-rec').forEach((el) => el.classList.remove('tsbj-rec'));
  }

  function highlight(action) {
    clearHighlight();
    if (!action || !IMG_CLASS[action]) return;
    const c = ACTION_COLOR[action];
    document.querySelectorAll(`a.action-btn-wrap[data-step="${action}"], img.bl-btn.${IMG_CLASS[action]}`).forEach((el) => {
      el.classList.add('tsbj-rec'); el.style.setProperty('--tsbj-c', c);
    });
  }

  // ---------- keyboard shortcuts (one key press = one click on Torn's own button) ----------
  // same left-to-right order as Torn's buttons: Double · Split · Hit · Stand · Insurance · Surrender
  const KEYS = { x: 'doubleDown', c: 'split', v: 'hit', b: 'stand', n: 'insurance', m: 'surrender' };
  const KEY_OF = {}; for (const k in KEYS) KEY_OF[KEYS[k]] = k.toUpperCase();
  let keysOn = true;
  try { keysOn = localStorage.getItem('tsbj:keys') !== '0'; } catch (e) { /* ignore */ }

  // Torn hides some panels with opacity:0 (e.g. the CONTINUE box on the bet screen), so check every ancestor.
  const visible = (el) => {
    if (!el || el.offsetParent === null) return false;
    for (let n = el; n && n !== document.body; n = n.parentElement) {
      const cs = getComputedStyle(n);
      if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) === 0) return false;
    }
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };

  const markAuto = (src) => { lastAuto = { src, t: Date.now() }; recEvent('press', { src: { t: 'tap', k: 'key', b: 'letter', m: 'manual click' }[src] || src, adv: lastAdv && lastAdv.action, can: Object.keys(readActions()) }); };
  // ── shared 🐞 recorder (shim/recorder.js): what the advisor saw and suggested at each change
  const recEvent = (kind, data) => { try { if (window.__tsRec && window.__tsRec.isOn()) window.__tsRec.event('blackjack', kind, data); } catch (e) { /* ignore */ } };
  function recSnap() {
    if (!enabled()) return null;
    const can = readActions();
    return {
      player: readCards('.player-cards').join(' '), dealer: readCards('.dealer-cards').join(' '),
      can: Object.keys(can).sort().join(','), adv: lastAdv ? lastAdv.action : null,
      round: round ? (round.steps || []).map((x) => x.s).join('>') : null, prev: prevState && prevState.adv ? prevState.adv.action : null,
      money: lastMoney, busy: Date.now() < tapBusyUntil, tap: tapOn, keys: keysOn,
    };
  }
  // ---------- auto-confirm: Torn's "Are you sure?" box after double / split / insurance / surrender ----------
  const CONFIRM_STEPS = new Set(['doubleDown', 'split', 'insurance', 'surrender']);
  let autoConfirm = true;
  try { autoConfirm = localStorage.getItem('tsbj:autoconfirm') !== '0'; } catch (e) { /* ignore */ }
  let confirmTimer = null;
  function armConfirm(step) {
    if (!autoConfirm || !CONFIRM_STEPS.has(step)) return;
    clearInterval(confirmTimer);
    const until = Date.now() + 2000;
    confirmTimer = setInterval(() => {
      const yes = [...document.querySelectorAll('.main-table-wrap .confirm-action.yes')].find(visible);
      if (yes) { clearInterval(confirmTimer); yes.click(); return; }
      if (Date.now() > until) clearInterval(confirmTimer);
    }, 40);
  }

  function clickStep(step, src) {
    markAuto(src || 'k');
    armConfirm(step);
    const img = document.querySelector('img.bl-btn.' + IMG_CLASS[step]);
    if (img && visible(img)) {
      if (img.classList.contains('disabled')) return false;
      const area = document.querySelector(`.main-table-wrap area[data-step="${step}"]`);
      if (area) { area.click(); return true; }
    }
    const a = document.querySelector(`.main-table-wrap a.action-btn-wrap[data-step="${step}"]`);
    if (a && !a.classList.contains('disabled')) { a.click(); return true; }
    return false;
  }

  function confirmYes() {
    const yes = [...document.querySelectorAll('.main-table-wrap .confirm-action.yes, .main-table-wrap .bet-confirm .yes')].find(visible);
    if (yes) { if (!lastAuto) markAuto('k'); yes.click(); return true; }
    return false;
  }

  function onEnter(e) {
    if (confirmYes()) return true;
    const cont = document.querySelector('.main-table-wrap .continue');
    if (visible(cont)) { cont.click(); return true; }
    if (e.target && e.target.matches && e.target.matches('.bet-action .bet')) return false; // Torn already bets on Enter here
    const play = document.querySelector('.main-table-wrap .startGame');
    if (visible(play) && !play.classList.contains('disabled')) { play.click(); return true; }
    return false;
  }

  let lastKeyStep = null;
  document.addEventListener('keydown', (e) => {
    if (!keysOn || !enabled() || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    const tag = (e.target && e.target.tagName) || '';
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(tag) || (e.target && e.target.isContentEditable);
    if (e.key === 'Enter' && typing && !(e.target.matches && e.target.matches('.bet-action .bet'))) return;
    if (e.key === 'Enter') { if (onEnter(e)) { e.preventDefault(); lastKeyStep = null; } return; }
    if (e.key === 'Escape') {
      const no = [...document.querySelectorAll('.main-table-wrap .confirm-action.no, .main-table-wrap .bet-confirm .no')].find(visible);
      if (no) { no.click(); e.preventDefault(); }
      return;
    }
    if (typing) return;
    const step = KEYS[e.key.toLowerCase()];
    if (!step) return;
    // pressing the same key again while its "Are you sure?" box is open confirms it
    if (lastKeyStep === step && confirmYes()) { lastKeyStep = null; e.preventDefault(); return; }
    if (clickStep(step)) { lastKeyStep = step; e.preventDefault(); }
  }, true);

  // Badges live in one layer inside .main-table-wrap, so they move with the table.
  // Drag a badge to put it where you like (saved); a plain click on it presses that button.
  const BADGE_STEPS = ['doubleDown', 'split', 'hit', 'stand', 'insurance', 'surrender', 'enter'];
  let keyPos = {};
  try { keyPos = JSON.parse(localStorage.getItem('tsbj:keypos') || '{}') || {}; } catch (e) { keyPos = {}; }
  const saveKeyPos = () => { try { localStorage.setItem('tsbj:keypos', JSON.stringify(keyPos)); } catch (e) { /* ignore */ } };

  function defaultPos(step, wrap) {
    const wr = wrap.getBoundingClientRect();
    let el = null;
    if (step === 'enter') {
      el = [document.querySelector('.main-table-wrap .startGame'), document.querySelector('.main-table-wrap .continue')].find(visible);
    } else {
      const img = document.querySelector('img.bl-btn.' + IMG_CLASS[step]);
      const a = document.querySelector(`.main-table-wrap a.action-btn-wrap[data-step="${step}"]`);
      el = img && visible(img) ? img : a && visible(a) ? a : null;
    }
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: r.left - wr.left + r.width / 2, y: r.top - wr.top + 2 };
  }

  function pressBadge(step) {
    if (step === 'enter') return onEnter({ target: null });
    if (lastKeyStep === step && (markAuto('b'), confirmYes())) { lastKeyStep = null; return true; }
    if (clickStep(step, 'b')) { lastKeyStep = step; return true; }
    return false;
  }

  function makeBadge(step, layer, wrap) {
    const badge = document.createElement('span');
    badge.className = 'tsbj-key' + (step === 'enter' ? ' wide' : '');
    badge.dataset.step = step;
    badge.textContent = step === 'enter' ? 'ENTER' : KEY_OF[step];
    badge.title = (step === 'enter' ? 'Enter: bet / confirm / continue' : (ACTION_LABEL[step] || step)) + ' — drag to move, click to press';
    badge.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault(); e.stopPropagation();
      const wr = wrap.getBoundingClientRect();
      const sx = e.clientX, sy = e.clientY;
      const ox = parseFloat(badge.style.left) || 0, oy = parseFloat(badge.style.top) || 0;
      let moved = false;
      const mv = (ev) => {
        const dx = ev.clientX - sx, dy = ev.clientY - sy;
        if (!moved && Math.abs(dx) + Math.abs(dy) < 5) return;
        moved = true; badge.classList.add('drag');
        badge.style.left = Math.min(wr.width, Math.max(0, ox + dx)) + 'px';
        badge.style.top = Math.min(wr.height, Math.max(0, oy + dy)) + 'px';
      };
      const up = () => {
        document.removeEventListener('mousemove', mv); document.removeEventListener('mouseup', up);
        badge.classList.remove('drag');
        if (moved) { keyPos[step] = { x: parseFloat(badge.style.left), y: parseFloat(badge.style.top) }; saveKeyPos(); }
        else pressBadge(step);
      };
      document.addEventListener('mousemove', mv); document.addEventListener('mouseup', up);
    });
    badge.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); });
    layer.appendChild(badge);
    return badge;
  }

  function placeBadges() {
    const wrap = document.querySelector('.main-table-wrap');
    let layer = document.getElementById('tsbj-keys');
    if (!keysOn || !wrap) { if (layer) layer.remove(); return; }
    if (!layer || layer.parentElement !== wrap) {
      if (layer) layer.remove();
      if (getComputedStyle(wrap).position === 'static') wrap.style.position = 'relative';
      layer = document.createElement('div'); layer.id = 'tsbj-keys';
      wrap.appendChild(layer);
    }
    for (const step of BADGE_STEPS) {
      let badge = layer.querySelector(`.tsbj-key[data-step="${step}"]`);
      const pos = keyPos[step] || defaultPos(step, wrap);
      if (!pos) { if (badge) badge.style.display = 'none'; continue; }
      if (!badge) badge = makeBadge(step, layer, wrap);
      badge.style.display = '';
      if (!badge.classList.contains('drag')) { badge.style.left = pos.x + 'px'; badge.style.top = pos.y + 'px'; }
      let off;
      if (step === 'enter') off = false;
      else {
        const img = document.querySelector('img.bl-btn.' + IMG_CLASS[step]);
        const a = document.querySelector(`.main-table-wrap a.action-btn-wrap[data-step="${step}"]`);
        off = img && visible(img) ? img.classList.contains('disabled') : a ? a.classList.contains('disabled') : true;
      }
      badge.classList.toggle('off', off);
      if (lastAdv && lastAdv.action === step) { badge.classList.add('rec'); badge.style.setProperty('--tsbj-c', ACTION_COLOR[step]); }
      else badge.classList.remove('rec');
    }
  }

  function resetKeyPositions() { keyPos = {}; saveKeyPos(); const l = document.getElementById('tsbj-keys'); if (l) l.remove(); placeBadges(); }
  // ---------- tap mode: any click on the page = the suggested option ----------
  let tapOn = true;
  try { tapOn = localStorage.getItem('tsbj:tap') !== '0'; } catch (e) { /* ignore */ }
  function setTap(on) { tapOn = on; try { localStorage.setItem('tsbj:tap', on ? '1' : '0'); } catch (e) { /* ignore */ } }

  // What a tap does right now. Uses Torn's own last reply (prevState), not the
  // animating DOM, so a fast tap can never act on cards that are about to change.
  // true while a hand is in progress on screen (cards dealt, no end message yet)
  function DB_live() {
    const wl = document.querySelector('.main-table-wrap .win-lose-wrap');
    return !(wl && visible(wl)) && readCards('.player-cards').length > 0;
  }

  function tapAction() {
    const yes = [...document.querySelectorAll('.main-table-wrap .confirm-action.yes, .main-table-wrap .bet-confirm .yes')].find(visible);
    if (yes) return { el: yes, wait: true };                       // confirm double/split/surrender/big bet
    if (prevState && prevState.adv) {                               // a hand is being played
      const step = prevState.adv.action;
      if (!step || !prevState.can[step] || !IMG_CLASS[step]) return null;
      return { step, wait: autoConfirm || !CONFIRM_STEPS.has(step) }; // without auto-confirm those only open the confirm box
    }
    if (round && DB_live()) return null;                            // mid-hand, waiting for Torn: do nothing
    const cont = document.querySelector('.main-table-wrap .continue');
    if (visible(cont)) return { el: cont, wait: true };             // after a hand
    const play = document.querySelector('.main-table-wrap .startGame');
    if (visible(play)) return play.classList.contains('disabled') ? null : { el: play, wait: true }; // bet screen
    return null;
  }

  // a real click on Torn's own controls = a manual decision
  document.addEventListener('click', (e) => {
    if (!e.isTrusted || !e.target || !e.target.closest) return;
    const c = e.target.closest('.main-table-wrap area, .main-table-wrap a.action-btn-wrap, .main-table-wrap img.bl-btn, .main-table-wrap .confirm-action.yes');
    if (!c) return;
    markAuto('m');
    const step = c.dataset && c.dataset.step ? c.dataset.step : Object.keys(IMG_CLASS).find((k) => c.classList && c.classList.contains(IMG_CLASS[k]));
    if (step && !c.classList.contains('confirm-action')) armConfirm(step);
  }, true);

  document.addEventListener('click', (e) => {
    if (!tapOn || !enabled() || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    const t = e.target;
    if (!t || !t.closest) return;
    // leave real controls alone: our panel/letters, Torn's own table buttons, links, inputs
    if (t.closest('#tsbj-root, #tsbj-keys, a, button, input, textarea, select, label, area, img.bl-btn, .confirm-action, .continue, [contenteditable], [role=button]')) return;
    if (Date.now() < tapBusyUntil) { e.preventDefault(); e.stopPropagation(); return; }
    const act = tapAction();
    if (!act) return;
    e.preventDefault(); e.stopPropagation();
    if (act.el) { markAuto('t'); act.el.click(); } else if (!clickStep(act.step, 't')) return;
    tapBusyUntil = Date.now() + (act.wait ? 2500 : 350); // a reply from Torn clears it sooner
  }, true);

  function setKeys(on) { keysOn = on; try { localStorage.setItem('tsbj:keys', on ? '1' : '0'); } catch (e) { /* ignore */ } placeBadges(); }

  function scan() {
    queued = false;
    if (!enabled()) { if (ui) { ui.remove(); ui = null; } clearHighlight(); const l = document.getElementById('tsbj-keys'); if (l) l.remove(); return; }
    if (!ui) { ui = buildUI(); render(); placeBadges(); return; }
    renderHand(false);
    if (tab === 'chart') renderChart();
    placeBadges();
  }

  function queue() { if (!queued) { queued = true; setTimeout(scan, 120); } }

  function start() {
    const wrap = document.querySelector('.main-table-wrap');
    if (!wrap) { setTimeout(start, 500); return; }
    load(() => {
      queueSync(1500);
      observer = new MutationObserver(queue);
      observer.observe(wrap.parentElement || wrap, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
      queue();
    });
  }

  (window.__tsModuleOnReady ? window.__tsModuleOnReady(start) : start());
})();
