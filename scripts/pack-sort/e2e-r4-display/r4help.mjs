/* Round 4 display E2E shared helpers: checker/report, voice probe, landing & leaderboard readers. */
import { BASE, SHOTS, REPORTS, fs, sleep, call, getState, getOverview, waitUi, waitImages } from './lib.mjs';

export function makeChecker(tag) {
  const findings = { tag, startedAt: new Date().toISOString(), checks: [], notes: {}, shots: [] };
  const log = (...a) => console.log('[' + tag + ']', ...a);
  const check = (name, ok, detail) => {
    findings.checks.push({ name, ok: !!ok, detail: detail === undefined ? null : detail });
    log((ok ? 'PASS ' : 'FAIL ') + name + (detail !== undefined && !ok ? ' :: ' + JSON.stringify(detail).slice(0, 500) : ''));
  };
  const save = (extra) => {
    Object.assign(findings, extra || {});
    findings.finishedAt = new Date().toISOString();
    findings.passed = findings.checks.filter((c) => c.ok).length;
    findings.failed = findings.checks.filter((c) => !c.ok).length;
    try { fs.writeFileSync(REPORTS + 'report-' + tag + '.json', JSON.stringify(findings, null, 2)); } catch (e) {}
    console.log('[' + tag + '] SUMMARY passed=' + findings.passed + ' failed=' + findings.failed + ' shots=' + findings.shots.length);
    return findings;
  };
  return { findings, log, check, save };
}

/* 语音探针：包一层 speechSynthesis.speak/cancel 记录真实调用与朗读文本；若环境没有 Web Speech API 则注入等价 stub。
   PS.voice.speakEvent 仍然真实执行（去重、sound 开关、__psVoiceLog 都由 common.js 写入）。 */
export async function installVoiceProbe(page) {
  await page.evaluate(() => {
    if (window.__r4voice && window.__r4voice.installed) { return; }
    const rec = (u) => { try { window.__r4voice.utter.push({ text: String((u && u.text) || ''), lang: (u && u.lang) || '', at: Date.now() }); } catch (e) {} };
    const v = { installed: true, utter: [], cancels: 0, mode: 'none' };
    window.__r4voice = v;
    window.__r4voiceInfo = { hadSpeech: typeof window.speechSynthesis !== 'undefined', hadUtter: typeof window.SpeechSynthesisUtterance !== 'undefined' };
    if (typeof window.speechSynthesis !== 'undefined' && window.speechSynthesis) {
      const ss = window.speechSynthesis;
      const origSpeak = typeof ss.speak === 'function' ? ss.speak.bind(ss) : null;
      const origCancel = typeof ss.cancel === 'function' ? ss.cancel.bind(ss) : null;
      try { ss.speak = function (u) { rec(u); if (origSpeak) { try { origSpeak(u); } catch (e) {} } }; v.mode = 'wrapped-speak'; } catch (e) {}
      if (v.mode === 'none') {
        try { Object.defineProperty(ss, 'speak', { value: function (u) { rec(u); if (origSpeak) { try { origSpeak(u); } catch (e) {} } }, configurable: true }); v.mode = 'defined-speak'; } catch (e) {}
      }
      try { ss.cancel = function () { v.cancels++; if (origCancel) { try { origCancel(); } catch (e) {} } }; } catch (e) {}
    } else {
      window.speechSynthesis = { speak: function (u) { rec(u); }, cancel: function () { v.cancels++; }, getVoices: function () { return []; }, addEventListener: function () {}, removeEventListener: function () {} };
      v.mode = 'stub-speech';
    }
    if (typeof window.SpeechSynthesisUtterance === 'undefined') {
      window.SpeechSynthesisUtterance = function (text) { this.text = String(text == null ? '' : text); this.lang = ''; this.rate = 1; this.pitch = 1; this.volume = 1; };
    }
  });
}

export async function voiceSnap(page) {
  return await page.evaluate(() => ({
    log: (window.__psVoiceLog || []).slice(),
    utter: (window.__r4voice && window.__r4voice.utter || []).slice(),
    cancels: (window.__r4voice && window.__r4voice.cancels) || 0,
    info: window.__r4voiceInfo || null,
    mode: (window.__r4voice && window.__r4voice.mode) || null,
    soundOn: (() => { const b = document.querySelector('#soundToggle'); return b ? b.classList.contains('is-on') : null; })(),
    soundTitle: (() => { const b = document.querySelector('#soundToggle'); return b ? ((b.getAttribute('title') || '') + ' / ' + (b.getAttribute('aria-label') || '')) : null; })()
  }));
}

export async function selectLanding(page, sel) {
  const out = { clicked: {} };
  const clickOne = async (selector, key) => {
    const ok = await page.evaluate((s) => { const e = document.querySelector(s); if (e && e.getClientRects().length) { e.click(); return true; } return false; }, selector);
    out.clicked[key] = ok;
    await sleep(260);
    return ok;
  };
  if (sel.mode != null) await clickOne('#materialModeOptions [data-material-mode="' + sel.mode + '"]', 'mode');
  if (sel.diff != null) await clickOne('#difficultyCards .diff-card[data-diff="' + sel.diff + '"]', 'diff');
  if (sel.tl != null) await clickOne('#timeLimitOptions [data-time-limit="' + sel.tl + '"]', 'tl');
  await sleep(420);
  return out;
}

