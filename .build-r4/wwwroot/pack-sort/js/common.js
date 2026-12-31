/* ==========================================================================
   AURORA PACKFLOW — shared client helpers (sound / toast / modal / api / fx)
   Loaded by the display page and the scanner page before their own scripts.
   ========================================================================== */
(function () {
  'use strict';

  const PS = window.PS || (window.PS = {});
  const AUDIO_DIR = '/pack-sort/audio/';
  const SOUND_KEY = 'packflow.sound';

  /* ----------------------------- tiny dom utils ---------------------------- */
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  function esc(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function el(html) {
    const tpl = document.createElement('template');
    tpl.innerHTML = String(html).trim();
    return tpl.content.firstElementChild;
  }

  function money(value) {
    const n = Number(value);
    if (!isFinite(n)) return '¥0.00';
    return (n < 0 ? '-¥' : '¥') + Math.abs(n).toFixed(2);
  }

  function signedMoney(value) {
    const n = Number(value) || 0;
    return (n > 0 ? '+' : n < 0 ? '-' : '') + '¥' + Math.abs(n).toFixed(2);
  }

  function pad2(n) { return String(Math.max(0, Math.floor(n))).padStart(2, '0'); }

  function fmtClock(totalSeconds) {
    const s = Math.max(0, Math.floor(Number(totalSeconds) || 0));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const sec = s % 60;
    return h > 0 ? h + ':' + pad2(m) + ':' + pad2(sec) : pad2(m) + ':' + pad2(sec);
  }

  function toDate(v) {
    if (!v) return null;
    if (v instanceof Date) return v;
    // ASP.NET may emit DateTime without a trailing Z; treat as UTC if no zone.
    let s = String(v);
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?$/.test(s)) s += 'Z';
    const d = new Date(s);
    return isNaN(d.getTime()) ? null : d;
  }

  function fmtTime(v) {
    const d = toDate(v);
    return d ? pad2(d.getHours()) + ':' + pad2(d.getMinutes()) : '—';
  }

  function fmtDateTime(v) {
    const d = toDate(v);
    if (!d) return '—';
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }

  function fmtDate(v) {
    const d = toDate(v);
    if (!d) return '—';
    return d.getFullYear() + '.' + pad2(d.getMonth() + 1) + '.' + pad2(d.getDate());
  }

  function clamp(n, a, b) { return Math.min(b, Math.max(a, n)); }

  /** Build the API URL for a barcode image. Never print the raw value in text. */
  function barcodeUrl(text, mw, h) {
    return '/PackSort/Barcode?text=' + encodeURIComponent(text) + '&mw=' + (mw || 2) + '&h=' + (h || 150);
  }

  /** Small helper for building class strings. */
  function cls() {
    return Array.prototype.slice.call(arguments).filter(Boolean).join(' ');
  }

  PS.$ = $;
  PS.$$ = $$;
  PS.esc = esc;
  PS.el = el;
  PS.money = money;
  PS.signedMoney = signedMoney;
  PS.fmtClock = fmtClock;
  PS.fmtTime = fmtTime;
  PS.fmtDate = fmtDate;
  PS.fmtDateTime = fmtDateTime;
  PS.toDate = toDate;
  PS.clamp = clamp;
  PS.barcodeUrl = barcodeUrl;
  PS.cls = cls;

  /* --------------------------------- api ---------------------------------- */
  const API_ROOT = '/PackSort/api';
  const csrfToken = (function () {
    const m = document.querySelector('meta[name="csrf-token"], input[name="__RequestVerificationToken"]');
    return m ? (m.getAttribute('content') || m.value || '') : '';
  })();

  async function api(path, opts) {
    const o = opts || {};
    const init = {
      method: o.method || (o.body !== undefined ? 'POST' : 'GET'),
      credentials: 'same-origin',
      headers: { 'Accept': 'application/json' }
    };
    if (o.body !== undefined) {
      init.headers['Content-Type'] = 'application/json';
      init.body = typeof o.body === 'string' ? o.body : JSON.stringify(o.body);
    }
    if (csrfToken && init.method !== 'GET') init.headers['RequestVerificationToken'] = csrfToken;
    if (o.signal) init.signal = o.signal;

    let res;
    try {
      res = await fetch(API_ROOT + path, init);
    } catch (err) {
      const e = new Error('网络连接中断，请检查服务后重试');
      e.status = 0; e.cause = err; e.network = true;
      throw e;
    }

    let data = null;
    const text = await res.text();
    if (text) {
      try { data = JSON.parse(text); } catch (_) { data = null; }
    }
    if (!res.ok || (data && data.ok === false)) {
      const e = new Error((data && (data.message || data.error || data.title)) || ('请求失败（' + res.status + '）'));
      e.status = res.status;
      e.data = data;
      if (res.status === 401) e.unauthorized = true;
      throw e;
    }
    return data == null ? {} : data;
  }

  PS.api = api;
  PS.apiGet = function (path, opts) { return api(path, Object.assign({ method: 'GET' }, opts || {})); };
  PS.apiPost = function (path, body, opts) { return api(path, Object.assign({ method: 'POST', body: body === undefined ? {} : body }, opts || {})); };

  /* -------------------------------- sound ---------------------------------- */
  const SOUND_GAIN = {
    click: 0.34, connect: 0.82, scan_ok: 0.72, scan_error: 0.78, label_ok: 0.7,
    order_complete: 0.86, deduction: 0.8, settlement: 0.92,
    event_alert: 0.55, event_bonus: 0.6, event_fail: 0.52
  };
  const sound = (function () {
    let enabled = true;
    try {
      const saved = window.localStorage.getItem(SOUND_KEY);
      if (saved === '0') enabled = false;
    } catch (_) { /* storage may be unavailable */ }

    const pools = Object.create(null);
    let unlocked = false;

    function ensure(name) {
      if (!SOUND_GAIN[name]) return null;
      if (!pools[name]) pools[name] = [];
      return pools[name];
    }

    function make(name) {
      const a = new Audio(AUDIO_DIR + name + '.wav');
      a.preload = 'auto';
      a.volume = SOUND_GAIN[name];
      try { a.load(); } catch (_) { /* noop */ }
      return a;
    }

    // Warm the cache once the DOM is ready (no playback).
    function preload() {
      Object.keys(SOUND_GAIN).forEach(function (name) {
        const pool = ensure(name);
        if (!pool.length) pool.push(make(name));
      });
    }

    function unlock() {
      if (unlocked) return;
      unlocked = true;
      // One muted play/pause inside a user gesture unlocks later programmatic playback.
      Object.keys(SOUND_GAIN).forEach(function (name) {
        const pool = ensure(name);
        if (!pool.length) pool.push(make(name));
        const a = pool[0];
        try { a.muted = true; const p = a.play(); if (p && p.catch) p.catch(function () {}); a.pause(); a.currentTime = 0; setTimeout(function () { a.muted = false; }, 40); } catch (_) { /* noop */ }
      });
    }

    /** Play a sound; returns the Audio element (or null if muted/unknown). */
    function play(name, opts) {
      const o = opts || {};
      if (!enabled || !SOUND_GAIN[name]) return null;
      const pool = ensure(name);
      let a = null;
      for (let i = 0; i < pool.length; i++) {
        if (pool[i].ended || pool[i].paused || pool[i].currentTime === 0) { a = pool[i]; break; }
      }
      if (!a) {
        if (pool.length < 4) { a = make(name); pool.push(a); }
        else { a = pool[0]; }
      }
      try {
        a.muted = false;
        a.currentTime = 0;
        a.volume = SOUND_GAIN[name] * (o.gain == null ? 1 : o.gain);
        const p = a.play();
        if (p && p.catch) p.catch(function () { /* autoplay policy — ignore */ });
      } catch (_) { /* noop */ }
      return a;
    }

    function setEnabled(v) {
      enabled = !!v;
      try { window.localStorage.setItem(SOUND_KEY, enabled ? '1' : '0'); } catch (_) { /* noop */ }
      if (!enabled) {
        Object.keys(pools).forEach(function (k) { pools[k].forEach(function (a) { try { a.pause(); } catch (_) {} }); });
        try { if (window.speechSynthesis) window.speechSynthesis.cancel(); } catch (_) { /* noop */ }
      } else {
        unlock();
        play('click');
      }
      return enabled;
    }

    return {
      play: play,
      setEnabled: setEnabled,
      isEnabled: function () { return enabled; },
      toggle: function () { return setEnabled(!enabled); },
      unlock: unlock,
      preload: preload
    };
  })();
  PS.sound = sound;

  /* ------------------------- AI voice announcements ------------------------ */
  // Reads AI dispatch event alerts / bonuses / failures with the browser's
  // speechSynthesis (zh-CN). It obeys the same sound switch as the SFX, and
  // dedupes by event key through localStorage so the display and the scanner
  // open on the same device announce each event only once.
  const voice = (function () {
    const DEDUPE_PREFIX = 'packsort.voice.dedupe.';
    const DEDUPE_TTL = 15000;
    const memorySeen = Object.create(null);
    let voices = [];
    window.__psVoiceLog = window.__psVoiceLog || [];

    function supported() {
      return typeof window.speechSynthesis !== 'undefined' && typeof window.SpeechSynthesisUtterance !== 'undefined';
    }
    function loadVoices() {
      try { voices = window.speechSynthesis.getVoices() || []; } catch (_) { voices = []; }
    }
    if (supported()) {
      loadVoices();
      try { window.speechSynthesis.addEventListener('voiceschanged', loadVoices); } catch (_) { try { window.speechSynthesis.onvoiceschanged = loadVoices; } catch (_) { /* noop */ } }
    }
    function pickVoice() {
      if (!voices.length) loadVoices();
      const zh = voices.filter(function (v) {
        return /^zh([-_]|$)/i.test(v.lang || '') || /Chinese|中文|普通话|Xiaoxiao|Yunxi|Yunyang|Huihui|Kangkang/i.test(v.name || '');
      });
      return zh.find(function (v) { return /zh[-_]CN/i.test(v.lang || ''); }) || zh[0] || null;
    }
    function clean(text) {
      return String(text == null ? '' : text)
        .replace(/PS[A-Z]+:[A-Za-z0-9_\-]+/g, '')
        .replace(/[\r\n]+/g, ' ')
        .replace(/\s{2,}/g, ' ')
        .trim();
    }
    function log(entry) {
      try {
        const arr = window.__psVoiceLog;
        if (arr && arr.length < 80) arr.push(entry);
      } catch (_) { /* noop */ }
    }
    function firstSeen(key) {
      if (!key) return true;
      const now = Date.now();
      if (memorySeen[key] && now - memorySeen[key] < DEDUPE_TTL) return false;
      try {
        const raw = window.localStorage.getItem(DEDUPE_PREFIX + key);
        if (raw && now - Number(raw) < DEDUPE_TTL) { memorySeen[key] = now; return false; }
        window.localStorage.setItem(DEDUPE_PREFIX + key, String(now));
      } catch (_) { /* storage may be unavailable */ }
      memorySeen[key] = now;
      return true;
    }
    function stop() {
      try { if (supported()) window.speechSynthesis.cancel(); } catch (_) { /* noop */ }
    }
    /**
     * speak(text, {key, rate, pitch, volume}) → true when handed to speechSynthesis.
     * opts.key enables the cross-tab dedupe; without it every call is attempted.
     */
    function speak(text, opts) {
      const o = opts || {};
      const cleanText = clean(text);
      if (!cleanText) return false;
      const base = { key: o.key || '', text: cleanText, at: Date.now() };
      if (!sound.isEnabled()) { log(Object.assign({ deduped: false, spoken: false, reason: 'muted' }, base)); return false; }
      if (!supported()) { log(Object.assign({ deduped: false, spoken: false, reason: 'unsupported' }, base)); return false; }
      if (o.key && !firstSeen(o.key)) { log(Object.assign({ deduped: true, spoken: false }, base)); return false; }
      let u;
      try {
        u = new window.SpeechSynthesisUtterance(cleanText);
        u.lang = o.lang || 'zh-CN';
        u.rate = o.rate == null ? 1.04 : o.rate;
        u.pitch = o.pitch == null ? 1.02 : o.pitch;
        u.volume = o.volume == null ? 0.95 : o.volume;
        const v = pickVoice();
        if (v) u.voice = v;
        // A newer announcement replaces the previous one instead of queueing up.
        try { window.speechSynthesis.cancel(); } catch (_) { /* noop */ }
        window.speechSynthesis.speak(u);
        log(Object.assign({ deduped: false, spoken: true }, base));
        return true;
      } catch (_) {
        log(Object.assign({ deduped: false, spoken: false, reason: 'error' }, base));
        return false;
      }
    }
    /** Read a newly arrived AI dispatch event. Dedupe key is the event seq, shared by both clients. */
    function speakEvent(sessionId, event) {
      if (!event) return false;
      const type = String(event.type || '');
      if (type !== 'event_alert' && type !== 'event_bonus' && type !== 'event_fail') return false;
      const seq = event.seq != null ? event.seq : ((event.atUtc || '') + '|' + (event.title || ''));
      const key = 'ev:' + (sessionId || '') + ':' + seq;
      const title = String(event.title || '').trim();
      const message = String(event.message || '').trim();
      return speak(title ? (message ? title + '。' + message : title) : message, { key: key, rate: 1.04 });
    }
    /** Optional direct announcement of an active incident (state-driven fallback). */
    function speakIncident(sessionId, incident) {
      if (!incident || !incident.id) return false;
      const key = 'incident:' + (sessionId || '') + ':' + incident.id;
      const text = ['AI 突发事件', incident.title, incident.message].filter(Boolean).join('，');
      return speak(text, { key: key, rate: 1.03 });
    }
    return { supported: supported, speak: speak, speakEvent: speakEvent, speakIncident: speakIncident, stop: stop, clean: clean };
  })();
  PS.voice = voice;

  /* -------------------------------- toasts --------------------------------- */
  const toastState = { items: [] };

  function dismissToast(node) {
    if (!node || node.__leaving) return;
    node.__leaving = true;
    node.classList.add('is-leaving');
    const idx = toastState.items.indexOf(node);
    if (idx >= 0) toastState.items.splice(idx, 1);
    setTimeout(function () { if (node.parentNode) node.parentNode.removeChild(node); }, 320);
  }

  /**
   * PS.toast({type:'success'|'error'|'info'|'gold', title, message, amount, icon, duration})
   */
  function toast(opts) {
    const o = opts || {};
    const type = o.type || 'info';
    const host = $('#psToasts');
    if (!host) return null;
    // Keep the stack tidy.
    while (toastState.items.length >= 4) dismissToast(toastState.items[0]);

    const icons = { success: 'bi-check-lg', error: 'bi-exclamation-triangle-fill', info: 'bi-info-circle-fill', gold: 'bi-stars' };
    const duration = o.duration == null ? (type === 'error' ? 5200 : 3900) : o.duration;
    const node = el(
      '<div class="ps-toast type-' + esc(type) + '" role="' + (type === 'error' ? 'alert' : 'status') + '" style="--dur:' + duration + 'ms">' +
        '<div class="t-icon"><i class="bi ' + esc(o.icon || icons[type] || icons.info) + '"></i></div>' +
        '<div class="t-body">' +
          '<div class="t-title"><span>' + esc(o.title || '') + '</span>' + (o.amount ? '<span class="t-amount">' + esc(o.amount) + '</span>' : '') + '</div>' +
          (o.message ? '<div class="t-msg">' + esc(o.message) + '</div>' : '') +
        '</div>' +
        '<button type="button" class="t-close" aria-label="关闭提示"><i class="bi bi-x-lg"></i></button>' +
      '</div>'
    );
    node.querySelector('.t-close').addEventListener('click', function () { dismissToast(node); });
    host.appendChild(node);
    toastState.items.push(node);
    let timer = 0;
    if (duration > 0) {
      timer = setTimeout(function () { dismissToast(node); }, duration);
      node.addEventListener('mouseenter', function () { clearTimeout(timer); });
      node.addEventListener('mouseleave', function () { timer = setTimeout(function () { dismissToast(node); }, 1500); });
    }
    return node;
  }
  PS.toast = toast;

  /* -------------------------------- modals --------------------------------- */
  /**
   * PS.modal({title, text|html, icon, tone, actions:[{label, value, class, icon}], dismissible})
   * Resolves with the chosen action's `value` (or null on backdrop / Esc).
   */
  function modal(opts) {
    const o = opts || {};
    return new Promise(function (resolve) {
      const actions = (o.actions && o.actions.length) ? o.actions : [{ label: '知道了', value: true, class: 'btn-primary' }];
      const dismissible = o.dismissible !== false;
      const prevFocus = document.activeElement;
      const backdrop = el(
        '<div class="ps-modal-backdrop" role="presentation">' +
          '<div class="ps-modal" role="dialog" aria-modal="true" aria-label="' + esc(o.title || '提示') + '">' +
            (o.icon ? '<div class="modal-icon"' + (o.tone === 'danger' ? ' style="background:rgba(255,112,120,.12);color:#ff7078"' : o.tone === 'success' ? ' style="background:rgba(98,227,179,.12);color:#62e3b3"' : '') + '><i class="bi ' + esc(o.icon) + '"></i></div>' : '') +
            '<h3>' + esc(o.title || '') + '</h3>' +
            (o.html ? '<div class="ps-modal-body">' + o.html + '</div>' : (o.text ? '<p>' + esc(o.text) + '</p>' : '')) +
            '<div class="ps-modal-actions">' +
              actions.map(function (a, i) {
                return '<button type="button" class="btn ' + esc(a.class || (i === actions.length - 1 ? 'btn-primary' : 'btn-ghost')) + '" data-mi="' + i + '">' +
                  (a.icon ? '<i class="bi ' + esc(a.icon) + '"></i>' : '') + esc(a.label || '确定') + '</button>';
              }).join('') +
            '</div>' +
          '</div>' +
        '</div>'
      );

      let done = false;
      function finish(value) {
        if (done) return;
        done = true;
        document.removeEventListener('keydown', onKey, true);
        backdrop.style.opacity = '0';
        backdrop.style.transition = 'opacity .18s ease';
        setTimeout(function () {
          if (backdrop.parentNode) backdrop.parentNode.removeChild(backdrop);
          if (document.body.classList.contains('ps-modal-open') && !document.querySelector('.ps-modal-backdrop')) {
            document.body.classList.remove('ps-modal-open');
          }
        }, 190);
        if (prevFocus && typeof prevFocus.focus === 'function') { try { prevFocus.focus({ preventScroll: true }); } catch (_) {} }
        resolve(value);
      }
      function onKey(e) {
        if (e.key === 'Escape' && dismissible) { e.preventDefault(); finish(null); }
        if (e.key === 'Tab') {
          const focusables = $$('button, [href], input, select, textarea', backdrop).filter(function (n) { return !n.disabled && n.offsetParent !== null; });
          if (!focusables.length) return;
          const first = focusables[0], last = focusables[focusables.length - 1];
          if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
          else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
        }
      }
      backdrop.addEventListener('mousedown', function (e) {
        if (e.target === backdrop && dismissible) finish(null);
      });
      backdrop.addEventListener('click', function (e) {
        const btn = e.target.closest('[data-mi]');
        if (!btn) return;
        const a = actions[Number(btn.getAttribute('data-mi'))];
        finish(a ? (a.value === undefined ? true : a.value) : null);
      });
      document.addEventListener('keydown', onKey, true);
      document.body.appendChild(backdrop);
      document.body.classList.add('ps-modal-open');
      const firstBtn = $$('button', backdrop)[0];
      if (firstBtn) { try { firstBtn.focus({ preventScroll: true }); } catch (_) {} }
    });
  }
  PS.modal = modal;

  /* ------------------------------- confetti -------------------------------- */
  function confetti(count, opts) {
    const o = opts || {};
    const layer = $('#fxLayer');
    if (!layer) return;
    const colors = o.colors || ['#f0b35e', '#62e3b3', '#f5e6c8', '#7ab6ff', '#ff9da2', '#c9a7ff'];
    const n = Math.min(90, count || 46);
    for (let i = 0; i < n; i++) {
      const c = document.createElement('i');
      const size = 5 + Math.random() * 7;
      c.className = 'confetti';
      c.style.left = (Math.random() * 100) + '%';
      c.style.width = size + 'px';
      c.style.height = (o.ribbon ? size * 2.4 : size * (0.5 + Math.random())) + 'px';
      c.style.background = colors[i % colors.length];
      c.style.borderRadius = Math.random() > 0.6 ? '50%' : '1.5px';
      c.style.setProperty('--dur', (2100 + Math.random() * 1800) + 'ms');
      c.style.setProperty('--delay', (Math.random() * 420) + 'ms');
      c.style.setProperty('--drift', ((Math.random() - 0.5) * 240) + 'px');
      c.style.setProperty('--spin', (Math.random() * 900 - 450) + 'deg');
      layer.appendChild(c);
      setTimeout(function () { if (c.parentNode) c.parentNode.removeChild(c); }, 4700);
    }
  }
  PS.confetti = confetti;

  /* --------------------------- misc browser helpers ------------------------ */
  function query(name) {
    try { return new URLSearchParams(window.location.search).get(name); } catch (_) { return null; }
  }
  function prefersReducedMotion() {
    try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (_) { return false; }
  }
  /** Restart a CSS animation class on an element. */
  function replay(node, className) {
    if (!node) return;
    node.classList.remove(className);
    void node.offsetWidth;
    node.classList.add(className);
  }
  /** Debounce helper. */
  function debounce(fn, ms) {
    let t = 0;
    return function () {
      const args = arguments, self = this;
      clearTimeout(t);
      t = setTimeout(function () { fn.apply(self, args); }, ms || 200);
    };
  }
  async function copyText(text) {
    try {
      if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(text); return true; }
    } catch (_) { /* fall through */ }
    try {
      const ta = document.createElement('textarea');
      ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select(); const ok = document.execCommand('copy'); document.body.removeChild(ta);
      return ok;
    } catch (_) { return false; }
  }

  PS.query = query;
  PS.prefersReducedMotion = prefersReducedMotion;
  PS.replay = replay;
  PS.debounce = debounce;
  PS.copyText = copyText;

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { sound.preload(); });
  } else {
    sound.preload();
  }
})();
