/* ==========================================================================
   AURORA PACKFLOW — 显示端控制台
   扫码端（Scan） ⇄ SignalR ⇄ 显示端（本文件）
   ========================================================================== */
(function () {
  'use strict';

  var INIT = window.PACKSORT_INIT || {};
  var PS = window.PS;
  if (!PS) { return; }

  var $ = PS.$;
  var $$ = PS.$$;
  var esc = PS.esc;
  var money = PS.money;

  /* ---------- 静态目录（兜底；优先使用服务端下发的 state.specs / allLabels / overview.difficulties） ---------- */
  var SPEC_ORDER = ['XS', 'S', 'BAG', 'M', 'DOC', 'L', 'XL', 'XXL', 'CRATE', 'MEGA'];

  var FALLBACK_SPECS = [
    { code: 'XS', name: '迷你号', nameEn: 'MINI', dimText: '16 × 14 × 9 cm', dimsCm: [16, 14, 9], maxWeightKg: 0.8, material: '三层瓦楞', tone: 'pink', tagline: '随身小件 · 轻巧防护' },
    { code: 'S', name: '小号', nameEn: 'SMALL', dimText: '22 × 16 × 10 cm', dimsCm: [22, 16, 10], maxWeightKg: 1.5, material: '三层瓦楞', tone: 'mint', tagline: '轻巧小件 · 标准防护' },
    { code: 'BAG', name: '软包', nameEn: 'MAILER', dimText: '35 × 28 × 6 cm', dimsCm: [35, 28, 6], maxWeightKg: 1.2, material: '共挤气泡膜', tone: 'cyan', tagline: '软包小件 · 轻便防潮' },
    { code: 'M', name: '中号', nameEn: 'MEDIUM', dimText: '30 × 20 × 15 cm', dimsCm: [30, 20, 15], maxWeightKg: 4, material: '三层瓦楞', tone: 'amber', tagline: '日常主力 · 通用箱型' },
    { code: 'DOC', name: '文件封', nameEn: 'DOCUMENT MAILER', dimText: '40 × 30 × 4 cm', dimsCm: [40, 30, 4], maxWeightKg: 1, material: '牛皮纸气泡信封', tone: 'amber', tagline: '文件证照 · 防折防潮' },
    { code: 'L', name: '大号', nameEn: 'LARGE', dimText: '40 × 30 × 20 cm', dimsCm: [40, 30, 20], maxWeightKg: 8, material: '五层加强瓦楞', tone: 'blue', tagline: '大件稳固 · 加强承重' },
    { code: 'XL', name: '加大号', nameEn: 'EXTRA LARGE', dimText: '60 × 40 × 30 cm', dimsCm: [60, 40, 30], maxWeightKg: 15, material: '五层加强瓦楞 + 护角', tone: 'violet', tagline: '超大重货 · 护角加固' },
    { code: 'XXL', name: '超大号', nameEn: 'JUMBO', dimText: '80 × 60 × 50 cm', dimsCm: [80, 60, 50], maxWeightKg: 25, material: '五层加强瓦楞 + 护角 + 打包带', tone: 'gold', tagline: '巨件重货 · 全面加固' },
    { code: 'CRATE', name: '加固木箱', nameEn: 'WOODEN CRATE', dimText: '70 × 50 × 40 cm', dimsCm: [70, 50, 40], maxWeightKg: 32, material: '实木框架 + 防震内衬 + 钢带', tone: 'gold', tagline: '精密重货 · 木箱加固' },
    { code: 'MEGA', name: '巨无霸托盘箱', nameEn: 'MEGA PALLET', dimText: '100 × 80 × 70 cm', dimsCm: [100, 80, 70], maxWeightKg: 40, material: '蜂窝板 + 托盘 + 缠绕膜', tone: 'red', tagline: '巨件重货 · 托盘加固' }
  ];

  var FALLBACK_SETTINGS = {
    pieceRateXS: 4, pieceRateS: 5, pieceRateBAG: 4.5, pieceRateM: 6, pieceRateDOC: 5.5,
    pieceRateL: 7.5, pieceRateXL: 9, pieceRateXXL: 12, pieceRateCRATE: 14, pieceRateMEGA: 16,
    penaltyWrongCode: 1, penaltyWrongSpec: 2, penaltyWrongLabel: 1.5, penaltyWrongOrder: 2, penaltyWrongQty: 1,
    ordersPerRound: 6
  };

  /* 难度兜底：与 GET /PackSort/api/overview 的 difficulties[] 对齐；服务端缺字段时用这里的值补齐。 */
  var DIFF_ORDER = ['basic', 'advanced', 'master'];
  var DIFF_ICONS = { basic: 'bi-compass', advanced: 'bi-lightning-charge-fill', master: 'bi-mortarboard-fill' };
  var DIFF_SPEC_CODES = {
    basic: ['XS', 'S', 'M', 'L', 'XL', 'XXL'],
    advanced: ['XS', 'S', 'BAG', 'M', 'L', 'XL', 'XXL', 'MEGA'],
    master: ['XS', 'S', 'BAG', 'M', 'DOC', 'L', 'XL', 'XXL', 'CRATE', 'MEGA']
  };
  var SPEC_TIER = { XS: 'basic', S: 'basic', M: 'basic', L: 'basic', XL: 'basic', XXL: 'basic', BAG: 'advanced', MEGA: 'advanced', DOC: 'master', CRATE: 'master' };
  var TIER_RANK = { basic: 0, advanced: 1, master: 2 };
  var TIER_NAME = { basic: '基础班', advanced: '进阶班', master: '大师班' };
  var FALLBACK_DIFFS = [
    {
      code: 'basic', name: '基础班', nameEn: 'FOUNDATION', tagline: '入门带教 · 系统推荐箱型',
      description: '系统会标出推荐箱型与理由；先把接单、判箱、贴标、数字确认的完整链路走顺。',
      tone: 'mint', orderOffset: 0, specCount: 6, labelCount: 8, itemCount: 10,
      showRecommendation: true, penaltyMultiplier: 1, confirmDigits: 2, extraNumericFields: 0,
      unlocked: true, completed: false, unlockHint: ''
    },
    {
      code: 'advanced', name: '进阶班', nameEn: 'ADVANCED', tagline: '自主判箱 · 更多物料',
      description: '推荐箱型下线，需要自己按尺寸与限重判箱；新增软包与巨无霸箱型、四类新标签，数字项也更多。',
      tone: 'amber', orderOffset: 2, specCount: 8, labelCount: 12, itemCount: 14,
      showRecommendation: false, penaltyMultiplier: 1.25, confirmDigits: 2, extraNumericFields: 1,
      unlocked: false, completed: false, unlockHint: '完成基础班任意一局后解锁'
    },
    {
      code: 'master', name: '大师班', nameEn: 'MASTER', tagline: '盲判多码 · 长串确认',
      description: '在自主判箱之上再加文件封与加固木箱，最多四项数字、更长确认码，一局十单，每一步都要稳。',
      tone: 'violet', orderOffset: 4, specCount: 10, labelCount: 16, itemCount: 18,
      showRecommendation: false, penaltyMultiplier: 1.5, confirmDigits: 3, extraNumericFields: 2,
      unlocked: false, completed: false, unlockHint: '完成进阶班任意一局后解锁'
    }
  ];

  var GRADE_META = {
    S: { label: '零失误传奇', desc: '零失误通关，节奏与判断无可挑剔——这是属于你的传奇班次。', stars: 5 },
    A: { label: '沉稳熟练', desc: '节奏稳定、校验精准，是一名值得信赖的包装员。', stars: 4 },
    B: { label: '渐入佳境', desc: '流程已经跑通；再细心一点，下一次就能拿到 A。', stars: 3 },
    C: { label: '还需磨练', desc: '别急，留意扫描对象与数字确认，下一班一定能更稳。', stars: 2 }
  };

  var STAGE_INDEX = { awaiting_order: 0, awaiting_spec: 1, awaiting_labels: 2, awaiting_numeric: 3 };
  var STAGE_STATUS = { awaiting_order: '待扫码', awaiting_spec: '待判箱', awaiting_labels: '待贴标', awaiting_numeric: '待数字确认' };
  var STAGE_EYEBROW = {
    awaiting_order: '扫码接单',
    awaiting_spec: '判定箱型',
    awaiting_labels: '核对标签',
    awaiting_numeric: '扫码端数字确认'
  };
  var STAGE_HINT = {
    awaiting_order: 'SCAN TO ACCEPT',
    awaiting_spec: 'SCAN SPEC',
    awaiting_labels: 'SCAN LABELS',
    awaiting_numeric: 'CONFIRM ON SCANNER'
  };
  var STEP_LABELS = ['扫码接单', '判定箱型', '贴标', '数字确认'];
  var STEP_LABELS_AUTO = ['扫码接单', '自主判箱', '贴标', '扫码端确认'];

  var DEDUCT_META = {
    wrong_order: { title: '扫错订单 · 扣款', message: '扫到了不是当前工位的订单，请核对订单号后重扫。' },
    wrong_spec: { title: '包装规格错误 · 扣款', message: '所选箱型与物品尺寸、重量不匹配，请重新判箱。' },
    wrong_label: { title: '标签错误 · 扣款', message: '该标签不适用于本单物品，请核对标签要求。' },
    wrong_qty: { title: '数字确认错误 · 扣款', message: '提交的数字与订单要求不一致，请核对后重试。' },
    wrong_code: { title: '扫错条码 · 扣款', message: '条码不属于当前步骤所需的物料，请按提示顺序重试。' }
  };

  /* ---------- 运行态 ---------- */
  var state = null;
  var overview = null;
  var activeView = 'loading';
  var sessionId = '';
  var connection = null;
  var lastRevision = 0;
  var lastEventSeq = 0;
  var clockBase = null;
  var clockTimer = 0;
  var pollTimer = 0;
  var fbTimer = 0;
  var fbNode = null;
  var workspaceSig = '';
  var workspaceOrderId = '';
  var feedInitialized = false;
  var feedSeen = {};
  var busyCreate = false;
  var demoOpen = false;
  var demoPreparing = false;
  var finishing = false;
  var selectedDifficulty = 'basic';
  var qrShownFor = '';
  var qrLoading = false;
  var hub = null;
  var hubConnected = false;
  var hubStarting = false;
  var hubJoinedFor = '';

  /* ---------- 小工具 ---------- */
  function byId(id) { return document.getElementById(id); }

  function setText(id, text) {
    var el = typeof id === 'string' ? byId(id) : id;
    if (el) { el.textContent = text; }
  }

  function pad2(n) { n = Number(n) || 0; return n < 10 ? '0' + n : String(n); }

  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

  function safeText(text) {
    return String(text == null ? '' : text)
      .replace(/\b(?:PSORD|PSSPEC|PSLABEL|PSNUM):[A-Za-z0-9_\-]+/g, '条码')
      .replace(/PSORD|PSSPEC|PSLABEL|PSNUM/g, '条码');
  }

  function makeActionId(prefix) {
    var rnd = Math.random().toString(36).slice(2, 10);
    return (prefix || 'act') + '-' + Date.now().toString(36) + '-' + rnd;
  }

  function rateFor(code, settings) {
    var s = settings || (state && state.settings) || FALLBACK_SETTINGS;
    var key = 'pieceRate' + code;
    var v = s[key];
    if (typeof v === 'number' && isFinite(v)) { return v; }
    if (FALLBACK_SETTINGS[key] != null) { return FALLBACK_SETTINGS[key]; }
    return 0;
  }

  function penaltyFor(key) {
    var s = (state && state.settings) || FALLBACK_SETTINGS;
    var v = s[key];
    return (typeof v === 'number' && isFinite(v)) ? v : (FALLBACK_SETTINGS[key] || 0);
  }

  function specsList() {
    var arr = (state && state.specs && state.specs.length) ? state.specs : FALLBACK_SPECS;
    return arr.slice().sort(function (a, b) {
      var ia = SPEC_ORDER.indexOf(a.code), ib = SPEC_ORDER.indexOf(b.code);
      if (ia < 0) { ia = 99; }
      if (ib < 0) { ib = 99; }
      return ia - ib;
    });
  }

  function specMetaFor(code) {
    var arr = specsList().concat(FALLBACK_SPECS);
    var found = arr.filter(function (s) { return s.code === code; })[0];
    return found || FALLBACK_SPECS[3];
  }

  function allLabels() {
    if (state && state.allLabels && state.allLabels.length) { return state.allLabels; }
    return [];
  }

  function labelsOf(order) {
    if (!order) { return []; }
    if (order.labelDefs && order.labelDefs.length) { return order.labelDefs; }
    var ids = order.labels || [];
    var all = allLabels();
    return ids.map(function (id) {
      return all.filter(function (l) { return l.id === id; })[0] || { id: id, name: id, nameEn: '', icon: 'bi-tag', tone: 'amber', hint: '', barcodeUrl: '' };
    });
  }

  function numericFieldsOf(order) {
    return (order && order.numericFields) ? order.numericFields : [];
  }

  function activeOrderOf(s) {
    if (!s) { return null; }
    var list = s.orders || [];
    if (s.activeOrderId) {
      var found = list.filter(function (o) { return o.id === s.activeOrderId && o.status !== 'Completed'; })[0];
      if (found) { return found; }
    }
    return list.filter(function (o) { return o.status === 'Active'; })[0] || null;
  }

  function orderFromEvent(ev) {
    if (!ev || !state) { return null; }
    return (state.orders || []).filter(function (o) { return o.id === ev.orderId; })[0] || null;
  }

  function viewForStatus(status) {
    if (status === 'Lobby') { return 'lobby'; }
    if (status === 'Playing') { return 'playing'; }
    if (status === 'Finished') { return 'finished'; }
    return 'home';
  }

  function pctText(v) {
    var n = Number(v);
    if (!isFinite(n)) { return '—'; }
    return (Math.round(n * 10) / 10) + '%';
  }

  function computeGrade(s) {
    var wrong = Number(s && s.wrongScans) || 0;
    if (wrong === 0) { return 'S'; }
    var success = Number(s && s.successActions) || 0;
    var acc = (success + wrong) > 0 ? success / (success + wrong) : 1;
    if (acc >= 0.90) { return 'A'; }
    if (acc >= 0.75) { return 'B'; }
    return 'C';
  }

  /* ==========================================================================
     难度（基础班 / 进阶班 / 大师班）工具
     ========================================================================== */
  function normalizeDiffCode(code) {
    var c = String(code == null ? '' : code).trim().toLowerCase();
    return (c === 'advanced' || c === 'master' || c === 'basic') ? c : 'basic';
  }

  function round2(v) { return Math.round((Number(v) || 0) * 100) / 100; }

  function fmtMult(m) {
    var n = Number(m);
    if (!isFinite(n)) { n = 1; }
    return '×' + n.toFixed(2);
  }

  function fmtMultShort(m) {
    var n = Number(m);
    if (!isFinite(n)) { n = 1; }
    return '×' + (Math.round(n * 100) / 100).toString();
  }

  function difficultyList() {
    var fromServer = (overview && overview.difficulties && overview.difficulties.length) ? overview.difficulties : [];
    return DIFF_ORDER.map(function (code) {
      var fb = FALLBACK_DIFFS.filter(function (x) { return x.code === code; })[0] || FALLBACK_DIFFS[0];
      var sv = fromServer.filter(function (x) { return x && normalizeDiffCode(x.code) === code; })[0] || null;
      var d = {};
      Object.keys(fb).forEach(function (k) { d[k] = fb[k]; });
      if (sv) {
        Object.keys(sv).forEach(function (k) {
          if (sv[k] !== undefined && sv[k] !== null) { d[k] = sv[k]; }
        });
      }
      d.code = code;
      d.name = d.name || fb.name;
      d.nameEn = d.nameEn || fb.nameEn;
      d.tone = d.tone || fb.tone;
      d.unlocked = d.unlocked !== false;
      d.showRecommendation = d.showRecommendation !== false;
      d.penaltyMultiplier = (typeof d.penaltyMultiplier === 'number' && isFinite(d.penaltyMultiplier)) ? d.penaltyMultiplier : 1;
      d.confirmDigits = Number(d.confirmDigits) || 2;
      d.extraNumericFields = Number(d.extraNumericFields) || 0;
      d.orderOffset = Number(d.orderOffset) || 0;
      d.specCount = Number(d.specCount) || DIFF_SPEC_CODES[code].length;
      d.labelCount = Number(d.labelCount) || fb.labelCount;
      d.itemCount = Number(d.itemCount) || fb.itemCount;
      d.unlockHint = d.unlockHint || (d.unlocked ? '' : (code === 'advanced' ? '完成基础班任意一局后解锁' : '完成进阶班任意一局后解锁'));
      return d;
    });
  }

  function difficultyByCode(code) {
    var want = normalizeDiffCode(code);
    var list = difficultyList();
    return list.filter(function (d) { return d.code === want; })[0] || list[0];
  }

  function selectedDiff() { return difficultyByCode(selectedDifficulty); }

  /* 当前对局（state）的难度信息：优先 state.difficultyInfo，缺字段回退 overview / 静态兜底。 */
  function diffOfState(s) {
    var code = normalizeDiffCode(s && (s.difficulty || (s.difficultyInfo && s.difficultyInfo.code)));
    var d = difficultyByCode(code);
    var info = s && s.difficultyInfo;
    if (info) {
      ['name', 'nameEn', 'tagline', 'description', 'tone', 'showRecommendation', 'penaltyMultiplier', 'confirmDigits', 'extraNumericFields', 'orderOffset', 'orderCount', 'specCount', 'labelCount', 'itemCount', 'completed'].forEach(function (k) {
        if (info[k] !== undefined && info[k] !== null) { d[k] = info[k]; }
      });
    }
    d.code = code;
    d.showRecommendation = d.showRecommendation !== false;
    d.penaltyMultiplier = (typeof d.penaltyMultiplier === 'number' && isFinite(d.penaltyMultiplier)) ? d.penaltyMultiplier : 1;
    d.confirmDigits = Number(d.confirmDigits) || 2;
    return d;
  }

  function specCodesForDiff(d) {
    var code = (d && d.code) || 'basic';
    return (DIFF_SPEC_CODES[code] || DIFF_SPEC_CODES.basic).slice();
  }

  function orderCountForDiff(d, settings) {
    if (d && typeof d.orderCount === 'number' && isFinite(d.orderCount) && d.orderCount > 0) {
      return clamp(Math.round(d.orderCount), 4, 12);
    }
    var s = settings || (state && state.settings) || FALLBACK_SETTINGS;
    var base = Number(s.ordersPerRound) || 6;
    var off = d ? (Number(d.orderOffset) || 0) : 0;
    return clamp(base + off, 4, 12);
  }

  function penaltyWithMult(key, d) {
    var mult = (d && typeof d.penaltyMultiplier === 'number' && isFinite(d.penaltyMultiplier)) ? d.penaltyMultiplier : 1;
    return round2(penaltyFor(key) * mult);
  }

  function diffBadgeHtml(d, extraClass) {
    d = d || selectedDiff();
    return '<span class="diff-badge' + (extraClass ? ' ' + extraClass : '') + '" data-diff="' + esc(d.code) + '"><i class="bi ' + esc(DIFF_ICONS[d.code] || 'bi-stars') + '"></i> ' + esc(d.name + ' · ' + d.nameEn) + '</span>';
  }

  function diffModeText(d) {
    return (d && d.showRecommendation === false) ? '自主判箱，扫码确认' : '系统推荐，扫码确认';
  }

  function stepLabelsFor(d) {
    return (d && d.showRecommendation === false) ? STEP_LABELS_AUTO : STEP_LABELS;
  }

  function stageEyebrow(stage, d) {
    if (stage === 'awaiting_spec') { return (d && d.showRecommendation === false) ? '自主判箱' : '判定箱型'; }
    return STAGE_EYEBROW[stage] || '包装工位';
  }

  function stageHint(stage, d) {
    if (stage === 'awaiting_spec') { return (d && d.showRecommendation === false) ? 'JUDGE & SCAN SPEC' : 'SCAN SPEC'; }
    return STAGE_HINT[stage] || 'SCAN TO CONTINUE';
  }

  function countDigits(n) {
    var m = { 2: '两位', 3: '三位', 4: '四位' };
    return m[n] || (String(n) + ' 位');
  }

  /* 给条码图片 URL 追加版本号：若某一版服务端曾对某条码返回过错误并被浏览器缓存，
     刷新后也能拿到新版本，而不是在缓存有效期内一直显示破图。 */
  function barcodeImgUrl(url) {
    if (!url) { return ''; }
    return url + (url.indexOf('?') === -1 ? '?' : '&') + 'v=2';
  }

  /* ==========================================================================
     VIEW 切换 & 顶部
     ========================================================================== */
  var VIEW_IDS = {
    loading: 'view-loading',
    landing: 'view-landing',
    lobby: 'view-lobby',
    playing: 'view-playing',
    finished: 'view-finished'
  };

  function showView(name) {
    activeView = name;
    Object.keys(VIEW_IDS).forEach(function (key) {
      var el = byId(VIEW_IDS[key]);
      if (el) { el.hidden = key !== name; el.classList.toggle('hidden', key !== name); }
    });
    document.body.dataset.view = name;
    if (name !== 'playing') { stopClock(); }
    if (name === 'landing' || name === 'playing' || name === 'finished') {
      try { window.scrollTo(0, 0); } catch (e) { /* noop */ }
    }
    updateDemoMeta();
  }

  function syncSoundButton() {
    var btn = byId('soundToggle');
    if (!btn) { return; }
    var on = PS.sound.isEnabled();
    btn.classList.toggle('is-on', on);
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    btn.title = on ? '音效已开启' : '音效已关闭';
    var icon = btn.querySelector('i');
    if (icon) { icon.className = 'bi ' + (on ? 'bi-volume-up-fill' : 'bi-volume-mute-fill'); }
  }

  function setUrlSession(id) {
    try {
      var url = new URL(location.href);
      if (id) { url.searchParams.set('session', id); } else { url.searchParams.delete('session'); }
      history.replaceState(null, '', url.pathname + url.search + url.hash);
    } catch (e) { /* noop */ }
  }

  function updateDemoMeta() {
    var sub = byId('demoSub');
    if (!sub) { return; }
    var text = '扫码端同步预览';
    if (state && state.status === 'Playing') {
      text = state.scannerOnline ? '扫码端在线 · 实时同步' : '等待扫码端连接…';
    } else if (state && state.status === 'Lobby') {
      text = state.scannerOnline ? '扫码端已连接 · 即将开始' : '等待扫码端连接…';
    } else if (state && state.status === 'Finished') {
      text = '班次已结算';
    } else if (activeView === 'landing') {
      text = '点击后自动开局并载入扫码端';
    }
    sub.textContent = text;
  }

  function updateOnline() {
    var el = byId('onlineText');
    if (el) {
      var on = !!(state && state.scannerOnline);
      el.textContent = on ? '扫码端在线' : '扫码端离线 · 等待重连';
      el.classList.toggle('is-off', !on);
    }
    updateDemoMeta();
    if (activeView === 'lobby') { updateLobbyStatus(); }
  }

  /* ==========================================================================
     OVERVIEW / LANDING
     ========================================================================== */
  async function refreshOverview(showError) {
    try {
      var data = await PS.apiGet('/overview');
      overview = data || {};
      return overview;
    } catch (e) {
      if (e && e.status === 401) {
        location.href = '/Auth/Login?returnUrl=' + encodeURIComponent(location.pathname + location.search);
        return null;
      }
      if (showError) {
        PS.toast({ type: 'error', title: '战绩加载失败', message: '暂时无法读取你的班次数据，请稍后再试。' });
      }
      return null;
    }
  }

  function renderHistory(o) {
    var body = byId('historyBody');
    var count = byId('historyCount');
    var rounds = (o && o.recentRounds) || [];
    if (count) { count.textContent = rounds.length + ' 条'; }
    if (!body) { return; }
    if (!rounds.length) {
      body.innerHTML = '<div class="empty-history"><i class="bi bi-clock-history"></i><p>还没有班次记录。完成第一班包装，你的战绩会出现在这里。</p></div>';
      return;
    }
    body.innerHTML = rounds.slice(0, 8).map(function (r) {
      var grade = r.grade || '—';
      var when = r.finishedAtUtc ? PS.fmtDateTime(r.finishedAtUtc) : '—';
      var penalty = (r.penaltyCount || 0) > 0 ? ' · 扣款 ' + money(r.deducted || 0) : '';
      var d = difficultyByCode(r.difficulty);
      var dName = r.difficultyName || d.name;
      return '<div class="hist-row" data-diff="' + esc(d.code) + '">' +
        '<span class="hist-grade" data-grade="' + esc(grade) + '">' + esc(grade) + '</span>' +
        '<div class="hist-info"><b><span class="hist-diff diff-chip" data-diff="' + esc(d.code) + '">' + esc(dName) + '</span>' + esc(when) + '</b><small>完成 ' + (r.completedOrders || 0) + '/' + (r.totalOrders || 0) + ' 单 · ' + (r.penaltyCount || 0) + ' 次违规' + penalty + ' · ' + PS.fmtClock(r.durationSeconds || 0) + '</small></div>' +
        '<div class="hist-net">' + PS.signedMoney(Number(r.net) || 0) + '</div>' +
        '</div>';
    }).join('');
  }

  function diffRuleChips(d, s) {
    var count = orderCountForDiff(d, s);
    var chips = [
      { icon: 'bi-receipt', text: '每局 ' + count + ' 单' },
      { icon: 'bi-box-seam', text: '箱型 ' + d.specCount + ' 种' },
      { icon: 'bi-tags', text: '标签 ' + d.labelCount + ' 类' },
      { icon: d.showRecommendation ? 'bi-stars' : 'bi-compass', text: d.showRecommendation ? '系统推荐箱型' : '自主判箱 · 无推荐', hot: !d.showRecommendation },
      { icon: 'bi-shield-exclamation', text: '扣款 ' + fmtMult(d.penaltyMultiplier), hot: (Number(d.penaltyMultiplier) || 1) > 1 },
      { icon: 'bi-grid-3x3-gap', text: '确认码 ' + d.confirmDigits + ' 位' }
    ];
    if (d.extraNumericFields > 0) {
      chips.push({ icon: 'bi-123', text: '额外数字项 +' + d.extraNumericFields });
    }
    return chips.map(function (c) {
      return '<span class="diff-chip' + (c.hot ? ' is-hot' : '') + '"><i class="bi ' + esc(c.icon) + '"></i>' + esc(c.text) + '</span>';
    }).join('');
  }

  function diffCardHtml(d, s, isSelected) {
    var locked = d.unlocked === false;
    var stateFlags = '';
    if (d.completed) { stateFlags += '<span class="diff-flag is-done"><i class="bi bi-patch-check-fill"></i> 已通关</span>'; }
    if (locked) { stateFlags += '<span class="diff-flag is-lock"><i class="bi bi-lock-fill"></i> 未解锁</span>'; }
    else { stateFlags += '<span class="diff-flag is-open"><i class="bi bi-check-circle-fill"></i> 可挑战</span>'; }
    var foot;
    if (locked) {
      foot = '<i class="bi bi-lock-fill"></i><span>' + esc(d.unlockHint || '尚未解锁') + '</span>';
    } else if (isSelected) {
      foot = '<i class="bi bi-check-circle-fill"></i><span>已选择 · 点下方「开始游戏」出发</span>';
    } else {
      foot = '<i class="bi bi-hand-index-thumb"></i><span>点击选择此难度</span>';
    }
    return '<button type="button" class="diff-card diff-tone-' + esc(d.tone || 'mint') + (isSelected ? ' is-selected' : '') + (locked ? ' is-locked' : '') + (d.completed ? ' is-completed' : '') + '" data-diff="' + esc(d.code) + '" aria-pressed="' + (isSelected ? 'true' : 'false') + '"' + (locked ? ' aria-disabled="true"' : '') + '>' +
      '<span class="diff-top">' +
        '<span class="diff-icon"><i class="bi ' + esc(DIFF_ICONS[d.code] || 'bi-stars') + '"></i></span>' +
        '<span class="diff-state">' + stateFlags + '</span>' +
      '</span>' +
      '<span class="diff-name">' + esc(d.name) + '<small>' + esc(d.nameEn) + '</small></span>' +
      '<span class="diff-tagline">' + esc(d.tagline || '') + '</span>' +
      '<span class="diff-desc">' + esc(d.description || '') + '</span>' +
      '<span class="diff-rules">' + diffRuleChips(d, s) + '</span>' +
      '<span class="diff-foot">' + foot + '</span>' +
      '</button>';
  }

  function renderDifficultyCards(s) {
    var box = byId('difficultyCards');
    if (!box) { return; }
    var selCode = selectedDiff().code;
    box.innerHTML = difficultyList().map(function (d) {
      return diffCardHtml(d, s, d.code === selCode);
    }).join('');
  }

  function renderDifficultySummary(s, sel) {
    var el = byId('difficultySummary');
    if (!el) { return; }
    var codes = specCodesForDiff(sel);
    var rates = codes.map(function (c) { return rateFor(c, s); });
    var lo = Math.min.apply(null, rates);
    var hi = Math.max.apply(null, rates);
    var count = orderCountForDiff(sel, s);
    el.innerHTML = '<div class="ds-main">' +
      '<span class="ds-eyebrow">当前选择</span>' + diffBadgeHtml(sel) +
      '<span class="ds-text">每局 <b>' + count + '</b> 单 · 箱型 <b>' + codes.length + '</b> 档 · ' + (sel.showRecommendation ? '系统推荐箱型' : '自主判箱、不提供推荐') + ' · 扣款 <b>' + fmtMult(sel.penaltyMultiplier) + '</b> · 确认码 <b>' + sel.confirmDigits + ' 位</b>' + (sel.extraNumericFields > 0 ? ' · 额外数字项 <b>+' + sel.extraNumericFields + '</b>' : '') + '</span>' +
      '</div>' +
      '<div class="ds-rates"><span>计件区间</span><b>' + money(lo) + ' – ' + money(hi) + '</b><small>' + esc(codes.join(' · ')) + '</small></div>';
  }

  /* 全部 10 档按难度分组；高亮当前所选难度可用的箱型。 */
  var RATE_GROUPS = [
    { tier: 'basic', title: '基础班箱型', sub: '6 档瓦楞纸箱', codes: ['XS', 'S', 'M', 'L', 'XL', 'XXL'] },
    { tier: 'advanced', title: '进阶班新增', sub: '软包 + 巨无霸托盘箱', codes: ['BAG', 'MEGA'] },
    { tier: 'master', title: '大师班新增', sub: '文件封 + 加固木箱', codes: ['DOC', 'CRATE'] }
  ];

  function renderLandingRates(s, sel) {
    var rateList = byId('landingRates');
    if (!rateList) { return; }
    var selRank = TIER_RANK[sel.code] != null ? TIER_RANK[sel.code] : 0;
    rateList.innerHTML = RATE_GROUPS.map(function (g) {
      var rank = TIER_RANK[g.tier];
      var avail = selRank >= rank;
      var rows = g.codes.map(function (code) {
        var sp = specMetaFor(code);
        return '<div class="rate-row' + (avail ? ' is-avail' : ' is-locked') + '" data-spec="' + esc(code) + '">' +
          '<div class="rate-badge spec-' + esc(String(code).toLowerCase()) + '">' + esc(code) + '</div>' +
          '<div class="rate-info"><b>' + esc(sp.name) + '<small>' + esc(sp.nameEn) + '</small></b><span>' + esc(sp.dimText) + ' · 最大承重 ' + esc(String(sp.maxWeightKg)) + ' kg · ' + esc(sp.material || '') + '</span></div>' +
          '<div class="rate-price">' + money(rateFor(code, s)) + '<small>/单</small></div>' +
          '</div>';
      }).join('');
      var stateText = avail ? (rank === 0 || selRank > rank ? '已包含' : '当前可用') : '需' + TIER_NAME[g.tier];
      return '<div class="rate-group' + (avail ? ' is-avail' : ' is-off') + '" data-tier="' + g.tier + '">' +
        '<div class="rate-group-head"><span class="rgh-name">' + esc(g.title) + '</span><small>' + esc(g.sub) + '</small><span class="rgh-state">' + esc(stateText) + '</span></div>' +
        rows + '</div>';
    }).join('');
  }

  function renderLanding() {
    var o = overview || {};
    var s = o.settings || FALLBACK_SETTINGS;
    selectedDifficulty = normalizeDiffCode(selectedDifficulty);
    var sel = selectedDiff();
    var codes = specCodesForDiff(sel);
    var rates = codes.map(function (c) { return rateFor(c, s); });
    var lo = Math.min.apply(null, rates);
    var hi = Math.max.apply(null, rates);
    var count = orderCountForDiff(sel, s);
    document.body.dataset.difficulty = sel.code;

    setText('passUsername', o.username || INIT.username || '包装员');
    setText('heroOrderCount', String(count));
    setText('heroPieceRange', money(lo) + ' – ' + money(hi));
    setText('heroPieceSub', '按 ' + sel.name + ' ' + codes.length + ' 档箱型计价');
    setText('heroDiffNote', '当前难度：' + sel.name + ' · ' + diffModeText(sel));
    setText('btnStartLabel', '开始游戏 · ' + sel.name);
    var vfCodesNode = byId('vfSpecCodes');
    if (vfCodesNode) {
      vfCodesNode.textContent = codes.join(' · ');
      vfCodesNode.setAttribute('title', codes.join(' · '));
    }
    setText('vfSpecCount', codes.length + ' 种包装规格');
    setText('heroTotalNet', money(o.totalNet || 0));
    setText('heroRoundsSub', (o.totalRounds || 0) ? ('已完成 ' + o.totalRounds + ' 班 · 累计 ' + (o.totalPieces || 0) + ' 件') : '完成首班后开始累积');
    setText('heroBestGrade', o.bestGrade || '—');
    setText('heroAccuracy', (o.totalRounds || 0) ? pctText(o.avgAccuracyPct) : '—');

    /* resume slot */
    var slot = byId('resumeSlot');
    if (slot) {
      if (o.activeSessionId && (o.activeSessionStatus === 'Playing' || o.activeSessionStatus === 'Lobby')) {
        var rd = difficultyByCode(o.activeSessionDifficulty);
        var isLobbyResume = o.activeSessionStatus === 'Lobby';
        var st = isLobbyResume ? '等待扫码端接入' : '进行中';
        var resumeTitle = isLobbyResume ? '继续连接扫码端，准备开工' : '继续未完成的包装任务';
        var resumeDesc = isLobbyResume ? '对局已创建，扫码端接入后自动进入任务。' : '班次状态与工位进度已保留，回来接着干。';
        var resumeBtn = isLobbyResume ? '继续连接' : '继续上一班';
        slot.innerHTML = '<div class="resume-card" data-diff="' + esc(rd.code) + '">' +
          '<span class="rc-icon"><i class="bi bi-arrow-repeat"></i></span>' +
          '<div class="rc-info"><span class="rc-eyebrow"><span class="pulse-dot"></span> 你有一班' + esc(st) + '的' + esc(rd.name) + '班次 · ' + esc(rd.nameEn) + '</span>' +
          '<b>' + esc(resumeTitle) + ' ' + diffBadgeHtml(rd, 'diff-badge-sm') + '</b><small>' + esc(resumeDesc) + ' 本班难度：' + esc(rd.name) + '（' + esc(diffModeText(rd)) + ' · 扣款 ' + fmtMult(rd.penaltyMultiplier) + '）。</small></div>' +
          '<button class="btn btn-primary" type="button" data-resume="' + esc(o.activeSessionId) + '"><i class="bi bi-play-fill"></i><span>' + resumeBtn + '</span></button>' +
          '</div>';
      } else {
        slot.innerHTML = '';
      }
    }

    /* difficulty cards + summary */
    renderDifficultyCards(s);
    renderDifficultySummary(s, sel);

    /* piece rates（全部 10 档按难度分组，所选难度可用项高亮） */
    renderLandingRates(s, sel);

    /* penalties */
    var note = byId('landingPenaltyNote');
    if (note) {
      var items = [
        ['错码', 'penaltyWrongCode'], ['错规格', 'penaltyWrongSpec'], ['错标签', 'penaltyWrongLabel'],
        ['错订单', 'penaltyWrongOrder'], ['数字错误', 'penaltyWrongQty']
      ];
      note.innerHTML = '<div class="penalty-head"><span class="penalty-mult" data-diff="' + esc(sel.code) + '"><i class="bi bi-shield-exclamation"></i> ' + esc(sel.name) + ' 扣款倍率 <b>' + fmtMult(sel.penaltyMultiplier) + '</b></span><small>以下为乘倍率后的实际扣款</small></div>' +
        '<div class="penalty-items">' + items.map(function (it) {
          return '<span class="penalty-chip" title="基础扣款 ' + money(penaltyFor(it[1])) + ' × ' + fmtMult(sel.penaltyMultiplier) + '">' + esc(it[0]) + ' <b>' + money(penaltyWithMult(it[1], sel)) + '</b></span>';
        }).join('') + '</div>';
    }

    renderHistory(o);
  }

  /* ==========================================================================
     会话创建 / 载入 / 重置
     ========================================================================== */
  function stopClock() {
    if (clockTimer) { clearInterval(clockTimer); clockTimer = 0; }
  }

  function startClock() {
    stopClock();
    tickClock();
    clockTimer = setInterval(tickClock, 500);
  }

  function tickClock() {
    if (!state || state.status !== 'Playing' || !clockBase) { return; }
    var elapsed = clockBase.elapsed + Math.floor((performance.now() - clockBase.recv) / 1000);
    setText('statTimer', PS.fmtClock(Math.max(0, elapsed)));
  }

  function hideFeedback() {
    if (fbTimer) { clearTimeout(fbTimer); fbTimer = 0; }
    if (fbNode && fbNode.parentNode) { fbNode.parentNode.removeChild(fbNode); }
    fbNode = null;
  }

  function closeDemo() {
    var drawer = byId('demoDrawer');
    if (drawer) {
      drawer.classList.remove('is-open');
      drawer.setAttribute('aria-hidden', 'true');
    }
    document.body.classList.remove('demo-open');
    if (demoOpen) {
      var frame = byId('demoFrame');
      if (frame) { frame.src = 'about:blank'; }
    }
    demoOpen = false;
    updateDemoMeta();
  }

  function resetRuntimeForSession() {
    state = null;
    connection = null;
    lastRevision = 0;
    lastEventSeq = 0;
    clockBase = null;
    workspaceSig = '';
    workspaceOrderId = '';
    feedInitialized = false;
    feedSeen = {};
    finishing = false;
    qrShownFor = '';
    qrLoading = false;
    stopClock();
    hideFeedback();
    closeDemo();
  }

  function resetPlayingUi() {
    workspaceSig = '';
    workspaceOrderId = '';
    feedInitialized = false;
    feedSeen = {};
    var ol = byId('ordersList'); if (ol) { ol.innerHTML = ''; }
    var fl = byId('feedList'); if (fl) { fl.innerHTML = ''; }
    var ws = byId('workspace'); if (ws) { ws.innerHTML = ''; }
    setText('statEarned', '+¥0.00');
    setText('statDeducted', '−¥0.00');
    setText('statNet', '¥0.00');
    setText('statTimer', '00:00');
  }

  function resetLobbyUi() {
    qrShownFor = '';
    qrLoading = false;
    var ld = byId('qrLoading');
    if (ld) { ld.hidden = false; ld.style.display = 'grid'; ld.innerHTML = '<span class="spinner"></span>'; }
    var img = byId('qrImg');
    if (img) { img.hidden = true; img.style.display = 'none'; img.removeAttribute('src'); }
  }

  function setCreateBusy(busy) {
    ['btnStart', 'btnPlayAgain'].forEach(function (id) {
      var b = byId(id);
      if (b) { b.disabled = !!busy; b.classList.toggle('is-busy', !!busy); }
    });
  }

  /* 当前对局（或最近一次选择）的难度：再来一班 / 本机演练 / 刷新恢复都以它为准。 */
  function currentPlayDifficulty() {
    var code = (state && (state.difficulty || (state.difficultyInfo && state.difficultyInfo.code))) || selectedDifficulty;
    return normalizeDiffCode(code);
  }

  async function createNewSession(difficulty) {
    if (busyCreate) { return; }
    if (activeView === 'landing') { PS.sound.play('click'); }
    var diffCode = normalizeDiffCode(difficulty || (activeView === 'landing' ? selectedDifficulty : currentPlayDifficulty()));
    if (activeView === 'landing') {
      var picked = difficultyByCode(diffCode);
      if (picked.unlocked === false) {
        PS.toast({ type: 'info', title: '难度尚未解锁', message: picked.name + '：' + (picked.unlockHint || '请先完成前一难度'), icon: 'bi-lock-fill' });
        return;
      }
    }
    busyCreate = true;
    setCreateBusy(true);
    try {
      await resetHub();
      hideFeedback();
      var res = await PS.apiPost('/sessions?difficulty=' + encodeURIComponent(diffCode), {});
      if (!res || !res.state || !res.sessionId) { throw new Error('bad-response'); }
      selectedDifficulty = normalizeDiffCode(res.state.difficulty || diffCode);
      resetRuntimeForSession();
      sessionId = res.sessionId;
      connection = {
        scanPath: res.scanPath || res.state.scanPath || '',
        scanUrl: res.scanUrl || (location.origin + (res.scanPath || res.state.scanPath || '')),
        qrPng: res.qrPng || '',
        roomCode: res.roomCode || res.state.roomCode || ''
      };
      lastRevision = 0;
      lastEventSeq = 0;
      setUrlSession(sessionId);
      applyState(res.state, { initial: true });
    } catch (e) {
      if (e && e.status === 401) {
        location.href = '/Auth/Login?returnUrl=' + encodeURIComponent(location.pathname + location.search);
        return;
      }
      PS.toast({
        type: 'error', title: '开局失败', icon: 'bi-exclamation-octagon',
        message: (e && e.data && (e.data.message || e.data.error)) ? safeText(e.data.message || e.data.error) : '无法创建新的班次，请检查网络后再试。'
      });
      if (e && e.status === 403 && activeView === 'landing') {
        await refreshOverview(false);
        renderLanding();
      }
    } finally {
      busyCreate = false;
      setCreateBusy(false);
    }
  }

  async function loadSession(id) {
    if (!id) { return; }
    try {
      PS.sound.play('click');
      await resetHub();
      hideFeedback();
      stopClock();
      setUrlSession(id);
      showView('loading');
      var s = await PS.apiGet('/sessions/' + encodeURIComponent(id) + '/state');
      if (!s || !s.id || s.id !== id) {
        var err = new Error('not-found');
        err.status = 404;
        throw err;
      }
      resetRuntimeForSession();
      sessionId = id;
      connection = { scanPath: s.scanPath || '', scanUrl: location.origin + (s.scanPath || ''), qrPng: '', roomCode: s.roomCode || '' };
      selectedDifficulty = normalizeDiffCode(s.difficulty || (s.difficultyInfo && s.difficultyInfo.code) || selectedDifficulty);
      lastRevision = 0;
      lastEventSeq = 0;
      setUrlSession(id);
      applyState(s, { initial: true });
    } catch (e) {
      if (e && e.status === 401) {
        location.href = '/Auth/Login?returnUrl=' + encodeURIComponent(location.pathname + location.search);
        return;
      }
      if (e && e.status === 404) {
        sessionId = '';
        connection = null;
        setUrlSession('');
        await resetHub();
        await refreshOverview(false);
        showView('landing');
        renderLanding();
        PS.toast({ type: 'info', title: '班次已失效', message: '这班状态已结束或无权访问，已为你返回大厅。', icon: 'bi-clock-history' });
        return;
      }
      showView('landing');
      await refreshOverview(false);
      renderLanding();
      PS.toast({ type: 'error', title: '读取班次失败', message: '无法载入班次进度，请检查网络后重试。', icon: 'bi-wifi-off' });
    }
  }

  async function goHome() {
    var keepDiff = currentPlayDifficulty();
    sessionId = '';
    state = null;
    connection = null;
    lastRevision = 0;
    lastEventSeq = 0;
    workspaceSig = '';
    workspaceOrderId = '';
    feedInitialized = false;
    feedSeen = {};
    finishing = false;
    qrShownFor = '';
    qrLoading = false;
    selectedDifficulty = keepDiff;
    stopClock();
    hideFeedback();
    closeDemo();
    setUrlSession('');
    showView('landing');
    await resetHub();
    await refreshOverview(false);
    renderLanding();
  }

  async function abandonCurrent() {
    if (!sessionId) { await goHome(); return; }
    if (busyCreate) { return; }
    PS.sound.play('click');
    var choice = await PS.modal({
      title: '结束这一班？',
      text: '当前对局会立即结束，不产生结算，也不记入战绩。已完成的包装进度将一并作废。',
      icon: 'bi-door-closed',
      tone: 'danger',
      actions: [
        { label: '继续包装', value: 'stay', class: 'btn-ghost' },
        { label: '结束本局', value: 'leave', class: 'btn-danger' }
      ]
    });
    if (choice !== 'leave') { return; }
    var sid = sessionId;
    busyCreate = true;
    /* 先切断本地对局引用，避免 abandon 广播先到、与这里的收尾各弹一次提示。 */
    sessionId = '';
    try {
      try { await PS.apiPost('/sessions/' + encodeURIComponent(sid) + '/abandon', {}); } catch (e) { /* 404 等忽略 */ }
      await goHome();
      PS.toast({ type: 'info', title: '班次已结束', message: '本班已结束，未产生结算。', icon: 'bi-door-closed' });
    } finally {
      busyCreate = false;
    }
  }

  /* ==========================================================================
     STATE 应用
     ========================================================================== */
  function applyState(next, opts) {
    opts = opts || {};
    if (!next || !next.id) { return; }
    if (sessionId && next.id !== sessionId) { return; }

    var prev = state;
    var sameRevision = !!(prev && prev.revision === next.revision && prev.status === next.status);
    if (sameRevision) {
      state = next;
      updateOnline();
      updateDemoMeta();
      if (activeView === 'lobby') { updateLobbyStatus(); }
      return;
    }

    var isInitial = !!opts.initial || !prev;
    var allEvents = next.events || [];
    var newEvents = isInitial ? [] : allEvents.filter(function (e) { return e.seq > lastEventSeq; });
    var maxSeq = allEvents.reduce(function (m, e) { return Math.max(m, e.seq || 0); }, lastEventSeq);
    lastEventSeq = maxSeq;

    var prevOrders = {};
    if (prev && prev.orders) {
      prev.orders.forEach(function (o) { prevOrders[o.id] = o; });
    }
    var justCompleted = {};
    if (!isInitial && next.status === 'Playing') {
      (next.orders || []).forEach(function (o) {
        var po = prevOrders[o.id];
        if (o.status === 'Completed' && (!po || po.status !== 'Completed')) { justCompleted[o.id] = true; }
      });
    }

    state = next;
    selectedDifficulty = normalizeDiffCode(next.difficulty || (next.difficultyInfo && next.difficultyInfo.code) || selectedDifficulty);
    clockBase = {
      elapsed: next.status === 'Playing' ? (Number(next.elapsedSeconds) || 0) : 0,
      recv: performance.now()
    };
    finishing = next.status === 'Finished';

    var target = viewForStatus(next.status);
    if (target === 'home') {
      goHome();
      PS.toast({ type: 'info', title: '班次已结束', message: '本班已结束，未产生结算。', icon: 'bi-door-closed' });
      return;
    }

    var entering = target !== activeView;
    if (entering) {
      if (target === 'playing') { resetPlayingUi(); }
      else if (target === 'lobby') { resetLobbyUi(); }
      else if (target === 'finished') { closeDemo(); }
      showView(target);
      if (target === 'playing') { startClock(); }
    } else if (target === 'playing') {
      startClock();
    }

    if (target === 'lobby') {
      renderLobby(next);
    } else if (target === 'playing') {
      renderPlaying(next, justCompleted, isInitial);
    } else if (target === 'finished') {
      renderFinished(next);
    }

    if (newEvents.length) { dispatchEvents(newEvents, { finishing: finishing }); }

    if (target === 'lobby' || target === 'playing') {
      ensureHub();
    } else if (target === 'finished') {
      resetHub();
    }
  }

  /* ==========================================================================
     LOBBY
     ========================================================================== */
  function updateLobbyStatus() {
    var card = byId('lobbyStatusCard');
    if (!card) { return; }
    var on = !!(state && state.scannerOnline);
    card.classList.toggle('is-online', on);
    var led = card.querySelector('.status-led');
    if (led) { led.className = 'status-led ' + (on ? 'mint' : 'amber'); }
    setText('lobbyStatusTitle', on ? '扫码端已连接' : '等待扫码端连接');
    setText('lobbyStatusSub', on ? '设备已就绪，正在为你接入自动订单…' : '使用扫码端扫描二维码，或开启本机双端演练');
  }

  function setQrLoadingUi(loading) {
    var ld = byId('qrLoading');
    var img = byId('qrImg');
    if (loading) {
      if (img) { img.hidden = true; img.style.display = 'none'; }
      if (ld) {
        ld.hidden = false;
        ld.style.display = 'grid';
        ld.innerHTML = '<span class="spinner"></span>';
      }
    }
  }

  function showQrError() {
    qrLoading = false;
    var ld = byId('qrLoading');
    var img = byId('qrImg');
    if (img) { img.hidden = true; img.style.display = 'none'; }
    if (ld) {
      ld.hidden = false;
      ld.style.display = 'grid';
      ld.innerHTML = '<div style="text-align:center;font-size:12px;color:#7a5a36;line-height:1.9"><i class="bi bi-wifi-off" style="display:block;font-size:24px;margin-bottom:4px"></i>二维码加载失败<br><span style="font-size:10px;color:#b08a5e">点击此处重试</span></div>';
    }
  }

  async function loadQr(force) {
    if (!sessionId || !state || state.status !== 'Lobby') { return; }
    var sid = sessionId;
    var key = sid + '|' + (connection && connection.roomCode);
    if (!force && qrShownFor === key && connection && connection.qrPng) {
      applyQrImage(connection.qrPng);
      return;
    }
    if (qrLoading) { return; }
    qrLoading = true;
    setQrLoadingUi(true);
    try {
      var png = connection && connection.qrPng;
      if (!png || force) {
        var data = await PS.apiGet('/sessions/' + encodeURIComponent(sid) + '/qr');
        if (!data || !data.qrPng) { throw new Error('no-qr'); }
        png = data.qrPng;
        if (connection && sessionId === sid) {
          connection.qrPng = png;
          if (data.roomCode) { connection.roomCode = data.roomCode; }
          if (data.scanUrl) { connection.scanUrl = data.scanUrl; }
        }
      }
      if (sessionId !== sid || !connection) { qrLoading = false; return; }
      applyQrImage(png);
      qrShownFor = key;
      qrLoading = false;
    } catch (e) {
      if (sessionId === sid) { showQrError(); }
      qrLoading = false;
    }
  }

  function applyQrImage(png) {
    var img = byId('qrImg');
    var ld = byId('qrLoading');
    if (!img) { return; }
    img.onload = function () {
      img.hidden = false;
      img.style.display = 'block';
      if (ld) { ld.hidden = true; ld.style.display = 'none'; }
    };
    img.onerror = function () { showQrError(); };
    img.src = png;
    if (img.complete && img.naturalWidth > 0) {
      img.hidden = false;
      img.style.display = 'block';
      if (ld) { ld.hidden = true; ld.style.display = 'none'; }
    }
  }

  function renderLobby(next) {
    var s = next.settings || FALLBACK_SETTINGS;
    var d = diffOfState(next);
    var specs = specsList();
    var labels = allLabels();
    var count = orderCountForDiff(d, s);
    if (Number(next.totalOrders) > 0) { count = Number(next.totalOrders); }
    setText('lobbyOrderCount', String(count));
    setText('lobbyOrderCount2', String(count));
    setText('lobbyRoomCode', next.roomCode || '——');
    var input = byId('scanUrlInput');
    if (input && connection) { input.value = connection.scanUrl || ''; }
    var rates = specs.map(function (sp) { return rateFor(sp.code, s); });
    var lo = rates.length ? Math.min.apply(null, rates) : 0;
    var hi = rates.length ? Math.max.apply(null, rates) : 0;
    setText('lobbyRateRange', money(lo) + ' – ' + money(hi));
    setText('lobbyRateRangeSub', '按本局 ' + specs.length + ' 档箱型计价 · 扣款倍率 ' + fmtMult(d.penaltyMultiplier));
    setText('lobbyMaterialCount', (specs.length + labels.length + 10) + ' 张');
    setText('lobbyMaterialSub', '规格 ' + specs.length + ' · 标签 ' + labels.length + ' · 数字 10 张');
    var flow = byId('lobbyFlowText');
    if (flow) {
      flow.textContent = d.showRecommendation === false
        ? '接入后自动派单；本班次不提供推荐箱型，需按物品尺寸与重量自主判箱，并扫描对应包装规格条码。'
        : '接入后自动派单；系统会按物品尺寸与重量推荐箱型，扫描对应规格条码即可开始包装。';
    }
    var banner = byId('lobbyDiffBanner');
    if (banner) {
      banner.setAttribute('data-diff', d.code);
      banner.innerHTML = '<div class="ldb-main">' + diffBadgeHtml(d) + '<span class="ldb-tagline">' + esc(d.tagline || '') + '</span></div>' +
        '<div class="ldb-chips">' + diffRuleChips(d, s) + '</div>' +
        (d.showRecommendation === false
          ? '<div class="ldb-note"><i class="bi bi-compass"></i><span>本班次<b>不提供推荐箱型</b>：请根据物品尺寸与重量自主判箱，并扫描对应的包装规格条码。</span></div>'
          : '<div class="ldb-note"><i class="bi bi-stars"></i><span>系统会按物品尺寸与重量<b>推荐箱型</b>，按推荐扫描包装规格条码即可。</span></div>');
    }
    updateLobbyStatus();
    updateDemoMeta();
    loadQr(false);
  }

  /* ==========================================================================
     PLAYING — 左侧订单 / 顶部进度
     ========================================================================== */
  function orderCardSig(o) {
    return [o.status || '', o.stage || '', (o.acceptedLabels || []).join(','), o.penaltyCount || 0, o.penaltyAmount || 0, o.pieceAmount || 0, o.spec || ''].join('|');
  }

  function orderCardHtml(o, isNewDone, index) {
    var status = o.status || 'Queued';
    var stage = o.stage || 'awaiting_order';
    var stClass = '', stIcon = '', stText = '';
    if (status === 'Completed') {
      stClass = 'is-done'; stIcon = '<i class="bi bi-check-lg"></i>'; stText = '已完成';
    } else if (status === 'Active') {
      stClass = 'is-active'; stIcon = '<i class="bi bi-record-circle"></i>'; stText = STAGE_STATUS[stage] || '待处理';
    } else {
      stText = '排队中';
    }
    var defs = labelsOf(o);
    var dots = defs.map(function (l) {
      return '<span class="oc-label-dot tone-' + esc(l.tone || 'amber') + '" title="' + esc(l.name) + '"><i class="bi ' + esc(l.icon || 'bi-tag') + '"></i></span>';
    }).join('');
    var hasNum = numericFieldsOf(o).length > 0;
    var numDot = hasNum ? '<span class="oc-label-dot num" title="数字确认"><i class="bi bi-123"></i></span>' : '';
    var penalty = (o.penaltyCount || 0) > 0
      ? '<span class="order-penalty"><i class="bi bi-dash-circle"></i> 已扣 ' + money(o.penaltyAmount || 0) + '</span>'
      : '';
    var cls = 'order-card is-' + status.toLowerCase() + (isNewDone ? ' is-new-done' : '');
    var style = '--i:' + (index || 0);
    var specTag = o.spec
      ? '<span class="tag tag-amber">' + esc(o.spec) + ' · ' + esc(o.specName || '') + '</span>'
      : '<span class="tag tag-pending"><i class="bi bi-question-circle"></i> 待判箱</span>';
    return '<article class="' + cls + '" data-order-id="' + esc(o.id) + '" data-stage="' + esc(stage) + '" data-sig="' + esc(orderCardSig(o)) + '" data-i="' + (index || 0) + '" style="' + style + '">' +
      '<div class="order-top">' +
        '<span class="order-seq">#' + pad2(o.seq) + '</span>' +
        '<span class="order-status ' + stClass + '">' + stIcon + stText + '</span>' +
        '<span class="order-amt">' + money(o.pieceAmount || 0) + '</span>' +
      '</div>' +
      '<div class="order-stamp"><i class="bi bi-check-lg"></i> 完成</div>' +
      '<div class="order-name">' + esc(o.name || '') + '</div>' +
      '<div class="order-no">' + esc(o.orderNo || '') + '</div>' +
      '<div class="order-meta">' +
        specTag +
        '<span class="oc-labels">' + dots + numDot + '</span>' +
      '</div>' +
      penalty +
      '<div class="order-barcode"><img src="' + esc(o.barcodeUrl || '') + '" alt="' + esc((o.orderNo || '订单') + ' 订单条码') + '" loading="lazy" draggable="false"></div>' +
      '</article>';
  }

  function renderOrders(next, justCompleted) {
    var list = byId('ordersList');
    if (!list) { return; }
    var orders = (next.orders || []).slice().sort(function (a, b) { return (a.seq || 0) - (b.seq || 0); });
    var wanted = {};
    orders.forEach(function (o) { wanted[o.id] = true; });

    Array.prototype.slice.call(list.children).forEach(function (ch) {
      if (ch.classList && ch.classList.contains('order-card') && !wanted[ch.dataset.orderId]) { ch.remove(); }
    });

    orders.forEach(function (o, i) {
      var sig = orderCardSig(o);
      var node = null;
      Array.prototype.slice.call(list.children).forEach(function (ch) {
        if (ch.classList && ch.classList.contains('order-card') && ch.dataset.orderId === o.id) { node = ch; }
      });
      if (!node) {
        list.appendChild(PS.el(orderCardHtml(o, !!justCompleted[o.id], i)));
      } else if (node.dataset.sig !== sig || String(node.dataset.i) !== String(i)) {
        var fresh = PS.el(orderCardHtml(o, !!justCompleted[o.id], i));
        node.parentNode.replaceChild(fresh, node);
        node = fresh;
      }
    });
  }

  function renderShift(next) {
    var completed = Number(next.completedOrders) || 0;
    var total = Number(next.totalOrders) || 0;
    var active = activeOrderOf(next);
    var d = diffOfState(next);
    var badge = byId('shiftDiffBadge');
    if (badge) {
      badge.setAttribute('data-diff', d.code);
      badge.innerHTML = '<i class="bi ' + esc(DIFF_ICONS[d.code] || 'bi-stars') + '"></i> ' + esc(d.name + ' · ' + d.nameEn);
    }

    var seg = byId('segProgress');
    if (seg) {
      var html = '';
      for (var i = 0; i < total; i++) {
        var o = (next.orders || [])[i];
        var cls = 'is-queued';
        if (i < completed) { cls = 'is-done'; }
        else if (i === completed && next.status === 'Playing') { cls = 'is-active'; }
        if (o && (o.penaltyCount || 0) > 0) { cls += ' has-pen'; }
        html += '<span class="seg ' + cls + '"></span>';
      }
      seg.innerHTML = html;
    }

    setText('ordersCount', completed + ' / ' + total + ' 完成');
    setText('ordersHint', active ? stageHint(active.stage, d) : 'SHIFT COMPLETE');
    setText('statTimer', PS.fmtClock(next.elapsedSeconds || 0));
    setText('statEarned', '+' + money(next.earned || 0));
    setText('statDeducted', '−' + money(next.deducted || 0));
    setText('statNet', money(next.net || 0));
    setText('statProgress', completed + '/' + total);
    updateOnline();
  }

  /* ==========================================================================
     PLAYING — FEED / GUIDE / WORKSPACE
     ========================================================================== */
  function safeEvent(ev) {
    if (!ev) { return { icon: 'bi-info-circle', title: '班次动态', message: '', cls: 'is-info' }; }
    var order = orderFromEvent(ev);
    var kind = ev.kind || '';
    switch (ev.type) {
      case 'connected':
        return { icon: 'bi-plug-fill', title: '扫码端已连接', message: '设备握手成功，自动接单已开启，准备进入包装工位。', cls: 'is-info' };
      case 'order_ok':
        return { icon: 'bi-upc-scan', title: '订单条码已识别', message: order ? (order.orderNo + ' · ' + order.name + ' 已进入工位。') : '订单已进入工位，请判断包装规格。', cls: 'is-success' };
      case 'spec_ok':
        return { icon: 'bi-box-seam', title: '包装规格已确认', message: '箱型与物品匹配，继续完成标签与数字确认。', cls: 'is-success' };
      case 'label_ok':
        return { icon: 'bi-tag-fill', title: '标签已确认', message: '标签校验通过，继续完成剩余要求。', cls: 'is-success' };
      case 'order_completed':
        return { icon: 'bi-check2-circle', title: '包装完成 · 计件入账', message: order ? (order.orderNo + ' · ' + order.name + ' 已通过包装校验。') : '本单包装已通过校验。', cls: 'is-success' };
      case 'settled':
        return { icon: 'bi-stars', title: '全部订单完成 · 结算完成', message: '本班次已结算，战绩已记入档案。', cls: 'is-success' };
      case 'deducted':
        /* 服务端错误文案可能带正确值或原始条码：显示端只用固定的安全文案。 */
        var meta = DEDUCT_META[kind] || { title: '扫码校验未通过 · 扣款', message: '本次操作未通过校验，请核对后重试。' };
        return { icon: 'bi-exclamation-triangle-fill', title: meta.title, message: meta.message, cls: 'is-error' };
      case 'abandoned':
        return { icon: 'bi-door-closed', title: '班次已结束', message: '本班已结束，未产生结算。', cls: 'is-info' };
      default:
        return { icon: 'bi-info-circle', title: '班次动态', message: safeText(ev.message || ''), cls: 'is-info' };
    }
  }

  function eventAmountText(ev) {
    if (!ev) { return ''; }
    var amt = Number(ev.amount) || 0;
    if (ev.type === 'deducted') { return '−' + money(Math.abs(amt)); }
    if (ev.type === 'order_completed') { return '+' + money(Math.abs(amt)); }
    if (ev.type === 'settled') {
      if (amt > 0) { return '+' + money(amt); }
      if (amt < 0) { return '−' + money(-amt); }
      return money(0);
    }
    return '';
  }

  function feedItemHtml(ev, isNew) {
    var safe = safeEvent(ev);
    var amt = eventAmountText(ev);
    return '<div class="feed-item ' + safe.cls + (isNew ? ' is-new' : '') + '">' +
      '<span class="feed-icon"><i class="bi ' + safe.icon + '"></i></span>' +
      '<div class="feed-body">' +
        '<div class="feed-top"><b>' + esc(safe.title) + '</b><time>' + PS.fmtTime(ev.atUtc) + '</time></div>' +
        '<p>' + esc(safe.message) + '</p>' +
        (amt ? '<span class="feed-amt">' + esc(amt) + '</span>' : '') +
      '</div>' +
      '</div>';
  }

  var FEED_EMPTY = '<div class="feed-empty"><i class="bi bi-broadcast"></i><span>等待第一条动态…</span></div>';

  function renderFeed(next, isInitial) {
    var list = byId('feedList');
    if (!list) { return; }
    var events = next.events || [];
    if (!feedInitialized) {
      feedInitialized = true;
      if (!events.length) {
        list.innerHTML = FEED_EMPTY;
        return;
      }
      list.innerHTML = events.map(function (e) { feedSeen[e.seq] = true; return feedItemHtml(e, false); }).join('');
      list.scrollTop = list.scrollHeight;
      return;
    }
    var fresh = events.filter(function (e) { return !feedSeen[e.seq]; });
    if (!fresh.length) { return; }
    var empty = list.querySelector('.feed-empty');
    if (empty) { empty.remove(); }
    fresh.forEach(function (e) {
      feedSeen[e.seq] = true;
      list.insertAdjacentHTML('beforeend', feedItemHtml(e, true));
    });
    list.scrollTop = list.scrollHeight;
  }

  function stepFlowHtml(order, currentStage, d) {
    d = d || diffOfState(state);
    var labels = stepLabelsFor(d);
    var cur = STAGE_INDEX[currentStage] != null ? STAGE_INDEX[currentStage] : 0;
    var defs = labelsOf(order);
    var hasLabels = defs.length > 0;
    var hasNumeric = numericFieldsOf(order).length > 0;
    var html = '<div class="ws-steps">';
    labels.forEach(function (label, i) {
      var cls = '';
      if (i < cur) { cls = 'is-done'; }
      else if (i === cur) { cls = 'is-active'; }
      else {
        if (i === 2 && !hasLabels) { cls = 'is-skip'; }
        if (i === 3 && !hasNumeric) { cls = 'is-skip'; }
      }
      var dot = i < cur ? '<i class="bi bi-check-lg"></i>' : String(i + 1);
      html += '<div class="ws-step ' + cls + '"><span class="ws-step-dot">' + dot + '</span><span class="ws-step-label">' + label + '</span></div>';
      if (i < labels.length - 1) {
        html += '<div class="ws-step-line' + (i < cur ? ' is-done' : '') + '"></div>';
      }
    });
    html += '</div>';
    return html;
  }

  function ticketHtml(order) {
    var d = diffOfState(state);
    var showRec = d.showRecommendation !== false;
    var defs = labelsOf(order);
    var fields = numericFieldsOf(order);
    var hasSpec = !!order.spec;
    var specChip = hasSpec
      ? '<span class="tc"><i class="bi bi-box-seam"></i> ' + esc(order.spec) + ' · ' + esc(order.specName || '') + '</span>'
      : '<span class="tc tc-pending"><i class="bi bi-question-circle"></i> 待判箱</span>';
    var labelChip = defs.length
      ? '<span class="tc"><i class="bi bi-tags"></i> ' + defs.length + ' 张标签</span>'
      : '<span class="tc"><i class="bi bi-tags"></i> 无需标签</span>';
    var numChip = fields.length
      ? '<span class="tc"><i class="bi bi-123"></i> ' + esc(order.numericKindLabel || '数字确认') + '</span>'
      : '<span class="tc"><i class="bi bi-check2"></i> 免数字确认</span>';
    var specLineOpt = '';
    if (hasSpec) {
      specLineOpt = showRec ? (' · 推荐 ' + esc(order.spec || '') + ' ' + esc(order.specName || '')) : (' · 已判箱 ' + esc(order.spec || '') + ' ' + esc(order.specName || ''));
    } else if (!showRec) {
      specLineOpt = ' · 待自主判箱';
    }
    return '<div class="ticket">' +
      '<div class="ticket-img"><img src="' + esc(order.image || '') + '" alt="' + esc(order.name || '') + '" loading="lazy"><span class="ticket-sku">' + esc(order.sku || 'SKU') + '</span></div>' +
      '<div class="ticket-body">' +
        '<div class="ticket-meta"><span class="tm-no">' + esc(order.orderNo || '') + '</span><span>·</span><span>工位 A-07</span></div>' +
        '<div class="ticket-name">' + esc(order.name || '') + '<small>' + esc(order.nameEn || '') + '</small></div>' +
        '<div class="ticket-spec-line">' + esc(order.dimText || '') + ' · ' + esc(order.weightText || ((order.weightKg || 0) + ' kg')) + specLineOpt + '</div>' +
        '<div class="ticket-chips">' +
          specChip + labelChip + numChip +
        '</div>' +
      '</div>' +
      '<div class="ticket-price"><span>计件</span><b>' + money(order.pieceAmount || 0) + '</b><small>合规完成即入账</small></div>' +
      '</div>';
  }

  function stageHead(kicker, title, desc, recHtml) {
    return '<div class="stage-head">' +
      '<div><span class="stage-kicker">' + kicker + '</span><h3>' + title + '</h3><p class="stage-desc">' + desc + '</p></div>' +
      (recHtml || '') +
      '</div>';
  }

  function stageOrderHtml(order) {
    var defs = labelsOf(order);
    var fields = numericFieldsOf(order);
    var labelBrief = defs.length ? defs.map(function (l) { return l.name; }).join(' / ') : '无需标签';
    var numBrief = fields.length ? (order.numericKindLabel || '数字确认') : '无需输入';
    return '<div class="stage stage-order">' +
      stageHead('STEP 01 · SCAN TO ACCEPT', '先扫<em>订单条码</em>，接住这一单。', '用扫码端读取下方订单条码，或输入订单号；识别成功后，系统会带你核对包装规格与标签。', '<span class="rec-tag"><i class="bi bi-upc-scan"></i> 等待扫码</span>') +
      '<div class="scan-cta">' +
        '<div class="scan-cta-copy"><h3>扫描<em>订单条码</em>，把这单接进工位。</h3><p>条码在下方白色卡面与左侧订单列表里。扫码端识别后，这里会自动切换到包装规格判断。</p></div>' +
        '<div class="scan-barcode-card"><span class="bc-label">ORDER BARCODE · 订单条码</span>' +
          '<img src="' + esc(order.barcodeUrl || '') + '" alt="' + esc((order.orderNo || '当前订单') + ' 订单条码') + '" loading="lazy" draggable="false">' +
          '<span class="bc-no">' + esc(order.orderNo || '') + '</span>' +
        '</div>' +
        '<div class="order-brief">' +
          '<div class="brief-card"><span class="bc-k"><i class="bi bi-box"></i> 物品</span><b>' + esc(order.name || '') + '<small> · ' + esc(order.dimText || '') + '</small></b></div>' +
          '<div class="brief-card"><span class="bc-k"><i class="bi bi-tags"></i> 标签要求</span><b>' + esc(labelBrief) + '</b></div>' +
          '<div class="brief-card"><span class="bc-k"><i class="bi bi-123"></i> 数字确认</span><b>' + esc(numBrief) + '</b></div>' +
        '</div>' +
      '</div>' +
      '</div>';
  }

  function stageSpecHtml(order) {
    var d = diffOfState(state);
    if (d.showRecommendation === false) { return stageSpecAutoHtml(order, d); }
    var rec = specMetaFor(order.spec);
    var code = String(order.spec || rec.code || 'M');
    var tone = rec.tone || 'amber';
    var all = specsList();
    var mult = Number(d.penaltyMultiplier) || 1;
    var reason = order.specReason || ('物品尺寸 ' + (order.dimText || '') + '、重量 ' + (order.weightText || ((order.weightKg || 0) + ' kg')) + '，匹配 ' + code + ' ' + (rec.name || '') + ' 的装载范围。');

    var options = all.map(function (sp) {
      var isRec = sp.code === code;
      return '<div class="spec-opt spec-' + esc(String(sp.code).toLowerCase()) + (isRec ? ' is-rec' : '') + '" title="' + esc(sp.dimText + ' · 最大承重 ' + sp.maxWeightKg + ' kg') + '">' +
        '<span class="so-badge">' + esc(sp.code) + '</span><b>' + esc(sp.name) + '</b></div>';
    }).join('');

    var barcode = order.requiredSpecBarcodeUrl
      ? '<div class="spec-barcode-card"><div class="sbc-copy"><span>SPEC BARCODE · 规格条码</span><b>扫描此条码确认箱型</b></div>' +
        '<img src="' + esc(order.requiredSpecBarcodeUrl) + '" alt="' + esc(code + ' ' + (rec.name || '') + ' 包装规格条码') + '" loading="lazy" draggable="false"></div>'
      : '';

    return '<div class="stage stage-spec">' +
      stageHead('STEP 02 · CHOOSE CARTON', '看物品，<em>选对箱子。</em>', '系统已根据物品的尺寸与重量给出推荐。请扫描对应包装规格条码，或对照下方六种箱型判断。', '<span class="rec-tag"><i class="bi bi-stars"></i> 系统推荐 ' + esc(code) + ' ' + esc(rec.name || '') + '</span>') +
      '<div class="spec-focus tone-' + esc(code.toLowerCase()) + '">' +
        '<div class="carton-wrap"><div class="carton"><span class="face front"></span><span class="face side"></span><span class="face top"></span><span class="spec-letter">' + esc(code) + '</span></div></div>' +
        '<div class="spec-info">' +
          '<div class="spec-code-row"><span class="spec-code tone-' + esc(tone) + '"><i class="bi bi-box-seam"></i> ' + esc(code) + ' · ' + esc(rec.name || '') + '</span><span class="rec-tag"><i class="bi bi-stars"></i> 推荐箱型</span></div>' +
          '<h4>' + esc(rec.name || '') + '<small>' + esc(rec.nameEn || '') + '</small></h4>' +
          '<div class="spec-dims">' + esc(rec.dimText || order.specDims || '') + ' · 最大承重 ' + esc(String(rec.maxWeightKg != null ? rec.maxWeightKg : (order.specMaxWeight || '—'))) + ' kg</div>' +
          '<div class="spec-facts"><span><i class="bi bi-layers"></i> ' + esc(rec.material || '') + '</span><span><i class="bi bi-shield-check"></i> ' + esc(rec.tagline || '') + '</span></div>' +
          '<div class="spec-reason"><i class="bi bi-lightbulb"></i><span>' + esc(reason) + '</span></div>' +
          barcode +
        '</div>' +
      '</div>' +
      '<div class="spec-options">' + options + '</div>' +
      '<div class="spec-footnote"><i class="bi bi-exclamation-circle"></i> 扫错规格将扣款 <b>' + money(penaltyWithMult('penaltyWrongSpec', d)) + '</b>' + (mult !== 1 ? '（基础 ' + money(penaltyFor('penaltyWrongSpec')) + ' × ' + fmtMult(mult).replace('×', '') + '）' : '') + '；请核对物品尺寸与承重后再扫描。</div>' +
      '</div>';
  }

  /* 进阶班 / 大师班：不提供推荐箱型与规格条码，自主判箱并扫描对应规格条码。 */
  function stageSpecAutoHtml(order, d) {
    var all = specsList();
    var codes = specCodesForDiff(d);
    var byCode = {};
    all.forEach(function (sp) { byCode[sp.code] = sp; });
    var options = codes.map(function (c) {
      var sp = byCode[c] || specMetaFor(c);
      var tone = sp.tone || 'amber';
      return '<div class="judge-opt spec-' + esc(String(sp.code).toLowerCase()) + '" data-spec="' + esc(sp.code) + '" data-tone="' + esc(tone) + '">' +
        '<div class="jo-head"><span class="jo-badge">' + esc(sp.code) + '</span><span class="jo-name"><b>' + esc(sp.name) + '</b><small>' + esc(sp.nameEn || '') + '</small></span></div>' +
        '<div class="jo-dims"><i class="bi bi-box"></i> ' + esc(sp.dimText || '') + '<span class="jo-sep">·</span>承重 ≤ ' + esc(String(sp.maxWeightKg != null ? sp.maxWeightKg : '—')) + ' kg</div>' +
        '<div class="jo-mat"><i class="bi bi-layers"></i> ' + esc(sp.material || '') + (sp.tagline ? ' · ' + esc(sp.tagline) : '') + '</div>' +
        '</div>';
    }).join('');
    var mult = Number(d.penaltyMultiplier) || 1;
    var penalty = penaltyWithMult('penaltyWrongSpec', d);
    var weightText = order.weightText || ((order.weightKg || 0) + ' kg');
    return '<div class="stage stage-spec stage-spec-auto" data-mode="auto">' +
      stageHead('STEP 02 · JUDGE &amp; CHOOSE CARTON', '看物品，<em>自主判箱。</em>', '本班次不提供推荐箱型，请根据物品尺寸与重量自主判箱，并扫描对应包装规格条码。', '<span class="rec-tag rec-tag-auto"><i class="bi bi-compass"></i> 自主判箱 · 无推荐</span>') +
      '<div class="judge-facts">' +
        '<div class="jf-item"><span class="jf-k"><i class="bi bi-box"></i> 物品尺寸</span><b>' + esc(order.dimText || '—') + '</b></div>' +
        '<div class="jf-item"><span class="jf-k"><i class="bi bi-speedometer2"></i> 物品重量</span><b>' + esc(weightText) + '</b></div>' +
        '<div class="jf-rule"><i class="bi bi-lightbulb"></i><span>判箱规则：箱内三边各预留约 1 cm 缓冲能装下物品、且物品重量不超过承重上限；在可用箱型中选择<b>能装下的最小一档</b>。</span></div>' +
      '</div>' +
      '<div class="judge-grid-h"><span><i class="bi bi-boxes"></i> 全部可选箱型</span><b>' + codes.length + ' 档 · 由小到大</b></div>' +
      '<div class="judge-grid">' + options + '</div>' +
      '<div class="judge-wait"><span class="jw-pulse"></span><i class="bi bi-upc-scan"></i><div><b>等待扫描包装规格条码</b><small>用扫码端扫描你判断的箱型规格条码即可；扫错规格将按倍率扣款。</small></div></div>' +
      '<div class="spec-footnote"><i class="bi bi-exclamation-circle"></i> 扫错规格将扣款 <b>' + money(penalty) + '</b>' + (mult !== 1 ? '（基础 ' + money(penaltyFor('penaltyWrongSpec')) + ' × ' + fmtMult(mult).replace('×', '') + '）' : '') + '；请核对物品尺寸与承重后再扫描。</div>' +
      '</div>';
  }

  function stageLabelsHtml(order) {
    var d = diffOfState(state);
    var mult = Number(d.penaltyMultiplier) || 1;
    var defs = labelsOf(order);
    var accepted = order.acceptedLabels || [];
    var doneCount = defs.filter(function (l) { return accepted.indexOf(l.id) !== -1; }).length;
    var remain = Math.max(0, defs.length - doneCount);

    var grid = defs.map(function (l) {
      var isDone = accepted.indexOf(l.id) !== -1;
      return '<div class="label-card tone-' + esc(l.tone || 'amber') + (isDone ? ' is-done' : '') + '" data-label-id="' + esc(l.id) + '">' +
        '<div class="lc-head">' +
          '<span class="lc-icon"><i class="bi ' + esc(l.icon || 'bi-tag') + '"></i></span>' +
          '<div class="lc-name"><b>' + esc(l.name || '') + '</b><small>' + esc(l.nameEn || '') + '</small></div>' +
          '<span class="lc-check">' + (isDone ? '<i class="bi bi-check-lg"></i>' : '') + '</span>' +
        '</div>' +
        '<div class="lc-hint"><i class="bi bi-info-circle"></i> ' + esc(l.hint || '扫描标签条码完成确认') + '</div>' +
        '<div class="lc-barcode-box"><img src="' + esc(barcodeImgUrl(l.barcodeUrl)) + '" alt="' + esc((l.name || '') + ' 标签条码') + '" loading="lazy" draggable="false"></div>' +
        '</div>';
    }).join('');

    return '<div class="stage stage-labels' + (doneCount > 0 ? ' has-done' : '') + '">' +
      stageHead('STEP 03 · APPLY LABELS', '按单<em>核对标签</em>，贴对每一张。', '扫描所需标签条码。每张标签只能确认一次；多贴、错贴或漏贴都会影响本单。', '<span class="labels-progress">已贴 <b>' + doneCount + '</b> / ' + defs.length + '</span>') +
      '<div class="label-grid">' + grid + '</div>' +
      '<div class="label-footer"><span><i class="bi bi-info-circle"></i> 还需 ' + remain + ' 张标签；请按订单要求逐一扫描确认。</span><span>错贴标签扣款 <b>−' + money(penaltyWithMult('penaltyWrongLabel', d)) + '</b>' + (mult !== 1 ? '（×' + fmtMult(mult).replace('×', '') + '）' : '') + '</span></div>' +
      '</div>';
  }

  /* 数字确认只读面板：输入与提交已迁移到扫码端九宫格弹窗，显示端仅展示要求值与等待状态，不渲染任何 input / 表单 / 按钮。 */
  function stageNumericHtml(order) {
    var d = diffOfState(state);
    var fields = numericFieldsOf(order);
    var digits = Number(d.confirmDigits) || 2;
    var mult = Number(d.penaltyMultiplier) || 1;
    var qtyPenalty = penaltyWithMult('penaltyWrongQty', d);
    var reqs = fields.map(function (f, idx) {
      var isCode = /confirm|code|digit/.test(String(f.key || '')) || /确认码/.test(String(f.label || ''));
      var hint = f.hint || (isCode ? '订单要求的 ' + digits + ' 位确认码' : '订单要求值');
      return '<div class="num-ro-item' + (isCode ? ' is-code' : '') + '" data-num-key="' + esc(f.key) + '">' +
        '<span class="nro-no">' + pad2(idx + 1) + '</span>' +
        '<span class="nro-label"><b>' + esc(f.label || f.key) + '</b><small>' + esc(hint) + '</small></span>' +
        '<span class="nro-value"><small>要求值</small><b>' + esc(String(f.value)) + '</b></span>' +
        '</div>';
    }).join('');
    var gridCls = 'num-ro-grid' + (fields.length >= 4 ? ' is-four' : (fields.length === 3 ? ' is-three' : ''));
    return '<div class="stage stage-numeric stage-numeric-ro" data-mode="readonly">' +
      stageHead('STEP 04 · CONFIRM ON SCANNER', '数字确认，<em>请在扫码端完成。</em>', '数字确认已迁移到扫码端九宫格弹窗，显示端仅展示要求值。请拿起扫码端，按下方要求值逐项输入并确认。', '<span class="rec-tag rec-tag-auto"><i class="bi bi-phone"></i> 九宫格 · ' + digits + ' 位确认码</span>') +
      '<div class="num-ro-hero">' +
        '<div class="nrh-visual" aria-hidden="true"><span class="nrh-ring"></span><span class="nrh-ring nrh-ring-2"></span><span class="nrh-phone"><i class="bi bi-phone-fill"></i></span><span class="nrh-dot nrh-dot-1"></span><span class="nrh-dot nrh-dot-2"></span><span class="nrh-dot nrh-dot-3"></span></div>' +
        '<div class="nrh-copy">' +
          '<span class="nrh-eyebrow"><span class="pulse-dot"></span> WAITING FOR SCANNER · 等待扫码端</span>' +
          '<h3>请在扫码端完成数字确认</h3>' +
          '<p class="nrh-wait">等待扫码端输入并确认<i class="nrh-ellipsis" aria-hidden="true"><span>.</span><span>.</span><span>.</span></i></p>' +
          '<p class="nrh-desc">扫码端会弹出<b>数字九宫格弹窗</b>；提交正确后本单自动完成，无需在网页上做任何输入。</p>' +
          '<div class="nrh-meta"><span><i class="bi bi-grid-3x3-gap-fill"></i> 九宫格弹窗</span><span><i class="bi bi-shield-lock"></i> 确认码 ' + digits + ' 位</span><span><i class="bi bi-list-ol"></i> 共 ' + fields.length + ' 项要求值</span></div>' +
        '</div>' +
      '</div>' +
      '<div class="num-ro-req">' +
        '<div class="nrr-head"><div><span class="nrr-kicker">ORDER REQUIREMENTS · 订单要求值</span><h4>按这些数字在扫码端确认</h4></div><span class="nrr-count">共 <b>' + fields.length + '</b> 项</span></div>' +
        '<div class="' + gridCls + '">' + reqs + '</div>' +
      '</div>' +
      '<div class="num-ro-tips">' +
        '<div class="nrt nrt-ok"><i class="bi bi-check-circle-fill"></i><span>扫码端提交正确：自动完成本单并计件入账 <b>+' + money(order.pieceAmount || 0) + '</b></span></div>' +
        '<div class="nrt nrt-warn"><i class="bi bi-exclamation-triangle-fill"></i><span>扫码端提交错误会触发扣款 <b>−' + money(qtyPenalty) + '</b>' + (mult !== 1 ? '（基础 ' + money(penaltyFor('penaltyWrongQty')) + ' × ' + fmtMult(mult).replace('×', '') + '）' : '') + '，请核对要求值后再输入。</span></div>' +
      '</div>' +
      '<div class="num-wait-bar"><span class="spinner"></span><span>正在等待扫码端提交…</span><i class="num-wait-line" aria-hidden="true"></i></div>' +
      '</div>';
  }

  function workspaceSignature(order) {
    if (!order) { return ''; }
    var fields = numericFieldsOf(order);
    var d = diffOfState(state);
    return [order.id, d.code, d.showRecommendation === false ? 'auto' : 'rec', order.stage || 'awaiting_order', (order.acceptedLabels || []).join(','), order.spec || '', fields.map(function (f) { return String(f.key) + '=' + String(f.value); }).join(',')].join('|');
  }

  function renderWorkspace(active) {
    var ws = byId('workspace');
    if (!ws) { return; }
    if (!active) {
      workspaceSig = '';
      workspaceOrderId = '';
      ws.innerHTML = '<div class="ws-panel panel"><div class="ws-empty"><span class="spinner"></span><span>全部包装任务已提交，正在结算本班账目…</span></div></div>';
      return;
    }
    var sig = workspaceSignature(active);
    if (sig === workspaceSig && ws.querySelector('.ws-panel')) { return; }
    workspaceSig = sig;
    workspaceOrderId = active.id;

    var d = diffOfState(state);
    var stage = active.stage || 'awaiting_order';
    var body = '';
    if (stage === 'awaiting_spec') { body = stageSpecHtml(active); }
    else if (stage === 'awaiting_labels') { body = stageLabelsHtml(active); }
    else if (stage === 'awaiting_numeric') { body = stageNumericHtml(active); }
    else { body = stageOrderHtml(active); }

    ws.innerHTML = '<div class="ws-panel panel" data-stage="' + esc(stage) + '" data-order-id="' + esc(active.id) + '">' +
      '<div class="ws-top">' +
        '<span class="ws-eyebrow"><i class="bi bi-upc-scan"></i> WORKSTATION A-07 <span class="sep">/</span> ' + esc(stageEyebrow(stage, d)) + '</span>' +
        '<span class="ws-order-pill"><span>' + esc(active.orderNo || '') + '</span><small>#' + pad2(active.seq) + '</small></span>' +
      '</div>' +
      stepFlowHtml(active, stage, d) +
      '<div class="ws-body"><div class="ws-stage">' + ticketHtml(active) + body + '</div></div>' +
      '</div>';
  }

  function renderGuide(active) {
    var box = byId('guidePanel');
    if (!box) { return; }
    var d = diffOfState(state);
    var autoMode = d.showRecommendation === false;
    var mult = Number(d.penaltyMultiplier) || 1;
    var stepLabels = stepLabelsFor(d);
    var stage = active ? (active.stage || 'awaiting_order') : 'awaiting_order';
    var cur = active ? (STAGE_INDEX[stage] != null ? STAGE_INDEX[stage] : 0) : 0;
    var defs = labelsOf(active);
    var hasLabels = defs.length > 0;
    var hasNumeric = numericFieldsOf(active).length > 0;
    var descs = [
      '扫描订单条码或输入订单号接入工位',
      autoMode ? '看尺寸与承重，自主判箱并扫描对应规格条码' : '看尺寸与承重，扫描推荐包装规格',
      hasLabels ? '按订单要求逐张扫描标签条码' : '本单无需标签，自动跳过',
      hasNumeric ? '在扫码端九宫格弹窗输入并确认' : '本单无需数字确认，自动跳过'
    ];
    var html = '<div class="panel-head"><div><span class="panel-eyebrow">QUICK GUIDE · 本单指引</span><h3>照着步骤扫，不慌。</h3></div></div><div class="guide-body"><div class="guide-steps">';
    stepLabels.forEach(function (label, i) {
      var cls = '';
      if (i < cur) { cls = 'is-done'; }
      else if (i === cur) { cls = 'is-active'; }
      else {
        if (i === 2 && !hasLabels) { cls = 'is-skip'; }
        if (i === 3 && !hasNumeric) { cls = 'is-skip'; }
      }
      html += '<div class="guide-step ' + cls + '"><span class="gs-no">' + (i < cur ? '<i class="bi bi-check-lg"></i>' : (i + 1)) + '</span><div><strong>' + label + '</strong><small>' + descs[i] + '</small></div></div>';
    });
    html += '</div>' +
      '<div class="guide-mode">' +
        (autoMode
          ? '<span class="gm-mode gm-auto"><i class="bi bi-compass"></i> 本班模式：<b>自主判箱，扫码确认</b></span>'
          : '<span class="gm-mode gm-rec"><i class="bi bi-stars"></i> 本班模式：<b>系统推荐，扫码确认</b></span>') +
        '<span class="gm-num"><i class="bi bi-phone"></i> 数字确认：<b>扫码端九宫格确认</b></span>' +
      '</div>' +
      '<div class="guide-tip"><b>节奏提示</b>　先看清物品与订单，再下扫码枪；不确定时慢一秒，比扫错扣款更划算。</div>' +
      '<div class="guide-penalty">' +
        '<div class="guide-penalty-head"><span>本班扣款 · ' + esc(d.name) + '</span><b>' + fmtMult(d.penaltyMultiplier) + '</b></div>' +
        '<span>错码 <b>' + money(penaltyWithMult('penaltyWrongCode', d)) + '</b></span>' +
        '<span>错规格 <b>' + money(penaltyWithMult('penaltyWrongSpec', d)) + '</b></span>' +
        '<span>错标签 <b>' + money(penaltyWithMult('penaltyWrongLabel', d)) + '</b></span>' +
        '<span>错订单 <b>' + money(penaltyWithMult('penaltyWrongOrder', d)) + '</b></span>' +
        '<span>数字错误 <b>' + money(penaltyWithMult('penaltyWrongQty', d)) + '</b></span>' +
      '</div>' +
      '</div>';
    box.innerHTML = html;
  }

  function renderPlaying(next, justCompleted, isInitial) {
    document.body.dataset.difficulty = diffOfState(next).code;
    renderShift(next);
    renderOrders(next, justCompleted || {});
    renderFeed(next, isInitial);
    var active = activeOrderOf(next);
    renderWorkspace(active);
    renderGuide(active);
  }

  /* ==========================================================================
     音画反馈 & 事件派发
     ========================================================================== */
  function showScanFeedback(type, icon, title, message, amount) {
    if (fbTimer) { clearTimeout(fbTimer); fbTimer = 0; }
    if (fbNode && fbNode.parentNode) { fbNode.parentNode.removeChild(fbNode); }
    var cls = type === 'error' ? ' is-error' : (type === 'info' ? ' is-info' : '');
    var html = '<div class="scan-feedback' + cls + '" role="status" aria-live="polite">' +
      '<span class="sf-icon"><i class="bi ' + icon + '"></i></span>' +
      '<div class="sf-body"><b></b><span></span></div>' +
      (amount ? '<span class="sf-amount"></span>' : '') +
      '</div>';
    fbNode = PS.el(html);
    fbNode.querySelector('.sf-body b').textContent = title || '';
    fbNode.querySelector('.sf-body span').textContent = message || '';
    if (amount) { fbNode.querySelector('.sf-amount').textContent = amount; }
    document.body.appendChild(fbNode);
    var ttl = type === 'error' ? 3200 : 2800;
    fbTimer = setTimeout(function () {
      if (fbNode && fbNode.parentNode) { fbNode.parentNode.removeChild(fbNode); }
      fbNode = null;
      fbTimer = 0;
    }, ttl);
  }

  function pulseWorkspace(cls) {
    var panel = document.querySelector('#workspace .ws-panel');
    if (!panel) { return; }
    panel.classList.remove('fx-ok', 'fx-err');
    void panel.offsetWidth;
    panel.classList.add(cls);
    setTimeout(function () { if (panel) { panel.classList.remove(cls); } }, 950);
  }

  function dispatchEvents(newEvents, opts) {
    opts = opts || {};
    if (!newEvents || !newEvents.length) { return; }
    var isFinishing = !!opts.finishing || !!(state && state.status === 'Finished');
    var batchHasDone = newEvents.some(function (e) { return e.type === 'order_completed' || e.type === 'settled'; });

    newEvents.forEach(function (ev) {
      switch (ev.type) {
        case 'connected':
          PS.sound.play('connect');
          PS.toast({ type: 'success', title: '扫码端已连接', message: '设备握手成功，订单已自动接入。', icon: 'bi-plug-fill' });
          showScanFeedback('success', 'bi-plug-fill', '扫码端已连接', '设备握手成功，自动接单开启');
          break;

        case 'order_ok': {
          var oo = orderFromEvent(ev);
          PS.sound.play('scan_ok');
          PS.toast({ type: 'success', title: '订单已识别', message: oo ? (oo.orderNo + ' · ' + oo.name) : '订单已进入包装工位。', icon: 'bi-upc-scan' });
          showScanFeedback('success', 'bi-upc-scan', '订单条码已识别', oo ? (oo.orderNo + ' · ' + oo.name) : '订单已进入工位');
          pulseWorkspace('fx-ok');
          break;
        }

        case 'spec_ok': {
          if (batchHasDone) { break; }
          PS.sound.play('scan_ok');
          PS.toast({ type: 'success', title: '包装规格已确认', message: '箱型与物品匹配，继续完成后续校验。', icon: 'bi-box-seam' });
          showScanFeedback('success', 'bi-box-seam', '包装规格已确认', '箱型与物品匹配');
          pulseWorkspace('fx-ok');
          break;
        }

        case 'label_ok': {
          if (batchHasDone) { break; }
          var lmsg = safeText(ev.message || '标签校验通过，继续完成剩余要求。');
          PS.sound.play('label_ok');
          PS.toast({ type: 'success', title: '标签已确认', message: lmsg, icon: 'bi-tag-fill' });
          showScanFeedback('success', 'bi-tag-fill', '标签已确认', lmsg);
          pulseWorkspace('fx-ok');
          break;
        }

        case 'order_completed': {
          if (isFinishing) { break; }
          var co = orderFromEvent(ev);
          var amtText = '+' + money(Math.abs(Number(ev.amount) || 0));
          PS.sound.play('order_complete');
          PS.toast({
            type: 'success', title: '包装完成 · 计件入账', icon: 'bi-check2-circle',
            message: co ? (co.orderNo + ' · ' + co.name + ' 已通过校验，下一单已就绪。') : '本单已通过校验，下一单已就绪。',
            amount: amtText
          });
          showScanFeedback('success', 'bi-check2-circle', '包装完成', co ? (co.orderNo + ' · ' + co.name) : '计件入账', amtText);
          try { PS.confetti(36); } catch (e) { /* noop */ }
          pulseWorkspace('fx-ok');
          break;
        }

        case 'settled': {
          var g = state.grade || computeGrade(state || {});
          var gm = GRADE_META[g] || GRADE_META.B;
          PS.sound.play('settlement');
          PS.toast({
            type: 'gold', title: '全部订单完成 · 结算完成', icon: 'bi-stars',
            message: '净收入 ' + money((state && state.net) || 0) + ' · 综合评级 ' + g + ' ' + gm.label
          });
          showScanFeedback('success', 'bi-stars', '班次结算完成', '净收入 ' + money((state && state.net) || 0) + ' · 评级 ' + g, eventAmountText(ev));
          try { PS.confetti(72); } catch (e) { /* noop */ }
          break;
        }

        case 'deducted': {
          var se = safeEvent(ev);
          var damt = '−' + money(Math.abs(Number(ev.amount) || 0));
          PS.sound.play('scan_error');
          setTimeout(function () { PS.sound.play('deduction'); }, 170);
          PS.toast({ type: 'error', title: se.title, message: se.message, amount: damt, icon: 'bi-exclamation-triangle-fill' });
          showScanFeedback('error', 'bi-exclamation-triangle-fill', se.title, se.message, damt);
          pulseWorkspace('fx-err');
          break;
        }

        case 'abandoned':
        default:
          break;
      }
    });
  }

  /* ==========================================================================
     FINISHED — 结算
     ========================================================================== */
  function finishOrdersHtml(next) {
    var orders = (next.orders || []).slice().sort(function (a, b) { return (a.seq || 0) - (b.seq || 0); });
    var head = '<div class="fot-head"><span></span><span>物品 / 订单</span><span>规格</span><span>净计件</span></div>';
    if (!orders.length) { return head + '<div class="ledger-empty">本班暂无包装记录。</div>'; }
    var rows = orders.map(function (o) {
      var piece = Number(o.pieceAmount) || 0;
      var pen = Number(o.penaltyAmount) || 0;
      var net = piece - pen;
      return '<div class="fot-row">' +
        '<div class="fot-thumb"><img src="' + esc(o.image || '') + '" alt="' + esc(o.name || '') + '" loading="lazy"></div>' +
        '<div class="fot-main"><b>' + esc(o.name || '') + '</b><small>' + esc(o.orderNo || '') + ' · ' + esc(o.sku || '') + '</small></div>' +
        '<div class="fot-spec"><span class="tag tag-amber">' + (o.spec ? (esc(o.spec) + ' · ' + esc(o.specName || '')) : '待判箱') + '</span></div>' +
        '<div class="fot-net"><b class="' + (pen > 0 ? 'has-pen' : '') + '">' + money(net) + '</b>' + (pen > 0 ? '<small>扣款 −' + money(pen) + '</small>' : '') + '</div>' +
        '</div>';
    }).join('');
    return head + rows;
  }

  function finishLedgerHtml(next) {
    var orders = next.orders || [];
    var events = (next.events || []).filter(function (e) { return e.type === 'order_completed' || e.type === 'deducted'; });
    var rows = [];
    events.forEach(function (ev) {
      var o = orders.filter(function (x) { return x.id === ev.orderId; })[0] || null;
      if (ev.type === 'order_completed') {
        rows.push('<div class="ledger-row is-earn">' +
          '<span class="ledger-icon"><i class="bi bi-plus-lg"></i></span>' +
          '<div class="ledger-info"><b>计件入账 · ' + esc(o ? o.name : '包装完成') + '</b><small>' + esc((o ? o.orderNo : '—') + ' · ' + (o ? (o.spec ? (o.spec + ' ' + (o.specName || '')) : '包装校验通过') : '包装校验通过')) + '</small></div>' +
          '<span class="ledger-amt">+' + money(Math.abs(Number(ev.amount) || 0)) + '</span>' +
          '</div>');
      } else {
        var se = safeEvent(ev);
        var title = String(se.title || '违规扣款').replace(' · 扣款', '');
        rows.push('<div class="ledger-row is-pen">' +
          '<span class="ledger-icon"><i class="bi bi-dash-lg"></i></span>' +
          '<div class="ledger-info"><b>' + esc(title) + '</b><small>' + esc((o ? o.orderNo + ' · ' : '') + se.message) + '</small></div>' +
          '<span class="ledger-amt">−' + money(Math.abs(Number(ev.amount) || 0)) + '</span>' +
          '</div>');
      }
    });
    rows.push('<div class="ledger-row is-settle">' +
      '<span class="ledger-icon"><i class="bi bi-wallet2"></i></span>' +
      '<div class="ledger-info"><b>实得净收入</b><small>计件 ' + money(next.earned || 0) + ' − 违规扣款 ' + money(next.deducted || 0) + ' · 共 ' + (next.penaltyCount || 0) + ' 次扣款</small></div>' +
      '<span class="ledger-amt">' + money(next.net || 0) + '</span>' +
      '</div>');
    return rows.join('');
  }

  function renderFinished(next) {
    var grade = next.grade || computeGrade(next);
    var meta = GRADE_META[grade] || GRADE_META.B;
    var d = diffOfState(next);
    document.body.dataset.difficulty = d.code;
    var card = document.querySelector('.finish-grade-card');
    if (card) { card.dataset.grade = grade; }
    setText('finishGrade', grade);
    setText('finishGradeLabel', meta.label);
    setText('finishGradeDesc', meta.desc);

    var stars = '';
    for (var i = 0; i < 5; i++) {
      stars += '<i class="bi bi-star-fill' + (i < meta.stars ? '' : ' off') + '"></i>';
    }
    var starsEl = byId('finishStars');
    if (starsEl) { starsEl.innerHTML = stars; }

    var orders = next.orders || [];
    var completed = Number(next.completedOrders) || 0;
    var total = Number(next.totalOrders) || 0;
    var finishedAt = next.finishedAtUtc || '';
    var shortId = String(next.id || '').slice(-6).toUpperCase();

    setText('finishSub', '全部 ' + completed + ' 单已完成包装与校验（' + d.name + ' · 扣款 ' + fmtMult(d.penaltyMultiplier) + '），账目已结算。');
    var diffBadge = byId('finishDiffBadge');
    if (diffBadge) {
      diffBadge.setAttribute('data-diff', d.code);
      diffBadge.innerHTML = '<i class="bi ' + esc(DIFF_ICONS[d.code] || 'bi-stars') + '"></i> ' + esc(d.name + ' · ' + d.nameEn);
    }
    var slipDiff = byId('finishPayslipDiff');
    if (slipDiff) {
      slipDiff.setAttribute('data-diff', d.code);
      slipDiff.textContent = d.name + ' · ' + d.nameEn;
    }
    var diffMeta = byId('finishDiffMeta');
    if (diffMeta) {
      diffMeta.textContent = '本班难度：' + d.name + ' · ' + diffModeText(d) + ' · 扣款 ' + fmtMult(d.penaltyMultiplier) + ' · 确认码 ' + d.confirmDigits + ' 位';
    }
    setText('finishDate', finishedAt ? PS.fmtDateTime(finishedAt) : '—');
    setText('finishRoundShort', '#' + (shortId || '——'));
    setText('finishOrderCount', completed + ' 单');
    setText('finishEarned', '+' + money(next.earned || 0));
    setText('finishDeductCount', (next.penaltyCount || 0) + ' 次');
    setText('finishDeduction', '−' + money(next.deducted || 0));
    setText('finishNet', money(next.net || 0));
    setText('finishDuration', PS.fmtClock(next.durationSeconds || 0));
    setText('finishAccuracy', pctText(next.accuracyPct != null ? next.accuracyPct : 100));
    setText('finishOrderKpi', completed + ' / ' + total);
    setText('finishPieceKpi', '+' + money(next.earned || 0));
    setText('finishRecordCount', String(orders.length));

    var orderList = byId('finishOrderList');
    if (orderList) { orderList.innerHTML = finishOrdersHtml(next); }
    var ledger = byId('finishLedger');
    if (ledger) { ledger.innerHTML = finishLedgerHtml(next); }
  }

  /* ==========================================================================
     HUB（SignalR）+ 轮询兜底
     ========================================================================== */
  async function resetHub() {
    var conn = hub;
    hub = null;
    hubJoinedFor = '';
    hubConnected = false;
    hubStarting = false;
    if (!conn) { return; }
    try { conn.onclose(function () { }); } catch (e) { /* noop */ }
    try { await conn.stop(); } catch (e) { /* noop */ }
  }

  function ensureHub() {
    if (!sessionId || (activeView !== 'lobby' && activeView !== 'playing')) { return; }
    if (hub && hubJoinedFor === sessionId) {
      if (hub.state === 'Disconnected' && !hubStarting) { startHub(hub); }
      return;
    }
    if (hubStarting) { return; }
    startHub(null);
  }

  async function startHub(existing) {
    if (hubStarting || !sessionId) { return; }
    if (typeof window.signalR === 'undefined' || !window.signalR.HubConnectionBuilder) { return; }
    hubStarting = true;
    var sid = sessionId;
    var conn = existing;
    try {
      if (!conn) {
        if (hub) {
          try { hub.onclose(function () { }); await hub.stop(); } catch (e) { /* noop */ }
        }
        if (sessionId !== sid) { return; }
        conn = new window.signalR.HubConnectionBuilder()
          .withUrl('/packSortHub')
          .withAutomaticReconnect([0, 1500, 3000, 6000, 10000])
          .configureLogging(window.signalR.LogLevel.None)
          .build();
        hub = conn;
        hubJoinedFor = '';
        conn.on('StateUpdated', function (next) {
          if (!next || !next.id || next.id !== sessionId) { return; }
          applyState(next);
        });
        conn.onreconnecting(function () {
          if (hub === conn) { hubConnected = false; updateOnline(); }
        });
        conn.onreconnected(async function () {
          if (hub !== conn || sessionId !== sid) { return; }
          hubConnected = true;
          try {
            await conn.invoke('JoinSession', sid, 'display', null);
            hubJoinedFor = sid;
          } catch (e) { /* 轮询兜底 */ }
          pullStateOnce();
        });
        conn.onclose(function () {
          if (hub !== conn) { return; }
          hub = null;
          hubConnected = false;
          hubJoinedFor = '';
          updateOnline();
          if (activeView === 'lobby' || activeView === 'playing') {
            setTimeout(function () {
              if (activeView === 'lobby' || activeView === 'playing') { ensureHub(); }
            }, 2500);
          }
        });
      }
      if (conn.state === 'Disconnected') { await conn.start(); }
      if (hub !== conn || sessionId !== sid) { return; }
      hubConnected = true;
      await conn.invoke('JoinSession', sid, 'display', null);
      hubJoinedFor = sid;
    } catch (e) {
      if (hub === conn && activeView !== 'landing') {
        setTimeout(function () {
          if (activeView === 'lobby' || activeView === 'playing') { ensureHub(); }
        }, 2500);
      }
    } finally {
      hubStarting = false;
    }
  }

  async function pullStateOnce() {
    if (!sessionId || activeView === 'landing' || activeView === 'finished' || activeView === 'loading') { return; }
    var sid = sessionId;
    try {
      var next = await PS.apiGet('/sessions/' + encodeURIComponent(sid) + '/state');
      if (sid !== sessionId) { return; }
      if (next && next.id === sid) {
        applyState(next);
        ensureHub();
      }
    } catch (e) {
      if (sid !== sessionId) { return; }
      if (e && e.status === 404) {
        sessionId = '';
        connection = null;
        setUrlSession('');
        await goHome();
        PS.toast({ type: 'info', title: '班次已失效', message: '这班状态已不存在，已为你返回大厅。', icon: 'bi-clock-history' });
      }
    }
  }

  function pollNow() {
    if (document.hidden || !sessionId) { return; }
    if (activeView !== 'lobby' && activeView !== 'playing') { return; }
    pullStateOnce();
  }

  /* ==========================================================================
     本机演练抽屉
     ========================================================================== */
  async function openDemo() {
    if (demoPreparing) { return; }
    if (activeView === 'landing') {
      demoPreparing = true;
      try { await createNewSession(selectedDifficulty); } finally { demoPreparing = false; }
      if (activeView === 'landing') { return; }
    }
    if (activeView === 'finished') {
      PS.toast({ type: 'info', title: '本班已结束', message: '再来一班后即可开启本机双端演练。' });
      return;
    }
    if (activeView !== 'lobby' && activeView !== 'playing') { return; }
    if (!connection || !connection.scanUrl) {
      PS.toast({ type: 'info', title: '扫码端尚未就绪', message: '正在为班次准备扫码链接，请稍后再试。' });
      return;
    }
    PS.sound.play('click');
    var frame = byId('demoFrame');
    if (frame) { frame.src = connection.scanUrl; }
    var openTab = byId('demoOpenTab');
    if (openTab) { openTab.href = connection.scanUrl; }
    var drawer = byId('demoDrawer');
    if (drawer) {
      drawer.classList.add('is-open');
      drawer.setAttribute('aria-hidden', 'false');
    }
    document.body.classList.add('demo-open');
    demoOpen = true;
    updateDemoMeta();
  }

  function reloadDemo() {
    if (!demoOpen || !connection || !connection.scanUrl) { return; }
    var frame = byId('demoFrame');
    if (!frame) { return; }
    try {
      var u = new URL(connection.scanUrl, location.origin);
      u.searchParams.set('_ts', String(Date.now()));
      frame.src = u.toString();
    } catch (e) {
      frame.src = connection.scanUrl;
    }
  }

  /* ==========================================================================
     事件绑定 & 启动
     ========================================================================== */
  function on(id, evt, handler) {
    var el = typeof id === 'string' ? byId(id) : id;
    if (el) { el.addEventListener(evt, handler); }
  }

  async function copyText(text, okMsg) {
    if (!text) { PS.toast({ type: 'info', title: '暂无可复制内容', message: '请稍候再试。' }); return; }
    var ok = false;
    try { ok = await PS.copyText(text); } catch (e) { ok = false; }
    if (ok) {
      PS.toast({ type: 'success', title: '已复制', message: okMsg || '已复制到剪贴板。', icon: 'bi-clipboard-check', duration: 1800 });
    } else {
      PS.toast({ type: 'error', title: '复制失败', message: '请手动选中文本并复制。', icon: 'bi-clipboard-x', duration: 2200 });
    }
  }

  function bindEvents() {
    on('btnStart', 'click', function () { createNewSession(selectedDifficulty); });
    on('btnPlayAgain', 'click', function () { createNewSession(currentPlayDifficulty()); });
    on('btnLobbyBack', 'click', function () { PS.sound.play('click'); goHome(); });
    on('btnFinishHome', 'click', function () { PS.sound.play('click'); goHome(); });
    on('btnLobbyAbandon', 'click', abandonCurrent);
    on('btnPlayAbandon', 'click', abandonCurrent);

    on('btnDemo', 'click', openDemo);
    on('btnPlayDemo', 'click', openDemo);
    on('btnDemoToggle', 'click', openDemo);
    on('demoClose', 'click', function () { PS.sound.play('click'); closeDemo(); });
    on('demoReload', 'click', reloadDemo);

    on('copyRoom', 'click', function () {
      var code = (state && state.roomCode) || (connection && connection.roomCode) || '';
      copyText(code, '房间码 ' + code + ' 已复制。');
    });
    on('copyScanLink', 'click', function () {
      var url = (connection && connection.scanUrl) || '';
      copyText(url, '扫码端连接链接已复制。');
    });

    on('qrWrap', 'click', function () {
      if (activeView !== 'lobby' || !sessionId) { return; }
      PS.sound.play('click');
      qrShownFor = '';
      qrLoading = false;
      loadQr(true);
    });

    on('soundToggle', 'click', function () {
      PS.sound.toggle();
      syncSoundButton();
      if (PS.sound.isEnabled()) { PS.sound.play('click'); }
    });

    var slot = byId('resumeSlot');
    if (slot) {
      slot.addEventListener('click', function (e) {
        var target = e.target && e.target.closest ? e.target.closest('[data-resume]') : null;
        if (target) { loadSession(target.getAttribute('data-resume')); }
      });
    }

    /* 难度卡：未解锁不能选；已解锁点击后切换选择并刷新摘要、费率与罚金。 */
    var diffCards = byId('difficultyCards');
    if (diffCards) {
      diffCards.addEventListener('click', function (e) {
        var card = e.target && e.target.closest ? e.target.closest('.diff-card') : null;
        if (!card) { return; }
        var code = normalizeDiffCode(card.getAttribute('data-diff'));
        var d = difficultyByCode(code);
        if (d.unlocked === false) {
          PS.sound.play('error');
          PS.toast({ type: 'info', title: '难度尚未解锁', message: d.name + '：' + (d.unlockHint || '请先完成前一难度'), icon: 'bi-lock-fill' });
          return;
        }
        if (selectedDifficulty === code) { return; }
        PS.sound.play('click');
        selectedDifficulty = code;
        renderLanding();
      });
    }

    document.addEventListener('visibilitychange', function () {
      if (!document.hidden && sessionId && (activeView === 'lobby' || activeView === 'playing')) {
        pullStateOnce();
      }
    });
  }

  async function boot() {
    try {
      sessionId = INIT.sessionId || new URLSearchParams(location.search).get('session') || '';
      bindEvents();
      syncSoundButton();
      await refreshOverview(false);
      renderLanding();
      if (!pollTimer) { pollTimer = setInterval(pollNow, 2500); }
      if (sessionId) {
        loadSession(sessionId);
      } else {
        showView('landing');
      }
    } catch (e) {
      try {
        showView('landing');
        renderLanding();
        PS.toast({ type: 'error', title: '页面初始化异常', message: '请刷新页面重试。' });
      } catch (e2) { /* noop */ }
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