export async function readLandingState(page) {
  return await page.evaluate(() => {
    const t = (s) => { const e = document.querySelector(s); return e ? e.innerText.replace(/\s+/g, ' ').trim() : null; };
    const opts = (sel, attr) => [...document.querySelectorAll(sel)].map((e) => ({ v: e.getAttribute(attr), on: e.classList.contains('is-selected'), txt: e.innerText.replace(/\s+/g, ' ').trim().slice(0, 120) }));
    return {
      view: ['landing', 'lobby', 'playing', 'finished'].find((v) => { const e = document.querySelector('#view-' + v); return e && !e.hidden; }) || null,
      diffSelected: opts('#difficultyCards .diff-card', 'data-diff').filter((x) => x.on).map((x) => x.v),
      diffCards: [...document.querySelectorAll('#difficultyCards .diff-card')].map((e) => ({ diff: e.getAttribute('data-diff'), on: e.classList.contains('is-selected'), txt: e.innerText.replace(/\s+/g, ' ').trim().slice(0, 900) })),
      modeSelected: opts('#materialModeOptions [data-material-mode]', 'data-material-mode').filter((x) => x.on).map((x) => x.v),
      modeOpts: opts('#materialModeOptions [data-material-mode]', 'data-material-mode'),
      tlSelected: opts('#timeLimitOptions [data-time-limit]', 'data-time-limit').filter((x) => x.on).map((x) => x.v),
      tlOpts: opts('#timeLimitOptions [data-time-limit]', 'data-time-limit'),
      btnLabel: t('#btnStartLabel'), heroNote: t('#heroDiffNote'), summary: t('#difficultySummary'),
      heroTimedBadge: t('#heroTimedBadge'), heroTimedHidden: (() => { const e = document.querySelector('#heroTimedBadge'); return e ? e.hidden : null; })(),
      heroBadges: [...document.querySelectorAll('#view-landing .hero .badge, #view-landing .hero [class*="badge"]')].filter((e) => e.getClientRects().length).map((e) => e.innerText.replace(/\s+/g, ' ').trim()).filter(Boolean).slice(0, 14),
      vfSpecCodes: t('#vfSpecCodes'), vfSpecCount: t('#vfSpecCount'), materialHint: t('#materialModeHint'), timeHint: t('#timeLimitHint'),
      heroPieceSub: t('#heroPieceSub'),
      bodyHasResume: /继续未完成的包装任务|继续上一班/.test(document.body.innerText || ''),
      orderSheetLinks: [...document.querySelectorAll('#view-landing a[href*="/PackSort/OrderSheet/"]')].map((a) => a.getAttribute('href')),
      sound: { on: (() => { const b = document.querySelector('#soundToggle'); return b ? b.classList.contains('is-on') : null; })(), title: (() => { const b = document.querySelector('#soundToggle'); return b ? ((b.getAttribute('title') || '') + ' / ' + (b.getAttribute('aria-label') || '')) : null; })() }
    };
  });
}

export async function readLb(page) {
  return await page.evaluate(() => {
    const t = (s) => { const e = document.querySelector(s); return e ? e.innerText.replace(/\s+/g, ' ').trim() : null; };
    const rows = [...document.querySelectorAll('#leaderboardBody .lb-row')].map((e) => ({
      sid: e.getAttribute('data-session-id') || '', cls: e.className,
      rank: (e.querySelector('.lb-rank b') || {}).innerText || null,
      player: (e.querySelector('.lb-player b') || {}).innerText || null,
      meTag: !!e.querySelector('.lb-me-tag'),
      net: (e.querySelector('.lb-net b') || {}).innerText || null,
      orders: (e.querySelector('.lb-orders b') || {}).innerText || null,
      extra: (e.querySelector('.lb-extra b') || {}).innerText || null,
      dur: (e.querySelector('.lb-dur b') || {}).innerText || null,
      tags: e.querySelector('.lb-tags') ? e.querySelector('.lb-tags').innerText.replace(/\s+/g, ' ').trim() : null,
      top: /is-top\d?/.test(e.className), text: e.innerText.replace(/\s+/g, ' ').trim().slice(0, 260)
    }));
    const body = document.querySelector('#leaderboardBody');
    const stateEl = body ? body.querySelector('.lb-state') : null;
    return {
      tabActive: [...document.querySelectorAll('#leaderboardTabs [data-lb-time].is-active')].map((b) => b.getAttribute('data-lb-time')),
      chipActive: [...document.querySelectorAll('#leaderboardFilters [data-lb-diff].is-active')].map((b) => b.getAttribute('data-lb-diff')),
      summary: t('#lbSummary'), rule: t('#leaderboardRule'), rows,
      state: stateEl ? (stateEl.className + ' :: ' + stateEl.innerText.replace(/\s+/g, ' ').trim().slice(0, 140)) : null,
      stateCls: stateEl ? stateEl.className : null,
      hasTable: !!(body && body.querySelector('.lb-table')),
      thead: [...document.querySelectorAll('#leaderboardBody .lb-thead > *')].map((e) => e.innerText.trim()),
      sectionExists: !!document.querySelector('#leaderboardSection')
    };
  });
}

