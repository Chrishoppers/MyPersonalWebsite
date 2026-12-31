/* ==========================================================================
 * AURORA PACKFLOW · 扫码端 (PackSort Scanner)
 * 原生 ES2020，无打包步骤；依赖本地 /pack-sort/vendor/zxing.min.js 与 signalr.min.js。
 * 所有后端数据均按 state 动态渲染；界面不展示任何条码原文/期望数字答案。
 * ========================================================================== */
(function () {
  'use strict';

  /* ------------------------------ 常量 ------------------------------ */
  const BASE = '/PackSort';
  const API = BASE + '/api';
  const HUB_URL = '/packSortHub'; // Program.cs: app.MapHub<PackSortHub>("/packSortHub")（根路径，不在 /PackSort 下）
  const JSON_HEADERS = { 'Content-Type': 'application/json', 'Accept': 'application/json' };
  const SESSION_STORE = 'packflow.scan.session.v1';
  const MUTE_STORE = 'packflow.scan.muted';
  const POLL_MS = 1800;
  const DECODE_INTERVAL = 150;
  const LOCK_GRACE_MS = 1500;
  const RECENT_SAME_RAW_MS = 1200;
  const AUDIO_BASE = '/pack-sort/audio/';

  const SOUND_URLS = {
    click: AUDIO_BASE + 'click.wav',
    connect: AUDIO_BASE + 'connect.wav',
    scan_ok: AUDIO_BASE + 'scan_ok.wav',
    scan_error: AUDIO_BASE + 'scan_error.wav',
    deduction: AUDIO_BASE + 'deduction.wav',
    label_ok: AUDIO_BASE + 'label_ok.wav',
    order_complete: AUDIO_BASE + 'order_complete.wav',
    settlement: AUDIO_BASE + 'settlement.wav',
    event_alert: AUDIO_BASE + 'event_alert.wav',
    event_bonus: AUDIO_BASE + 'event_bonus.wav',
    event_fail: AUDIO_BASE + 'event_fail.wav',
  };
  const SOUND_VOLUME = {
    click: 0.42, connect: 0.8, scan_ok: 0.78, scan_error: 0.8,
    deduction: 0.88, label_ok: 0.74, order_complete: 0.9, settlement: 0.9,
    event_alert: 0.62, event_bonus: 0.82, event_fail: 0.52,
  };

  const VIEW_IDS = {
    connect: 'viewConnect',
    wait: 'viewWait',
    job: 'viewJob',
    finish: 'viewFinish',
    abandoned: 'viewAbandoned',
  };

  const TONES = new Set(['amber', 'blue', 'mint', 'green', 'red', 'violet', 'cyan', 'pink', 'gold', 'orange', 'purple', 'teal']);
  const FB_ICONS = {
    success: 'bi-check-lg',
    error: 'bi-exclamation-triangle-fill',
    info: 'bi-info-circle',
    warn: 'bi-exclamation-circle',
  };

  const GRADE_COPY = {
    S: {
      badge: '五星工位 · GOLD STANDARD',
      title: '零失误，完美收官。',
      sub: '规格、标签与数字确认全部精准命中，整班零失误。这就是 AURORA 的黄金标准。',
      stars: 5,
    },
    A: {
      badge: '四星工位 · EXCELLENT',
      title: '稳健高效，表现出色。',
      sub: '整班节奏从容、完成度很高，仅有零星失误；保持状态，下一班冲击五星。',
      stars: 4,
    },
    B: {
      badge: '三星工位 · SOLID RUN',
      title: '顺利完成，渐入佳境。',
      sub: '本班次订单全部完成。回看扣款原因，下一班在规格与标签上再稳一点。',
      stars: 3,
    },
    C: {
      badge: '二星工位 · KEEP GOING',
      title: '本班次完成，下次更准。',
      sub: '全部订单已走完流程。建议复盘扣款明细，下一班先核对推荐规格与所需标签再扫码。',
      stars: 2,
    },
  };

  const EVENT_DEFAULT_TITLES = {
    connected: '已连接显示端',
    order_ok: '订单条码已确认',
    spec_ok: '包装规格已确认',
    label_ok: '标签已确认',
    order_completed: '本单完成',
    deducted: '扣款提示',
    settled: '本班次结算完成',
    abandoned: '本局已结束',
    event_alert: 'AI 突发事件已触发',
    event_bonus: 'AI 事件奖励已发放',
    event_fail: 'AI 事件未达成',
  };

  /* AI 突发事件类型（显示兜底；tone/icon/title 均优先取服务端下发值）。 */
  const INCIDENT_KINDS = {
    rush: { label: '加急件', icon: 'bi-stopwatch', tone: 'red' },
    audit: { label: 'VIP 巡检', icon: 'bi-shield-check', tone: 'violet' },
    bulletin: { label: '临时新规', icon: 'bi-megaphone', tone: 'amber' },
  };
  function incidentKind(type) {
    return INCIDENT_KINDS[String(type || '').toLowerCase()] || { label: '突发事件', icon: 'bi-broadcast', tone: 'amber' };
  }
  function pad2(n) {
    const v = Math.max(0, Math.round(Number(n) || 0));
    return String(v).padStart(2, '0');
  }
  // 真实后端的 incident DTO 不一定带 orderSeq：优先取字段，其次按 orderId 回查 state.orders，最后退化为 0。
  function incidentOrderSeq(inc, state) {
    if (!inc) return 0;
    if (inc.orderSeq != null && !isNaN(Number(inc.orderSeq))) return Number(inc.orderSeq);
    const orders = (state && Array.isArray(state.orders)) ? state.orders : [];
    const hit = orders.find((o) => o && ((inc.orderId && o.id === inc.orderId) || (inc.orderNo && o.orderNo === inc.orderNo) || (inc.orderName && o.name === inc.orderName)));
    if (hit && hit.seq != null && !isNaN(Number(hit.seq))) return Number(hit.seq);
    if (inc.seq != null && !isNaN(Number(inc.seq))) return Number(inc.seq);
    const m = /(\d+)\s*$/.exec(String(inc.orderNo || ''));
    return m ? Number(m[1]) : 0;
  }

  /* ------------------------------ DOM 缓存 ------------------------------ */
  const D = {};
  const DOM_IDS = [
    'scanTop', 'viewConnect', 'viewWait', 'viewJob', 'viewFinish', 'viewAbandoned',
    'connPill', 'connText', 'soundToggle', 'soundIcon', 'screenFlash',
    'connectCamLive', 'connectCamState', 'connectViewfinder', 'connectVideo',
    'connectCamOverlay', 'connectCamSwitch', 'connectCamStop',
    'tabLink', 'tabRoom', 'paneLink', 'paneRoom', 'linkInput', 'roomInput', 'keyInput',
    'roomHint', 'connectError', 'connectErrorIcon', 'connectErrorText', 'btnConnectManual',
    'waitTitle', 'waitRoom',
    'jobShell', 'hudLive', 'hudStationTitle', 'hudRoom', 'hudCompleted', 'hudTotal',
    'hudNet', 'hudDeduct', 'hudTime', 'hudProgress', 'hudBar', 'hudDiff', 'hudDiffText',
    'hudTimed', 'hudTimedLimit', 'hudTimedValue', 'hudTimedFill', 'hudTimedNote', 'hudTimedLabel',
    'aiStrip', 'aiMode', 'aiClean', 'aiCleanText', 'aiEvents', 'aiEventsText', 'aiMeter',
    'aiMeterFill', 'aiIntensity', 'aiNext',
    'incidentCard', 'incidentIcon', 'incidentKind', 'incidentTitle', 'incidentBonus',
    'incidentMsg', 'incidentOrder', 'incidentOrderText', 'incidentExtra', 'incidentExtraName',
    'incidentAudit', 'incidentIntense', 'incidentIntenseText', 'incidentTimerRow',
    'incidentTimerHint', 'incidentTimer', 'incidentTimerFill',
    'orderCard', 'stagePanel', 'stageSteps', 'stageCount', 'stageIcon', 'stageKicker',
    'stageTag', 'stageTitle', 'stageDesc',
    'numericCard', 'numericTitle', 'numericKind', 'numericLead', 'numericFields',
    'numericStatus', 'keypad', 'numericConfirm',
    'numericModal', 'numericBackdrop', 'numericClose', 'numericReopen', 'numericOrder',
    'numericOrderNo', 'numericOrderName', 'numericPenalty', 'numericPenaltyAmount',
    'jobCamLive', 'jobCamState', 'jobViewfinder', 'jobVideo', 'jobCamOverlay',
    'jobCamSwitch', 'jobCamStop',
    'manualForm', 'manualInput', 'manualClear', 'manualSend',
    'manualModeChip', 'manualHintText',
    'legendCard', 'legendSpecCount', 'legendLabelCount', 'legendSpecCol', 'legendLabelCol',
    'legendSpecs', 'legendLabels',
    'incidentHistory', 'incidentHistoryCount', 'incidentHistoryList',
    'feedbackWrap', 'feedbackBar', 'fbIcon', 'fbTitle', 'fbAmount', 'fbClose', 'fbMsg',
    'fbExtra', 'fbRetry', 'fbReconnect', 'fbTimer',
    'finishConfetti', 'finishCard', 'finishGrade', 'finishBadgeText', 'finishTitle',
    'finishSub', 'finishStars', 'finishNet', 'finishEarned', 'finishDeducted',
    'finishEventBonus', 'finishEvents', 'finishEventSummary', 'finishIncidents',
    'finishOrders', 'finishAccuracy', 'finishPenalties', 'finishTime', 'btnFinishReconnect',
    'finishEyebrow', 'finishTimed', 'finishTimedPill', 'finishTimedLine', 'finishTimedNote',
    'abandonedTitle', 'abandonedText', 'btnAbandonedReconnect',
    'completeOverlay', 'completeAmount', 'completeName', 'completeNext',
    'hintToast', 'hintIcon', 'hintText',
    'eventToast', 'eventToastIcon', 'eventToastKicker', 'eventToastTitle', 'eventToastMsg',
    'eventToastAmount', 'eventToastClose', 'eventToastTimer', 'miniConfetti',
    'joinOverlay', 'joinSpinner', 'joinCheck', 'joinOverlayTitle', 'joinOverlaySub', 'joinBarFill',
  ];

  /* ------------------------------ 运行状态 ------------------------------ */
  const S = {
    view: 'connect',
    workspaceActive: false,
    sessionId: '',
    roomCode: '',
    key: '',
    tab: 'link',
    epoch: 0,
    state: null,
    lastRev: -1,
    lastSeenSeq: 0,
    lastPollAt: 0,
    pollLastOkAt: 0,
    lastSyncAt: 0,
    nextPollAt: 0,
    pollTimer: null,
    pollStopped: false,
    pollFailures: 0,
    pollInFlight: false,
    syncing: false,
    hub: null,
    hubState: 'disconnected',
    hubRetryTimer: null,
    joining: false,
    joinBusy: false,
    joinToken: 0,
    sending: false,
    inFlight: false,
    pending: null,
    numeric: { key: null, fields: [], values: {}, activeKey: null, error: '', penalty: '', dismissed: false, open: false },
    orderSig: '',
    stageSig: '',
    legendSig: '',
    incidentSig: '',
    incident: null,
    incidentTickTimer: null,
    eventToastQueue: [],
    eventToastActive: null,
    eventToastTimer: null,
    miniConfettiTimer: null,
    activeOrderId: null,
    completingOrderId: null,
    recentRawAt: new Map(),
    hintSeen: new Map(),
    audioUnlocked: false,
    muted: false,
    pendingSound: null,
    fbTimer: null,
    fbVisible: false,
    flashTimer: null,
    shakeTimer: null,
    completeTimer: null,
    hintTimer: null,
    orderSwapTimer: null,
    stageAnimTimer: null,
    numericScrollTimer: null,
    numericShakeTimer: null,
    scrollHoldRaf: 0,
    jobCamAutoTried: false,
    camPermissionDenied: false,
    confettiTimer: null,
    clockTimer: null,
    uiTimer: null,
    audioPool: [],
    /* R4 限时挑战：本地倒计时锚点 / 到期结算状态（由 captureTimedState 维护） */
    timed: { active: false, deadlineMs: 0, offsetMs: 0, softLeftMs: null, softAt: 0, limitMinutes: 0, expiryRequested: false, settleSeq: 0 },
  };

  let connectCam = null;
  let jobCam = null;

  /* ------------------------------ 小工具 ------------------------------ */
  function esc(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  function money(n) {
    const v = Number(n);
    return (Number.isFinite(v) ? Math.round(v * 100) / 100 : 0).toFixed(2);
  }

  function fmtYuan(n) {
    const v = Number(n) || 0;
    return (v < -0.004 ? '−¥' : '¥') + money(Math.abs(v));
  }

  function intv(n) {
    const v = Math.round(Number(n));
    return Number.isFinite(v) && v > 0 ? v : 0;
  }

  function formatDuration(seconds) {
    let sec = Math.max(0, Math.round(Number(seconds) || 0));
    if (sec < 3600) {
      const m = Math.floor(sec / 60);
      const s = sec % 60;
      return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
    }
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    return String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
  }

  function prefersReducedMotion() {
    try {
      return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    } catch (e) {
      return false;
    }
  }

  function vibrate(pattern) {
    try {
      if (navigator.vibrate && !S.muted) navigator.vibrate(pattern);
    } catch (e) { /* ignore */ }
  }

  function toneClass(tone) {
    const t = String(tone == null ? '' : tone).trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
    return TONES.has(t) ? t : 'amber';
  }

  function iconClass(icon, fallback) {
    const fb = fallback || 'bi-tag';
    const s = String(icon == null ? '' : icon).trim();
    return /^bi-[a-z0-9-]+$/.test(s) ? s : fb;
  }

  /* 难度：完全数据驱动，旧后端/mock 没有 difficulty / difficultyInfo 时安静隐藏徽标。 */
  const DIFFICULTY_FALLBACK = {
    basic: { name: '基础班', nameEn: 'BASIC' },
    advanced: { name: '进阶班', nameEn: 'ADVANCED' },
    master: { name: '大师班', nameEn: 'MASTER' },
  };
  function difficultyMeta(state) {
    if (!state || typeof state !== 'object') return null;
    const raw = state.difficultyInfo && typeof state.difficultyInfo === 'object' ? state.difficultyInfo : null;
    const code = String((raw && raw.code) || state.difficulty || '').trim().toLowerCase();
    const fb = DIFFICULTY_FALLBACK[code] || null;
    const name = String((raw && raw.name) || (fb && fb.name) || '').trim();
    const nameEn = String((raw && raw.nameEn) || (fb && fb.nameEn) || '').trim();
    if (!name) return null;
    return { code: code || 'custom', name, nameEn };
  }
  /* 是否展示「系统推荐规格」：!order.spec 或 difficultyInfo.showRecommendation === false 时隐藏答案，改为自主判箱。 */
  function showRecommendation(state, order) {
    if (!order) return false;
    const info = state && state.difficultyInfo && typeof state.difficultyInfo === 'object' ? state.difficultyInfo : null;
    if (info && info.showRecommendation === false) return false;
    return !!String(order.spec == null ? '' : order.spec).trim();
  }

  /**
   * 展示给玩家的文本脱敏：去掉服务端 message/title 里可能夹带的条码原文、规格原文与期望数字答案。
   * 所有来自服务端的 title/message 在渲染前都会经过此函数。
   */
  function sanitizeText(input) {
    let s = String(input == null ? '' : input);
    if (!s) return '';
    s = s.replace(/包装规格条码（[^（）]*）/g, '包装规格条码');
    s = s.replace(/识别到非本局的订单条码\s*[^\s，。；,;]*/g, '识别到非本局的订单条码');
    s = s.replace(/识别到的「[^」]*」/g, '识别到的条码');
    s = s.replace(/无需扫描「[^」]*」/g, '无需扫描该条码');
    s = s.replace(/PSNUM:[0-9]+/gi, '数字卡');
    s = s.replace(/PSSKU:[A-Za-z0-9_\-]+/gi, '商品条码');
    s = s.replace(/PSORD:[A-Za-z0-9_\-]+/gi, '订单条码');
    s = s.replace(/PSSPEC:[A-Za-z0-9_\-]+/gi, '规格条码');
    s = s.replace(/PSLABEL:[A-Za-z0-9_\-]+/gi, '标签条码');
    s = s.replace(/PS(?:ORD|SPEC|LABEL|NUM|SKU):?[A-Za-z0-9_\-]*/gi, '条码');
    s = s.replace(/（应为[^（）]*）/g, '');
    s = s.replace(/[ \t]{2,}/g, ' ').trim();
    return s;
  }

  function safeJson(res) {
    try {
      return res && typeof res.json === 'function' ? res.json().catch(() => null) : Promise.resolve(null);
    } catch (e) {
      return Promise.resolve(null);
    }
  }

  async function fetchWithTimeout(url, options, timeoutMs) {
    const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => { try { ctrl.abort(); } catch (e) { /* ignore */ } }, timeoutMs || 8000) : null;
    try {
      const opts = Object.assign({}, options || {}, { cache: 'no-store' });
      if (ctrl) opts.signal = ctrl.signal;
      return await fetch(url, opts);
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  function makeActionId() {
    try {
      if (window.crypto && typeof window.crypto.randomUUID === 'function') return window.crypto.randomUUID();
    } catch (e) { /* fall through */ }
    const b = new Uint8Array(16);
    let filled = false;
    try {
      if (window.crypto && typeof window.crypto.getRandomValues === 'function') {
        window.crypto.getRandomValues(b);
        filled = true;
      }
    } catch (e) { /* fall through */ }
    if (!filled) {
      for (let i = 0; i < 16; i += 1) b[i] = Math.floor(Math.random() * 256);
    }
    b[6] = (b[6] & 0x0f) | 0x40;
    b[8] = (b[8] & 0x3f) | 0x80;
    const h = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
    return h.slice(0, 8) + '-' + h.slice(8, 12) + '-' + h.slice(12, 16) + '-' + h.slice(16, 20) + '-' + h.slice(20);
  }

  /* ------------------------------ 音效 ------------------------------ */
  function initAudio() {
    try { S.muted = localStorage.getItem(MUTE_STORE) === '1'; } catch (e) { S.muted = false; }
    for (const name of Object.keys(SOUND_URLS)) {
      try {
        const a = new Audio();
        a.preload = 'auto';
        a.src = SOUND_URLS[name];
        S.audioPool.push(a);
      } catch (e) { /* ignore */ }
    }
    updateSoundButton();
    syncVoiceMute();
    const unlock = () => {
      S.audioUnlocked = true;
      if (S.pendingSound) {
        const p = S.pendingSound;
        S.pendingSound = null;
        if (!S.muted) playSoundNow(p);
      }
    };
    ['pointerdown', 'touchstart', 'keydown'].forEach((evt) => {
      window.addEventListener(evt, unlock, { capture: true, passive: true });
    });
  }

  function playSound(name) {
    if (S.muted || !SOUND_URLS[name]) return;
    playSoundNow(name);
  }

  function playSoundNow(name) {
    if (S.muted || !SOUND_URLS[name]) return;
    try {
      const b = window.__packflow || (window.__packflow = { sounds: [], events: [], fbs: [], toasts: [], completes: [] });
      if (!Array.isArray(b.sounds)) b.sounds = [];
      b.sounds.push({ name, at: Date.now() });
      if (b.sounds.length > 80) b.sounds.splice(0, b.sounds.length - 80);
    } catch (e) { /* diagnostic hook only */ }
    try {
      const a = new Audio(SOUND_URLS[name]);
      a.volume = SOUND_VOLUME[name] != null ? SOUND_VOLUME[name] : 0.75;
      const pr = a.play();
      if (pr && typeof pr.catch === 'function') {
        pr.catch((err) => {
          if (err && err.name === 'NotAllowedError') S.pendingSound = name;
        });
      }
    } catch (e) { /* ignore */ }
  }

  function updateSoundButton() {
    if (!D.soundToggle) return;
    D.soundToggle.classList.toggle('is-muted', S.muted);
    D.soundToggle.setAttribute('aria-pressed', S.muted ? 'false' : 'true');
    D.soundToggle.setAttribute('aria-label', S.muted ? '开启音效' : '关闭音效');
    D.soundToggle.title = S.muted ? '开启音效' : '关闭音效';
    if (D.soundIcon) D.soundIcon.className = S.muted ? 'bi bi-volume-mute-fill' : 'bi bi-volume-up-fill';
  }

  /* R4：common.js（PS.sound / PS.voice）正常由 Scan.cshtml 在 scan.js 之前引入；
     为兼容旧视图缓存/单独部署，检测不到 PS.voice 时在运行时补载一次（幂等，加载完成后立即对齐静音状态）。 */
  let voiceLibLoading = false;
  function ensureVoiceLib() {
    if (window.PS && window.PS.voice) return true;
    if (voiceLibLoading) return false;
    voiceLibLoading = true;
    try {
      const s = document.createElement('script');
      s.src = '/pack-sort/js/common.js';
      s.async = false;
      s.setAttribute('data-ps-lib', 'voice');
      s.onload = () => { voiceLibLoading = false; syncVoiceMute(); };
      s.onerror = () => { voiceLibLoading = false; };
      (document.head || document.documentElement).appendChild(s);
    } catch (e) { voiceLibLoading = false; }
    return false;
  }

  /* AI 事件语音（PS.voice，common.js）跟随扫码端的音效开关：静音时不朗读。 */
  function syncVoiceMute() {
    try {
      if (!window.PS || !window.PS.sound) { ensureVoiceLib(); return; }
      const want = !S.muted;
      if (typeof PS.sound.isEnabled === 'function' && PS.sound.isEnabled() === want) return;
      if (typeof PS.sound.setEnabled === 'function') PS.sound.setEnabled(want);
    } catch (e) { /* ignore */ }
  }

  /* ------------------------------ 提示 / 反馈 / 动效 ------------------------------ */
  function flash(kind) {
    const node = D.screenFlash;
    if (!node) return;
    clearTimeout(S.flashTimer);
    node.classList.remove('flash-success', 'flash-error', 'flash-info');
    void node.offsetWidth;
    node.classList.add(kind === 'error' ? 'flash-error' : kind === 'success' ? 'flash-success' : 'flash-info');
    S.flashTimer = setTimeout(() => {
      node.classList.remove('flash-success', 'flash-error', 'flash-info');
    }, 860);
  }

  function shakeJob() {
    if (prefersReducedMotion() || !D.jobShell) return;
    clearTimeout(S.shakeTimer);
    D.jobShell.classList.remove('is-shaking');
    void D.jobShell.offsetWidth;
    D.jobShell.classList.add('is-shaking');
    S.shakeTimer = setTimeout(() => D.jobShell.classList.remove('is-shaking'), 520);
  }

  function showHint(text, tone, ms, key) {
    const now = Date.now();
    if (key) {
      const last = S.hintSeen.get(key) || 0;
      if (now - last < 1500) return;
      S.hintSeen.set(key, now);
      if (S.hintSeen.size > 40) {
        for (const [k, t] of S.hintSeen) { if (now - t > 30000) S.hintSeen.delete(k); }
      }
    }
    clearTimeout(S.hintTimer);
    const t = tone === 'success' || tone === 'warn' ? tone : 'info';
    D.hintToast.hidden = false;
    D.hintToast.dataset.tone = t;
    D.hintIcon.className = 'bi ' + (t === 'warn' ? 'bi-exclamation-circle' : t === 'success' ? 'bi-check-circle' : 'bi-info-circle');
    D.hintText.textContent = sanitizeText(text);
    D.hintToast.style.animation = 'none';
    void D.hintToast.offsetWidth;
    D.hintToast.style.animation = '';
    const dur = Math.max(1200, Number(ms) || 2200);
    S.hintTimer = setTimeout(hideHint, dur);
  }

  function hideHint() {
    clearTimeout(S.hintTimer);
    S.hintTimer = null;
    if (D.hintToast) D.hintToast.hidden = true;
  }

  function showFeedback(opt) {
    const tone = ['success', 'error', 'info', 'warn'].indexOf(opt.tone) >= 0 ? opt.tone : 'info';
    clearTimeout(S.fbTimer);
    S.fbTimer = null;
    D.feedbackBar.hidden = false;
    D.feedbackBar.dataset.tone = tone;
    D.fbIcon.className = 'bi ' + iconClass(opt.icon, FB_ICONS[tone]);
    D.fbTitle.textContent = sanitizeText(opt.title || '');
    const amt = opt.amount;
    if (amt !== null && amt !== undefined && amt !== '') {
      D.fbAmount.textContent = String(amt);
      D.fbAmount.hidden = false;
    } else {
      D.fbAmount.textContent = '';
      D.fbAmount.hidden = true;
    }
    D.fbMsg.textContent = sanitizeText(opt.message || '');
    const hasRetry = !!opt.retry;
    const hasReconnect = !!opt.reconnect;
    D.fbExtra.hidden = !(hasRetry || hasReconnect);
    D.fbRetry.hidden = !hasRetry;
    D.fbReconnect.hidden = !hasReconnect;
    D.fbRetry.disabled = false;
    D.fbRetry.innerHTML = '<i class="bi bi-arrow-clockwise" aria-hidden="true"></i> 重试';
    S.fbVisible = true;
    try {
      const b = window.__packflow || (window.__packflow = { sounds: [], events: [], fbs: [], toasts: [], completes: [] });
      if (!Array.isArray(b.fbs)) b.fbs = [];
      b.fbs.push({ tone, title: D.fbTitle.textContent, amount: D.fbAmount.hidden ? '' : D.fbAmount.textContent, message: D.fbMsg.textContent, at: Date.now() });
      if (b.fbs.length > 60) b.fbs.splice(0, b.fbs.length - 60);
    } catch (e) { /* diagnostic hook only */ }
    D.fbTimer.classList.remove('is-running');
    const dur = Number(opt.duration) || 0;
    if (dur > 0) {
      D.fbTimer.style.setProperty('--fb-dur', dur + 'ms');
      void D.fbTimer.offsetWidth;
      D.fbTimer.classList.add('is-running');
      S.fbTimer = setTimeout(hideFeedback, dur);
    }
    D.feedbackBar.style.animation = 'none';
    void D.feedbackBar.offsetWidth;
    D.feedbackBar.style.animation = '';
  }

  function hideFeedback() {
    clearTimeout(S.fbTimer);
    S.fbTimer = null;
    if (!D.feedbackBar) return;
    D.feedbackBar.hidden = true;
    D.fbTimer.classList.remove('is-running');
    S.fbVisible = false;
  }

  function showCompleteOverlay(opt) {
    clearTimeout(S.completeTimer);
    const amount = Number(opt && opt.amount) || 0;
    D.completeAmount.textContent = amount > 0.004 ? `+¥${money(amount)}` : '本单完成';
    D.completeName.textContent = sanitizeText(opt && opt.name ? opt.name : '包装完成，计件收入已入账');
    D.completeNext.textContent = sanitizeText(opt && opt.next ? opt.next : '正在进入下一单…');
    D.completeOverlay.hidden = false;
    try {
      const b = window.__packflow || (window.__packflow = { sounds: [], events: [], fbs: [], toasts: [], completes: [] });
      if (!Array.isArray(b.completes)) b.completes = [];
      b.completes.push({ amount, name: D.completeName.textContent, next: D.completeNext.textContent, at: Date.now() });
      if (b.completes.length > 30) b.completes.splice(0, b.completes.length - 30);
    } catch (e) { /* diagnostic hook only */ }
    const card = D.completeOverlay.querySelector('.complete-card');
    if (card) {
      card.style.animation = 'none';
      void card.offsetWidth;
      card.style.animation = '';
    }
    S.completeTimer = setTimeout(hideCompleteOverlay, 2600);
  }

  function hideCompleteOverlay() {
    clearTimeout(S.completeTimer);
    S.completeTimer = null;
    if (D.completeOverlay) D.completeOverlay.hidden = true;
  }

  /* ------------------------------ AI 事件提示（独立 toast 队列，不与操作反馈条互相覆盖） ------------------------------ */
  function hideEventToast() {
    clearTimeout(S.eventToastTimer);
    S.eventToastTimer = null;
    if (D.eventToast) D.eventToast.hidden = true;
    if (D.eventToastTimer) D.eventToastTimer.classList.remove('is-running');
    S.eventToastActive = null;
    if (S.eventToastQueue.length) {
      S.eventToastTimer = setTimeout(pumpEventToast, 260);
    }
  }

  function pumpEventToast() {
    if (S.eventToastActive || !D.eventToast) return;
    const next = S.eventToastQueue.shift();
    if (!next) return;
    clearTimeout(S.eventToastTimer);
    S.eventToastActive = next;
    const tone = ['warn', 'bonus', 'fail'].indexOf(next.tone) >= 0 ? next.tone : 'warn';
    D.eventToast.dataset.tone = tone;
    if (D.eventToastIcon) D.eventToastIcon.className = 'bi ' + iconClass(next.icon, 'bi-broadcast');
    if (D.eventToastKicker) D.eventToastKicker.textContent = sanitizeText(next.kicker || 'AI 突发事件');
    if (D.eventToastTitle) D.eventToastTitle.textContent = sanitizeText(next.title || '');
    if (D.eventToastMsg) D.eventToastMsg.textContent = sanitizeText(next.message || '');
    const amt = next.amountText || '';
    if (D.eventToastAmount) {
      D.eventToastAmount.textContent = amt;
      D.eventToastAmount.hidden = !amt;
    }
    /* 若操作反馈条正在显示，事件提示贴在它下方，避免互相遮挡；否则回到顶部默认位置。 */
    let topPx = '';
    try {
      if (S.view === 'job' && S.fbVisible && D.feedbackBar && !D.feedbackBar.hidden) {
        const rect = D.feedbackBar.getBoundingClientRect();
        if (rect.height > 0 && rect.bottom > 0) topPx = Math.round(rect.bottom + 8) + 'px';
      }
    } catch (e) { topPx = ''; }
    if (topPx) D.eventToast.style.top = topPx;
    else D.eventToast.style.removeProperty('top');
    D.eventToast.hidden = false;
    D.eventToast.style.animation = 'none';
    void D.eventToast.offsetWidth;
    D.eventToast.style.animation = '';
    try {
      const b = window.__packflow || (window.__packflow = { sounds: [], events: [], fbs: [], toasts: [], completes: [] });
      if (!Array.isArray(b.toasts)) b.toasts = [];
      b.toasts.push({ tone, kicker: D.eventToastKicker ? D.eventToastKicker.textContent : '', title: D.eventToastTitle ? D.eventToastTitle.textContent : '', message: D.eventToastMsg ? D.eventToastMsg.textContent : '', amountText: amt, at: Date.now() });
      if (b.toasts.length > 40) b.toasts.splice(0, b.toasts.length - 40);
    } catch (e) { /* diagnostic hook only */ }
    const dur = Math.max(1800, Number(next.duration) || 3600);
    D.eventToast.style.setProperty('--et-dur', dur + 'ms');
    if (D.eventToastTimer) {
      D.eventToastTimer.classList.remove('is-running');
      void D.eventToastTimer.offsetWidth;
      D.eventToastTimer.classList.add('is-running');
    }
    S.eventToastTimer = setTimeout(hideEventToast, dur);
  }

  function showEventToast(opt) {
    if (!D.eventToast) return;
    S.eventToastQueue.push(opt || {});
    pumpEventToast();
  }

  function clearEventToasts() {
    clearTimeout(S.eventToastTimer);
    S.eventToastTimer = null;
    S.eventToastQueue.length = 0;
    S.eventToastActive = null;
    if (D.eventToast) D.eventToast.hidden = true;
    if (D.eventToastTimer) D.eventToastTimer.classList.remove('is-running');
  }

  /* 轻量礼花：仅用于 AI 事件奖励；不影响主结算礼花。 */
  function launchMiniConfetti() {
    const host = D.miniConfetti;
    if (!host) return;
    clearTimeout(S.miniConfettiTimer);
    host.innerHTML = '';
    if (prefersReducedMotion()) return;
    const colors = ['#ffd166', '#ffe6a6', '#f0b35e', '#62e3b3', '#b79bff', '#7ab6ff', '#ff9fc4', '#5fd8e8'];
    const count = 16;
    const frag = document.createDocumentFragment();
    for (let i = 0; i < count; i += 1) {
      const p = document.createElement('span');
      p.className = 'confetti-piece';
      p.style.setProperty('--x', (Math.random() * 100).toFixed(1) + '%');
      p.style.setProperty('--w', (4 + Math.random() * 5).toFixed(1) + 'px');
      p.style.setProperty('--h', (7 + Math.random() * 8).toFixed(1) + 'px');
      p.style.setProperty('--br', Math.random() > 0.55 ? '50%' : '2px');
      p.style.setProperty('--c', colors[i % colors.length]);
      p.style.setProperty('--dur', (1.8 + Math.random() * 0.9).toFixed(2) + 's');
      p.style.setProperty('--delay', (Math.random() * 0.22).toFixed(2) + 's');
      p.style.setProperty('--dx', Math.round((Math.random() - 0.5) * 150) + 'px');
      p.style.setProperty('--rot', Math.round(300 + Math.random() * 560) + 'deg');
      frag.appendChild(p);
    }
    host.appendChild(frag);
    S.miniConfettiTimer = setTimeout(() => { host.innerHTML = ''; }, 2900);
  }

  /* ------------------------------ 视图 / 连接状态 ------------------------------ */
  function setView(name) {
    if (S.view === name) return false;
    const prev = S.view;
    S.view = name;
    document.body.dataset.view = name;
    for (const key of Object.keys(VIEW_IDS)) {
      const node = D[VIEW_IDS[key]];
      if (node) node.hidden = key !== name;
    }
    if (prev === 'job' && name !== 'job') {
      stopCamera(jobCam);
      hideHint();
      S.numeric.dismissed = true;
      setNumericModalOpen(false);
      S.incident = null;
      S.incidentSig = '';
    }
    if (prev === 'connect' && name !== 'connect') stopCamera(connectCam);
    if (prev === 'finish' && name !== 'finish' && D.finishConfetti) D.finishConfetti.innerHTML = '';
    /* R4：离开/切换视图时释放「保持用户阅读位置」的滚动托底（见 restoreUserScroll）并取消其确认帧。 */
    try { cancelAnimationFrame(S.scrollHoldRaf || 0); } catch (e) { /* ignore */ }
    S.scrollHoldRaf = 0;
    try { document.body.style.minHeight = ''; } catch (e) { /* ignore */ }
    try { window.scrollTo(0, 0); } catch (e) { /* ignore */ }
    return true;
  }

  function refreshConnUI() {
    if (!D.connPill || !D.connText) return;
    let mode = 'idle';
    let text = '等待连接';
    if (!S.workspaceActive) {
      if (S.joinBusy || S.joining) { mode = 'wait'; text = '正在连接…'; }
    } else {
      const st = S.state ? String(S.state.status || '') : '';
      const now = Date.now();
      const pollFresh = S.pollLastOkAt > 0 && now - S.pollLastOkAt < 5000;
      const pollStale = S.pollLastOkAt > 0 && now - S.pollLastOkAt < 12000;
      /* 连续两次轮询失败（或首次成功后超过 5s 未再成功）即视为链路可疑：
         即使旧 WebSocket 还没被网络层通知断开，也不能继续显示“实时同步中”。 */
      const pollSuspect = S.pollFailures >= 2 || (S.pollFailures > 0 && !pollFresh);
      if (st === 'Finished') { mode = 'online'; text = '本班次已完成'; }
      else if (st === 'Abandoned') { mode = 'online'; text = '本局已结束'; }
      else if (!pollSuspect && (S.hubState === 'connected' || pollFresh)) { mode = 'online'; text = '实时同步中'; }
      else if (pollSuspect || S.hubState === 'connecting' || S.hubState === 'reconnecting' || pollStale) { mode = 'wait'; text = '链路重连中…'; }
      else { mode = 'offline'; text = '连接中断 · 重试中'; }
    }
    D.connPill.dataset.mode = mode;
    if (D.connText.textContent !== text) D.connText.textContent = text;
  }

  function setBusyUI() {
    if (!D.feedbackBar) return;
    const manualBusy = !!(S.sending && S.pending && S.pending.origin === 'manual');
    const sending = !!S.sending;
    D.manualSend.classList.toggle('is-busy', manualBusy);
    D.manualSend.disabled = sending;
    D.btnConnectManual.classList.toggle('is-busy', !!S.joinBusy);
    D.btnConnectManual.disabled = !!S.joinBusy;
    const n = S.numeric;
    const numericBusy = !!(S.sending && S.pending && S.pending.type === 'numeric');
    const completeAll = !!n.key && n.fields.length > 0 && n.fields.every((f) => (n.values[f.key] || '').length > 0);
    D.numericConfirm.classList.toggle('is-busy', numericBusy);
    D.numericConfirm.setAttribute('aria-disabled', (numericBusy || sending || !completeAll) ? 'true' : 'false');
  }

  /* ------------------------------ R4 · 限时挑战倒计时 / 到期结算 ------------------------------ */
  function resetTimedState() {
    const t = S.timed;
    t.active = false;
    t.deadlineMs = 0;
    t.offsetMs = 0;
    t.softLeftMs = null;
    t.softAt = 0;
    t.limitMinutes = 0;
    t.expiryRequested = false;
    t.settleSeq += 1;
    if (D.hudTimed) {
      D.hudTimed.hidden = true;
      D.hudTimed.classList.remove('is-urgent', 'is-critical', 'is-expired');
      D.hudTimed.setAttribute('aria-label', '限时挑战');
    }
    if (D.hudTimedFill) D.hudTimedFill.style.width = '100%';
    if (D.hudTimedValue) D.hudTimedValue.textContent = '--:--';
  }

  /* 以 deadlineUtc + serverNowUtc 校准本地时钟（不依赖本机时间），remainingSeconds 作为软校准上限。 */
  function captureTimedState(state) {
    const t = S.timed;
    const now = Date.now();
    const st = state && typeof state === 'object' ? state : null;
    if (!st || !st.isTimed) {
      t.active = false;
      t.deadlineMs = 0;
      t.offsetMs = 0;
      t.softLeftMs = null;
      t.expiryRequested = false;
      return;
    }
    t.active = true;
    const rem = Number(st.remainingSeconds);
    let lim = Number(st.timeLimitMinutes);
    if (!Number.isFinite(lim) || lim <= 0) {
      const total = Number(st.durationSeconds);
      if (Number.isFinite(total) && total > 0) lim = Math.max(1, Math.round(total / 60));
    }
    t.limitMinutes = Number.isFinite(lim) && lim > 0 ? Math.round(lim) : 0;
    const deadline = Date.parse(st.deadlineUtc || '');
    const serverNow = Date.parse(st.serverNowUtc || '');
    t.offsetMs = Number.isFinite(serverNow) ? (serverNow - now) : 0;
    if (Number.isFinite(deadline)) {
      t.deadlineMs = deadline;
      const localLeft = deadline - (now + t.offsetMs);
      t.softLeftMs = Number.isFinite(rem) && rem >= 0 ? Math.min(localLeft, rem * 1000) : localLeft;
    } else {
      t.deadlineMs = 0;
      t.softLeftMs = Number.isFinite(rem) && rem >= 0 ? rem * 1000 : (t.limitMinutes > 0 ? t.limitMinutes * 60000 : null);
    }
    t.softAt = now;
    if (String(st.status || '') !== 'Playing') {
      t.expiryRequested = true;
    } else if (timedRemainingMs(now) === null || timedRemainingMs(now) > 0) {
      t.expiryRequested = false;
    }
  }

  function timedRemainingMs(now) {
    const t = S.timed;
    const at = Number.isFinite(now) ? now : Date.now();
    let left = null;
    if (t.deadlineMs > 0) {
      const d = t.deadlineMs - (at + t.offsetMs);
      left = left === null ? d : Math.min(left, d);
    }
    if (t.softLeftMs != null) {
      const s = t.softLeftMs - (at - t.softAt);
      left = left === null ? s : Math.min(left, s);
    }
    return left;
  }

  function isTimedExpiredNow() {
    const st = S.state;
    if (!st || !st.isTimed || String(st.status || '') !== 'Playing') return false;
    const left = timedRemainingMs(Date.now());
    return left !== null && left <= 0;
  }

  function formatClock(seconds) {
    const total = Math.max(0, Math.round(Number(seconds) || 0));
    const mm = Math.floor(total / 60);
    const ss = total % 60;
    return String(mm).padStart(2, '0') + ':' + String(ss).padStart(2, '0');
  }

  function updateTimedHud(now) {
    if (!D.hudTimed) return;
    const st = S.state;
    const t = S.timed;
    const at = Number.isFinite(now) ? now : Date.now();
    if (!st || !st.isTimed || !t.active || String(st.status || '') !== 'Playing') {
      D.hudTimed.hidden = true;
      D.hudTimed.classList.remove('is-urgent', 'is-critical', 'is-expired');
      return;
    }
    const ms = timedRemainingMs(at);
    const leftMs = Math.max(0, ms == null ? 0 : ms);
    const leftSec = Math.ceil(leftMs / 1000);
    const totalMs = Math.max(1000, (t.limitMinutes || 1) * 60000);
    const pct = Math.max(0, Math.min(100, Math.round((leftMs / totalMs) * 100)));
    D.hudTimed.hidden = false;
    D.hudTimed.classList.toggle('is-urgent', leftSec <= 30);
    D.hudTimed.classList.toggle('is-critical', leftSec <= 10);
    D.hudTimed.classList.toggle('is-expired', leftSec <= 0);
    if (D.hudTimedLimit) D.hudTimedLimit.textContent = t.limitMinutes > 0 ? ('限时 ' + t.limitMinutes + ' 分钟') : '限时挑战';
    if (D.hudTimedLabel) D.hudTimedLabel.textContent = leftSec > 0 ? '剩余' : '时间到';
    if (D.hudTimedValue) D.hudTimedValue.textContent = formatClock(leftSec);
    if (D.hudTimedFill) D.hudTimedFill.style.width = pct + '%';
    if (D.hudTimedNote) D.hudTimedNote.textContent = leftSec <= 0 ? '时间到 · 正在结算本班次…' : '超时后未完成订单不计件';
    D.hudTimed.setAttribute('aria-label', (t.limitMinutes > 0 ? '限时 ' + t.limitMinutes + ' 分钟，' : '限时挑战，') + (leftSec > 0 ? '剩余 ' + leftSec + ' 秒' : '时间到，正在结算'));
  }

  function handleTimedExpiry() {
    const st = S.state;
    const t = S.timed;
    if (!t.active || !st || !st.isTimed || String(st.status || '') !== 'Playing' || t.expiryRequested) return;
    const now = Date.now();
    /* 到点立即收起数字九宫格，避免超时后继续输入 / 提交 */
    if (S.numeric && S.numeric.key) {
      S.numeric.dismissed = true;
      setNumericModalOpen(false);
    }
    t.expiryRequested = true;
    if (S.view === 'job') {
      showHint('限时时间到，正在结算本班次…', 'warn', 2600, 'timed-up');
      playSound('click');
    }
    updateTimedHud(now);
    t.settleSeq += 1;
    requestTimedSettlement(0, t.settleSeq);
  }

  /* 倒计时归零后主动向后端拉一次 state：后端惰性结算为 Finished（timedOut），拿到后 applyState 切到结算页。 */
  function requestTimedSettlement(attempt, seq) {
    const t = S.timed;
    const sid = S.sessionId;
    const key = S.key;
    const epoch = S.epoch;
    if (!t.active || !t.expiryRequested || t.settleSeq !== seq) return;
    const st = S.state;
    if (!S.workspaceActive || !sid || !key || S.epoch !== epoch || S.sessionId !== sid || !st || !st.isTimed || String(st.status || '') !== 'Playing') return;
    if (attempt > 24) {
      if (S.epoch === epoch && S.sessionId === sid && S.state === st && String(st.status || '') === 'Playing') {
        showHint('结算同步较慢，请稍候或刷新页面…', 'warn', 3000, 'timed-slow');
        t.expiryRequested = false; /* 允许下一拍再试 */
      }
      return;
    }
    const retry = (delay) => {
      if (S.epoch !== epoch || S.sessionId !== sid || t.settleSeq !== seq) return;
      setTimeout(() => requestTimedSettlement(attempt + 1, seq), delay);
    };
    fetchWithTimeout(API + '/sessions/' + encodeURIComponent(sid) + '/state?k=' + encodeURIComponent(key) + '&_t=' + Date.now(), {
      method: 'GET',
      headers: { 'Accept': 'application/json' },
      cache: 'no-store',
    }, 6000).then((res) => {
      if (!res || !res.ok) throw new Error('state http ' + (res ? res.status : 'none'));
      return res.json();
    }).then((body) => {
      if (S.epoch !== epoch || S.sessionId !== sid || t.settleSeq !== seq) return;
      const next = body && (body.state || body.State || (body.data && body.data.state));
      if (next && typeof next === 'object') applyState(next, {});
      const cur = S.state;
      if (cur && cur.isTimed && String(cur.status || '') === 'Playing' && S.epoch === epoch && S.sessionId === sid && t.settleSeq === seq) {
        retry(650);
      }
    }).catch(() => {
      retry(900);
    });
  }

  function maybeExpireTimed(now) {
    if (S.view !== 'job' || !isTimedExpiredNow()) return;
    if (!S.timed.expiryRequested) handleTimedExpiry();
  }

  function updateClock() {
    const now = Date.now();
    let elapsed = 0;
    const st = S.state;
    if (st) {
      elapsed = Number(st.elapsedSeconds) || 0;
      if (st.status === 'Playing' && S.lastSyncAt > 0) {
        elapsed += Math.max(0, Math.floor((now - S.lastSyncAt) / 1000));
      } else if (st.status === 'Finished') {
        const total = Number(st.durationSeconds) || 0;
        if (total > 0) elapsed = total;
      }
      if (st.status === 'Playing' && st.finishedAtUtc && st.connectedAtUtc) {
        const a = Date.parse(st.connectedAtUtc);
        const b = Date.parse(st.finishedAtUtc);
        if (Number.isFinite(a) && Number.isFinite(b) && b > a) elapsed = Math.max(0, Math.round((Math.min(now, b) - a) / 1000));
      }
    }
    if (D.hudTime) D.hudTime.textContent = formatDuration(elapsed);
    if (D.finishTime) D.finishTime.textContent = formatDuration(elapsed);
    updateTimedHud(now);
    maybeExpireTimed(now);
  }

  /* ------------------------------ 连接阶段 ------------------------------ */
  function updateConnectCamUI() {
    // 兼容占位：实际由 updateCamUI 统一处理
  }

  function setConnectError(tone, text) {
    if (!D.connectError) return;
    if (!text) {
      D.connectError.hidden = true;
      D.connectError.dataset.tone = 'error';
      D.connectErrorText.textContent = '';
      return;
    }
    D.connectError.hidden = false;
    D.connectError.dataset.tone = tone === 'info' ? 'info' : 'error';
    D.connectErrorIcon.className = 'bi ' + (tone === 'info' ? 'bi-info-circle' : 'bi-exclamation-triangle-fill');
    D.connectErrorText.textContent = sanitizeText(text);
  }

  function switchTab(tab) {
    S.tab = tab === 'room' ? 'room' : 'link';
    const isLink = S.tab === 'link';
    if (D.tabLink) {
      D.tabLink.classList.toggle('is-active', isLink);
      D.tabLink.setAttribute('aria-selected', isLink ? 'true' : 'false');
      D.tabLink.tabIndex = isLink ? 0 : -1;
    }
    if (D.tabRoom) {
      D.tabRoom.classList.toggle('is-active', !isLink);
      D.tabRoom.setAttribute('aria-selected', !isLink ? 'true' : 'false');
      D.tabRoom.tabIndex = isLink ? -1 : 0;
    }
    if (D.paneLink) D.paneLink.hidden = !isLink;
    if (D.paneRoom) D.paneRoom.hidden = isLink;
  }

  function saveSession() {
    if (!S.sessionId || !S.key || !S.roomCode) return;
    try {
      sessionStorage.setItem(SESSION_STORE, JSON.stringify({
        sessionId: S.sessionId, roomCode: S.roomCode, key: S.key, savedAt: Date.now(),
      }));
    } catch (e) { /* ignore */ }
  }

  function restoreSession() {
    try {
      const raw = sessionStorage.getItem(SESSION_STORE);
      if (!raw) return null;
      const obj = JSON.parse(raw);
      if (!obj || typeof obj !== 'object') return null;
      const roomCode = String(obj.roomCode || '').trim().toUpperCase();
      const key = String(obj.key || '').trim();
      if (!roomCode || !key) return null;
      return { sessionId: String(obj.sessionId || ''), roomCode, key };
    } catch (e) {
      return null;
    }
  }

  function clearSavedSession() {
    try { sessionStorage.removeItem(SESSION_STORE); } catch (e) { /* ignore */ }
  }

  function parseConnectInput(input) {
    let raw = String(input == null ? '' : input).trim();
    if (!raw) return null;
    // 兼容从分享文本中直接粘贴（取第一个 http(s) 链接）
    if (!/^https?:\/\//i.test(raw)) {
      const m = raw.match(/https?:\/\/[^\s"'<>]+/i);
      if (m) raw = m[0];
    }
    try {
      const url = new URL(raw, window.location.origin);
      const roomMatch = url.pathname.match(/\/PackSort\/Scan\/([^/?#]+)/i);
      const key = url.searchParams.get('k') || url.searchParams.get('key') || '';
      if (!roomMatch) return null;
      let room = '';
      try { room = decodeURIComponent(roomMatch[1]); } catch (e) { room = roomMatch[1]; }
      room = String(room || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
      if (!room || !/^[A-Z0-9]{3,16}$/.test(room)) return null;
      if (!key || !/^[A-Za-z0-9_-]{6,128}$/.test(key)) return null;
      return { roomCode: room, key };
    } catch (e) {
      return null;
    }
  }

  function joinFailureInfo(res, body) {
    if (!res) {
      return { tone: 'error', focus: 'room', text: '无法连接显示端服务，请确认设备与显示端处于同一网络后重试；也可以重新扫描显示端的连接二维码。' };
    }
    const status = res.status;
    const msg = sanitizeText(body && body.message ? String(body.message) : '');
    if (status === 404) {
      return { tone: 'error', focus: 'room', text: '连接失败：' + (msg || '房间码或设备密钥不正确，或显示端已结束本局。') + ' 请核对后重试，或重新扫描显示端的连接二维码。' };
    }
    return { tone: 'error', focus: 'room', text: '连接失败：显示端返回异常（HTTP ' + status + '）' + (msg ? '：' + msg : '') + '。请稍后重试，或重新扫描显示端的连接二维码。' };
  }

  function showJoinOverlay(visible, kind, title, sub) {
    if (!D.joinOverlay) return;
    if (!visible) { D.joinOverlay.hidden = true; return; }
    D.joinOverlay.hidden = false;
    const k = kind === 'success' ? 'success' : 'connecting';
    D.joinOverlay.dataset.state = k;
    if (D.joinSpinner) D.joinSpinner.hidden = k === 'success';
    if (D.joinCheck) D.joinCheck.hidden = k !== 'success';
    if (title != null) D.joinOverlayTitle.textContent = title;
    if (sub != null) D.joinOverlaySub.textContent = sub;
  }

  function animateJoinBar(targetPct, ms) {
    if (!D.joinBarFill) return;
    D.joinBarFill.style.transition = 'none';
    D.joinBarFill.style.width = '8%';
    void D.joinBarFill.offsetWidth;
    D.joinBarFill.style.transition = 'width ' + (ms || 420) + 'ms cubic-bezier(.2,.7,.2,1)';
    D.joinBarFill.style.width = targetPct + '%';
  }

  async function joinTarget(target, source) {
    const roomCode = String(target.roomCode || '').trim().toUpperCase();
    const key = String(target.key || '').trim();
    if (!roomCode || !key) return;

    const token = ++S.joinToken;
    S.epoch += 1;
    S.joining = true;
    S.joinBusy = true;
    S.joinSource = source || 'manual';
    S.workspaceActive = false;
    S.pending = null;
    S.sending = false;
    S.inFlight = false;
    S.sessionId = '';
    S.key = key;
    S.roomCode = roomCode;
    S.lastRev = -1;
    S.lastSeenSeq = 0;
    S.state = null;
    S.lastPollAt = 0;
    S.pollLastOkAt = 0;
    S.pollStopped = false;
    S.pollFailures = 0;
    S.orderSig = '';
    S.stageSig = '';
    S.legendSig = '';
    S.activeOrderId = null;
    S.completingOrderId = null;
    S.jobCamAutoTried = false;
    S.camPermissionDenied = false;
    S.recentRawAt.clear();
    S.hintSeen.clear();
    stopPolling();
    stopHub();
    resetViews();
    setConnectError('', '');
    setBusyUI();
    refreshConnUI();
    showJoinOverlay(true, 'connecting', '正在连接显示端…', '正在校验房间与设备密钥');
    animateJoinBar(78, 520);

    let res = null;
    let body = null;
    try {
      res = await fetchWithTimeout(API + '/scan/join', {
        method: 'POST', headers: JSON_HEADERS, body: JSON.stringify({ roomCode, key }),
      }, 7500);
      body = await safeJson(res);
    } catch (e) {
      res = null;
      body = null;
    }
    if (token !== S.joinToken) return;

    if (!res || !res.ok || !body || body.ok !== true || !body.state || !body.state.id) {
      const fail = joinFailureInfo(res, body);
      S.joining = false;
      S.joinBusy = false;
      showJoinOverlay(false);
      setBusyUI();
      refreshConnUI();
      if (source === 'restore') clearSavedSession();
      setView('connect');
      switchTab('room');
      D.roomInput.value = roomCode;
      D.keyInput.value = key;
      setConnectError(fail.tone, fail.text);
      const focusEl = fail.focus === 'key' ? D.keyInput : D.roomInput;
      try { focusEl.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
      return;
    }

    const st = body.state;
    S.sessionId = String(st.id);
    S.roomCode = String(st.roomCode || roomCode || '').trim().toUpperCase();
    S.key = key;
    S.joining = false;
    S.joinBusy = false;
    S.workspaceActive = true;
    S.lastRev = -1;
    S.lastSeenSeq = 0;
    S.state = null;
    S.pollStopped = false;
    S.pollFailures = 0;
    S.orderSig = '';
    S.stageSig = '';
    S.legendSig = '';
    S.activeOrderId = null;
    S.completingOrderId = null;
    S.jobCamAutoTried = false;
    S.camPermissionDenied = false;
    /* R5：只有进行中的对局才写入自动恢复缓存；已结算/已放弃的会话不再保存，
       避免下次打开扫码端又被带回上一局。 */
    if (st.status === 'Playing' || st.status === 'Lobby') saveSession();
    else clearSavedSession();
    try {
      const path = st.scanPath || (BASE + '/Scan/' + encodeURIComponent(S.roomCode) + '?k=' + encodeURIComponent(S.key));
      const url = new URL(path, window.location.origin);
      url.searchParams.set('k', S.key);
      window.history.replaceState(null, '', url.pathname + url.search);
    } catch (e) { /* ignore */ }
    setConnectError('', '');
    showJoinOverlay(true, 'success', '已连接显示端', '连接成功，正在进入包装工位');
    animateJoinBar(100, 240);
    playSound('connect');
    await sleep(prefersReducedMotion() ? 100 : 600);
    if (token !== S.joinToken) return;
    showJoinOverlay(false);
    stopCamera(connectCam);
    S.lastSyncAt = Date.now();
    S.pollLastOkAt = Date.now();
    S.nextPollAt = Date.now() + 1000;
    try { applyState(st, { initial: true }); } catch (e) { /* ignore */ }
    startPolling();
    connectHub();
    setBusyUI();
    refreshConnUI();
  }

  function handleManualConnect() {
    if (S.joinBusy || S.joining) return;
    setConnectError('', '');
    let target = null;
    if (S.tab === 'link') {
      const raw = String(D.linkInput.value || '').trim();
      if (!raw) {
        setConnectError('error', '请粘贴显示端分享的连接链接，或切换到「房间码 + 密钥」手动填写。');
        try { D.linkInput.focus(); } catch (e) { /* ignore */ }
        return;
      }
      const parsed = parseConnectInput(raw);
      if (!parsed) {
        setConnectError('error', '无法识别这个链接。请确认复制的是显示端「扫码端连接」的完整链接，或改用房间码与设备密钥。');
        try { D.linkInput.focus(); } catch (e) { /* ignore */ }
        return;
      }
      target = parsed;
    } else {
      const room = String(D.roomInput.value || '').trim().toUpperCase();
      const key = String(D.keyInput.value || '').trim();
      if (!room && !key) {
        setConnectError('error', '请输入房间码与设备密钥，或改用「粘贴连接链接」。');
        try { D.roomInput.focus(); } catch (e) { /* ignore */ }
        return;
      }
      if (!room) {
        setConnectError('error', '请填写房间码（显示端顶部展示的房间码）。');
        try { D.roomInput.focus(); } catch (e) { /* ignore */ }
        return;
      }
      if (!key) {
        setConnectError('error', '请填写设备密钥（显示端连接面板里可复制完整密钥）。');
        try { D.keyInput.focus(); } catch (e) { /* ignore */ }
        return;
      }
      if (!/^[A-Z0-9]{3,16}$/.test(room)) {
        setConnectError('error', '房间码格式看起来不正确，请核对显示端顶部的房间码。');
        try { D.roomInput.focus(); } catch (e) { /* ignore */ }
        return;
      }
      if (!/^[A-Za-z0-9_-]{6,128}$/.test(key)) {
        setConnectError('error', '设备密钥格式看起来不正确，请从显示端连接面板重新复制完整密钥。');
        try { D.keyInput.focus(); } catch (e) { /* ignore */ }
        return;
      }
      target = { roomCode: room, key };
    }
    D.roomInput.value = target.roomCode;
    D.keyInput.value = target.key;
    D.linkInput.value = '';
    switchTab('room');
    joinTarget(target, 'manual');
  }

  async function handleConnectScan(text) {
    if (S.joinBusy || S.joining || S.view !== 'connect') return;
    const raw = String(text == null ? '' : text).trim();
    if (!raw) return;
    const parsed = parseConnectInput(raw);
    if (!parsed || !parsed.roomCode || !parsed.key) {
      playSound('scan_error');
      vibrate([30, 40, 30]);
      setConnectError('error', '无法识别这个二维码。请对准显示端的「扫码端连接」二维码重试，或使用下方手动输入。');
      showHint('未识别到有效的连接二维码，请重试', 'warn', 2200, 'qr-bad');
      return;
    }
    stopCamera(connectCam);
    playSound('scan_ok');
    D.roomInput.value = parsed.roomCode;
    D.keyInput.value = parsed.key;
    switchTab('room');
    joinTarget(parsed, 'qr');
  }

  function resetToConnect(message) {
    S.joinToken += 1;
    S.workspaceActive = false;
    S.joining = false;
    S.joinBusy = false;
    S.pending = null;
    S.sending = false;
    S.inFlight = false;
    S.sessionId = '';
    S.roomCode = '';
    S.key = '';
    S.state = null;
    S.lastRev = -1;
    S.lastSeenSeq = 0;
    S.lastPollAt = 0;
    S.pollLastOkAt = 0;
    S.pollStopped = false;
    S.jobCamAutoTried = false;
    S.camPermissionDenied = false;
    S.activeOrderId = null;
    S.completingOrderId = null;
    stopPolling();
    stopHub();
    clearSavedSession();
    resetViews();
    /* R5：重连入口回到规范的 /PackSort/Scan，不再残留上一局的房间路径与房间码/密钥输入。 */
    try { window.history.replaceState(null, '', BASE + '/Scan'); } catch (e) { /* ignore */ }
    if (D.linkInput) D.linkInput.value = '';
    if (D.roomInput) D.roomInput.value = '';
    if (D.keyInput) D.keyInput.value = '';
    setBusyUI();
    refreshConnUI();
    switchTab('link');
    setConnectError('', '');
    if (message) setConnectError('info', message);
    try { D.linkInput.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
  }

  function resetViews() {
    stopCamera(connectCam);
    stopCamera(jobCam);
    hideCompleteOverlay();
    hideFeedback();
    hideHint();
    resetTimedState();
    if (D.orderCard) {
      D.orderCard.dataset.orderId = '';
      D.orderCard.innerHTML = '';
      D.orderCard.classList.remove('is-swap');
    }
    if (D.stageSteps) D.stageSteps.innerHTML = '';
    if (D.stagePanel) {
      D.stagePanel.dataset.stage = '';
      D.stagePanel.classList.remove('is-stage-new');
    }
    resetNumericState();
    if (D.finishConfetti) D.finishConfetti.innerHTML = '';
    if (D.manualInput) D.manualInput.value = '';
    if (D.numericCard) D.numericCard.hidden = true;
    if (D.hudDiff) { D.hudDiff.hidden = true; D.hudDiff.removeAttribute('title'); D.hudDiff.removeAttribute('aria-label'); D.hudDiff.removeAttribute('data-difficulty'); }
    if (D.legendCard) D.legendCard.open = false;
    if (D.legendSpecs) D.legendSpecs.innerHTML = '';
    if (D.legendLabels) D.legendLabels.innerHTML = '';
    S.legendSig = '';
    S.orderSig = '';
    S.stageSig = '';
    if (D.hudCompleted) D.hudCompleted.textContent = '0';
    if (D.hudTotal) D.hudTotal.textContent = '0';
    if (D.hudNet) { D.hudNet.textContent = '¥0.00'; D.hudNet.classList.remove('is-neg'); }
    if (D.hudDeduct) { D.hudDeduct.textContent = '¥0.00'; D.hudDeduct.classList.remove('is-neg'); }
    if (D.hudBar) D.hudBar.style.width = '0%';
    if (D.hudRoom) D.hudRoom.textContent = '——';
    if (D.hudProgress) D.hudProgress.setAttribute('aria-valuenow', '0');
    clearEventToasts();
    S.incident = null;
    S.incidentSig = '';
    S.incidentHistorySig = '';
    if (D.incidentCard) D.incidentCard.hidden = true;
    if (D.incidentHistory) D.incidentHistory.hidden = true;
    if (D.incidentHistoryList) D.incidentHistoryList.innerHTML = '';
    if (D.aiStrip) D.aiStrip.hidden = true;
    if (D.manualModeChip) {
      D.manualModeChip.hidden = true;
      D.manualModeChip.classList.remove('is-goods');
      D.manualModeChip.innerHTML = '<i class="bi bi-printer" aria-hidden="true"></i> 实物物料 · 纸质订单';
    }
    if (D.manualInput) D.manualInput.placeholder = '输入条码 / 备用';
    if (D.manualHintText) D.manualHintText.textContent = '摄像头未开启、反光或识别失败时，把条码内容输入或扫入这里后回车即可。外接扫码枪可直接在本框内扫码。';
    document.body.classList.remove('is-physical');
    document.body.classList.remove('is-goods');
    if (D.finishEvents) D.finishEvents.hidden = true;
    if (D.finishIncidents) D.finishIncidents.innerHTML = '';
    if (D.finishEventSummary) D.finishEventSummary.textContent = '';
    if (D.miniConfetti) D.miniConfetti.innerHTML = '';
    jobCam.attempted = false;
    jobCam.notifiedOn = false;
    jobCam.failed = false;
    jobCam.failedReason = '';
    jobCam.running = false;
    jobCam.starting = false;
    connectCam.failed = false;
    connectCam.failedReason = '';
    connectCam.running = false;
    connectCam.starting = false;
    updateCamUI(connectCam);
    updateCamUI(jobCam);
    setView('connect');
  }

  /* ------------------------------ 摄像头 + ZXing ------------------------------ */
  function makeCamera(video, viewName) {
    const cam = {
      video,
      viewName,
      stream: null,
      running: false,
      starting: false,
      failed: false,
      error: null,
      failedReason: '',
      switching: false,
      attempted: false,
      notifiedOn: false,
      deviceId: null,
      videoInputs: [],
      startToken: 0,
      reader: null,
      hints: null,
      canvas: null,
      ctx: null,
      loop: null,
      decoding: false,
      lastDecodeAt: 0,
      lockedRaw: null,
      lockedAt: 0,
      zxingWarned: false,
      onChange: null,
    };
    if (video) {
      video.muted = true;
      video.playsInline = true;
      try {
        video.setAttribute('muted', '');
        video.setAttribute('playsinline', '');
        video.setAttribute('webkit-playsinline', '');
      } catch (e) { /* ignore */ }
    }
    return cam;
  }

  function activeCam() {
    if (S.view === 'job') return jobCam;
    if (S.view === 'connect') return connectCam;
    return null;
  }

  function camNodes(cam) {
    if (cam === jobCam) {
      return {
        live: D.jobCamLive, state: D.jobCamState, vf: D.jobViewfinder, overlay: D.jobCamOverlay,
        sw: D.jobCamSwitch, stop: D.jobCamStop,
      };
    }
    return {
      live: D.connectCamLive, state: D.connectCamState, vf: D.connectViewfinder, overlay: D.connectCamOverlay,
      sw: D.connectCamSwitch, stop: D.connectCamStop,
    };
  }

  function camTexts(cam, phase) {
    const isJob = cam === jobCam;
    if (isJob) {
      if (phase === 'starting') return { title: '正在开启摄像头…', sub: '首次使用请在浏览器弹窗中允许摄像头权限。' };
      if (phase === 'idle') return { title: '开启摄像头扫码', sub: '开启摄像头后，将条码放入取景框；也可以直接使用下方手动输入。' };
      return { title: '摄像头未授权或不可用', sub: '可在浏览器地址栏或站点设置中允许摄像头权限后重试；也可以直接使用下方手动输入继续作业。' };
    }
    if (phase === 'starting') return { title: '正在开启摄像头…', sub: '首次使用请在浏览器弹窗中允许摄像头权限。' };
    if (phase === 'idle') return { title: '扫描连接二维码', sub: '将显示端的「扫码端连接」二维码放入取景框，即可自动连接。' };
    return { title: '摄像头未授权或不可用', sub: '可在浏览器地址栏或站点设置中允许摄像头权限后重试；也可以直接粘贴连接链接或输入房间码与密钥。' };
  }

  function updateCamUI(cam) {
    if (!cam) return;
    const n = camNodes(cam);
    const isJob = cam === jobCam;
    let state = 'off';
    if (cam.starting) state = 'starting';
    else if (cam.running) state = 'on';
    else if (cam.failed) state = 'error';
    if (n.vf) n.vf.dataset.state = state;
    if (n.live) n.live.classList.toggle('is-on', state === 'on');
    if (n.state) {
      n.state.dataset.on = state === 'on' ? 'true' : 'false';
      n.state.textContent = state === 'on'
        ? (isJob ? '实时取景 · 对准条码' : '实时取景 · 对准二维码')
        : state === 'starting' ? '正在开启摄像头…'
          : state === 'error' ? '摄像头不可用'
            : '摄像头未开启';
    }
    if (n.overlay) {
      const startBtn = n.overlay.querySelector('[data-cam-start]');
      const titleEl = n.overlay.querySelector('[data-role="title"]');
      const subEl = n.overlay.querySelector('[data-role="sub"]');
      if (state === 'on') {
        n.overlay.hidden = true;
        n.overlay.dataset.state = 'on';
      } else if (state === 'starting') {
        n.overlay.hidden = false;
        n.overlay.dataset.state = 'starting';
        if (startBtn) startBtn.hidden = true;
        const t = camTexts(cam, 'starting');
        if (titleEl) titleEl.textContent = t.title;
        if (subEl) subEl.textContent = t.sub;
      } else if (state === 'error') {
        n.overlay.hidden = false;
        n.overlay.dataset.state = 'error';
        if (startBtn) {
          startBtn.hidden = false;
          startBtn.innerHTML = '<i class="bi bi-arrow-clockwise" aria-hidden="true"></i> 重新尝试摄像头';
        }
        const reason = cam.failedReason;
        let title = '无法开启摄像头';
        let sub = camTexts(cam, 'error').sub;
        if (reason === 'denied') title = '摄像头未授权';
        else if (reason === 'none') title = '未检测到摄像头';
        else if (reason === 'busy') title = '摄像头被占用';
        else if (reason === 'unsupported') {
          title = '当前环境不支持摄像头';
          sub = isJob ? '请使用下方手动输入条码继续作业。' : '请使用下方连接链接或房间码 + 设备密钥手动连接。';
        }
        if (titleEl) titleEl.textContent = title;
        if (subEl) subEl.textContent = sub;
      } else {
        n.overlay.hidden = false;
        n.overlay.dataset.state = 'idle';
        if (startBtn) {
          startBtn.hidden = false;
          startBtn.innerHTML = isJob
            ? '<i class="bi bi-camera-video" aria-hidden="true"></i> 开启摄像头'
            : '<i class="bi bi-camera-video" aria-hidden="true"></i> 开启摄像头扫码';
        }
        const t = camTexts(cam, 'idle');
        if (titleEl) titleEl.textContent = t.title;
        if (subEl) subEl.textContent = t.sub;
      }
    }
    const canCtl = (state === 'on' || state === 'starting') && !cam.starting && !cam.switching;
    if (n.sw) n.sw.disabled = !canCtl;
    if (n.stop) n.stop.disabled = !canCtl;
    if (cam.video) cam.video.classList.toggle('is-mirror', false);
    if (cam.running) startDecodeLoop(cam);
    else stopDecodeLoop(cam);
  }

  function stopStream(stream) {
    if (!stream) return;
    try {
      const tracks = typeof stream.getTracks === 'function' ? stream.getTracks() : [];
      for (const t of tracks) { try { t.stop(); } catch (e) { /* ignore */ } }
    } catch (e) { /* ignore */ }
  }

  async function requestStream(desiredId) {
    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
      const err = new Error('Unsupported');
      err.name = 'NotSupportedError';
      throw err;
    }
    const attempts = [];
    if (desiredId) {
      attempts.push({ video: { deviceId: { exact: desiredId }, width: { ideal: 1280 }, height: { ideal: 720 } } });
      attempts.push({ video: { deviceId: { ideal: desiredId }, width: { ideal: 1280 }, height: { ideal: 720 } } });
    }
    attempts.push({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } } });
    attempts.push({ video: { facingMode: 'environment' } });
    attempts.push({ video: true });
    let lastErr = null;
    for (const c of attempts) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: c.video });
        if (stream) return stream;
      } catch (err) {
        lastErr = err || lastErr;
        const name = err && err.name ? err.name : '';
        if (name === 'NotAllowedError' || name === 'SecurityError' || name === 'NotReadableError' || name === 'NotSupportedError') break;
      }
    }
    throw lastErr || new Error('Camera unavailable');
  }

  async function startCamera(cam) {
    if (!cam) return;
    if (cam.running || cam.starting) return;
    if (S.view !== cam.viewName) return;
    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
      cam.failed = true;
      cam.failedReason = 'unsupported';
      cam.error = 'NotSupportedError';
      if (cam.onChange) cam.onChange();
      if (cam === jobCam) showHint('当前环境不支持摄像头，请使用手动输入条码继续作业', 'warn', 2600, 'cam-unsupported');
      return;
    }
    if (S.pendingSound && S.audioUnlocked) {
      const p = S.pendingSound;
      S.pendingSound = null;
      if (!S.muted) playSoundNow(p);
    }
    cam.starting = true;
    cam.startToken += 1;
    const token = cam.startToken;
    cam.failed = false;
    cam.failedReason = '';
    cam.error = null;
    if (cam === jobCam) cam.attempted = true;
    if (cam.onChange) cam.onChange();
    let stream = null;
    try {
      stream = await requestStream(cam.deviceId);
    } catch (err) {
      if (cam.startToken !== token) return;
      cam.starting = false;
      cam.failed = true;
      cam.error = err && err.name ? err.name : 'Error';
      const nm = err && err.name ? err.name : '';
      cam.failedReason = (nm === 'NotAllowedError' || nm === 'SecurityError') ? 'denied'
        : (nm === 'NotFoundError' || nm === 'OverconstrainedError' || nm === 'DevicesNotFoundError') ? 'none'
          : nm === 'NotReadableError' || nm === 'TrackStartError' ? 'busy'
            : nm === 'NotSupportedError' ? 'unsupported' : 'failed';
      if (cam === jobCam && cam.failedReason === 'denied') S.camPermissionDenied = true;
      if (cam.onChange) cam.onChange();
      if (cam === jobCam) {
        const hint = cam.failedReason === 'denied'
          ? '摄像头未授权，已启用手动输入模式；也可以点击取景框重新授权'
          : cam.failedReason === 'none' ? '未检测到摄像头，请使用下方手动输入继续作业'
            : cam.failedReason === 'busy' ? '摄像头被其他程序占用，请使用下方手动输入继续作业'
              : '摄像头不可用，请使用下方手动输入继续作业';
        showHint(hint, 'warn', 3000, 'cam-fail');
        maybeAutoStartJobCamera();
      }
      return;
    }
    if (cam.startToken !== token || S.view !== cam.viewName) {
      stopStream(stream);
      return;
    }
    cam.starting = false;
    cam.stream = stream || null;
    if (cam.video) {
      if (cam.video.srcObject !== stream) {
        try { cam.video.srcObject = stream; } catch (e) { /* ignore */ }
      }
      try {
        if (typeof cam.video.play === 'function') {
          const pr = cam.video.play();
          if (pr && typeof pr.catch === 'function') pr.catch(() => { /* autoplay may need gesture; stream still decodes */ });
        }
      } catch (e) { /* ignore */ }
    }
    if (stream) {
      cam.running = true;
      cam.failed = false;
      cam.failedReason = '';
      cam.error = null;
      S.camPermissionDenied = false;
      if (cam === jobCam && !cam.notifiedOn) {
        cam.notifiedOn = true;
        showHint('摄像头已就绪，对准条码即可识别', 'info', 2000, 'cam-ready');
      }
    } else {
      cam.running = false;
      cam.failed = true;
      cam.failedReason = 'failed';
    }
    if (cam.onChange) cam.onChange();
  }

  function stopCamera(cam) {
    if (!cam) return;
    cam.startToken += 1;
    cam.running = false;
    cam.starting = false;
    cam.switching = false;
    cam.lockedRaw = null;
    cam.lockedAt = 0;
    stopDecodeLoop(cam);
    const stream = cam.stream;
    cam.stream = null;
    stopStream(stream);
    if (cam.video) {
      try { cam.video.pause(); } catch (e) { /* ignore */ }
      try { cam.video.srcObject = null; } catch (e) { /* ignore */ }
    }
    if (cam.onChange) cam.onChange();
  }

  function userStartCamera(cam) {
    if (!cam) return;
    if (S.pendingSound && S.audioUnlocked) {
      const p = S.pendingSound;
      S.pendingSound = null;
      if (!S.muted) playSoundNow(p);
    }
    if (cam === jobCam) S.camPermissionDenied = false;
    startCamera(cam);
  }

  async function switchCamera(cam) {
    if (!cam || cam.starting || cam.switching) return;
    cam.switching = true;
    if (cam.onChange) cam.onChange();
    let inputs = [];
    try {
      if (navigator.mediaDevices && typeof navigator.mediaDevices.enumerateDevices === 'function') {
        const devices = await navigator.mediaDevices.enumerateDevices();
        inputs = devices.filter((d) => d && d.kind === 'videoinput' && d.deviceId);
      }
    } catch (e) { inputs = []; }
    cam.videoInputs = inputs;
    if (inputs.length > 1) {
      let curId = cam.deviceId || '';
      if (!curId && cam.stream) {
        try {
          const t = cam.stream.getVideoTracks()[0];
          const st = t && typeof t.getSettings === 'function' ? t.getSettings() : null;
          if (st && st.deviceId) curId = st.deviceId;
        } catch (e) { /* ignore */ }
      }
      let idx = inputs.findIndex((d) => d.deviceId === curId);
      if (idx < 0) idx = 0;
      const next = inputs[(idx + 1) % inputs.length];
      const wasRunning = cam.running;
      cam.switching = false;
      stopCamera(cam);
      cam.deviceId = next.deviceId || null;
      if (wasRunning || cam === connectCam) startCamera(cam);
      else if (cam.onChange) cam.onChange();
      return;
    }
    cam.switching = false;
    if (cam.onChange) cam.onChange();
    const canEnumerate = !!(navigator.mediaDevices && typeof navigator.mediaDevices.enumerateDevices === 'function');
    showHint(canEnumerate ? '未检测到其他可切换的摄像头，当前镜头可继续使用' : '当前环境不支持切换摄像头，可继续使用当前镜头', 'info', 2200, 'cam-switch');
  }

  function maybeAutoStartJobCamera() {
    if (S.view !== 'job') return;
    if (S.jobCamAutoTried) return;
    if (S.camPermissionDenied) return;
    if (!S.state || S.state.status !== 'Playing') return;
    if (!D.orderCard || !D.orderCard.dataset.orderId) return;
    S.jobCamAutoTried = true;
    startCamera(jobCam);
  }

  function getZxing() {
    return (window.ZXing && typeof window.ZXing.MultiFormatReader === 'function') ? window.ZXing : null;
  }

  function ensureReader(cam) {
    const ZX = getZxing();
    if (!ZX) return false;
    if (cam.reader && cam.ctx) return true;
    try {
      const hints = new Map();
      try {
        if (ZX.DecodeHintType && ZX.BarcodeFormat) {
          hints.set(ZX.DecodeHintType.POSSIBLE_FORMATS, [ZX.BarcodeFormat.CODE_128, ZX.BarcodeFormat.QR_CODE]);
          hints.set(ZX.DecodeHintType.TRY_HARDER, true);
        }
      } catch (e) { /* hints optional */ }
      cam.reader = new ZX.MultiFormatReader();
      cam.hints = hints;
      cam.canvas = document.createElement('canvas');
      cam.ctx = cam.canvas.getContext('2d', { willReadFrequently: true });
      if (!cam.ctx) { cam.reader = null; return false; }
    } catch (e) {
      cam.reader = null;
      cam.ctx = null;
      return false;
    }
    return true;
  }

  function startDecodeLoop(cam) {
    if (!cam || !cam.running || cam.loop) return;
    cam.loop = setInterval(() => { decodeTick(cam); }, DECODE_INTERVAL);
    decodeTick(cam);
  }

  function stopDecodeLoop(cam) {
    if (!cam) return;
    if (cam.loop) {
      clearInterval(cam.loop);
      cam.loop = null;
    }
  }

  function decodeTick(cam) {
    if (cam !== activeCam() || !cam.running || cam.decoding) return;
    const now = Date.now();
    if (now - (cam.lastDecodeAt || 0) < DECODE_INTERVAL - 20) return;
    const ZX = getZxing();
    if (!ZX) {
      if (!cam.zxingWarned) {
        cam.zxingWarned = true;
        showHint('扫码组件未能加载，请使用下方手动输入', 'warn', 2600, 'zxing-missing');
      }
      return;
    }
    ensureReader(cam);
    if (!cam.reader || !cam.ctx || !cam.video) return;
    const srcW = cam.video.videoWidth || 0;
    const srcH = cam.video.videoHeight || 0;
    if (!srcW || !srcH) return;
    cam.lastDecodeAt = now;
    cam.decoding = true;
    try {
      const maxW = 800;
      const minW = 640;
      const cw = Math.max(Math.min(maxW, srcW), Math.min(minW, srcW));
      const ch = Math.max(1, Math.round(cw * srcH / srcW));
      if (cam.canvas.width !== cw) cam.canvas.width = cw;
      if (cam.canvas.height !== ch) cam.canvas.height = ch;
      cam.ctx.setTransform(1, 0, 0, 1, 0, 0);
      cam.ctx.imageSmoothingEnabled = true;
      cam.ctx.drawImage(cam.video, 0, 0, cw, ch);
      const source = new ZX.HTMLCanvasElementLuminanceSource(cam.canvas);
      const binarizer = new ZX.HybridBinarizer(source);
      const bitmap = new ZX.BinaryBitmap(binarizer);
      let result = null;
      try {
        result = cam.reader.decode(bitmap, cam.hints || null);
      } catch (e) {
        result = null;
      }
      if (result) {
        let text = '';
        try { text = typeof result.getText === 'function' ? result.getText() : (result.text || ''); } catch (e) { text = ''; }
        text = String(text || '').trim();
        if (text) handleDecoded(cam, text);
      } else if (cam.lockedRaw && now - (cam.lockedAt || 0) > LOCK_GRACE_MS) {
        cam.lockedRaw = null;
      }
    } catch (e) {
      /* 解码失败静默继续 */
    } finally {
      cam.decoding = false;
    }
  }

  function handleDecoded(cam, raw) {
    if (cam !== activeCam() || !S.workspaceActive) {
      if (S.view === 'connect' && cam === connectCam) {
        // 连接阶段尚未建立会话，仍允许扫码连接
      } else {
        return;
      }
    }
    const now = Date.now();
    if (cam.lockedRaw === raw) {
      cam.lockedAt = now;
      return;
    }
    const lastAny = S.recentRawAt.get(raw) || 0;
    debugRecent(raw, now);
    cam.lockedRaw = raw;
    cam.lockedAt = now;
    if (now - lastAny < RECENT_SAME_RAW_MS) return;
    S.recentRawAt.set(raw, now);
    if (S.recentRawAt.size > 80) {
      for (const [k, t] of S.recentRawAt) { if (now - t > 20000) S.recentRawAt.delete(k); }
    }
    if (S.view === 'connect') {
      handleConnectScan(raw);
      return;
    }
    if (S.view !== 'job') return;
    if (!S.state || S.state.status !== 'Playing') return;
    routeCode(raw, 'camera');
  }

  function debugRecent(raw, now) {
    // 仅内部节流记录，不展示任何条码内容
    void raw;
    void now;
  }

  /* ------------------------------ 业务：状态合流与事件 ------------------------------ */
  function getActiveOrder(state) {
    if (!state || !Array.isArray(state.orders) || !state.activeOrderId) return null;
    return state.orders.find((o) => o && o.id === state.activeOrderId) || null;
  }

  function eventDefaultTitle(type) {
    return EVENT_DEFAULT_TITLES[type] || '操作提示';
  }

  function handleEvent(ev, safeState) {
    const type = String(ev.type || '').toLowerCase();
    const outcome = String(ev.outcome || 'info').toLowerCase();
    const title = sanitizeText(ev.title || '') || eventDefaultTitle(type);
    const msg = sanitizeText(ev.message || '');
    const amount = Number(ev.amount) || 0;

    try {
      const b = window.__packflow || (window.__packflow = { sounds: [], events: [], fbs: [], toasts: [], completes: [] });
      if (!Array.isArray(b.events)) b.events = [];
      b.events.push({ seq: Number(ev.seq) || 0, type, outcome, amount, kind: ev.kind || '', at: Date.now() });
      if (b.events.length > 120) b.events.splice(0, b.events.length - 120);
    } catch (e) { /* diagnostic hook only */ }

    /* AI 突发事件：独立事件 toast + 专用音效；必须在通用 error 分支之前拦截，
       event_fail 的 outcome 是 error，但它是“奖励作废”的柔和提示，不能按扣款/错扫样式处理。 */
    if (type === 'event_alert') {
      playSound('event_alert');
      showEventToast({
        tone: 'warn', icon: iconClass(ev.icon, 'bi-broadcast'), kicker: 'AI 事件提示 · 新事件触发',
        title, message: msg || '新的 AI 突发事件已下发，请留意事件卡要求。', duration: 3800,
      });
      return;
    }
    if (type === 'event_bonus') {
      playSound('event_bonus');
      flash('success');
      vibrate([12, 36, 16]);
      launchMiniConfetti();
      showEventToast({
        tone: 'bonus', icon: iconClass(ev.icon, 'bi-coin'), kicker: 'AI 事件奖励 · 已发放',
        title, amountText: amount > 0.004 ? '+¥' + money(amount) : '',
        message: msg || '突发事件奖励已计入本局收入。', duration: 4200,
      });
      return;
    }
    if (type === 'event_fail') {
      playSound('event_fail');
      vibrate(14);
      showEventToast({
        tone: 'fail', icon: iconClass(ev.icon, 'bi-hourglass-bottom'), kicker: 'AI 事件结果 · 未达成',
        title, message: msg || '本次突发事件未达成，不额外扣款，继续专注当前订单。', duration: 4200,
      });
      return;
    }

    if (type === 'connected') {
      playSound('connect');
      return;
    }
    if (type === 'abandoned') {
      playSound('click');
      return;
    }
    if (outcome === 'ignored') {
      playSound('click');
      showFeedback({ tone: 'warn', icon: 'bi-info-circle', title: title, message: msg || '当前操作无需处理，未产生扣款。', duration: 2600 });
      return;
    }
    if (outcome === 'forbidden') {
      // 无权限 / 非扫码端操作：不扣款，只做中性提醒，绝不按扣款样式播报
      playSound('click');
      showFeedback({ tone: 'warn', icon: 'bi-shield-exclamation', title: title, message: msg || '当前操作未生效，未产生扣款。', duration: 3000 });
      return;
    }
    if (outcome === 'error') {
      playSound(type === 'deducted' ? 'deduction' : 'scan_error');
      flash('error');
      shakeJob();
      vibrate([40, 40, 70]);
      const amountText = Math.abs(amount) > 0.004 ? `−¥${money(Math.abs(amount))}` : null;
      let shownTitle = title;
      if (type === 'deducted') {
        shownTitle = /扣款|扣除|扣分/.test(title) ? title : (amountText ? `扣款 ${amountText}` : '扣款提示');
      }
      showFeedback({
        tone: 'error', icon: 'bi-exclamation-triangle-fill', title: shownTitle,
        amount: amountText, message: msg || '本次操作未通过，请核对当前订单要求后重试。',
        duration: type === 'deducted' ? 6500 : 5200,
      });
      return;
    }
    switch (type) {
      case 'settled': {
        playSound('settlement');
        const signed = Math.abs(amount) > 0.004 ? (amount < 0 ? '−¥' : '+¥') + money(Math.abs(amount)) : null;
        showFeedback({ tone: 'success', icon: 'bi-trophy', title: title, amount: signed, message: msg || '全部订单已完成，正在生成结算报告。', duration: 4200 });
        break;
      }
      case 'order_completed': {
        playSound('order_complete');
        flash('success');
        vibrate(30);
        const st = safeState || S.state || {};
        const nextOrder = getActiveOrder(st);
        const completing = ev.orderId != null ? ev.orderId : (S.activeOrderId || null);
        S.completingOrderId = completing;
        const next = nextOrder && nextOrder.id !== completing ? `下一单已就绪 · ${nextOrder.name}` : '正在进入下一单…';
        showCompleteOverlay({ amount, name: msg || title || '包装完成，计件收入已入账', next });
        showFeedback({
          tone: 'success', icon: 'bi-check2-circle', title: title || '本单完成',
          amount: amount > 0.004 ? `+¥${money(amount)}` : null,
          message: msg || '本单已顺利入账，继续下一单。', duration: 3000,
        });
        break;
      }
      case 'order_ok':
      case 'spec_ok':
      case 'label_ok': {
        playSound(type === 'label_ok' ? 'label_ok' : 'scan_ok');
        flash('success');
        vibrate(22);
        const icon = type === 'order_ok' ? 'bi-clipboard-check' : type === 'spec_ok' ? 'bi-box-seam' : 'bi-tags';
        showFeedback({ tone: 'success', icon, title, message: msg || '已确认。', duration: 2800 });
        break;
      }
      default: {
        if (amount > 0.004) {
          playSound('order_complete');
          flash('success');
          showFeedback({ tone: 'success', icon: 'bi-check-lg', title, amount: `+¥${money(amount)}`, message: msg, duration: 3000 });
        } else {
          playSound('scan_ok');
          flash('success');
          showFeedback({ tone: 'success', icon: 'bi-check-lg', title, message: msg || '已确认。', duration: 2600 });
        }
      }
    }
  }

  /**
   * 按 seq 差量处理事件。首次应用（initial）只记录水位，不补播历史。
   */
  function processEvents(events, safeState, initial) {
    if (!Array.isArray(events) || events.length === 0) return;
    if (initial) {
      let mx = S.lastSeenSeq;
      for (const e of events) {
        const seq = Number(e && e.seq);
        if (Number.isFinite(seq) && seq > mx) mx = seq;
      }
      S.lastSeenSeq = mx;
      return;
    }
    const fresh = [];
    const seen = new Set();
    for (const e of events) {
      if (!e || typeof e !== 'object') continue;
      const seq = Number(e.seq);
      if (!Number.isFinite(seq)) continue;
      if (seq <= S.lastSeenSeq || seen.has(seq)) continue;
      seen.add(seq);
      fresh.push(e);
    }
    if (fresh.length === 0) return;
    fresh.sort((a, b) => Number(a.seq) - Number(b.seq));
    for (const e of fresh) {
      const seq = Number(e.seq);
      if (seq > S.lastSeenSeq) S.lastSeenSeq = seq;
      try { handleEvent(e, safeState); } catch (err) { /* 单个事件渲染失败不影响后续 */ }
      /* R4：新到达的 AI 事件交给 PS.voice 朗读（按 ev:<sessionId>:<seq> 跨标签去重，跟随音效开关）。
         首次进入 / 重连 / 刷新只在 initial 分支记录水位、不读旧事件；这里仅处理真正新到达的事件。 */
      try {
        if (window.PS && PS.voice && typeof PS.voice.speakEvent === 'function') {
          const sid = S.sessionId || (safeState && safeState.id != null ? String(safeState.id) : '');
          PS.voice.speakEvent(sid, e);
        }
      } catch (err) { /* 语音失败不影响事件处理 */ }
    }
  }

  function applyState(state, opts) {
    if (!state || typeof state !== 'object') return false;
    if (!S.workspaceActive) return false;
    if (state.id != null && S.sessionId && String(state.id) !== S.sessionId) return false;
    if (S.state && S.state.id != null && state.id != null && String(state.id) !== String(S.state.id)) return false;
    const rev = Number(state.revision);
    if (Number.isFinite(rev) && S.state && Number.isFinite(S.lastRev) && rev < S.lastRev) return false;
    const initial = !S.state;
    const sameRev = !!S.state && Number.isFinite(rev) && rev === S.lastRev;
    const opt = opts || {};

    if (sameRev && !initial && String(state.status || '') === String(S.state.status || '')) {
      if (state.status === 'Playing' || state.status === 'Finished') { S.lastSyncAt = Date.now(); }
      return false;
    }

    const prevStatus = S.state ? String(S.state.status || '') : '';
    S.state = state;
    captureTimedState(state);
    if (Number.isFinite(rev)) S.lastRev = rev;
    S.lastSyncAt = Date.now();
    S.pollLastOkAt = Date.now();
    S.pollFailures = 0;

    if (initial || opt.initial) {
      processEvents(state.events, state, true);
    } else {
      processEvents(state.events, state, false);
    }
    if (Array.isArray(state.events) && state.events.length) {
      let mx = S.lastSeenSeq;
      for (const e of state.events) {
        const seq = Number(e && e.seq);
        if (Number.isFinite(seq) && seq > mx) mx = seq;
      }
      S.lastSeenSeq = mx;
    }

    renderState(state, { initial, prevStatus, rev });
    return true;
  }

  /* R4：完成一单 / 状态刷新时保持用户当前阅读位置。
     scan.js 不再主动滚动；这里只抵消两种非预期漂移：
       ① Chrome scroll anchoring：上方订单卡/阶段区高度变化时浏览器自动改 scrollY；
       ② 换单后文档变短：原 scrollY 超过新的最大可滚距离，被浏览器 clamp 回底部。
     做法：渲染前记下用户 scrollY（keepY），渲染后把 body 的最小高度托到「keepY + 视口高度」，
     再 window.scrollTo(0, keepY)，并在随后几帧确认。用户自己滚动后，下一次状态刷新会以新位置为准。
     进入 finish/connect 等视图切换时由 setView 清掉托底并回到顶部（视图切换允许回顶）。 */
  function restoreUserScroll(keepY) {
    try {
      if (!(keepY > 0) || S.view !== 'job') return;
      const vh = window.innerHeight || document.documentElement.clientHeight || 0;
      const y = Math.round(keepY);
      cancelAnimationFrame(S.scrollHoldRaf || 0);
      // 先量当前内容高度（暂时去掉托底）；内容不足以容纳原 scrollY 时，用 body min-height 补足。
      document.body.style.minHeight = '';
      const fit = () => {
        const need = y + vh;
        const h = Math.max(document.documentElement.scrollHeight || 0, document.body.scrollHeight || 0);
        if (h < need) document.body.style.minHeight = need + 'px';
      };
      fit();
      if (Math.abs(window.scrollY - y) > 0.5) { try { window.scrollTo(0, y); } catch (e) { /* ignore */ } }
      let tries = 0;
      const tick = () => {
        S.scrollHoldRaf = 0;
        if (S.view !== 'job') return;
        if (Math.abs(window.scrollY - y) > 0.5) {
          fit();
          try { window.scrollTo(0, y); } catch (e) { /* ignore */ }
        }
        tries += 1;
        if (tries < 5) { try { S.scrollHoldRaf = requestAnimationFrame(tick); } catch (e) { /* ignore */ } }
      };
      try { S.scrollHoldRaf = requestAnimationFrame(tick); } catch (e) { /* ignore */ }
    } catch (e) { /* ignore */ }
  }

  function renderState(state, opts) {
    const status = String(state.status || 'Lobby');

    if (status === 'Abandoned') {
      clearSavedSession();
      hideCompleteOverlay();
      hideFeedback();
      hideHint();
      setView('abandoned');
      D.abandonedTitle.textContent = '本局已结束';
      D.abandonedText.textContent = '显示端已结束本次包装任务，本局不再产生结算，也不会继续派发订单。感谢你的配合，请等待下一班次。';
      stopPolling();
      refreshConnUI();
      return;
    }

    if (status === 'Finished') {
      clearSavedSession();
      hideCompleteOverlay();
      hideFeedback();
      hideHint();
      const changed = setView('finish');
      renderFinish(state);
      stopPolling();
      refreshConnUI();
      if (changed) launchConfetti();
      return;
    }

    if (status === 'Lobby') {
      hideCompleteOverlay();
      hideFeedback();
      hideHint();
      setView('wait');
      if (D.waitRoom) D.waitRoom.textContent = state.roomCode || S.roomCode || '——';
      if (S.pollStopped) {
        S.pollStopped = false;
        S.nextPollAt = Date.now() + 1000;
        startPolling();
      }
      refreshConnUI();
      return;
    }

    // Playing（或未知状态按作业界面处理）
    // keepY：进入本函数时若已在作业视图，记录用户当前 scrollY；首次进入（connect→job）不保持，走视图切换回顶。
    const keepY = S.view === 'job' ? window.scrollY : 0;
    const changedToJob = setView('job');
    if (S.pollStopped) {
      S.pollStopped = false;
      S.nextPollAt = Date.now() + 1000;
      startPolling();
    }
    const prevOrderId = S.activeOrderId;
    renderHud(state);
    const order = getActiveOrder(state);
    S.activeOrderId = order ? order.id : null;
    renderOrder(state, order);
    renderStage(state, order);
    renderNumeric(state, order);
    renderLegend(state);
    renderIncidents(state);
    renderIncidentHistory(state);
    if (!changedToJob && prevOrderId && order && order.id !== prevOrderId && !D.completeOverlay.hidden === false) {
      // 新订单已到：收起旧完成浮层（若仍显示则更新提示并更快收起）
    }
    if (order && !D.completeOverlay.hidden) {
      if (S.completingOrderId && order.id !== S.completingOrderId) {
        S.completingOrderId = null;
        D.completeNext.textContent = `下一单已就绪 · ${order.name}`;
        clearTimeout(S.completeTimer);
        S.completeTimer = setTimeout(hideCompleteOverlay, 800);
      }
    }
    /* R4 明确要求：完成一单切到下一单时【不要】自动滚动，保持用户当前阅读位置（scrollY 不变）。
       此处在 R3 曾用 window.scrollTo({ top: 0 }) 回到顶部，现已移除；完成浮层 / 新订单提示均为 fixed 定位，不触发滚动。 */
    updateTimedHud(Date.now());
    if (isTimedExpiredNow()) handleTimedExpiry();
    maybeAutoStartJobCamera();
    refreshConnUI();
    restoreUserScroll(keepY);
  }

  /* ------------------------------ 渲染：HUD / 订单 / 阶段 / 数字 / 图例 ------------------------------ */
  function renderHud(state) {
    const done = intv(state.completedOrders);
    const total = intv(state.totalOrders);
    D.hudCompleted.textContent = String(done);
    D.hudTotal.textContent = String(total);
    const net = Number(state.net) || 0;
    const ded = Number(state.deducted) || 0;
    D.hudNet.textContent = fmtYuan(net);
    D.hudNet.classList.toggle('is-neg', net < -0.004);
    D.hudDeduct.textContent = ded > 0.004 ? `−¥${money(ded)}` : '¥0.00';
    D.hudDeduct.classList.toggle('is-neg', ded > 0.004);
    D.hudRoom.textContent = state.roomCode || S.roomCode || '——';
    const goodsMode = String((state && state.materialMode) || '').toLowerCase() === 'goods';
    D.hudStationTitle.textContent = goodsMode ? '商品条码接单中' : '包装作业中';
    if (D.hudDiff && D.hudDiffText) {
      const diff = difficultyMeta(state);
      if (diff) {
        D.hudDiff.hidden = false;
        D.hudDiff.dataset.difficulty = diff.code;
        D.hudDiffText.textContent = diff.name;
        D.hudDiff.title = diff.nameEn ? (diff.name + ' · ' + diff.nameEn) : diff.name;
        D.hudDiff.setAttribute('aria-label', '当前难度：' + diff.name);
      } else {
        D.hudDiff.hidden = true;
        D.hudDiff.removeAttribute('data-difficulty');
        D.hudDiffText.textContent = '';
        D.hudDiff.title = '当前难度';
        D.hudDiff.removeAttribute('aria-label');
      }
    }
    const pct = total > 0 ? Math.max(0, Math.min(100, Math.round(done / total * 100))) : 0;
    D.hudBar.style.width = pct + '%';
    D.hudProgress.setAttribute('aria-valuenow', String(pct));
    D.hudProgress.setAttribute('aria-valuemax', '100');
    const bonus = Number(state.eventBonus) || 0;
    D.hudNet.title = bonus > 0.004 ? ('含事件奖励 +¥' + money(bonus)) : '';
    renderAiStrip(state);
    renderMaterialMode(state);
    updateClock();
  }

  /* ---------- AI 调度条 / 物料模式 / 活动事件卡 / 事件记录 ---------- */
  function renderMaterialMode(state) {
    const mode = String((state && state.materialMode) || '').toLowerCase();
    const physical = mode === 'physical';
    const goods = mode === 'goods';
    if (D.manualInput) D.manualInput.placeholder = goods ? '输入商品条码 / 商品编号 / 订单号' : (physical ? '输入条码 / 订单号' : '输入条码 / 备用');
    if (D.manualHintText) {
      D.manualHintText.textContent = goods
        ? '商品条码模式：显示端只显示商品条码；扫描商品条码或输入商品编号（SKU）/ 订单号即可接单，接单后请在显示端点选箱型并逐张点击确认标签，有数字项时弹出九宫格。'
        : (physical
          ? '实物物料模式：显示端已隐藏条码，请扫描纸质订单条码页 / 可输入订单号；规格、标签与数字卡照常扫描。'
          : '摄像头未开启、反光或识别失败时，把条码内容输入或扫入这里后回车即可。外接扫码枪可直接在本框内扫码。');
    }
    if (D.manualModeChip) {
      D.manualModeChip.hidden = !(physical || goods);
      D.manualModeChip.classList.toggle('is-goods', goods);
      if (goods) D.manualModeChip.innerHTML = '<i class="bi bi-upc-scan" aria-hidden="true"></i> 商品条码 · 只显示商品条码';
      else if (physical) D.manualModeChip.innerHTML = '<i class="bi bi-printer" aria-hidden="true"></i> 实物物料 · 纸质订单';
    }
    document.body.classList.toggle('is-physical', physical);
    document.body.classList.toggle('is-goods', goods);
  }

  function renderAiStrip(state) {
    if (!D.aiStrip) return;
    const st = state || {};
    const incidents = Array.isArray(st.incidents) ? st.incidents.filter(Boolean) : [];
    const hasAny = st.aiMode != null || st.aiIntensity != null || st.cleanStreak != null || st.plannedIncidentCount != null
      || st.nextEventOrderSeq != null || st.eventCount != null || st.eventBonus != null || incidents.length > 0
      || (st.difficultyInfo && typeof st.difficultyInfo === 'object');
    if (!hasAny) {
      D.aiStrip.hidden = true;
      return;
    }
    D.aiStrip.hidden = false;
    const intensity = Number(st.aiIntensity) > 0 ? Number(st.aiIntensity) : 1;
    const mode = String(st.aiMode || '').trim() || (intensity >= 1.55 ? '极限调度' : intensity >= 1.25 ? '动态加压' : '稳健调度');
    const planned = intv(st.plannedIncidentCount);
    const resolved = incidents.length ? incidents.filter((i) => i && (i.status === 'success' || i.status === 'failed')).length : intv(st.eventCount);
    const nextSeq = intv(st.nextEventOrderSeq);
    if (D.aiMode) D.aiMode.textContent = mode;
    if (D.aiCleanText) D.aiCleanText.textContent = '连胜 ' + intv(st.cleanStreak);
    if (D.aiEventsText) D.aiEventsText.textContent = '事件 ' + resolved + ' / ' + planned;
    if (D.aiIntensity) D.aiIntensity.textContent = '×' + intensity.toFixed(2);
    const meterPct = Math.round(Math.min(1, Math.max(0, intensity - 1)) * 100);
    if (D.aiMeterFill) D.aiMeterFill.style.width = meterPct + '%';
    if (D.aiMeter) D.aiMeter.setAttribute('aria-valuenow', intensity.toFixed(2));
    if (D.aiNext) {
      D.aiNext.textContent = nextSeq > 0
        ? ('下一事件 · 第 ' + pad2(nextSeq) + ' 单')
        : (planned > 0 && resolved >= planned ? '事件已全部触发' : '');
    }
    D.aiStrip.dataset.mode = mode;
    D.aiStrip.dataset.intensity = intensity.toFixed(2);
  }

  function labelNameById(state, id) {
    if (!id) return '';
    const st = state || {};
    const pools = [Array.isArray(st.allLabels) ? st.allLabels : []];
    if (Array.isArray(st.orders)) {
      for (const o of st.orders) { if (o && Array.isArray(o.labelDefs)) pools.push(o.labelDefs); }
    }
    for (const pool of pools) {
      const d = pool.find((x) => x && (x.id === id || x.name === id));
      if (d && d.name) return String(d.name);
    }
    return String(id);
  }

  function renderIncidents(state) {
    const st = state || {};
    const incidents = Array.isArray(st.incidents) ? st.incidents.filter(Boolean) : [];
    const active = (st.activeIncident && typeof st.activeIncident === 'object')
      ? st.activeIncident
      : (incidents.find((i) => i && i.status === 'active') || null);
    if (!D.incidentCard) return;
    if (!active) {
      D.incidentCard.hidden = true;
      S.incident = null;
      S.incidentSig = '';
      return;
    }
    const type = String(active.type || '').toLowerCase();
    const kind = incidentKind(type);
    const tone = toneClass(active.tone || kind.tone);
    const icon = iconClass(active.icon, kind.icon);
    const title = sanitizeText(active.title || (kind.label + ' · 事件'));
    const msg = sanitizeText(active.message || '');
    const bonus = Number(active.bonus) || 0;
    const intensity = Number(active.intensity) || 0;
    const extraName = sanitizeText(active.extraLabelName || (type === 'bulletin' ? labelNameById(state, active.extraLabelId) : ''));
    const sig = JSON.stringify({
      id: active.id, type, tone, icon, title, msg, bonus, intensity, extraName,
      orderSeq: active.orderSeq, orderNo: active.orderNo, orderName: active.orderName,
      deadlineUtc: active.deadlineUtc, deadlineSeconds: active.deadlineSeconds, createdAtUtc: active.createdAtUtc,
    });
    if (S.incidentSig !== sig) {
      S.incidentSig = sig;
      D.incidentCard.hidden = false;
      D.incidentCard.dataset.tone = tone;
      D.incidentCard.dataset.type = type;
      D.incidentCard.classList.remove('is-urgent', 'is-over');
      if (D.incidentIcon) D.incidentIcon.className = 'bi ' + icon;
      if (D.incidentKind) D.incidentKind.textContent = kind.label;
      if (D.incidentTitle) D.incidentTitle.textContent = title;
      if (D.incidentMsg) D.incidentMsg.textContent = msg;
      if (D.incidentBonus) D.incidentBonus.textContent = '+¥' + money(bonus);
      if (D.incidentOrder) D.incidentOrder.hidden = !(active.orderSeq != null || active.orderNo || active.orderName);
      if (D.incidentOrderText) {
        const bits = [];
        if (active.orderSeq != null) bits.push('#' + pad2(active.orderSeq));
        if (active.orderNo) bits.push(String(active.orderNo));
        if (active.orderName) bits.push(String(active.orderName));
        D.incidentOrderText.textContent = bits.join(' · ');
      }
      if (D.incidentExtra) D.incidentExtra.hidden = !(type === 'bulletin' && extraName);
      if (D.incidentExtraName) D.incidentExtraName.textContent = extraName;
      if (D.incidentAudit) D.incidentAudit.hidden = type !== 'audit';
      if (D.incidentIntense) D.incidentIntense.hidden = !(intensity > 0.004);
      if (D.incidentIntenseText) D.incidentIntenseText.textContent = '×' + intensity.toFixed(2);
      if (D.incidentTimerRow) D.incidentTimerRow.hidden = type !== 'rush';
      let deadlineMs = 0;
      let totalMs = 0;
      if (type === 'rush') {
        const dl = Date.parse(active.deadlineUtc || '');
        const created = Date.parse(active.createdAtUtc || '');
        deadlineMs = Number.isFinite(dl) ? dl : ((Number.isFinite(created) ? created : Date.now()) + (Number(active.deadlineSeconds) || 0) * 1000);
        totalMs = (Number(active.deadlineSeconds) || 0) * 1000 || Math.max(1000, deadlineMs - (Number.isFinite(created) ? created : deadlineMs - 1000));
      }
      S.incident = { type, tone, deadlineMs: type === 'rush' ? deadlineMs : 0, totalMs: totalMs || 1 };
    } else if (S.incident && S.incident.type !== 'rush' && type === 'rush') {
      S.incident.type = 'rush';
    }
    tickIncidentTimer();
  }

  function tickIncidentTimer() {
    const inc = S.incident;
    if (!inc || inc.type !== 'rush' || !inc.deadlineMs || !D.incidentCard || D.incidentCard.hidden) return;
    const now = Date.now();
    const remainMs = inc.deadlineMs - now;
    const remainSec = Math.max(0, Math.ceil(remainMs / 1000));
    if (remainMs > 0) {
      D.incidentCard.classList.remove('is-over');
      if (D.incidentTimerHint) D.incidentTimerHint.textContent = '限时冲刺 · 剩余';
      if (D.incidentTimer) {
        D.incidentTimer.textContent = pad2(Math.floor(remainSec / 60)) + ':' + pad2(remainSec % 60);
        D.incidentTimer.setAttribute('aria-label', '加急件剩余 ' + remainSec + ' 秒');
      }
      const pct = Math.max(0, Math.min(100, remainMs / inc.totalMs * 100));
      if (D.incidentTimerFill) D.incidentTimerFill.style.width = pct.toFixed(1) + '%';
      if (remainSec <= 10) D.incidentCard.classList.add('is-urgent');
      else D.incidentCard.classList.remove('is-urgent');
      return;
    }
    D.incidentCard.classList.remove('is-urgent');
    D.incidentCard.classList.add('is-over');
    if (D.incidentTimer) {
      D.incidentTimer.textContent = '已超时 · 等待调度结算';
      D.incidentTimer.removeAttribute('aria-label');
    }
    if (D.incidentTimerHint) D.incidentTimerHint.textContent = '时限已到';
    if (D.incidentTimerFill) D.incidentTimerFill.style.width = '0%';
  }

  function renderIncidentHistory(state) {
    if (!D.incidentHistory || !D.incidentHistoryList) return;
    const incidents = Array.isArray(state.incidents) ? state.incidents.filter(Boolean) : [];
    const resolved = incidents
      .filter((i) => i && (i.status === 'success' || i.status === 'failed'))
      .slice()
      .sort((a, b) => (Number(a.seq) || 0) - (Number(b.seq) || 0));
    const sig = JSON.stringify(resolved.map((i) => [i.id, i.type, i.status, i.title, i.resultMessage, i.awarded, i.bonus, i.orderSeq, i.orderNo, i.orderName, i.tone, i.icon]));
    if (S.incidentHistorySig === sig) return;
    S.incidentHistorySig = sig;
    D.incidentHistory.hidden = resolved.length === 0;
    if (D.incidentHistoryCount) D.incidentHistoryCount.textContent = resolved.length + ' 条';
    D.incidentHistoryList.innerHTML = resolved.map((inc) => {
      const kind = incidentKind(inc.type);
      const tone = toneClass(inc.tone || kind.tone);
      const ok = inc.status === 'success';
      const awarded = Number(inc.awarded) || 0;
      const bonus = Number(inc.bonus) || 0;
      const side = ok ? ('+¥' + money(awarded)) : ('奖励 +¥' + money(bonus) + ' 未达成');
      return '<div class="incident-log-item tone-' + tone + (ok ? ' is-ok' : ' is-fail') + '" data-status="' + esc(inc.status || '') + '" data-type="' + esc(inc.type || '') + '">' +
        '<span class="incident-log-ic" aria-hidden="true"><i class="bi ' + iconClass(inc.icon, kind.icon) + '"></i></span>' +
        '<div class="incident-log-copy">' +
          '<b>' + esc(sanitizeText(inc.title || kind.label)) + '</b>' +
          '<p>' + esc(sanitizeText(inc.resultMessage || inc.message || '')) + '</p>' +
          '<small>订单 #' + esc(pad2(incidentOrderSeq(inc, state))) + (inc.orderName ? ' · ' + esc(String(inc.orderName)) : '') + '</small>' +
        '</div>' +
        '<div class="incident-log-side"><em>' + (ok ? '已达成' : '未达成') + '</em><b class="mono">' + esc(side) + '</b></div>' +
      '</div>';
    }).join('');
  }

  function renderOrder(state, order) {
    if (!order) {
      if (S.orderSig !== 'EMPTY') {
        S.orderSig = 'EMPTY';
        D.orderCard.dataset.orderId = '';
        D.orderCard.classList.remove('is-swap');
        D.orderCard.innerHTML = '<div class="order-empty"><span class="spinner" aria-hidden="true"></span><p>正在同步当前订单…</p></div>';
      }
      return;
    }
    const specs = Array.isArray(state.specs) ? state.specs : [];
    const specDef = (showRecommendation(state, order) && specs.find((s) => s && s.code === order.spec)) || null;
    const specTone = toneClass(specDef && specDef.tone);
    const showRec = showRecommendation(state, order);
    const labelDefs = Array.isArray(order.labelDefs) ? order.labelDefs : [];
    const allLabels = Array.isArray(state.allLabels) ? state.allLabels : [];
    const labels = Array.isArray(order.labels) ? order.labels : [];
    const accepted = Array.isArray(order.acceptedLabels) ? order.acceptedLabels : [];
    const numericFields = Array.isArray(order.numericFields) ? order.numericFields : [];
    const extraLabels = Array.isArray(order.extraLabels) ? order.extraLabels : [];
    const extraSet = new Set(extraLabels.map((x) => String(x)));
    const physical = String(state.materialMode || '').toLowerCase() === 'physical';
    const goods = String(state.materialMode || '').toLowerCase() === 'goods';
    const defFor = (id) => labelDefs.find((d) => d && (d.id === id || d.name === id)) || allLabels.find((d) => d && (d.id === id || d.name === id)) || null;
    const isDone = (id) => {
      if (accepted.indexOf(id) >= 0) return true;
      const def = defFor(id);
      return !!(def && (accepted.indexOf(def.id) >= 0 || accepted.indexOf(def.name) >= 0));
    };
    const numericNames = numericFields.map((f) => String(f && f.label ? f.label : '数字项'));
    const sig = JSON.stringify({
      id: order.id, seq: order.seq, orderNo: order.orderNo, name: order.name, nameEn: order.nameEn,
      image: order.image, spec: order.spec, specName: order.specName, specDims: order.specDims,
      specReason: order.specReason, specTone, showRec, labels, accepted, numericNames, pieceAmount: order.pieceAmount,
      penaltyAmount: order.penaltyAmount, weightText: order.weightText, total: state.totalOrders,
      extraLabels, materialMode: state.materialMode || '',
      hasDefs: labels.map((id) => { const d = defFor(id); return d ? [d.name, d.icon, d.tone] : null; }),
    });
    if (S.orderSig === sig) return;
    S.orderSig = sig;

    const prevDomId = D.orderCard.dataset.orderId || '';
    const specCode = String(order.spec || '');
    const specName = String(order.specName || (specDef && specDef.name) || '待推荐规格');
    const specDims = String(order.specDims || (specDef && specDef.dimText) || '');
    const specReason = String(order.specReason || '');
    const name = String(order.name || '未命名物品');
    const nameEn = String(order.nameEn || '');
    const orderNo = String(order.orderNo || '—');
    const imgSrc = order.image ? String(order.image) : '';
    const price = Number(order.pieceAmount) || 0;
    const penaltyAmount = Number(order.penaltyAmount) || 0;
    const seqTxt = String(intv(order.seq)).padStart(2, '0');
    const totalTxt = String(intv(state.totalOrders)).padStart(2, '0');
    const doneCount = labels.filter(isDone).length;
    const extraNames = [];
    const chips = labels.map((id) => {
      const def = defFor(id);
      const nm = def && def.name ? def.name : String(id);
      const icon = def ? iconClass(def.icon) : 'bi-tag';
      const tone = def ? toneClass(def.tone) : 'amber';
      const done = isDone(id);
      const extra = extraSet.has(String(id)) || !!(def && (extraSet.has(String(def.id)) || extraSet.has(String(def.name))));
      if (extra) extraNames.push(nm);
      return '<span class="lchip tone-' + tone + (done ? ' is-done' : '') + (extra ? ' is-extra' : '') + '"' + (extra ? ' title="临时新规加贴标签"' : '') + '>' +
        '<i class="bi ' + icon + '" aria-hidden="true"></i><span>' + esc(nm) + '</span>' +
        (extra ? '<span class="lchip-extra">加贴</span>' : '') +
        (done ? '<i class="bi bi-check-lg lchip-tick" aria-hidden="true"></i>' : '') +
        '</span>';
    }).join('');
    const extraNote = extraNames.length
      ? '<div class="label-extra-note"><i class="bi bi-megaphone-fill" aria-hidden="true"></i><span>临时新规加贴：<b>' + esc(extraNames.join('、')) + '</b> 也需扫描并张贴。</span></div>'
      : '';
    const numericText = numericFields.length ? ('需确认数字：' + numericNames.join('、')) : '本单无需数字确认';
    const penaltyChip = penaltyAmount > 0.004
      ? '<span class="order-penalty"><i class="bi bi-exclamation-circle" aria-hidden="true"></i> 本单已扣 −¥' + money(penaltyAmount) + '</span>'
      : '';
    const nameEnHtml = nameEn ? '<p class="order-en">' + esc(nameEn) + '</p>' : '';
    const html =
      '<div class="order-ribbon">' +
        '<div class="order-ribbon-left">' +
          '<span class="order-seq">#' + esc(seqTxt) + ' <small>/ ' + esc(totalTxt) + '</small></span>' +
          penaltyChip +
        '</div>' +
        '<span class="order-ribbon-right">' +
          (physical ? '<span class="order-physical"><i class="bi bi-printer" aria-hidden="true"></i> 纸质订单页</span>' : '') +
          (goods ? '<span class="order-goods"><i class="bi bi-upc-scan" aria-hidden="true"></i> 商品条码模式</span>' : '') +
          '<span class="order-station"><i class="bi bi-lightning-charge-fill" aria-hidden="true"></i> 包装工位 A-07</span>' +
        '</span>' +
      '</div>' +
      '<div class="order-top">' +
        '<div class="order-thumb">' +
          (imgSrc ? '<img src="' + esc(imgSrc) + '" alt="' + esc(name) + ' 商品图" loading="eager" draggable="false">' : '') +
          '<div class="order-thumb-fallback"' + (imgSrc ? ' hidden' : '') + '><i class="bi bi-box-seam" aria-hidden="true"></i></div>' +
        '</div>' +
        '<div class="order-info">' +
          '<div class="order-no"><i class="bi bi-receipt" aria-hidden="true"></i><span>订单号 · ' + esc(orderNo) + '</span></div>' +
          '<h2 class="order-name">' + esc(name) + '</h2>' +
          nameEnHtml +
          '<div class="order-meta">' +
            '<span class="order-amount"><i class="bi bi-coin" aria-hidden="true"></i> +¥' + money(price) + '</span>' +
            '<span class="order-kind">计件单价</span>' +
            (order.weightText ? '<span class="order-kind">' + esc(order.weightText) + '</span>' : '') +
          '</div>' +
        '</div>' +
      '</div>' +
      '<div class="order-blocks">' +
        (showRec
          ? '<div class="order-block spec-block tone-' + specTone + '">' +
              '<div class="block-label"><i class="bi bi-box-seam" aria-hidden="true"></i><span>系统推荐规格</span><span class="block-extra">SPEC</span></div>' +
              '<div class="spec-main">' +
                '<span class="spec-code' + (specCode.length > 2 ? ' is-long' : '') + '">' + esc(specCode || '—') + '</span>' +
                '<div class="spec-name-wrap"><b>' + esc(specName) + '</b><small>' + esc(specDims) + '</small></div>' +
              '</div>' +
              '<p class="spec-reason"><i class="bi bi-stars" aria-hidden="true"></i>' + esc(specReason || '按物品尺寸与重量匹配的推荐包装。') + '</p>' +
            '</div>'
          : '<div class="order-block spec-block is-manual">' +
              '<div class="block-label"><i class="bi bi-rulers" aria-hidden="true"></i><span>自主判箱</span><span class="block-extra">JUDGE</span></div>' +
              '<div class="manual-spec">' +
                '<span class="manual-spec-ic" aria-hidden="true"><i class="bi bi-box-seam"></i></span>' +
                '<div class="manual-spec-copy"><b>根据物品尺寸与重量，扫描正确的规格条码</b><p>本单不提供推荐规格。请结合物品的实际大小与重量，自主判断合适的包装箱型后再扫码。</p></div>' +
              '</div>' +
            '</div>') +
        '<div class="order-block labels-block">' +
          '<div class="block-label"><i class="bi bi-tags" aria-hidden="true"></i><span>所需标签</span><span class="block-extra">' + doneCount + ' / ' + labels.length + ' 已确认</span></div>' +
          extraNote +
          '<div class="label-chips">' + (chips || '<span class="labels-empty">本单无需张贴标签</span>') + '</div>' +
        '</div>' +
      '</div>' +
      '<div class="order-foot">' +
        '<span class="order-numeric' + (numericFields.length ? '' : ' is-none') + '">' +
          '<i class="bi ' + (numericFields.length ? 'bi-123' : 'bi-check2-circle') + '" aria-hidden="true"></i>' +
          '<span>' + esc(numericText) + '</span>' +
        '</span>' +
        '<span class="order-note"><i class="bi bi-arrow-repeat" aria-hidden="true"></i> 完成后自动进入下一单</span>' +
      '</div>';
    D.orderCard.dataset.orderId = order.id;
    D.orderCard.innerHTML = html;
    if (prevDomId && prevDomId !== order.id && !prefersReducedMotion()) {
      D.orderCard.classList.remove('is-swap');
      void D.orderCard.offsetWidth;
      D.orderCard.classList.add('is-swap');
      clearTimeout(S.orderSwapTimer);
      S.orderSwapTimer = setTimeout(() => D.orderCard.classList.remove('is-swap'), 580);
    } else {
      D.orderCard.classList.remove('is-swap');
    }
  }

  function renderStage(state, order) {
    const stage = order ? String(order.stage || 'awaiting_order') : 'awaiting_order';
    const showRec = showRecommendation(state, order);
    const specs = Array.isArray(state.specs) ? state.specs : [];
    const specDef = (showRec && order && specs.find((s) => s && s.code === order.spec)) || null;
    const specName = order ? String(order.specName || (specDef && specDef.name) || '') : '';
    const specCode = order ? String(order.spec || '') : '';
    const specDims = order ? String(order.specDims || (specDef && specDef.dimText) || '') : '';
    const labelDefs = order && Array.isArray(order.labelDefs) ? order.labelDefs : [];
    const allLabels = Array.isArray(state.allLabels) ? state.allLabels : [];
    const labels = order && Array.isArray(order.labels) ? order.labels : [];
    const accepted = order && Array.isArray(order.acceptedLabels) ? order.acceptedLabels : [];
    const numericFields = order && Array.isArray(order.numericFields) ? order.numericFields : [];
    const physical = String(state.materialMode || '').toLowerCase() === 'physical';
    const goods = String(state.materialMode || '').toLowerCase() === 'goods';
    const extraSet = new Set((order && Array.isArray(order.extraLabels) ? order.extraLabels : []).map((x) => String(x)));
    const nameOf = (id) => {
      const d = labelDefs.find((x) => x && (x.id === id || x.name === id)) || allLabels.find((x) => x && (x.id === id || x.name === id));
      return d && d.name ? d.name : String(id);
    };
    const steps = [];
    if (order) {
      steps.push({ key: 'awaiting_order', label: '订单' });
      steps.push({ key: 'awaiting_spec', label: '规格' });
      if (labels.length) steps.push({ key: 'awaiting_labels', label: '标签' });
      if (numericFields.length) steps.push({ key: 'awaiting_numeric', label: '数字' });
    }
    let curIdx = steps.findIndex((s) => s.key === stage);
    if (stage === 'done') curIdx = steps.length;
    if (curIdx < 0) curIdx = 0;
    let info;
    if (!order) {
      info = { icon: 'bi-hourglass-split', tag: '等待订单', title: '等待订单下发', desc: '显示端正在同步订单数据，请稍候…' };
    } else if (stage === 'awaiting_order') {
      if (physical) {
        info = { icon: 'bi-printer', tag: '纸质订单', title: '扫描纸质订单条码页', desc: '本局为实物物料模式：请扫描纸质订单条码页 / 可输入订单号。' };
      } else if (goods) {
        info = { icon: 'bi-upc-scan', tag: '商品条码', title: '扫描商品条码接单', desc: '本局只显示商品条码：请扫描「' + (order.name || '本单物品') + '」的商品条码，或输入商品编号 / 订单号，确认开始包装这一单。' };
      } else {
        info = { icon: 'bi-upc-scan', tag: '订单条码', title: '扫描当前订单条码', desc: '先扫描「' + (order.name || '本单物品') + '」的订单条码，确认开始包装这一单。' };
      }
    } else if (stage === 'awaiting_spec') {
      if (showRec) {
        info = {
          icon: 'bi-box-seam', tag: '包装规格', title: goods ? ('请在显示端点选箱型：' + (specName || '推荐规格')) : ('扫描推荐规格：' + (specName || '推荐规格')),
          desc: '本单推荐使用 ' + (specName || '推荐规格') + (specCode ? '（' + specCode + '）' : '') + (specDims ? ' · ' + specDims : '') + (goods ? '；仅商品条码模式无需再扫规格条码，请在显示端点选并确认你实际使用的箱型（点选即提交，选错会扣款）。' : '，请找到对应规格的条码并扫描。'),
        };
      } else {
        info = {
          icon: 'bi-rulers', tag: '自主判箱', title: goods ? '自主判箱：请在显示端点选箱型' : '自主判箱：选择正确的包装规格',
          desc: '本单不提供推荐规格。请根据「' + (order.name || '本单物品') + '」的尺寸与重量，自主判断合适的包装箱型' + (goods ? '；仅商品条码模式无需再扫规格条码，请在显示端点击你选择的箱型确认（点选即提交，选错会扣款）。' : '，并扫描对应的规格条码。'),
        };
      }
    } else if (stage === 'awaiting_labels') {
      const pending = labels.filter((id) => {
        if (accepted.indexOf(id) >= 0) return false;
        const d = labelDefs.find((x) => x && (x.id === id || x.name === id)) || allLabels.find((x) => x && (x.id === id || x.name === id));
        if (d && (accepted.indexOf(d.name) >= 0 || accepted.indexOf(d.id) >= 0)) return false;
        return true;
      });
      const names = pending.map(nameOf);
      const pendingExtraNames = pending.filter((id) => {
        if (extraSet.has(String(id))) return true;
        const d = labelDefs.find((x) => x && (x.id === id || x.name === id)) || allLabels.find((x) => x && (x.id === id || x.name === id));
        return !!(d && (extraSet.has(String(d.id)) || extraSet.has(String(d.name))));
      }).map(nameOf);
      const extraHint = pendingExtraNames.length
        ? ('其中 ' + pendingExtraNames.join('、') + ' 为临时新规加贴标签，' + (goods ? '同样需要在显示端逐张点击确认。' : '同样需要扫描并张贴。'))
        : '';
      info = pending.length
        ? {
          icon: 'bi-tags', tag: '物料标签',
          title: goods
            ? (pending.length === 1 ? ('请在显示端确认标签：' + names[0]) : ('请在显示端确认剩余 ' + pending.length + ' 个标签'))
            : (pending.length === 1 ? ('补贴标签：' + names[0]) : ('补贴剩余 ' + pending.length + ' 个标签')),
          desc: goods
            ? ('请在显示端逐张点击确认已贴上：' + names.join('、') + '，无需再扫标签条码。每确认一张，上方清单会亮起一个勾。' + extraHint)
            : ('请按所需标签依次扫描：' + names.join('、') + '。每扫对一个，上方清单会亮起一个勾。' + extraHint),
        }
        : { icon: 'bi-tags', tag: '物料标签', title: goods ? '标签确认完成' : '请扫描所需标签', desc: goods ? '所需标签已在显示端全部确认，请稍候。' : '请核对上方「所需标签」，逐一扫描并张贴。' };
    } else if (stage === 'awaiting_numeric') {
      info = { icon: 'bi-grid-3x3-gap-fill', tag: '数字确认', title: '在数字九宫格中填写并确认', desc: '九宫格已弹出：点选输入格，用九宫格数字键填写全部数字项；也可以扫描数字卡自动填格。全部填完后再点「确认数字」。' };
    } else if (stage === 'done') {
      info = { icon: 'bi-check2-circle', tag: '本单完成', title: '本单包装完成', desc: '计件收入正在入账，马上进入下一单…' };
    } else {
      info = { icon: 'bi-upc-scan', tag: '订单条码', title: '扫描当前订单条码', desc: '请按照 订单 → 规格 → 标签 → 数字 的顺序完成包装。' };
    }
    const stepCount = Math.max(steps.length, 1);
    const shownIdx = stage === 'done' ? steps.length : Math.min(curIdx + 1, stepCount);
    const kicker = order ? 'STEP ' + String(shownIdx).padStart(2, '0') : 'STAND BY';
    const countText = order ? 'STEP ' + shownIdx + ' / ' + stepCount : 'STEP — / —';
    const sig = JSON.stringify({ id: order ? order.id : '', stage, steps: steps.map((s) => s.label), kicker, tag: info.tag, title: info.title, desc: info.desc, icon: info.icon, countText, physical, goods });
    if (S.stageSig === sig) return;
    S.stageSig = sig;

    const stepHtml = steps.map((s, i) => {
      const done = stage === 'done' || i < curIdx;
      const current = stage !== 'done' && i === curIdx;
      const cls = done ? ' is-done' : current ? ' is-current' : '';
      const inner = done ? '<i class="bi bi-check-lg" aria-hidden="true"></i>' : String(i + 1);
      return '<span class="stage-step' + cls + '"><span class="step-dot" aria-hidden="true">' + inner + '</span><span class="step-label">' + esc(s.label) + '</span></span>';
    }).join('');
    D.stagePanel.dataset.stage = stage;
    D.stageSteps.innerHTML = stepHtml;
    D.stageCount.textContent = countText;
    D.stageIcon.className = 'bi ' + iconClass(info.icon, 'bi-upc-scan');
    D.stageKicker.textContent = kicker;
    D.stageTag.textContent = info.tag;
    D.stageTitle.textContent = info.title;
    D.stageDesc.textContent = info.desc;
    D.stagePanel.classList.remove('is-stage-new');
    void D.stagePanel.offsetWidth;
    D.stagePanel.classList.add('is-stage-new');
    clearTimeout(S.stageAnimTimer);
    S.stageAnimTimer = setTimeout(() => D.stagePanel.classList.remove('is-stage-new'), 540);
  }

  function renderLegend(state) {
    const specs = Array.isArray(state.specs) ? state.specs.filter(Boolean) : [];
    let labels = Array.isArray(state.allLabels) ? state.allLabels.filter(Boolean) : [];
    if (!labels.length && Array.isArray(state.orders)) {
      const seen = new Map();
      for (const o of state.orders) {
        for (const d of (o && o.labelDefs) || []) {
          if (d && d.id && !seen.has(d.id)) seen.set(d.id, d);
        }
      }
      labels = Array.from(seen.values());
    }
    const sig = JSON.stringify({
      specs: specs.map((s) => [s.code, s.name, s.dimText, s.tagline, s.tone]),
      labels: labels.map((l) => [l.id, l.name, l.hint, l.nameEn, l.icon, l.tone]),
    });
    if (S.legendSig === sig) return;
    S.legendSig = sig;
    if (D.legendSpecCount) D.legendSpecCount.textContent = specs.length + ' 种规格';
    if (D.legendLabelCount) D.legendLabelCount.textContent = labels.length + ' 类标签';
    if (D.legendSpecs) {
      D.legendSpecs.innerHTML = specs.length ? specs.map((s) => {
        const code = String(s.code || '');
        const tone = toneClass(s.tone);
        return '<div class="legend-item tone-' + tone + '">' +
          '<span class="legend-spec' + (code.length > 2 ? ' is-long' : '') + '">' + esc(code || '—') + '</span>' +
          '<div class="legend-copy"><b>' + esc(s.name || code) + '</b><small>' + esc(s.dimText || s.tagline || '') + '</small></div>' +
          '</div>';
      }).join('') : '<div class="labels-empty">暂无规格数据</div>';
    }
    if (D.legendLabels) {
      D.legendLabels.innerHTML = labels.length ? labels.map((l) => {
        const tone = toneClass(l.tone);
        return '<div class="legend-item tone-' + tone + '">' +
          '<span class="legend-ic"><i class="bi ' + iconClass(l.icon, 'bi-tag') + '" aria-hidden="true"></i></span>' +
          '<div class="legend-copy"><b>' + esc(l.name || l.id || '标签') + '</b><small>' + esc(l.hint || l.nameEn || '') + '</small></div>' +
          '</div>';
      }).join('') : '<div class="labels-empty">暂无标签数据</div>';
    }
  }

  function renderFinish(state) {
    const gradeKey = String(state.grade || '').toUpperCase();
    const grade = GRADE_COPY[gradeKey] ? gradeKey : 'C';
    const info = GRADE_COPY[grade];
    D.finishCard.dataset.grade = grade;
    D.finishGrade.textContent = grade;
    D.finishBadgeText.textContent = info.badge;
    D.finishTitle.textContent = info.title;
    D.finishSub.textContent = info.sub;
    /* R4 限时挑战结算：标题 / 副标题 / 徽章 / 顶部「限时 N 分钟 · 完成 X / Y 单」行。
       timedOut 时未完成订单不计件，净收入 / 计件 / 事件奖励 / 扣款仍按 state 展示。 */
    const timed = !!state.isTimed;
    const timedOut = timed && !!state.timedOut;
    const limitMin = Math.max(0, Math.round(Number(state.timeLimitMinutes) || 0));
    const doneN = intv(state.completedOrders);
    const totalN = intv(state.totalOrders);
    if (D.finishEyebrow) D.finishEyebrow.textContent = timed ? (timedOut ? 'TIME UP · 限时结束' : 'TIME CHALLENGE · 限时挑战') : 'SHIFT COMPLETE · 本班次完成';
    if (D.finishTimed) {
      D.finishTimed.hidden = !timed;
      D.finishTimed.dataset.state = timedOut ? 'timeout' : 'done';
      if (timed) {
        if (D.finishTimedPill) D.finishTimedPill.textContent = timedOut ? '限时挑战 · 时间到' : '限时挑战 · 完成';
        if (D.finishTimedLine) D.finishTimedLine.textContent = '限时 ' + limitMin + ' 分钟 · 完成 ' + doneN + ' / ' + totalN + ' 单';
        if (D.finishTimedNote) D.finishTimedNote.textContent = timedOut ? '未完成订单不计件 · 仅按已完成订单结算' : '限时内完成全部订单 · 计件与事件奖励照常结算';
      }
    }
    if (timed) {
      if (timedOut) {
        D.finishTitle.textContent = '限时挑战结束';
        D.finishSub.textContent = '时间到！本班次按已完成的 ' + doneN + ' 单结算，未完成订单不计件。';
        D.finishBadgeText.textContent = '限时挑战 · 时间到';
      } else {
        D.finishTitle.textContent = '限时挑战完成';
        D.finishSub.textContent = '在 ' + limitMin + ' 分钟内完成全部 ' + totalN + ' 单，限时挑战达成！';
        D.finishBadgeText.textContent = '限时挑战 · 完成';
      }
    }
    let starsHtml = '';
    for (let i = 0; i < 5; i += 1) {
      starsHtml += '<i class="bi bi-star-fill' + (i < info.stars ? '' : ' off') + '" aria-hidden="true"></i>';
    }
    D.finishStars.innerHTML = starsHtml;
    D.finishStars.setAttribute('aria-label', info.stars + ' 星评级，共 5 星');
    const net = Number(state.net) || 0;
    D.finishNet.textContent = fmtYuan(net);
    D.finishNet.classList.toggle('is-neg', net < -0.004);
    D.finishEarned.textContent = '+¥' + money(state.earned);
    D.finishDeducted.textContent = '−¥' + money(state.deducted);
    D.finishOrders.textContent = intv(state.completedOrders) + ' / ' + intv(state.totalOrders);
    D.finishAccuracy.textContent = intv(state.accuracyPct) + '%';
    D.finishPenalties.textContent = String(intv(state.penaltyCount));
    /* AI 事件奖励与事件结果（成功/失败次数从 incidents 统计；无事件时安静隐藏明细）。 */
    const eventBonus = Number(state.eventBonus) || 0;
    if (D.finishEventBonus) {
      D.finishEventBonus.textContent = '+¥' + money(eventBonus);
      D.finishEventBonus.classList.toggle('is-zero', eventBonus <= 0.004);
    }
    const incidents = Array.isArray(state.incidents) ? state.incidents.filter(Boolean) : [];
    const resolved = incidents
      .filter((i) => i && (i.status === 'success' || i.status === 'failed'))
      .slice()
      .sort((a, b) => (Number(a.seq) || 0) - (Number(b.seq) || 0));
    const okCount = resolved.filter((i) => i.status === 'success').length;
    const failCount = resolved.filter((i) => i.status === 'failed').length;
    if (D.finishEvents) {
      D.finishEvents.hidden = !(resolved.length > 0 || eventBonus > 0.004);
      if (D.finishEventSummary) {
        D.finishEventSummary.textContent = resolved.length
          ? ('达成 ' + okCount + ' · 未达成 ' + failCount + '（共 ' + resolved.length + ' 个事件）')
          : '';
        D.finishEventSummary.dataset.ok = String(okCount);
        D.finishEventSummary.dataset.fail = String(failCount);
      }
      if (D.finishIncidents) {
        D.finishIncidents.innerHTML = resolved.map((inc) => {
          const kind = incidentKind(inc.type);
          const tone = toneClass(inc.tone || kind.tone);
          const ok = inc.status === 'success';
          const award = Number(inc.awarded) || 0;
          const bonus = Number(inc.bonus) || 0;
          const sideAmount = ok ? ('+¥' + money(award)) : ('奖励 +¥' + money(bonus) + ' 未达成');
          return '<div class="finish-incident tone-' + tone + (ok ? ' is-ok' : ' is-fail') + '" data-status="' + esc(inc.status || '') + '" data-type="' + esc(inc.type || '') + '">' +
            '<span class="finish-incident-ic" aria-hidden="true"><i class="bi ' + iconClass(inc.icon, kind.icon) + '"></i></span>' +
            '<div class="finish-incident-copy">' +
              '<b>' + esc(sanitizeText(inc.title || kind.label)) + '</b>' +
              '<p>' + esc(sanitizeText(inc.resultMessage || inc.message || '')) + '</p>' +
              '<small>订单 #' + esc(pad2(incidentOrderSeq(inc, state))) + (inc.orderName ? ' · ' + esc(String(inc.orderName)) : '') + '</small>' +
            '</div>' +
            '<div class="finish-incident-side"><em class="finish-incident-status">' + (ok ? '已达成' : '未达成') + '</em><b class="mono">' + esc(sideAmount) + '</b></div>' +
          '</div>';
        }).join('');
      }
    }
    updateClock();
  }

  function launchConfetti() {
    const host = D.finishConfetti;
    if (!host) return;
    clearTimeout(S.confettiTimer);
    host.innerHTML = '';
    if (prefersReducedMotion()) return;
    const colors = ['#f0b35e', '#ffd38f', '#ffe9c7', '#62e3b3', '#7ab6ff', '#b79bff', '#ff9fc4', '#5fd8e8', '#ffcf6b'];
    const frag = document.createDocumentFragment();
    const count = window.innerWidth < 520 ? 40 : 58;
    for (let i = 0; i < count; i += 1) {
      const p = document.createElement('span');
      p.className = 'confetti-piece';
      p.style.setProperty('--x', (Math.random() * 100).toFixed(1) + '%');
      p.style.setProperty('--w', (5 + Math.random() * 6).toFixed(1) + 'px');
      p.style.setProperty('--h', (8 + Math.random() * 10).toFixed(1) + 'px');
      p.style.setProperty('--br', Math.random() > 0.62 ? '50%' : '2px');
      p.style.setProperty('--c', colors[i % colors.length]);
      p.style.setProperty('--dur', (2.9 + Math.random() * 1.6).toFixed(2) + 's');
      p.style.setProperty('--delay', (Math.random() * 0.65).toFixed(2) + 's');
      p.style.setProperty('--dx', Math.round((Math.random() - 0.5) * 170) + 'px');
      p.style.setProperty('--rot', Math.round(360 + Math.random() * 760) + 'deg');
      frag.appendChild(p);
    }
    host.appendChild(frag);
    S.confettiTimer = setTimeout(() => { if (S.view !== 'finish') host.innerHTML = ''; }, 5400);
  }

  /* ------------------------------ 业务：数字确认（本地） ------------------------------ */
  const NUM_NORMALIZE = (f, i) => ({
    key: String(f.key != null ? f.key : ('field' + i)),
    label: String(f.label || ('数字项 ' + (i + 1))),
    hint: String(f.hint || ''),
    maxLength: Math.max(1, Math.min(6, intv(f.maxLength) || 1)),
  });

  const NUM_INPUT_ATTRS = 'type="text" inputmode="none" readonly aria-readonly="true" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" placeholder="·"';

  /* 弹出式九宫格：S.numeric.open 驱动；S.numeric.dismissed 记录玩家主动收起，避免 state 更新时反复弹出。 */
  function setNumericModalOpen(open) {
    const n = S.numeric;
    const has = !!(n && n.key) && S.view === 'job';
    const show = !!(open && has);
    n.open = show;
    if (D.numericModal) D.numericModal.hidden = !show;
    if (D.numericCard) D.numericCard.hidden = !show;
    if (D.numericReopen) D.numericReopen.hidden = !(has && !show);
    document.body.classList.toggle('numeric-open', show);
  }

  function resetNumericState() {
    clearTimeout(S.numericShakeTimer);
    S.numeric = { key: null, fields: [], values: {}, activeKey: null, error: '', penalty: '', dismissed: false, open: false };
    if (D.numericFields) { D.numericFields.innerHTML = ''; D.numericFields.dataset.count = '0'; }
    if (D.numericStatus) { D.numericStatus.textContent = ''; D.numericStatus.className = 'numeric-status'; }
    if (D.numericPenalty) { D.numericPenalty.hidden = true; if (D.numericPenaltyAmount) D.numericPenaltyAmount.textContent = ''; }
    if (D.numericCard) { D.numericCard.classList.remove('is-invalid', 'is-error'); D.numericCard.hidden = true; }
    if (D.numericConfirm) {
      D.numericConfirm.classList.remove('is-busy');
      D.numericConfirm.setAttribute('aria-disabled', 'true');
    }
    if (D.numericModal) D.numericModal.hidden = true;
    if (D.numericReopen) D.numericReopen.hidden = true;
    document.body.classList.remove('numeric-open');
  }

  function renderNumeric(state, order) {
    const rawFields = order && Array.isArray(order.numericFields) ? order.numericFields : [];
    const visible = !!(order && state.status === 'Playing' && order.stage === 'awaiting_numeric' && rawFields.length > 0);
    if (!visible) {
      if (S.numeric.key !== null) resetNumericState();
      setNumericModalOpen(false);
      D.numericCard.classList.remove('is-invalid');
      return;
    }
    const normalized = rawFields.map(NUM_NORMALIZE);
    /* R4 限时：时间到后不再自动弹出/保持数字九宫格，等待结算视图切换。 */
    const expired = isTimedExpiredNow();
    if (expired && S.numeric.open) {
      S.numeric.dismissed = true;
      setNumericModalOpen(false);
    }
    const ctxKey = order.id + '|' + normalized.map((f) => f.key + ':' + f.maxLength + ':' + f.label).join('|');
    if (S.numeric.key !== ctxKey) {
      clearTimeout(S.numericShakeTimer);
      S.numeric = { key: ctxKey, fields: normalized, values: {}, activeKey: normalized[0].key, error: '', penalty: '', dismissed: expired, open: false };
      D.numericFields.dataset.count = String(normalized.length);
      D.numericFields.innerHTML = normalized.map((f, i) => {
        const fid = 'numInput_' + i;
        return '<div class="num-field" data-key="' + esc(f.key) + '">' +
          '<div class="num-field-head">' +
            '<label class="num-field-label" for="' + fid + '">' + esc(f.label) + '</label>' +
            '<span class="num-field-count" aria-hidden="true">0/' + f.maxLength + '</span>' +
          '</div>' +
          '<input class="num-input" id="' + fid + '" data-key="' + esc(f.key) + '" ' + NUM_INPUT_ATTRS + ' maxlength="' + f.maxLength + '" aria-label="' + esc(f.label) + '，当前格可用九宫格数字键填写">' +
          '<p class="num-field-hint">' + esc(f.hint || '点击选中此格，用九宫格数字键填写') + '</p>' +
          '</div>';
      }).join('');
      D.numericCard.classList.remove('is-invalid', 'is-error');
      D.numericTitle.textContent = '填写并确认订单数字';
      const kindLabel = order.numericKindLabel || (order.numericKind === 'none' ? '' : '数字确认');
      D.numericKind.textContent = kindLabel || '数字确认';
      D.numericKind.hidden = !kindLabel;
      if (D.numericOrderNo) D.numericOrderNo.textContent = String(order.orderNo || '');
      if (D.numericOrderName) D.numericOrderName.textContent = String(order.name || '当前订单');
      if (D.numericPenalty) D.numericPenalty.hidden = true;
      if (D.numericPenaltyAmount) D.numericPenaltyAmount.textContent = '';
      updateNumericUI();
      setNumericModalOpen(!expired); // 进入 awaiting_numeric：自动弹出九宫格（不抢走手动输入框焦点，便于扫码枪连扫）；限时已到则不弹
      clearTimeout(S.numericScrollTimer);
      if (!expired) S.numericScrollTimer = setTimeout(() => {
        if (S.view === 'job' && S.numeric.open && D.numericFields) {
          try { D.numericFields.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'nearest' }); } catch (e) { /* ignore */ }
        }
      }, 180);
    } else {
      D.numericKind.hidden = !(order.numericKindLabel || (order.numericKind && order.numericKind !== 'none'));
      if (!S.numeric.dismissed && !isTimedExpiredNow()) setNumericModalOpen(true);
      else setNumericModalOpen(false);
      updateNumericUI();
    }
  }

  function reopenNumericModal() {
    const n = S.numeric;
    if (!n.key || S.view !== 'job') return;
    if (isTimedExpiredNow()) {
      handleTimedExpiry();
      showHint('限时时间到，正在结算本班次，请稍候…', 'warn', 2200, 'timed-up');
      return;
    }
    n.dismissed = false;
    setNumericModalOpen(true);
    updateNumericUI();
    playSound('click');
  }

  function closeNumericModal() {
    const n = S.numeric;
    if (!n.key || S.view !== 'job' || !n.open) return;
    n.dismissed = true;
    setNumericModalOpen(false);
    playSound('click');
    showHint('九宫格已收起，已填内容会保留；可点击「重新打开数字九宫格」继续', 'info', 2400, 'num-close');
  }

  /* 数字确认失败：弹层保持打开，就地展示脱敏后的服务端 message，并标记/抖动；已填内容保留。 */
  function showNumericError(message, penaltyAmount) {
    const n = S.numeric;
    if (!n.key || S.view !== 'job') return;
    n.error = sanitizeText(message || '') || '数字确认未通过，请核对已填数字后重试。';
    const pen = Math.abs(Number(penaltyAmount) || 0);
    n.penalty = pen > 0.004 ? ('−¥' + money(pen)) : '';
    n.dismissed = false;
    setNumericModalOpen(true);
    D.numericCard.classList.remove('is-invalid');
    void D.numericCard.offsetWidth;
    D.numericCard.classList.add('is-invalid');
    clearTimeout(S.numericShakeTimer);
    S.numericShakeTimer = setTimeout(() => { try { D.numericCard.classList.remove('is-invalid'); } catch (e) { /* ignore */ } }, 640);
    updateNumericUI();
    try {
      const activeInput = numInputs().find((el) => el.dataset.key === n.activeKey);
      if (activeInput) activeInput.focus({ preventScroll: true });
    } catch (e) { /* ignore */ }
  }

  function updateNumericUI() {
    const n = S.numeric;
    if (!n.key || !D.numericFields) return;
    const fieldEls = Array.from(D.numericFields.querySelectorAll('.num-field'));
    let missing = 0;
    let missingLabel = '';
    let shortCount = 0;
    let shortLabel = '';
    for (const fe of fieldEls) {
      const key = fe.dataset.key;
      const f = n.fields.find((x) => x.key === key);
      if (!f) continue;
      const val = String(n.values[key] || '');
      const input = fe.querySelector('.num-input');
      if (input && input.value !== val) input.value = val;
      const countEl = fe.querySelector('.num-field-count');
      if (countEl) countEl.textContent = val.length + '/' + f.maxLength;
      fe.classList.toggle('is-complete', val.length > 0 && val.length >= f.maxLength);
      fe.classList.toggle('is-active', key === n.activeKey);
      // 空值与“位数不足”都算未填完：必须每一项都达到字段要求的 maxLength 才允许确认提交
      if (val.length < f.maxLength) {
        shortCount += 1;
        if (!shortLabel) shortLabel = f.label;
        if (val.length === 0) {
          missing += 1;
          if (!missingLabel) missingLabel = f.label;
        }
      }
    }
    const completeAll = shortCount === 0;
    let statusText = '';
    let statusClass = '';
    if (n.error) {
      statusText = n.error;
      statusClass = ' is-error';
    } else if (completeAll) {
      statusText = '全部填完，可点击「确认数字」提交核对。';
      statusClass = ' is-ready';
    } else if (missing === shortCount) {
      statusText = '还有 ' + missing + ' 项未填写：' + missingLabel + (missing > 1 ? ' 等' : '');
    } else {
      statusText = '还有 ' + shortCount + ' 项未填完：' + shortLabel + (shortCount > 1 ? ' 等' : '');
    }
    D.numericStatus.textContent = statusText;
    D.numericStatus.className = 'numeric-status' + statusClass;
    D.numericCard.classList.toggle('is-error', !!n.error);
    if (D.numericPenalty) {
      const hasPen = !!(n.penalty && n.error);
      D.numericPenalty.hidden = !hasPen;
      if (D.numericPenaltyAmount) D.numericPenaltyAmount.textContent = hasPen ? n.penalty : '';
    }
    const numericBusy = !!(S.sending && S.pending && S.pending.type === 'numeric');
    D.numericConfirm.classList.toggle('is-busy', numericBusy);
    D.numericConfirm.setAttribute('aria-disabled', (numericBusy || S.sending || !completeAll) ? 'true' : 'false');
  }

  function numInputs() {
    return Array.from(D.numericFields.querySelectorAll('.num-input'));
  }

  function focusNumKey(key) {
    const el = numInputs().find((x) => x.dataset.key === key);
    if (el) {
      try { el.focus({ preventScroll: true }); } catch (e) { try { el.focus(); } catch (e2) { /* ignore */ } }
    }
  }

  function numericTyping() {
    const a = document.activeElement;
    return !!(a && a.classList && a.classList.contains('num-input') && D.numericFields.contains(a));
  }

  function applyDigit(d) {
    const n = S.numeric;
    if (!n.key || !n.fields.length) return false;
    if (S.numeric.dismissed) { S.numeric.dismissed = false; setNumericModalOpen(true); }
    let idx = n.fields.findIndex((f) => f.key === n.activeKey);
    if (idx < 0) idx = 0;
    const isFull = (f) => (n.values[f.key] || '').length >= f.maxLength;
    if (isFull(n.fields[idx])) {
      let nextIdx = -1;
      for (let step = 1; step <= n.fields.length; step += 1) {
        const j = (idx + step) % n.fields.length;
        if (!isFull(n.fields[j])) { nextIdx = j; break; }
      }
      if (nextIdx < 0) {
        showHint('各数字项都已填满，可先确认或修改后再扫描', 'info', 1800, 'num-full');
        return false;
      }
      idx = nextIdx;
    }
    const f = n.fields[idx];
    let v = String(n.values[f.key] || '') + String(d);
    if (v.length > f.maxLength) v = v.slice(0, f.maxLength);
    n.values[f.key] = v;
    n.error = '';
    n.penalty = '';
    D.numericCard.classList.remove('is-invalid');
    const wasTyping = numericTyping();
    let targetInput = null;
    const fe = Array.from(D.numericFields.querySelectorAll('.num-field')).find((x) => x.dataset.key === f.key);
    if (fe) {
      targetInput = fe.querySelector('.num-input');
      if (targetInput) targetInput.value = v;
      fe.classList.remove('is-pop');
      void fe.offsetWidth;
      fe.classList.add('is-pop');
      const popEl = fe;
      setTimeout(() => { try { popEl.classList.remove('is-pop'); } catch (e) { /* ignore */ } }, 360);
    }
    let newActiveKey = f.key;
    if (v.length >= f.maxLength) {
      // 从当前格向后找“下一个未填满的格”，跳过已填满的（含回绕）；全部填满则停留在当前格
      for (let step = 1; step < n.fields.length; step += 1) {
        const j = (idx + step) % n.fields.length;
        if ((n.values[n.fields[j].key] || '').length < n.fields[j].maxLength) {
          newActiveKey = n.fields[j].key;
          break;
        }
      }
    }
    n.activeKey = newActiveKey;
    updateNumericUI();
    if (wasTyping) {
      const nextInput = numInputs().find((el) => el.dataset.key === newActiveKey);
      if (nextInput && nextInput !== targetInput) {
        try { nextInput.focus({ preventScroll: true }); } catch (e) { try { nextInput.focus(); } catch (e2) { /* ignore */ } }
      }
    }
    return true;
  }

  function keypadBackspace() {
    const n = S.numeric;
    if (!n.key || !n.fields.length) return;
    if (S.numeric.dismissed) { S.numeric.dismissed = false; setNumericModalOpen(true); }
    const wasTyping = numericTyping();
    let idx = n.fields.findIndex((f) => f.key === n.activeKey);
    if (idx < 0) idx = 0;
    let v = String(n.values[n.fields[idx].key] || '');
    if (!v.length && idx > 0) {
      idx -= 1;
      v = String(n.values[n.fields[idx].key] || '');
    }
    if (v.length) n.values[n.fields[idx].key] = v.slice(0, -1);
    n.activeKey = n.fields[idx].key;
    n.error = '';
    n.penalty = '';
    D.numericCard.classList.remove('is-invalid');
    updateNumericUI();
    if (wasTyping) focusNumKey(n.activeKey);
  }

  function keypadClear() {
    const n = S.numeric;
    if (!n.key || !n.fields.length) return;
    if (S.numeric.dismissed) { S.numeric.dismissed = false; setNumericModalOpen(true); }
    const wasTyping = numericTyping();
    n.values = {};
    n.activeKey = n.fields[0].key;
    n.error = '';
    n.penalty = '';
    D.numericCard.classList.remove('is-invalid');
    updateNumericUI();
    if (wasTyping) focusNumKey(n.activeKey);
  }

  function requestNumericSubmit() {
    if (S.view !== 'job' || !S.numeric.open) return;
    const n = S.numeric;
    if (!n.key) return;
    if (S.sending) {
      if (!(S.pending && S.pending.type === 'numeric')) showHint('正在识别上一条，请稍候…', 'info', 1300, 'busy');
      return;
    }
    if (hasPendingRetry()) { promptPendingRetry(); return; }
    const missing = n.fields.filter((f) => {
      const v = String(n.values[f.key] || '').trim();
      return !v || v.length < f.maxLength;
    });
    if (missing.length) {
      const anyEmpty = missing.some((f) => !String(n.values[f.key] || '').trim());
      n.error = anyEmpty
        ? ('还有 ' + missing.length + ' 项未填写，请补全后再确认。')
        : ('还有 ' + missing.length + ' 项位数不足，请填满后再确认。');
      n.activeKey = missing[0].key;
      updateNumericUI();
      D.numericCard.classList.remove('is-invalid');
      void D.numericCard.offsetWidth;
      D.numericCard.classList.add('is-invalid');
      setTimeout(() => D.numericCard.classList.remove('is-invalid'), 560);
      showHint('请先填完所有数字项，再确认提交', 'warn', 2000, 'num-missing');
      focusNumKey(missing[0].key);
      return;
    }
    const values = {};
    for (const f of n.fields) values[f.key] = String(n.values[f.key] || '').trim();
    submitAction({ type: 'numeric', values, origin: 'numeric' });
  }

  /* ------------------------------ 业务：动作提交 / 幂等重试 ------------------------------ */
  function hasPendingRetry() {
    return !!(S.pending && S.pending.retryable);
  }

  function setRetryBusy(busy) {
    if (!D.fbRetry) return;
    D.fbRetry.disabled = !!busy;
    D.fbRetry.innerHTML = busy
      ? '<span class="spinner" aria-hidden="true"></span> 重试中…'
      : '<i class="bi bi-arrow-clockwise" aria-hidden="true"></i> 重试';
  }

  function showPendingFailure() {
    const p = S.pending;
    if (!p || !p.retryable) return;
    const f = p.fail || {};
    showFeedback({
      tone: 'error', icon: 'bi-exclamation-triangle-fill',
      title: f.title || '操作结果未确认',
      message: f.message || '本次操作尚未确认，可点击「重试」，不会重复扣款。',
      duration: 0, retry: true, reconnect: !!f.reconnect,
    });
    setRetryBusy(false);
  }

  function promptPendingRetry() {
    showPendingFailure();
    showHint('上一次操作结果尚未确认，请先点击「重试」或重新扫码连接', 'warn', 2600, 'retry-first');
  }

  function submitAction(opt) {
    if (S.sending) { showHint('正在识别上一条，请稍候…', 'info', 1300, 'busy'); return; }
    if (hasPendingRetry()) { promptPendingRetry(); return; }
    if (!S.sessionId || !S.key || !S.state || !S.workspaceActive) return;
    /* R4 限时：时间到后不再提交任何扫码 / 数字动作，立即触发一次结算刷新并提示。 */
    if (S.state.status === 'Playing' && isTimedExpiredNow()) {
      handleTimedExpiry();
      showHint('限时时间到，正在结算本班次，请稍候…', 'warn', 2200, 'timed-up');
      return;
    }
    const actionId = makeActionId();
    const payload = opt.type === 'numeric'
      ? { key: S.key, actionId, type: 'numeric', values: opt.values }
      : { key: S.key, actionId, type: 'scan', rawCode: opt.raw };
    S.pending = {
      actionId, payload, origin: opt.origin || 'camera', type: opt.type,
      retryable: false, fail: null,
    };
    S.sending = true;
    setBusyUI();
    if (opt.type === 'numeric') updateNumericUI();
    sendPending();
  }

  async function sendPending() {
    const p = S.pending;
    if (!p) { S.sending = false; S.inFlight = false; setBusyUI(); return; }
    if (S.inFlight) return;
    const sid = S.sessionId;
    const epoch = S.epoch;
    S.inFlight = true;
    S.sending = true;
    p.retryable = false;
    setBusyUI();
    if (p.type === 'numeric') updateNumericUI();
    let outcome = null;
    try {
      const res = await fetchWithTimeout(API + '/sessions/' + encodeURIComponent(sid) + '/action', {
        method: 'POST', headers: JSON_HEADERS, body: JSON.stringify(p.payload),
      }, 9000);
      outcome = res;
    } catch (err) {
      outcome = { __err: err || new Error('Network error') };
    }
    S.inFlight = false;
    // 会话已切换/重置：静默丢弃旧响应
    if (!S.workspaceActive || S.epoch !== epoch || S.sessionId !== sid || !S.pending || S.pending.actionId !== p.actionId) {
      S.inFlight = false;
      if (!S.pending) S.sending = false;
      setBusyUI();
      if (p.type === 'numeric') updateNumericUI();
      return;
    }

    let body = null;
    if (outcome && outcome.__err) {
      const err = outcome.__err;
      const isTimeout = !!(err && (err.name === 'AbortError' || err.name === 'TimeoutError'));
      const fail = isTimeout
        ? { title: '请求超时 · 结果未确认', message: '显示端响应超时，本次操作可能尚未生效。请点击「重试」，系统会沿用同一操作编号重发，不会重复扣款。', reconnect: false }
        : { title: '网络异常 · 结果未确认', message: '暂时无法连接显示端服务，本次操作尚未确认。请检查网络后点击「重试」，不会重复扣款。', reconnect: false };
      failPending(p, fail);
      return;
    }
    if (typeof outcome.json === 'function') {
      try { body = await outcome.json(); } catch (e) { body = null; }
    }
    // 会话可能在等待响应期间被重置
    if (!S.workspaceActive || S.epoch !== epoch || S.sessionId !== sid || !S.pending || S.pending.actionId !== p.actionId) {
      S.sending = false;
      setBusyUI();
      if (p.type === 'numeric') updateNumericUI();
      return;
    }
    const serverMsg = body && body.message ? sanitizeText(String(body.message)) : '';
    if (!outcome.ok) {
      const status = outcome.status;
      const fail = status === 404
        ? { title: '工位连接异常 · 结果未确认', message: '服务端未找到当前工位（HTTP 404）' + (serverMsg ? '：' + serverMsg : '。') + ' 可先点击「重试」；若仍失败，请点击「重新扫码连接」。', reconnect: true }
        : { title: '显示端暂时不可用 · 结果未确认', message: '显示端返回异常（HTTP ' + status + '）' + (serverMsg ? '：' + serverMsg : '') + '。本次操作尚未确认，请点击「重试」，不会重复扣款。', reconnect: false };
      failPending(p, fail);
      return;
    }
    const definitive = !!(body && typeof body === 'object' && typeof body.outcome === 'string' && body.outcome.length > 0);
    if (!definitive) {
      failPending(p, {
        title: '响应异常 · 结果未确认',
        message: (serverMsg || '显示端返回了无法识别的响应。') + ' 本次操作尚未确认，可点击「重试」，不会重复扣款。',
        reconnect: false,
      });
      return;
    }
    // 收到明确结果：清除待重试状态
    S.pending = null;
    S.sending = false;
    setBusyUI();
    try {
      handleActionResponse(body, p);
    } catch (err) {
      schedulePollSoon(0);
    }
    if (p.origin === 'manual' && p.payload && typeof p.payload.rawCode === 'string' && D.manualInput.value.trim() === p.payload.rawCode.trim()) {
      D.manualInput.value = '';
    }
    if (p.type === 'numeric') updateNumericUI();
  }

  function failPending(p, fail) {
    if (!S.pending || S.pending.actionId !== p.actionId) return;
    p.retryable = true;
    p.fail = fail;
    S.sending = false;
    S.inFlight = false;
    setBusyUI();
    if (p.type === 'numeric' && S.numeric.key) {
      // 数字提交结果未确认：弹层继续保留已填内容，等玩家点「重试」用同一 actionId 再确认，不会重复扣款。
      S.numeric.error = (fail && fail.title ? fail.title : '操作结果未确认') + '，请点击上方「重试」，不会重复扣款。';
      S.numeric.penalty = '';
      if (!S.numeric.dismissed) setNumericModalOpen(true);
      updateNumericUI();
    }
    showPendingFailure();
  }

  function retryPendingAction() {
    const p = S.pending;
    if (!p || !p.retryable || S.sending || S.inFlight) return;
    if (!S.sessionId || !S.key || !S.workspaceActive) return;
    setRetryBusy(true);
    S.sending = true;
    p.retryable = false;
    setBusyUI();
    if (p.type === 'numeric') updateNumericUI();
    sendPending();
  }

  function handleActionResponse(body, p) {
    const outcome = String(body.outcome || '').toLowerCase();
    const state = body.state && typeof body.state === 'object' ? body.state : null;
    const merged = [];
    if (Array.isArray(body.events)) for (const e of body.events) if (e && typeof e === 'object') merged.push(e);
    if (body.event && typeof body.event === 'object') merged.push(body.event);
    if (state && Array.isArray(state.events)) for (const e of state.events) if (e && typeof e === 'object') merged.push(e);
    const bySeq = new Map();
    for (const e of merged) {
      const s = Number(e.seq);
      if (Number.isFinite(s) && !bySeq.has(s)) bySeq.set(s, e);
    }
    const unique = Array.from(bySeq.values()).sort((a, b) => Number(a.seq) - Number(b.seq));

    if (body.duplicate === true) {
      // 幂等重放：不重复提示、不重复播音
      const mx = unique.reduce((m, e) => Math.max(m, Number(e.seq) || 0), 0);
      if (mx > S.lastSeenSeq) S.lastSeenSeq = mx;
      hideFeedback();
      if (state) applyState(state, { skipEvents: true });
      else schedulePollSoon(0);
      return;
    }

    const before = S.lastSeenSeq;
    processEvents(unique, state || S.state || null, false);
    const gotNew = S.lastSeenSeq > before;
    const hasEvents = unique.length > 0;

    if (!gotNew) {
      const msg = sanitizeText(body.message || '');
      if (outcome === 'ignored') {
        if (!hasEvents) {
          playSound('click');
          showFeedback({ tone: 'warn', icon: 'bi-info-circle', title: '本次操作未生效', message: msg || '当前操作无需处理，未产生扣款。', duration: 3000 });
        }
      } else if (outcome === 'forbidden') {
        playSound('click');
        showFeedback({ tone: 'warn', icon: 'bi-shield-exclamation', title: '操作未通过', message: msg || '当前操作未生效，未产生扣款。', duration: 3200 });
      } else if (!hasEvents) {
        // 响应未带事件（或事件已被实时通道消化且无反馈）：按 outcome 兜底提示
        if (outcome === 'success') {
          playSound('scan_ok');
          flash('success');
          vibrate(22);
          showFeedback({
            tone: 'success', icon: 'bi-check-lg',
            title: p.type === 'numeric' ? '数字确认通过' : '识别成功',
            message: msg || '操作已生效，正在同步最新状态。', duration: 2500,
          });
        } else {
          playSound('scan_error');
          flash('error');
          shakeJob();
          vibrate([40, 40, 60]);
          showFeedback({
            tone: 'error', icon: 'bi-exclamation-triangle-fill',
            title: p.type === 'numeric' ? '数字确认未通过' : '操作未成功',
            message: msg || '本次操作未成功，请核对后重试。', duration: 6000,
          });
        }
      }
    }

    // 数字确认失败（如 wrong_qty）：弹层保持打开，就地显示脱敏后的服务端 message、抖动标红，并保留已填内容。
    if (p && p.type === 'numeric' && (outcome === 'error' || outcome === 'forbidden')) {
      const errEvents = unique.filter((e) => String(e.outcome || '').toLowerCase() === 'error');
      const lastErr = errEvents.length ? errEvents[errEvents.length - 1] : null;
      let pen = 0;
      for (let i = errEvents.length - 1; i >= 0; i--) {
        if (String(errEvents[i].type || '').toLowerCase() === 'deducted') {
          pen = Math.abs(Number(errEvents[i].amount) || 0);
          if (pen > 0.004) break;
        }
      }
      if (pen <= 0.004) {
        const beforeDed = Number((S.state && S.state.deducted) || 0);
        const afterDed = state ? (Number(state.deducted) || 0) : beforeDed;
        if (afterDed > beforeDed + 0.004) pen = afterDed - beforeDed;
      }
      showNumericError(body.message || (lastErr && lastErr.message) || '', pen);
    }

    if (state) applyState(state, { skipEvents: true });
    else schedulePollSoon(0);
  }

  /* ------------------------------ 业务：条码路由 / 手动输入 ------------------------------ */
  /**
   * 手动兜底：接受完整条码原文；若玩家只输入了当前订单号（如 PS-XXXX-01），
   * 自动补全为订单条码再提交，等价于用扫码枪扫到订单条码。其余输入原样提交给服务端判定。
   */
  function normalizeManualCode(raw, state) {
    const code = String(raw || '').trim();
    if (!code) return code;
    if (/^PS(?:ORD|SPEC|LABEL|NUM|SKU):/i.test(code)) return code;
    const goods = String((state && state.materialMode) || '').toLowerCase() === 'goods';
    const order = getActiveOrder(state);
    const orderNo = order && order.orderNo ? String(order.orderNo).trim() : '';
    if (goods) {
      /* 商品条码模式（R4）：手动输入 SKU → 补全为 PSSKU:<sku> 接单动作（等价于扫到商品条码）；
         输入订单号 / 其它文本按原文提交，由服务端按「订单号或 SKU」纯文本匹配。 */
      const gb = order && order.goodsBarcode ? String(order.goodsBarcode).trim() : '';
      const stateGb = state && state.goodsBarcode ? String(state.goodsBarcode).trim() : '';
      const rawGb = gb || stateGb;
      const sku = order && order.sku ? String(order.sku).trim() : (rawGb ? rawGb.replace(/^PSSKU:/i, '').trim() : '');
      if (sku && code.toUpperCase() === sku.toUpperCase()) return 'PSSKU:' + sku;
      return code;
    }
    if (orderNo && code.toUpperCase() === orderNo.toUpperCase()) return 'PSORD:' + orderNo;
    return code;
  }

  function routeCode(raw, source) {
    const code = String(raw == null ? '' : raw).trim();
    if (!code) return false;
    if (S.view === 'connect') { handleConnectScan(code); return true; }
    if (S.view !== 'job' || !S.state || S.state.status !== 'Playing') return false;

    // 数字卡：本地处理，绝不提交服务端
    if (/^PSNUM:/i.test(code)) {
      const m = /^PSNUM:([0-9]+)$/i.exec(code);
      if (!m || m[1].length !== 1) {
        playSound('click');
        showHint('数字卡内容无法识别，请重新扫描或使用数字九宫格输入', 'warn', 2200, 'psnum-bad');
        return true;
      }
      if (source === 'manual') D.manualInput.value = '';
      const order = getActiveOrder(S.state);
      if (!order || order.stage !== 'awaiting_numeric' || !S.numeric.key) {
        playSound('click');
        showHint('数字卡将在数字确认阶段使用，当前无需填写，不会扣款', 'info', 2400, 'psnum-early');
        return true;
      }
      if (S.sending) {
        showHint('正在识别上一条，请稍候…', 'info', 1300, 'busy');
        return true;
      }
      // 弹层被主动收起时扫到数字卡：自动重新打开弹层并填入当前格
      S.numeric.dismissed = false;
      setNumericModalOpen(true);
      applyDigit(m[1]);
      playSound('click');
      return true;
    }

    // 显示端「扫码端连接」二维码（URL）只在连接阶段有意义；作业中摄像头/手动条若仍看到它，
    // 不提交服务端，避免被判定为扫错码而扣款。
    if (/^(?:https?:\/\/|www\.)/i.test(code) || /\/PackSort\/Scan(?:\/|\?|$)/i.test(code)) {
      if (source === 'manual') D.manualInput.value = '';
      playSound('click');
      showHint('这是显示端的连接二维码，作业中无需再扫，请对准物料条码', 'info', 2600, 'join-qr');
      return true;
    }

    const outCode = source === 'manual' ? normalizeManualCode(code, S.state) : code;
    if (source === 'manual') D.manualInput.value = '';
    submitAction({ type: 'scan', raw: outCode, origin: source });
    return true;
  }

  function handleManualSubmit() {
    const raw = String(D.manualInput.value || '').trim();
    const active = document.activeElement;
    const keepFocus = !active || active === document.body || active === D.manualSend || active === D.manualClear || active === D.manualInput;
    if (!raw) {
      showHint('请先输入或扫描条码', 'info', 1800, 'manual-empty');
      try { D.manualInput.focus(); } catch (e) { /* ignore */ }
      return;
    }
    if (raw.length > 512) {
      showHint('输入内容过长，请重新扫描或手动输入条码', 'warn', 2200, 'manual-long');
      try { D.manualInput.focus(); } catch (e) { /* ignore */ }
      return;
    }
    if (S.view !== 'job' || !S.workspaceActive) return;
    if (!S.state || S.state.status !== 'Playing') {
      showHint('当前不在作业状态，暂不能提交', 'info', 1800, 'manual-idle');
      return;
    }
    if (S.sending) {
      showHint('正在识别上一条，请稍候…', 'info', 1300, 'busy');
      return;
    }
    if (hasPendingRetry()) {
      promptPendingRetry();
      return;
    }
    if (!/^PSNUM:/i.test(raw)) S.recentRawAt.set(raw, Date.now());
    routeCode(raw, 'manual');
    if (keepFocus && S.view === 'job' && !D.manualInput.disabled) {
      try { D.manualInput.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
    }
  }

  /* ------------------------------ 轮询兜底 + SignalR ------------------------------ */
  function startPolling() {
    if (S.pollTimer) { clearInterval(S.pollTimer); S.pollTimer = null; }
    S.pollTimer = setInterval(() => { pollState(false); }, POLL_MS);
  }

  function stopPolling() {
    if (S.pollTimer) { clearInterval(S.pollTimer); S.pollTimer = null; }
    S.epoch += 1;
    S.pollInFlight = false;
    S.syncing = false;
    if (D.hudLive) D.hudLive.classList.remove('is-syncing');
  }

  function schedulePollSoon(delay) {
    if (!S.workspaceActive || !S.sessionId) return;
    S.nextPollAt = 0;
    setTimeout(() => {
      if (S.workspaceActive && S.sessionId && !S.pollStopped) pollState(true);
    }, Math.max(0, Number(delay) || 0));
  }

  async function pollState(force) {
    if (!S.workspaceActive || !S.sessionId || !S.key) return;
    const now = Date.now();
    if (!force && now < S.nextPollAt) return;
    if (S.pollInFlight) return;
    const sid = S.sessionId;
    const epoch = S.epoch;
    S.pollInFlight = true;
    S.nextPollAt = now + POLL_MS;
    if (S.state && S.view === 'job' && !S.syncing) {
      S.syncing = true;
      if (D.hudLive) D.hudLive.classList.add('is-syncing');
    }
    try {
      const res = await fetchWithTimeout(API + '/sessions/' + encodeURIComponent(sid) + '/state?k=' + encodeURIComponent(S.key), {
        headers: { 'Accept': 'application/json' },
      }, 6000);
      if (!S.workspaceActive || S.sessionId !== sid || S.epoch !== epoch) return;
      if (res.status === 404) {
        const b = await safeJson(res);
        handleSessionFailure(404, b && b.message ? String(b.message) : '');
        return;
      }
      if (!res.ok) {
        S.pollFailures += 1;
        refreshConnUI();
        return;
      }
      const st = await safeJson(res);
      if (!S.workspaceActive || S.sessionId !== sid || S.epoch !== epoch) return;
      if (!st || typeof st !== 'object' || st.id == null || st.revision == null) {
        S.pollFailures += 1;
        refreshConnUI();
        return;
      }
      S.lastPollAt = Date.now();
      S.pollLastOkAt = Date.now();
      S.pollFailures = 0;
      applyState(st);
    } catch (err) {
      if (S.workspaceActive && S.sessionId === sid && S.epoch === epoch) {
        S.pollFailures += 1;
        refreshConnUI();
      }
    } finally {
      S.pollInFlight = false;
      S.syncing = false;
      if (D.hudLive) D.hudLive.classList.remove('is-syncing');
      refreshConnUI();
    }
  }

  function handleSessionFailure(status, serverMsg) {
    if (status !== 404) return;
    if (!S.workspaceActive) return;
    void serverMsg;
    const prevRoom = S.roomCode;
    const prevKey = S.key;
    S.joinToken += 1;
    S.workspaceActive = false;
    S.pending = null;
    S.sending = false;
    S.inFlight = false;
    S.sessionId = '';
    S.state = null;
    S.lastRev = -1;
    S.lastSeenSeq = 0;
    S.pollStopped = false;
    S.jobCamAutoTried = false;
    S.activeOrderId = null;
    S.completingOrderId = null;
    stopPolling();
    stopHub();
    clearSavedSession();
    resetViews();
    switchTab('room');
    D.roomInput.value = prevRoom || '';
    D.keyInput.value = prevKey || '';
    setConnectError('error', '与显示端的连接已失效（房间可能已重置或结束）。请重新扫描显示端的连接二维码，或确认房间码与设备密钥后重新连接。');
    setBusyUI();
    refreshConnUI();
  }

  function stopHub() {
    const hub = S.hub;
    S.hub = null;
    S.hubState = 'disconnected';
    if (S.hubRetryTimer) { clearTimeout(S.hubRetryTimer); S.hubRetryTimer = null; }
    if (hub) {
      const handlers = hub.__handlers;
      try {
        if (handlers) {
          if (typeof hub.off === 'function') {
            hub.off('StateUpdated', handlers.state);
            hub.off('Reconnecting', handlers.reconnecting);
            hub.off('Reconnected', handlers.reconnected);
            hub.off('Close', handlers.close);
          }
        }
      } catch (e) { /* ignore */ }
      hub.__handlers = null;
      try {
        const pr = hub.stop();
        if (pr && typeof pr.catch === 'function') pr.catch(() => { /* ignore */ });
      } catch (e) { /* ignore */ }
    }
    refreshConnUI();
  }

  function scheduleHubRetry(delay) {
    if (!S.workspaceActive || !S.sessionId) return;
    if (S.hubRetryTimer) return;
    const wait = typeof delay === 'number' ? delay : 4000;
    S.hubRetryTimer = setTimeout(() => {
      S.hubRetryTimer = null;
      if (S.workspaceActive && S.sessionId && !S.hub) connectHub();
    }, wait);
  }

  function connectHub() {
    if (!S.workspaceActive || !S.sessionId || !S.key) return;
    const sr = window.signalR;
    if (!sr || typeof sr.HubConnectionBuilder !== 'function') {
      S.hubState = 'unavailable';
      refreshConnUI();
      return;
    }
    if (S.hub) return;
    let hub = null;
    try {
      const builder = new sr.HubConnectionBuilder()
        .withUrl(HUB_URL, { withCredentials: false })
        .withAutomaticReconnect([0, 1000, 2500, 5000, 10000, 15000]);
      if (typeof builder.configureLogging === 'function' && sr.LogLevel) builder.configureLogging(sr.LogLevel.Error);
      hub = builder.build();
    } catch (e) {
      hub = null;
    }
    if (!hub) {
      S.hubState = 'disconnected';
      refreshConnUI();
      scheduleHubRetry(4000);
      return;
    }
    S.hub = hub;
    S.hubState = 'connecting';
    refreshConnUI();
    const handlers = {
      state: (st) => {
        if (S.hub !== hub) return;
        if (st && typeof st === 'object') {
          try { applyState(st); } catch (e) { /* ignore */ }
        }
      },
      reconnecting: () => {
        if (S.hub !== hub) return;
        S.hubState = 'reconnecting';
        refreshConnUI();
      },
      reconnected: () => {
        if (S.hub !== hub) return;
        S.hubState = 'connected';
        refreshConnUI();
        try {
          hub.invoke('JoinSession', S.sessionId, 'scanner', S.key).then((st) => {
            if (S.hub === hub && st) applyState(st);
          }).catch(() => { /* 轮询兜底 */ });
        } catch (e) { /* ignore */ }
        schedulePollSoon(0);
      },
      close: () => {
        if (S.hub !== hub) return;
        hub.__handlers = null;
        S.hub = null;
        S.hubState = 'disconnected';
        refreshConnUI();
        if (S.workspaceActive && S.sessionId) scheduleHubRetry(4000);
      },
    };
    hub.__handlers = handlers;
    try {
      hub.on('StateUpdated', handlers.state);
      hub.on('Reconnecting', handlers.reconnecting);
      hub.on('Reconnected', handlers.reconnected);
      hub.on('Close', handlers.close);
    } catch (e) { /* ignore */ }
    hub.start().then(() => {
      if (S.hub !== hub) {
        try { const pr = hub.stop(); if (pr && typeof pr.catch === 'function') pr.catch(() => { /* ignore */ }); } catch (e) { /* ignore */ }
        return;
      }
      S.hubState = 'connected';
      refreshConnUI();
      try {
        hub.invoke('JoinSession', S.sessionId, 'scanner', S.key).then((st) => {
          if (S.hub === hub && st) applyState(st);
        }).catch(() => { /* 轮询兜底 */ });
      } catch (e) { /* ignore */ }
    }).catch(() => {
      if (S.hub !== hub) return;
      hub.__handlers = null;
      S.hub = null;
      S.hubState = 'disconnected';
      refreshConnUI();
      if (S.workspaceActive && S.sessionId) scheduleHubRetry(4000);
    });
  }

  /* ------------------------------ 事件绑定 / 初始化 ------------------------------ */
  function bindConnectUI() {
    if (D.tabLink) D.tabLink.addEventListener('click', () => { switchTab('link'); setConnectError('', ''); });
    if (D.tabRoom) D.tabRoom.addEventListener('click', () => { switchTab('room'); setConnectError('', ''); });
    if (D.tabLink) D.tabLink.addEventListener('keydown', (e) => { if (e.key === 'ArrowRight' || e.key === 'ArrowDown') { e.preventDefault(); switchTab('room'); if (D.tabRoom) D.tabRoom.focus(); } });
    if (D.tabRoom) D.tabRoom.addEventListener('keydown', (e) => { if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') { e.preventDefault(); switchTab('link'); if (D.tabLink) D.tabLink.focus(); } });

    if (D.roomInput) {
      D.roomInput.addEventListener('input', () => {
        const v = D.roomInput.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 16);
        if (D.roomInput.value !== v) D.roomInput.value = v;
        setConnectError('', '');
      });
      D.roomInput.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        if (D.keyInput && !D.keyInput.value.trim()) { D.keyInput.focus(); return; }
        handleManualConnect();
      });
    }
    if (D.keyInput) {
      D.keyInput.addEventListener('input', () => {
        const v = D.keyInput.value.replace(/\s+/g, '');
        if (D.keyInput.value !== v) D.keyInput.value = v;
        setConnectError('', '');
      });
      D.keyInput.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        handleManualConnect();
      });
    }
    if (D.linkInput) {
      D.linkInput.addEventListener('input', () => setConnectError('', ''));
      D.linkInput.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        handleManualConnect();
      });
    }
    if (D.btnConnectManual) D.btnConnectManual.addEventListener('click', handleManualConnect);
    if (D.soundToggle) {
      D.soundToggle.addEventListener('click', () => {
        S.muted = !S.muted;
        try { localStorage.setItem(MUTE_STORE, S.muted ? '1' : '0'); } catch (e) { /* ignore */ }
        updateSoundButton();
        syncVoiceMute();
        if (!S.muted) playSound('click');
        showHint(S.muted ? '音效已关闭' : '音效已开启', 'info', 1500, 'mute');
      });
    }
    if (D.btnFinishReconnect) D.btnFinishReconnect.addEventListener('click', () => resetToConnect('请扫描显示端新的连接二维码，或粘贴连接链接，开始下一班次。'));
    if (D.btnAbandonedReconnect) D.btnAbandonedReconnect.addEventListener('click', () => resetToConnect('请扫描显示端新的连接二维码，或粘贴连接链接重新加入。'));
  }

  function bindCameraUI() {
    const connectStart = D.connectCamOverlay ? D.connectCamOverlay.querySelector('[data-cam-start]') : null;
    const jobStart = D.jobCamOverlay ? D.jobCamOverlay.querySelector('[data-cam-start]') : null;
    if (connectStart) connectStart.addEventListener('click', (e) => { e.preventDefault(); userStartCamera(connectCam); });
    if (jobStart) jobStart.addEventListener('click', (e) => { e.preventDefault(); userStartCamera(jobCam); });
    if (D.connectCamSwitch) D.connectCamSwitch.addEventListener('click', () => switchCamera(connectCam));
    if (D.connectCamStop) D.connectCamStop.addEventListener('click', () => { stopCamera(connectCam); showHint('摄像头已停止，可随时重新开启或手动连接', 'info', 1800, 'cam-stop'); });
    if (D.jobCamSwitch) D.jobCamSwitch.addEventListener('click', () => switchCamera(jobCam));
    if (D.jobCamStop) D.jobCamStop.addEventListener('click', () => { stopCamera(jobCam); showHint('摄像头已停止，可用下方手动输入继续作业', 'info', 2200, 'cam-stop'); });
  }

  function bindJobUI() {
    if (D.manualForm) {
      D.manualForm.addEventListener('submit', (e) => {
        e.preventDefault();
        handleManualSubmit();
      });
    }
    if (D.manualClear) {
      D.manualClear.addEventListener('click', () => {
        D.manualInput.value = '';
        setPendingHintIfAny();
        try { D.manualInput.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
      });
    }
    if (D.fbClose) D.fbClose.addEventListener('click', hideFeedback);
    if (D.fbRetry) D.fbRetry.addEventListener('click', retryPendingAction);
    if (D.fbReconnect) D.fbReconnect.addEventListener('click', () => resetToConnect('请重新扫描显示端的连接二维码，或粘贴新的连接链接。'));
    if (D.numericConfirm) D.numericConfirm.addEventListener('click', () => {
      if (S.sending && S.pending && S.pending.type === 'numeric') return;
      requestNumericSubmit();
    });
    if (D.numericClose) D.numericClose.addEventListener('click', closeNumericModal);
    if (D.numericReopen) D.numericReopen.addEventListener('click', reopenNumericModal);
    if (D.numericBackdrop) D.numericBackdrop.addEventListener('click', closeNumericModal);
    if (D.eventToastClose) D.eventToastClose.addEventListener('click', hideEventToast);
    if (D.keypad) {
      D.keypad.addEventListener('click', (e) => {
        const btn = e.target && e.target.closest ? e.target.closest('.key') : null;
        if (!btn || !D.keypad.contains(btn)) return;
        if (S.view !== 'job' || !S.numeric.key || !S.numeric.open) return;
        const k = btn.dataset.key;
        if (k === 'clear') keypadClear();
        else if (k === 'back') keypadBackspace();
        else if (/^[0-9]$/.test(k || '')) applyDigit(k);
      });
    }
    if (D.numericFields) {
      // 点击数字格任意位置 → 切换当前聚焦格（输入框为 readonly，不弹系统键盘）
      D.numericFields.addEventListener('pointerdown', (e) => {
        const field = e.target && e.target.closest ? e.target.closest('.num-field') : null;
        if (!field || !D.numericFields.contains(field)) return;
        const n = S.numeric;
        if (!n.key) return;
        const key = field.dataset.key;
        if (key && n.activeKey !== key) {
          n.activeKey = key;
          updateNumericUI();
        }
      });
      // 兼容键盘触发的 click（以及程序化 click）：同样切换当前聚焦格
      D.numericFields.addEventListener('click', (e) => {
        const field = e.target && e.target.closest ? e.target.closest('.num-field') : null;
        if (!field || !D.numericFields.contains(field)) return;
        const n = S.numeric;
        if (!n.key) return;
        const key = field.dataset.key;
        if (key && n.activeKey !== key) {
          n.activeKey = key;
          updateNumericUI();
        }
      });
      D.numericFields.addEventListener('input', (e) => {
        const input = e.target && e.target.closest ? e.target.closest('.num-input') : null;
        if (!input || !D.numericFields.contains(input)) return;
        const n = S.numeric;
        if (!n.key) return;
        const key = input.dataset.key;
        const f = n.fields.find((x) => x.key === key);
        if (!f) return;
        const v = String(input.value || '').replace(/[^0-9]/g, '').slice(0, f.maxLength);
        if (input.value !== v) input.value = v;
        n.values[key] = v;
        n.error = '';
        D.numericCard.classList.remove('is-invalid');
        n.activeKey = key;
        const idx = n.fields.findIndex((x) => x.key === key);
        let jumpTo = null;
        if (v.length >= f.maxLength) {
          const next = n.fields.slice(idx + 1).find((x) => !(n.values[x.key] || '').length);
          if (next) { n.activeKey = next.key; jumpTo = next.key; }
        }
        updateNumericUI();
        if (jumpTo) {
          const nextInput = numInputs().find((el) => el.dataset.key === jumpTo);
          if (nextInput && nextInput !== input) {
            try { nextInput.focus({ preventScroll: true }); } catch (err) { /* ignore */ }
          }
        }
      });
      D.numericFields.addEventListener('focusin', (e) => {
        const input = e.target && e.target.closest ? e.target.closest('.num-input') : null;
        if (!input) return;
        const n = S.numeric;
        if (!n.key) return;
        const key = input.dataset.key;
        if (n.activeKey !== key) {
          n.activeKey = key;
          updateNumericUI();
        }
      });
      D.numericFields.addEventListener('keydown', (e) => {
        const input = e.target && e.target.closest ? e.target.closest('.num-input') : null;
        if (!input) return;
        if (e.key === 'Enter') {
          e.preventDefault();
          const n = S.numeric;
          if (!n.key) return;
          const complete = n.fields.length > 0 && n.fields.every((f) => (n.values[f.key] || '').length >= f.maxLength);
          if (complete) requestNumericSubmit();
          else {
            const missing = n.fields.filter((f) => (n.values[f.key] || '').length < f.maxLength);
            const anyEmpty = missing.some((f) => !(n.values[f.key] || '').length);
            n.error = anyEmpty
              ? ('还有 ' + missing.length + ' 项未填写，请补全后再确认。')
              : ('还有 ' + missing.length + ' 项位数不足，请填满后再确认。');
            updateNumericUI();
            showHint('请先填完所有数字项，再确认提交', 'warn', 2000, 'num-missing');
          }
        }
      });
    }
    // 实体键盘输入（桌面）：弹层打开时，数字键 / 退格 / 回车 直接驱动九宫格数字；
    // 焦点在手动输入条或连接表单时完全不拦截，保证 HID 扫码枪键盘楔入与手动输入照常工作。
    document.addEventListener('keydown', (e) => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
      if (S.view !== 'job' || !S.numeric.key || !S.numeric.open) return;
      const t = e.target;
      const tag = t && t.tagName ? String(t.tagName).toUpperCase() : '';
      if (e.key === 'Escape') { e.preventDefault(); closeNumericModal(); return; }
      const inNumeric = !!(t && t.closest && t.closest('#numericFields'));
      const isFormField = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || !!(t && t.isContentEditable);
      if (isFormField && !inNumeric) return;
      if (e.key === 'Enter') {
        if (inNumeric) return; // 输入格自己的 keydown 已处理（并 preventDefault）
        if (t && t.closest && t.closest('#numericClose, #numericReopen')) return; // 关闭按钮走原生点击
        e.preventDefault();
        requestNumericSubmit();
        return;
      }
      if (e.key === 'Backspace') { e.preventDefault(); keypadBackspace(); return; }
      if (/^[0-9]$/.test(e.key)) { e.preventDefault(); applyDigit(e.key); return; }
    });
    if (D.orderCard) {
      D.orderCard.addEventListener('error', (e) => {
        const t = e.target;
        if (!t || t.tagName !== 'IMG' || t.dataset.fallback === '1') return;
        t.dataset.fallback = '1';
        t.style.display = 'none';
        const wrap = t.parentElement;
        if (wrap) {
          const fb = wrap.querySelector('.order-thumb-fallback');
          if (fb) fb.hidden = false;
        }
      }, true);
    }
  }

  function setPendingHintIfAny() {
    // 输入框清空无需额外提示；若已有待重试操作，轻提示仍可重试
    if (S.pending && S.pending.retryable) showHint('上一次操作仍可点击「重试」，不会重复扣款', 'info', 1800, 'retry-still');
  }

  function bindMisc() {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && S.workspaceActive && !S.pollStopped) {
        refreshConnUI();
        schedulePollSoon(0);
      }
    });
    window.addEventListener('online', () => {
      refreshConnUI();
      if (S.workspaceActive && !S.pollStopped) schedulePollSoon(0);
    });
    window.addEventListener('offline', () => refreshConnUI());
    window.addEventListener('pagehide', () => {
      stopCamera(connectCam);
      stopCamera(jobCam);
    });
  }

  function initFromUrl() {
    const cfg = (window.PACKSORT_SCAN && typeof window.PACKSORT_SCAN === 'object') ? window.PACKSORT_SCAN : {};
    let qRoom = '';
    let qKey = '';
    try {
      const sp = new URLSearchParams(window.location.search);
      qKey = String(sp.get('k') || '').trim();
      qRoom = String(sp.get('room') || sp.get('roomCode') || '').trim().toUpperCase();
    } catch (e) { /* ignore */ }
    const urlRoom = String(cfg.roomCode != null ? cfg.roomCode : qRoom).trim().toUpperCase();
    const urlKey = String(cfg.key != null ? cfg.key : qKey).trim();
    if (urlRoom && urlKey) {
      D.roomInput.value = urlRoom;
      D.keyInput.value = urlKey;
      switchTab('room');
      joinTarget({ roomCode: urlRoom, key: urlKey }, 'url');
      return;
    }
    if (urlRoom || urlKey) {
      D.roomInput.value = urlRoom;
      D.keyInput.value = urlKey;
      switchTab('room');
      setConnectError('error', '连接链接不完整：缺少房间码或设备密钥。请重新扫描显示端的连接二维码，或在下方手动填写。');
      return;
    }
    /* R5：裸入口 / 扫码端入口不再自动恢复旧会话 —— 之前这里会直接用 sessionStorage 里的旧房间
       join 回上一局（甚至已结算的旧班次），让「重新扫码连接」看起来连的总是之前的对局。
       进行中的对局刷新时地址栏仍保留 /Scan/ROOM?k=KEY，会走上面的 urlRoom && urlKey 分支重新加入；
       点「重新扫码连接」/ 结束本班后则一律回到全新的连接页，必须扫/粘贴新的连接二维码。 */
    clearSavedSession();
    switchTab('link');
  }

  function init() {
    for (const id of DOM_IDS) D[id] = document.getElementById(id);

    // R4：尽早补载 common.js（若视图已直接引入则空操作），确保首个 AI 事件到达前 PS.voice 就绪。
    ensureVoiceLib();

    connectCam = makeCamera(D.connectVideo, 'connect');
    jobCam = makeCamera(D.jobVideo, 'job');
    connectCam.onChange = () => updateCamUI(connectCam);
    jobCam.onChange = () => updateCamUI(jobCam);

    initAudio();
    bindConnectUI();
    bindCameraUI();
    bindJobUI();
    bindMisc();

    resetNumericState();
    updateSoundButton();
    switchTab('link');
    updateCamUI(connectCam);
    updateCamUI(jobCam);
    setBusyUI();
    refreshConnUI();

    S.clockTimer = setInterval(updateClock, 500);
    S.uiTimer = setInterval(refreshConnUI, 500);
    S.incidentTickTimer = setInterval(tickIncidentTimer, 250);

    initFromUrl();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
