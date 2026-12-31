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
  var SPEC_ORDER = ['XS', 'S', 'PADDED', 'TUBE', 'BAG', 'DOC', 'M', 'L', 'XL', 'XXL', 'COOL', 'CRATE', 'HAZ', 'GIFT', 'LUX', 'MEGA'];

  var FALLBACK_SPECS = [
    { code: 'XS', name: '迷你号', nameEn: 'MINI', dimText: '16 × 14 × 9 cm', dimsCm: [16, 14, 9], maxWeightKg: 0.8, material: '三层瓦楞', tone: 'pink', tagline: '随身小件 · 轻巧防护' },
    { code: 'S', name: '小号', nameEn: 'SMALL', dimText: '22 × 16 × 10 cm', dimsCm: [22, 16, 10], maxWeightKg: 1.5, material: '三层瓦楞', tone: 'mint', tagline: '轻巧小件 · 标准防护' },
    { code: 'PADDED', name: '气泡信封', nameEn: 'PADDED MAILER', dimText: '34 × 26 × 8 cm', dimsCm: [34, 26, 8], maxWeightKg: 1, material: '共挤气泡膜 + 防水层', tone: 'mint', tagline: '扁平小件 · 缓冲防水' },
    { code: 'TUBE', name: '圆筒', nameEn: 'POSTAL TUBE', dimText: '65 × 14 × 14 cm', dimsCm: [65, 14, 14], maxWeightKg: 1.2, material: '加厚牛皮纸筒 + 端盖', tone: 'amber', tagline: '卷轴画稿 · 防压防折' },
    { code: 'BAG', name: '软包', nameEn: 'MAILER', dimText: '35 × 28 × 6 cm', dimsCm: [35, 28, 6], maxWeightKg: 1.2, material: '共挤气泡膜', tone: 'cyan', tagline: '软包小件 · 轻便防潮' },
    { code: 'DOC', name: '文件封', nameEn: 'DOCUMENT MAILER', dimText: '40 × 30 × 4 cm', dimsCm: [40, 30, 4], maxWeightKg: 1, material: '牛皮纸气泡信封', tone: 'amber', tagline: '文件证照 · 防折防潮' },
    { code: 'M', name: '中号', nameEn: 'MEDIUM', dimText: '30 × 20 × 15 cm', dimsCm: [30, 20, 15], maxWeightKg: 4, material: '三层瓦楞', tone: 'amber', tagline: '日常主力 · 通用箱型' },
    { code: 'L', name: '大号', nameEn: 'LARGE', dimText: '40 × 30 × 20 cm', dimsCm: [40, 30, 20], maxWeightKg: 8, material: '五层加强瓦楞', tone: 'blue', tagline: '大件稳固 · 加强承重' },
    { code: 'XL', name: '加大号', nameEn: 'EXTRA LARGE', dimText: '60 × 40 × 30 cm', dimsCm: [60, 40, 30], maxWeightKg: 15, material: '五层加强瓦楞 + 护角', tone: 'violet', tagline: '超大重货 · 护角加固' },
    { code: 'XXL', name: '超大号', nameEn: 'JUMBO', dimText: '80 × 60 × 50 cm', dimsCm: [80, 60, 50], maxWeightKg: 25, material: '五层加强瓦楞 + 护角 + 打包带', tone: 'gold', tagline: '巨件重货 · 全面加固' },
    { code: 'COOL', name: '冷链保温箱', nameEn: 'COLD CHAIN BOX', dimText: '50 × 40 × 40 cm', dimsCm: [50, 40, 40], maxWeightKg: 12, material: 'EPS 保温层 + 冰袋 + 铝箔', tone: 'cyan', tagline: '生鲜冷链 · 恒温保鲜' },
    { code: 'CRATE', name: '加固木箱', nameEn: 'WOODEN CRATE', dimText: '70 × 50 × 40 cm', dimsCm: [70, 50, 40], maxWeightKg: 32, material: '实木框架 + 防震内衬 + 钢带', tone: 'gold', tagline: '精密重货 · 木箱加固' },
    { code: 'HAZ', name: '危品专用箱', nameEn: 'HAZMAT BOX', dimText: '45 × 35 × 30 cm', dimsCm: [45, 35, 30], maxWeightKg: 10, material: '阻燃隔层 + 防漏吸附 + 危标', tone: 'red', tagline: '危险品 · 阻燃防漏' },
    { code: 'GIFT', name: '礼品礼盒', nameEn: 'GIFT BOX', dimText: '38 × 28 × 18 cm', dimsCm: [38, 28, 18], maxWeightKg: 5, material: '硬质礼盒 + 缎带 + 缓冲内衬', tone: 'pink', tagline: '礼赠好物 · 体面开箱' },
    { code: 'LUX', name: '贵重品保险箱', nameEn: 'LUXURY VAULT', dimText: '45 × 35 × 25 cm', dimsCm: [45, 35, 25], maxWeightKg: 8, material: '防篡改箱体 + 锁扣 + 防震内衬', tone: 'violet', tagline: '贵重物品 · 防篡改' },
    { code: 'MEGA', name: '巨无霸托盘箱', nameEn: 'MEGA PALLET', dimText: '100 × 80 × 70 cm', dimsCm: [100, 80, 70], maxWeightKg: 40, material: '蜂窝板 + 托盘 + 缠绕膜', tone: 'red', tagline: '巨件重货 · 托盘加固' }
  ];

  var FALLBACK_SETTINGS = {
    pieceRateXS: 4, pieceRateS: 5, pieceRateBAG: 4.5, pieceRateM: 6, pieceRateDOC: 5.5,
    pieceRateL: 7.5, pieceRateXL: 9, pieceRateXXL: 12, pieceRateCRATE: 14, pieceRateMEGA: 16,
    pieceRatePADDED: 4.8, pieceRateTUBE: 5.2, pieceRateCOOL: 11, pieceRateHAZ: 13, pieceRateGIFT: 10, pieceRateLUX: 15,
    penaltyWrongCode: 1, penaltyWrongSpec: 2, penaltyWrongLabel: 1.5, penaltyWrongOrder: 2, penaltyWrongQty: 1,
    ordersPerRound: 6
  };

  /* 难度兜底：与 GET /PackSort/api/overview 的 difficulties[] 对齐；服务端缺字段时用这里的值补齐。 */
  var DIFF_ORDER = ['basic', 'advanced', 'master'];
  var DIFF_ICONS = { basic: 'bi-compass', advanced: 'bi-lightning-charge-fill', master: 'bi-mortarboard-fill' };
  var DIFF_SPEC_CODES = {
    basic: ['XS', 'S', 'PADDED', 'TUBE', 'M', 'L', 'XL', 'XXL'],
    advanced: ['XS', 'S', 'PADDED', 'TUBE', 'BAG', 'DOC', 'M', 'L', 'XL', 'XXL', 'COOL', 'MEGA'],
    master: ['XS', 'S', 'PADDED', 'TUBE', 'BAG', 'DOC', 'M', 'L', 'XL', 'XXL', 'COOL', 'CRATE', 'HAZ', 'GIFT', 'LUX', 'MEGA']
  };
  var SPEC_TIER = {
    XS: 'basic', S: 'basic', PADDED: 'basic', TUBE: 'basic', M: 'basic', L: 'basic', XL: 'basic', XXL: 'basic',
    BAG: 'advanced', DOC: 'advanced', COOL: 'advanced', MEGA: 'advanced',
    CRATE: 'master', HAZ: 'master', GIFT: 'master', LUX: 'master'
  };
  var TIER_RANK = { basic: 0, advanced: 1, master: 2 };
  var TIER_NAME = { basic: '基础班', advanced: '进阶班', master: '大师班' };
  var DIFF_INCIDENTS = { basic: 2, advanced: 4, master: 5 };
  var MATERIAL_ORDER = ['digital', 'physical', 'goods'];
  var MATERIAL_META = {
    digital: {
      code: 'digital', name: '数字物料', nameEn: 'DIGITAL', icon: 'bi-phone-fill',
      desc: '订单、规格与标签条码都在显示端呈现，扫码端直接扫屏。',
      tip: '显示端展示全部条码，扫码端直接扫屏。',
      short: '数字物料 · 扫码端扫屏'
    },
    physical: {
      code: 'physical', name: '实体物料', nameEn: 'PHYSICAL', icon: 'bi-printer-fill',
      desc: '显示端全程不显示任何条码；请打印订单条码页与实体卡，扫码端扫纸质条码。',
      tip: '显示端全程不显示条码，请使用打印的订单条码页与实体卡。',
      short: '实体物料 · 显示端不显示条码'
    }
    ,
    goods: {
      code: 'goods', name: '仅商品条码', nameEn: 'GOODS ONLY', icon: 'bi-upc-scan',
  desc: '只显示每单的商品条码，订单、规格、标签等其他条码都不显示；扫商品码接单后，在显示端依次点选箱型、逐张点击确认标签卡，若有数字项仅展示只读要求值，数字在扫码端九宫格确认。',
  tip: '仅商品条码模式：只显示每单的商品条码；接单后在显示端点选箱型、逐张点击确认标签卡；若有数字项仅展示只读要求值（不显示任何其他条码）。',
      short: '仅商品条码 · 只显示商品条码'
    }
  };
  /* 限时模式：不限时 / 5 分钟 / 10 分钟（三选一）。 */
  var TIMED_ORDER = [0, 5, 10];
  var TIME_LIMIT_META = {
    0: { label: '不限时', name: '不限时', desc: '做完本局全部订单', icon: 'bi-infinity' },
    5: { label: '5 分钟', name: '限时 5 分钟', desc: '扫码端连接后开始计时', icon: 'bi-stopwatch' },
    10: { label: '10 分钟', name: '限时 10 分钟', desc: '扫码端连接后开始计时', icon: 'bi-stopwatch' }
  };
  var FALLBACK_DIFFS = [
    {
      code: 'basic', name: '基础班', nameEn: 'FOUNDATION', tagline: '入门带教 · 系统推荐箱型',
      description: '系统会标出推荐箱型与理由；货品扩至 36 种，先把接单、判箱、贴标、数字确认的完整链路走顺，并迎接第一波 AI 突发事件。',
      tone: 'mint', orderOffset: 0, specCount: 8, labelCount: 10, itemCount: 36, timedOrderTarget: 24,
      showRecommendation: true, penaltyMultiplier: 1, confirmDigits: 2, extraNumericFields: 0,
      unlocked: true, completed: false, unlockHint: ''
    },
    {
      code: 'advanced', name: '进阶班', nameEn: 'ADVANCED', tagline: '自主判箱 · 更多物料',
      description: '推荐箱型下线，需要自己按尺寸与限重判箱；货品扩至 73 种，新增软包、冷链保温箱与巨无霸托盘箱，数字项更多，也可能迎来连环 AI 事件。',
      tone: 'amber', orderOffset: 2, specCount: 12, labelCount: 16, itemCount: 73, timedOrderTarget: 30,
      showRecommendation: false, penaltyMultiplier: 1.25, confirmDigits: 2, extraNumericFields: 1,
      unlocked: false, completed: false, unlockHint: '完成基础班任意一局后解锁'
    },
    {
      code: 'master', name: '大师班', nameEn: 'MASTER', tagline: '盲判多码 · 突发连环',
      description: '在自主判箱之上再加文件封、加固木箱、危品箱、礼盒与保险箱；108 种货品全量开放，最多四项数字、三位确认码，每一步都要稳。',
      tone: 'violet', orderOffset: 4, specCount: 16, labelCount: 24, itemCount: 108, timedOrderTarget: 36,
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
  var aiTickTimer = 0;
  var pollTimer = 0;
  var fbTimer = 0;
  var fbNode = null;
  var workspaceSig = '';
  var workspaceOrderId = '';
  /* R5：仅商品条码模式的「显示端点击确认」运行态（点选箱型 / 展示规格条码 / 点击标签卡）。 */
  var workspaceStage = '';
  var workspaceBusy = false;
  var judgePicked = '';
  var feedInitialized = false;
  var feedSeen = {};
  var busyCreate = false;
  var demoOpen = false;
  var demoPreparing = false;
  var finishing = false;
var selectedDifficulty = 'basic';
var selectedMaterialMode = 'digital';
var selectedTimeLimit = 0;
/* 首次进入 Landing（或回到 Landing）时跟随当前进行中的对局；用户一旦手动点选难度/物料模式，就不再被 overview 覆盖。 */
var selectionTouched = false;
  var lbTimeLimit = 5;
  var lbDifficulty = 'all';
  var lbData = null;
  var lbLoadedKey = '';
  var lbLoading = false;
  var lbError = false;
  var lbReqSeq = 0;
  var finishLbReq = 0;
  var timeoutKickAt = 0;
  var scrollLbOnHome = false;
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
      .replace(/\b(?:PSORD|PSSPEC|PSLABEL|PSNUM|PSSKU):[A-Za-z0-9_\-]+/g, '条码')
      .replace(/PSORD|PSSPEC|PSLABEL|PSNUM|PSSKU/g, '条码');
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
    return found || FALLBACK_SPECS.filter(function (s) { return s.code === 'M'; })[0] || FALLBACK_SPECS[0];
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
      d.timedOrderTarget = Number(d.timedOrderTarget) || fb.timedOrderTarget;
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

  /* ---------- 物料模式（数字物料 / 实体物料 / 仅商品条码）工具 ---------- */
  function normalizeMaterialMode(mode) {
    var m = String(mode == null ? '' : mode).trim().toLowerCase();
    if (m === 'physical') { return 'physical'; }
    if (m === 'goods') { return 'goods'; }
    return 'digital';
  }

  function materialMetaFor(mode) { return MATERIAL_META[normalizeMaterialMode(mode)] || MATERIAL_META.digital; }

  function selectedMaterial() { return materialMetaFor(selectedMaterialMode); }

  function stateMaterialMode(s) {
    if (s && s.materialMode) { return normalizeMaterialMode(s.materialMode); }
    return '';
  }

  /* 当前对局是否实体物料：有 state 以 state.materialMode 为准，否则用 landing 选择。 */
  function isPhysical(s) {
    if (s) { return normalizeMaterialMode(s.materialMode) === 'physical'; }
    if (state) { return normalizeMaterialMode(state.materialMode) === 'physical'; }
    return selectedMaterialMode === 'physical';
  }

  /* 仅商品条码模式：显示端只显示 order.goodsBarcodeUrl 商品条码，其余条码一律不显示。 */
  function isGoods(s) {
    if (s) { return normalizeMaterialMode(s.materialMode) === 'goods'; }
    if (state) { return normalizeMaterialMode(state.materialMode) === 'goods'; }
    return selectedMaterialMode === 'goods';
  }

  /* 显示端是否隐藏全部条码（实体物料全程隐藏；仅商品条码模式只对商品条码特判）。 */
  function hideBarcodes(s) { return isPhysical(s) || isGoods(s); }

  /* ---------- 限时模式工具 ---------- */
  function normalizeTimeLimit(v) {
    var n = Number(v);
    return (n === 5 || n === 10) ? n : 0;
  }

  function timeLimitMeta(v) { return TIME_LIMIT_META[normalizeTimeLimit(v)] || TIME_LIMIT_META[0]; }

  function timeLimitOfState(s) { return normalizeTimeLimit(s && s.timeLimitMinutes); }

  function isTimedState(s) { return timeLimitOfState(s) > 0; }

  /* 限时目标订单数：优先服务端 difficulties[].timedOrderTarget，缺省回退 24 / 30 / 36。 */
  function timedOrderTargetForDiff(d) {
    var n = Number(d && d.timedOrderTarget);
    if (isFinite(n) && n > 0) { return Math.round(n); }
    var code = (d && d.code) || 'basic';
    var fb = FALLBACK_DIFFS.filter(function (x) { return x.code === code; })[0] || FALLBACK_DIFFS[0];
    return Number(fb.timedOrderTarget) || 24;
  }

  function timedBadgeHtml(minutes, extraClass, timedOut) {
    var tl = normalizeTimeLimit(minutes);
    if (!tl) { return ''; }
    return '<span class="timed-badge' + (extraClass ? ' ' + extraClass : '') + (timedOut ? ' is-timeout' : '') + '"><i class="bi ' + (timedOut ? 'bi-hourglass-bottom' : 'bi-hourglass-split') + '"></i> 限时 ' + tl + ' 分钟' + (timedOut ? ' · 超时' : '') + '</span>';
  }

  /* 用 deadlineUtc 与 serverNowUtc 校准出本机性能时钟上的剩余毫秒；缺字段时回退 remainingSeconds。 */
  function timedRemainMs(next) {
    if (!next) { return 0; }
    var dl = next.deadlineUtc ? Date.parse(next.deadlineUtc) : NaN;
    var sn = next.serverNowUtc ? Date.parse(next.serverNowUtc) : NaN;
    var ms = null;
    if (isFinite(dl) && isFinite(sn)) { ms = dl - sn; }
    else if (next.remainingSeconds != null && isFinite(Number(next.remainingSeconds))) { ms = Number(next.remainingSeconds) * 1000; }
    else if (isFinite(dl)) { ms = dl - Date.now(); }
    if (ms == null) { ms = normalizeTimeLimit(next.timeLimitMinutes) * 60000; }
    return Math.max(0, ms);
  }

  function currentPlayMaterialMode() {
    if (state && state.materialMode) { return normalizeMaterialMode(state.materialMode); }
    return normalizeMaterialMode(selectedMaterialMode);
  }

  /* 当前对局（或最近一次选择）的限时时长：再来一班 / 恢复对局都以它为准。 */
  function currentPlayTimeLimit() {
    if (state) { return normalizeTimeLimit(state.timeLimitMinutes); }
    return normalizeTimeLimit(selectedTimeLimit);
  }

  /* 活跃对局的限时时长（overview 字段缺失时返回 null，保留当前选择）。 */
  function activeSessionTimedMinutesOf(o) {
    if (!o) { return null; }
    var cand = [o.activeSessionTimeLimitMinutes, o.activeSessionTimeLimit, o.activeSessionTimedMinutes, o.activeSessionTimeLimitMins];
    for (var i = 0; i < cand.length; i++) {
      if (cand[i] != null && cand[i] !== '') { return normalizeTimeLimit(cand[i]); }
    }
    return null;
  }

  function orderSheetHref(sid) {
    var id = sid || sessionId || (state && state.sessionId) || '';
    return '/PackSort/OrderSheet/' + encodeURIComponent(id);
  }

  var KNOWN_TONES = { blue: 1, amber: 1, red: 1, green: 1, cyan: 1, violet: 1, pink: 1, gold: 1, mint: 1, orange: 1, purple: 1, teal: 1 };
  function toneSafe(tone) {
    var t = String(tone == null ? '' : tone).trim().toLowerCase();
    return KNOWN_TONES[t] ? t : 'blue';
  }

  /* 服务端 icon 可能是 'bi-megaphone' 或 'bi bi-megaphone'，统一成 'bi-xxx'。 */
  function iconClass(icon, fallback) {
    var s = String(icon == null ? '' : icon).trim();
    if (!s) { return fallback || 'bi-stars'; }
    s = s.replace(/^bi\s+/, '');
    if (s.indexOf('bi-') !== 0) { s = 'bi-' + s; }
    return s;
  }

  /* 音效兜底：若 common.js 的 SOUND_GAIN 尚未收录新事件音效，则直接播放 /pack-sort/audio/{name}.wav。 */
  var fxAudioCache = {};
  function playEffect(name, gain) {
    var played = false;
    try { if (PS && PS.sound && PS.sound.play) { played = !!PS.sound.play(name); } } catch (e) { played = false; }
    if (played) { return; }
    try {
      if (!PS || !PS.sound || !PS.sound.isEnabled || !PS.sound.isEnabled()) { return; }
      var a = fxAudioCache[name] || (fxAudioCache[name] = new Audio('/pack-sort/audio/' + name + '.wav'));
      try { a.volume = Math.max(0, Math.min(1, typeof gain === 'number' ? gain : 0.6)); } catch (e2) { /* noop */ }
      try { a.currentTime = 0; } catch (e3) { /* noop */ }
      var p = a.play();
      if (p && p.catch) { p.catch(function () { /* autoplay blocked */ }); }
    } catch (e4) { /* noop */ }
  }

  function materialBadgeHtml(mode, extraClass) {
    var m = materialMetaFor(mode);
    return '<span class="mode-badge' + (extraClass ? ' ' + extraClass : '') + '" data-mode="' + esc(m.code) + '"><i class="bi ' + esc(m.icon) + '"></i> ' + esc(m.name) + '</span>';
  }

  /* 每单的事件奖励（由 event_bonus 事件按 orderId 汇总；订单记录/结算用）。 */
  function eventBonusByOrder(s) {
    var map = {};
    var evs = (s && s.events) || [];
    evs.forEach(function (ev) {
      if (ev && ev.type === 'event_bonus') {
        var key = ev.orderId || ('seq:' + ev.orderSeq);
        map[key] = round2((map[key] || 0) + (Number(ev.amount) || 0));
      }
    });
    return map;
  }

  function orderEventBonus(s, order) {
    if (!order) { return 0; }
    var map = eventBonusByOrder(s);
    if (typeof map[order.id] === 'number') { return round2(map[order.id]); }
    return round2(map['seq:' + order.orderSeq] || 0);
  }

  /* AI 事件类型视觉映射（服务端 icon 优先）。 */
  var INCIDENT_META = {
    rush: { icon: 'bi-stopwatch', label: '加急件 · 限时冲刺', tone: 'red', eyebrow: 'RUSH ORDER · 加急件' },
    bulletin: { icon: 'bi-megaphone', label: '临时新规 · 加贴标签', tone: 'amber', eyebrow: 'BULLETIN · 临时新规' },
    audit: { icon: 'bi-shield-check', label: 'VIP 巡检 · 零失误挑战', tone: 'violet', eyebrow: 'VIP AUDIT · 巡检' }
  };

  function incidentMeta(kind) { return INCIDENT_META[kind] || { icon: 'bi-cpu', label: 'AI 调度', tone: 'amber', eyebrow: 'AI DISPATCH' }; }

  function incidentsOf(s) {
    s = s || state;
    var list = (s && s.incidents) || [];
    return list.slice().sort(function (a, b) { return (Number(a.seq) || 0) - (Number(b.seq) || 0); });
  }

  function activeIncidentsOf(s) {
    s = s || state;
    if (!s) { return []; }
    var list = incidentsOf(s).filter(function (inc) { return inc && inc.status === 'active'; });
    if (!list.length && s.activeIncident && s.activeIncident.status !== 'success' && s.activeIncident.status !== 'failed') {
      return [s.activeIncident];
    }
    return list;
  }

  function aiModeLabel(s) {
    if (!s) { return '稳健调度'; }
    return s.aiMode || '稳健调度';
  }

  function aiIntensityOf(s) {
    var n = Number(s && s.aiIntensity);
    return isFinite(n) && n > 0 ? n : 1;
  }

  /* 当前对局（state）的难度信息：优先 state.difficultyInfo，缺字段回退 overview / 静态兜底。 */
  function diffOfState(s) {
    var code = normalizeDiffCode(s && (s.difficulty || (s.difficultyInfo && s.difficultyInfo.code)));
    var d = difficultyByCode(code);
    var info = s && s.difficultyInfo;
    if (info) {
      ['name', 'nameEn', 'tagline', 'description', 'tone', 'showRecommendation', 'penaltyMultiplier', 'confirmDigits', 'extraNumericFields', 'orderOffset', 'orderCount', 'specCount', 'labelCount', 'itemCount', 'timedOrderTarget', 'completed'].forEach(function (k) {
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

  function stageHint(stage, d, matMode) {
    var mm = normalizeMaterialMode(matMode || (state && state.materialMode) || selectedMaterialMode);
    if (stage === 'awaiting_order' && mm === 'goods') { return 'SCAN PRODUCT CODE'; }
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
    btn.title = on ? '音效与语音已开启' : '音效与语音已关闭';
    btn.setAttribute('aria-label', on ? '音效与语音已开启' : '音效与语音已关闭');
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
      var mm = materialMetaFor(r.materialMode || 'digital');
      var evBonus = Number(r.eventBonus) || 0;
      var evCount = Number(r.eventCount) || 0;
      var evText = (evCount > 0 || evBonus > 0) ? (' · 事件奖励 +' + money(evBonus) + '（' + evCount + ' 波）') : '';
      var aiText = (r.aiMode || r.aiIntensity) ? (' · AI ' + (r.aiMode || '') + (r.aiIntensity ? ' ×' + Number(r.aiIntensity).toFixed(2) : '')) : '';
      var rtl = normalizeTimeLimit(r.timeLimitMinutes);
      var timedTags = rtl > 0
        ? '<span class="hist-timed"><i class="bi bi-hourglass-split"></i>限时 ' + rtl + ' 分钟</span>' + (r.timedOut ? '<span class="hist-timeout"><i class="bi bi-exclamation-triangle-fill"></i>超时</span>' : '')
        : '';
      return '<div class="hist-row" data-diff="' + esc(d.code) + '" data-mode="' + esc(mm.code) + '">' +
        '<span class="hist-grade" data-grade="' + esc(grade) + '">' + esc(grade) + '</span>' +
        '<div class="hist-info"><b><span class="hist-diff diff-chip" data-diff="' + esc(d.code) + '">' + esc(dName) + '</span><span class="hist-mode hist-mode-' + esc(mm.code) + '"><i class="bi ' + esc(mm.icon) + '"></i>' + esc(mm.name) + '</span>' + timedTags + esc(when) + '</b><small>' + (rtl > 0 && r.timedOut ? '限时收工 · ' : '') + '完成 ' + (r.completedOrders || 0) + '/' + (r.totalOrders || 0) + ' 单 · ' + (r.penaltyCount || 0) + ' 次违规' + penalty + ' · ' + PS.fmtClock(r.durationSeconds || 0) + evText + aiText + '</small></div>' +
        '<div class="hist-net">' + PS.signedMoney(Number(r.net) || 0) + (evBonus > 0 ? '<small class="hist-net-ev"><i class="bi bi-stars"></i>含事件 +' + money(evBonus) + '</small>' : '') + '</div>' +
        '</div>';
    }).join('');
  }

  function diffRuleChips(d, s, opts) {
    opts = opts || {};
    var count = orderCountForDiff(d, s);
    var tl = opts.timed != null ? normalizeTimeLimit(opts.timed) : normalizeTimeLimit(selectedTimeLimit);
    var inc = DIFF_INCIDENTS[d.code] != null ? DIFF_INCIDENTS[d.code] : 0;
    var chips = [
      tl > 0
        ? { icon: 'bi-hourglass-split', text: '限时 ' + tl + ' 分钟 · 目标 ' + timedOrderTargetForDiff(d) + ' 单', hot: true }
        : { icon: 'bi-receipt', text: '每局 ' + count + ' 单' },
      { icon: 'bi-box2', text: '货品 ' + d.itemCount + ' 种' },
      { icon: 'bi-box-seam', text: '箱型 ' + d.specCount + ' 种' },
      { icon: 'bi-tags', text: '标签 ' + d.labelCount + ' 类' },
      { icon: d.showRecommendation ? 'bi-stars' : 'bi-compass', text: d.showRecommendation ? '系统推荐箱型' : '自主判箱 · 无推荐', hot: !d.showRecommendation },
      { icon: 'bi-shield-exclamation', text: '扣款 ' + fmtMult(d.penaltyMultiplier), hot: (Number(d.penaltyMultiplier) || 1) > 1 },
      { icon: 'bi-grid-3x3-gap', text: '确认码 ' + d.confirmDigits + ' 位' },
      { icon: 'bi-cpu', text: 'AI 事件 ' + inc + ' 波', hot: d.code === 'master' }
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

  function renderDifficultySummary(s, sel, mat) {
    var el = byId('difficultySummary');
    if (!el) { return; }
    var codes = specCodesForDiff(sel);
    var rates = codes.map(function (c) { return rateFor(c, s); });
    var lo = Math.min.apply(null, rates);
    var hi = Math.max.apply(null, rates);
    var count = orderCountForDiff(sel, s);
    var tl = normalizeTimeLimit(selectedTimeLimit);
    var target = timedOrderTargetForDiff(sel);
    var m = mat || selectedMaterial();
    var inc = DIFF_INCIDENTS[sel.code] != null ? DIFF_INCIDENTS[sel.code] : 0;
    el.innerHTML = '<div class="ds-main">' +
      '<span class="ds-eyebrow">当前选择</span>' + diffBadgeHtml(sel) +
      (tl > 0 ? timedBadgeHtml(tl) : '') +
      '<span class="ds-text">' + (tl > 0 ? ('限时 <b>' + tl + '</b> 分钟 · 目标 <b>' + target + '</b> 单') : ('每局 <b>' + count + '</b> 单')) + ' · 货品 <b>' + sel.itemCount + '</b> 种 · 箱型 <b>' + codes.length + '</b> 档 · ' + (sel.showRecommendation ? '系统推荐箱型' : '自主判箱、不提供推荐') + ' · 扣款 <b>' + fmtMult(sel.penaltyMultiplier) + '</b> · 确认码 <b>' + sel.confirmDigits + ' 位</b>' + (sel.extraNumericFields > 0 ? ' · 额外数字项 <b>+' + sel.extraNumericFields + '</b>' : '') + ' · AI 事件 <b>' + inc + '</b> 波 · <b>' + esc(m.name) + '</b>' + (m.code === 'physical' ? '（全程无条码）' : (m.code === 'goods' ? '（仅商品条码）' : '')) + '</span>' +
      '</div>' +
      '<div class="ds-rates"><span>计件区间</span><b>' + money(lo) + ' – ' + money(hi) + '</b><small>' + esc(codes.join(' · ')) + '</small></div>';
  }

  /* 全部 16 档按难度分组；高亮当前所选难度可用的箱型。 */
  var RATE_GROUPS = [
    { tier: 'basic', title: '基础班箱型', sub: '8 档 · 瓦楞纸箱 / 气泡信封 / 圆筒', codes: ['XS', 'S', 'PADDED', 'TUBE', 'M', 'L', 'XL', 'XXL'] },
    { tier: 'advanced', title: '进阶班新增', sub: '+4 档 · 软包 / 文件封 / 冷链保温箱 / 巨无霸托盘箱', codes: ['BAG', 'DOC', 'COOL', 'MEGA'] },
    { tier: 'master', title: '大师班新增', sub: '+4 档 · 加固木箱 / 危品专用箱 / 礼品礼盒 / 贵重品保险箱', codes: ['CRATE', 'HAZ', 'GIFT', 'LUX'] }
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

  /* 物料模式选择：数字物料（显示端显示全部条码）/ 实体物料（显示端全程不显示条码）。 */
  function renderMaterialMode() {
    var box = byId('materialModeOptions');
    if (!box) { return; }
    var sel = normalizeMaterialMode(selectedMaterialMode);
    box.innerHTML = MATERIAL_ORDER.map(function (code) {
      var m = MATERIAL_META[code] || MATERIAL_META.digital;
      var on = code === sel;
      return '<button type="button" class="mm-opt mm-' + esc(code) + (on ? ' is-selected' : '') + '" data-material-mode="' + esc(code) + '" role="radio" aria-checked="' + (on ? 'true' : 'false') + '">' +
        '<span class="mm-radio"><i class="bi ' + (on ? 'bi-check-circle-fill' : 'bi-circle') + '"></i></span>' +
        '<span class="mm-icon"><i class="bi ' + esc(m.icon) + '"></i></span>' +
        '<span class="mm-body">' +
          '<span class="mm-name">' + esc(m.name) + '<small>' + esc(m.nameEn) + '</small>' +
            (code === 'physical' ? '<span class="mm-tag">全程无条码</span>' : (code === 'goods' ? '<span class="mm-tag is-goods"><i class="bi bi-upc-scan"></i> 仅商品条码</span>' : '<span class="mm-tag is-ok">扫码端扫屏</span>')) +
          '</span>' +
          '<span class="mm-desc">' + esc(m.desc) + '</span>' +
        '</span>' +
        '</button>';
    }).join('');
    setText('materialModeHint', selectedMaterial().tip);
  }

  /* 限时选择：不限时（0）/ 5 分钟 / 10 分钟，三选一，与难度、物料选择风格一致。 */
  function renderTimeLimit() {
    var box = byId('timeLimitOptions');
    if (!box) { return; }
    var sel = normalizeTimeLimit(selectedTimeLimit);
    var target = timedOrderTargetForDiff(selectedDiff());
    box.innerHTML = TIMED_ORDER.map(function (v) {
      var m = timeLimitMeta(v);
      var on = v === sel;
      return '<button type="button" class="tl-opt' + (on ? ' is-selected' : '') + (v > 0 ? ' is-timed' : '') + '" data-time-limit="' + v + '" role="radio" aria-checked="' + (on ? 'true' : 'false') + '">' +
        '<span class="tl-radio"><i class="bi ' + (on ? 'bi-check-circle-fill' : 'bi-circle') + '"></i></span>' +
        '<span class="tl-icon"><i class="bi ' + esc(m.icon) + '"></i></span>' +
        '<span class="tl-body"><span class="tl-name">' + esc(m.label) + '</span><span class="tl-desc">' + esc(v > 0 ? ('限时 · 目标 ' + target + ' 单') : m.desc) + '</span></span>' +
        '</button>';
    }).join('');
    var hint = byId('timeLimitHint');
    if (hint) {
      hint.textContent = sel > 0
        ? ('限时 ' + sel + ' 分钟：扫码端连接成功后才开始计时；时间到自动收工，未完成订单不计件。目标 ' + target + ' 单，按净收入上「限时榜」。')
        : '不限时：完成本局全部订单后结算；也可选 5 / 10 分钟限时挑战，按净收入冲「限时榜」。';
    }
  }

  /* ---------- 限时排行榜（Landing） ---------- */
  function renderLeaderboard() {
    var body = byId('leaderboardBody');
    var summary = byId('lbSummary');
    var ruleEl = byId('leaderboardRule');
    if (!body) { return; }
    Array.prototype.slice.call(document.querySelectorAll('#leaderboardTabs [data-lb-time]')).forEach(function (b) {
      var on = Number(b.getAttribute('data-lb-time')) === lbTimeLimit;
      b.classList.toggle('is-active', on); b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    Array.prototype.slice.call(document.querySelectorAll('#leaderboardFilters [data-lb-diff]')).forEach(function (b) {
      var on = b.getAttribute('data-lb-diff') === lbDifficulty;
      b.classList.toggle('is-active', on); b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    var diffName = lbDifficulty === 'all' ? '全部难度' : (difficultyByCode(lbDifficulty).name || lbDifficulty);
    if (lbLoading && !lbData) {
      if (summary) { summary.innerHTML = '<span class="lb-sum-main"><i class="bi bi-hourglass-split"></i> 正在读取 ' + lbTimeLimit + ' 分钟榜…</span>'; }
      body.innerHTML = '<div class="lb-state is-loading"><span class="spinner"></span><span>正在同步 ' + lbTimeLimit + ' 分钟榜 · ' + esc(diffName) + '…</span></div>';
      if (ruleEl) { ruleEl.textContent = '按净收入从高到低排名；净收入 = 计件收入 + 事件奖励 − 违规扣款。'; }
      return;
    }
    if (lbError || !lbData) {
      if (summary) { summary.innerHTML = '<span class="lb-sum-main is-muted">限时榜暂时无法读取</span>'; }
      body.innerHTML = '<div class="lb-state is-error"><i class="bi bi-wifi-off"></i><span>限时榜暂时无法读取，不影响开局。稍后切换榜单或刷新页面重试。</span></div>';
      if (ruleEl) { ruleEl.textContent = '按净收入从高到低排名；净收入 = 计件收入 + 事件奖励 − 违规扣款。'; }
      return;
    }
    var rows = lbData.rows || [];
    var total = Number(lbData.total) || rows.length;
    var myRank = Number(lbData.myRank) || 0;
    if (summary) {
      summary.innerHTML = '<span class="lb-sum-main"><b>' + lbTimeLimit + ' 分钟榜</b> · ' + esc(diffName) + ' · 共 <b>' + total + '</b> 人上榜</span>' +
        '<span class="lb-sum-me' + (myRank > 0 ? ' is-ranked' : '') + '"><i class="bi ' + (myRank > 0 ? 'bi-award-fill' : 'bi-person-circle') + '"></i> ' + (myRank > 0 ? ('我的名次：<b>#' + myRank + '</b> / 共 ' + total + ' 人') : '我的名次：未上榜') + '</span>';
    }
    if (ruleEl) { ruleEl.innerHTML = '<i class="bi bi-info-circle"></i> ' + esc(safeText(lbData.rule || '按净收入从高到低排名；净收入 = 计件收入 + 事件奖励 − 违规扣款。完成 0 单不入榜。')); }
    if (!rows.length) {
      body.innerHTML = '<div class="lb-state is-empty"><span class="lb-empty-ico"><i class="bi bi-trophy"></i></span><div><b>还没有限时挑战记录</b><small>选 5 或 10 分钟开一班，完成后即可上榜。</small></div></div>';
      return;
    }
    var rowsHtml = rows.map(function (r) {
      var rank = Number(r.rank) || 0;
      var rtl = normalizeTimeLimit(r.timeLimitMinutes || lbTimeLimit);
      var rd = difficultyByCode(r.difficulty);
      var mm = materialMetaFor(r.materialMode || 'digital');
      var cls = 'lb-row' + (rank >= 1 && rank <= 3 ? ' is-top is-top' + rank : '') + (r.isMe ? ' is-me' : '');
      var dur = PS.fmtClock(Number(r.durationSeconds) || 0);
      return '<div class="' + cls + '" data-session-id="' + esc(r.sessionId || '') + '">' +
        '<span class="lb-rank">' + (rank >= 1 && rank <= 3 ? '<i class="bi ' + (rank === 1 ? 'bi-trophy-fill' : (rank === 2 ? 'bi-award-fill' : 'bi-award')) + '"></i>' : '') + '<b>' + rank + '</b></span>' +
        '<span class="lb-player"><b>' + esc(r.player || '包装员') + '</b>' + (r.isMe ? '<em class="lb-me-tag">我</em>' : '') + '</span>' +
        '<span class="lb-tags">' +
          '<span class="lb-tag lb-tag-diff" data-diff="' + esc(rd.code) + '">' + esc(r.difficultyName || rd.name) + '</span>' +
          '<span class="lb-tag lb-tag-mode" data-mode="' + esc(mm.code) + '"><i class="bi ' + esc(mm.icon) + '"></i> ' + esc(mm.name) + '</span>' +
          '<span class="lb-tag lb-tag-time"><i class="bi bi-hourglass-split"></i> ' + rtl + ' 分钟</span>' +
          (r.timedOut ? '<span class="lb-tag lb-tag-timeout"><i class="bi bi-exclamation-triangle-fill"></i> 超时</span>' : '') +
        '</span>' +
        '<span class="lb-net"><b>' + money(Number(r.net) || 0) + '</b><small>净收入</small></span>' +
        '<span class="lb-orders"><b>' + (Number(r.completedOrders) || 0) + '/' + (Number(r.totalOrders) || 0) + '</b><small>完成单数</small></span>' +
        '<span class="lb-extra"><b>' + esc((r.grade || '—') + ' · ' + pctText(r.accuracyPct != null ? r.accuracyPct : 0)) + '</b><small>评级 · 准确率</small></span>' +
        '<span class="lb-dur"><b>' + esc(dur) + '</b><small>耗时</small></span>' +
        '</div>';
    }).join('');
    body.innerHTML = '<div class="lb-table" role="table" aria-label="限时榜">' +
      '<div class="lb-thead"><span>名次</span><span>玩家</span><span>难度 / 物料 / 限时</span><span>净收入</span><span>完成</span><span>评级 · 准确率</span><span>耗时</span></div>' +
      rowsHtml + '</div>';
  }

  async function refreshLeaderboard() {
    var mySeq = ++lbReqSeq;
    var tl = lbTimeLimit === 10 ? 10 : 5;
    var diff = ['all', 'basic', 'advanced', 'master'].indexOf(lbDifficulty) >= 0 ? lbDifficulty : 'all';
    var key = tl + '|' + diff;
    /* 切换榜单/难度时先丢弃上一组筛选的数据，让 loading 态真实可见；同一筛选的刷新（返回首页/结算返回）保留旧数据避免闪烁。 */
    if (lbLoadedKey && lbLoadedKey !== key) { lbData = null; }
    lbLoading = true; lbError = false;
    renderLeaderboard();
    try {
      var data = await PS.apiGet('/leaderboard?timeLimit=' + tl + '&difficulty=' + encodeURIComponent(diff) + '&limit=10');
      if (mySeq !== lbReqSeq) { return; }
      lbData = data || { rows: [] };
      if (!lbData.rows) { lbData.rows = []; }
      lbError = false;
      lbLoadedKey = key;
    } catch (e) {
      if (mySeq !== lbReqSeq) { return; }
      lbData = null; lbError = true; lbLoadedKey = '';
      if (e && e.status === 401) { location.href = '/Auth/Login?returnUrl=' + encodeURIComponent(location.pathname + location.search); return; }
    }
    lbLoading = false;
    renderLeaderboard();
  }

function renderLanding() {
  var o = overview || {};
  var s = o.settings || FALLBACK_SETTINGS;
  selectedDifficulty = normalizeDiffCode(selectedDifficulty);
  selectedMaterialMode = normalizeMaterialMode(selectedMaterialMode);
  selectedTimeLimit = normalizeTimeLimit(selectedTimeLimit);
  if (!selectionTouched && o.activeSessionId && (o.activeSessionStatus === 'Playing' || o.activeSessionStatus === 'Lobby')) {
    if (o.activeSessionDifficulty) { selectedDifficulty = normalizeDiffCode(o.activeSessionDifficulty); }
    if (o.activeSessionMaterialMode) { selectedMaterialMode = normalizeMaterialMode(o.activeSessionMaterialMode); }
    var actTl = activeSessionTimedMinutesOf(o);
    if (actTl != null) { selectedTimeLimit = actTl; }
  }
    var sel = selectedDiff();
    var mat = selectedMaterial();
    var codes = specCodesForDiff(sel);
    var rates = codes.map(function (c) { return rateFor(c, s); });
    var lo = Math.min.apply(null, rates);
    var hi = Math.max.apply(null, rates);
    var count = orderCountForDiff(sel, s);
    var timed = normalizeTimeLimit(selectedTimeLimit);
    var target = timedOrderTargetForDiff(sel);
    document.body.dataset.difficulty = sel.code;

    setText('passUsername', o.username || INIT.username || '包装员');
    setText('heroOrderCount', String(timed > 0 ? target : count));
    setText('heroOrderUnit', timed > 0 ? ('张订单 · 限时 ' + timed + ' 分钟挑战') : '张订单 · 全部完成后结算');
    setText('heroPieceRange', money(lo) + ' – ' + money(hi));
    setText('heroPieceSub', '按 ' + sel.name + ' ' + codes.length + ' 档箱型计价');
    setText('heroDiffNote', '当前难度：' + sel.name + ' · ' + diffModeText(sel) + ' · ' + mat.name + ' · ' + (timed > 0 ? ('限时 ' + timed + ' 分钟') : '不限时'));
    setText('btnStartLabel', '开始游戏 · ' + sel.name + (timed > 0 ? ' · 限时 ' + timed + ' 分钟' : ''));
    var heroTimed = byId('heroTimedBadge');
    if (heroTimed) {
      heroTimed.hidden = !(timed > 0);
      heroTimed.innerHTML = timed > 0 ? ('<i class="bi bi-hourglass-split"></i> 限时 ' + timed + ' 分钟 · 目标 ' + target + ' 单') : '';
    }
    var aiBadge = byId('heroAiBadge');
    if (aiBadge) {
      var aiTxt = 'AI 调度 · 实时事件';
      if (state && state.aiMode && (activeView === 'home' || activeView === 'landing')) {
        aiTxt = 'AI 调度 · ' + state.aiMode + ' ×' + aiIntensityOf(state).toFixed(2);
      }
      aiBadge.innerHTML = '<i class="bi bi-cpu"></i> ' + esc(aiTxt);
    }
    setText('heroEventBonus', '+' + money(Number(o.totalEventBonus) || 0));
    setText('heroEventSub', (Number(o.totalEventCount) || 0) > 0 ? ('共 ' + Number(o.totalEventCount) + ' 波 · 已计入净收入') : '尚未触发 AI 突发任务');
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
        var rmat = materialMetaFor(o.activeSessionMaterialMode || 'digital');
        var rtl = activeSessionTimedMinutesOf(o) || 0;
        var isLobbyResume = o.activeSessionStatus === 'Lobby';
        var st = isLobbyResume ? '等待扫码端接入' : '进行中';
        var resumeTitle = isLobbyResume ? '继续连接扫码端，准备开工' : '继续未完成的包装任务';
        var resumeDesc = isLobbyResume ? (rtl > 0 ? '对局已创建，扫码端接入后才开始 ' + rtl + ' 分钟倒计时。' : '对局已创建，扫码端接入后自动进入任务。') : (rtl > 0 ? '限时 ' + rtl + ' 分钟挑战进行中，倒计时以服务端为准，回来接着干。' : '班次状态与工位进度已保留，回来接着干。');
        var resumeBtn = isLobbyResume ? '继续连接' : '继续上一班';
        slot.innerHTML = '<div class="resume-card" data-diff="' + esc(rd.code) + '" data-mode="' + esc(rmat.code) + '">' +
          '<span class="rc-icon"><i class="bi bi-arrow-repeat"></i></span>' +
          '<div class="rc-info"><span class="rc-eyebrow"><span class="pulse-dot"></span> 你有一班' + esc(st) + '的' + esc(rd.name) + '班次 · ' + esc(rd.nameEn) + ' · ' + esc(rmat.name) + (rtl > 0 ? ' · 限时 ' + rtl + ' 分钟' : '') + '</span>' +
          '<b>' + esc(resumeTitle) + ' ' + diffBadgeHtml(rd, 'diff-badge-sm') + ' ' + materialBadgeHtml(rmat.code, 'mode-badge-sm') + (rtl > 0 ? ' ' + timedBadgeHtml(rtl, 'timed-badge-sm') : '') + '</b><small>' + esc(resumeDesc) + ' 本班难度：' + esc(rd.name) + '（' + esc(diffModeText(rd)) + ' · 扣款 ' + fmtMult(rd.penaltyMultiplier) + '） · 物料：' + esc(rmat.name) + (rmat.code === 'physical' ? '（显示端不显示条码）' : (rmat.code === 'goods' ? '（仅显示商品条码）' : '')) + (rtl > 0 ? ' · 限时 ' + rtl + ' 分钟' : '') + '。</small></div>' +
          '<button class="btn btn-primary" type="button" data-resume="' + esc(o.activeSessionId) + '"><i class="bi bi-play-fill"></i><span>' + resumeBtn + '</span></button>' +
          '</div>';
      } else {
        slot.innerHTML = '';
      }
    }

    /* difficulty cards + summary */
    renderDifficultyCards(s);
    renderMaterialMode(s);
    renderTimeLimit();
    renderDifficultySummary(s, sel, mat);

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
    renderLeaderboard();
  }

  /* ==========================================================================
     会话创建 / 载入 / 重置
     ========================================================================== */
  function stopClock() {
    if (clockTimer) { clearInterval(clockTimer); clockTimer = 0; }
    if (aiTickTimer) { clearInterval(aiTickTimer); aiTickTimer = 0; }
  }

  function startClock() {
    stopClock();
    tickClock();
    clockTimer = setInterval(tickClock, 250);
    if (!aiTickTimer) { aiTickTimer = setInterval(tickIncidents, 250); }
  }

  function tickClock() {
    if (!state || state.status !== 'Playing' || !clockBase) { return; }
    if (clockBase.timed && isFinite(clockBase.deadlinePerf)) {
      var remainMs = Math.max(0, clockBase.deadlinePerf - performance.now());
      setText('statTimer', PS.fmtClock(Math.ceil(remainMs / 1000)));
      var urgent = remainMs <= 30000;
      var timerEl = byId('statTimer');
      if (timerEl) { timerEl.classList.toggle('is-urgent', urgent); }
      var timerBox = timerEl && timerEl.parentNode;
      if (timerBox && timerBox.classList) { timerBox.classList.toggle('is-urgent', urgent); }
      var tbadge = byId('shiftTimedBadge');
      if (tbadge) { tbadge.classList.toggle('is-urgent', urgent); }
      if (remainMs <= 0) { triggerTimedRefresh(); }
    } else {
      var elapsed = clockBase.elapsed + Math.floor((performance.now() - clockBase.recv) / 1000);
      setText('statTimer', PS.fmtClock(Math.max(0, elapsed)));
    }
    tickIncidents();
  }

  /* 倒计时归零：立即拉一次 state 让后端惰性结算；若仍在 Playing（服务端 sweep 尚未落库）约 1.3s 后再试。 */
  function triggerTimedRefresh() {
    var now = performance.now();
    if (timeoutKickAt && (now - timeoutKickAt) < 1200) { return; }
    timeoutKickAt = now;
    pullStateOnce();
    setTimeout(function () {
      if (activeView === 'playing' && state && state.status === 'Playing' && isTimedState(state)) {
        var rem = clockBase && isFinite(clockBase.deadlinePerf) ? clockBase.deadlinePerf - performance.now() : -1;
        if (rem <= 0) { pullStateOnce(); }
      }
    }, 1300);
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
    workspaceStage = '';
    workspaceBusy = false;
    judgePicked = '';
    feedInitialized = false;
    feedSeen = {};
    finishing = false;
    qrShownFor = '';
    qrLoading = false;
    timeoutKickAt = 0;
    stopClock();
    hideFeedback();
    closeDemo();
  }

  function resetPlayingUi() {
    workspaceSig = '';
    workspaceOrderId = '';
    workspaceStage = '';
    workspaceBusy = false;
    judgePicked = '';
    feedInitialized = false;
    feedSeen = {};
    var ol = byId('ordersList'); if (ol) { ol.innerHTML = ''; }
    var fl = byId('feedList'); if (fl) { fl.innerHTML = ''; }
    var ws = byId('workspace'); if (ws) { ws.innerHTML = ''; }
    setText('statEarned', '+¥0.00');
    setText('statEventBonus', '+¥0.00');
    setText('statDeducted', '−¥0.00');
    setText('statNet', '¥0.00');
    setText('statTimer', '00:00');
    var timerEl = byId('statTimer'); if (timerEl) { timerEl.classList.remove('is-urgent'); }
    var timerLabel = byId('statTimerLabel'); if (timerLabel) { timerLabel.textContent = '已用时'; }
    var evStat = byId('statEventBonus');
    if (evStat && evStat.parentNode) { evStat.parentNode.classList.remove('has-event'); }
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

  async function createNewSession(difficulty, materialMode, timeLimit) {
    if (busyCreate) { return; }
    if (activeView === 'landing') { PS.sound.play('click'); }
    var diffCode = normalizeDiffCode(difficulty || (activeView === 'landing' ? selectedDifficulty : currentPlayDifficulty()));
    var matCode = normalizeMaterialMode(materialMode || (activeView === 'landing' ? selectedMaterialMode : currentPlayMaterialMode()));
    var tlCode = normalizeTimeLimit(timeLimit != null ? timeLimit : (activeView === 'landing' ? selectedTimeLimit : currentPlayTimeLimit()));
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
      var res = await PS.apiPost('/sessions?difficulty=' + encodeURIComponent(diffCode) + '&materialMode=' + encodeURIComponent(matCode) + '&timeLimitMinutes=' + encodeURIComponent(String(tlCode)), { difficulty: diffCode, materialMode: matCode, timeLimitMinutes: tlCode });
      if (!res || !res.state || !res.sessionId) { throw new Error('bad-response'); }
      selectedDifficulty = normalizeDiffCode(res.state.difficulty || diffCode);
      selectedMaterialMode = normalizeMaterialMode(res.state.materialMode || matCode);
      selectedTimeLimit = normalizeTimeLimit(res.state.timeLimitMinutes != null ? res.state.timeLimitMinutes : tlCode);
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
      selectedMaterialMode = normalizeMaterialMode(s.materialMode || selectedMaterialMode);
      if (s.timeLimitMinutes != null) { selectedTimeLimit = normalizeTimeLimit(s.timeLimitMinutes); }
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
    var keepMat = currentPlayMaterialMode();
    var keepTl = currentPlayTimeLimit();
    finishLbReq++;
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
  selectedMaterialMode = keepMat;
  selectedTimeLimit = keepTl;
  selectionTouched = false;
  stopClock();
    hideFeedback();
    closeDemo();
    setUrlSession('');
    showView('landing');
    await resetHub();
    await refreshOverview(false);
    renderLanding();
    refreshLeaderboard();
    if (scrollLbOnHome) {
      scrollLbOnHome = false;
      setTimeout(function () {
        var el = byId('leaderboardSection');
        if (el && el.scrollIntoView) { try { el.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (e) { try { el.scrollIntoView(); } catch (e2) { /* noop */ } } }
      }, 200);
    }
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
    selectedMaterialMode = normalizeMaterialMode(next.materialMode || selectedMaterialMode);
    if (next.timeLimitMinutes != null) { selectedTimeLimit = normalizeTimeLimit(next.timeLimitMinutes); }
    clockBase = {
      elapsed: next.status === 'Playing' ? (Number(next.elapsedSeconds) || 0) : 0,
      recv: performance.now(),
      timed: false,
      deadlinePerf: NaN
    };
    if (next.status === 'Playing' && normalizeTimeLimit(next.timeLimitMinutes) > 0) {
      clockBase.timed = true;
      clockBase.deadlinePerf = clockBase.recv + timedRemainMs(next);
    }
    timeoutKickAt = 0;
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
    var mat = materialMetaFor(next.materialMode || 'digital');
    var phys = mat.code === 'physical';
    var good = mat.code === 'goods';
    var tl = timeLimitOfState(next);
    var timed = tl > 0;
    var specs = specsList();
    var labels = allLabels();
    var itemCount = Number(d.itemCount) || 12;
    var count = orderCountForDiff(d, s);
    if (Number(next.totalOrders) > 0) { count = Number(next.totalOrders); }
    setText('lobbyOrderCount2', String(count));
    var orderHint = byId('lobbyOrderHint');
    if (orderHint) {
      orderHint.innerHTML = '<i class="bi bi-info-circle"></i> ' + (timed
        ? ('扫码端连接成功后才开始 <b>' + tl + ' 分钟</b> 倒计时，显示端会自动接取 <b id="lobbyOrderCount">' + count + '</b> 单目标订单；时间到自动收工结算。')
        : ('扫码端连接成功后将自动开始，显示端会自动接取 <b id="lobbyOrderCount">' + count + '</b> 张订单。请保持两端网络畅通。'));
    }
    setText('lobbyOrderSub', timed ? ('单目标 · 限时 ' + tl + ' 分钟') : '张包装订单');
    setText('lobbyRoomCode', next.roomCode || '——');
    var input = byId('scanUrlInput');
    if (input && connection) { input.value = connection.scanUrl || ''; }
    var rates = specs.map(function (sp) { return rateFor(sp.code, s); });
    var lo = rates.length ? Math.min.apply(null, rates) : 0;
    var hi = rates.length ? Math.max.apply(null, rates) : 0;
    setText('lobbyRateRange', money(lo) + ' – ' + money(hi));
    setText('lobbyRateRangeSub', '按本局 ' + specs.length + ' 档箱型计价 · 扣款倍率 ' + fmtMult(d.penaltyMultiplier));
    setText('lobbyMaterialCount', (specs.length + labels.length + itemCount) + ' 张');
    setText('lobbyMaterialSub', '规格 ' + specs.length + ' · 标签 ' + labels.length + ' · 商品 ' + itemCount + ' 种');
    var flow = byId('lobbyFlowText');
    if (flow) {
      if (phys) {
        flow.textContent = '实体物料模式：显示端全程不显示任何条码；请先打印订单条码页，再用扫码端扫描纸质订单条码接入并派单，规格与标签请扫描实体卡。';
      } else if (good) {
        flow.textContent = '仅商品条码模式：显示端只显示每单的商品条码；订单、规格、标签等其他条码均不在显示端展示。扫商品码接单后，请在显示端依次点选箱型、逐张点击确认标签卡；若有数字项，显示端仅展示只读要求值，数字在扫码端九宫格确认。';
      } else {
        flow.textContent = d.showRecommendation === false
          ? '接入后自动派单；本班次不提供推荐箱型，需按物品尺寸与重量自主判箱，并扫描对应包装规格条码。'
          : '接入后自动派单；系统会按物品尺寸与重量推荐箱型，扫描对应规格条码即可开始包装。';
      }
    }
    var banner = byId('lobbyDiffBanner');
    if (banner) {
      banner.setAttribute('data-diff', d.code);
      banner.setAttribute('data-mode', mat.code);
      var bannerNote = '';
      if (phys) {
        bannerNote = '<div class="ldb-note is-physical"><i class="bi bi-printer"></i><span>实体物料模式：<b>显示端全程不显示条码</b>。请打印订单条码页，让扫码端扫描纸质订单条码；规格与标签请使用实体卡。</span><a class="ldb-sheet-btn" href="' + esc(orderSheetHref(next.sessionId)) + '" target="_blank" rel="noopener"><i class="bi bi-printer"></i> 打印订单条码页</a></div>';
      } else if (good) {
        bannerNote = '<div class="ldb-note is-goods"><i class="bi bi-upc-scan"></i><span>仅商品条码模式：<b>显示端只显示每单的商品条码</b>，订单 / 规格 / 标签等其他条码均不显示。扫商品码接单后，请在显示端依次点选箱型、逐张点击确认标签卡；若有数字项，显示端仅展示只读要求值（数字在扫码端九宫格确认）。</span></div>' +
          '<div class="ldb-note is-ai"><i class="bi bi-cpu"></i><span>AI 调度已就绪：本局计划 <b>' + (Number(next.plannedIncidentCount) || 0) + ' 波</b>突发任务（加急件 / 临时新规 / VIP 巡检），达成可得事件奖励。</span></div>';
      } else {
        bannerNote = (d.showRecommendation === false
            ? '<div class="ldb-note"><i class="bi bi-compass"></i><span>本班次<b>不提供推荐箱型</b>：请根据物品尺寸与重量自主判箱，并扫描对应的包装规格条码。</span></div>'
            : '<div class="ldb-note"><i class="bi bi-stars"></i><span>系统会按物品尺寸与重量<b>推荐箱型</b>，按推荐扫描包装规格条码即可。</span></div>') +
          '<div class="ldb-note is-ai"><i class="bi bi-cpu"></i><span>AI 调度已就绪：本局计划 <b>' + (Number(next.plannedIncidentCount) || 0) + ' 波</b>突发任务（加急件 / 临时新规 / VIP 巡检），达成可得事件奖励。</span></div>';
      }
      banner.innerHTML = '<div class="ldb-main">' + diffBadgeHtml(d) + materialBadgeHtml(mat.code) + (timed ? timedBadgeHtml(tl) : '') + '<span class="ldb-tagline">' + esc(d.tagline || '') + '</span>' +
        '<span class="ldb-ai"><i class="bi bi-cpu"></i> AI 调度 · ' + esc(aiModeLabel(next)) + ' ×' + aiIntensityOf(next).toFixed(2) + '</span></div>' +
        '<div class="ldb-chips">' + diffRuleChips(d, s, { timed: tl }) + '</div>' +
        (timed ? '<div class="ldb-note is-timed"><i class="bi bi-hourglass-split"></i><span>限时挑战：<b>限时 ' + tl + ' 分钟 · 目标 ' + timedOrderTargetForDiff(d) + ' 单</b>。扫码端连接成功后才开始计时；时间到自动收工并结算，未完成订单不计件。按净收入计入「限时 ' + tl + ' 分钟榜」。</span></div>' : '') +
        bannerNote;
    }
    var lobbySheet = byId('btnLobbyOrderSheet');
    if (lobbySheet) {
      lobbySheet.hidden = !phys;
      lobbySheet.setAttribute('href', orderSheetHref(next.sessionId));
    }
    updateLobbyStatus();
    updateDemoMeta();
    loadQr(false);
  }

  /* ==========================================================================
     PLAYING — 左侧订单 / 顶部进度
     ========================================================================== */
  function extraLabelIds(order) {
    return ((order && order.extraLabels) || []).map(function (x) {
      return (x && typeof x === 'object') ? (x.id || '') : String(x || '');
    }).filter(Boolean);
  }

  function isExtraLabel(order, def) {
    return !!def && extraLabelIds(order).indexOf(def.id) >= 0;
  }

  function orderCardSig(o, mode) {
    /* R4：签名只用商品条码图片地址 / 人类可读 SKU，不把 PSSKU 原始码值写进 DOM data 属性。 */
    return [o.status || '', o.stage || '', (o.acceptedLabels || []).join(','), (o.labels || []).join(','), extraLabelIds(o).join(','), o.penaltyCount || 0, o.penaltyAmount || 0, o.pieceAmount || 0, o.spec || '', mode || 'digital', o.goodsBarcodeUrl || '', o.sku || ''].join('|');
  }

  function orderCardHtml(o, isNewDone, index, mode) {
    mode = normalizeMaterialMode(mode);
    var phys = mode === 'physical';
    var goods = mode === 'goods';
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
      var ex = isExtraLabel(o, l);
      return '<span class="oc-label-dot tone-' + esc(l.tone || 'amber') + (ex ? ' is-extra' : '') + '" title="' + esc((ex ? '临时新规 · ' : '') + l.name) + '"><i class="bi ' + esc(l.icon || 'bi-tag') + '"></i></span>';
    }).join('');
    var extraCount = extraLabelIds(o).length;
    var extraTag = extraCount > 0 ? '<span class="oc-extra-tag" title="临时新规加贴"><i class="bi bi-megaphone"></i> 临时 +' + extraCount + '</span>' : '';
    var hasNum = numericFieldsOf(o).length > 0;
    var numDot = hasNum ? '<span class="oc-label-dot num" title="数字确认"><i class="bi bi-123"></i></span>' : '';
    var penalty = (o.penaltyCount || 0) > 0
      ? '<span class="order-penalty"><i class="bi bi-dash-circle"></i> 已扣 ' + money(o.penaltyAmount || 0) + '</span>'
      : '';
    var cls = 'order-card is-' + status.toLowerCase() + (isNewDone ? ' is-new-done' : '');
    var style = '--i:' + (index || 0);
    var specTag;
    if (goods) {
      /* 仅商品条码模式：队列卡只保留商品条码，不出现箱型代码 / 其他条码。 */
      /* R5：商品码只接单，箱型需在显示端点击确认；按真实阶段显示，不再一接单就显示「已判箱」。 */
      var specDone = status === 'Completed' || stage === 'awaiting_labels' || stage === 'awaiting_numeric' || stage === 'done';
      if (specDone) {
        specTag = '<span class="tag tag-amber"><i class="bi bi-box-seam"></i> 已判箱</span>';
      } else if (status === 'Active' && stage === 'awaiting_spec') {
        specTag = '<span class="tag tag-pending"><i class="bi bi-hand-index-thumb"></i> 待选箱型</span>';
      } else {
        specTag = '<span class="tag tag-pending"><i class="bi bi-question-circle"></i> 待判箱</span>';
      }
    } else {
      specTag = o.spec
        ? '<span class="tag tag-amber">' + esc(o.spec) + ' · ' + esc(o.specName || '') + '</span>'
        : '<span class="tag tag-pending"><i class="bi bi-question-circle"></i> 待判箱</span>';
    }
    var barcodeBox;
    if (phys) {
      barcodeBox = '<div class="order-barcode order-physical"><span class="op-ico"><i class="bi bi-printer"></i></span><span class="op-txt"><b>实体物料 · 见打印订单条码页</b><small>显示端不显示任何条码</small></span></div>';
    } else if (goods) {
      var gurl = o.goodsBarcodeUrl || '';
      barcodeBox = gurl
        ? '<div class="order-barcode order-goods"><span class="og-label"><i class="bi bi-upc-scan"></i> 商品条码</span><img src="' + esc(gurl) + '" alt="' + esc((o.name || '商品') + ' 商品条码') + '" loading="lazy" draggable="false"></div>'
        : '<div class="order-barcode order-goods order-goods-empty"><span class="op-txt"><b>商品条码待生成</b><small>本单暂未下发商品条码</small></span></div>';
    } else {
      barcodeBox = o.barcodeUrl
        ? '<div class="order-barcode"><img src="' + esc(o.barcodeUrl) + '" alt="' + esc((o.orderNo || '订单') + ' 订单条码') + '" loading="lazy" draggable="false"></div>'
        : '';
    }
    return '<article class="' + cls + '" data-order-id="' + esc(o.id) + '" data-stage="' + esc(stage) + '" data-mode="' + esc(mode) + '" data-sig="' + esc(orderCardSig(o, mode)) + '" data-i="' + (index || 0) + '" style="' + style + '">' +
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
        extraTag +
        '<span class="oc-labels">' + dots + numDot + '</span>' +
      '</div>' +
      penalty +
      barcodeBox +
      '</article>';
  }

  function renderOrders(next, justCompleted) {
    var list = byId('ordersList');
    if (!list) { return; }
    var orders = (next.orders || []).slice().sort(function (a, b) { return (a.seq || 0) - (b.seq || 0); });
    var mode = normalizeMaterialMode(next.materialMode);
    var wanted = {};
    orders.forEach(function (o) { wanted[o.id] = true; });

    Array.prototype.slice.call(list.children).forEach(function (ch) {
      if (ch.classList && ch.classList.contains('order-card') && !wanted[ch.dataset.orderId]) { ch.remove(); }
    });

    orders.forEach(function (o, i) {
      var sig = orderCardSig(o, mode);
      var node = null;
      Array.prototype.slice.call(list.children).forEach(function (ch) {
        if (ch.classList && ch.classList.contains('order-card') && ch.dataset.orderId === o.id) { node = ch; }
      });
      if (!node) {
        list.appendChild(PS.el(orderCardHtml(o, !!justCompleted[o.id], i, mode)));
      } else if (node.dataset.sig !== sig || String(node.dataset.i) !== String(i)) {
        var fresh = PS.el(orderCardHtml(o, !!justCompleted[o.id], i, mode));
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
    var mat = materialMetaFor(next.materialMode || 'digital');
    var tl = timeLimitOfState(next);
    var timed = tl > 0;
    var badge = byId('shiftDiffBadge');
    if (badge) {
      badge.setAttribute('data-diff', d.code);
      badge.innerHTML = '<i class="bi ' + esc(DIFF_ICONS[d.code] || 'bi-stars') + '"></i> ' + esc(d.name + ' · ' + d.nameEn);
    }
    var aiBadge = byId('shiftAiBadge');
    if (aiBadge) {
      var inten = aiIntensityOf(next);
      aiBadge.classList.toggle('is-hot', inten >= 1.25);
      aiBadge.setAttribute('title', 'AI 调度：' + aiModeLabel(next) + ' ×' + inten.toFixed(2) + ' · 本局计划 ' + (Number(next.plannedIncidentCount) || 0) + ' 波');
      setText('shiftAiMode', aiModeLabel(next) + ' ×' + inten.toFixed(2));
    }
    var modeBadge = byId('shiftModeBadge');
    if (modeBadge) {
      modeBadge.setAttribute('data-mode', mat.code);
      modeBadge.classList.toggle('is-physical', mat.code === 'physical');
      modeBadge.classList.toggle('is-goods', mat.code === 'goods');
      modeBadge.innerHTML = '<i class="bi ' + esc(mat.icon) + '"></i><span id="shiftModeText">' + esc(mat.name) + '</span>';
    }
    var timedBadge = byId('shiftTimedBadge');
    if (timedBadge) {
      timedBadge.hidden = !timed;
      timedBadge.classList.toggle('is-timeout', !!next.timedOut);
      timedBadge.innerHTML = timed ? ('<i class="bi bi-hourglass-split"></i><span id="shiftTimedText">限时 ' + tl + ' 分钟</span>') : '';
    }
    var ordersSub = byId('ordersSubText');
    if (ordersSub) {
      ordersSub.textContent = mat.code === 'goods'
        ? '每单只显示商品条码 · 其他条码不显示'
        : (mat.code === 'physical' ? '实体物料 · 显示端不显示条码' : '每条订单下方对应唯一条形码');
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
    setText('ordersHint', active ? stageHint(active.stage, d, mat.code) : 'SHIFT COMPLETE');
    var timerLabel = byId('statTimerLabel');
    if (timerLabel) { timerLabel.textContent = timed ? '限时剩余' : '已用时'; }
    var timerEl = byId('statTimer');
    var timerBox = timerEl && timerEl.parentNode;
    if (timed) {
      var remainMs = clockBase && isFinite(clockBase.deadlinePerf) ? Math.max(0, clockBase.deadlinePerf - performance.now()) : Math.max(0, Number(next.remainingSeconds || 0) * 1000);
      setText('statTimer', PS.fmtClock(Math.ceil(remainMs / 1000)));
      var urgent = remainMs <= 30000;
      if (timerEl) { timerEl.classList.toggle('is-urgent', urgent); }
      if (timerBox && timerBox.classList) { timerBox.classList.toggle('is-urgent', urgent); }
    } else {
      setText('statTimer', PS.fmtClock(next.elapsedSeconds || 0));
      if (timerEl) { timerEl.classList.remove('is-urgent'); }
      if (timerBox && timerBox.classList) { timerBox.classList.remove('is-urgent'); }
    }
    setText('statEarned', '+' + money(next.earned || 0));
    setText('statEventBonus', '+' + money(next.eventBonus || 0));
    var evStat = byId('statEventBonus');
    if (evStat && evStat.parentNode) { evStat.parentNode.classList.toggle('has-event', (Number(next.eventBonus) || 0) > 0); }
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
      case 'event_alert': {
        var aim = incidentMeta(kind);
        return { icon: iconClass(ev.icon, aim.icon), title: safeText(ev.title || ('AI 事件 · ' + aim.label)), message: safeText(ev.message || 'AI 调度触发了新的突发任务，请留意工位 AI 面板。'), cls: 'is-warning' };
      }
      case 'event_bonus':
        return { icon: iconClass(ev.icon, 'bi-gift'), title: safeText(ev.title || 'AI 事件奖励 · 已发放'), message: safeText(ev.message || '事件奖励已计入本班账目。'), cls: 'is-event' };
      case 'event_fail':
        return { icon: iconClass(ev.icon, 'bi-shield-exclamation'), title: safeText(ev.title || 'AI 事件未达成 · 奖励作废'), message: safeText(ev.message || '本次事件奖励未达成，调整节奏继续下一单。'), cls: 'is-soft-fail' };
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
    if (ev.type === 'event_bonus') { return '+' + money(Math.abs(amt)); }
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
    return '<div class="feed-item ' + safe.cls + (isNew ? ' is-new' : '') + '" data-ev="' + esc(ev.type || '') + '">' +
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

  /* ==========================================================================
     AI 调度 · 实时事件（面板 / 倒计时 / 历史）
     ========================================================================== */
  function fmtCountdown(sec) {
    sec = Math.max(0, Math.ceil(Number(sec) || 0));
    var m = Math.floor(sec / 60), s = sec % 60;
    return (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s;
  }

  /* 进行中的事件卡：标题/文案/奖励/订单/倒计时或条件全部来自服务端安全字段。 */
  function incidentCardHtml(inc) {
    if (!inc) { return ''; }
    var kind = inc.type || inc.kind || 'rush';
    var im = incidentMeta(kind);
    var tone = toneSafe(inc.tone || im.tone);
    var icon = iconClass(inc.icon, im.icon);
    var bonus = Number(inc.bonus) || 0;
    var seq = Number(inc.seq) || 0;
    var tags = '<span class="incident-tag is-order"><i class="bi bi-receipt"></i>订单 #' + pad2(seq) + ' · ' + esc(inc.orderName || inc.orderNo || '') + '</span>';
    var cond = '';
    if (kind === 'rush') {
      var dlSec = Number(inc.deadlineSeconds) || 0;
      tags += '<span class="incident-tag"><i class="bi bi-stopwatch"></i>限时 ' + esc(String(dlSec || '—')) + ' 秒</span>';
      cond = '<div class="incident-timer" data-incident-deadline="' + esc(inc.deadlineUtc || '') + '" data-total="' + esc(String(dlSec || 0)) + '">' +
        '<div class="it-top"><span class="it-ico"><i class="bi bi-hourglass-split"></i></span><span class="it-label">加急倒计时 · 在时限内完成本单并通过校验</span><span class="it-num">--:--</span></div>' +
        '<div class="it-bar"><i></i></div><small class="it-note">超时后奖励作废；倒计时仅供参考，最终以服务端判定为准。</small></div>';
    } else if (kind === 'audit') {
      tags += '<span class="incident-tag"><i class="bi bi-shield-check"></i>零失误要求</span>';
      cond = '<div class="incident-cond"><i class="bi bi-shield-lock"></i><span>从本单起保持 <b>0 次违规</b>，并至少连续零失误完成 <b>2 单</b>；期间任一违规（扣款）都会导致巡检失败。</span></div>';
    } else {
      tags += '<span class="incident-tag"><i class="bi bi-tag-fill"></i>需加贴：' + esc(inc.extraLabelName || '临时标签') + '</span>';
      cond = '<div class="incident-cond"><i class="bi bi-megaphone"></i><span>临时新规：本单须在原有标签之外<b>加贴「' + esc(inc.extraLabelName || '临时标签') + '」</b>；该标签已并入本单标签要求，订单卡与工位标签会带「临时」标记。</span></div>';
    }
    return '<div class="incident-card tone-' + esc(tone) + ' is-' + esc(kind) + '" data-incident-id="' + esc(inc.id || '') + '" data-kind="' + esc(kind) + '">' +
      '<div class="incident-ico"><i class="bi ' + esc(icon) + '"></i></div>' +
      '<div class="incident-main">' +
        '<div class="incident-top"><span class="inc-eyebrow"><span class="pulse-dot"></span> AI 调度 · 进行中</span><span class="incident-bonus"><i class="bi bi-gift"></i> 达成奖励 <b>+' + money(bonus) + '</b></span></div>' +
        '<div class="incident-title">' + esc(safeText(inc.title || im.label)) + '</div>' +
        '<div class="incident-msg">' + esc(safeText(inc.message || '')) + '</div>' +
        '<div class="incident-tags">' + tags + '</div>' + cond +
      '</div>' +
      '</div>';
  }

  function incidentHistRowHtml(inc) {
    var kind = inc.type || inc.kind || 'rush';
    var im = incidentMeta(kind);
    var status = inc.status || '';
    var ok = status === 'success', fail = status === 'failed';
    var cls = ok ? 'is-ok' : (fail ? 'is-fail' : 'is-active');
    var tone = toneSafe(inc.tone || im.tone);
    var res = ok ? ('+' + money(Number(inc.awarded != null ? inc.awarded : inc.bonus) || 0)) : (fail ? '未达成' : '进行中');
    var stText = ok ? '已达成' : (fail ? '未达成' : '进行中');
    var msg = inc.resultMessage || inc.message || '';
    return '<div class="incident-hist-row ' + cls + ' tone-' + esc(tone) + '">' +
      '<span class="ihr-ico"><i class="bi ' + esc(iconClass(inc.icon, im.icon)) + '"></i></span>' +
      '<div class="ihr-main">' +
        '<div class="ihr-top"><b>' + esc(safeText(inc.title || im.label)) + '</b><em>订单 #' + pad2(inc.seq || 0) + ' · ' + esc(inc.orderName || '') + '</em><span class="ihr-state">' + stText + '</span></div>' +
        '<small>' + esc(safeText(msg)) + '</small>' +
      '</div>' +
      '<span class="ihr-res">' + esc(res) + '</span>' +
      '</div>';
  }

  function incidentPanelHtml(s) {
    s = s || state || {};
    var incs = incidentsOf(s);
    var active = activeIncidentsOf(s);
    var resolved = incs.filter(function (i) { return i && (i.status === 'success' || i.status === 'failed'); });
    var okCount = incs.filter(function (i) { return i && i.status === 'success'; }).length;
    var failCount = incs.filter(function (i) { return i && i.status === 'failed'; }).length;
    var planned = Number(s.plannedIncidentCount) || 0;
    var nextSeq = s.nextEventOrderSeq != null ? Number(s.nextEventOrderSeq) : 0;
    var eventCount = Number(s.eventCount) || 0;
    var eventBonus = Number(s.eventBonus) || 0;
    var aiMode = aiModeLabel(s);
    var inten = aiIntensityOf(s);
    var aiCls = inten >= 1.55 ? 'is-extreme' : (inten >= 1.25 ? 'is-high' : 'is-calm');
    var phys = isPhysical(s);
    var good = isGoods(s);

    var body = '';
    if (active.length) {
      body = active.map(function (inc) { return incidentCardHtml(inc); }).join('');
    } else {
      /* 三种物料都会触发 AI 突发事件（后端按订单进度统一调度），空态文案保持一致，不再暗示物理/商品条码模式没有事件。 */
      var standby = planned > 0
        ? ('本局计划 <b>' + planned + ' 波</b>突发任务' + (nextSeq ? ' · 预计第 <b>' + nextSeq + '</b> 单触发下一波' : ' · 全部突发任务已触发') + '。加急件 / 临时新规 / VIP 巡检随时可能到来，留意工位提示。' + (phys ? '实体物料同样会触发 AI 事件，奖励照常计入。' : (good ? '仅商品条码模式同样会触发 AI 事件，奖励照常计入。' : '')))
        : '当前没有进行中的突发任务，保持节奏、留意工位提示。';
      body = '<div class="incident-standby"><span class="isb-ico"><i class="bi bi-broadcast"></i></span><div><b>AI 调度待命中</b><small>' + standby + '</small></div></div>';
    }

    var hist = '';
    if (resolved.length) {
      hist = '<div class="incident-hist">' +
        '<div class="ih-head"><span><i class="bi bi-clock-history"></i> 事件记录</span><small>成功 <b>' + okCount + '</b> · 失败 <b>' + failCount + '</b></small></div>' +
        resolved.map(incidentHistRowHtml).join('') +
        '</div>';
    } else if (incs.length === 0 && planned === 0) {
      hist = '';
    }

    return '<section class="ai-panel ' + aiCls + (active.length ? ' has-active' : '') + '" id="aiPanel" data-mode="' + esc(aiMode) + '" data-physical="' + (phys ? '1' : '0') + '" data-goods="' + (good ? '1' : '0') + '" data-material="' + esc(normalizeMaterialMode(s.materialMode)) + '" aria-label="AI 调度实时事件 · 语音播报">' +
      '<div class="ai-panel-head">' +
        '<div class="ai-title-wrap">' +
          '<span class="ai-orb"><i class="bi bi-cpu"></i><i class="ai-orb-ping"></i></span>' +
          '<div><div class="ai-eyebrow">AI DISPATCH <span class="sep">/</span> 实时事件</div><h3 class="ai-title">AI 调度 <small>实时事件</small><span class="ai-voice-hint" title="AI 突发事件到来时自动语音朗读，跟随右上角「音效与语音」开关"><i class="bi bi-volume-up-fill"></i> 语音播报</span></h3></div>' +
        '</div>' +
        '<div class="ai-chips">' +
          '<span class="ai-mode-pill"><i class="bi bi-activity"></i><b>' + esc(aiMode) + '</b><em>×' + inten.toFixed(2) + '</em></span>' +
          '<span class="ai-plan-pill"><i class="bi bi-broadcast"></i>计划 <b>' + planned + '</b> 波 · 已结算 <b>' + eventCount + '</b></span>' +
          '<span class="ai-bonus-pill' + (eventBonus > 0 ? ' is-lit' : '') + '"><i class="bi bi-gift"></i>事件奖励 <b>+' + money(eventBonus) + '</b></span>' +
        '</div>' +
      '</div>' +
      '<div class="ai-body">' + body + hist + '</div>' +
      '</section>';
  }

  /* 加急倒计时：客户端按 deadlineUtc 每秒刷新；到 0 显示「超时」，最终以服务端事件为准。 */
  function tickIncidents() {
    var nodes = document.querySelectorAll('#aiPanel .incident-timer[data-incident-deadline]');
    if (!nodes || !nodes.length) { return; }
    var now = Date.now();
    Array.prototype.slice.call(nodes).forEach(function (node) {
      var raw = node.getAttribute('data-incident-deadline');
      var end = raw ? Date.parse(raw) : NaN;
      if (!isFinite(end)) { return; }
      var totalSec = Math.max(1, Number(node.getAttribute('data-total')) || 0);
      var remainMs = end - now;
      var over = remainMs <= 0;
      var sec = Math.max(0, Math.ceil(remainMs / 1000));
      var num = node.querySelector('.it-num');
      var bar = node.querySelector('.it-bar > i');
      var note = node.querySelector('.it-note');
      if (num) { num.textContent = over ? '超时' : fmtCountdown(sec); }
      if (bar) { bar.style.width = (over ? 0 : Math.max(0, Math.min(100, (remainMs / (totalSec * 1000)) * 100))).toFixed(1) + '%'; }
      node.classList.toggle('is-overdue', over);
      node.classList.toggle('is-urgent', !over && sec <= 10);
      if (note) {
        note.textContent = over
          ? '已超时 · 奖励可能作废，最终以服务端判定为准（完成本单后结算）。'
          : '超时后奖励作废；倒计时仅供参考，最终以服务端判定为准。';
      }
    });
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
    var goodsMode = isGoods(state);
    var defs = labelsOf(order);
    var fields = numericFieldsOf(order);
    var hasSpec = !!order.spec;
    /* R5：仅商品条码模式下，箱型需在显示端点击确认；确认前不显示「已判箱」。 */
    var goodsStage = order.stage || '';
    var goodsSpecDone = !goodsMode || order.status === 'Completed' || goodsStage === 'awaiting_labels' || goodsStage === 'awaiting_numeric' || goodsStage === 'done';
    var specChip;
    if (goodsMode) {
      specChip = goodsSpecDone
        ? '<span class="tc"><i class="bi bi-box-seam"></i> 已判箱</span>'
        : '<span class="tc tc-pending"><i class="bi bi-hand-index-thumb"></i> 待点选箱型</span>';
    } else if (hasSpec) {
      specChip = '<span class="tc"><i class="bi bi-box-seam"></i> ' + esc(order.spec) + ' · ' + esc(order.specName || '') + '</span>';
    } else {
      specChip = '<span class="tc tc-pending"><i class="bi bi-question-circle"></i> 待判箱</span>';
    }
    var extraCount = extraLabelIds(order).length;
    var labelChip = defs.length
      ? '<span class="tc"><i class="bi bi-tags"></i> ' + defs.length + ' 张标签</span>'
      : '<span class="tc"><i class="bi bi-tags"></i> 无需标签</span>';
    var extraChip = extraCount > 0 ? '<span class="tc tc-extra"><i class="bi bi-megaphone"></i> 临时新规 +' + extraCount + '</span>' : '';
    var numChip = fields.length
      ? '<span class="tc"><i class="bi bi-123"></i> ' + esc(order.numericKindLabel || '数字确认') + '</span>'
      : '<span class="tc"><i class="bi bi-check2"></i> 免数字确认</span>';
    var specLineOpt = '';
    if (goodsMode) {
      if (!goodsSpecDone) {
        specLineOpt = showRec ? (' · 推荐 ' + esc(order.spec || '') + ' ' + esc(order.specName || '') + '（待确认）') : ' · 待自主判箱';
      } else {
        specLineOpt = showRec ? ' · 推荐箱型已确认' : ' · 已判箱';
      }
    } else if (hasSpec) {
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
          specChip + labelChip + extraChip + numChip +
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
    var phys = isPhysical(state);
    var goods = isGoods(state);
    var labelBrief = defs.length ? defs.map(function (l) { return l.name + (isExtraLabel(order, l) ? '（临时）' : ''); }).join(' / ') : '无需标签';
    var numBrief = fields.length ? (order.numericKindLabel || '数字确认') : '无需输入';
    if (phys) {
      var orderTotal = (state && state.orders && state.orders.length) || 0;
      return '<div class="stage stage-order stage-order-physical" data-mode="physical">' +
        stageHead('STEP 01 · PRINT &amp; SCAN', '先扫<em>纸质订单条码</em>，接住这一单。', '实体物料模式下，显示端不显示任何条码。请打开打印好的订单条码页，用扫码端扫描纸质订单条码接入工位。', '<span class="rec-tag rec-tag-auto"><i class="bi bi-printer"></i> 纸质条码 · 扫码接单</span>') +
        '<div class="scan-cta scan-cta-physical">' +
          '<div class="scan-cta-copy"><h3>请打印本局<em>订单条码页</em>，用扫码端扫描纸质订单条码。</h3><p>订单条码页包含本局全部订单条码；显示端全程不显示订单、规格、标签条码，订单与规格请用纸质物料、标签请用实体卡完成校验。</p>' +
            '<div class="osp-actions"><a class="btn btn-primary osp-print" id="btnStageOrderSheet" href="' + esc(orderSheetHref()) + '" target="_blank" rel="noopener"><i class="bi bi-printer"></i><span>打印订单条码页</span></a><span class="osp-hint"><i class="bi bi-info-circle"></i> 新窗口打开 · 可直接打印</span></div>' +
          '</div>' +
          '<div class="osp-card"><span class="osp-card-ico"><i class="bi bi-file-earmark-text"></i></span><div class="osp-card-info"><b>订单条码页 · ORDER SHEET</b><small>本局 ' + esc(String(orderTotal)) + ' 张订单 · 按需打印</small></div><span class="osp-tag"><i class="bi bi-shield-lock"></i> 实体物料</span></div>' +
          '<div class="order-brief">' +
            '<div class="brief-card"><span class="bc-k"><i class="bi bi-box"></i> 物品</span><b>' + esc(order.name || '') + '<small> · ' + esc(order.dimText || '') + '</small></b></div>' +
            '<div class="brief-card"><span class="bc-k"><i class="bi bi-tags"></i> 标签要求</span><b>' + esc(labelBrief) + '</b></div>' +
            '<div class="brief-card"><span class="bc-k"><i class="bi bi-123"></i> 数字确认</span><b>' + esc(numBrief) + '</b></div>' +
          '</div>' +
        '</div>' +
        '</div>';
    }
    if (goods) {
      var gurl = order.goodsBarcodeUrl || '';
      var goodsCard = gurl
    ? '<div class="scan-barcode-card goods-barcode-card"><span class="bc-label">PRODUCT CODE · 商品条码</span><img src="' + esc(gurl) + '" alt="' + esc((order.name || '商品') + ' 商品条码') + '" loading="lazy" draggable="false"><span class="bc-no">SKU · ' + esc(order.sku || order.name || '商品条码') + '</span></div>'
        : '<div class="scan-barcode-card goods-barcode-card is-empty"><span class="bc-label">PRODUCT CODE · 商品条码</span><span class="bc-no">本单商品条码暂未下发，请稍候或联系调度</span></div>';
      return '<div class="stage stage-order stage-order-goods" data-mode="goods">' +
        stageHead('STEP 01 · SCAN PRODUCT CODE', '先扫<em>商品条码</em>，接住这一单。', '仅商品条码模式下，显示端只显示每单的商品条码，订单 / 规格 / 标签等其他条码都不显示。请用扫码端扫描下方商品条码接单；接单后请在显示端依次点选包装箱型、逐张点击确认所需标签；有数字项时，最后在扫码端九宫格确认。', '<span class="rec-tag rec-tag-goods"><i class="bi bi-upc-scan"></i> 商品条码 · 扫码接单</span>') +
        '<div class="scan-cta scan-cta-goods">' +
          '<div class="scan-cta-copy"><h3>扫描<em>商品条码</em>，把这单接进工位。</h3><p>商品条码在下方白色卡面与左侧订单队列里。扫码端识别后，请在这个显示端依次点选箱型、逐张点击确认标签；有数字项时，最后在扫码端九宫格确认。</p></div>' +
          goodsCard +
          '<div class="order-brief">' +
            '<div class="brief-card"><span class="bc-k"><i class="bi bi-box"></i> 物品</span><b>' + esc(order.name || '') + '<small> · ' + esc(order.dimText || '') + '</small></b></div>' +
            '<div class="brief-card"><span class="bc-k"><i class="bi bi-tags"></i> 标签要求</span><b>' + esc(labelBrief) + '</b></div>' +
            '<div class="brief-card"><span class="bc-k"><i class="bi bi-123"></i> 数字确认</span><b>' + esc(numBrief) + '</b></div>' +
          '</div>' +
        '</div>' +
        '</div>';
    }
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
    var hide = hideBarcodes(state);
    var goodsMode = isGoods(state);
    var rec = specMetaFor(order.spec);
    var code = String(order.spec || rec.code || 'M');
    var tone = rec.tone || 'amber';
    var all = specsList();
    var mult = Number(d.penaltyMultiplier) || 1;
    var reason = order.specReason || ('物品尺寸 ' + (order.dimText || '') + '、重量 ' + (order.weightText || ((order.weightKg || 0) + ' kg')) + '，匹配 ' + code + ' ' + (rec.name || '') + ' 的装载范围。');

    var options = all.map(function (sp) {
      var isRec = sp.code === code;
      /* R5：仅商品条码模式没有规格条码可扫 —— 箱型卡改为显示端可点选（点选即提交确认）。 */
      var pickable = goodsMode;
      return '<div class="spec-opt spec-' + esc(String(sp.code).toLowerCase()) + (isRec ? ' is-rec' : '') + (pickable ? ' is-pickable' : '') + '"' +
        (pickable ? ' data-spec="' + esc(sp.code) + '" role="button" tabindex="0" aria-label="选择 ' + esc(sp.code) + ' ' + esc(sp.name) + ' 并确认箱型"' : '') +
        ' title="' + esc(sp.dimText + ' · 最大承重 ' + sp.maxWeightKg + ' kg') + '">' +
        '<span class="so-badge">' + esc(sp.code) + '</span><b>' + esc(sp.name) + '</b></div>';
    }).join('');

    var barcode = '';
    if (hide) {
      barcode = goodsMode
        ? '<div class="spec-physical-note is-goods"><span class="spn-ico"><i class="bi bi-hand-index-thumb"></i></span><div><b>仅商品条码模式 · 无需扫描规格条码</b><small>请在下方点选你实际使用的箱型，点选即提交确认；规格条码不显示，选错将按倍率扣款。</small></div></div>'
        : '<div class="spec-physical-note"><span class="spn-ico"><i class="bi bi-printer"></i></span><div><b>实体物料 · 规格条码不显示</b><small>请扫描实体箱体或规格卡上的包装规格条码；显示端仅保留推荐与箱型信息。</small></div></div>';
    } else if (order.requiredSpecBarcodeUrl) {
      barcode = '<div class="spec-barcode-card"><div class="sbc-copy"><span>SPEC BARCODE · 规格条码</span><b>扫描此条码确认箱型</b></div>' +
        '<img src="' + esc(order.requiredSpecBarcodeUrl) + '" alt="' + esc(code + ' ' + (rec.name || '') + ' 包装规格条码') + '" loading="lazy" draggable="false"></div>';
    }

    return '<div class="stage stage-spec">' +
      stageHead('STEP 02 · CHOOSE CARTON', '看物品，<em>选对箱子。</em>', goodsMode
        ? ('系统已根据物品的尺寸与重量给出推荐箱型。仅商品条码模式无需扫描规格条码，请在下方点选你实际使用的箱型确认，或对照 ' + all.length + ' 种箱型判断。')
        : (hide ? ('系统已根据物品的尺寸与重量给出推荐。请用扫码端扫描实体箱体或规格卡上的包装规格条码（显示端不显示规格条码），或对照下方 ' + all.length + ' 种箱型判断。') : ('系统已根据物品的尺寸与重量给出推荐。请扫描对应包装规格条码，或对照下方 ' + all.length + ' 种箱型判断。')), '<span class="rec-tag"><i class="bi bi-stars"></i> 系统推荐 ' + esc(code) + ' ' + esc(rec.name || '') + '</span>') +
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
      '<div class="spec-footnote"><i class="bi bi-exclamation-circle"></i> ' + (goodsMode ? '点错箱型将扣款 ' : '扫错规格将扣款 ') + '<b>' + money(penaltyWithMult('penaltyWrongSpec', d)) + '</b>' + (mult !== 1 ? '（基础 ' + money(penaltyFor('penaltyWrongSpec')) + ' × ' + fmtMult(mult).replace('×', '') + '）' : '') + (goodsMode ? '；请核对物品尺寸与承重后再点选确认。' : '；请核对物品尺寸与承重后再扫描。') + '</div>' +
      '</div>';
  }

  /* 进阶班 / 大师班：不提供推荐箱型与规格条码，自主判箱并扫描对应规格条码。 */
  function stageSpecAutoHtml(order, d) {
    var hide = hideBarcodes(state);
    var goodsMode = isGoods(state);
    /* R5：数字物料（自主判箱）与仅商品条码模式都改为「先点选箱型」；
       digital 点选后在工作区上方显示所选箱型规格条码，goods 点选即提交确认。实体物料仍扫实体规格卡。 */
    var pickable = !hide || goodsMode;
    var all = specsList();
    var codes = specCodesForDiff(d);
    var byCode = {};
    all.forEach(function (sp) { byCode[sp.code] = sp; });
    var options = codes.map(function (c) {
      var sp = byCode[c] || specMetaFor(c);
      var tone = sp.tone || 'amber';
      return '<div class="judge-opt spec-' + esc(String(sp.code).toLowerCase()) + (pickable ? ' is-pickable' : '') + '" data-spec="' + esc(sp.code) + '" data-tone="' + esc(tone) + '"' +
        (pickable ? ' role="button" tabindex="0" aria-label="' + (goodsMode ? '选择 ' : '点击查看 ') + esc(sp.code) + ' ' + esc(sp.name) + (goodsMode ? ' 的规格条码并确认箱型' : ' 对应的规格条码') + '"' : '') + '>' +
        '<div class="jo-head"><span class="jo-badge">' + esc(sp.code) + '</span><span class="jo-name"><b>' + esc(sp.name) + '</b><small>' + esc(sp.nameEn || '') + '</small></span></div>' +
        '<div class="jo-dims"><i class="bi bi-box"></i> ' + esc(sp.dimText || '') + '<span class="jo-sep">·</span>承重 ≤ ' + esc(String(sp.maxWeightKg != null ? sp.maxWeightKg : '—')) + ' kg</div>' +
        '<div class="jo-mat"><i class="bi bi-layers"></i> ' + esc(sp.material || '') + (sp.tagline ? ' · ' + esc(sp.tagline) : '') + '</div>' +
        '</div>';
    }).join('');
    var mult = Number(d.penaltyMultiplier) || 1;
    var penalty = penaltyWithMult('penaltyWrongSpec', d);
    var weightText = order.weightText || ((order.weightKg || 0) + ' kg');
    var stageDesc = goodsMode
      ? '本班次不提供推荐箱型，请根据物品尺寸与重量自主判箱；仅商品条码模式无需扫描规格条码，请在下方点击你选择的箱型确认。'
      : (hide ? '本班次不提供推荐箱型，请根据物品尺寸与重量自主判箱，并扫描对应包装规格条码（实体规格卡）。' : '本班次不提供推荐箱型，请根据物品尺寸与重量自主判箱：先点击下方你判断的箱型，再扫描出现的对应包装规格条码。');
    var waitHtml;
    if (goodsMode) {
      waitHtml = '<div class="judge-wait" id="judgeWait"><span class="jw-pulse"></span><i class="bi bi-hand-index-thumb"></i><div><b>请在显示端点选箱型确认</b><small>点选下方任一箱型即提交确认；选错规格将按倍率扣款，请核对物品尺寸与承重后再点。</small></div></div>';
    } else if (hide) {
      waitHtml = '<div class="judge-wait" id="judgeWait"><span class="jw-pulse"></span><i class="bi bi-upc-scan"></i><div><b>等待扫描包装规格条码</b><small>请用扫码端扫描实体箱体或规格卡上的包装规格条码；扫错规格将按倍率扣款。</small></div></div>';
    } else {
      waitHtml = '<div class="judge-wait" id="judgeWait"><span class="jw-pulse"></span><i class="bi bi-hand-index-thumb"></i><div><b>先点击你判断的箱型</b><small>点击下方任一箱型后，这里会显示对应的规格条码，再用扫码端扫描它确认；扫错规格将按倍率扣款。</small></div></div>';
    }
    return '<div class="stage stage-spec stage-spec-auto" data-mode="auto">' +
      stageHead('STEP 02 · JUDGE &amp; CHOOSE CARTON', '看物品，<em>自主判箱。</em>', stageDesc, '<span class="rec-tag rec-tag-auto"><i class="bi bi-compass"></i> 自主判箱 · 无推荐</span>') +
      '<div class="judge-facts">' +
        '<div class="jf-item"><span class="jf-k"><i class="bi bi-box"></i> 物品尺寸</span><b>' + esc(order.dimText || '—') + '</b></div>' +
        '<div class="jf-item"><span class="jf-k"><i class="bi bi-speedometer2"></i> 物品重量</span><b>' + esc(weightText) + '</b></div>' +
        '<div class="jf-rule"><i class="bi bi-lightbulb"></i><span>判箱规则：箱内三边各预留约 1 cm 缓冲能装下物品、且物品重量不超过承重上限；在可用箱型中选择<b>能装下的最小一档</b>。</span></div>' +
      '</div>' +
      '<div class="judge-grid-h"><span><i class="bi bi-boxes"></i> 全部可选箱型</span><b>' + codes.length + ' 档 · 由小到大</b></div>' +
      '<div class="judge-pick" id="judgePick" hidden></div>' +
      '<div class="judge-grid">' + options + '</div>' +
      waitHtml +
      '<div class="spec-footnote"><i class="bi bi-exclamation-circle"></i> ' + (goodsMode ? '点错箱型将扣款 ' : '扫错规格将扣款 ') + '<b>' + money(penalty) + '</b>' + (mult !== 1 ? '（基础 ' + money(penaltyFor('penaltyWrongSpec')) + ' × ' + fmtMult(mult).replace('×', '') + '）' : '') + (goodsMode ? '；请核对物品尺寸与承重后再点选确认。' : '；请核对物品尺寸与承重后再扫描。') + '</div>' +
      '</div>';
  }

  function stageLabelsHtml(order) {
    var d = diffOfState(state);
    var mult = Number(d.penaltyMultiplier) || 1;
    var hide = hideBarcodes(state);
    var goodsMode = isGoods(state);
    var defs = labelsOf(order);
    var accepted = order.acceptedLabels || [];
    var doneCount = defs.filter(function (l) { return accepted.indexOf(l.id) !== -1; }).length;
    var remain = Math.max(0, defs.length - doneCount);

    var grid = defs.map(function (l) {
      var isDone = accepted.indexOf(l.id) !== -1;
      var isExtra = isExtraLabel(order, l);
      var bcBox;
      if (goodsMode) {
        /* R5：仅商品条码模式没有标签条码可扫 —— 每张标签卡改为显示端点击确认。 */
        bcBox = isDone
          ? '<div class="lc-barcode-box is-goods-click is-checked"><span class="lcb-ico"><i class="bi bi-check2-circle"></i></span><span class="lcb-txt"><b>已确认贴上「' + esc(l.name || '') + '」</b><small>本张标签已核验</small></span></div>'
          : '<div class="lc-barcode-box is-goods-click"><span class="lcb-ico"><i class="bi bi-hand-index-thumb"></i></span><span class="lcb-txt"><b>点击确认已贴上「' + esc(l.name || '') + '」</b><small>仅商品条码模式 · 无需扫描标签条码</small></span></div>';
      } else if (hide) {
        bcBox = '<div class="lc-barcode-box is-physical"><span class="lcb-ico"><i class="bi bi-printer"></i></span><span class="lcb-txt"><b>实体标签 · 不显示条码</b><small>请扫描实体标签卡上的「' + esc(l.name || '') + '」条码</small></span></div>';
      } else if (l.barcodeUrl) {
        bcBox = '<div class="lc-barcode-box"><img src="' + esc(barcodeImgUrl(l.barcodeUrl)) + '" alt="' + esc((l.name || '') + ' 标签条码') + '" loading="lazy" draggable="false"></div>';
      } else {
        bcBox = '<div class="lc-barcode-box is-physical"><span class="lcb-ico"><i class="bi bi-tag"></i></span><span class="lcb-txt"><b>标签条码暂未下发</b><small>请稍候或改用实体标签卡</small></span></div>';
      }
      var goodsClickable = goodsMode && !isDone;
      return '<div class="label-card tone-' + esc(toneSafe(l.tone || 'amber')) + (isDone ? ' is-done' : '') + (isExtra ? ' is-extra' : '') + (hide && !goodsMode ? ' is-physical' : '') + (goodsMode ? ' is-goods-click' : '') + '" data-label-id="' + esc(l.id) + '" data-extra="' + (isExtra ? '1' : '0') + '"' +
        (goodsClickable ? ' role="button" tabindex="0" aria-label="确认已贴上 ' + esc(l.name || '') + ' 标签"' : '') + '>' +
        '<div class="lc-head">' +
          '<span class="lc-icon"><i class="bi ' + esc(iconClass(l.icon, 'bi-tag')) + '"></i></span>' +
          '<div class="lc-name"><b>' + esc(l.name || '') + (isExtra ? ' <em class="lc-extra-tag"><i class="bi bi-megaphone"></i> 临时新规</em>' : '') + '</b><small>' + esc(l.nameEn || '') + '</small></div>' +
          '<span class="lc-check">' + (isDone ? '<i class="bi bi-check-lg"></i>' : '') + '</span>' +
        '</div>' +
        '<div class="lc-hint"><i class="bi bi-info-circle"></i> ' + esc(l.hint || '扫描标签条码完成确认') + '</div>' +
        bcBox +
        '</div>';
    }).join('');

    var headDesc = goodsMode
      ? '仅商品条码模式无需扫描标签条码，请逐张点击下方标签卡，确认已贴上对应标签。每张标签只能确认一次；贴错、漏贴都会影响本单。'
      : (hide ? '扫描实体标签卡上的标签条码（显示端不显示条码）。每张标签只能确认一次；多贴、错贴或漏贴都会影响本单。' : '扫描所需标签条码。每张标签只能确认一次；多贴、错贴或漏贴都会影响本单。');
    var footLeft = goodsMode
      ? ('还需 ' + remain + ' 张标签；请逐张点击标签卡确认已贴。')
      : ('还需 ' + remain + ' 张标签；请按订单要求逐一扫描确认。');
    return '<div class="stage stage-labels' + (doneCount > 0 ? ' has-done' : '') + '">' +
      stageHead('STEP 03 · APPLY LABELS', '按单<em>核对标签</em>，贴对每一张。', headDesc, '<span class="labels-progress">已贴 <b>' + doneCount + '</b> / ' + defs.length + '</span>') +
      '<div class="label-grid">' + grid + '</div>' +
      '<div class="label-footer"><span><i class="bi bi-info-circle"></i> ' + footLeft + '</span><span>错贴标签扣款 <b>−' + money(penaltyWithMult('penaltyWrongLabel', d)) + '</b>' + (mult !== 1 ? '（×' + fmtMult(mult).replace('×', '') + '）' : '') + '</span></div>' +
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

  /* ==========================================================================
     R5：显示端点选确认
     - 仅商品条码模式：点选箱型 = 确认规格（PSSPEC），逐张点击标签卡 = 确认标签（PSLABEL）；
       数字仍在扫码端九宫格确认。
     - 数字物料的自主判箱（进阶/大师）：先点选箱型，只在本页显示所选箱型的规格条码，再用扫码端扫描确认。
     - 实体物料：不提供点选提交，仍扫实体卡。
     ========================================================================== */
  function activeOrderNow() {
    if (!state || !state.orders) { return null; }
    for (var i = 0; i < state.orders.length; i++) {
      if (state.orders[i] && state.orders[i].status === 'Active') { return state.orders[i]; }
    }
    return null;
  }

  function pickJudgeCarton(code) {
    var sp = null;
    specsList().forEach(function (x) { if (x && x.code === code) { sp = x; } });
    if (!sp) { sp = specMetaFor(code); }
    if (!sp) { return; }
    judgePicked = code;
    var ws = byId('workspace');
    if (!ws) { return; }
    var opts = ws.querySelectorAll('.judge-opt');
    for (var i = 0; i < opts.length; i++) {
      opts[i].classList.toggle('is-picked', opts[i].getAttribute('data-spec') === code);
    }
    var slot = byId('judgePick');
    if (!slot) { return; }
    var maxW = sp.maxWeightKg != null ? sp.maxWeightKg : '—';
    slot.innerHTML = '<div class="spec-barcode-card judge-barcode-card">' +
      '<div class="sbc-copy"><span>SPEC BARCODE · 规格条码</span><b>已选 ' + esc(code) + ' · ' + esc(sp.name || '') + '</b><small>' + esc(sp.dimText || '') + ' · 最大承重 ' + esc(String(maxW)) + ' kg</small></div>' +
      '<img src="/PackSort/Barcode?text=' + encodeURIComponent('PSSPEC:' + code) + '&mw=3&h=160" alt="' + esc(code + ' ' + (sp.name || '') + ' 包装规格条码') + '" draggable="false"></div>';
    slot.hidden = false;
    var wait = byId('judgeWait');
    if (wait) {
      var b = wait.querySelector('b');
      var sm = wait.querySelector('small');
      if (b) { b.textContent = '请扫描出现的包装规格条码'; }
      if (sm) { sm.textContent = '已选 ' + code + ' ' + (sp.name || '') + '：用扫码端扫描上方条码确认；扫错规格将按倍率扣款。'; }
    }
    try { PS.sound.play('click'); } catch (e) { /* noop */ }
  }

  async function submitWorkspaceScan(raw, target) {
    if (workspaceBusy || !sessionId || !state || state.status !== 'Playing') { return; }
    workspaceBusy = true;
    var ws = byId('workspace');
    if (ws) { ws.classList.add('is-busy'); }
    if (target && target.classList) { target.classList.add('is-pending'); }
    try {
      var res = await PS.apiPost('/sessions/' + encodeURIComponent(sessionId) + '/action', {
        type: 'scan', rawCode: raw, actionId: makeActionId('ui')
      });
      if (res && res.state) { judgePicked = ''; applyState(res.state); }
      if (res && res.outcome === 'ignored') {
        PS.toast({ type: 'info', title: '暂无需操作', message: res.message || '请按页面提示继续。', icon: 'bi-info-circle' });
      }
    } catch (e) {
      var d = e && e.data;
      if (d && d.state) {
        /* 服务端已把错误后的状态带回（含扣款 / 事件 / 订单状态）；applyState 会派发扣款提示与音效。 */
        judgePicked = '';
        applyState(d.state);
      } else {
        PS.toast({ type: 'error', title: '操作未生效', message: (e && e.message) || '请检查网络后重试。', icon: 'bi-wifi-off' });
      }
    } finally {
      workspaceBusy = false;
      var ws2 = byId('workspace');
      if (ws2) { ws2.classList.remove('is-busy'); }
      if (target && target.classList) { target.classList.remove('is-pending'); }
    }
  }

  function onWorkspaceClick(e) {
    if (!state || state.status !== 'Playing' || workspaceBusy) { return; }
    var ws = byId('workspace');
    if (!ws || !e.target || !ws.contains(e.target)) { return; }
    if (e.target.closest && e.target.closest('#judgePick')) { return; }
    var active = activeOrderNow();
    if (!active) { return; }
    var stage = active.stage || 'awaiting_order';
    var goods = isGoods(state);
    var target = e.target.closest ? e.target.closest('[data-spec], .label-card') : null;
    if (!target) { return; }

    if (stage === 'awaiting_spec') {
      var code = target.getAttribute('data-spec');
      if (!code) { return; }
      if (goods) {
        submitWorkspaceScan('PSSPEC:' + code, target);
        return;
      }
      /* 数字物料的自主判箱：只切出规格条码，不提交；由扫码端扫 PSSPEC 确认。 */
      if (!hideBarcodes(state) && target.classList.contains('judge-opt')) {
        pickJudgeCarton(code);
      }
      return;
    }

    if (stage === 'awaiting_labels' && goods && target.classList.contains('label-card')) {
      if (target.classList.contains('is-done')) { return; }
      var labelId = target.getAttribute('data-label-id');
      if (!labelId) { return; }
      submitWorkspaceScan('PSLABEL:' + labelId, target);
    }
  }

  function onWorkspaceKeydown(e) {
    if (e.key !== 'Enter' && e.key !== ' ' && e.key !== 'Spacebar') { return; }
    var t = e.target;
    if (!t || !t.getAttribute || t.getAttribute('role') !== 'button') { return; }
    if (t.closest && t.closest('#judgePick')) { return; }
    e.preventDefault();
    if (typeof t.click === 'function') { t.click(); }
  }

  function workspaceSignature(order) {
    if (!order) { return ''; }
    var fields = numericFieldsOf(order);
    var d = diffOfState(state);
    var incs = incidentsOf(state);
    var incSig = incs.map(function (i) { return [i.id, i.status || '', i.awarded || 0, i.resolvedAtUtc || ''].join(':'); }).join(',');
    return [order.id, d.code, d.showRecommendation === false ? 'auto' : 'rec', order.stage || 'awaiting_order', (order.acceptedLabels || []).join(','), extraLabelIds(order).join(','), order.spec || '', fields.map(function (f) { return String(f.key) + '=' + String(f.value); }).join(','),
    normalizeMaterialMode(state && state.materialMode), order.goodsBarcodeUrl || '', order.sku || '', incSig, String((state && state.eventBonus) || 0), String((state && state.eventCount) || 0), String((state && state.plannedIncidentCount) || 0), String(state && state.nextEventOrderSeq != null ? state.nextEventOrderSeq : ''), aiModeLabel(state), aiIntensityOf(state).toFixed(2)].join('|');
  }

  function renderWorkspace(active) {
    var ws = byId('workspace');
    if (!ws) { return; }
    if (!active) {
      workspaceSig = '';
      workspaceOrderId = '';
      workspaceStage = '';
      judgePicked = '';
      ws.innerHTML = '<div class="ws-panel panel"><div class="ws-empty"><span class="spinner"></span><span>全部包装任务已提交，正在结算本班账目…</span></div></div>';
      return;
    }
    var stage = active.stage || 'awaiting_order';
    if (workspaceStage !== stage || workspaceOrderId !== active.id) {
      judgePicked = '';
      workspaceStage = stage;
    }
    var sig = workspaceSignature(active);
    if (sig === workspaceSig && ws.querySelector('.ws-panel')) { return; }
    workspaceSig = sig;
    workspaceOrderId = active.id;

    var d = diffOfState(state);
    var body = '';
    if (stage === 'awaiting_spec') { body = stageSpecHtml(active); }
    else if (stage === 'awaiting_labels') { body = stageLabelsHtml(active); }
    else if (stage === 'awaiting_numeric') { body = stageNumericHtml(active); }
    else { body = stageOrderHtml(active); }

    var phys = isPhysical(state);
    ws.innerHTML = incidentPanelHtml(state) +
      '<div class="ws-panel panel" data-stage="' + esc(stage) + '" data-order-id="' + esc(active.id) + '">' +
      '<div class="ws-top">' +
        '<span class="ws-eyebrow"><i class="bi bi-upc-scan"></i> WORKSTATION A-07 <span class="sep">/</span> ' + esc(stageEyebrow(stage, d)) + '</span>' +
        '<span class="ws-top-right"><span class="ws-order-pill"><span>' + esc(active.orderNo || '') + '</span><small>#' + pad2(active.seq) + '</small></span>' +
        (phys ? '<a class="ws-sheet-btn" href="' + esc(orderSheetHref()) + '" target="_blank" rel="noopener"><i class="bi bi-printer"></i><span>打印订单条码页</span></a>' : '') +
        '</span>' +
      '</div>' +
      stepFlowHtml(active, stage, d) +
      '<div class="ws-body"><div class="ws-stage">' + ticketHtml(active) + body + '</div></div>' +
      '</div>';
    tickIncidents();
  }

  function renderGuide(active) {
    var box = byId('guidePanel');
    if (!box) { return; }
    var d = diffOfState(state);
    var autoMode = d.showRecommendation === false;
    var mult = Number(d.penaltyMultiplier) || 1;
    var phys = isPhysical(state);
    var goods = isGoods(state);
    var hide = phys || goods;
    var mat = materialMetaFor(state && state.materialMode);
    var stepLabels = stepLabelsFor(d);
    var stage = active ? (active.stage || 'awaiting_order') : 'awaiting_order';
    var cur = active ? (STAGE_INDEX[stage] != null ? STAGE_INDEX[stage] : 0) : 0;
    var defs = labelsOf(active);
    var hasLabels = defs.length > 0;
    var hasNumeric = numericFieldsOf(active).length > 0;
    var descs = [
      phys ? '打开打印好的订单条码页，用扫码端扫描纸质订单条码' : (goods ? '扫商品条码接单（仅商品条码模式只显示每单商品条码）' : '扫描订单条码或输入订单号接入工位'),
      goods ? '在显示端点击你实际使用的箱型确认（无需扫规格条码）' : (autoMode ? ('看尺寸与承重，先点击自主判箱的箱型' + (hide ? '，再扫实体规格条码' : '，再扫描出现的规格条码')) : ('看尺寸与承重，扫描推荐包装规格' + (hide ? '（实体规格卡）' : ''))),
      goods ? (hasLabels ? '在显示端逐张点击标签卡，确认已贴上所需标签' : '本单无需标签，自动跳过') : (hasLabels ? (hide ? '按订单要求逐张扫描实体标签卡条码' : '按订单要求逐张扫描标签条码') : '本单无需标签，自动跳过'),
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
          ? '<span class="gm-mode gm-auto"><i class="bi bi-compass"></i> 本班模式：<b>' + (goods ? '自主判箱，点击确认' : (phys ? '自主判箱，扫码确认' : '自主判箱，点选取码再扫码确认')) + '</b></span>'
          : '<span class="gm-mode gm-rec"><i class="bi bi-stars"></i> 本班模式：<b>' + (goods ? '系统推荐，点击确认' : '系统推荐，扫码确认') + '</b></span>') +
        '<span class="gm-ai"><i class="bi bi-cpu"></i> AI 调度：<b>' + esc(aiModeLabel(state)) + ' ×' + aiIntensityOf(state).toFixed(2) + '</b> · 计划 ' + (Number(state && state.plannedIncidentCount) || 0) + ' 波</span>' +
        '<span class="gm-mat' + (phys ? ' is-physical' : '') + (goods ? ' is-goods' : '') + '"><i class="bi ' + esc(mat.icon) + '"></i> 物料：<b>' + esc(mat.name) + (phys ? '（无条码）' : (goods ? '（仅商品条码）' : '')) + '</b></span>' +
        '<span class="gm-num"><i class="bi bi-phone"></i> 数字确认：<b>扫码端九宫格确认</b></span>' +
      '</div>' +
      '<div class="guide-tip"><b>' + (phys ? '实体物料提示' : (goods ? '仅商品条码提示' : '节奏提示')) + '</b>　' + (phys ? '先打印本局订单条码页再开工；显示端全程不显示任何条码，订单扫纸质条码、规格与标签扫实体卡。' : (goods ? '显示端只显示每单的商品条码；订单、规格、标签等其他条码都不显示。扫商品码接单后，请在显示端依次点选箱型、逐张点击确认标签卡；若有数字项，显示端仅展示只读要求值，数字在扫码端九宫格确认。AI 突发事件会语音播报，留意音效开关。' : '先看清物品与订单，再下扫码枪；不确定时慢一秒，比扫错扣款更划算。AI 突发事件到来时，先读清规则再做。')) + '</div>' +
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
    document.body.dataset.materialMode = normalizeMaterialMode(next && next.materialMode);
    var railSheet = byId('railOrderSheet');
    if (railSheet) {
      railSheet.hidden = !isPhysical(next);
      if (railSheet.tagName === 'A') { railSheet.setAttribute('href', orderSheetHref(next.sessionId || sessionId)); railSheet.setAttribute('target', '_blank'); railSheet.setAttribute('rel', 'noopener'); }
    }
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
      /* R4：新到达的 AI 事件（突发 / 奖励 / 失败或超时未达成）逐条交给 PS.voice 朗读；是否静音、去重由 common.js 统一处理。 */
      if (ev && (ev.type === 'event_alert' || ev.type === 'event_bonus' || ev.type === 'event_fail')) {
        try {
          if (PS.voice && typeof PS.voice.speakEvent === 'function') { PS.voice.speakEvent(sessionId || (state && state.id) || '', ev); }
        } catch (eVoice) { /* noop */ }
      }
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

        /* ---- 第三轮：AI 调度突发事件 ---- */
        case 'event_alert': {
          var aim = incidentMeta(ev.kind || '');
          var atitle = safeText(ev.title || ('AI 事件 · ' + aim.label));
          var amsg = safeText(ev.message || 'AI 调度触发了新的突发任务，请留意工位 AI 面板。');
          playEffect('event_alert', 0.55);
          try {
            PS.toast({ type: 'warning', title: atitle, message: amsg, icon: iconClass(ev.icon, aim.icon) });
          } catch (eAlert) {
            PS.toast({ type: 'info', title: atitle, message: amsg, icon: iconClass(ev.icon, aim.icon) });
          }
          break;
        }

        case 'event_bonus': {
          var bamt = '+' + money(Math.abs(Number(ev.amount) || 0));
          var btitle = safeText(ev.title || 'AI 事件奖励 · 已发放');
          var bmsg = safeText(ev.message || '事件奖励已计入本班账目。');
          playEffect('event_bonus', 0.6);
          PS.toast({ type: 'gold', title: btitle, message: bmsg, amount: bamt, icon: 'bi-gift' });
          showScanFeedback('success', 'bi-gift', 'AI 事件奖励已到账', bmsg || '事件奖励已计入本班账目', bamt);
          try { PS.confetti(30); } catch (eBonus) { /* noop */ }
          break;
        }

        case 'event_fail': {
          var ftitle = safeText(ev.title || 'AI 事件未达成 · 奖励作废');
          var fmsg = safeText(ev.message || '本次事件奖励未达成，调整节奏继续下一单。');
          playEffect('event_fail', 0.52);
          PS.toast({ type: 'info', title: ftitle, message: fmsg, icon: 'bi-shield-exclamation' });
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
    var bonusMap = eventBonusByOrder(next);
    var rows = orders.map(function (o) {
      if (o && o.status === 'Expired') {
        /* R4 超时未完成：不计件、无事件收入，明确显示「超时未完成」与「—」，不参与净收入加总（净收入以服务端为准）。 */
        return '<div class="fot-row is-expired" data-order-status="Expired">' +
          '<div class="fot-thumb"><img src="' + esc(o.image || '') + '" alt="' + esc(o.name || '') + '" loading="lazy"></div>' +
          '<div class="fot-main"><b>' + esc(o.name || '') + '</b><small>' + esc(o.orderNo || '') + ' · ' + esc(o.sku || '') + '</small></div>' +
          '<div class="fot-spec"><span class="tag tag-expired"><i class="bi bi-hourglass-bottom"></i> 超时未完成</span></div>' +
          '<div class="fot-net"><b class="fot-expired-mark">—</b><small>不计件 · 不参与净收入</small></div>' +
          '</div>';
      }
      var piece = Number(o.pieceAmount) || 0;
      var pen = Number(o.penaltyAmount) || 0;
      var net = piece - pen;
      var evBonus = Number(bonusMap[o.id] || 0);
      return '<div class="fot-row">' +
        '<div class="fot-thumb"><img src="' + esc(o.image || '') + '" alt="' + esc(o.name || '') + '" loading="lazy"></div>' +
        '<div class="fot-main"><b>' + esc(o.name || '') + '</b><small>' + esc(o.orderNo || '') + ' · ' + esc(o.sku || '') + '</small></div>' +
        '<div class="fot-spec"><span class="tag tag-amber">' + (o.spec ? (esc(o.spec) + ' · ' + esc(o.specName || '')) : '待判箱') + '</span></div>' +
        '<div class="fot-net"><b class="' + (pen > 0 ? 'has-pen' : '') + '">' + money(net) + '</b>' + (evBonus > 0 ? '<small class="fot-bonus"><i class="bi bi-gift"></i> 事件 +' + money(evBonus) + '</small>' : '') + (pen > 0 ? '<small>扣款 −' + money(pen) + '</small>' : '') + '</div>' +
        '</div>';
    }).join('');
    return head + rows;
  }

  function finishLedgerHtml(next) {
    var orders = next.orders || [];
    var events = (next.events || []).filter(function (e) { return e.type === 'order_completed' || e.type === 'deducted' || e.type === 'event_bonus' || e.type === 'event_fail'; });
    var rows = [];
    events.forEach(function (ev) {
      var o = orders.filter(function (x) { return x.id === ev.orderId; })[0] || null;
      if (ev.type === 'order_completed') {
        rows.push('<div class="ledger-row is-earn">' +
          '<span class="ledger-icon"><i class="bi bi-plus-lg"></i></span>' +
          '<div class="ledger-info"><b>计件入账 · ' + esc(o ? o.name : '包装完成') + '</b><small>' + esc((o ? o.orderNo : '—') + ' · ' + (o ? (o.spec ? (o.spec + ' ' + (o.specName || '')) : '包装校验通过') : '包装校验通过')) + '</small></div>' +
          '<span class="ledger-amt">+' + money(Math.abs(Number(ev.amount) || 0)) + '</span>' +
          '</div>');
      } else if (ev.type === 'event_bonus') {
        var bmsg = safeText(ev.message || '事件奖励已计入本班账目。');
        rows.push('<div class="ledger-row is-event">' +
          '<span class="ledger-icon"><i class="bi bi-gift"></i></span>' +
          '<div class="ledger-info"><b>事件奖励到账' + (o ? ' · ' + esc(o.name) : '') + '</b><small>' + esc((o ? o.orderNo + ' · ' : '') + bmsg) + '</small></div>' +
          '<span class="ledger-amt">+' + money(Math.abs(Number(ev.amount) || 0)) + '</span>' +
          '</div>');
      } else if (ev.type === 'event_fail') {
        var fmsg = safeText(ev.message || '本次事件奖励未达成。');
        var ftitle = safeText(ev.title || 'AI 事件未达成 · 奖励作废');
        rows.push('<div class="ledger-row is-eventfail">' +
          '<span class="ledger-icon"><i class="bi bi-shield-exclamation"></i></span>' +
          '<div class="ledger-info"><b>' + esc(ftitle) + '</b><small>' + esc((o ? o.orderNo + ' · ' : '') + fmsg) + '</small></div>' +
          '<span class="ledger-amt">—</span>' +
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
      '<div class="ledger-info"><b>实得净收入</b><small>计件 ' + money(next.earned || 0) + ' + 事件奖励 ' + money(next.eventBonus || 0) + ' − 违规扣款 ' + money(next.deducted || 0) + ' · 共 ' + (next.penaltyCount || 0) + ' 次扣款 · ' + (next.eventCount || 0) + ' 波事件</small></div>' +
      '<span class="ledger-amt">' + money(next.net || 0) + '</span>' +
      '</div>');
    return rows.join('');
  }

  function renderFinished(next) {
    var grade = next.grade || computeGrade(next);
    var meta = GRADE_META[grade] || GRADE_META.B;
    var d = diffOfState(next);
    var mat = materialMetaFor(next && next.materialMode);
    var tl = timeLimitOfState(next);
    var timed = tl > 0;
    var timedOut = !!next.timedOut;
    /* R4：限时超时收工时，评级仍按违规/准确率口径（数据/API/榜单不改），但文案不再称「通关」，
       避免「完成 1/24 单」却配「零失误通关」的误导。仅 timedOut 时替换展示文案。 */
    if (timedOut) {
      var timeoutDesc = {
        S: '已完成的订单零失误；限时结束，下一班再快一点。',
        A: '已完成的订单节奏稳定、校验精准；限时结束，下一班再快一点。',
        B: '已完成的订单流程已经跑通；限时结束，下一班再快一点。',
        C: '别急，留意扫描对象与数字确认；限时结束，下一班再稳一点。'
      };
      meta = { label: grade === 'S' ? '零失误 · 限时收工' : meta.label, desc: timeoutDesc[grade] || timeoutDesc.C, stars: meta.stars };
    }
    document.body.dataset.difficulty = d.code;
    document.body.dataset.materialMode = normalizeMaterialMode(next && next.materialMode);
    var card = document.querySelector('.finish-grade-card');
    if (card) { card.dataset.grade = grade; }
    document.body.dataset.timedOut = timedOut ? '1' : '0';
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

    /* R4：限时 / 超时 的标题、副标题、徽章与结算单标题。 */
    var headline = byId('finishHeadline');
    if (headline) {
      if (timedOut) { headline.innerHTML = '时间到，<em>本班次收工。</em>'; }
      else if (timed) { headline.innerHTML = '限时挑战，<em>收工。</em>'; }
      else { headline.innerHTML = '本班次，<em>收工。</em>'; }
    }
    var fEyebrow = byId('finishEyebrow');
    if (fEyebrow) { fEyebrow.textContent = timedOut ? ('TIME UP · 限时收工' + (tl > 0 ? ' · ' + tl + ' 分钟' : '')) : (timed ? ('TIME ATTACK COMPLETE · 限时挑战完成 · ' + tl + ' 分钟') : 'SHIFT COMPLETE · 班次总结算'); }
    var fTimed = byId('finishTimedBadge');
    if (fTimed) {
      fTimed.hidden = !timed;
      fTimed.classList.toggle('is-timeout', timedOut);
      fTimed.innerHTML = timed ? ('<i class="bi ' + (timedOut ? 'bi-hourglass-bottom' : 'bi-hourglass-split') + '"></i> <span id="finishTimedText">限时 ' + tl + ' 分钟' + (timedOut ? ' · 超时收工' : '') + '</span>') : '';
    }
    var payslipTitle = byId('finishPayslipTitle');
    if (payslipTitle) { payslipTitle.textContent = timedOut ? '班次结算单 · 限时超时' : (timed ? '班次结算单 · 限时 ' + tl + ' 分钟' : '班次结算单'); }
    if (timedOut) {
      setText('finishSub', '限时挑战结束 · 完成 ' + completed + ' / ' + total + ' 单，未完成订单不计件');
    } else if (timed) {
      setText('finishSub', '限时 ' + tl + ' 分钟内全部 ' + completed + ' 单已完成包装与校验（' + d.name + ' · 扣款 ' + fmtMult(d.penaltyMultiplier) + ' · ' + mat.name + '），账目已结算。');
    } else {
      setText('finishSub', '全部 ' + completed + ' 单已完成包装与校验（' + d.name + ' · 扣款 ' + fmtMult(d.penaltyMultiplier) + ' · ' + mat.name + '），账目已结算。');
    }
    var diffBadge = byId('finishDiffBadge');
    if (diffBadge) {
      diffBadge.setAttribute('data-diff', d.code);
      diffBadge.innerHTML = '<i class="bi ' + esc(DIFF_ICONS[d.code] || 'bi-stars') + '"></i> ' + esc(d.name + ' · ' + d.nameEn);
    }
    var slipDiff = byId('finishPayslipDiff');
    if (slipDiff) {
      slipDiff.setAttribute('data-diff', d.code);
      slipDiff.textContent = d.name + ' · ' + d.nameEn + ' · ' + mat.name + (timed ? ' · 限时 ' + tl + ' 分钟' : '');
    }
    var diffMeta = byId('finishDiffMeta');
    if (diffMeta) {
      diffMeta.textContent = '本班难度：' + d.name + ' · ' + diffModeText(d) + ' · 扣款 ' + fmtMult(d.penaltyMultiplier) + ' · 确认码 ' + d.confirmDigits + ' 位 · ' + mat.name + (timed ? ' · 限时 ' + tl + ' 分钟' + (timedOut ? '（超时收工）' : '') : '') + ' · AI 调度 ' + aiModeLabel(next) + ' ×' + aiIntensityOf(next).toFixed(2);
    }
    var evBonusAmt = Number(next.eventBonus) || 0;
    var evCount = Number(next.eventCount) || 0;
    var evRow = byId('finishEventRow');
    if (evRow) { evRow.classList.toggle('has-event', evBonusAmt > 0); }
    setText('finishEventBonus', '+' + money(evBonusAmt));
    setText('finishEventCount', evCount + ' 波');
    setText('finishEventKpi', '+' + money(evBonusAmt));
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
    var finSheet = byId('btnFinishOrderSheet');
    if (finSheet) {
      var finPhys = isPhysical(next);
      finSheet.hidden = !finPhys;
      finSheet.setAttribute('href', orderSheetHref(next.sessionId || next.id || ''));
    }
    renderFinishLeaderboard(next);
  }

  /* 限时结算单里的「限时榜」结果：按本局 timeLimit + 难度读取 top 10，用 rows.find(sessionId === state.id) 找本班名次。 */
  async function renderFinishLeaderboard(next) {
    var panel = byId('finishLbPanel');
    var body = byId('finishLbBody');
    var pill = byId('finishLbPill');
    if (!panel || !body) { return; }
    var tl = timeLimitOfState(next);
    if (!(tl > 0)) { panel.hidden = true; body.innerHTML = ''; return; }
    panel.hidden = false;
    var d = diffOfState(next);
    var sid = next.id || next.sessionId || sessionId || '';
    var mySeq = ++finishLbReq;
    if (pill) { pill.textContent = '读取中…'; }
    body.innerHTML = '<div class="flb-loading"><span class="spinner"></span><span>正在读取 ' + tl + ' 分钟榜 · ' + esc(d.name) + '…</span></div>';
    var data = null;
    var failed = false;
    try {
      data = await PS.apiGet('/leaderboard?timeLimit=' + tl + '&difficulty=' + encodeURIComponent(d.code) + '&limit=10');
    } catch (e) { failed = true; }
    if (mySeq !== finishLbReq) { return; }
    if (failed || !data || !data.rows) {
      if (pill) { pill.textContent = '暂不可用'; }
      body.innerHTML = '<div class="flb-empty"><i class="bi bi-wifi-off"></i><span>限时榜暂时无法读取，不影响本班结算；返回大厅后可查看完整榜单。</span></div>';
      return;
    }
    var rows = data.rows || [];
    var me = rows.filter(function (r) { return r && r.sessionId === sid; })[0] || null;
    var myRank = me ? (Number(me.rank) || 0) : 0;
    var total = Number(data.total) || rows.length;
    if (pill) { pill.textContent = myRank > 0 ? ('第 ' + myRank + ' 名') : '未上榜'; }
    var top3 = rows.slice(0, 3).map(function (r) {
      var rank = Number(r.rank) || 0;
      var mm = materialMetaFor(r.materialMode || 'digital');
      var mine = r.isMe || r.sessionId === sid;
      return '<div class="flb-row' + (rank >= 1 && rank <= 3 ? ' is-top' + rank : '') + (mine ? ' is-me' : '') + '">' +
        '<span class="flb-rank">' + rank + '</span>' +
        '<span class="flb-player">' + esc(r.player || '包装员') + (mine ? '<em>我</em>' : '') + '</span>' +
        '<span class="flb-tags"><span class="lb-tag lb-tag-diff" data-diff="' + esc(difficultyByCode(r.difficulty).code) + '">' + esc(r.difficultyName || difficultyByCode(r.difficulty).name) + '</span><span class="lb-tag lb-tag-mode" data-mode="' + esc(mm.code) + '"><i class="bi ' + esc(mm.icon) + '"></i> ' + esc(mm.name) + '</span></span>' +
        '<span class="flb-net">' + money(Number(r.net) || 0) + '</span>' +
        '<span class="flb-orders">' + (Number(r.completedOrders) || 0) + '/' + (Number(r.totalOrders) || 0) + '</span>' +
        '</div>';
    }).join('');
    var rankBlock = myRank > 0
      ? '<div class="flb-result is-ranked"><span class="flb-k">本班限时榜名次</span><b class="flb-rank-big">' + tl + ' 分钟榜 · ' + esc(d.name) + ' 第 ' + myRank + ' 名</b><span class="flb-sub">共 ' + total + ' 人上榜 · 净收入 ' + money(Number(me.net) || 0) + ' · 完成 ' + (Number(me.completedOrders) || 0) + '/' + (Number(me.totalOrders) || 0) + ' 单' + (me.timedOut ? ' · 超时收工' : '') + '</span></div>'
      : '<div class="flb-result is-unranked"><span class="flb-k">本班限时榜名次</span><b class="flb-rank-big">未上榜</b><span class="flb-sub">' + ((Number(next.completedOrders) || 0) <= 0 ? '本班未完成任何订单（完成 0 单不入榜）。下一班再来冲榜！' : '暂未进入 ' + tl + ' 分钟榜 · ' + esc(d.name) + ' 前 10，下一班再来冲榜！') + '</span></div>';
    var lbBtn = '<button class="link-btn" type="button" data-go-lb><i class="bi bi-bar-chart-line"></i> 查看完整榜单 <i class="bi bi-arrow-right"></i></button>';
    body.innerHTML = rankBlock +
      (top3 ? ('<div class="flb-top"><div class="flb-top-head"><span><i class="bi bi-trophy"></i> ' + tl + ' 分钟榜 · ' + esc(d.name) + ' Top 3</span>' + lbBtn + '</div><div class="flb-table">' + top3 + '</div></div>') : '') +
      '<div class="flb-foot"><span><i class="bi bi-info-circle"></i> 榜单按净收入从高到低排名，完成 0 单不入榜；完整榜单见大厅「限时榜」。</span>' + lbBtn + '</div>';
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
      try { await createNewSession(selectedDifficulty, selectedMaterialMode, selectedTimeLimit); } finally { demoPreparing = false; }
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
    on('btnStart', 'click', function () { createNewSession(selectedDifficulty, selectedMaterialMode, selectedTimeLimit); });
    on('btnPlayAgain', 'click', function () { createNewSession(currentPlayDifficulty(), currentPlayMaterialMode(), currentPlayTimeLimit()); });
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
    selectionTouched = true;
    selectedDifficulty = code;
    renderLanding();
      });
    }

    /* 物料模式：数字物料 / 实体物料（实体物料下显示端全程不显示任何条码）。 */
    var matOpts = byId('materialModeOptions');
    if (matOpts) {
      matOpts.addEventListener('click', function (e) {
        var opt = e.target && e.target.closest ? e.target.closest('[data-material-mode]') : null;
        if (!opt) { return; }
        var code = normalizeMaterialMode(opt.getAttribute('data-material-mode'));
    if (selectedMaterialMode === code) { return; }
    PS.sound.play('click');
    selectionTouched = true;
    selectedMaterialMode = code;
    renderLanding();
      });
    }

    /* 限时选择：不限时 / 5 分钟 / 10 分钟。 */
    var tlOpts = byId('timeLimitOptions');
    if (tlOpts) {
      tlOpts.addEventListener('click', function (e) {
        var opt = e.target && e.target.closest ? e.target.closest('[data-time-limit]') : null;
        if (!opt) { return; }
        var code = normalizeTimeLimit(opt.getAttribute('data-time-limit'));
        if (selectedTimeLimit === code) { return; }
        PS.sound.play('click');
        selectionTouched = true;
        selectedTimeLimit = code;
        renderLanding();
      });
    }

    /* 限时排行榜：5 / 10 分钟 tab 与难度筛选，切换时请求并局部重绘。 */
    var lbTabs = byId('leaderboardTabs');
    if (lbTabs) {
      lbTabs.addEventListener('click', function (e) {
        var btn = e.target && e.target.closest ? e.target.closest('[data-lb-time]') : null;
        if (!btn) { return; }
        var tl = Number(btn.getAttribute('data-lb-time')) === 10 ? 10 : 5;
        if (lbTimeLimit === tl) { return; }
        lbTimeLimit = tl;
        PS.sound.play('click');
        refreshLeaderboard();
      });
    }
    var lbFilters = byId('leaderboardFilters');
    if (lbFilters) {
      lbFilters.addEventListener('click', function (e) {
        var btn = e.target && e.target.closest ? e.target.closest('[data-lb-diff]') : null;
        if (!btn) { return; }
        var diff = btn.getAttribute('data-lb-diff') || 'all';
        if (['all', 'basic', 'advanced', 'master'].indexOf(diff) < 0 || lbDifficulty === diff) { return; }
        lbDifficulty = diff;
        PS.sound.play('click');
        refreshLeaderboard();
      });
    }

    /* 结算单内「查看完整榜单」：回大厅并滚动到限时榜（goHome 后刷新榜单）。 */
    var finLb = byId('finishLbPanel');
    if (finLb) {
      finLb.addEventListener('click', function (e) {
        var btn = e.target && e.target.closest ? e.target.closest('[data-go-lb]') : null;
        if (!btn) { return; }
        PS.sound.play('click');
        scrollLbOnHome = true;
        goHome();
      });
    }

    /* R5：工作区点击确认（仅商品条码模式 / 数字物料自主判箱取规格条码）。事件委托，兼容重绘。 */
    var wsEl = byId('workspace');
    if (wsEl) {
      wsEl.addEventListener('click', onWorkspaceClick);
      wsEl.addEventListener('keydown', onWorkspaceKeydown);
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
      /* OrderSheet 仅实体物料需要：goods / digital 访问打印页会被服务端重定向回 ?orderSheet=unsupported。
         这里清理 URL 参数并给出友好提示，避免玩家看到裸参数或误以为出错。 */
      try {
        var bootQs = new URLSearchParams(location.search);
        if (bootQs.get('orderSheet') === 'unsupported') {
          bootQs.delete('orderSheet');
          var bootUrl = new URL(location.href);
          bootUrl.searchParams.delete('orderSheet');
          history.replaceState(null, '', bootUrl.pathname + bootUrl.search + bootUrl.hash);
          setTimeout(function () {
            PS.toast({ type: 'info', title: '该物料模式无需订单条码页', message: '仅商品条码模式只显示商品条码，不提供订单条码打印页；只有实体物料模式才需要打印订单条码页。', icon: 'bi-info-circle' });
          }, 450);
        }
      } catch (eBootUrl) { /* noop */ }
      bindEvents();
      syncSoundButton();
      /* 限时榜与 overview 并行加载；榜单失败只降级为空态，绝不阻塞 landing。 */
      refreshLeaderboard();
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
