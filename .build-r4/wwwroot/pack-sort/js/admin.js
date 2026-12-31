/* ==========================================================================
   AURORA PACKFLOW · 运营控制台 — 规则配置交互
   wwwroot/pack-sort/js/admin.js
   仅用于 /PackSort/Admin：读取 /PackSort/api/overview → 填充表单与速算 →
   校验 → POST /PackSort/api/settings → 重置 /PackSort/api/settings/reset
   无外部依赖；所有写入均使用 textContent / 安全 DOM 构建。
   ========================================================================== */
(function () {
  'use strict';

  var API = {
    overview: '/PackSort/api/overview',
    settings: '/PackSort/api/settings',
    reset: '/PackSort/api/settings/reset'
  };

  /* 与后端 PackSortSettingsUpdateRequest 字段保持一致（16 档计件 + 5 扣款 + 基础班订单数 = 22 项，缺一不可） */
  var RATE_KEYS = [
    'pieceRateXS', 'pieceRateS', 'pieceRatePADDED', 'pieceRateTUBE', 'pieceRateM', 'pieceRateL', 'pieceRateXL', 'pieceRateXXL',
    'pieceRateBAG', 'pieceRateDOC', 'pieceRateCOOL', 'pieceRateMEGA',
    'pieceRateCRATE', 'pieceRateHAZ', 'pieceRateGIFT', 'pieceRateLUX'
  ];
  var PENALTY_KEYS = ['penaltyWrongCode', 'penaltyWrongSpec', 'penaltyWrongLabel', 'penaltyWrongOrder', 'penaltyWrongQty'];
  var ALL_KEYS = RATE_KEYS.concat(PENALTY_KEYS);

  var RATE_META = {
    pieceRateXS: { code: 'XS', name: '迷你号' },
    pieceRateS: { code: 'S', name: '小号' },
    pieceRatePADDED: { code: 'PADDED', name: '气泡信封' },
    pieceRateTUBE: { code: 'TUBE', name: '圆筒' },
    pieceRateM: { code: 'M', name: '中号' },
    pieceRateL: { code: 'L', name: '大号' },
    pieceRateXL: { code: 'XL', name: '加大号' },
    pieceRateXXL: { code: 'XXL', name: '超大号' },
    pieceRateBAG: { code: 'BAG', name: '软包' },
    pieceRateDOC: { code: 'DOC', name: '文件封' },
    pieceRateCOOL: { code: 'COOL', name: '冷链保温箱' },
    pieceRateMEGA: { code: 'MEGA', name: '巨无霸托盘箱' },
    pieceRateCRATE: { code: 'CRATE', name: '加固木箱' },
    pieceRateHAZ: { code: 'HAZ', name: '危品专用箱' },
    pieceRateGIFT: { code: 'GIFT', name: '礼品礼盒' },
    pieceRateLUX: { code: 'LUX', name: '贵重品保险箱' }
  };

  /* 三档难度规则（与后端 PackSortCatalog.Difficulties 对应；仅用于说明与速算，不提交） */
  var DIFFICULTY_KEYS = ['basic', 'advanced', 'master'];
  var DIFFICULTY_META = {
    basic: { key: 'basic', name: '基础班', code: 'L1', coef: 1, extraOrders: 0 },
    advanced: { key: 'advanced', name: '进阶班', code: 'L2', coef: 1.25, extraOrders: 2 },
    master: { key: 'master', name: '大师班', code: 'L3', coef: 1.5, extraOrders: 4 }
  };

  var PENALTY_LABELS = {
    penaltyWrongCode: '扫错码',
    penaltyWrongSpec: '扫错规格',
    penaltyWrongLabel: '贴错标签',
    penaltyWrongOrder: '扫错订单',
    penaltyWrongQty: '数字确认错误'
  };

  var DEFAULTS = {
    pieceRateXS: 4,
    pieceRateS: 5,
    pieceRatePADDED: 4.8,
    pieceRateTUBE: 5.2,
    pieceRateM: 6,
    pieceRateL: 7.5,
    pieceRateXL: 9,
    pieceRateXXL: 12,
    pieceRateBAG: 4.5,
    pieceRateDOC: 5.5,
    pieceRateCOOL: 11,
    pieceRateMEGA: 16,
    pieceRateCRATE: 14,
    pieceRateHAZ: 13,
    pieceRateGIFT: 10,
    pieceRateLUX: 15,
    penaltyWrongCode: 1,
    penaltyWrongSpec: 2,
    penaltyWrongLabel: 1.5,
    penaltyWrongOrder: 2,
    penaltyWrongQty: 1,
    ordersPerRound: 6
  };

  var MIN_ORDERS = 4;
  var MAX_ORDERS = 8;
  var MIN_AMOUNT = 0;
  var MAX_AMOUNT = 999;
  var ORDER_STEP = 1;
  var TOAST_DURATION = 5000;
  var FETCH_TIMEOUT = 12000;   /* 读取 / 重置 */
  var SAVE_TIMEOUT = 15000;    /* 保存 */

  /* ---------- 状态 ---------- */
  var state = {
    phase: 'loading',          /* loading | ready | error | denied */
    loadedOnce: false,
    saving: false,
    resetting: false,
    saveError: false,
    dirty: false,
    modalOpen: false,
    lastFocus: null,
    calcTier: 'M',
    calcDiff: 'basic',
    username: '',
    loadSeq: 0,
    saved: {
      values: (function () {
        var v = {};
        ALL_KEYS.forEach(function (k) { v[k] = DEFAULTS[k]; });
        return v;
      })(),
      ordersPerRound: DEFAULTS.ordersPerRound,
      updatedAtUtc: null,
      updatedBy: null
    }
  };

  /* ---------- 基础工具 ---------- */
  function $(id) { return document.getElementById(id); }

  function setText(id, text) {
    var el = $(id);
    if (el) el.textContent = String(text == null ? '' : text);
  }

  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  function round2(n) {
    return Math.round((Number(n) + 1e-9) * 100) / 100;
  }

  /* 与后端 Math.Round(decimal, 2) 默认的“银行家舍入”对齐（仅用于扣款 × 系数） */
  function round2HalfEven(n) {
    var x = Number(n) * 100;
    if (!isFinite(x)) return 0;
    var fl = Math.floor(x + 1e-9);
    var diff = x - fl;
    if (Math.abs(diff - 0.5) < 1e-7) return (fl % 2 === 0 ? fl : fl + 1) / 100;
    return Math.round(x + 1e-9) / 100;
  }

  function fmt(n) {
    var v = Number(n);
    if (!isFinite(v)) v = 0;
    return round2(v).toFixed(2);
  }

  function formatDateTime(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) +
      ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }

  function clampOrders(n) {
    var v = parseInt(n, 10);
    if (!isFinite(v)) v = state.saved.ordersPerRound;
    if (v < MIN_ORDERS) v = MIN_ORDERS;
    if (v > MAX_ORDERS) v = MAX_ORDERS;
    return v;
  }

  /* 解析金额：必填、非负、最多两位小数、0–999 */
  function parseAmount(raw) {
    var s = String(raw == null ? '' : raw).trim();
    if (s === '') return { ok: false, reason: 'required', value: NaN };
    if (!/^\d+(\.\d+)?$/.test(s)) return { ok: false, reason: 'format', value: NaN };
    var dot = s.indexOf('.');
    if (dot !== -1 && s.length - dot - 1 > 2) return { ok: false, reason: 'decimals', value: NaN };
    var n = Number(s);
    if (!isFinite(n)) return { ok: false, reason: 'format', value: NaN };
    if (n < MIN_AMOUNT || n > MAX_AMOUNT) return { ok: false, reason: 'range', value: n };
    return { ok: true, value: n };
  }

  /* ---------- 提示：toast ---------- */
  function showToast(type, title, message) {
    var host = $('toasts');
    if (!host) return;
    while (host.children.length >= 4) {
      host.removeChild(host.firstElementChild);
    }

    var toast = document.createElement('div');
    toast.className = 'ps-toast type-' + (type || 'info');
    toast.setAttribute('role', type === 'error' ? 'alert' : 'status');
    try { toast.style.setProperty('--dur', TOAST_DURATION + 'ms'); } catch (e) {}

    var iconMap = {
      success: 'bi-check-lg',
      error: 'bi-exclamation-octagon-fill',
      info: 'bi-info-lg',
      gold: 'bi-lightning-charge-fill'
    };
    var icon = document.createElement('span');
    icon.className = 't-icon';
    icon.setAttribute('aria-hidden', 'true');
    var glyph = document.createElement('i');
    glyph.className = 'bi ' + (iconMap[type] || iconMap.info);
    icon.appendChild(glyph);

    var body = document.createElement('div');
    body.className = 't-body';
    var ttl = document.createElement('div');
    ttl.className = 't-title';
    ttl.textContent = title || '';
    body.appendChild(ttl);
    if (message) {
      var msg = document.createElement('div');
      msg.className = 't-msg';
      msg.textContent = message;
      body.appendChild(msg);
    }

    var close = document.createElement('button');
    close.type = 'button';
    close.className = 't-close';
    close.setAttribute('aria-label', '关闭提示');
    var ci = document.createElement('i');
    ci.className = 'bi bi-x-lg';
    ci.setAttribute('aria-hidden', 'true');
    close.appendChild(ci);

    toast.appendChild(icon);
    toast.appendChild(body);
    toast.appendChild(close);
    host.appendChild(toast);

    var removed = false;
    var timer = null;
    function dismiss() {
      if (removed) return;
      removed = true;
      if (timer) { window.clearTimeout(timer); timer = null; }
      if (!toast.parentNode) return;
      toast.classList.add('is-leaving');
      window.setTimeout(function () {
        if (toast.parentNode) toast.parentNode.removeChild(toast);
      }, 320);
    }
    close.addEventListener('click', dismiss);
    timer = window.setTimeout(dismiss, TOAST_DURATION);
  }

  /* ---------- 提示：表单级错误条 ---------- */
  function showFormAlert(opts) {
    var box = $('formAlert');
    if (!box) return;
    opts = opts || {};
    box.classList.toggle('is-auth', !!opts.auth);
    setText('formAlertTitle', opts.title || '操作未完成');
    setText('formAlertText', opts.text || '');
    var login = $('formAlertLogin');
    if (login) login.hidden = !opts.auth;
    box.hidden = false;
    /* 重新触发进入动画 */
    box.style.animation = 'none';
    void box.offsetWidth;
    box.style.animation = '';
  }

  function hideFormAlert() {
    var box = $('formAlert');
    if (box) box.hidden = true;
  }

  /* ---------- 同步状态 / 身份 ---------- */
  function syncPill(stateName, text) {
    var pill = $('syncPill');
    if (pill) pill.setAttribute('data-state', stateName);
    setText('syncText', text);
  }

  function applyIdentity(username) {
    if (!username) return;
    state.username = String(username);
    setText('auditUser', state.username);
    var badgeName = document.querySelector('.admin-badge-user b');
    if (badgeName) badgeName.textContent = state.username;
    var ch = state.username.trim().charAt(0).toUpperCase() || '管';
    var avatars = document.querySelectorAll('.audit-avatar, .admin-avatar');
    for (var i = 0; i < avatars.length; i++) avatars[i].textContent = ch;
    var badge = document.querySelector('.admin-badge');
    if (badge) badge.setAttribute('title', '当前登录：' + state.username + ' · 仅管理员可访问本页');
  }

  function updateAuditFields(updatedAtUtc, updatedBy) {
    var t = formatDateTime(updatedAtUtc);
    var who = updatedBy ? String(updatedBy) : '';
    setText('auditUpdatedAt', t || '尚未更新');
    setText('auditUpdatedBy', who || '—');
    setText('summaryUpdatedAt', t || '尚未更新');
    setText('summaryUpdatedBy', who || '—');
  }

  /* ---------- 草稿读取 / 脏状态 ---------- */
  function readRaw() {
    var raw = {};
    ALL_KEYS.forEach(function (k) {
      var el = $(k);
      raw[k] = el ? el.value : '';
    });
    var range = $('ordersPerRound');
    raw.ordersPerRound = range ? range.value : String(state.saved.ordersPerRound);
    return raw;
  }

  function isDirtyNow() {
    if (state.phase !== 'ready' || !state.saved) return false;
    var raw = readRaw();
    for (var i = 0; i < ALL_KEYS.length; i++) {
      var k = ALL_KEYS[i];
      var p = parseAmount(raw[k]);
      if (!p.ok) return true;
      if (Math.abs(p.value - state.saved.values[k]) > 1e-9) return true;
    }
    var o = Number(raw.ordersPerRound);
    if (raw.ordersPerRound === '' || !isFinite(o) || Math.floor(o) !== o || o !== state.saved.ordersPerRound) return true;
    return false;
  }

  function fallbackValue(key) {
    if (state.saved && state.saved.values && typeof state.saved.values[key] === 'number') {
      return state.saved.values[key];
    }
    return DEFAULTS[key];
  }

  function fallbackOrders() {
    if (state.saved && typeof state.saved.ordersPerRound === 'number') return state.saved.ordersPerRound;
    return DEFAULTS.ordersPerRound;
  }

  /* 预览用：草稿合法则用草稿，否则回退到已保存值 */
  function previewValue(key) {
    var el = $(key);
    var p = parseAmount(el ? el.value : '');
    return p.ok ? p.value : fallbackValue(key);
  }

  /* ---------- 字段错误 ---------- */
  function fieldLabel(key) {
    if (RATE_META[key]) return RATE_META[key].code + ' ' + RATE_META[key].name;
    return PENALTY_LABELS[key] || key;
  }

  function amountError(key) {
    var el = $(key);
    var p = parseAmount(el ? el.value : '');
    if (p.ok) return '';
    var kind = RATE_META[key] ? '计件单价' : '扣款金额';
    if (p.reason === 'required') return '请填写「' + fieldLabel(key) + '」的' + kind;
    if (p.reason === 'decimals') return '最多保留两位小数（如 6.50）';
    if (p.reason === 'range') return '金额需在 ¥0.00 – ¥999.00 之间';
    return '请输入 0–999 之间的数字，最多两位小数';
  }

  function ordersError() {
    var el = $('ordersPerRound');
    if (!el) return '每局订单数需为 4–8 的整数';
    var raw = String(el.value == null ? '' : el.value).trim();
    var n = Number(raw);
    if (raw === '' || !isFinite(n) || Math.floor(n) !== n || n < MIN_ORDERS || n > MAX_ORDERS) {
      return '每局订单数需为 4–8 的整数';
    }
    return '';
  }

  function showFieldError(key, message) {
    var el = $(key);
    if (!el) return;
    var row = el.closest ? el.closest('.edit-row') : null;
    var err = $('err-' + key);
    if (message) {
      if (row) row.classList.add('has-error');
      if (err) { err.textContent = message; err.hidden = false; }
      el.setAttribute('aria-invalid', 'true');
    } else {
      if (row) row.classList.remove('has-error');
      if (err) { err.textContent = ''; err.hidden = true; }
      el.removeAttribute('aria-invalid');
    }
  }

  function clearFieldError(key) {
    var el = $(key);
    if (!el) return;
    var row = el.closest ? el.closest('.edit-row') : null;
    var err = $('err-' + key);
    if (row) row.classList.remove('has-error');
    if (err) { err.textContent = ''; err.hidden = true; }
    el.removeAttribute('aria-invalid');
  }

  function showOrdersError(message) {
    var el = $('ordersPerRound');
    var err = $('err-ordersPerRound');
    if (message) {
      if (err) { err.textContent = message; err.hidden = false; }
      if (el) el.setAttribute('aria-invalid', 'true');
    } else {
      if (err) { err.textContent = ''; err.hidden = true; }
      if (el) el.removeAttribute('aria-invalid');
    }
  }

  function clearAllErrors() {
    ALL_KEYS.forEach(clearFieldError);
    showOrdersError('');
  }

  function focusField(key) {
    var el = $(key);
    if (!el) return;
    try { el.focus({ preventScroll: true }); } catch (e) { try { el.focus(); } catch (e2) {} }
    var target = (el.closest && (el.closest('.edit-row') || el.closest('.orders-editor'))) || el;
    if (target && target.scrollIntoView) {
      try { target.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (e3) { target.scrollIntoView(); }
    }
  }

  /* ---------- 渲染：计件/扣款/订单数 ---------- */
  function renderPreview() {
    var range = $('ordersPerRound');
    var orders = parseInt(range ? range.value : '', 10);
    if (!isFinite(orders) || orders < MIN_ORDERS || orders > MAX_ORDERS) orders = fallbackOrders();

    var sum = 0;
    RATE_KEYS.forEach(function (key) {
      var v = previewValue(key);
      sum += v;
      var rateEl = document.querySelector('[data-sum-rate="' + key + '"]');
      var fullEl = document.querySelector('[data-sum-full="' + key + '"]');
      if (rateEl) rateEl.textContent = fmt(v);
      if (fullEl) fullEl.textContent = fmt(v * orders);
    });

    setText('summaryOrderCount', String(orders));
    setText('summaryAvg', fmt(sum / RATE_KEYS.length));

    /* 三档难度的派生订单数：基础 = orders；进阶 = +2；大师 = +4（与后端 4–12 的钳制一致） */
    DIFFICULTY_KEYS.forEach(function (dk) {
      var diff = DIFFICULTY_META[dk];
      var count = Math.max(MIN_ORDERS, Math.min(12, orders + diff.extraOrders));
      var nodes = document.querySelectorAll('[data-diff-orders="' + dk + '"]');
      for (var i = 0; i < nodes.length; i++) nodes[i].textContent = String(count);
    });

    var maxP = 0;
    var totalP = 0;
    PENALTY_KEYS.forEach(function (key) {
      var p = previewValue(key);
      totalP += p;
      if (p > maxP) maxP = p;
    });
    setText('summaryMaxPenalty', fmt(maxP));
    setText('summaryPenaltyTotal', fmt(totalP));

    var wrongSpec = previewValue('penaltyWrongSpec');

    /* 难度扣款示例：扫错规格实扣 = 基础扣款 × 难度系数（四舍五入两位） */
    DIFFICULTY_KEYS.forEach(function (dk) {
      var diff = DIFFICULTY_META[dk];
      var el = document.querySelector('[data-diff-example="' + dk + '"]');
      if (el) {
        el.textContent = '¥' + fmt(wrongSpec) + ' × ' + diff.coef + ' = ¥' + fmt(round2HalfEven(wrongSpec * diff.coef));
      }
    });

    /* 帮助示例：基础班完成一局全为 M 中号的计件收入，随中号单价与基础班订单数变化 */
    setText('ordersHelpExample', '¥' + fmt(round2(previewValue('pieceRateM') * orders)));

    /* 速算预览（工人视角，含所选难度：订单数 = 基础 + 偏移；扣款 = 基础扣款 × 系数） */
    var tier = state.calcTier || 'M';
    var tierKey = 'pieceRate' + tier;
    var meta = RATE_META[tierKey] || RATE_META.pieceRateM;
    var calcDiff = DIFFICULTY_META[state.calcDiff] || DIFFICULTY_META.basic;
    var calcOrders = Math.max(MIN_ORDERS, Math.min(12, orders + calcDiff.extraOrders));
    var rate = previewValue(tierKey);
    var gross = round2(rate * calcOrders);
    var penalty = round2HalfEven(wrongSpec * calcDiff.coef);
    var net = round2(gross - penalty);

    var coefText = calcDiff.coef === 1 ? '1.0' : String(calcDiff.coef);

    setText('calcOrders', String(calcOrders));
    setText('calcTierName', meta.name + ' ' + meta.code);
    setText('calcDiffTag', calcDiff.name + ' ×' + coefText);
    setText('calcGross', fmt(gross));
    setText('calcFormula', '¥' + fmt(rate) + ' / 件 × ' + calcOrders + ' 单 = ¥' + fmt(gross) + '（' + calcDiff.name + '每局 ' + calcOrders + ' 单）');
    setText('calcPenalty', fmt(penalty));
    setText('calcPenaltyFormula', '基础扣款 ¥' + fmt(wrongSpec) + ' × ' + coefText + ' = ¥' + fmt(penalty));
    setText('calcNet', fmt(net));

    var netEl = $('calcNet');
    var totalLine = netEl && netEl.closest ? netEl.closest('.calc-line') : null;
    if (totalLine) totalLine.classList.toggle('is-negative', net < 0);
  }

  function renderCalcButtons() {
    var buttons = document.querySelectorAll('[data-calc-tier]');
    for (var i = 0; i < buttons.length; i++) {
      var on = buttons[i].getAttribute('data-calc-tier') === state.calcTier;
      buttons[i].classList.toggle('is-active', on);
      buttons[i].setAttribute('aria-pressed', on ? 'true' : 'false');
    }
    var diffButtons = document.querySelectorAll('[data-calc-diff]');
    for (var k = 0; k < diffButtons.length; k++) {
      var dOn = diffButtons[k].getAttribute('data-calc-diff') === state.calcDiff;
      diffButtons[k].classList.toggle('is-active', dOn);
      diffButtons[k].setAttribute('aria-pressed', dOn ? 'true' : 'false');
    }
  }

  function updateOrdersUI(orders, busy) {
    orders = clampOrders(orders);
    var range = $('ordersPerRound');
    if (range) {
      range.value = String(orders);
      try { range.style.setProperty('--fill', ((orders - MIN_ORDERS) / (MAX_ORDERS - MIN_ORDERS) * 100) + '%'); } catch (e) {}
    }
    setText('ordersValue', String(orders));
    setText('ordersStepperVal', String(orders));

    var isBusy = !!busy || state.saving || state.resetting || state.phase !== 'ready';
    var ticks = document.querySelectorAll('[data-orders-tick]');
    for (var i = 0; i < ticks.length; i++) {
      var on = ticks[i].getAttribute('data-orders-tick') === String(orders);
      ticks[i].classList.toggle('is-active', on);
      ticks[i].setAttribute('aria-pressed', on ? 'true' : 'false');
      ticks[i].disabled = isBusy;
    }
    var minus = $('ordersMinus');
    var plus = $('ordersPlus');
    if (minus) minus.disabled = isBusy || orders <= MIN_ORDERS;
    if (plus) plus.disabled = isBusy || orders >= MAX_ORDERS;
    if (range) range.disabled = isBusy;
  }

  /* ---------- 脏状态 / 保存栏 / 摘要徽标 ---------- */
  function updateDirtyUI() {
    var saveBtn = $('btnSave');
    if (!saveBtn) return;
    var busy = state.saving || state.resetting;
    var ready = state.phase === 'ready';
    var dirty = ready && isDirtyNow();
    state.dirty = dirty;

    var discardBtn = $('btnDiscard');
    var resetBtn = $('btnReset');
    saveBtn.disabled = busy || !ready || !dirty;
    if (discardBtn) discardBtn.disabled = busy || !ready || !dirty;
    if (resetBtn) resetBtn.disabled = busy || !ready;
    saveBtn.classList.toggle('is-dirty', dirty && !busy);

    var bar = $('saveBar');
    if (bar) {
      bar.classList.toggle('is-dirty', dirty && !busy);
      bar.classList.toggle('is-saving', busy);
    }

    /* 状态点与文案 */
    var dot = $('dirtyDot');
    var hint = $('dirtyHint');
    var hintKind = 'clean';
    var hintText = '全部更改已保存';
    if (state.phase === 'loading') {
      hintKind = 'saving';
      hintText = '正在读取当前规则…';
    } else if (state.phase === 'denied') {
      hintKind = 'error';
      hintText = '当前账号无编辑权限';
    } else if (state.phase === 'error') {
      hintKind = 'error';
      hintText = '规则尚未加载，暂不可编辑';
    } else if (busy) {
      hintKind = 'saving';
      hintText = state.resetting ? '正在恢复默认规则…' : '正在保存更改…';
    } else if (dirty && state.saveError) {
      hintKind = 'error';
      hintText = '保存失败 · 更改尚未写入';
    } else if (dirty) {
      hintKind = 'dirty';
      hintText = '有未保存的更改';
    }
    if (dot) {
      dot.classList.remove('is-clean', 'is-dirty', 'is-saving', 'is-error');
      dot.classList.add(hintKind === 'saving' ? 'is-saving' : (hintKind === 'error' ? 'is-error' : (hintKind === 'dirty' ? 'is-dirty' : 'is-clean')));
    }
    if (hint) {
      hint.textContent = hintText;
      hint.setAttribute('data-state', hintKind === 'saving' ? (ready ? 'saving' : 'clean') : (hintKind === 'error' ? 'error' : (hintKind === 'dirty' ? 'dirty' : 'clean')));
    }

    /* 保存按钮内容 */
    var icon = $('btnSaveIcon');
    var txt = $('btnSaveText');
    if (state.saving) {
      if (icon) icon.className = 'btn-spinner';
      if (txt) txt.textContent = '保存中…';
      saveBtn.setAttribute('aria-busy', 'true');
    } else {
      if (icon) icon.className = 'bi bi-check2-circle';
      if (txt) txt.textContent = ready ? (dirty ? '保存更改' : '已保存') : '保存更改';
      saveBtn.removeAttribute('aria-busy');
    }

    /* 摘要卡徽标 */
    var tag = $('summaryDirtyTag');
    var tagText = $('summaryDirtyText');
    if (tag && tagText) {
      var tagDirty = dirty || busy;
      tag.classList.toggle('is-dirty', tagDirty);
      if (busy) tagText.textContent = state.resetting ? '恢复默认中…' : '保存中…';
      else if (ready) tagText.textContent = dirty ? '有未保存的更改' : '已保存';
      else if (state.phase === 'loading') tagText.textContent = '同步中…';
      else tagText.textContent = '未同步';
      var tagIcon = tag.querySelector('i');
      if (tagIcon) tagIcon.className = 'bi ' + (tagDirty ? 'bi-pencil-square' : 'bi-check2-circle');
    }

    /* 速算来源标记 */
    var srcTag = $('calcSourceTag');
    var srcText = $('calcSourceText');
    if (srcText) srcText.textContent = dirty ? '草稿试算' : (ready ? '实时试算' : '默认值试算');
    if (srcTag) srcTag.classList.toggle('is-dirty', dirty);

    var form = $('settingsForm');
    if (form) form.setAttribute('aria-busy', busy ? 'true' : 'false');
  }

  function setBusy(busy) {
    busy = !!busy;
    ALL_KEYS.forEach(function (k) {
      var el = $(k);
      if (el) el.disabled = busy;
    });
    var range = $('ordersPerRound');
    updateOrdersUI(range ? parseInt(range.value, 10) : fallbackOrders(), busy);
    updateDirtyUI();
  }

  /* ---------- 规范化 / 回填 ---------- */
  function normalizeSettings(s) {
    s = s || {};
    var values = {};
    ALL_KEYS.forEach(function (key) {
      var raw = s[key];
      var n = (raw === null || raw === undefined || raw === '') ? NaN : Number(raw);
      values[key] = isFinite(n) ? round2(n) : DEFAULTS[key];
    });
    var o = Number(s.ordersPerRound);
    var orders = (isFinite(o) && Math.floor(o) === o && o >= MIN_ORDERS && o <= MAX_ORDERS) ? o : DEFAULTS.ordersPerRound;
    return {
      values: values,
      ordersPerRound: orders,
      updatedAtUtc: s.updatedAtUtc || null,
      updatedBy: s.updatedBy || null
    };
  }

  function fillForm(saved) {
    ALL_KEYS.forEach(function (key) {
      var el = $(key);
      if (el) el.value = fmt(saved.values[key]);
    });
    updateOrdersUI(saved.ordersPerRound, false);
    clearAllErrors();
  }

  function applySaved(saved) {
    state.saved = {
      values: (function () {
        var v = {};
        ALL_KEYS.forEach(function (k) { v[k] = saved.values[k]; });
        return v;
      })(),
      ordersPerRound: saved.ordersPerRound,
      updatedAtUtc: saved.updatedAtUtc || null,
      updatedBy: saved.updatedBy || null
    };
    state.phase = 'ready';
    state.loadedOnce = true;
    state.saveError = false;

    fillForm(state.saved);
    updateAuditFields(state.saved.updatedAtUtc, state.saved.updatedBy);

    var layout = $('adminLayout');
    if (layout) {
      layout.hidden = false;
      layout.classList.add('is-loaded');
      layout.classList.remove('is-blocked');
      layout.setAttribute('aria-busy', 'false');
    }
    var noAccess = $('noAccess');
    if (noAccess) noAccess.hidden = true;
    var effect = $('effectPanel');
    if (effect) effect.hidden = false;
    var loadError = $('loadError');
    if (loadError) loadError.hidden = true;

    syncPill('ok', '已同步');
    updateDirtyUI();
    renderPreview();
  }

  /* ---------- 网络：带超时与 content-type 检测 ---------- */
  function fetchJson(url, options, timeoutMs) {
    options = options || {};
    var opts = {};
    for (var k in options) {
      if (Object.prototype.hasOwnProperty.call(options, k)) opts[k] = options[k];
    }
    opts.credentials = 'same-origin';
    opts.cache = 'no-store';
    opts.headers = opts.headers || {};
    if (!opts.headers.Accept) opts.headers.Accept = 'application/json';

    var ctrl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
    var timer = null;
    if (ctrl) {
      opts.signal = ctrl.signal;
      timer = window.setTimeout(function () {
        try { ctrl.abort(); } catch (e) {}
      }, timeoutMs || FETCH_TIMEOUT);
    }

    function clearTimer() {
      if (timer) { window.clearTimeout(timer); timer = null; }
    }

    return fetch(url, opts).then(function (res) {
      clearTimer();
      var ct = '';
      try { ct = (res.headers.get('content-type') || '').toLowerCase(); } catch (e) { ct = ''; }
      var isJson = ct.indexOf('application/json') !== -1 || ct.indexOf('+json') !== -1;
      if (!isJson) {
        /* 登录失效时后端会重定向到登录页并返回 HTML；这里不消费响应体 */
        return { ok: false, kind: 'non-json', status: res.status || 0, data: null };
      }
      return res.json().then(function (data) {
        return { ok: !!res.ok, kind: 'json', status: res.status, data: data };
      }, function () {
        return { ok: false, kind: 'bad-json', status: res.status, data: null };
      });
    }, function (err) {
      clearTimer();
      var aborted = !!(err && (err.name === 'AbortError' || String(err).indexOf('AbortError') !== -1));
      return { ok: false, kind: aborted ? 'timeout' : 'network', status: 0, data: null };
    });
  }

  /* ---------- 加载流程 ---------- */
  function showLoadingUI() {
    state.phase = 'loading';
    state.saveError = false;

    var err = $('loadError');
    if (err) err.hidden = true;
    var login = $('adminLoginLink');
    if (login) login.hidden = true;
    var noAccess = $('noAccess');
    if (noAccess) noAccess.hidden = true;
    var layout = $('adminLayout');
    if (layout) {
      layout.hidden = false;
      layout.classList.remove('is-loaded', 'is-blocked');
      layout.setAttribute('aria-busy', 'true');
    }
    var effect = $('effectPanel');
    if (effect) effect.hidden = false;

    hideFormAlert();
    syncPill('loading', '正在同步…');
    setText('auditUpdatedAt', '读取中…');
    setText('auditUpdatedBy', '—');
    updateDirtyUI();
  }

  function showLoadError(kind, res) {
    state.phase = 'error';
    var layout = $('adminLayout');
    if (layout) {
      layout.hidden = true;
      layout.classList.remove('is-loaded');
      layout.setAttribute('aria-busy', 'false');
    }
    var noAccess = $('noAccess');
    if (noAccess) noAccess.hidden = true;
    var effect = $('effectPanel');
    if (effect) effect.hidden = true;
    var box = $('loadError');
    if (box) box.hidden = false;

    var title = '无法读取当前规则';
    var text = '请检查网络连接后重试。';
    var showLogin = false;
    var pillText = '同步失败';

    if (kind === 'auth') {
      title = '登录可能已失效';
      text = '服务器返回了登录页或非预期内容，无法读取当前规则。请重新登录后再访问规则配置，登录成功后会回到本页。';
      showLogin = true;
      pillText = '需重新登录';
    } else if (kind === 'timeout') {
      title = '读取规则超时';
      text = '服务器响应较慢。请稍后点击「重新读取」再试一次。';
    } else if (kind === 'network') {
      title = '无法连接服务器';
      text = '请检查网络连接后重试；当前没有可编辑的规则数据。';
    } else if (kind === 'server') {
      var st = res && res.status ? '（HTTP ' + res.status + '）' : '';
      var extra = (res && res.data && res.data.message) ? ' 服务端提示：' + res.data.message : '';
      text = '服务端暂时无法提供规则数据' + st + '，请稍后重试。' + extra;
    } else if (kind === 'bad-json') {
      text = '服务器返回了无法解析的数据，请稍后重试。';
    }

    setText('loadErrorTitle', title);
    setText('loadErrorText', text);
    var loginLink = $('adminLoginLink');
    if (loginLink) loginLink.hidden = !showLogin;
    setText('auditUpdatedAt', '—');
    setText('auditUpdatedBy', '—');
    syncPill('error', pillText);
    updateDirtyUI();
  }

  function showDenied() {
    state.phase = 'denied';
    var layout = $('adminLayout');
    if (layout) {
      layout.hidden = true;
      layout.classList.remove('is-loaded');
      layout.setAttribute('aria-busy', 'false');
    }
    var noAccess = $('noAccess');
    if (noAccess) noAccess.hidden = false;
    var effect = $('effectPanel');
    if (effect) effect.hidden = true;
    var err = $('loadError');
    if (err) err.hidden = true;
    syncPill('warn', '无权限');
    updateDirtyUI();
  }

  function loadOverview() {
    var seq = ++state.loadSeq;
    showLoadingUI();
    fetchJson(API.overview, { method: 'GET' }, FETCH_TIMEOUT).then(function (res) {
      if (seq !== state.loadSeq) return;
      if (res.ok && res.kind === 'json' && res.data) {
        var data = res.data;
        var uname = data.username || data.userName || '';
        if (uname) applyIdentity(uname);
        if (data.isAdmin !== true) {
          showDenied();
          return;
        }
        applySaved(normalizeSettings(data.settings));
        return;
      }
      if (res.kind === 'json' && res.status === 403) {
        showDenied();
        return;
      }
      if (res.kind === 'non-json' || res.status === 401 || res.status === 403) {
        showLoadError('auth', res);
        return;
      }
      if (res.kind === 'timeout') {
        showLoadError('timeout', res);
        return;
      }
      if (res.kind === 'network') {
        showLoadError('network', res);
        return;
      }
      if (res.kind === 'bad-json') {
        showLoadError('bad-json', res);
        return;
      }
      showLoadError('server', res);
    });
  }

  /* ---------- 校验 ---------- */
  function validateAll() {
    var firstInvalid = null;
    var count = 0;

    ALL_KEYS.forEach(function (key) {
      var msg = amountError(key);
      showFieldError(key, msg);
      if (msg) {
        count++;
        if (!firstInvalid) firstInvalid = key;
      }
    });

    var oMsg = ordersError();
    showOrdersError(oMsg);
    if (oMsg) {
      count++;
      if (!firstInvalid) firstInvalid = 'ordersPerRound';
    }

    var values = {};
    if (count === 0) {
      ALL_KEYS.forEach(function (key) {
        values[key] = parseAmount($(key).value).value;
      });
      values.ordersPerRound = clampOrders($('ordersPerRound').value);
    }
    return { ok: count === 0, count: count, firstInvalid: firstInvalid, values: values };
  }

  /* ---------- 保存失败提示 ---------- */
  function reportSaveFailure(res) {
    if (res.kind === 'non-json' || res.status === 401) {
      showFormAlert({
        title: '登录可能已失效，修改尚未保存',
        text: '服务器返回了登录页或非预期内容。请重新登录后再次保存；当前表单内容仍保留在本页，不会丢失。',
        auth: true
      });
      showToast('error', '登录可能已失效', '修改尚未保存。请重新登录后再保存，表单内容仍保留。');
      return;
    }
    if (res.status === 403) {
      var m403 = (res.data && res.data.message) || '当前账号没有保存规则的权限。';
      showFormAlert({ title: '没有保存权限', text: m403 + ' 若管理员身份已变更，请重新登录后再试。', auth: true });
      showToast('error', '没有保存权限', m403);
      return;
    }
    if (res.kind === 'timeout') {
      showFormAlert({
        title: '保存请求超时',
        text: '服务器响应超时，规则可能已保存，也可能尚未保存。请稍后刷新页面核对当前配置，再决定是否重新保存。',
        auth: false
      });
      showToast('error', '保存请求超时', '结果未知：请刷新页面核对当前配置，或稍后重试。');
      return;
    }
    if (res.kind === 'network') {
      showFormAlert({
        title: '保存失败 · 网络异常',
        text: '无法连接服务器。你的修改仍保留在表单中，请检查网络后再次点击保存。',
        auth: false
      });
      showToast('error', '保存失败 · 网络异常', '修改仍保留在表单中，请检查网络后重试。');
      return;
    }
    var msg;
    if (res.kind === 'bad-json') {
      msg = '服务器返回了无法解析的内容，请稍后重试。';
    } else {
      msg = (res.data && res.data.message) || ('服务端暂时无法完成保存（HTTP ' + res.status + '）。');
    }
    showFormAlert({ title: '保存失败', text: msg + ' 修改仍保留在表单中，可稍后重试。', auth: false });
    showToast('error', '保存失败', msg);
  }

  function handleSave() {
    if (state.phase !== 'ready' || state.saving || state.resetting) return;
    if (!isDirtyNow()) {
      showToast('info', '没有需要保存的更改', '当前表单内容与已保存的规则一致。');
      return;
    }

    var result = validateAll();
    if (!result.ok) {
      state.saveError = false;
      updateDirtyUI();
      showFormAlert({
        title: '请先修正表单中的错误',
        text: '有 ' + result.count + ' 项内容不符合要求，已在对应字段下方标红。修正后再保存。',
        auth: false
      });
      showToast('error', '有 ' + result.count + ' 项内容需要修正', '请检查标红的字段后再保存。');
      focusField(result.firstInvalid);
      return;
    }

    var payload = {};
    ALL_KEYS.forEach(function (k) { payload[k] = result.values[k]; });
    payload.ordersPerRound = result.values.ordersPerRound;

    state.saving = true;
    state.saveError = false;
    hideFormAlert();
    setBusy(true);

    fetchJson(API.settings, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    }, SAVE_TIMEOUT).then(function (res) {
      state.saving = false;
      if (res.ok && res.kind === 'json' && res.data && res.data.ok) {
        var saved;
        if (res.data.settings) {
          saved = normalizeSettings(res.data.settings);
        } else {
          saved = normalizeSettings(payload);
          saved.updatedAtUtc = new Date().toISOString();
          saved.updatedBy = state.username || null;
        }
        applySaved(saved);
        setBusy(false);
        updateDirtyUI();
        renderPreview();
        showToast('success', '规则已保存', res.data.message || '新规则将在下一局开始时生效。');
        return;
      }
      setBusy(false);
      state.saveError = true;
      updateDirtyUI();
      renderPreview();
      reportSaveFailure(res);
    });
  }

  function handleDiscard() {
    if (state.phase !== 'ready' || state.saving || state.resetting) return;
    if (!isDirtyNow()) return;
    fillForm(state.saved);
    state.saveError = false;
    hideFormAlert();
    updateDirtyUI();
    renderPreview();
    showToast('info', '已放弃未保存的更改', '表单已恢复为当前生效的配置。');
  }

  /* ---------- 重置默认（确认弹窗） ---------- */
  function resetModalButtons(busy) {
    ['btnResetConfirm', 'btnResetCancel', 'btnResetX'].forEach(function (id) {
      var el = $(id);
      if (el) el.disabled = !!busy;
    });
    setText('btnResetConfirmText', busy ? '正在恢复…' : '确认恢复默认');
  }

  function openResetModal() {
    if (state.phase !== 'ready' || state.saving || state.resetting || state.modalOpen) return;
    state.lastFocus = document.activeElement;
    state.modalOpen = true;
    var modal = $('resetModal');
    if (modal) modal.hidden = false;
    document.body.classList.add('modal-open');
    resetModalButtons(false);
    var dialog = modal ? modal.querySelector('.modal') : null;
    window.setTimeout(function () {
      if (state.modalOpen && dialog) {
        try { dialog.focus({ preventScroll: true }); } catch (e) { try { dialog.focus(); } catch (e2) {} }
      }
    }, 30);
  }

  function closeResetModal(force) {
    if (!state.modalOpen) return;
    if (state.resetting && !force) return;
    state.modalOpen = false;
    var modal = $('resetModal');
    if (modal) modal.hidden = true;
    document.body.classList.remove('modal-open');
    resetModalButtons(false);
    var prev = state.lastFocus;
    state.lastFocus = null;
    if (prev && typeof prev.focus === 'function' && document.documentElement.contains(prev)) {
      try { prev.focus(); } catch (e) {}
    }
  }

  function trapModalFocus(e) {
    var modal = $('resetModal');
    if (!modal) return;
    var nodes = modal.querySelectorAll('button:not([disabled]), a[href], input:not([disabled]), [tabindex]:not([tabindex="-1"])');
    var list = [];
    for (var i = 0; i < nodes.length; i++) {
      if (nodes[i].disabled) continue;
      list.push(nodes[i]);
    }
    if (!list.length) {
      e.preventDefault();
      var d = modal.querySelector('.modal');
      if (d) d.focus();
      return;
    }
    var first = list[0];
    var last = list[list.length - 1];
    var active = document.activeElement;
    var inside = modal.contains(active);
    if (e.shiftKey) {
      if (!inside || active === first || active === modal.querySelector('.modal')) {
        e.preventDefault();
        last.focus();
      }
    } else if (!inside || active === last) {
      e.preventDefault();
      first.focus();
    }
  }

  function handleResetConfirm() {
    if (!state.modalOpen || state.resetting || state.saving || state.phase !== 'ready') return;

    state.resetting = true;
    state.saveError = false;
    hideFormAlert();
    resetModalButtons(true);
    setBusy(true);

    fetchJson(API.reset, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}'
    }, SAVE_TIMEOUT).then(function (res) {
      state.resetting = false;
      resetModalButtons(false);

      if (res.ok && res.kind === 'json' && res.data && res.data.ok) {
        var saved;
        if (res.data.settings) {
          saved = normalizeSettings(res.data.settings);
        } else {
          saved = normalizeSettings(DEFAULTS);
          saved.updatedAtUtc = new Date().toISOString();
          saved.updatedBy = state.username || null;
        }
        closeResetModal(true);
        applySaved(saved);
        setBusy(false);
        updateDirtyUI();
        renderPreview();
        showToast('success', '已恢复默认规则', res.data.message || '已恢复系统默认标准，新规则将在下一局开始时生效。');
        return;
      }

      setBusy(false);
      updateDirtyUI();

      if (res.kind === 'non-json' || res.status === 401) {
        closeResetModal(true);
        showFormAlert({
          title: '登录可能已失效，尚未恢复默认',
          text: '服务器返回了登录页或非预期内容。请重新登录后再重置；当前配置与表单内容未受影响。',
          auth: true
        });
        showToast('error', '登录可能已失效', '尚未恢复默认，请重新登录后再试。');
        return;
      }
      if (res.status === 403) {
        closeResetModal(true);
        var m403 = (res.data && res.data.message) || '当前账号没有重置规则的权限。';
        showFormAlert({ title: '没有重置权限', text: m403 + ' 若管理员身份已变更，请重新登录后再试。', auth: true });
        showToast('error', '没有重置权限', m403);
        return;
      }

      /* 网络 / 超时 / 服务端错误：保留弹窗，允许重试 */
      var msg;
      if (res.kind === 'timeout') msg = '服务器响应超时，请稍后重试。';
      else if (res.kind === 'network') msg = '无法连接服务器，请检查网络后重试。';
      else if (res.kind === 'bad-json') msg = '服务器返回了无法解析的内容，请稍后重试。';
      else msg = (res.data && res.data.message) || ('服务端暂时无法完成重置（HTTP ' + res.status + '）。');
      showToast('error', '恢复默认失败', msg);
      var dlg = $('resetModal') ? $('resetModal').querySelector('.modal') : null;
      if (dlg) { try { dlg.focus({ preventScroll: true }); } catch (e) { try { dlg.focus(); } catch (e2) {} } }
    });
  }

  /* ---------- 订单数操作 ---------- */
  function setOrders(next) {
    if (state.phase !== 'ready' || state.saving || state.resetting) return;
    var orders = clampOrders(next);
    state.saveError = false;
    updateOrdersUI(orders, false);
    showOrdersError('');
    updateDirtyUI();
    renderPreview();
  }

  /* ---------- 事件绑定 ---------- */
  function bindEvents() {
    /* 金额输入 */
    ALL_KEYS.forEach(function (key) {
      var el = $(key);
      if (!el) return;

      el.addEventListener('input', function () {
        if (state.phase !== 'ready' || state.saving || state.resetting) return;
        state.saveError = false;
        var row = el.closest ? el.closest('.edit-row') : null;
        if (row && row.classList.contains('has-error')) {
          var msg = amountError(key);
          if (msg) showFieldError(key, msg); else clearFieldError(key);
        }
        updateDirtyUI();
        renderPreview();
      });

      el.addEventListener('blur', function () {
        if (state.phase !== 'ready' || state.saving || state.resetting) return;
        var p = parseAmount(el.value);
        if (p.ok) {
          /* 合法值在失焦时规范为两位小数，保持与已保存展示一致 */
          el.value = fmt(p.value);
          clearFieldError(key);
        } else {
          showFieldError(key, amountError(key));
        }
        updateDirtyUI();
        renderPreview();
      });

      el.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.keyCode === 13) {
          e.preventDefault();
          if (state.phase === 'ready' && !state.saving && !state.resetting && isDirtyNow()) handleSave();
        }
      });
    });

    /* 每局订单数 */
    var range = $('ordersPerRound');
    if (range) {
      range.addEventListener('input', function () {
        if (state.phase !== 'ready' || state.saving || state.resetting) return;
        state.saveError = false;
        var n = parseInt(range.value, 10);
        if (!isFinite(n)) n = fallbackOrders();
        updateOrdersUI(n, false);
        showOrdersError('');
        updateDirtyUI();
        renderPreview();
      });
    }

    var minus = $('ordersMinus');
    if (minus) {
      minus.addEventListener('click', function () {
        var cur = clampOrders(range ? range.value : fallbackOrders());
        setOrders(cur - ORDER_STEP);
      });
    }
    var plus = $('ordersPlus');
    if (plus) {
      plus.addEventListener('click', function () {
        var cur = clampOrders(range ? range.value : fallbackOrders());
        setOrders(cur + ORDER_STEP);
      });
    }
    var ticks = document.querySelectorAll('[data-orders-tick]');
    for (var i = 0; i < ticks.length; i++) {
      (function (tick) {
        tick.addEventListener('click', function () {
          setOrders(parseInt(tick.getAttribute('data-orders-tick'), 10));
        });
      })(ticks[i]);
    }

    /* 速算箱型切换 */
    var calcButtons = document.querySelectorAll('[data-calc-tier]');
    for (var j = 0; j < calcButtons.length; j++) {
      (function (btn) {
        btn.addEventListener('click', function () {
          var tier = btn.getAttribute('data-calc-tier') || 'M';
          if (!RATE_META['pieceRate' + tier]) return;
          state.calcTier = tier;
          renderCalcButtons();
          renderPreview();
        });
      })(calcButtons[j]);
    }

    /* 速算难度切换 */
    var calcDiffButtons = document.querySelectorAll('[data-calc-diff]');
    for (var d = 0; d < calcDiffButtons.length; d++) {
      (function (btn) {
        btn.addEventListener('click', function () {
          var dk = btn.getAttribute('data-calc-diff') || 'basic';
          if (!DIFFICULTY_META[dk]) return;
          state.calcDiff = dk;
          renderCalcButtons();
          renderPreview();
        });
      })(calcDiffButtons[d]);
    }

    /* 保存 / 放弃 / 重置 */
    var saveBtn = $('btnSave');
    if (saveBtn) saveBtn.addEventListener('click', handleSave);
    var discardBtn = $('btnDiscard');
    if (discardBtn) discardBtn.addEventListener('click', handleDiscard);
    var resetBtn = $('btnReset');
    if (resetBtn) resetBtn.addEventListener('click', openResetModal);

    var form = $('settingsForm');
    if (form) {
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        if (state.phase === 'ready' && !state.saving && !state.resetting && isDirtyNow()) handleSave();
      });
    }

    /* 重试加载 */
    var retryBtn = $('btnLoadRetry');
    if (retryBtn) {
      retryBtn.addEventListener('click', function () {
        if (state.saving || state.resetting) return;
        loadOverview();
      });
    }

    /* 表单错误条关闭 */
    var alertClose = $('formAlertClose');
    if (alertClose) {
      alertClose.addEventListener('click', function () {
        hideFormAlert();
        if (state.saveError) {
          state.saveError = false;
          updateDirtyUI();
        }
      });
    }

    /* 重置确认弹窗 */
    var resetX = $('btnResetX');
    if (resetX) resetX.addEventListener('click', function () { closeResetModal(false); });
    var resetCancel = $('btnResetCancel');
    if (resetCancel) resetCancel.addEventListener('click', function () { closeResetModal(false); });
    var resetConfirm = $('btnResetConfirm');
    if (resetConfirm) resetConfirm.addEventListener('click', handleResetConfirm);
    var resetModal = $('resetModal');
    if (resetModal) {
      resetModal.addEventListener('mousedown', function (e) {
        if (e.target === resetModal && !state.resetting) closeResetModal(false);
      });
    }

    /* 全局键盘：弹窗焦点圈 / Esc / Ctrl+S */
    document.addEventListener('keydown', function (e) {
      if (state.modalOpen) {
        if (e.key === 'Escape' || e.key === 'Esc') {
          e.preventDefault();
          closeResetModal(false);
          return;
        }
        if (e.key === 'Tab') {
          trapModalFocus(e);
          return;
        }
        return;
      }
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && (e.key === 's' || e.key === 'S')) {
        if (state.phase === 'ready' && !state.saving && !state.resetting) {
          e.preventDefault();
          if (isDirtyNow()) handleSave();
        }
      }
    });

    /* 离开有未保存修改时提醒 */
    window.addEventListener('beforeunload', function (e) {
      if (state.phase === 'ready' && (state.dirty || state.saving || state.resetting || isDirtyNow())) {
        e.preventDefault();
        e.returnValue = '';
        return '';
      }
      return undefined;
    });
  }

  /* ---------- 启动 ---------- */
  function init() {
    renderCalcButtons();
    updateOrdersUI(DEFAULTS.ordersPerRound, true);
    renderPreview();
    updateDirtyUI();
    bindEvents();
    loadOverview();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  /* 便于联调排查（只读引用，不改变行为） */
  window.PackSortAdmin = {
    version: '1.1',
    getState: function () {
      return {
        phase: state.phase,
        dirty: state.dirty,
        saving: state.saving,
        resetting: state.resetting,
        modalOpen: state.modalOpen,
        calcTier: state.calcTier,
        calcDiff: state.calcDiff,
        saved: state.saved
      };
    }
  };
})();
