/* Round 3 display — real end-to-end flow: UI selection -> create -> lobby -> join -> orders -> spec/labels/numeric(readonly) -> AI incidents -> finish -> history/resume.
 * Drives the real 5088 API with the session's scanner key while observing / screenshotting the real display page. */
import {
  BASE, SHOTS, REPORTS, fs, sleep, PACK_CODE, chooseSpec, getPage, call, getState, getOverview,
  waitUi, waitImages, armCreateCapture, scrollTo, scrollTop, viewShot, fullShot, audit, auditLayout, readUi,
  readLobby, readFinish, ensureAdminLogin
} from './lib.mjs';

const DIFF_CN = { basic: '基础班', advanced: '进阶班', master: '大师班' };
const DIFF_EN = { basic: 'FOUNDATION', advanced: 'ADVANCED', master: 'MASTER' };

export async function runFlow(cfg) {
  const diff = cfg.diff || 'basic';
  const mode = cfg.mode || 'digital';
  const mobile = !!cfg.mobile;
  const W = mobile ? 390 : 1440, H = mobile ? 844 : 900;
  const P = cfg.tag || ('r3-' + diff + '-' + mode + (mobile ? '-390' : ''));
  const expected = { basic: 6, advanced: 8, master: 10 }[diff];
  const expectedSpecs = { basic: 8, advanced: 12, master: 16 }[diff];
  const shots = [];
  const findings = { tag: P, diff, mode, vp: W + 'x' + H, checks: [], audits: [], layouts: [], orders: [], incidents: [], shots };
  const log = (...a) => console.log('[' + P + ']', ...a);
  const check = (name, ok, detail) => {
    findings.checks.push({ name, ok: !!ok, detail: detail === undefined ? null : detail });
    log((ok ? 'PASS ' : 'FAIL ') + name + (detail !== undefined && !ok ? ' :: ' + JSON.stringify(detail) : ''));
  };
  const page = await getPage(W, H);
  const view = async (name) => { await waitImages(page, 3500); const f = name + '-' + W + '.png'; await viewShot(page, f); shots.push(f); return f; };
  const full = async (name) => { await waitImages(page, 3500); const f = name + '-' + W + '-full.png'; const r = await fullShot(page, f); shots.push(f); return r; };
  const report = () => { try { fs.writeFileSync(REPORTS + 'report-' + P + '.json', JSON.stringify(findings, null, 2)); } catch (e) {} };
  /* 390 移动端布局断言：页面无横向滚动；可见元素不超出视口（横向滚动/裁剪容器内的元素除外）；关键 R3 组件在视口内且文本不溢出。 */
  const layoutCheck = async (label, opts) => {
    if (!mobile) return null;
    opts = opts || {};
    const la = await auditLayout(page, label);
    findings.layouts.push(la);
    let ok = (la.overflowCount || 0) === 0 && la.docW <= la.vw + 1;
    const notes = ['doc=' + la.docW + '/' + la.vw];
    const within = (arr) => arr.length > 0 && arr.every((c) => c.r <= la.vw + 1 && c.x >= -1 && c.w > 0);
    if (opts.diffCards) { const a = la.diffCards || []; const wrap = a.every((c) => c.sw <= c.cw + 2); ok = ok && a.length === 3 && within(a) && wrap; notes.push('diffCards=' + a.length + ' w=' + (a[0] ? a[0].w : 0) + ' wrap=' + wrap); }
    if (opts.matOpts) { const a = la.matOpts || []; const wrap = a.every((c) => c.sw <= c.cw + 2); ok = ok && a.length === 2 && within(a) && wrap; notes.push('matOpts=' + a.length + ' wrap=' + wrap); }
    if (opts.rates) { const a = la.rateRows || []; const wrap = a.every((c) => c.sw <= c.cw + 2); ok = ok && a.length === 16 && within(a) && wrap; notes.push('rateRows=' + a.length + ' maxR=' + (a.length ? Math.max(...a.map((c) => c.r)) : 0) + ' wrap=' + wrap); }
    if (opts.history) { const a = la.histRows || []; ok = ok && a.length >= 1 && within(a) && a.every((c) => c.sw <= c.cw + 2); notes.push('histRows=' + a.length + ' maxR=' + (a.length ? Math.max(...a.map((c) => c.r)) : 0)); }
    if (opts.judge) { const a = la.judgeOpts || []; ok = ok && a.length === expectedSpecs && within(a) && a.every((c) => c.w >= 100); notes.push('judgeOpts=' + a.length + ' minW=' + (a.length ? Math.min(...a.map((c) => c.w)) : 0)); }
    if (opts.specOpts) { const a = la.specOpts || []; ok = ok && a.length === opts.specOpts && within(a); notes.push('specOpts=' + a.length + ' minW=' + (a.length ? Math.min(...a.map((c) => c.w)) : 0)); }
    if (opts.numItems) { const a = la.numItems || []; ok = ok && a.length === opts.numItems && within(a) && a.every((c) => c.w >= 80); notes.push('numItems=' + a.length + ' minW=' + (a.length ? Math.min(...a.map((c) => c.w)) : 0)); }
    if (opts.labels) { const a = la.labelCards || []; const wrap = a.every((c) => c.sw <= c.cw + 2); ok = ok && a.length === opts.labels && within(a) && wrap; notes.push('labelCards=' + a.length + ' minW=' + (a.length ? Math.min(...a.map((c) => c.w)) : 0) + ' wrap=' + wrap); }
    if (opts.incidents) { const a = la.incidentCards || []; ok = ok && a.length >= opts.incidents && within(a); notes.push('incidentCards=' + a.length); }
    check('390 layout [' + label + ']: no horizontal overflow & text wraps (' + notes.join('; ') + ')', ok, { docW: la.docW, vw: la.vw, overflowCount: la.overflowCount, overflow: la.overflow.slice(0, 6), notes });
    return la;
  };

  try {
    // ---------- 0) login + landing ----------
    const where = await ensureAdminLogin(page);
    log('path after login:', where);
    await waitUi(page, () => document.querySelectorAll('#difficultyCards .diff-card').length >= 3, undefined, 20000);
    await waitUi(page, () => { const e = document.querySelector('#view-landing'); return e && !e.hidden; }, undefined, 12000);
    await sleep(850);

    // clean leftover Lobby/Playing so default-selection assertion is deterministic
    let ov = await getOverview(page);
    if (ov && ov.activeSessionId && (ov.activeSessionStatus === 'Lobby' || ov.activeSessionStatus === 'Playing')) {
      log('leftover active session -> abandon', ov.activeSessionId.slice(0, 8), ov.activeSessionStatus, ov.activeSessionDifficulty, ov.activeSessionMaterialMode);
      await call(page, 'POST', `/PackSort/api/sessions/${ov.activeSessionId}/abandon`, {});
      await sleep(450);
      await page.goto(BASE + '/PackSort');
      await waitUi(page, () => { const e = document.querySelector('#view-landing'); return e && !e.hidden && document.querySelectorAll('#difficultyCards .diff-card').length >= 3; }, undefined, 16000);
      await sleep(900);
    }
    const def = await page.evaluate(() => ({
      diff: (document.querySelector('#difficultyCards .diff-card.is-selected') || {}).getAttribute ? document.querySelector('#difficultyCards .diff-card.is-selected').getAttribute('data-diff') : null,
      mode: (document.querySelector('#materialModeOptions [data-material-mode].is-selected') || {}).getAttribute ? document.querySelector('#materialModeOptions [data-material-mode].is-selected').getAttribute('data-material-mode') : null,
      label: (document.querySelector('#btnStartLabel') || {}).innerText || null
    }));
    findings.defaultSelection = def;
    check('default landing selection = basic + digital', def.diff === 'basic' && def.mode === 'digital', def);

    // choose diff + material mode through real UI handlers
    await page.evaluate(({ diff, mode }) => {
      const m = document.querySelector('#materialModeOptions [data-material-mode="' + mode + '"]'); if (m) m.click();
      const d = document.querySelector('#difficultyCards .diff-card[data-diff="' + diff + '"]'); if (d) d.click();
    }, { diff, mode });
    await sleep(600);
    const sel = await page.evaluate(() => {
      const t = (s) => { const e = document.querySelector(s); return e ? e.innerText.replace(/\s+/g, ' ').trim() : null; };
      return { selected: [...document.querySelectorAll('#difficultyCards .diff-card.is-selected')].map((c) => c.getAttribute('data-diff')), mode: [...document.querySelectorAll('#materialModeOptions [data-material-mode].is-selected')].map((c) => c.getAttribute('data-material-mode')), label: t('#btnStartLabel'), note: t('#heroDiffNote'), summary: t('#difficultySummary'), vf: t('#vfSpecCodes') + ' / ' + t('#vfSpecCount'), hint: t('#materialModeHint') };
    });
    findings.landingSelection = sel;
    check('landing selection ' + diff + '+' + mode, sel.selected.join() === diff && sel.mode.join() === mode, { selected: sel.selected, mode: sel.mode, label: sel.label });
    check('landing start label/note/vf reflect ' + diff, sel.label && sel.label.indexOf(DIFF_CN[diff]) >= 0 && sel.note && sel.note.indexOf(mode === 'physical' ? '实体物料' : '数字物料') >= 0 && String(sel.vf).indexOf(expectedSpecs + ' 种包装规格') >= 0, sel);
    /* landing 审计：物料条码口径 = 排除首屏工牌上静态装饰条码（/PackSort/Barcode?text=AURORA-PACKER-PASS）后的 /PackSort/Barcode 资源。 */
    const landAudit = await audit(page);
    findings.audits.push({ at: 'landing:' + mode, ...landAudit });
    if (mode === 'physical') check('landing physical: zero material barcode img/url (decorative PACKER-PASS brand badge excluded, pass=' + landAudit.passBadgeImgs + '/' + landAudit.passBadgeUrls + ')', landAudit.barcodeImgs === 0 && landAudit.barcodeUrlInHtml === 0, { imgs: landAudit.barcodeImgs, urls: landAudit.barcodeUrlInHtml, pass: landAudit.passBadgeImgs + '/' + landAudit.passBadgeUrls, sheet: landAudit.orderSheetLinks });
    if (!mobile) { await page.evaluate(() => document.querySelector('#difficultySection').scrollIntoView({ block: 'start', behavior: 'instant' })); await sleep(420); await view(P + '-landing-select'); }
    await layoutCheck('landing', { diffCards: true, matOpts: true, rates: true });

    // ---------- 1) start -> lobby ----------
    await armCreateCapture(page);
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    await page.evaluate(() => document.querySelector('#btnStart').click());
    let created = null;
    for (let i = 0; i < 70; i++) { const arr = await page.evaluate(() => window.__r3create || []); if (arr.length) { created = arr[arr.length - 1]; break; } await sleep(160); }
    if (!created || !created.sessionId) throw new Error('session create capture failed');
    const sid = created.sessionId, key = created.scannerKey, room = created.roomCode;
    findings.session = { id: sid, room, difficulty: diff, materialMode: mode };
    log('session', sid.slice(0, 8), 'room', room, '| api state', created.state && (created.state.difficulty + '/' + created.state.materialMode + ' total=' + created.state.totalOrders));
    check('create uses selected difficulty+materialMode', created.state && created.state.difficulty === diff && created.state.materialMode === mode, { d: created.state && created.state.difficulty, m: created.state && created.state.materialMode });
    check('lobby state totalOrders = ' + expected, created.state && created.state.totalOrders === expected, created.state && created.state.totalOrders);
    await waitUi(page, () => { const e = document.querySelector('#view-lobby'); return e && !e.hidden; }, undefined, 9000);
    await sleep(800); await waitImages(page);
    const lobby = await readLobby(page); const la = await audit(page);
    findings.lobby = lobby; findings.audits.push({ at: 'lobby', ...la });
    log('lobby:', JSON.stringify({ banner: (lobby.banner || '').replace(/\s+/g, ' ').slice(0, 150), orders: lobby.orderCount2, rate: lobby.rateRange, materials: lobby.materials, sub: lobby.materialSub, qr: lobby.qr, sheet: lobby.orderSheet }));
    check('lobby difficulty badge', !!lobby.banner && lobby.banner.indexOf(DIFF_CN[diff]) >= 0 && lobby.banner.indexOf(DIFF_EN[diff]) >= 0, (lobby.banner || '').slice(0, 80));
    check('lobby orderCount2 = ' + expected, String(lobby.orderCount2).trim() === String(expected), lobby.orderCount2);
    check('lobby material-mode shown', !!lobby.banner && lobby.banner.indexOf(mode === 'physical' ? '实体物料' : '数字物料') >= 0, (lobby.banner || '').slice(0, 90));
    check('lobby AI dispatch note', /AI 调度/.test((lobby.banner || '') + ' ' + (lobby.flow || '')), (lobby.banner || '').slice(0, 140));
    if (mode === 'physical') {
      check('lobby physical: order-sheet button visible + href', !!lobby.orderSheet && lobby.orderSheet.hidden === false && /\/PackSort\/OrderSheet\//.test(lobby.orderSheet.href || ''), lobby.orderSheet);
    check('lobby physical: zero material barcode imgs/urls (decorative PACKER-PASS badge + OrderSheet links excluded)', la.barcodeImgs === 0 && la.barcodeUrlInHtml === 0 && la.orderSheetLinks >= 1, { imgs: la.barcodeImgs, urls: la.barcodeUrlInHtml, orderSheetLinks: la.orderSheetLinks, pass: la.passBadgeImgs + '/' + la.passBadgeUrls });
    } else {
      check('lobby digital: order-sheet button hidden', !!lobby.orderSheet && lobby.orderSheet.hidden === true, lobby.orderSheet);
    }
    await view(P + '-lobby');
    await layoutCheck('lobby', {});

    // ---------- 2) scanner join -> Playing ----------
    const jr = await call(page, 'POST', '/PackSort/api/scan/join', { roomCode: room, key });
    log('join ->', jr.status, jr.data && jr.data.ok);
    check('scanner join ok', jr.status === 200, jr.status);
    await waitUi(page, () => { const e = document.querySelector('#view-playing'); return e && !e.hidden; }, undefined, 10000);
    await sleep(1100);
    let st = await getState(page, sid);
    check('state Playing after join', st.status === 'Playing', { status: st.status });

    // ---------- 3) play all orders ----------
    const seenOrder = {}, seenSpec = {}, seenLabels = {}, seenNumeric = {}, capturedIncident = {}, doneOps = {}, seen = {};
    let actSeq = 0;
    let stBefore = st;

    const doScan = async (rawCode, note) => {
      const res = await call(page, 'POST', `/PackSort/api/sessions/${sid}/action`, { key, actionId: 'r3e2e-' + Date.now() + '-' + (++actSeq), type: 'scan', rawCode });
      const d = res.data || {};
      log('  scan ' + note + ' → ' + res.status + ' ' + (d.ok === true ? 'ok' : 'FAIL') + ' ' + (d.outcome || '') + ' ' + String(d.message || '').slice(0, 40));
      if (res.status !== 200 || d.ok !== true) throw new Error('scan failed: ' + JSON.stringify({ note, status: res.status, ok: d.ok, outcome: d.outcome, message: String(d.message || '').slice(0, 70) }));
      return d;
    };

    const captureIncident = async (inc, seq) => {
      const kind = inc.kind || inc.type || 'rush';
      const incSeq = inc.orderSeq || inc.seq || seq;
      const k = kind + '-' + incSeq;
      if (capturedIncident[k]) return;
      capturedIncident[k] = true;
      await waitImages(page);
      const ui = await readUi(page); const a = await audit(page);
      findings.audits.push({ at: 'incident:' + k, ...a });
      const rec = { kind, orderSeq: incSeq, title: inc.title, message: inc.message, bonus: inc.bonus, status: inc.status, extraLabelName: inc.extraLabelName || null, deadlineSeconds: inc.deadlineSeconds || null, uiCards: ui.incCards.map((c) => c.text), aiText: (ui.aiText || '').slice(0, 240), feed: ui.feed.slice(0, 4) };
      findings.incidents.push(rec);
      log('INCIDENT', kind, '@order#' + incSeq, JSON.stringify({ title: inc.title, bonus: inc.bonus, extra: inc.extraLabelName || null, dl: inc.deadlineSeconds || null || undefined }));
      check('incident ' + kind + '@order' + incSeq + ': UI card shown', ui.incCards.some((c) => c.kind === kind), ui.incCards.map((c) => c.kind));
      if (ui.incCards.some((c) => c.kind === kind)) {
        if (mobile) { await scrollTo(page, '#aiPanel', 'start', -68); await view(P + '-incident-' + kind + '-390'); }
        else { await scrollTo(page, '#aiPanel', 'start', -82); await view(P + '-incident-' + kind + '-' + incSeq + '-1440'); }
      }
      if (kind === 'rush') {
        const readT = () => page.evaluate(() => { const n = document.querySelector('#aiPanel .incident-timer .it-num'); return n ? n.textContent.trim() : null; });
        const t1 = await readT(); await sleep(1250); const t2 = await readT();
        rec.countdown = [t1, t2];
        check('incident rush: countdown ticks (' + t1 + ' → ' + t2 + ')', !!t1 && !!t2 && t1 !== '--:--' && t1 !== t2, rec.countdown);
      }
    };

    let iter = 0;
    while (iter++ < 360) {
      if (st.status !== 'Playing') break;
      stBefore = st;
      const o = st.orders.find((x) => x.id === st.activeOrderId);
      if (!o) { await sleep(350); st = await getState(page, sid); continue; }
      const seq = o.seq;
      const stage = o.stage;
      let rec = findings.orders.find((x) => x.seq === seq);
      if (!rec) { rec = { seq, sku: o.sku, name: o.name }; findings.orders.push(rec); }

      if (stage === 'awaiting_order') {
        if (!seenOrder[seq]) {
          await waitUi(page, (no) => { const w = document.querySelector('#workspace'); return w && w.innerText.indexOf(no) >= 0; }, o.orderNo, 9000);
          await sleep(650); await waitImages(page);
          if (st.activeIncident) await captureIncident(st.activeIncident, seq);
          const ui = await readUi(page); const a = await audit(page);
          findings.audits.push({ at: 'order' + seq + ':awaiting_order', ...a });
          Object.assign(rec, { orderNo: o.orderNo, pieceAmount: o.pieceAmount, numericKind: o.numericKind, numericFields: o.numericFields.length, labels: o.labels.slice(), extraLabels: o.extraLabels.slice(), spec: o.spec || '(hidden)', shiftDiff: ui.shift.diff, shiftAi: ui.shift.ai, shiftMode: ui.shift.mode, stats: ui.shift.stats, sheet: ui.sheet, physNotes: ui.physNotes, extraTags: ui.extraTags, feed: ui.feed.slice(0, 3), aiStandby: (ui.incStandby || '').slice(0, 100) });
          log('order#' + seq, o.name, '| sku', o.sku, '| ¥' + o.pieceAmount, '| numeric', o.numericKind, '(' + o.numericFields.length + ')', '| labels', o.labels.join(','), '| extras', o.extraLabels.join(','), '| spec', o.spec || '(hidden)');
          if (seq === 1) {
            check('playing topbar: difficulty badge shows ' + DIFF_CN[diff], !!ui.shift.diff && ui.shift.diff.indexOf(DIFF_CN[diff]) >= 0 && ui.shift.diff.indexOf(DIFF_EN[diff]) >= 0, ui.shift.diff);
            check('playing topbar: material mode badge shows ' + (mode === 'physical' ? '实体物料' : '数字物料'), !!ui.shift.mode && ui.shift.mode.indexOf(mode === 'physical' ? '实体物料' : '数字物料') >= 0, ui.shift.mode);
            check('playing topbar: AI dispatch badge = aiMode + ×aiIntensity', !!ui.shift.ai && /AI 调度/.test(ui.shift.ai) && ui.shift.ai.indexOf(st.aiMode) >= 0 && ui.shift.ai.indexOf('×') >= 0, { ui: ui.shift.ai, aiMode: st.aiMode, aiIntensity: st.aiIntensity });
            check('playing stats: 6 stats incl 事件奖励 (+¥0.00)', (ui.shift.stats || []).length === 6 && String(ui.shift.stats[4] || '').indexOf('+¥0.00') >= 0, ui.shift.stats);
            check('AI panel standby copy: “AI 调度待命中” + planned waves, never claims 实体物料 has no AI events', /AI 调度待命中/.test(ui.incStandby || '') && !/不触发|无 AI 突发/.test(ui.incStandby || '') && /计划/.test(ui.incStandby || '') && /(加急件|突发任务)/.test(ui.incStandby || ''), ui.incStandby);
            if (mode === 'physical') check('AI panel standby (physical): explicitly says physical material still triggers AI events', /实体物料同样会触发 AI 事件/.test(ui.incStandby || ''), ui.incStandby);
          }
          if (seq === 1 || (cfg.shotOrders || []).indexOf(seq) >= 0) {
            await scrollTop(page);
            await view(P + '-order' + seq + '-awaiting-order');
            const ui2 = await readUi(page);
            rec.orderCard = (ui2.cardTexts || []).slice(0, 2); rec.orderCardsN = ui2.orderCardsN; rec.ticket = (ui2.wsText || '').slice(0, 230); rec.physNotes = ui2.physNotes; rec.extraTags = ui2.extraTags; rec.toasts = ui2.toasts;
            if (seq === 1) check('order#1 card: blind mode shows neutral 待判箱 tag (no recommended spec chip)', diff === 'basic' ? true : (rec.orderCard || []).join(' ').indexOf('待判箱') >= 0, rec.orderCard);
            if (mobile) { await scrollTo(page, '#workspace .stage', 'start', -68); await view(P + '-order' + seq + '-ticket-390'); }
            if (mobile) await layoutCheck('order' + seq + ':awaiting_order', { incidents: st.activeIncident ? 1 : 0 });
            if (mode === 'physical') {
              check('order' + seq + ' physical awaiting_order: no barcode img/url in DOM', a.barcodeImgs === 0 && a.barcodeUrlInHtml === 0, { imgs: a.barcodeImgs, urls: a.barcodeUrlInHtml });
              check('order' + seq + ' physical awaiting_order: print CTA + physical notice', (ui2.physNotes || []).some((t) => /打印订单条码页|实体订单条码/.test(t)) || /打印订单条码页/.test(ui2.wsText || ''), ui2.physNotes);
            } else {
              check('order' + seq + ' digital awaiting_order: order barcode images present', a.barcodeImgs >= 2, { imgs: a.barcodeImgs });
            }
          }
          if ((o.extraLabels || []).length) check('order' + seq + ' bulletin: extra label marked 临时 on cards/ticket', (rec.extraTags || []).length > 0 || ((rec.orderCard || []).join(' ').indexOf('临时') >= 0), { extras: o.extraLabels, tags: rec.extraTags });
          seenOrder[seq] = true;
        }
        await doScan(o.rawCode || o.barcode, 'order#' + seq);
        await sleep(230);
        st = await getState(page, sid);
        continue;
      }

      if (stage === 'awaiting_spec') {
        const auto = diff !== 'basic';
        if (!seenSpec[seq]) {
          await waitUi(page, () => !!(document.querySelector('#view-playing .judge-grid') || document.querySelector('#view-playing .spec-options')), undefined, 5000);
          await sleep(650); await waitImages(page);
          const ui = await readUi(page); const a = await audit(page);
          findings.audits.push({ at: 'order' + seq + ':awaiting_spec', ...a });
          const recScan = (ui.wsText || '').replace(/不提供推荐箱型/g, '').replace(/无推荐箱型/g, '').replace(/无推荐/g, '');
          const srec = { seq, auto, recText: ui.recText, stageTitle: ui.stageTitle, stageEyebrow: ui.stageEyebrow, specOptions: ui.specInfo, judge: ui.judgeInfo, recWordCount: ((recScan.match(/系统推荐|推荐箱型|推荐 /g) || []).length), hasAutoWord: /自主判箱/.test(ui.wsText || ''), hasWaitBarcode: /等待扫描包装规格条码/.test(ui.wsText || ''), hasNoRecCopy: /本班次不提供推荐箱型/.test(ui.wsText || ''), wsBarcodes: ui.wsBarcodes, barcodeImgs: a.barcodeImgs, barcodeUrlInHtml: a.barcodeUrlInHtml, badImgs: a.badImgs, physNotes: ui.physNotes, barcodeCards: ui.barcodeCards, wsSnippet: (ui.wsText || '').slice(0, 260) };
          rec.specStage = srec;
          log('spec#' + seq, JSON.stringify({ auto, rec: srec.recText, opts: ui.specInfo ? ui.specInfo.n : null, judge: ui.judgeInfo ? ui.judgeInfo.n : null, bcs: a.barcodeImgs, wsBc: ui.wsBarcodes, bad: a.badImgs.length }));
          if (auto) {
            check('order' + seq + ' auto-judge: ' + expectedSpecs + ' box options from state.specs', !!ui.judgeInfo && ui.judgeInfo.n === expectedSpecs, ui.judgeInfo && ui.judgeInfo.n);
            check('order' + seq + ' auto-judge: no 系统推荐/推荐箱型 wording (negated 不提供推荐箱型 excluded)', srec.recWordCount === 0 && !/系统推荐|推荐箱型/.test(recScan), { recWordCount: srec.recWordCount });
            check('order' + seq + ' auto-judge: 自主判箱 + 不提供推荐 + 等待扫描包装规格条码', srec.hasAutoWord && srec.hasNoRecCopy && srec.hasWaitBarcode, { a: srec.hasAutoWord, n: srec.hasNoRecCopy, w: srec.hasWaitBarcode });
            check('order' + seq + ' auto-judge: workspace stage has NO spec barcode img/url (digital queue order barcodes excluded)', !!ui.wsBarcodes && ui.wsBarcodes.imgs === 0 && ui.wsBarcodes.urls === 0, { ws: ui.wsBarcodes, pageImgs: a.barcodeImgs });
          } else {
            check('order' + seq + ' basic rec: 8 box options rendered', !!ui.specInfo && ui.specInfo.n === 8, ui.specInfo && ui.specInfo.n);
            check('order' + seq + ' basic rec: recommendation + 推荐 box wording shown, no 自主判箱, scan-spec prompt present', /推荐/.test(ui.wsText || '') && !/自主判箱/.test(ui.wsText || '') && /扫描.*(包装规格条码|此条码)/.test(ui.wsText || ''), { rec: srec.recText });
            if (mode === 'digital') check('order' + seq + ' basic digital: spec barcode card shown', a.barcodeImgs >= 1, { imgs: a.barcodeImgs });
            if (mode === 'physical') check('order' + seq + ' basic physical: spec barcode hidden', a.barcodeImgs === 0 && a.barcodeUrlInHtml === 0, { imgs: a.barcodeImgs, urls: a.barcodeUrlInHtml });
          }
          if (mode === 'physical') check('order' + seq + ' physical spec: no barcode img/url', a.barcodeImgs === 0 && a.barcodeUrlInHtml === 0, { imgs: a.barcodeImgs, urls: a.barcodeUrlInHtml });
          check('order' + seq + ' spec: no broken images', (a.badImgs || []).length === 0, a.badImgs);
          if (mobile) {
            await scrollTo(page, '#workspace .stage', 'start', -68);
            await view(P + '-spec-' + (auto ? 'auto' : 'rec') + '-head-390');
            if (auto) { await scrollTo(page, '#workspace .judge-grid', 'start', -74); await view(P + '-spec-auto-grid-390'); }
            else { await scrollTo(page, '#view-playing .spec-options', 'center'); await view(P + '-spec-rec-options-390'); }
          } else {
            await scrollTo(page, '#workspace .stage', 'center');
            await view(P + '-spec-' + (auto ? 'auto' : 'rec') + '-1440');
          }
          if (mobile) await layoutCheck('order' + seq + ':awaiting_spec', auto ? { judge: true } : { specOpts: 8 });
          seenSpec[seq] = true;
        }
        let spec = null;
        if (!auto) spec = st.specs.find((s) => 'PSSPEC:' + s.code === o.requiredSpecBarcode) || st.specs.find((s) => s.code === o.spec);
        if (!spec) spec = chooseSpec(o, st.specs);
        const want = spec.code;
        rec.expectedSpec = want;
        rec.forcedPack = PACK_CODE[o.sku] || null;
        if (cfg.wrongSpecSeq === seq && !seen.wrongSpec) {
          seen.wrongSpec = true;
          const wrong = st.specs.find((s) => s.code !== want && (!o.requiredSpecBarcode || ('PSSPEC:' + s.code) !== o.requiredSpecBarcode));
          log('wrong-spec test: send', wrong.code, '(correct ' + want + ')');
          const wres = await call(page, 'POST', `/PackSort/api/sessions/${sid}/action`, { key, actionId: 'r3e2e-' + Date.now() + '-' + (++actSeq), type: 'scan', rawCode: 'PSSPEC:' + wrong.code });
          await sleep(500);
          const wst = await getState(page, sid);
          await sleep(450); await scrollTop(page); await sleep(300);
          const ui = await readUi(page); const a = await audit(page);
          const cur = wst.orders.find((x) => x.id === wst.activeOrderId) || {};
          const wrec = { picked: wrong.code, res: { status: wres.status, ok: wres.data && wres.data.ok, outcome: wres.data && wres.data.outcome }, penaltyCount: wst.penaltyCount, deducted: wst.deducted, eventBonus: wst.eventBonus, eventCount: wst.eventCount, stage: cur.stage, toasts: ui.toasts, feed: ui.feed.slice(0, 5), incidents: wst.incidents.map((i) => ({ kind: i.kind || i.type, seq: i.orderSeq, status: i.status })) };
          rec.wrongSpec = wrec;
          log('wrong-spec result:', JSON.stringify(wrec));
          check('order' + seq + ' wrong spec: penaltyCount+1 & deducted increased', wst.penaltyCount === stBefore.penaltyCount + 1 && wst.deducted > stBefore.deducted, { before: { p: stBefore.penaltyCount, d: stBefore.deducted }, after: { p: wst.penaltyCount, d: wst.deducted } });
          check('order' + seq + ' wrong spec: stays awaiting_spec (no auto advance)', cur.stage === 'awaiting_spec', cur.stage);
          check('order' + seq + ' wrong spec: deduction feedback toast visible', (ui.toasts || []).some((t) => /扣款|规格|错误/.test(t)) || (ui.feed || []).some((t) => /扣款|规格错误/.test(t)), { toasts: ui.toasts, feed: ui.feed.slice(0, 2) });
          check('order' + seq + ' wrong spec: no raw code leak', a.innerLeak.length === 0, a.innerLeak);
          await view(P + '-wrong-spec-' + W);
          st = wst;
          continue;
        }
        await doScan('PSSPEC:' + want, 'spec:' + want + (PACK_CODE[o.sku] ? '(forced)' : ''));
        await sleep(240);
        st = await getState(page, sid);
        continue;
      }

      if (stage === 'awaiting_labels') {
        if (!seenLabels[seq]) {
          await waitUi(page, () => !!document.querySelector('#view-playing .label-grid'), undefined, 5000);
          await sleep(700); await waitImages(page);
          const ui = await readUi(page); const a = await audit(page);
          findings.audits.push({ at: 'order' + seq + ':awaiting_labels', ...a });
          const defs = o.labelDefs || [];
          const lrec = { seq, stateLabels: o.labels.slice(), defs: defs.map((l) => l.id + ':' + l.tone + ':' + l.icon), extraLabels: o.extraLabels.slice(), uiLabels: (ui.labels || []).map((l) => l.txt.slice(0, 34) + (l.img ? ' [img]' : ' [no-img]')), grid: ui.gridInfo, barcodeImgs: a.barcodeImgs, barcodeUrlInHtml: a.barcodeUrlInHtml, badImgs: a.badImgs, physNotes: ui.physNotes, extraTags: ui.extraTags };
          rec.labelsStage = lrec;
          log('labels#' + seq, JSON.stringify({ n: defs.length, state: o.labels.join(','), extra: o.extraLabels.join(','), grid: ui.gridInfo, bcs: a.barcodeImgs, bad: a.badImgs.length }));
          check('order' + seq + ' labels: card count = state labelDefs (' + defs.length + ')', (ui.labels || []).length === defs.length, { ui: (ui.labels || []).length, defs: defs.length });
          check('order' + seq + ' labels: tones/icons from server, no broken images', (a.badImgs || []).length === 0, a.badImgs);
          if (mode === 'physical') {
            check('order' + seq + ' labels physical: no barcode img/url in DOM', a.barcodeImgs === 0 && a.barcodeUrlInHtml === 0, { imgs: a.barcodeImgs, urls: a.barcodeUrlInHtml });
            check('order' + seq + ' labels physical: cards show 实体标签 note, no img', (ui.labels || []).length > 0 && ui.labels.every((l) => !l.img), ui.labels.map((l) => l.img));
          } else {
            check('order' + seq + ' labels digital: every card has barcode img (no broken)', (ui.labels || []).length > 0 && ui.labels.every((l) => l.img) && a.barcodeImgs >= defs.length, { imgs: a.barcodeImgs, n: defs.length, bad: a.badImgs });
          }
          if ((o.extraLabels || []).length) check('order' + seq + ' extra label marked 临时 (label card + ticket)', ((ui.labels || []).some((l) => /临时/.test(l.txt))) || (ui.extraTags || []).length > 0, { extra: o.extraLabels, extraTags: ui.extraTags });
          if (seq === (cfg.labelShotSeq || 1) || defs.length >= 5) {
            if (mobile) { await scrollTo(page, '#workspace .stage', 'start', -68); await view(P + '-labels-' + defs.length + '-390'); }
            else { await scrollTo(page, '#view-playing .label-grid', 'center'); await view(P + '-labels-' + defs.length + '-1440'); }
          }
          if (defs.length >= 5) check('order' + seq + ' labels grid (' + defs.length + ' cards) visible & laid out', !!ui.gridInfo && ui.gridInfo.n === defs.length, ui.gridInfo);
          if (mobile) await layoutCheck('order' + seq + ':awaiting_labels', { labels: defs.length });
          seenLabels[seq] = true;
        }
        const accepted = o.acceptedLabels || [];
        const pending = (o.labelDefs || []).filter((l) => accepted.indexOf(l.id) < 0);
        if (!pending.length) { await sleep(300); st = await getState(page, sid); continue; }
        const lab = pending[0];
        const isExtra = (o.extraLabels || []).indexOf(lab.id) >= 0;
        await doScan(lab.rawCode, 'label:' + lab.id + ' (' + (o.labels.length - pending.length + 1) + '/' + o.labels.length + ')' + (isExtra ? '[临时]' : ''));
        await sleep(170);
        st = await getState(page, sid);
        continue;
      }

      if (stage === 'awaiting_numeric') {
        const fields = o.numericFields || [];
        if (!seenNumeric[seq]) {
          await waitUi(page, () => !!document.querySelector('#view-playing .stage-numeric-ro'), undefined, 5000);
          await sleep(700); await waitImages(page);
          const ui = await readUi(page); const a = await audit(page);
          findings.audits.push({ at: 'order' + seq + ':awaiting_numeric', ...a });
          const nrec = { seq, kind: o.numericKind, kindLabel: o.numericKindLabel, fields: fields.map((f) => ({ key: f.key, label: f.label, value: f.value })), digits: st.difficultyInfo && st.difficultyInfo.confirmDigits, uiItems: ui.numItems, uiKicker: ui.numKicker, uiCount: ui.numCount, hasReadonly: ui.hasReadonly, numForm: ui.numForm, numSubmit: ui.numSubmit, inputs: ui.inputs, numHead: (ui.numHead || '').slice(0, 150), numHero: (ui.numHero || '').slice(0, 190), numTips: ui.numTips, barcodeImgs: a.barcodeImgs, barcodeUrlInHtml: a.barcodeUrlInHtml, badImgs: a.badImgs };
          rec.numericStage = nrec;
          log('numeric#' + seq, JSON.stringify({ kind: o.numericKind, n: fields.length, digits: nrec.digits, ui: ui.numItems, numForm: ui.numForm, inputs: ui.inputs.length }));
          check('order' + seq + ' numeric: readonly panel only', ui.hasReadonly === true, { cls: ui.wsStageClass, form: ui.numForm, submit: ui.numSubmit });
          check('order' + seq + ' numeric: ZERO inputs / form / submit in playing view', ui.inputs.length === 0 && ui.numForm === false && ui.numSubmit === false, { inputs: ui.inputs });
          check('order' + seq + ' numeric: all ' + fields.length + ' requirement fields rendered with values', ui.numItems.length === fields.length && fields.every((f) => ui.numItems.indexOf(f.key + '=' + f.value) >= 0), { ui: ui.numItems, want: fields.map((f) => f.key + '=' + f.value) });
          const wst = ui.wsText || '';
          check('order' + seq + ' numeric: 扫码端完成数字确认 + 等待扫码端输入并确认', /请在扫码端完成数字确认/.test(wst) && /等待扫码端输入并确认/.test(wst), null);
          check('order' + seq + ' numeric: migration note + penalty hint', /已迁移到扫码端九宫格弹窗/.test(wst) && /显示端仅展示要求值/.test(wst) && /扫码端提交错误会触发扣款/.test(wst), null);
          if (diff === 'master') check('order' + seq + ' numeric: master 4 fields + 3-digit confirm code', fields.length === 4 && nrec.digits === 3, { n: fields.length, digits: nrec.digits });
          if (diff === 'advanced') check('order' + seq + ' numeric: advanced 3+ fields incl 2-digit confirm', fields.length >= 3 && nrec.digits === 2, { n: fields.length, digits: nrec.digits });
          if (mode === 'physical') check('order' + seq + ' numeric physical: no barcode img/url', a.barcodeImgs === 0 && a.barcodeUrlInHtml === 0, { imgs: a.barcodeImgs, urls: a.barcodeUrlInHtml });
          check('order' + seq + ' numeric: no broken images', (a.badImgs || []).length === 0, a.badImgs);
          if (mobile) { await scrollTo(page, '#workspace .stage', 'start', -68); await view(P + '-numeric-' + fields.length + 'fields-390'); }
          else {
            await scrollTo(page, '#workspace .stage', 'start', -76); await view(P + '-numeric-' + fields.length + 'fields-head-1440');
            await scrollTo(page, '#view-playing .num-ro-req', 'center'); await view(P + '-numeric-' + fields.length + 'fields-1440');
          }
          if (mobile) await layoutCheck('order' + seq + ':awaiting_numeric', { numItems: fields.length });
          seenNumeric[seq] = true;
        }
        if (cfg.wrongNumericSeq === seq && !seen.wrongNumeric) {
          seen.wrongNumeric = true;
          const pick = fields.find((f) => f.key !== 'qty') || fields[0];
          const vals = {}; fields.forEach((f) => { vals[f.key] = String(f.value); });
          const raw = String(pick.value); const last = raw[raw.length - 1]; let nd = String((Number(last) + 1) % 10);
          vals[pick.key] = raw.slice(0, -1) + nd;
          if (vals[pick.key] === String(pick.value)) vals[pick.key] = raw.slice(0, -1) + String((Number(last) + 2) % 10);
          log('wrong-numeric test: field', pick.key, 'expected shown', pick.value, '→ send', vals[pick.key]);
          const wres = await call(page, 'POST', `/PackSort/api/sessions/${sid}/action`, { key, actionId: 'r3e2e-' + Date.now() + '-' + (++actSeq), type: 'numeric', values: vals });
          await sleep(500);
          const wst = await getState(page, sid);
          await sleep(450); await scrollTop(page); await sleep(300);
          const ui = await readUi(page); const a = await audit(page);
          const cur = wst.orders.find((x) => x.id === wst.activeOrderId) || {};
          const wrec = { seq, pickedKey: pick.key, res: { status: wres.status, ok: wres.data && wres.data.ok, outcome: wres.data && wres.data.outcome }, penaltyCount: wst.penaltyCount, deducted: wst.deducted, eventBonus: wst.eventBonus, eventCount: wst.eventCount, stage: cur.stage, toasts: ui.toasts, feed: ui.feed.slice(0, 5), incidents: wst.incidents.map((i) => ({ kind: i.kind || i.type, seq: i.orderSeq, status: i.status })), wsHasAnswerReveal: /应为|正确答案|填成了/.test(ui.wsText || ''), feedHasAnswerReveal: ui.feed.some((t) => /应为|正确答案|填成了/.test(t)), innerLeak: a.innerLeak };
          rec.wrongNumeric = wrec;
          log('wrong-numeric result:', JSON.stringify({ res: wrec.res, penalty: wrec.penaltyCount, deducted: wrec.deducted, stage: wrec.stage, toasts: wrec.toasts.slice(0, 2), incidents: wrec.incidents }));
          check('order' + seq + ' wrong numeric: penaltyCount+1 & deducted increased', wst.penaltyCount === stBefore.penaltyCount + 1 && wst.deducted > stBefore.deducted, { before: { p: stBefore.penaltyCount, d: stBefore.deducted }, after: { p: wst.penaltyCount, d: wst.deducted } });
          check('order' + seq + ' wrong numeric: stays awaiting_numeric; correct answer NOT revealed in UI/feed', cur.stage === 'awaiting_numeric' && !wrec.wsHasAnswerReveal && !wrec.feedHasAnswerReveal, { stage: cur.stage, ws: wrec.wsHasAnswerReveal, feed: wrec.feedHasAnswerReveal });
          check('order' + seq + ' wrong numeric: safe deduction feedback shown', (ui.toasts || []).some((t) => /扣款|数字确认错误/.test(t)) || (ui.feed || []).some((t) => /数字确认错误/.test(t)), { toasts: ui.toasts, feed: ui.feed.slice(0, 2) });
          check('order' + seq + ' wrong numeric: readonly panel still has zero inputs', ui.inputs.length === 0 && ui.numForm === false, { inputs: ui.inputs });
          check('order' + seq + ' wrong numeric: no raw code leak', a.innerLeak.length === 0, a.innerLeak);
          await view(P + '-wrong-numeric-' + W);
          st = wst;
          continue;
        }
        const vals = {}; fields.forEach((f) => { vals[f.key] = String(f.value); });
        const nres = await call(page, 'POST', `/PackSort/api/sessions/${sid}/action`, { key, actionId: 'r3e2e-' + Date.now() + '-' + (++actSeq), type: 'numeric', values: vals });
        log('  numeric submit#' + seq + ' → ' + nres.status + ' ' + (nres.data && nres.data.ok === true ? 'ok' : 'FAIL') + ' ' + (nres.data && nres.data.outcome || ''));
        if (nres.status !== 200 || !nres.data || nres.data.ok !== true) throw new Error('numeric submit failed: ' + JSON.stringify({ status: nres.status, ok: nres.data && nres.data.ok, outcome: nres.data && nres.data.outcome }));
        await sleep(280);
        st = await getState(page, sid);
        continue;
      }

      // unexpected stage → refresh
      await sleep(350);
      st = await getState(page, sid);
    }

    log('loop ended: iter=' + iter + ' state=' + st.status + ' completed=' + st.completedOrders + '/' + st.totalOrders);
    check('all orders completed & state Finished', st.status === 'Finished' && st.completedOrders === expected, { status: st.status, done: st.completedOrders, total: st.totalOrders });

    // ---------- 4) finished ----------
    await waitUi(page, () => { const e = document.querySelector('#view-finished'); return e && !e.hidden; }, undefined, 10000);
    await sleep(1400); await waitImages(page);
    const fin = await readFinish(page); const fa = await audit(page);
    findings.audits.push({ at: 'finished', ...fa }); findings.finish = fin;
    log('FINISH badge=' + fin.badge + ' | sub=' + fin.sub);
    log('  money:', JSON.stringify(fin.money));
    log('  kpis:', JSON.stringify(fin.kpis));
    log('  meta:', fin.meta);
    log('  event ledger:', JSON.stringify(fin.ledger.filter((x) => /事件|AI/.test(x)).slice(0, 6)));
    check('finished: difficulty badge shows ' + DIFF_CN[diff] + ' · ' + DIFF_EN[diff], !!fin.badge && fin.badge.indexOf(DIFF_CN[diff]) >= 0 && fin.badge.indexOf(DIFF_EN[diff]) >= 0, fin.badge);
    check('finished: material mode in summary/payslip/meta', (fin.sub + ' ' + (fin.meta || '') + ' ' + (fin.payslipDiff || '')).indexOf(mode === 'physical' ? '实体物料' : '数字物料') >= 0, { sub: fin.sub, meta: fin.meta });
    const numOf = (s) => Number(String(s || '').replace(/[^\d.]/g, '')) || 0;
    check('finished: 事件奖励 row = state.eventBonus (' + Number(st.eventBonus).toFixed(2) + ')', numOf(fin.eventBonus) === Number(Number(st.eventBonus).toFixed(2)), { ui: fin.eventBonus, state: st.eventBonus });
    check('finished: 事件奖励 wave count = ' + st.eventCount, String(fin.eventCount || '').indexOf(String(st.eventCount)) >= 0, fin.eventCount);
    check('finished: 净收入 = state.net (' + Number(st.net).toFixed(2) + ')', Number(fin.net.replace(/[^\d.]/g, '')) === Number(Number(st.net).toFixed(2)), { ui: fin.net, state: st.net });
    check('finished: 事件奖励 KPI = state.eventBonus', numOf(fin.eventKpi) === Number(Number(st.eventBonus).toFixed(2)), { ui: fin.eventKpi, state: st.eventBonus });
    check('finished: no broken images', (fin.badImgs || []).length === 0, fin.badImgs);
    if (mode === 'physical') {
      check('finished physical: no barcode img/url in DOM', fa.barcodeImgs === 0 && fa.barcodeUrlInHtml === 0, { imgs: fa.barcodeImgs, urls: fa.barcodeUrlInHtml });
      const fo = fin.buttons.find((b) => b.id === '#btnFinishOrderSheet');
      check('finished physical: print order-sheet button visible + href', !!fo && fo.hidden === false && /\/PackSort\/OrderSheet\//.test(fo.href || ''), fo);
    } else {
      const fo = fin.buttons.find((b) => b.id === '#btnFinishOrderSheet');
      check('finished digital: print order-sheet button hidden', !!fo && fo.hidden === true, fo);
    }
    const finOrdEvents = fin.orders.filter((t) => /事件|奖励|AI/.test(t));
    check('finished record: order-level event bonus shown', finOrdEvents.length > 0 || st.eventBonus === 0, finOrdEvents.slice(0, 3));
    const bonusSum = st.events.filter((e) => e.type === 'event_bonus').reduce((a, e) => a + (Number(e.amount) || 0), 0);
    check('state: event_bonus events sum = state.eventBonus', Math.abs(bonusSum - Number(st.eventBonus)) < 0.005, { sum: bonusSum, eventBonus: st.eventBonus });
    const ledgerEventRows = fin.ledger.filter((t) => /AI 事件|事件奖励|事件未达成|加急|巡检|新规/.test(t));
    check('finished ledger: AI event bonus/fail entries present', st.events.filter((e) => e.type === 'event_bonus' || e.type === 'event_fail').length === 0 || ledgerEventRows.length > 0, ledgerEventRows.slice(0, 5));

    // incident accounting
    const awardedSum = (st.incidents || []).reduce((a, i) => a + (Number(i.awarded) || 0), 0);
    check('state: sum(incidents.awarded) = state.eventBonus (' + Number(st.eventBonus).toFixed(2) + ')', Math.abs(awardedSum - Number(st.eventBonus)) < 0.005, { awardedSum, eventBonus: st.eventBonus });
    check('state: incident count = eventCount = plannedIncidentCount', (st.incidents || []).length === st.eventCount && st.eventCount === st.plannedIncidentCount, { n: (st.incidents || []).length, ec: st.eventCount, planned: st.plannedIncidentCount });
    check('state: incidents cover kinds: ' + (cfg.expectKinds || []).join(','), !cfg.expectKinds || cfg.expectKinds.every((k) => (st.incidents || []).some((i) => (i.kind || i.type) === k)), (st.incidents || []).map((i) => (i.kind || i.type) + '@' + i.seq + ':' + i.status + ':+' + i.awarded));

    // incident expectations
    if (cfg.expectIncidents) {
      for (const ex of cfg.expectIncidents) {
        const inc = st.incidents.find((i) => (i.kind || i.type) === ex.kind && (i.orderSeq || i.seq) === ex.seq);
        /* 'any'：rush 由服务端按真实耗时判定；390 端机器人每单要截图/滚动/审计，45s 限时内可能超时，只要求结果自洽（成功=有奖励；失败=0 奖励且有 resultMessage），并继续由 ledger/eventBonus 动态断言校验展示。 */
        const consistent = inc && (ex.status !== 'any' || (inc.status === 'failed' ? Number(inc.awarded) === 0 && !!inc.resultMessage : Number(inc.awarded) > 0));
        const ok = !!inc && (ex.status === 'any' ? inc.status === 'success' || inc.status === 'failed' : inc.status === ex.status) && !!consistent;
        check('incident ' + ex.kind + '@order' + ex.seq + ' → ' + (ex.status === 'any' ? 'resolved by server timing (success|failed)' : ex.status), ok, inc ? { kind: inc.kind || inc.type, seq: inc.seq, status: inc.status, awarded: inc.awarded, bonus: inc.bonus, result: String(inc.resultMessage || '').slice(0, 80) } : 'missing');
      }
    }
    if (cfg.expectEventBonus !== undefined) {
      check('state.eventBonus = +¥' + Number(cfg.expectEventBonus).toFixed(2), Math.abs(Number(st.eventBonus) - cfg.expectEventBonus) < 0.005, st.eventBonus);
    }

    // ---------- 5) screenshots of finished ----------
    /* 清掉仍在自动消失倒计时中的 toast，避免 390 下多枚堆叠 toast 遮住结算头部（toast 默认 5s 自动消失，仅影响截图观感，不影响功能） */
    await page.evaluate(() => { document.querySelectorAll('#psToasts .ps-toast .t-close').forEach((b) => b.click()); });
    await sleep(280);
    await scrollTop(page);
    await view(P + '-finish-top');
    await full(P + '-finish');
    await layoutCheck('finished', {});

    // ---------- 6) after finish: home or playAgain/resume ----------
    const readLanding = () => page.evaluate(() => {
      const rows = [...document.querySelectorAll('#historyBody .hist-row, #historyBody > *')].slice(0, 6).map((e) => ({ text: e.innerText.replace(/\s+/g, ' ').trim().slice(0, 240), cls: String(e.className).slice(0, 70) }));
      const slot = document.querySelector('#resumeSlot');
      const rcard = slot ? slot.querySelector('.resume-card') : null;
      return { rows, count: (document.querySelector('#historyCount') || {}).innerText || null, resumeHasCard: !!rcard, resumeHidden: slot ? slot.hidden : null, resumeDisplay: slot ? getComputedStyle(slot).display : null, resumeText: slot ? slot.innerText.replace(/\s+/g, ' ').trim().slice(0, 240) : null, heroEventBonus: (document.querySelector('#heroEventBonus') || {}).innerText || null, heroEventSub: (document.querySelector('#heroEventSub') || {}).innerText || null, sheetLinks: [...document.querySelectorAll('#historyBody a')].filter((a) => a.getClientRects().length).length };
    });
    const checkHistory = async (tag) => {
      const hist = await readLanding();
      findings.history = hist;
      log(tag + ' history rows:', JSON.stringify(hist.rows.slice(0, 3).map((r) => r.text.slice(0, 150))));
      const r0 = hist.rows[0] ? hist.rows[0].text : '';
      check(tag + ': history first row shows ' + DIFF_CN[diff], r0.indexOf(DIFF_CN[diff]) >= 0, r0.slice(0, 100));
      check(tag + ': history first row shows ' + (mode === 'physical' ? '实体物料' : '数字物料'), r0.indexOf(mode === 'physical' ? '实体物料' : '数字物料') >= 0, r0.slice(0, 100));
      check(tag + ': history first row shows event bonus +¥' + Number(st.eventBonus).toFixed(2) + ' & 事件', r0.indexOf('事件奖励 +¥' + Number(st.eventBonus).toFixed(2)) >= 0 && r0.indexOf('（' + st.eventCount + ' 波）') >= 0, r0.slice(0, 200));
      return hist;
    };
    const after = cfg.afterFinish || 'playAgain';
    if (after === 'home') {
      await page.evaluate(() => document.querySelector('#btnFinishHome').click());
      await waitUi(page, () => { const e = document.querySelector('#view-landing'); return e && !e.hidden && document.querySelectorAll('#difficultyCards .diff-card').length >= 3; }, undefined, 12000);
      await sleep(1300); await waitImages(page);
      const hist = await checkHistory('after btnFinishHome');
      check('after btnFinishHome: no resume card (session Finished)', hist.resumeHasCard === false, { hasCard: hist.resumeHasCard });
      check('after btnFinishHome: hero 累计事件奖励 includes +¥' + Number(st.eventBonus).toFixed(2), String(hist.heroEventBonus || '').replace(/[^\d.]/g, '') !== '' && Number(String(hist.heroEventBonus).replace(/[^\d.]/g, '')) >= Number(st.eventBonus), { hero: hist.heroEventBonus, state: st.eventBonus });
      if (mobile) { await scrollTo(page, '#historyBody', 'start', -140); await sleep(350); await view(P + '-landing-history-390'); }
      else { await scrollTo(page, '#historyBody', 'center'); await sleep(350); await view(P + '-landing-history-1440'); }
      await layoutCheck('landing-history', { diffCards: true, matOpts: true, rates: true, history: true });
      await scrollTop(page);
      await view(P + '-landing-after-' + W);
    } else {
      // playAgain → new Lobby (same diff+mode) → reload → resume card → resume → same diff/mode → abandon → landing history
      await armCreateCapture(page);
      await page.evaluate(() => document.querySelector('#btnPlayAgain').click());
      let created2 = null;
      for (let i = 0; i < 70; i++) { const arr = await page.evaluate(() => window.__r3create || []); if (arr.length) { created2 = arr[arr.length - 1]; break; } await sleep(160); }
      if (!created2 || !created2.sessionId) throw new Error('playAgain create capture failed');
      const sid2 = created2.sessionId;
      await waitUi(page, () => { const e = document.querySelector('#view-lobby'); return e && !e.hidden; }, undefined, 9000);
      await sleep(800); await waitImages(page);
      const st2 = await getState(page, sid2); const lobby2 = await readLobby(page);
      findings.playAgain = { sid: sid2, difficulty: st2.difficulty, materialMode: st2.materialMode, totalOrders: st2.totalOrders, status: st2.status, banner: (lobby2.banner || '').slice(0, 160), orderCount2: lobby2.orderCount2 };
      log('PLAY AGAIN →', JSON.stringify(findings.playAgain));
      check('playAgain keeps difficulty + materialMode', st2.difficulty === diff && st2.materialMode === mode, { d: st2.difficulty, m: st2.materialMode });
      check('playAgain keeps totalOrders = ' + expected, st2.totalOrders === expected, st2.totalOrders);
      check('playAgain lobby shows same diff + material mode', (lobby2.banner || '').indexOf(DIFF_CN[diff]) >= 0 && (lobby2.banner || '').indexOf(mode === 'physical' ? '实体物料' : '数字物料') >= 0, (lobby2.banner || '').slice(0, 100));
      await view(P + '-playagain-lobby');

      await page.goto(BASE + '/PackSort');
      await waitUi(page, () => { const e = document.querySelector('#view-landing'); return e && !e.hidden && document.querySelectorAll('#difficultyCards .diff-card').length >= 3; }, undefined, 16000);
      await sleep(1100); await waitImages(page);
      const pre = await readLanding();
      findings.resumeCard = { hidden: pre.resumeHidden, display: pre.resumeDisplay, text: pre.resumeText };
      log('resume card:', JSON.stringify(findings.resumeCard));
      check('resume card visible with diff+mode', pre.resumeHasCard === true && (pre.resumeText || '').indexOf(DIFF_CN[diff]) >= 0 && (pre.resumeText || '').indexOf(mode === 'physical' ? '实体物料' : '数字物料') >= 0, pre.resumeText);
      await page.evaluate(() => { const b = document.querySelector('#resumeSlot [data-resume]'); if (b) b.click(); });
      await waitUi(page, () => { const e = document.querySelector('#view-lobby'); return e && !e.hidden; }, undefined, 9000);
      await sleep(850); await waitImages(page);
      const lobby3 = await readLobby(page); const st3 = await getState(page, sid2);
      findings.resumed = { view: lobby3.view, banner: (lobby3.banner || '').slice(0, 160), difficulty: st3.difficulty, materialMode: st3.materialMode, totalOrders: st3.totalOrders, status: st3.status };
      log('RESUMED →', JSON.stringify(findings.resumed));
      check('resume restores same difficulty + materialMode + Lobby', st3.difficulty === diff && st3.materialMode === mode && st3.status === 'Lobby' && (lobby3.banner || '').indexOf(mode === 'physical' ? '实体物料' : '数字物料') >= 0, findings.resumed);
      await view(P + '-resumed-lobby');
      const ar = await call(page, 'POST', `/PackSort/api/sessions/${sid2}/abandon`, {});
      log('abandon playAgain session ->', ar.status);
      await sleep(400);
      await page.goto(BASE + '/PackSort');
      await waitUi(page, () => { const e = document.querySelector('#view-landing'); return e && !e.hidden && document.querySelectorAll('#difficultyCards .diff-card').length >= 3; }, undefined, 16000);
      await sleep(1200); await waitImages(page);
      const hist = await checkHistory('after abandon→landing');
      check('after abandon: no resume card', hist.resumeHasCard === false, { hasCard: hist.resumeHasCard });
      check('after abandon: hero 累计事件奖励 includes +¥' + Number(st.eventBonus).toFixed(2), String(hist.heroEventBonus || '').replace(/[^\d.]/g, '') !== '' && Number(String(hist.heroEventBonus).replace(/[^\d.]/g, '')) >= Number(st.eventBonus), { hero: hist.heroEventBonus, state: st.eventBonus });
      if (mobile) { await scrollTo(page, '#historyBody', 'start', -140); await sleep(350); await view(P + '-landing-history-390'); }
      else { await scrollTo(page, '#historyBody', 'center'); await sleep(350); await view(P + '-landing-history-1440'); }
      await layoutCheck('landing-history', { diffCards: true, matOpts: true, rates: true, history: true });
      await scrollTop(page);
      await view(P + '-landing-after-' + W);
    }

    // ---------- 7) global leak / physical audits ----------
    const innerLeaks = findings.audits.filter((a) => a.innerLeak && a.innerLeak.length);
    check('NO raw code plaintext in innerText across all audited stages', innerLeaks.length === 0, innerLeaks.map((a) => ({ at: a.at, leak: a.innerLeak })));
    if (mode === 'physical') {
      const badPhys = findings.audits.filter((a) => a.barcodeImgs > 0 || a.barcodeUrlInHtml > 0);
      const passSeen = findings.audits.filter((a) => (a.passBadgeImgs || 0) > 0 || (a.passBadgeUrls || 0) > 0).length;
      check('physical mode: zero material barcode imgs/URLs across all ' + findings.audits.length + ' audited stages (decorative PACKER-PASS brand badge excluded in ' + passSeen + ' audits; OrderSheet print links excluded)', badPhys.length === 0, badPhys.map((a) => ({ at: a.at, imgs: a.barcodeImgs, urls: a.barcodeUrlInHtml })));
    }
    const bads = findings.audits.filter((a) => a.badImgs && a.badImgs.length);
    check('no broken images across all audited stages', bads.length === 0, bads.map((a) => ({ at: a.at, bad: a.badImgs.slice(0, 3) })));
    findings.htmlLeaks = findings.audits.filter((a) => a.htmlLeak && a.htmlLeak.length).map((a) => ({ at: a.at, leak: a.htmlLeak }));

    const fails = findings.checks.filter((c) => !c.ok);
    log('RESULT ' + P + ': ' + (findings.checks.length - fails.length) + '/' + findings.checks.length + ' passed' + (fails.length ? ' | FAILED: ' + fails.map((f) => f.name).join(' ; ') : ''));
    findings.summary = { total: findings.checks.length, passed: findings.checks.length - fails.length, failed: fails.length, fails: fails.map((f) => f.name) };
    report();
    return findings;
  } catch (e) {
    log('ERROR:', e && e.message ? e.message : String(e));
    findings.error = String((e && e.stack) || e);
    report();
    throw e;
  }
}