export async function waitLbSettled(page, timeout = 7000) {
  const t0 = Date.now();
  let last = null;
  while (Date.now() - t0 < timeout) {
    last = await readLb(page);
    if (last.stateCls && /is-loading/.test(last.stateCls)) { await sleep(120); continue; }
    return last;
  }
  return last;
}

export const fmtMoney = (n) => '¥' + (Number(n) || 0).toFixed(2);

/* 等某局 leaderboard API 返回，再和 UI 行逐项核对。返回 { api, ui, ok }。 */
export async function compareLeaderboard(page, tl, diff, check, label) {
  const apiRes = await call(page, 'GET', `/PackSort/api/leaderboard?timeLimit=${tl}&difficulty=${diff}&limit=10`);
  const api = apiRes.data || {};
  const ui = await waitLbSettled(page);
  const rows = api.rows || [];
  const total = Number(api.total) || 0;
  const myRank = Number(api.myRank) || 0;
  const wantSummary = '共 ' + total + ' 人上榜';
  const meRe = myRank > 0 ? new RegExp('我的名次：\\s*#\\s*' + myRank + '\\b') : /未上榜/;
  const problems = [];
  if (apiRes.status !== 200) problems.push('api status ' + apiRes.status);
  if (!(ui.tabActive.length === 1 && ui.tabActive[0] === String(tl))) problems.push('tabActive=' + JSON.stringify(ui.tabActive));
  if (!(ui.chipActive.length === 1 && ui.chipActive[0] === diff)) problems.push('chipActive=' + JSON.stringify(ui.chipActive));
  if ((ui.summary || '').indexOf(wantSummary) < 0) problems.push('summary missing ' + wantSummary);
  if (!meRe.test(ui.summary || '')) problems.push('summary missing 我的名次 ' + myRank + ' / 未上榜 :: ' + ui.summary);
  if (diff === 'all' && !(ui.summary || '').includes('全部难度')) problems.push('summary missing 全部难度');
  if (rows.length === 0) {
    if (!(ui.rows.length === 0 && ui.stateCls && /is-empty/.test(ui.stateCls) && (ui.state || '').includes('还没有限时挑战记录'))) problems.push('empty state mismatch: ' + JSON.stringify({ rows: ui.rows.length, state: ui.state }));
  } else {
    if (!ui.hasTable) problems.push('no lb-table');
    if (ui.rows.length !== rows.length) problems.push('row count ui=' + ui.rows.length + ' api=' + rows.length);
    rows.forEach((r, i) => {
      const u = ui.rows[i];
      if (!u) { problems.push('missing ui row ' + i); return; }
      const rank = Number(r.rank) || 0;
      if (String(u.rank) !== String(rank)) problems.push('row' + i + ' rank ui=' + u.rank + ' api=' + rank);
      if (u.player !== r.player) problems.push('row' + i + ' player ui=' + u.player + ' api=' + r.player);
      if (u.net !== fmtMoney(r.net)) problems.push('row' + i + ' net ui=' + u.net + ' api=' + fmtMoney(r.net));
      if (u.orders !== ((Number(r.completedOrders) || 0) + '/' + (Number(r.totalOrders) || 0))) problems.push('row' + i + ' orders ui=' + u.orders);
      if (u.meTag !== !!r.isMe) problems.push('row' + i + ' meTag ui=' + u.meTag + ' api=' + r.isMe);
      if (/\bis-me\b/.test(u.cls) !== !!r.isMe) problems.push('row' + i + ' is-me class mismatch');
      if (rank <= 3 && !new RegExp('is-top' + rank + '\\b').test(u.cls)) problems.push('row' + i + ' missing is-top' + rank);
      if (rank > 3 && /\bis-top/.test(u.cls)) problems.push('row' + i + ' unexpected top class');
      if (i === 0 && rank === 1 && !/\bis-top1\b/.test(u.cls)) problems.push('first row missing is-top1');
      if (u.tags && r.difficultyName && u.tags.indexOf(r.difficultyName) < 0) problems.push('row' + i + ' tags missing difficultyName');
      if (u.tags && /超时/.test(u.tags) !== !!r.timedOut) problems.push('row' + i + ' timeout tag mismatch');
    });
  }
  check('leaderboard [' + label + '] UI == API (rows=' + rows.length + ', total=' + total + ', myRank=' + myRank + ', empty=' + (rows.length === 0) + ')', problems.length === 0, problems.slice(0, 8));
  return { api, ui, problems, rows, total, myRank };
}
