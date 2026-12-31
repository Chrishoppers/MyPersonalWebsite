/* ==========================================================================
 * EIDOLON · 人格星图管理控制台
 * 原生 JS（IIFE / strict mode），无任何第三方依赖。
 * 数据来源：/api/mbti/admin/*（同源 fetch + Cookie）。
 * 安全约定：所有服务端 / 用户内容一律经 esc() 转义后才允许进入 innerHTML；
 *           纯文本提示一律使用 textContent；数值进入样式前统一 clamp / toNum。
 * ========================================================================== */
(function () {
    'use strict';

    var root = document.getElementById('mbtiAdmin');
    if (!root) return;
    if (root.getAttribute('data-mbta-ready') === '1') return;
    root.setAttribute('data-mbta-ready', '1');

    var API = '/api/mbti/admin';
    var TABS = ['overview', 'sessions', 'users', 'ai', 'settings'];
    var ICON_MODE = { standard: 'bi-compass', full: 'bi-stars', ai: 'bi-cpu' };
    var TONE_MODE = { standard: 'cyan', full: 'violet', ai: 'gold' };
    var SOURCE_META = {
        site: { label: '站点', tone: 'cyan' },
        'local-demo': { label: '本地演示', tone: 'violet' },
        assessment: { label: '测评用户', tone: 'muted' }
    };
    var STEP_LABELS = {
        report: '报告解读',
        question: '智能出题',
        followup: '边界追问',
        profile: '人格画像'
    };
    var QUESTION_TYPE_LABELS = {
        mbti: '倾向题',
        attention: '效度题',
        followup: '追问',
        cross: '跨体系题'
    };
    var FLAG_REASON_LABELS = {
        too_fast: '作答过快',
        fast: '偏快作答',
        long_pause: '长时间停顿',
        attention_missed: '效度题未通过',
        straightline: '连续同选'
    };
    var STAGE_LABELS = { core: '核心作答', followup: '追问阶段' };
    var VISIBILITY_LABELS = { public: '所有人可见', members: '仅登录用户可见', private: '仅自己可见' };
    var RARITY_TONE = { SSR: 'gold', SR: 'violet', R: 'muted' };
    var VALIDITY_LEVEL_LABELS = { high: '高可信', medium: '中可信', low: '低可信' };
    var TYPE_NAMES = {
        INTJ: '建筑师', INTP: '逻辑学家', ENTJ: '指挥官', ENTP: '辩论家',
        INFJ: '提倡者', INFP: '调停者', ENFJ: '主人公', ENFP: '竞选者',
        ISTJ: '物流师', ISFJ: '守卫者', ESTJ: '总经理', ESFJ: '执政官',
        ISTP: '鉴赏家', ISFP: '探险家', ESTP: '企业家', ESFP: '表演者'
    };
    var TOAST_ICONS = {
        success: 'bi-check-circle-fill',
        error: 'bi-x-octagon-fill',
        warning: 'bi-exclamation-triangle-fill',
        info: 'bi-info-circle-fill'
    };
    var REDUCED_MQ = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;

    var state = {
        activeTab: 'overview',
        dashboard: null,
        dashboardLoading: true,
        dashboardError: null,
        dashboardSeq: 0,
        refreshing: false,
        sessions: {
            search: '', mode: '', status: '', userId: 0, page: 1, pageSize: 20,
            items: [], total: 0, loaded: false, loading: true, error: null,
            users: [], totalUsers: 0, usersWithSessions: 0, dataOwners: 0,
            seq: 0, searchTimer: null
        },
        users: { search: '', filter: 'all', page: 1, pageSize: 8 },
        ai: { search: '', onlyFailed: false },
        chart: { metric: 'sessions', data: [], geom: null, raf: 0 },
        drawer: {
            open: false, publicId: null, data: null, loading: false, error: null,
            seq: 0, trigger: null
        },
        answerFilter: { search: '', onlyFlagged: false },
        settingsDirty: false,
        titleModalOpen: false,
        titleReturnFocus: null,
        confirmModalOpen: false,
        confirmResolver: null,
        confirmReturnFocus: null,
        authRedirecting: false
    };

    /* ------------------------------ 基础工具 ------------------------------ */

    var ESC_MAP = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

    function esc(value) {
        if (value === null || value === undefined) return '';
        return String(value).replace(/[&<>"']/g, function (ch) { return ESC_MAP[ch]; });
    }

    function toNum(value, fallback) {
        if (typeof value === 'number') return isFinite(value) ? value : (fallback === undefined ? 0 : fallback);
        if (value === null || value === undefined || value === '') return fallback === undefined ? 0 : fallback;
        var n = Number(value);
        return isFinite(n) ? n : (fallback === undefined ? 0 : fallback);
    }

    function clamp(n, min, max) {
        n = toNum(n);
        return Math.max(min, Math.min(max, n));
    }

    function byId(id) { return document.getElementById(id); }

    function prefersReduced() { return !!(REDUCED_MQ && REDUCED_MQ.matches); }

    function scrollBehavior() { return prefersReduced() ? 'auto' : 'smooth'; }

    function fmtInt(value) {
        return Math.round(toNum(value)).toLocaleString('en-US');
    }

    function fmtScore(value) {
        var n = toNum(value);
        return Math.abs(n - Math.round(n)) < 0.05 ? String(Math.round(n)) : n.toFixed(1);
    }

    function fmtMoney(value) {
        var n = toNum(value);
        if (n === 0) return '¥0.00';
        var abs = Math.abs(n);
        if (abs < 0.01) return '¥' + n.toFixed(4);
        if (abs < 1) return '¥' + n.toFixed(3);
        return '¥' + n.toFixed(2);
    }

    function fmtPrice(value) {
        return toNum(value).toFixed(2);
    }

    function fmtMs(value, zeroText) {
        var n = toNum(value);
        if (n <= 0) return zeroText === undefined ? '—' : zeroText;
        if (n < 1000) return Math.round(n) + ' ms';
        return (n / 1000).toFixed(n >= 10000 ? 1 : 2) + ' s';
    }

    function fmtWeight(value) {
        var n = toNum(value, 1);
        if (Math.abs(n - Math.round(n)) < 0.001) return String(Math.round(n));
        return n.toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
    }

    function fmtPct(value, digits) {
        return toNum(value).toFixed(digits === undefined ? 1 : digits) + '%';
    }

    /** 服务端返回的 ISO 时间为北京时间偏移（+08:00），直接按字面展示，避免浏览器时区换算。 */
    function isoParts(iso) {
        if (!iso) return null;
        var s = String(iso);
        var m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?/.exec(s);
        if (m) return { y: m[1], mo: m[2], d: m[3], h: m[4], mi: m[5], s: m[6] || '00' };
        // 兼容后端旧版中文时间格式，例如「2026年12月19日 11:13」。
        m = /^(\d{4})年(\d{1,2})月(\d{1,2})日\s*(\d{1,2}):(\d{2})(?::(\d{2}))?/.exec(s);
        if (!m) return null;
        var pad = function (v) { return String(v).length < 2 ? '0' + v : String(v); };
        return { y: m[1], mo: pad(m[2]), d: pad(m[3]), h: pad(m[4]), mi: m[5], s: m[6] || '00' };
    }

    function fmtFull(iso) {
        var p = isoParts(iso);
        return p ? p.y + '-' + p.mo + '-' + p.d + ' ' + p.h + ':' + p.mi : '—';
    }

    function fmtShort(iso) {
        var p = isoParts(iso);
        return p ? p.mo + '-' + p.d + ' ' + p.h + ':' + p.mi : '—';
    }

    function initialOf(name) {
        var s = String(name === null || name === undefined ? '' : name).trim();
        if (!s) return '探';
        var first = Array.from(s)[0];
        return /[a-z]/i.test(first) ? first.toUpperCase() : first;
    }

    function shortId(id) {
        var s = String(id === null || id === undefined ? '' : id);
        if (s.length <= 14) return s;
        return s.slice(0, 8) + '…' + s.slice(-4);
    }

    function sourceMeta(source) {
        return SOURCE_META[source] || { label: source ? String(source) : '未知来源', tone: 'muted' };
    }

    function modeMeta(mode) {
        return {
            label: mode === 'standard' ? '标准版' : mode === 'full' ? '完整版' : mode === 'ai' ? 'AI 智能体' : '测评',
            tone: TONE_MODE[mode] || 'muted',
            icon: ICON_MODE[mode] || 'bi-circle'
        };
    }

    function stepLabel(step) {
        var raw = String(step === null || step === undefined ? '' : step);
        return STEP_LABELS[raw] || raw || '调用';
    }

    function questionTypeLabel(type) {
        return QUESTION_TYPE_LABELS[type] || String(type || '');
    }

    function stageLabel(stage) {
        return STAGE_LABELS[stage] || String(stage || '');
    }

    function flagReasonLabel(raw) {
        var s = String(raw === null || raw === undefined ? '' : raw).trim();
        if (!s) return '已标记异常';
        return s.split(/[,;|]/).map(function (p) { p = p.trim(); return FLAG_REASON_LABELS[p] || p; }).filter(Boolean).join(' · ') || s;
    }

    function validityTone(score, level) {
        if (level === 'high' || level === 'medium' || level === 'low') {
            return level === 'high' ? 'green' : level === 'medium' ? 'gold' : 'red';
        }
        var n = toNum(score);
        return n >= 85 ? 'green' : n >= 70 ? 'gold' : 'red';
    }

    function validityDefaultLabel(score) {
        var n = toNum(score);
        return n >= 85 ? '高可信' : n >= 70 ? '中可信' : '低可信';
    }

    function hasValidity(score, label) {
        return !!label || toNum(score) > 0;
    }

    /* ------------------------------ 可复用片段 ------------------------------ */

    function modeBadge(mode, label) {
        var m = modeMeta(mode);
        return '<span class="mbta-badge mbta-badge-' + m.tone + ' mbta-mode-badge"><i class="bi ' + m.icon + '" aria-hidden="true"></i>' + esc(label || m.label) + '</span>';
    }

    function validityBadge(score, label, level) {
        var tone = validityTone(score, level);
        var text = label || validityDefaultLabel(score);
        return '<span class="mbta-validity mbta-validity-' + tone + '"><strong>' + esc(fmtScore(score)) + '</strong><span>' + esc(text) + '</span></span>';
    }

    function statusBadge(item) {
        var isVoided = !!(item && item.isVoided);
        var completed = !!(item && item.status === 'completed');
        var terminated = !!(item && item.status === 'terminated');
        var isTimeoutVoid = isVoided && item.voidSource === 'timeout';
        var tone = isVoided ? 'red' : completed ? 'green' : terminated ? 'red' : 'cyan';
        var text = isVoided ? (isTimeoutVoid ? '超时撤回' : '已撤回') : completed ? '已完成' : terminated ? 'AI 风控终止' : '进行中';
        var deleted = !!(item && item.userDeleted);
        return '<span class="mbta-status mbta-status-' + tone + '"><span class="mbta-status-dot" aria-hidden="true"></span>' + text + '</span>' +
            (deleted ? '<span class="mbta-user-deleted-pill" title="用户已从本人账户删除该场数据"><i class="bi bi-person-dash" aria-hidden="true"></i>用户已删除</span>' : '');
    }

    function sourceBadge(source) {
        var m = sourceMeta(source);
        return '<span class="mbta-badge mbta-badge-' + m.tone + ' mbta-badge-xs">' + esc(m.label) + '</span>';
    }

    function rarityBadge(rarity) {
        var r = String(rarity === null || rarity === undefined ? '' : rarity).toUpperCase();
        if (!r) return '';
        return '<span class="mbta-rarity mbta-rarity-' + (RARITY_TONE[r] || 'muted') + '">' + esc(r) + '</span>';
    }

    function engineBadge(engine, model) {
        var live = engine === 'deepseek';
        var text = live ? '实时模型' : '本地引擎';
        var modelText = model ? '<span class="mbta-engine-model">' + esc(model) + '</span>' : '';
        return '<span class="mbta-engine-tag ' + (live ? 'mbta-engine-tag-live' : 'mbta-engine-tag-local') + '"><span class="mbta-status-dot" aria-hidden="true"></span>' + text + '</span>' + modelText;
    }

    function emptyStateHtml(opts) {
        opts = opts || {};
        return '<div class="mbta-state' + (opts.small ? ' mbta-state-sm' : '') + '">' +
            '<span class="mbta-state-icon" aria-hidden="true"><i class="bi ' + (opts.icon || 'bi-stars') + '"></i></span>' +
            '<h4 class="mbta-state-title">' + esc(opts.title || '暂无数据') + '</h4>' +
            '<p class="mbta-state-text">' + esc(opts.text || '') + '</p>' +
            (opts.action ? '<button type="button" class="mbta-btn mbta-btn-ghost mbta-btn-sm" data-mbta-action="' + esc(opts.action) + '"><i class="bi bi-arrow-clockwise" aria-hidden="true"></i>' + esc(opts.actionLabel || '重试') + '</button>' : '') +
            '</div>';
    }

    function errorStateHtml(message, action, label) {
        return '<div class="mbta-state mbta-state-error" role="alert">' +
            '<span class="mbta-state-icon" aria-hidden="true"><i class="bi bi-cloud-slash"></i></span>' +
            '<h4 class="mbta-state-title">数据暂时无法抵达</h4>' +
            '<p class="mbta-state-text">' + esc(message || '请求失败，请稍后重试。') + '</p>' +
            '<button type="button" class="mbta-btn mbta-btn-ghost mbta-btn-sm" data-mbta-action="' + esc(action || 'retry-dashboard') + '"><i class="bi bi-arrow-clockwise" aria-hidden="true"></i>' + esc(label || '重新加载') + '</button>' +
            '</div>';
    }

    function pagerItems(page, totalPages) {
        if (totalPages <= 7) {
            var all = [];
            for (var i = 1; i <= totalPages; i++) all.push(i);
            return all;
        }
        var set = {};
        set[1] = true; set[totalPages] = true; set[page] = true;
        if (page - 1 >= 1) set[page - 1] = true;
        if (page + 1 <= totalPages) set[page + 1] = true;
        if (page <= 3) { set[2] = true; set[3] = true; set[4] = true; }
        if (page >= totalPages - 2) { set[totalPages - 1] = true; set[totalPages - 2] = true; set[totalPages - 3] = true; }
        var nums = Object.keys(set).map(Number).filter(function (n) { return n >= 1 && n <= totalPages; }).sort(function (a, b) { return a - b; });
        var out = [];
        nums.forEach(function (n, idx) {
            if (idx > 0 && n - nums[idx - 1] > 1) out.push('gap');
            out.push(n);
        });
        return out;
    }

    function pagerButtonsHtml(page, totalPages, dataAttr) {
        if (!(totalPages > 1)) return '';
        var items = pagerItems(page, totalPages);
        var html = '<button type="button" class="mbta-page-btn mbta-page-nav" ' + dataAttr + '="' + (page - 1) + '" aria-label="上一页"' + (page <= 1 ? ' disabled' : '') + '><i class="bi bi-chevron-left" aria-hidden="true"></i></button>';
        items.forEach(function (it) {
            if (it === 'gap') { html += '<span class="mbta-page-gap" aria-hidden="true">…</span>'; return; }
            if (it === page) {
                html += '<button type="button" class="mbta-page-btn mbta-is-current" ' + dataAttr + '="' + it + '" aria-current="page" aria-label="第 ' + it + ' 页">' + it + '</button>';
            } else {
                html += '<button type="button" class="mbta-page-btn" ' + dataAttr + '="' + it + '" aria-label="第 ' + it + ' 页">' + it + '</button>';
            }
        });
        html += '<button type="button" class="mbta-page-btn mbta-page-nav" ' + dataAttr + '="' + (page + 1) + '" aria-label="下一页"' + (page >= totalPages ? ' disabled' : '') + '><i class="bi bi-chevron-right" aria-hidden="true"></i></button>';
        return html;
    }

    function setButtonBusy(btn, busy, busyLabel) {
        if (!btn) return;
        if (busy) {
            if (!btn.getAttribute('data-mbta-orig')) btn.setAttribute('data-mbta-orig', btn.innerHTML);
            btn.disabled = true;
            btn.classList.add('mbta-is-busy');
            btn.setAttribute('aria-busy', 'true');
            if (busyLabel) {
                btn.innerHTML = '<span class="mbta-spinner mbta-spinner-sm" aria-hidden="true"></span><span>' + esc(busyLabel) + '</span>';
            }
        } else {
            btn.disabled = false;
            btn.classList.remove('mbta-is-busy');
            btn.removeAttribute('aria-busy');
            var orig = btn.getAttribute('data-mbta-orig');
            if (orig !== null) {
                btn.innerHTML = orig;
                btn.removeAttribute('data-mbta-orig');
            }
        }
    }

    function focusIfLost(selectors) {
        var ae = document.activeElement;
        // 已关闭弹窗 / 抽屉中的残留焦点视为“已丢失”，避免焦点停留在不可见控件上。
        var inClosedOverlay = !!(ae && (
            (refs.titleModal && refs.titleModal.contains(ae) && !state.titleModalOpen) ||
            (refs.confirmModal && refs.confirmModal.contains(ae) && !state.confirmModalOpen) ||
            (refs.drawerLayer && refs.drawerLayer.contains(ae) && !state.drawer.open)
        ));
        if (ae && ae !== document.body && root.contains(ae) && !inClosedOverlay) return;
        var list = selectors || [];
        for (var i = 0; i < list.length; i++) {
            var els = root.querySelectorAll(list[i]);
            for (var j = 0; j < els.length; j++) {
                var el = els[j];
                if (el.closest && el.closest('[hidden]')) continue;
                try { el.focus({ preventScroll: true }); } catch (e) { continue; }
                if (document.activeElement === el) return;
            }
        }
        var activeTabBtn = root.querySelector('.mbta-tab.mbta-is-active');
        if (activeTabBtn) { try { activeTabBtn.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
    }

    /* ------------------------------ Toast ------------------------------ */

    function toast(message, type, opts) {
        var wrap = byId('mbtaToasts');
        if (!wrap) return;
        type = type || 'info';
        var existing = wrap.querySelectorAll('.mbta-toast');
        if (existing.length >= 4) {
            for (var i = 0; i < existing.length - 3; i++) existing[i].remove();
        }
        var el = document.createElement('div');
        el.className = 'mbta-toast mbta-toast-' + type;
        el.setAttribute('role', type === 'error' ? 'alert' : 'status');

        var icon = document.createElement('span');
        icon.className = 'mbta-toast-icon';
        icon.setAttribute('aria-hidden', 'true');
        var iconInner = document.createElement('i');
        iconInner.className = 'bi ' + (TOAST_ICONS[type] || TOAST_ICONS.info);
        icon.appendChild(iconInner);

        var body = document.createElement('div');
        body.className = 'mbta-toast-body';
        var p = document.createElement('p');
        p.className = 'mbta-toast-msg';
        p.textContent = String(message === null || message === undefined ? '' : message);
        body.appendChild(p);

        var close = document.createElement('button');
        close.type = 'button';
        close.className = 'mbta-toast-close';
        close.setAttribute('aria-label', '关闭提示');
        var closeIcon = document.createElement('i');
        closeIcon.className = 'bi bi-x-lg';
        closeIcon.setAttribute('aria-hidden', 'true');
        close.appendChild(closeIcon);

        el.appendChild(icon);
        el.appendChild(body);
        el.appendChild(close);
        wrap.appendChild(el);
        requestAnimationFrame(function () { el.classList.add('mbta-is-in'); });

        var timer = null;
        function dismiss() {
            if (!el.isConnected || el.classList.contains('mbta-is-leaving')) return;
            clearTimeout(timer);
            el.classList.remove('mbta-is-in');
            el.classList.add('mbta-is-leaving');
            setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, prefersReduced() ? 0 : 260);
        }
        close.addEventListener('click', dismiss);
        timer = setTimeout(dismiss, (opts && opts.duration) || (type === 'error' ? 5600 : 3400));
    }

    /* ------------------------------ API 封装 ------------------------------ */

    function ApiError(message, info) {
        this.name = 'ApiError';
        this.message = message || '请求失败';
        info = info || {};
        this.status = info.status || 0;
        this.code = info.code || '';
        this.network = !!info.network;
        this.parse = !!info.parse;
    }
    ApiError.prototype = Object.create(Error.prototype);
    ApiError.prototype.constructor = ApiError;

    function notifyAuthLost(message) {
        toast(message || '登录状态已失效，请重新登录', 'error');
        if (state.authRedirecting) return;
        state.authRedirecting = true;
        setTimeout(function () {
            var ret = encodeURIComponent(location.pathname + location.search);
            location.href = '/Auth/Login?returnUrl=' + ret;
        }, 1500);
    }

    async function api(url, options) {
        options = options || {};
        var method = String(options.method || 'GET').toUpperCase();
        var init = {
            method: method,
            credentials: 'same-origin',
            headers: { 'Accept': 'application/json' }
        };
        if (options.body !== undefined) {
            init.headers['Content-Type'] = 'application/json';
            init.body = JSON.stringify(options.body);
        }
        var res;
        try {
            res = await fetch(url, init);
        } catch (err) {
            throw new ApiError('网络连接失败，请检查网络后重试', { network: true });
        }
        var raw = '';
        try { raw = await res.text(); } catch (err) { raw = ''; }
        var data = null;
        var parseError = false;
        if (raw) {
            try { data = JSON.parse(raw); } catch (err) { parseError = true; }
        }
        if (res.status === 401 || res.status === 403) {
            var authMsg = (data && typeof data.message === 'string' && data.message) || (res.status === 403 ? '当前账号无管理员权限，请重新登录' : '登录状态已失效，请重新登录');
            notifyAuthLost(authMsg);
            throw new ApiError(authMsg, { status: res.status });
        }
        if (parseError) {
            throw new ApiError('服务返回了无法解析的数据（HTTP ' + res.status + '），请稍后重试', { status: res.status, parse: true });
        }
        if (!res.ok) {
            throw new ApiError((data && typeof data.message === 'string' && data.message) || ('请求失败（HTTP ' + res.status + '）'), { status: res.status });
        }
        if (data && data.success === false) {
            throw new ApiError((typeof data.message === 'string' && data.message) || '操作未成功，请稍后重试', { status: res.status });
        }
        return data || {};
    }

    /* ------------------------------ 状态与地址 ------------------------------ */

    function syncUrl() {
        try {
            var url = new URL(window.location.href);
            if (state.drawer.open && state.drawer.publicId) url.searchParams.set('session', state.drawer.publicId);
            else url.searchParams.delete('session');
            url.hash = state.activeTab === 'overview' ? '' : state.activeTab;
            var next = url.pathname + (url.searchParams.toString() ? '?' + url.searchParams.toString() : '') + url.hash;
            var cur = location.pathname + location.search + location.hash;
            if (next !== cur) history.replaceState(null, '', next);
        } catch (err) { /* URL API 不可用时忽略，不影响页面功能 */ }
    }

    function updateTabBadges() {
        setTabBadge('sessions', state.sessions.loaded ? state.sessions.total : null);
        setTabBadge('users', state.dashboard && Array.isArray(state.dashboard.users) ? state.dashboard.users.length : null);
    }

    function setTabBadge(tab, count) {
        var el = byId('mbtaTabCount-' + tab);
        if (!el) return;
        if (count === null || count === undefined) { el.hidden = true; el.textContent = ''; return; }
        el.textContent = count > 999 ? '999+' : String(count);
        el.hidden = !(count > 0);
        el.setAttribute('aria-label', '共 ' + count + ' 项');
    }

    function activateTab(tab, opts) {
        opts = opts || {};
        if (TABS.indexOf(tab) === -1) tab = 'overview';
        var changed = state.activeTab !== tab;
        state.activeTab = tab;
        var tabs = root.querySelectorAll('[data-mbta-tab]');
        Array.prototype.forEach.call(tabs, function (btn) {
            var on = btn.getAttribute('data-mbta-tab') === tab;
            btn.classList.toggle('mbta-is-active', on);
            btn.setAttribute('aria-selected', on ? 'true' : 'false');
            btn.tabIndex = on ? 0 : -1;
        });
        TABS.forEach(function (name) {
            var panel = byId('mbtaPanel-' + name);
            if (panel) panel.hidden = name !== tab;
        });
        if (!opts.initial) {
            syncUrl();
            if (changed && opts.scroll !== false) {
                var tabBar0 = root.querySelector('.mbta-tabs');
                if (tabBar0) {
                    var top = tabBar0.getBoundingClientRect().top + window.pageYOffset;
                    if (window.pageYOffset > top + 40) window.scrollTo({ top: Math.max(0, top - 76), behavior: scrollBehavior() });
                }
            }
        }
        // 窄屏下标签栏可横向滚动：切换分区后把当前标签滚入可视区域。
        var tabBarScroll = root.querySelector('.mbta-tabs');
        var activeTabBtn = root.querySelector('.mbta-tab.mbta-is-active');
        if (tabBarScroll && activeTabBtn && tabBarScroll.scrollWidth > tabBarScroll.clientWidth + 1) {
            var targetLeft = activeTabBtn.offsetLeft - (tabBarScroll.clientWidth - activeTabBtn.offsetWidth) / 2;
            try { tabBarScroll.scrollTo({ left: Math.max(0, targetLeft), behavior: (opts.initial || prefersReduced()) ? 'auto' : 'smooth' }); } catch (e) { tabBarScroll.scrollLeft = Math.max(0, targetLeft); }
        }
        if (tab === 'overview') scheduleChartDraw();
        if (tab === 'settings') setSettingsDirtyUi();
        // 每次进入记录 / 总览时重新拉取，确保管理员看到其他用户刚刚完成的新测评。
        if (!opts.initial && opts.refresh !== false) {
            if (tab === 'sessions') loadSessions({ silent: true });
            if (tab === 'overview') loadDashboard({ silent: true });
        }
    }

    /* ======================================================================
     * 总览
     * ====================================================================== */

    function mkOption(value, label, current) {
        return '<option value="' + esc(value) + '"' + (String(current) === String(value) ? ' selected' : '') + '>' + esc(label) + '</option>';
    }

    function overviewSkeletonHtml() {
        return '<div class="mbta-initial-skel" aria-hidden="true">' +
            '<div class="mbta-skel-kpis">' +
            new Array(11).join('<div class="mbta-skel mbta-skel-kpi"></div>') +
            '</div>' +
            '<div class="mbta-grid"><div class="mbta-skel mbta-skel-chart mbta-span-8"></div><div class="mbta-skel mbta-skel-chart mbta-span-4"></div></div>' +
            '<div class="mbta-grid"><div class="mbta-skel mbta-skel-chart mbta-span-4"></div><div class="mbta-skel mbta-skel-chart mbta-span-8"></div></div>' +
            '</div><p class="mbta-loading-line" role="status"><span class="mbta-spinner" aria-hidden="true"></span> 正在接入星图数据…</p>';
    }

    function kpiGridHtml(s, ai) {
        s = s || {};
        ai = ai || {};
        var total = toNum(s.totalSessions);
        var completed = toNum(s.completedSessions);
        var aiLive = ai.live === true;
        var cards = [
            {
                label: '测评总数', value: fmtInt(total), suffix: '', icon: 'bi-collection', tone: 'violet',
                sub: '完成 ' + fmtInt(s.completedSessions) + ' · 进行中 ' + fmtInt(s.inProgress) + ' · 终止 ' + fmtInt(s.terminatedSessions || 0) + ' · 已撤回 ' + fmtInt(s.voidedSessions)
            },
            {
                label: '完成率', value: fmtScore(s.completionRate), suffix: '%', icon: 'bi-pie-chart', tone: 'cyan',
                sub: total > 0 ? '已完成 ' + fmtInt(completed) + ' / 有效 ' + fmtInt(total) + ' 场' : '暂无有效测评场次'
            },
            {
                label: '平均可信度', value: completed > 0 ? fmtScore(s.avgValidity) : '—', suffix: completed > 0 ? '/ 100' : '', icon: 'bi-shield-check', tone: 'green',
                sub: completed > 0 ? '基于 ' + fmtInt(completed) + ' 份已完成报告' : '暂无已完成报告'
            },
            {
                label: '本周活跃探索者', value: fmtInt(s.weeklyActiveUsers), suffix: '', icon: 'bi-people', tone: 'cyan',
                sub: '本周 ' + fmtInt(s.weeklySessions) + ' 场 · 今日 ' + fmtInt(s.todaySessions) + ' 场'
            },
            {
                label: 'AI 智能体场次', value: fmtInt(s.aiModeSessions), suffix: '', icon: 'bi-robot', tone: 'gold',
                sub: '累计完成测评的探索者 ' + fmtInt(s.totalExplorers) + ' 人'
            },
            {
                label: '实时模型调用', value: fmtInt(s.liveCalls), suffix: '', icon: 'bi-broadcast', tone: 'violet',
                sub: aiLive ? ('失败 ' + fmtInt(s.failedCalls) + ' 次 · 本地兜底 ' + fmtInt(s.localReportCalls)) : ('本地兜底 ' + fmtInt(s.localReportCalls) + ' 次 · 未配置密钥')
            },
            {
                label: 'Token 总量', value: fmtInt(s.totalTokens), suffix: '', icon: 'bi-hexagon-half', tone: 'cyan',
                sub: '输入 ' + fmtInt(s.promptTokens) + ' · 输出 ' + fmtInt(s.completionTokens)
            },
            {
                label: '估算成本', value: fmtMoney(s.totalCost), suffix: '', icon: 'bi-coin', tone: 'gold',
                sub: '实时模型估算值 · 仅供参考'
            },
            {
                label: '公开头衔数', value: fmtInt(s.totalTitles), suffix: '', icon: 'bi-award', tone: 'violet',
                sub: '公开档案 ' + fmtInt(s.publicProfiles) + ' 份'
            },
            {
                label: 'AI 星钥可用', value: fmtInt(s.unlockedAi), suffix: '', icon: 'bi-key', tone: 'green',
                sub: '完成标准版 / 完整版可解锁 AI 智能体'
            }
        ];
        return '<div class="mbta-kpis" role="list" aria-label="核心指标">' + cards.map(function (c, i) {
            var idx = (i + 1 < 10 ? '0' : '') + (i + 1);
            return '<article class="mbta-kpi mbta-kpi-' + c.tone + '" role="listitem">' +
                '<div class="mbta-kpi-top"><span class="mbta-kpi-icon" aria-hidden="true"><i class="bi ' + c.icon + '"></i></span><span class="mbta-kpi-label">' + esc(c.label) + '</span><span class="mbta-kpi-idx" aria-hidden="true">' + idx + '</span></div>' +
                '<div class="mbta-kpi-value">' + esc(c.value) + (c.suffix ? '<small>' + esc(c.suffix) + '</small>' : '') + '</div>' +
                '<p class="mbta-kpi-sub">' + esc(c.sub) + '</p>' +
                '</article>';
        }).join('') + '</div>';
    }

    function chartSub(metric) {
        return metric === 'tokens'
            ? '柱：每日 Token 消耗（左轴） · 线：每日调用次数（右轴）'
            : '柱：每日测评场次 · 线：每日已完成场次（左轴）';
    }

    function chartLegendHtml(metric) {
        if (metric === 'tokens') {
            return '<span class="mbta-legend-item"><span class="mbta-legend-swatch mbta-legend-swatch-cyan" aria-hidden="true"></span>Token 消耗 · 左轴</span>' +
                '<span class="mbta-legend-item"><span class="mbta-legend-line mbta-legend-line-cyan" aria-hidden="true"></span>调用次数 · 右轴</span>' +
                '<span class="mbta-legend-note">按北京时间自然日汇总 · 仅统计实时模型</span>';
        }
        return '<span class="mbta-legend-item"><span class="mbta-legend-swatch mbta-legend-swatch-violet" aria-hidden="true"></span>测评场次</span>' +
            '<span class="mbta-legend-item"><span class="mbta-legend-line mbta-legend-line-green" aria-hidden="true"></span>已完成场次</span>' +
            '<span class="mbta-legend-note">按北京时间自然日汇总 · 含进行中与已完成</span>';
    }

    function overviewChartsHtml(d) {
        var daily = Array.isArray(d.daily) ? d.daily : [];
        var sumSessions = 0, sumCompleted = 0, sumTokens = 0, sumCost = 0, sumCalls = 0;
        daily.forEach(function (x) {
            sumSessions += toNum(x.sessions);
            sumCompleted += toNum(x.completed);
            sumTokens += toNum(x.tokens);
            sumCost += toNum(x.cost);
            sumCalls += toNum(x.calls);
        });
        var metric = state.chart.metric === 'tokens' ? 'tokens' : 'sessions';
        return '<div class="mbta-grid mbta-overview-charts">' +
            '<section class="mbta-card mbta-chart-card mbta-span-8" aria-labelledby="mbtaTrendTitle">' +
            '<div class="mbta-card-head mbta-chart-head">' +
            '<div><div class="mbta-card-kicker">TEMPORAL SIGNAL</div><h3 class="mbta-card-title" id="mbtaTrendTitle">近 14 天测评趋势</h3><p class="mbta-card-sub" id="mbtaChartSub">' + esc(chartSub(metric)) + '</p></div>' +
            '<div class="mbta-seg" role="group" aria-label="趋势指标切换">' +
            '<button type="button" class="mbta-seg-btn' + (metric === 'sessions' ? ' mbta-is-active' : '') + '" data-mbta-metric="sessions" aria-pressed="' + (metric === 'sessions') + '">测评场次</button>' +
            '<button type="button" class="mbta-seg-btn' + (metric === 'tokens' ? ' mbta-is-active' : '') + '" data-mbta-metric="tokens" aria-pressed="' + (metric === 'tokens') + '">Token 消耗</button>' +
            '</div>' +
            '</div>' +
            '<div class="mbta-chart-summary">' +
            '<span class="mbta-summary-chip"><span class="mbta-dot mbta-dot-violet" aria-hidden="true"></span>近 14 天场次 <b>' + fmtInt(sumSessions) + '</b></span>' +
            '<span class="mbta-summary-chip"><span class="mbta-dot mbta-dot-green" aria-hidden="true"></span>已完成 <b>' + fmtInt(sumCompleted) + '</b></span>' +
            '<span class="mbta-summary-chip"><span class="mbta-dot mbta-dot-cyan" aria-hidden="true"></span>Token <b>' + fmtInt(sumTokens) + '</b></span>' +
            '<span class="mbta-summary-chip"><span class="mbta-dot mbta-dot-gold" aria-hidden="true"></span>成本 <b>' + fmtMoney(sumCost) + '</b></span>' +
            '<span class="mbta-summary-chip mbta-summary-chip-soft"><span class="mbta-dot mbta-dot-cyan" aria-hidden="true"></span>调用 <b>' + fmtInt(sumCalls) + '</b></span>' +
            '</div>' +
            '<div class="mbta-chart-area" data-mbta-chart-area>' +
            '<div id="mbtaTrendChart" class="mbta-chart-svg-host"></div>' +
            '<div class="mbta-chart-tip" id="mbtaChartTip" hidden></div>' +
            '</div>' +
            '<div class="mbta-chart-legend" id="mbtaChartLegend">' + chartLegendHtml(metric) + '</div>' +
            '</section>' +
            '<section class="mbta-card mbta-mode-card mbta-span-4" aria-labelledby="mbtaModeTitle">' +
            modeCardInner(d) +
            '</section>' +
            '</div>';
    }

    function modeCardInner(d) {
        var modes = Array.isArray(d.modeDistribution) ? d.modeDistribution : [];
        var total = 0;
        modes.forEach(function (m) { total += toNum(m.count); });
        var C = 2 * Math.PI * 68;
        var acc = 0;
        var donut = modes.map(function (m) {
            var count = toNum(m.count);
            if (count <= 0 || total <= 0) return '';
            var frac = count / total;
            var len = frac * C;
            var gap = 3;
            var dash = Math.max(0, len - gap);
            var off = -acc;
            acc += len;
            var cls = ['standard', 'full', 'ai'].indexOf(m.mode) !== -1 ? m.mode : 'other';
            return '<circle class="mbta-donut-seg mbta-donut-' + cls + '" cx="100" cy="100" r="68" fill="none" stroke-width="16" stroke-dasharray="' + dash.toFixed(2) + ' ' + (C - dash).toFixed(2) + '" stroke-dashoffset="' + off.toFixed(2) + '" transform="rotate(-90 100 100)"></circle>';
        }).join('');
        var rows = modes.map(function (m) {
            var count = toNum(m.count);
            var completed = toNum(m.completed);
            var pct = total > 0 ? count / total * 100 : 0;
            var cls = ['standard', 'full', 'ai'].indexOf(m.mode) !== -1 ? m.mode : 'other';
            var label = m.label || modeMeta(m.mode).label;
            return '<li class="mbta-mode-row">' +
                '<div class="mbta-mode-row-top"><span class="mbta-mode-name"><span class="mbta-dot mbta-dot-' + cls + '" aria-hidden="true"></span>' + esc(label) + '</span><span class="mbta-mode-count"><b>' + fmtInt(count) + '</b> 场 · ' + pct.toFixed(1) + '%</span></div>' +
                '<div class="mbta-mode-row-bar" aria-hidden="true"><span class="mbta-mode-fill mbta-mode-fill-' + cls + '" style="width:' + clamp(pct, 0, 100).toFixed(1) + '%"></span></div>' +
                '<div class="mbta-mode-row-sub">已完成 ' + fmtInt(completed) + ' 场' + (count > 0 ? ' · 完成率 ' + fmtInt(completed / count * 100) + '%' : '') + '</div>' +
                '</li>';
        }).join('');
        return '<div class="mbta-card-head"><div><div class="mbta-card-kicker">MODE SPECTRUM</div><h3 class="mbta-card-title" id="mbtaModeTitle">模式分布</h3><p class="mbta-card-sub">按有效测评场次统计 · 已撤回记录不计入</p></div></div>' +
            '<div class="mbta-donut-wrap">' +
            '<div class="mbta-donut">' +
            '<svg viewBox="0 0 200 200" role="img" aria-label="三种测评模式的场次分布环形图">' +
            '<circle cx="100" cy="100" r="68" fill="none" stroke="rgba(148,163,255,.1)" stroke-width="16"></circle>' + donut +
            '</svg>' +
            '<div class="mbta-donut-center"><strong>' + fmtInt(total) + '</strong><span>有效场次</span></div>' +
            '</div>' +
            '</div>' +
            '<ul class="mbta-mode-legend">' + rows + '</ul>' +
            (total > 0 ? '' : '<p class="mbta-mode-empty">暂无有效测评场次，模式分布将在首场测评后出现。</p>');
    }

    function aiStatusCardHtml(d, mode) {
        d = d || {};
        var ai = d.ai || {};
        var s = d.stats || {};
        var live = ai.live === true;
        var isWide = mode === 'ai';
        var suffix = isWide ? 'ai' : 'ov';
        var model = live ? (ai.model || '—') : '心象推演引擎';
        var endpoint = live ? (ai.endpointHost || '—') : '未启用（本地推演）';
        var priceIn = fmtPrice(ai.inputPricePerMillion);
        var priceOut = fmtPrice(ai.outputPricePerMillion);
        var questionTimeout = toNum(ai.timeoutSeconds) || 75;
        var reportTimeout = toNum(ai.reportTimeoutSeconds) || 150;
        var avgLatency = toNum(s.avgLatencyMs);
        var statsHtml = [
            { k: '实时调用', v: fmtInt(s.liveCalls), sub: '累计全部调用' },
            { k: '失败调用', v: fmtInt(s.failedCalls), sub: '含超时与格式错误', danger: toNum(s.failedCalls) > 0 },
            { k: '本地兜底', v: fmtInt(s.localReportCalls), sub: '零 Token 消耗' },
            { k: '平均延迟', v: avgLatency > 0 ? fmtMs(avgLatency) : '—', sub: '实时模型调用' },
            { k: 'Token 总量', v: fmtInt(s.totalTokens), sub: '输入 + 输出' },
            { k: '估算成本', v: fmtMoney(s.totalCost), sub: '仅供参考' }
        ].map(function (x) {
            return '<div class="mbta-engine-stat' + (x.danger ? ' mbta-is-danger' : '') + '"><span class="mbta-engine-stat-k">' + esc(x.k) + '</span><strong class="mbta-engine-stat-v">' + esc(x.v) + '</strong><span class="mbta-engine-stat-sub">' + esc(x.sub) + '</span></div>';
        }).join('');
        var statement = live
            ? '<div class="mbta-engine-statement mbta-engine-statement-live"><i class="bi bi-broadcast-pin" aria-hidden="true"></i><p>实时大模型已接管 AI 智能体出题与报告解读；调用失败时自动降级为本地心象推演引擎，保证测评可用。</p></div>'
            : '<div class="mbta-engine-statement mbta-engine-statement-local"><i class="bi bi-cpu" aria-hidden="true"></i><p>当前为本地心象推演引擎兜底（未配置模型密钥），Token 消耗为 0。</p></div>';
        var priceNote = live
            ? '计费说明：输入 <b>¥' + priceIn + '</b> / 百万 tokens，输出 <b>¥' + priceOut + '</b> / 百万 tokens；成本为估算值，仅供参考。'
            : '当前为本地兜底，不产生实时模型费用。已配置单价：输入 <b>¥' + priceIn + '</b> / 百万 tokens，输出 <b>¥' + priceOut + '</b> / 百万 tokens（仅实时模型调用时计费，成本为估算值）。';
        return '<section class="mbta-card mbta-engine ' + (live ? 'mbta-engine-live' : 'mbta-engine-local') + (isWide ? ' mbta-engine-wide' : '') + '" aria-labelledby="mbtaEngineTitle-' + suffix + '">' +
            '<div class="mbta-engine-glow" aria-hidden="true"></div>' +
            '<div class="mbta-engine-head">' +
            '<div><div class="mbta-card-kicker">AI ENGINE' + (isWide ? ' · TELEMETRY' : ' STATUS') + '</div><h3 class="mbta-card-title" id="mbtaEngineTitle-' + suffix + '">AI 引擎状态</h3><p class="mbta-card-sub">' + esc(ai.modeLabel || (live ? '实时模型已启用' : '本地推演引擎')) + '</p></div>' +
            '<span class="mbta-engine-state ' + (live ? 'mbta-engine-state-live' : 'mbta-engine-state-local') + '"><span class="mbta-pulse" aria-hidden="true"></span>' + (live ? 'LIVE · 实时在线' : 'LOCAL · 本地兜底') + '</span>' +
            '</div>' +
            statement +
            '<div class="mbta-engine-facts">' +
            '<div class="mbta-engine-fact"><span>模型</span><strong>' + esc(model) + '</strong></div>' +
            '<div class="mbta-engine-fact"><span>端点主机</span><strong>' + esc(endpoint) + '</strong></div>' +
            '<div class="mbta-engine-fact"><span>输入单价</span><strong>¥' + priceIn + ' <small>/ 百万 tokens</small></strong></div>' +
            '<div class="mbta-engine-fact"><span>输出单价</span><strong>¥' + priceOut + ' <small>/ 百万 tokens</small></strong></div>' +
            '<div class="mbta-engine-fact"><span>出题 / 追问超时</span><strong>' + esc(questionTimeout) + ' <small>秒</small></strong></div>' +
            '<div class="mbta-engine-fact"><span>AI 解读超时</span><strong>' + esc(reportTimeout) + ' <small>秒</small></strong></div>' +
            '</div>' +
            '<div class="mbta-engine-stats">' + statsHtml + '</div>' +
            '<p class="mbta-engine-price-note"><i class="bi bi-info-circle" aria-hidden="true"></i><span>' + priceNote + '</span></p>' +
            (live && ai.fallbackEnabled ? '<p class="mbta-engine-fallback"><i class="bi bi-shield-check" aria-hidden="true"></i><span>兜底策略：' + esc(ai.fallbackLabel || '本地心象推演引擎') + '</span></p>' : '') +
            '</section>';
    }

    function overviewRecentHtml(d) {
        var list = Array.isArray(d.recentSessions) ? d.recentSessions : [];
        var rows = list.slice(0, 8).map(function (s) {
            var pid = String(s.publicId || '');
            var user = s.username || '未知用户';
            var hasVal = hasValidity(s.validityScore, s.validityLabel);
            return '<button type="button" class="mbta-recent-row" data-mbta-open-session="' + esc(pid) + '" aria-label="查看 ' + esc(user) + ' 的测评详情">' +
                '<span class="mbta-avatar mbta-avatar-sm" aria-hidden="true">' + esc(initialOf(user)) + '</span>' +
                '<span class="mbta-recent-main">' +
                '<span class="mbta-recent-name">' + esc(user) + ' ' + modeBadge(s.mode, s.modeLabel) + '</span>' +
                '<span class="mbta-recent-sub">' + (s.mbtiType ? '<b class="mbta-mono">' + esc(s.mbtiType) + '</b> · ' : '') + esc(s.title || '未授予头衔') + ' <i class="mbta-recent-dot" aria-hidden="true">·</i> ' + esc(fmtShort(s.startedAt)) + '</span>' +
                '</span>' +
                '<span class="mbta-recent-meta">' + (hasVal ? validityBadge(s.validityScore, s.validityLabel) : statusBadge(s)) + '<i class="bi bi-chevron-right" aria-hidden="true"></i></span>' +
                '</button>';
        }).join('');
        return '<section class="mbta-card mbta-overview-recent mbta-span-8" aria-labelledby="mbtaRecentTitle">' +
            '<div class="mbta-card-head"><div><div class="mbta-card-kicker">LATEST SIGNALS</div><h3 class="mbta-card-title" id="mbtaRecentTitle">最近测评记录</h3><p class="mbta-card-sub">有效记录 · 点击任意一行打开详情抽屉</p></div>' +
            '<button type="button" class="mbta-card-link" data-mbta-goto="sessions">全部记录 <i class="bi bi-arrow-right" aria-hidden="true"></i></button></div>' +
            (list.length ? '<div class="mbta-recent-list">' + rows + '</div>' :
                emptyStateHtml({ icon: 'bi-journal-x', title: '尚无测评记录', text: '当有探索者开始测评后，最近记录会出现在这里。', small: true })) +
            '</section>';
    }

    function logRowHtml(l, shortTime) {
        var ok = !!l.success;
        var user = l.username || ((l.userId !== null && l.userId !== undefined) ? ('用户 #' + l.userId) : '—');
        var model = l.model || (l.provider === 'deepseek' ? '—' : '心象推演引擎');
        var stateHtml = ok
            ? '<span class="mbta-status mbta-status-green"><span class="mbta-status-dot" aria-hidden="true"></span>成功</span>'
            : '<details class="mbta-log-error"><summary aria-label="展开失败原因"><span class="mbta-status mbta-status-red"><span class="mbta-status-dot" aria-hidden="true"></span>失败</span><i class="bi bi-chevron-down" aria-hidden="true"></i></summary><div class="mbta-log-error-text">' + esc(l.error || '未知错误') + '</div></details>';
        return '<tr class="mbta-log-row' + (ok ? '' : ' mbta-is-failed') + '">' +
            '<td class="mbta-nowrap"><span class="mbta-mono">' + esc(shortTime ? fmtShort(l.createdAt) : fmtFull(l.createdAt)) + '</span></td>' +
            '<td><span class="mbta-cell-strong">' + esc(user) + '</span>' + (l.userId !== null && l.userId !== undefined ? '<div class="mbta-cell-sub mbta-mono">UID ' + esc(l.userId) + '</div>' : '') + '</td>' +
            '<td><span class="mbta-step">' + esc(stepLabel(l.step)) + '</span><div class="mbta-cell-sub mbta-mono">' + esc(l.step || '—') + '</div></td>' +
            '<td><span class="mbta-log-model">' + esc(model) + '</span>' + (l.provider && l.provider !== 'deepseek' ? '<div class="mbta-cell-sub"><span class="mbta-badge mbta-badge-muted mbta-badge-xs">本地</span></div>' : '') + '</td>' +
            '<td class="mbta-num"><span class="mbta-mono">' + fmtInt(l.promptTokens) + ' → ' + fmtInt(l.completionTokens) + '</span><div class="mbta-cell-sub">共 ' + fmtInt(l.totalTokens) + '</div></td>' +
            '<td class="mbta-num mbta-nowrap"><span class="mbta-mono">' + fmtMoney(l.estimatedCost) + '</span></td>' +
            '<td class="mbta-num mbta-nowrap"><span class="mbta-mono">' + esc(fmtMs(l.latencyMs)) + '</span></td>' +
            '<td class="mbta-log-state">' + stateHtml + '</td>' +
            '</tr>';
    }

    function aiLogsTableHtml(logs, shortTime) {
        return '<div class="mbta-logs-block">' +
            '<div class="mbta-table-wrap mbta-logs-desktop" role="region" aria-label="AI 调用日志" tabindex="0">' +
            '<table class="mbta-table mbta-table-logs"><caption class="mbta-sr-only">AI 调用日志</caption>' +
            '<thead><tr>' +
            '<th scope="col">时间</th><th scope="col">用户</th><th scope="col">步骤</th><th scope="col">模型</th>' +
            '<th scope="col" class="mbta-num">Token（输入 → 输出）</th><th scope="col" class="mbta-num">估算成本</th><th scope="col" class="mbta-num">延迟</th><th scope="col">状态</th>' +
            '</tr></thead><tbody>' + logs.map(function (l) { return logRowHtml(l, shortTime); }).join('') + '</tbody></table></div>' +
            '<div class="mbta-log-cards" aria-label="AI 调用日志卡片列表">' + logs.map(function (l) { return logMobileCardHtml(l, shortTime); }).join('') + '</div>' +
            '</div>';
    }

    function logMobileCardHtml(l, shortTime) {
        var ok = !!l.success;
        var user = l.username || ((l.userId !== null && l.userId !== undefined) ? ('用户 #' + l.userId) : '—');
        var model = l.model || (l.provider === 'deepseek' ? '—' : '心象推演引擎');
        var statusHtml = ok
            ? '<span class="mbta-status mbta-status-green"><span class="mbta-status-dot" aria-hidden="true"></span>成功</span>'
            : '<span class="mbta-status mbta-status-red"><span class="mbta-status-dot" aria-hidden="true"></span>失败</span>';
        return '<article class="mbta-log-card' + (ok ? '' : ' mbta-is-failed') + '">' +
            '<div class="mbta-lc-head"><span class="mbta-mono mbta-lc-time">' + esc(shortTime ? fmtShort(l.createdAt) : fmtFull(l.createdAt)) + '</span>' + statusHtml + '</div>' +
            '<div class="mbta-lc-who"><strong>' + esc(user) + '</strong><span class="mbta-step">' + esc(stepLabel(l.step)) + '</span></div>' +
            '<div class="mbta-lc-model"><span>' + esc(model) + '</span>' + (l.provider && l.provider !== 'deepseek' ? '<span class="mbta-badge mbta-badge-muted mbta-badge-xs">本地</span>' : '') + '</div>' +
            '<div class="mbta-lc-grid"><div><span>Token</span><strong>' + fmtInt(l.totalTokens) + '</strong><small>' + fmtInt(l.promptTokens) + ' → ' + fmtInt(l.completionTokens) + '</small></div><div><span>估算成本</span><strong>' + fmtMoney(l.estimatedCost) + '</strong></div><div><span>延迟</span><strong>' + esc(fmtMs(l.latencyMs)) + '</strong></div></div>' +
            (!ok ? '<div class="mbta-lc-error"><i class="bi bi-exclamation-triangle" aria-hidden="true"></i> ' + esc(l.error || '未知错误') + '</div>' : '') +
            '</article>';
    }

    function overviewLogsHtml(d) {
        var logs = Array.isArray(d.recentLogs) ? d.recentLogs : [];
        var shown = logs.slice(0, 8);
        return '<section class="mbta-card mbta-overview-logs" aria-labelledby="mbtaRecentLogsTitle">' +
            '<div class="mbta-card-head"><div><div class="mbta-card-kicker">MODEL TELEMETRY</div><h3 class="mbta-card-title" id="mbtaRecentLogsTitle">最近 AI 调用日志</h3><p class="mbta-card-sub">最近 ' + Math.min(8, logs.length) + ' / ' + logs.length + ' 条 · 含本地兜底调用 · 失败原因可展开查看</p></div>' +
            '<button type="button" class="mbta-card-link" data-mbta-goto="ai">全部 AI 日志 <i class="bi bi-arrow-right" aria-hidden="true"></i></button></div>' +
            (logs.length ? aiLogsTableHtml(shown, true) : emptyStateHtml({ icon: 'bi-terminal', title: '暂无 AI 调用日志', text: '实时模型调用与本地报告生成都会记录在此；本地兜底 Token 为 0。', small: true })) +
            '</section>';
    }

    function renderOverview() {
        var panel = byId('mbtaPanel-overview');
        if (!panel) return;
        if (state.dashboardLoading && !state.dashboard) { panel.innerHTML = overviewSkeletonHtml(); return; }
        if (!state.dashboard) { panel.innerHTML = errorStateHtml(state.dashboardError || '总览数据加载失败', 'retry-dashboard', '重新加载总览'); return; }
        var d = state.dashboard;
        state.chart.data = Array.isArray(d.daily) ? d.daily : [];
        panel.innerHTML =
            kpiGridHtml(d.stats || {}, d.ai || {}) +
            overviewChartsHtml(d) +
            '<div class="mbta-grid mbta-overview-mid"><div class="mbta-span-4">' + aiStatusCardHtml(d, 'overview') + '</div>' + overviewRecentHtml(d) + '</div>' +
            overviewLogsHtml(d);
        scheduleChartDraw();
    }

    /* ------------------------------ 近 14 天趋势图 ------------------------------ */

    function niceAxisMax(raw, min, ticks, integer) {
        var v = Math.max(toNum(raw), toNum(min), 0.000001);
        var rough = v / ticks;
        var mag = Math.pow(10, Math.floor(Math.log(rough) / Math.LN10));
        var norm = rough / mag;
        var step = norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10;
        step *= mag;
        if (integer) step = Math.max(1, Math.ceil(step));
        return step * ticks;
    }

    function axisText(value, integer) {
        var n = toNum(value);
        var abs = Math.abs(n);
        if (abs >= 1000000) return (n / 1000000).toFixed(1).replace(/\.0$/, '') + 'M';
        if (abs >= 1000) return (n / 1000).toFixed(abs >= 10000 ? 0 : 1).replace(/\.0$/, '') + 'k';
        if (integer) return String(Math.round(n));
        return Math.abs(n - Math.round(n)) < 0.05 ? String(Math.round(n)) : n.toFixed(1);
    }

    function smoothLinePath(points) {
        if (!points.length) return '';
        if (points.length === 1) return 'M' + points[0].x.toFixed(1) + ' ' + points[0].y.toFixed(1);
        var d = 'M' + points[0].x.toFixed(1) + ' ' + points[0].y.toFixed(1);
        for (var i = 0; i < points.length - 1; i++) {
            var p0 = points[i - 1] || points[i];
            var p1 = points[i];
            var p2 = points[i + 1];
            var p3 = points[i + 2] || p2;
            var c1x = p1.x + (p2.x - p0.x) / 6;
            var c2x = p2.x - (p3.x - p1.x) / 6;
            // 控制点限制在相邻两点的纵向区间内，避免平滑曲线越过基线 / 产生虚假谷值。
            var loY = Math.min(p1.y, p2.y);
            var hiY = Math.max(p1.y, p2.y);
            var c1y = clamp(p1.y + (p2.y - p0.y) / 6, loY, hiY);
            var c2y = clamp(p2.y - (p3.y - p1.y) / 6, loY, hiY);
            d += ' C' + c1x.toFixed(1) + ' ' + c1y.toFixed(1) + ', ' + c2x.toFixed(1) + ' ' + c2y.toFixed(1) + ', ' + p2.x.toFixed(1) + ' ' + p2.y.toFixed(1);
        }
        return d;
    }

    function scheduleChartDraw() {
        if (state.chart.raf) cancelAnimationFrame(state.chart.raf);
        state.chart.raf = requestAnimationFrame(function () {
            state.chart.raf = 0;
            drawTrendChart();
        });
    }

    function drawTrendChart() {
        var host = byId('mbtaTrendChart');
        if (!host || state.activeTab !== 'overview') return;
        var daily = state.chart.data || [];
        var width = Math.floor(host.clientWidth || 0);
        if (width < 40) return;
        if (!daily.length) {
            state.chart.geom = null;
            host.innerHTML = '<div class="mbta-chart-fallback">近 14 天暂无趋势数据</div>';
            return;
        }
        var metric = state.chart.metric === 'tokens' ? 'tokens' : 'sessions';
        var narrow = width < 560;
        var height = narrow ? 236 : 292;
        var padL = narrow ? 38 : 48;
        var padR = metric === 'tokens' ? (narrow ? 34 : 46) : (narrow ? 12 : 18);
        var padT = 20;
        var padB = 32;
        var plotL = padL;
        var plotR = width - padR;
        var plotT = padT;
        var plotB = height - padB;
        var plotW = Math.max(10, plotR - plotL);
        var plotH = Math.max(10, plotB - plotT);
        var barVals = daily.map(function (x) { return metric === 'sessions' ? toNum(x.sessions) : toNum(x.tokens); });
        var lineVals = daily.map(function (x) { return metric === 'sessions' ? toNum(x.completed) : toNum(x.calls); });
        var barMaxRaw = Math.max.apply(null, barVals.concat([0]));
        var lineMaxRaw = Math.max.apply(null, lineVals.concat([0]));
        var barMax = niceAxisMax(barMaxRaw, 4, 4, metric === 'sessions');
        var separateLine = metric === 'tokens';
        var lineMax = separateLine ? niceAxisMax(lineMaxRaw, 4, 4, true) : barMax;
        var n = daily.length;
        var slot = plotW / n;

        var svg = '<svg class="mbta-chart" viewBox="0 0 ' + width + ' ' + height + '" width="100%" height="' + height + '" role="img" aria-label="' + esc(metric === 'tokens' ? '近 14 天 Token 消耗趋势图，柱为每日 Token，线为每日调用次数' : '近 14 天测评趋势图，柱为每日测评场次，线为每日已完成场次') + '">' +
            '<defs>' +
            '<linearGradient id="mbtaBarViolet" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#b7a4ff" stop-opacity=".98"></stop><stop offset="1" stop-color="#7b6bf0" stop-opacity=".38"></stop></linearGradient>' +
            '<linearGradient id="mbtaBarCyan" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7deef8" stop-opacity=".96"></stop><stop offset="1" stop-color="#37b8c9" stop-opacity=".32"></stop></linearGradient>' +
            '</defs>';

        // 横向网格与左右轴刻度
        for (var t = 0; t <= 4; t++) {
            var gy = plotB - (t / 4) * plotH;
            svg += '<line x1="' + plotL + '" y1="' + gy.toFixed(2) + '" x2="' + plotR + '" y2="' + gy.toFixed(2) + '" class="mbta-grid-line' + (t === 0 ? ' mbta-grid-line-base' : '') + '"></line>';
            svg += '<text x="' + (plotL - 8) + '" y="' + (gy + 3.5).toFixed(2) + '" text-anchor="end" class="mbta-axis-text">' + esc(axisText(barMax * t / 4, metric === 'sessions')) + '</text>';
            if (separateLine) {
                svg += '<text x="' + (plotR + 8) + '" y="' + (gy + 3.5).toFixed(2) + '" text-anchor="start" class="mbta-axis-text mbta-axis-text-right">' + esc(axisText(lineMax * t / 4, true)) + '</text>';
            }
        }
        svg += '<line x1="' + plotL + '" y1="' + plotT + '" x2="' + plotL + '" y2="' + plotB + '" class="mbta-axis-line"></line>';
        if (separateLine) svg += '<line x1="' + plotR + '" y1="' + plotT + '" x2="' + plotR + '" y2="' + plotB + '" class="mbta-axis-line mbta-axis-line-right"></line>';

        // X 轴日期
        var labelStep = width < 460 ? 3 : width < 680 ? 2 : 1;
        daily.forEach(function (item, i) {
            if (i % labelStep !== 0) return;
            var lx = plotL + slot * i + slot / 2;
            var dd = item.date || String(item.fullDate || '').slice(5);
            svg += '<text x="' + lx.toFixed(2) + '" y="' + (plotB + 19) + '" text-anchor="middle" class="mbta-axis-text">' + esc(dd) + '</text>';
        });

        // 柱
        var barW = Math.min(28, Math.max(6, slot * 0.48));
        barVals.forEach(function (v, i) {
            if (v <= 0) return;
            var bh = Math.min(plotH, Math.max(3, (v / barMax) * plotH));
            var x = plotL + slot * i + (slot - barW) / 2;
            var y = plotB - bh;
            svg += '<rect class="mbta-bar" x="' + x.toFixed(2) + '" y="' + y.toFixed(2) + '" width="' + barW.toFixed(2) + '" height="' + bh.toFixed(2) + '" rx="' + Math.min(4, barW / 2).toFixed(2) + '" fill="' + (metric === 'sessions' ? 'url(#mbtaBarViolet)' : 'url(#mbtaBarCyan)') + '" style="animation-delay:' + (i * 24) + 'ms"></rect>';
        });

        // 折线
        var pts = lineVals.map(function (v, i) {
            return { x: plotL + slot * i + slot / 2, y: plotB - (v / lineMax) * plotH };
        });
        if (lineMaxRaw > 0) {
            svg += '<path class="mbta-line ' + (metric === 'sessions' ? 'mbta-line-green' : 'mbta-line-cyan') + '" d="' + smoothLinePath(pts) + '" fill="none" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"></path>';
            svg += pts.map(function (p) {
                return '<circle class="mbta-line-dot ' + (metric === 'sessions' ? 'mbta-line-dot-green' : 'mbta-line-dot-cyan') + '" cx="' + p.x.toFixed(2) + '" cy="' + p.y.toFixed(2) + '" r="2.7"></circle>';
            }).join('');
        }

        // 悬停指示
        svg += '<g id="mbtaChartHover" style="display:none">' +
            '<line id="mbtaChartGuide" x1="0" y1="' + plotT + '" x2="0" y2="' + plotB + '" class="mbta-chart-guide"></line>' +
            '<circle id="mbtaChartDot" cx="0" cy="0" r="4.6" class="mbta-chart-dot"></circle>' +
            '</g>';

        // 空态
        if (barMaxRaw === 0 && lineMaxRaw === 0) {
            var cx = plotL + plotW / 2;
            var cy = plotT + plotH / 2;
            svg += '<text x="' + cx.toFixed(1) + '" y="' + (cy - 2).toFixed(1) + '" text-anchor="middle" class="mbta-chart-empty-title">' + esc(metric === 'sessions' ? '近 14 天暂无测评场次' : '近 14 天暂无实时模型 Token 消耗') + '</text>';
            svg += '<text x="' + cx.toFixed(1) + '" y="' + (cy + 18).toFixed(1) + '" text-anchor="middle" class="mbta-chart-empty-sub">' + esc(metric === 'sessions' ? '首个测评完成后，趋势会在这里点亮。' : '本地心象推演引擎兜底不会产生 Token 消耗。') + '</text>';
        }
        svg += '</svg>';

        state.chart.geom = {
            width: width, height: height, plotL: plotL, plotR: plotR, plotT: plotT, plotB: plotB,
            plotW: plotW, plotH: plotH, slot: slot, count: n, metric: metric,
            barMax: barMax, lineMax: lineMax, lineMaxRaw: lineMaxRaw, data: daily
        };
        host.innerHTML = svg;
    }

    function chartTipHtml(item, metric) {
        var date = esc(item.fullDate || item.date || '');
        if (metric === 'tokens') {
            return '<div class="mbta-tip-date">' + date + '</div>' +
                '<div class="mbta-tip-row"><span class="mbta-dot mbta-dot-cyan" aria-hidden="true"></span>Token 消耗 <b>' + fmtInt(item.tokens) + '</b></div>' +
                '<div class="mbta-tip-row"><span class="mbta-dot mbta-dot-cyan" aria-hidden="true"></span>调用次数 <b>' + fmtInt(item.calls) + '</b></div>' +
                '<div class="mbta-tip-row"><span class="mbta-dot mbta-dot-gold" aria-hidden="true"></span>估算成本 <b>' + fmtMoney(item.cost) + '</b></div>';
        }
        return '<div class="mbta-tip-date">' + date + '</div>' +
            '<div class="mbta-tip-row"><span class="mbta-dot mbta-dot-violet" aria-hidden="true"></span>测评场次 <b>' + fmtInt(item.sessions) + '</b></div>' +
            '<div class="mbta-tip-row"><span class="mbta-dot mbta-dot-green" aria-hidden="true"></span>已完成 <b>' + fmtInt(item.completed) + '</b></div>' +
            '<div class="mbta-tip-row"><span class="mbta-dot mbta-dot-cyan" aria-hidden="true"></span>Token <b>' + fmtInt(item.tokens) + '</b></div>' +
            '<div class="mbta-tip-row"><span class="mbta-dot mbta-dot-gold" aria-hidden="true"></span>估算成本 <b>' + fmtMoney(item.cost) + '</b></div>';
    }

    function handleChartPointer(evt) {
        var geom = state.chart.geom;
        if (!geom) return;
        var host = byId('mbtaTrendChart');
        if (!host) return;
        var svgEl = host.querySelector('svg');
        if (!svgEl) return;
        var rect = svgEl.getBoundingClientRect();
        if (!rect.width) return;
        var area = host.closest('[data-mbta-chart-area]');
        if (!area) return;
        var areaRect = area.getBoundingClientRect();
        var px = (evt.clientX - rect.left) * (geom.width / rect.width);
        var idx = clamp(Math.floor((px - geom.plotL) / geom.slot), 0, geom.count - 1);
        var item = geom.data[idx];
        if (!item) return;
        var gx = geom.plotL + geom.slot * idx + geom.slot / 2;
        var hover = svgEl.querySelector('#mbtaChartHover');
        if (hover) {
            hover.style.display = '';
            var guide = svgEl.querySelector('#mbtaChartGuide');
            if (guide) { guide.setAttribute('x1', gx.toFixed(2)); guide.setAttribute('x2', gx.toFixed(2)); }
            var dot = svgEl.querySelector('#mbtaChartDot');
            if (dot) {
                if (geom.lineMaxRaw > 0) {
                    var lv = geom.metric === 'sessions' ? toNum(item.completed) : toNum(item.calls);
                    var gy = geom.plotB - (lv / geom.lineMax) * geom.plotH;
                    dot.style.display = '';
                    dot.setAttribute('cx', gx.toFixed(2));
                    dot.setAttribute('cy', gy.toFixed(2));
                } else {
                    dot.style.display = 'none';
                }
            }
        }
        var tip = byId('mbtaChartTip');
        if (!tip) return;
        tip.innerHTML = chartTipHtml(item, geom.metric);
        tip.hidden = false;
        var tipW = tip.offsetWidth || 180;
        var tipH = tip.offsetHeight || 100;
        var localX = evt.clientX - areaRect.left;
        var localY = evt.clientY - areaRect.top;
        var left = localX + 16;
        if (left + tipW > areaRect.width - 4) left = localX - tipW - 16;
        left = Math.max(4, Math.min(left, Math.max(4, areaRect.width - tipW - 4)));
        var top = localY - tipH - 14;
        if (top < 4) top = localY + 18;
        top = Math.max(4, Math.min(top, Math.max(4, areaRect.height - tipH - 4)));
        tip.style.left = Math.round(left) + 'px';
        tip.style.top = Math.round(top) + 'px';
    }

    function hideChartTip() {
        var tip = byId('mbtaChartTip');
        if (tip) tip.hidden = true;
        var hover = root.querySelector('#mbtaTrendChart #mbtaChartHover');
        if (hover) hover.style.display = 'none';
    }

    function setChartMetric(metric) {
        if (metric !== 'sessions' && metric !== 'tokens') return;
        if (state.chart.metric === metric) return;
        state.chart.metric = metric;
        var btns = root.querySelectorAll('[data-mbta-metric]');
        Array.prototype.forEach.call(btns, function (b) {
            var on = b.getAttribute('data-mbta-metric') === metric;
            b.classList.toggle('mbta-is-active', on);
            b.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
        var sub = byId('mbtaChartSub');
        if (sub) sub.textContent = chartSub(metric);
        var legend = byId('mbtaChartLegend');
        if (legend) legend.innerHTML = chartLegendHtml(metric);
        hideChartTip();
        drawTrendChart();
    }

    /* ======================================================================
     * 测评记录
     * ====================================================================== */

    function buildSessionsUrl() {
        var p = new URLSearchParams();
        p.set('page', String(state.sessions.page));
        p.set('pageSize', String(state.sessions.pageSize));
        var q = state.sessions.search.trim();
        if (q) p.set('search', q);
        if (state.sessions.mode) p.set('mode', state.sessions.mode);
        if (state.sessions.status) p.set('status', state.sessions.status);
        if (toNum(state.sessions.userId) > 0) p.set('userId', String(toNum(state.sessions.userId)));
        return API + '/sessions?' + p.toString();
    }

    function sessionFilterUsers() {
        var fromSessions = Array.isArray(state.sessions.users) ? state.sessions.users : [];
        if (fromSessions.length) {
            return fromSessions.map(function (u) {
                return { userId: toNum(u.userId), username: u.username || ('用户 #' + u.userId), isAdmin: !!u.isAdmin, count: toNum(u.count, toNum(u.totalSessions)) };
            });
        }
        var dashboardUsers = state.dashboard && Array.isArray(state.dashboard.users) ? state.dashboard.users : [];
        return dashboardUsers.map(function (u) {
            return { userId: toNum(u.userId), username: u.username || ('用户 #' + u.userId), isAdmin: !!u.isAdmin, count: toNum(u.totalSessions) };
        });
    }

    function sessionUserOptionsHtml(selected) {
        var sel = toNum(selected);
        var users = sessionFilterUsers();
        var html = '<option value="0">全部用户 · 管理员全量视图</option>';
        users.forEach(function (u) {
            html += '<option value="' + u.userId + '"' + (sel === u.userId ? ' selected' : '') + '>' +
                esc(u.username) + (u.isAdmin ? '（管理员）' : '') + ' · ' + fmtInt(u.count) + ' 场</option>';
        });
        return html;
    }

    function refreshSessionUserSelect() {
        var sel = byId('mbtaSessionsUser');
        if (!sel) return;
        var current = toNum(state.sessions.userId);
        sel.innerHTML = sessionUserOptionsHtml(current);
        sel.value = String(current);
    }

    function selectedSessionUserName() {
        var id = toNum(state.sessions.userId);
        if (!id) return '';
        var u = sessionFilterUsers().filter(function (x) { return x.userId === id; })[0];
        return u ? u.username : ('用户 #' + id);
    }

    function sessionsStructureHtml() {
        var st = state.sessions;
        return '<div class="mbta-page-intro">' +
            '<div><h2 class="mbta-page-title">测评记录</h2><p class="mbta-page-desc">管理员可查看<strong>所有用户</strong>的人格测绘记录。可按用户筛选，点击任意记录或「详情」进入右侧抽屉：查看报告摘要、四维、有效性、逐题作答与 AI 调用日志，并处理备注、撤回与头衔。</p></div>' +
            '<div class="mbta-page-actions"><a class="mbta-btn mbta-btn-ghost mbta-btn-sm" href="/api/mbti/admin/export/sessions"><i class="bi bi-download" aria-hidden="true"></i> 导出测评记录</a><a class="mbta-btn mbta-btn-ghost mbta-btn-sm" href="/api/mbti/admin/export/answers"><i class="bi bi-download" aria-hidden="true"></i> 导出逐题作答</a></div>' +
            '</div>' +
            '<div class="mbta-card mbta-sessions-card">' +
            '<div class="mbta-toolbar" role="search" aria-label="筛选测评记录">' +
            '<div class="mbta-search-box"><i class="bi bi-search" aria-hidden="true"></i><input class="mbta-input" id="mbtaSessionsSearch" type="search" placeholder="搜索用户名 / 记录 ID / MBTI / 头衔" value="' + esc(st.search) + '" autocomplete="off" aria-label="搜索测评记录"></div>' +
            '<select class="mbta-select mbta-toolbar-select mbta-toolbar-select-user" id="mbtaSessionsUser" aria-label="按用户筛选">' + sessionUserOptionsHtml(st.userId) + '</select>' +
            '<select class="mbta-select mbta-toolbar-select" id="mbtaSessionsMode" aria-label="按版本筛选">' +
            mkOption('', '全部版本', st.mode) + mkOption('standard', '标准版', st.mode) + mkOption('full', '完整版', st.mode) + mkOption('ai', 'AI 智能体', st.mode) +
            '</select>' +
            '<select class="mbta-select mbta-toolbar-select" id="mbtaSessionsStatus" aria-label="按状态筛选">' +
            mkOption('', '全部状态', st.status) + mkOption('completed', '已完成', st.status) + mkOption('in_progress', '进行中', st.status) + mkOption('terminated', 'AI 风控终止', st.status) + mkOption('voided', '已撤回', st.status) + mkOption('user_deleted', '用户已删除', st.status) +
            '</select>' +
            '<select class="mbta-select mbta-toolbar-select mbta-toolbar-select-sm" id="mbtaSessionsPageSize" aria-label="每页条数">' +
            mkOption('10', '每页 10 条', st.pageSize) + mkOption('20', '每页 20 条', st.pageSize) + mkOption('50', '每页 50 条', st.pageSize) +
            '</select>' +
            '<button type="button" class="mbta-btn mbta-btn-ghost mbta-btn-sm mbta-toolbar-reset" data-mbta-action="reset-session-filters"><i class="bi bi-arrow-counterclockwise" aria-hidden="true"></i> 重置</button>' +
            '<span class="mbta-toolbar-note"><i class="bi bi-mouse2" aria-hidden="true"></i> 点击行查看详情</span>' +
            '</div>' +
            '<div id="mbtaSessionsBody" class="mbta-sessions-body"></div>' +
            '<div id="mbtaSessionsPager" class="mbta-sessions-pager"></div>' +
            '</div>';
    }

    function ensureSessionsStructure() {
        var panel = byId('mbtaPanel-sessions');
        if (!panel) return;
        if (!byId('mbtaSessionsSearch')) panel.innerHTML = sessionsStructureHtml();
    }

    function sessionsTableSkeletonHtml() {
        return '<div class="mbta-table-meta"><span class="mbta-skel mbta-skel-text" style="width:160px" aria-hidden="true"></span></div>' +
            '<div class="mbta-skel mbta-skel-table" aria-hidden="true"></div>' +
            '<p class="mbta-loading-line" role="status"><span class="mbta-spinner" aria-hidden="true"></span> 正在读取测评记录…</p>';
    }

    function titleCellHtml(item) {
        var type = item.mbtiType || '';
        var title = item.title || '';
        var rarity = item.rarity || '';
        if (!type && !title) return '<span class="mbta-muted">—</span>';
        return '<div class="mbta-type-cell">' + (type ? '<span class="mbta-mbti-code">' + esc(type) + '</span>' : '') + rarityBadge(rarity) + '</div>' +
            (title ? '<div class="mbta-title-cell">' + esc(title) + '</div>' : '<div class="mbta-cell-sub">未授予头衔</div>');
    }

    function sessionRowHtml(item) {
        var pid = String(item.publicId || '');
        var isVoided = !!item.isVoided;
        var user = item.username || '未知用户';
        var answered = toNum(item.answered);
        var planned = toNum(item.planned);
        var pct = planned > 0 ? clamp(answered / planned * 100, 0, 100) : 0;
        var isTerminated = item.status === 'terminated';
        var quotaText = isVoided ? '配额已释放' : item.isAdminBypass ? '管理员免额' : isTerminated ? (item.countsTowardQuota ? '本次次数已扣除' : '不占配额') : (item.countsTowardQuota ? '占用周配额' : '不占配额');
        var engineLive = item.engine === 'deepseek';
        return '<tr class="mbta-row' + (isVoided ? ' mbta-is-voided' : '') + (isTerminated ? ' mbta-is-terminated' : '') + '" data-mbta-session-row="' + esc(pid) + '">' +
            '<td><div class="mbta-user-cell"><span class="mbta-avatar mbta-avatar-sm" aria-hidden="true">' + esc(initialOf(user)) + '</span><div class="mbta-user-cell-copy"><span class="mbta-cell-strong">' + esc(user) + '</span><span class="mbta-cell-sub mbta-mono" title="' + esc(pid) + '">' + esc(shortId(pid)) + '</span></div></div></td>' +
            '<td>' + modeBadge(item.mode, item.modeLabel) + '</td>' +
            '<td>' + statusBadge(item) + '<div class="mbta-cell-sub">' + esc(quotaText) + '</div></td>' +
            '<td>' + titleCellHtml(item) + '</td>' +
            '<td>' + (hasValidity(item.validityScore, item.validityLabel) ? validityBadge(item.validityScore, item.validityLabel) : '<span class="mbta-muted">—</span>') + '</td>' +
            '<td><div class="mbta-progress-cell"><span class="mbta-progress-text"><b>' + fmtInt(answered) + '</b> / ' + (planned > 0 ? fmtInt(planned) : '—') + '</span><span class="mbta-progress mbta-progress-sm" role="img" aria-label="作答进度 ' + fmtInt(pct) + '%"><span style="width:' + pct.toFixed(1) + '%"></span></span></div></td>' +
            '<td class="mbta-num"><span class="mbta-num-strong">' + fmtInt(item.totalTokens) + '</span><div class="mbta-cell-sub">' + (engineLive ? '费用 ' + fmtMoney(item.estimatedCost) : '本地兜底 · 不计费') + '</div></td>' +
            '<td><div class="mbta-engine-cell">' + engineBadge(item.engine, item.model) + '</div></td>' +
            '<td class="mbta-nowrap"><span class="mbta-mono">' + esc(fmtShort(item.startedAt)) + '</span><div class="mbta-cell-sub">' + (item.completedAt ? '完成 ' + esc(fmtShort(item.completedAt)) : isTerminated ? '终止 ' + esc(fmtShort(item.terminatedAt)) : '进行中') + '</div></td>' +
            '<td class="mbta-cell-action"><button type="button" class="mbta-btn mbta-btn-ghost mbta-btn-xs mbta-row-detail" data-mbta-open-session="' + esc(pid) + '" aria-label="查看 ' + esc(user) + ' 的测评详情"><i class="bi bi-arrow-up-right" aria-hidden="true"></i>详情</button></td>' +
            '</tr>';
    }

    function sessionMobileCardHtml(item) {
        var pid = String(item.publicId || '');
        var isVoided = !!item.isVoided;
        var isTerminated = item.status === 'terminated';
        var user = item.username || '未知用户';
        var answered = toNum(item.answered);
        var planned = toNum(item.planned);
        var pct = planned > 0 ? clamp(answered / planned * 100, 0, 100) : 0;
        var quotaText = isVoided ? '配额已释放' : item.isAdminBypass ? '管理员免额' : isTerminated ? (item.countsTowardQuota ? '本次次数已扣除' : '不占配额') : (item.countsTowardQuota ? '占用周配额' : '不占配额');
        var engineLive = item.engine === 'deepseek';
        var when = esc(fmtShort(item.startedAt));
        if (item.completedAt) when += ' · 完成 ' + esc(fmtShort(item.completedAt));
        else if (isTerminated) when += ' · 终止 ' + esc(fmtShort(item.terminatedAt));
        else when += ' · 进行中';
        return '<article class="mbta-session-card' + (isVoided ? ' mbta-is-voided' : '') + (isTerminated ? ' mbta-is-terminated' : '') + '" data-mbta-open-session="' + esc(pid) + '" tabindex="0" role="button" aria-label="查看 ' + esc(user) + ' 的测评详情">' +
            '<div class="mbta-sc-head">' +
                '<div class="mbta-user-cell"><span class="mbta-avatar mbta-avatar-sm" aria-hidden="true">' + esc(initialOf(user)) + '</span><div class="mbta-user-cell-copy"><span class="mbta-cell-strong">' + esc(user) + '</span><span class="mbta-cell-sub mbta-mono">' + esc(shortId(pid)) + '</span></div></div>' +
                '<div class="mbta-sc-badges">' + modeBadge(item.mode, item.modeLabel) + statusBadge(item) + '</div>' +
            '</div>' +
            '<div class="mbta-sc-title">' + titleCellHtml(item) + '</div>' +
            '<div class="mbta-sc-grid">' +
                '<div><span class="mbta-sc-label">可信度</span>' + (hasValidity(item.validityScore, item.validityLabel) ? validityBadge(item.validityScore, item.validityLabel) : '<strong class="mbta-muted">—</strong>') + '</div>' +
                '<div><span class="mbta-sc-label">题数 / 进度</span><strong>' + fmtInt(answered) + ' / ' + (planned > 0 ? fmtInt(planned) : '—') + '</strong><span class="mbta-progress mbta-progress-sm" role="img" aria-label="作答进度 ' + fmtInt(pct) + '%"><span style="width:' + pct.toFixed(1) + '%"></span></span></div>' +
                '<div><span class="mbta-sc-label">Token / 费用</span><strong>' + fmtInt(item.totalTokens) + '</strong><span class="mbta-sc-sub">' + (engineLive ? '费用 ' + fmtMoney(item.estimatedCost) : '本地兜底 · 不计费') + '</span></div>' +
            '</div>' +
            '<div class="mbta-sc-foot"><span class="mbta-sc-when"><i class="bi bi-clock" aria-hidden="true"></i> ' + when + '</span><span class="mbta-sc-engine">' + engineBadge(item.engine, item.model) + '</span></div>' +
            '<div class="mbta-sc-actions"><span class="mbta-sc-quota">' + esc(quotaText) + '</span><button type="button" class="mbta-btn mbta-btn-ghost mbta-btn-xs" data-mbta-open-session="' + esc(pid) + '"><i class="bi bi-arrow-up-right" aria-hidden="true"></i> 查看详情</button></div>' +
            '</article>';
    }

    function sessionMobileCardsHtml(items) {
        return '<div class="mbta-session-cards" aria-label="测评记录卡片列表">' + items.map(sessionMobileCardHtml).join('') + '</div>';
    }

    function sessionsTableHtml(items) {
        return '<div class="mbta-table-wrap mbta-sessions-table-wrap" role="region" aria-label="测评记录列表" tabindex="0">' +
            '<table class="mbta-table mbta-sessions-table"><caption class="mbta-sr-only">测评记录列表</caption>' +
            '<thead><tr>' +
            '<th scope="col">用户 / 记录 ID</th><th scope="col">版本</th><th scope="col">状态</th><th scope="col">MBTI / 头衔</th><th scope="col">可信度</th><th scope="col">题数 / 进度</th><th scope="col" class="mbta-num">Token / 费用</th><th scope="col">AI 引擎</th><th scope="col">开始时间</th><th scope="col" class="mbta-cell-action">操作</th>' +
            '</tr></thead><tbody>' + items.map(sessionRowHtml).join('') + '</tbody></table></div>';
    }

    function renderSessionsBody() {
        var body = byId('mbtaSessionsBody');
        var pager = byId('mbtaSessionsPager');
        if (!body || !pager) return;
        var st = state.sessions;
        if (st.loading && !st.items.length) {
            body.innerHTML = sessionsTableSkeletonHtml();
            pager.innerHTML = '';
            return;
        }
        if (st.error && !st.items.length) {
            body.innerHTML = errorStateHtml(st.error, 'retry-sessions', '重新加载记录');
            pager.innerHTML = '';
            return;
        }
        if (!st.items.length) {
            var hasFilter = !!(st.search.trim() || st.mode || st.status || toNum(st.userId) > 0);
            body.innerHTML = emptyStateHtml({
                icon: hasFilter ? 'bi-funnel' : 'bi-journal-x',
                title: hasFilter ? '没有符合条件的测评记录' : '尚无测评记录',
                text: hasFilter ? '试试更换关键词，或重置筛选条件后再查看。' : '当探索者开始第一次测评后，记录会出现在这里。',
                action: hasFilter ? 'reset-session-filters' : '',
                actionLabel: '重置筛选'
            });
            pager.innerHTML = '';
            return;
        }
        var totalPages = Math.max(1, Math.ceil(st.total / st.pageSize));
        var searchNote = st.search.trim() ? ' · 搜索「' + esc(st.search.trim()) + '」' : '';
        var selectedUser = selectedSessionUserName();
        var scopeBanner = selectedUser
            ? '<div class="mbta-scope-banner mbta-scope-user"><i class="bi bi-person-check" aria-hidden="true"></i><div><b>正在查看「' + esc(selectedUser) + '」的测评数据</b><span>该用户共有 ' + fmtInt(st.total) + ' 条测评记录（含已完成、进行中、AI 风控终止与已撤回）。</span></div><button type="button" class="mbta-btn mbta-btn-ghost mbta-btn-xs" data-mbta-action="clear-session-user"><i class="bi bi-people" aria-hidden="true"></i> 查看全部用户</button></div>'
            : '<div class="mbta-scope-banner"><i class="bi bi-shield-check" aria-hidden="true"></i><div><b>管理员全量数据视图</b><span>当前覆盖 <b>' + fmtInt(st.dataOwners || 0) + '</b> 位有测评数据的用户（共 ' + fmtInt(st.totalUsers || 0) + ' 位用户）· 共 <b>' + fmtInt(st.total) + '</b> 条测评记录，含已完成、进行中、AI 风控终止与已撤回。</span></div><button type="button" class="mbta-btn mbta-btn-ghost mbta-btn-xs" data-mbta-action="focus-session-user"><i class="bi bi-funnel" aria-hidden="true"></i> 按用户查看</button></div>';
        body.innerHTML =
            (st.loading ? '<div class="mbta-loading-bar" aria-hidden="true"></div>' : '') +
            (st.error ? '<div class="mbta-inline-warn" role="status"><i class="bi bi-exclamation-triangle" aria-hidden="true"></i><span>' + esc(st.error) + '</span><button type="button" class="mbta-inline-link" data-mbta-action="retry-sessions">重试</button></div>' : '') +
            '<div class="mbta-table-meta"><span>共 <b>' + fmtInt(st.total) + '</b> 条' + searchNote + '</span><span>按开始时间倒序 · 点击记录查看详情</span></div>' +
            scopeBanner +
            '<div class="' + (st.loading ? 'mbta-is-refreshing' : '') + '">' + sessionsTableHtml(st.items) + sessionMobileCardsHtml(st.items) + '</div>';
        pager.innerHTML = '<div class="mbta-pager"><span class="mbta-pager-info">共 <b>' + fmtInt(st.total) + '</b> 条 · 每页 ' + st.pageSize + ' 条 · 第 ' + st.page + ' / ' + totalPages + ' 页</span><nav class="mbta-pager-btns" aria-label="测评记录分页">' + pagerButtonsHtml(st.page, totalPages, 'data-mbta-page') + '</nav></div>';
    }

    async function loadSessions(opts) {
        opts = opts || {};
        var silent = !!opts.silent;
        var seq = ++state.sessions.seq;
        state.sessions.loading = true;
        state.sessions.error = null;
        if (!silent || !state.sessions.loaded) renderSessionsBody();
        try {
            var data = await api(buildSessionsUrl());
            if (seq !== state.sessions.seq) return false;
            var items = Array.isArray(data.items) ? data.items : [];
            var total = toNum(data.total);
            var page = Math.max(1, toNum(data.page, state.sessions.page));
            var pageSize = clamp(toNum(data.pageSize, state.sessions.pageSize), 1, 100);
            if (items.length === 0 && total > 0 && page > 1) {
                state.sessions.page = Math.max(1, Math.ceil(total / pageSize));
                state.sessions.loading = false;
                return loadSessions(opts);
            }
            state.sessions.items = items;
            state.sessions.total = total;
            state.sessions.page = page;
            state.sessions.pageSize = pageSize;
            if (Array.isArray(data.users)) state.sessions.users = data.users;
            state.sessions.totalUsers = toNum(data.totalUsers, state.sessions.users.length);
            state.sessions.usersWithSessions = toNum(data.usersWithSessions, 0);
            state.sessions.dataOwners = toNum(data.dataOwners, state.sessions.usersWithSessions);
            state.sessions.loaded = true;
            state.sessions.loading = false;
            state.sessions.error = null;
            setTabBadge('sessions', total);
            refreshSessionUserSelect();
            renderSessionsBody();
            return true;
        } catch (err) {
            if (seq !== state.sessions.seq) return false;
            state.sessions.loading = false;
            state.sessions.error = (err && err.message) || '加载测评记录失败';
            if (silent && state.sessions.items.length) toast(state.sessions.error, 'error');
            renderSessionsBody();
            return false;
        }
    }

    function scheduleSessionsSearch() {
        clearTimeout(state.sessions.searchTimer);
        state.sessions.searchTimer = setTimeout(function () {
            state.sessions.page = 1;
            loadSessions();
        }, 340);
    }

    function resetSessionFilters() {
        clearTimeout(state.sessions.searchTimer);
        state.sessions.search = '';
        state.sessions.mode = '';
        state.sessions.status = '';
        state.sessions.userId = 0;
        state.sessions.page = 1;
        var s = byId('mbtaSessionsSearch');
        if (s) s.value = '';
        var m = byId('mbtaSessionsMode');
        if (m) m.value = '';
        var st = byId('mbtaSessionsStatus');
        if (st) st.value = '';
        var su = byId('mbtaSessionsUser');
        if (su) su.value = '0';
        loadSessions();
    }

    function clearSessionUserFilter() {
        state.sessions.userId = 0;
        state.sessions.page = 1;
        var su = byId('mbtaSessionsUser');
        if (su) su.value = '0';
        loadSessions();
    }

    function viewUserSessions(userId) {
        var id = toNum(userId);
        if (!id) return;
        state.sessions.userId = id;
        state.sessions.search = '';
        state.sessions.mode = '';
        state.sessions.status = '';
        state.sessions.page = 1;
        ensureSessionsStructure();
        var s = byId('mbtaSessionsSearch'); if (s) s.value = '';
        var m = byId('mbtaSessionsMode'); if (m) m.value = '';
        var st = byId('mbtaSessionsStatus'); if (st) st.value = '';
        refreshSessionUserSelect();
        activateTab('sessions', { refresh: false });
        loadSessions().then(function (ok) { if (ok) scrollSessionsToTable(); });
    }

    function scrollSessionsToTable() {
        var el = byId('mbtaSessionsBody');
        if (!el) return;
        var top = el.getBoundingClientRect().top + window.pageYOffset - 86;
        window.scrollTo({ top: Math.max(0, top), behavior: scrollBehavior() });
    }

    function goToSessionsPage(page) {
        var totalPages = Math.max(1, Math.ceil(state.sessions.total / state.sessions.pageSize));
        var n = clamp(Math.round(toNum(page)), 1, totalPages);
        if (n === state.sessions.page) return;
        state.sessions.page = n;
        loadSessions().then(function (ok) { if (ok) scrollSessionsToTable(); });
    }

    /* ======================================================================
     * 配额与用户
     * ====================================================================== */

    function usersSkeletonHtml() {
        return '<div class="mbta-initial-skel" aria-hidden="true"><div class="mbta-skel mbta-skel-toolbar"></div><div class="mbta-skel mbta-skel-row"></div><div class="mbta-skel mbta-skel-row"></div><div class="mbta-skel mbta-skel-row"></div></div>' +
            '<p class="mbta-loading-line" role="status"><span class="mbta-spinner" aria-hidden="true"></span> 正在加载配额与用户…</p>';
    }

    function filteredUsers() {
        var users = state.dashboard && Array.isArray(state.dashboard.users) ? state.dashboard.users : [];
        var q = state.users.search.trim().toLowerCase();
        var f = state.users.filter;
        return users.filter(function (u) {
            if (q) {
                var hay = [u.username, u.email, u.userId, u.note].map(function (x) { return String(x === null || x === undefined ? '' : x); }).join(' ').toLowerCase();
                if (hay.indexOf(q) === -1) return false;
            }
            if (f === 'override') return !!u.isOverride;
            if (f === 'exhausted') return !u.unlimited && toNum(u.remaining) <= 0;
            if (f === 'admin') return !!u.isAdmin;
            if (f === 'unlock') return toNum(u.aiUnlockCount) > 0;
            return true;
        });
    }

    function usersSummaryHtml(d) {
        var users = Array.isArray(d.users) ? d.users : [];
        var overrides = 0, exhausted = 0, unlocks = 0, usedTotal = 0;
        users.forEach(function (u) {
            if (u.isOverride) overrides++;
            if (!u.unlimited && toNum(u.remaining) <= 0) exhausted++;
            unlocks += toNum(u.aiUnlockCount);
            usedTotal += toNum(u.used);
        });
        var items = [
            { label: '探索者账号', value: fmtInt(users.length), sub: '含站点、演示与测评用户', icon: 'bi-people', tone: 'cyan' },
            { label: '本周已用基础次数', value: fmtInt(usedTotal), sub: '不含管理员 · 含 AI 风控终止扣除', icon: 'bi-activity', tone: 'violet' },
            { label: '专属配额覆盖', value: fmtInt(overrides), sub: '优先于全局默认', icon: 'bi-sliders', tone: 'gold' },
            { label: '本周已用尽', value: fmtInt(exhausted), sub: '0 或已用完基础次数', icon: 'bi-hourglass-bottom', tone: 'red' },
            { label: '可用 AI 星钥', value: fmtInt(unlocks), sub: '不占额外基础次数', icon: 'bi-key', tone: 'green' }
        ];
        return '<div class="mbta-users-summary" role="list" aria-label="配额概览">' + items.map(function (x) {
            return '<div class="mbta-user-sumstat mbta-tone-' + x.tone + '" role="listitem"><span class="mbta-user-sumstat-icon" aria-hidden="true"><i class="bi ' + x.icon + '"></i></span><div><span class="mbta-user-sumstat-label">' + esc(x.label) + '</span><strong class="mbta-user-sumstat-value">' + esc(x.value) + '</strong><span class="mbta-user-sumstat-sub">' + esc(x.sub) + '</span></div></div>';
        }).join('') + '</div>';
    }

    function usersStructureHtml(d) {
        var users = Array.isArray(d.users) ? d.users : [];
        var overrides = 0, exhausted = 0, admins = 0, unlocks = 0;
        users.forEach(function (u) {
            if (u.isOverride) overrides++;
            if (!u.unlimited && toNum(u.remaining) <= 0) exhausted++;
            if (u.isAdmin) admins++;
            if (toNum(u.aiUnlockCount) > 0) unlocks++;
        });
        var globalLimit = toNum(d.settings && d.settings.weeklyLimit, 1);
        return '<div class="mbta-users-layout">' +
            '<div class="mbta-page-intro"><div><h2 class="mbta-page-title">配额与用户</h2><p class="mbta-page-desc">全局默认每周基础次数在「系统设置」中配置，此处可按用户单独覆盖。<b>0</b> 表示暂停本周基础机会，<b>留空</b>表示继承全局默认；管理员不受限；AI 星钥正常完成不占额外基础次数，若被 AI 行为风控异常终止则本次次数照常扣除（并消耗星钥）。</p></div>' +
            '<div class="mbta-page-actions"><button type="button" class="mbta-btn mbta-btn-ghost mbta-btn-sm" data-mbta-goto="settings"><i class="bi bi-sliders2" aria-hidden="true"></i> 全局默认设置</button><button type="button" class="mbta-btn mbta-btn-ghost mbta-btn-sm" data-mbta-goto="ai"><i class="bi bi-cpu" aria-hidden="true"></i> 查看 AI 用量</button></div></div>' +
            '<div class="mbta-users-toolbar">' +
            '<div class="mbta-search-box"><i class="bi bi-search" aria-hidden="true"></i><input class="mbta-input" id="mbtaUsersSearch" type="search" placeholder="搜索用户名 / 邮箱 / UID / 备注" value="' + esc(state.users.search) + '" autocomplete="off" aria-label="搜索用户"></div>' +
            '<select class="mbta-select mbta-users-filter" id="mbtaUsersFilter" aria-label="筛选用户">' +
            mkOption('all', '全部用户', state.users.filter) + mkOption('override', '有专属覆盖 (' + overrides + ')', state.users.filter) + mkOption('exhausted', '本周已用尽 (' + exhausted + ')', state.users.filter) + mkOption('admin', '管理员 (' + admins + ')', state.users.filter) + mkOption('unlock', '有 AI 星钥 (' + unlocks + ')', state.users.filter) +
            '</select>' +
            '<span class="mbta-toolbar-note"><i class="bi bi-globe2" aria-hidden="true"></i> 全局默认：每周 ' + esc(globalLimit) + ' 次</span>' +
            '</div>' +
            usersSummaryHtml(d) +
            '<div id="mbtaUsersArea"></div>' +
            '</div>';
    }

    function userTagsHtml(u) {
        var out = '';
        if (u.isAdmin) out += '<span class="mbta-badge mbta-badge-violet mbta-badge-xs"><i class="bi bi-shield-check" aria-hidden="true"></i>管理员</span>';
        out += sourceBadge(u.source);
        if (u.isOverride) out += '<span class="mbta-badge mbta-badge-gold mbta-badge-xs">专属覆盖</span>';
        if (!u.unlimited && toNum(u.remaining) <= 0) out += '<span class="mbta-badge mbta-badge-red mbta-badge-xs">本周已用尽</span>';
        if (toNum(u.aiUnlockCount) > 0) out += '<span class="mbta-badge mbta-badge-green mbta-badge-xs"><i class="bi bi-key" aria-hidden="true"></i>AI 星钥 ×' + fmtInt(u.aiUnlockCount) + '</span>';
        return out;
    }

    function quotaEditorHtml(u, globalLimit) {
        var id = toNum(u.userId);
        var hasOverrideVal = u.isOverride && u.weeklyLimitOverride !== null && u.weeklyLimitOverride !== undefined;
        var extraParts = [];
        if (u.resetAt) extraParts.push('最近重置 ' + esc(fmtShort(u.resetAt)));
        if (u.updatedBy) extraParts.push('操作人 ' + esc(u.updatedBy));
        var extra = extraParts.length ? ' · ' + extraParts.join(' · ') : '';
        return '<div class="mbta-quota-editor">' +
            '<div class="mbta-quota-fields">' +
            '<label class="mbta-field mbta-quota-field" for="mbtaQuotaInput-' + id + '"><span class="mbta-field-label">专属周上限</span><input class="mbta-input mbta-input-sm" id="mbtaQuotaInput-' + id + '" type="number" inputmode="numeric" min="0" max="1000" step="1" value="' + (hasOverrideVal ? esc(u.weeklyLimitOverride) : '') + '" placeholder="继承全局 · ' + esc(globalLimit) + ' 次/周" data-mbta-quota-limit="' + id + '" aria-describedby="mbtaQuotaHint-' + id + '"></label>' +
            '<label class="mbta-field mbta-quota-field mbta-quota-note" for="mbtaQuotaNote-' + id + '"><span class="mbta-field-label">备注</span><input class="mbta-input mbta-input-sm" id="mbtaQuotaNote-' + id + '" type="text" maxlength="200" value="' + esc(u.note || '') + '" placeholder="可选：记录调整原因，最多 200 字" data-mbta-quota-note="' + id + '"></label>' +
            '</div>' +
            '<div class="mbta-quota-actions">' +
            '<button type="button" class="mbta-btn mbta-btn-primary mbta-btn-sm" data-mbta-action="save-quota" data-mbta-user-id="' + id + '"><i class="bi bi-check2" aria-hidden="true"></i> 保存配额</button>' +
            '<button type="button" class="mbta-btn mbta-btn-ghost mbta-btn-sm" data-mbta-action="reset-quota" data-mbta-user-id="' + id + '"><i class="bi bi-arrow-counterclockwise" aria-hidden="true"></i> 重置本周已用</button>' +
            '</div>' +
            '<p class="mbta-quota-hint" id="mbtaQuotaHint-' + id + '"><i class="bi bi-info-circle" aria-hidden="true"></i> 空 = 继承全局默认（' + esc(globalLimit) + ' 次/周）；<b>0</b> = 暂停本周基础机会；范围 1–1000。' + extra + '</p>' +
            '</div>';
    }

    function userCardHtml(u, settings) {
        var id = toNum(u.userId);
        var username = u.username || ('用户 #' + id);
        var unlimited = !!u.unlimited;
        var globalLimit = toNum(settings.weeklyLimit, 1);
        var effectiveLimit = toNum(u.effectiveLimit, globalLimit);
        var used = toNum(u.used);
        var remaining = toNum(u.remaining);
        var exhausted = !unlimited && remaining <= 0;
        var pct = unlimited ? 0 : effectiveLimit > 0 ? clamp(used / effectiveLimit * 100, 0, 100) : 100;
        var barTone = exhausted ? 'mbta-progress-danger' : pct >= 80 ? 'mbta-progress-warn' : '';
        var limitSub = unlimited ? '管理员不受限' : u.isOverride ? '专属覆盖 · 全局 ' + fmtInt(globalLimit) + ' 次' : '继承全局默认';
        var usedSub = unlimited ? '不占用配额' : exhausted ? '剩余 0 次' : '剩余 ' + fmtInt(remaining) + ' 次';
        var unlockSub = toNum(u.aiUnlockCount) > 0 ? ('最近到期 ' + fmtShort(u.aiUnlockExpiresAt)) : '暂无可用星钥';
        var lastSub = '已完成 ' + fmtInt(u.completedSessions) + ' · ' + (u.lastAssessmentAt ? '最近 ' + fmtShort(u.lastAssessmentAt) : '尚无记录');
        return '<article class="mbta-user-card' + (unlimited ? ' mbta-is-admin' : '') + (exhausted ? ' mbta-is-exhausted' : '') + '" data-mbta-user-card="' + id + '">' +
            '<div class="mbta-user-top">' +
            '<div class="mbta-user-id"><span class="mbta-avatar mbta-avatar-lg" aria-hidden="true">' + esc(initialOf(username)) + '</span><div class="mbta-user-idcopy">' +
            '<div class="mbta-user-name-row"><strong class="mbta-user-name">' + esc(username) + '</strong>' + userTagsHtml(u) + '</div>' +
            '<div class="mbta-user-meta"><span class="mbta-mono">UID ' + esc(id) + '</span>' + (u.email ? '<span>' + esc(u.email) + '</span>' : '') + '</div>' +
            '</div></div>' +
            '<div class="mbta-user-actions">' +
            '<button type="button" class="mbta-btn mbta-btn-ghost mbta-btn-sm mbta-user-assess" data-mbta-view-user="' + id + '"><i class="bi bi-journal-text" aria-hidden="true"></i> 查看测评</button>' +
            '<button type="button" class="mbta-btn mbta-btn-ghost mbta-btn-sm mbta-user-award" data-mbta-action="award-title" data-mbta-user-id="' + id + '"><i class="bi bi-award" aria-hidden="true"></i> 授予头衔</button>' +
            '</div>' +
            '</div>' +
            '<div class="mbta-user-stats">' +
            '<div class="mbta-ustat"><span class="mbta-ustat-label">本周有效上限</span><span class="mbta-ustat-value">' + (unlimited ? '不限' : fmtInt(effectiveLimit) + ' <small>次</small>') + '</span><span class="mbta-ustat-sub">' + esc(limitSub) + '</span></div>' +
            '<div class="mbta-ustat mbta-ustat-usage"><span class="mbta-ustat-label">本周已用 / 上限</span><span class="mbta-ustat-value">' + (unlimited ? '—' : fmtInt(used) + ' <small>/ ' + fmtInt(effectiveLimit) + '</small>') + '</span>' +
            (unlimited ? '' : '<span class="mbta-progress ' + barTone + '" role="img" aria-label="已用配额 ' + fmtInt(pct) + '%"><span style="width:' + pct.toFixed(1) + '%"></span></span>') +
            '<span class="mbta-ustat-sub' + (exhausted ? ' mbta-is-danger' : '') + '">' + esc(usedSub) + '</span></div>' +
            '<div class="mbta-ustat"><span class="mbta-ustat-label">AI 星钥</span><span class="mbta-ustat-value">' + fmtInt(u.aiUnlockCount) + ' <small>枚</small></span><span class="mbta-ustat-sub">' + esc(unlockSub) + '</span></div>' +
            '<div class="mbta-ustat"><span class="mbta-ustat-label">累计测评</span><span class="mbta-ustat-value">' + fmtInt(u.totalSessions) + ' <small>场</small></span><span class="mbta-ustat-sub">' + esc(lastSub) + '</span></div>' +
            '</div>' +
            (unlimited
                ? '<div class="mbta-quota-admin"><i class="bi bi-shield-check" aria-hidden="true"></i><span>管理员账号不受每周配额限制，不会消耗基础测评机会，也无需设置专属上限。</span></div>'
                : quotaEditorHtml(u, globalLimit)) +
            '</article>';
    }

    function usersPagerHtml(page, totalPages, filteredCount, totalCount) {
        return '<div class="mbta-pager"><span class="mbta-pager-info">筛选后 ' + fmtInt(filteredCount) + ' 位 / 共 ' + fmtInt(totalCount) + ' 位 · 第 ' + page + ' / ' + totalPages + ' 页</span><nav class="mbta-pager-btns" aria-label="用户列表分页">' + pagerButtonsHtml(page, totalPages, 'data-mbta-upage') + '</nav></div>';
    }

    function renderUsersList() {
        var area = byId('mbtaUsersArea');
        if (!area) return;
        var d = state.dashboard;
        if (!d) return;
        var users = Array.isArray(d.users) ? d.users : [];
        var filtered = filteredUsers();
        var totalPages = Math.max(1, Math.ceil(filtered.length / state.users.pageSize));
        state.users.page = clamp(state.users.page, 1, totalPages);
        var page = state.users.page;
        var pageSize = state.users.pageSize;
        var pageItems = filtered.slice((page - 1) * pageSize, page * pageSize);
        var settings = d.settings || {};
        var html = '<div class="mbta-table-meta mbta-users-meta"><span>显示 <b>' + fmtInt(pageItems.length) + '</b> 位 · 筛选后 <b>' + fmtInt(filtered.length) + '</b> 位 · 共 <b>' + fmtInt(users.length) + '</b> 位探索者</span><span>配额按北京时间自然周重置 · 管理员不受限</span></div>';
        if (!filtered.length) {
            html += users.length === 0
                ? emptyStateHtml({ icon: 'bi-people', title: '暂无用户数据', text: '当站点存在注册用户或测评记录后，用户会出现在这里。' })
                : emptyStateHtml({ icon: 'bi-person-x', title: '没有符合条件的探索者', text: '试试更换关键词或筛选条件后再查看。', action: 'reset-user-filters', actionLabel: '重置筛选' });
        } else {
            html += '<div class="mbta-users-list">' + pageItems.map(function (u) { return userCardHtml(u, settings); }).join('') + '</div>' + usersPagerHtml(page, totalPages, filtered.length, users.length);
        }
        area.innerHTML = html;
    }

    function renderUsers() {
        var panel = byId('mbtaPanel-users');
        if (!panel) return;
        if (state.dashboardLoading && !state.dashboard) { panel.innerHTML = usersSkeletonHtml(); return; }
        if (!state.dashboard) { panel.innerHTML = errorStateHtml(state.dashboardError || '加载用户数据失败', 'retry-dashboard', '重新加载用户'); return; }
        panel.innerHTML = usersStructureHtml(state.dashboard);
        renderUsersList();
    }

    function resetUserFilters() {
        state.users.search = '';
        state.users.filter = 'all';
        state.users.page = 1;
        var s = byId('mbtaUsersSearch');
        if (s) s.value = '';
        var f = byId('mbtaUsersFilter');
        if (f) f.value = 'all';
        renderUsersList();
    }

    function scrollUsersTop() {
        var el = byId('mbtaUsersArea');
        if (!el) return;
        var top = el.getBoundingClientRect().top + window.pageYOffset - 86;
        window.scrollTo({ top: Math.max(0, top), behavior: scrollBehavior() });
    }

    /* ======================================================================
     * AI 用量与日志
     * ====================================================================== */

    function aiSkeletonHtml() {
        return '<div class="mbta-initial-skel" aria-hidden="true"><div class="mbta-skel mbta-skel-chart"></div><div class="mbta-skel mbta-skel-toolbar"></div><div class="mbta-skel mbta-skel-table"></div></div>' +
            '<p class="mbta-loading-line" role="status"><span class="mbta-spinner" aria-hidden="true"></span> 正在加载 AI 用量与日志…</p>';
    }

    function aiUsageTableHtml(d) {
        var all = Array.isArray(d.aiUsageByUser) ? d.aiUsageByUser : [];
        var ai = d.ai || {};
        var q = state.ai.search.trim().toLowerCase();
        var rows = all.filter(function (u) {
            if (!q) return true;
            return String(u.username || '').toLowerCase().indexOf(q) !== -1 || String(u.userId === null || u.userId === undefined ? '' : u.userId).indexOf(q) !== -1;
        });
        if (!all.length) {
            return emptyStateHtml({
                icon: 'bi-cpu',
                title: '尚无实时模型调用',
                text: ai.live ? '实时模型已就绪，但还没有产生调用记录；完成 AI 智能体或 AI 解读后，这里会出现按用户汇总。' : '当前为本地心象推演引擎兜底（未配置模型密钥），Token 消耗为 0；启用实时模型后，这里会显示按用户汇总。',
                small: true
            });
        }
        if (!rows.length) {
            return '<div class="mbta-table-meta"><span>显示 <b>0</b> / 共 <b>' + fmtInt(all.length) + '</b> 位用户</span></div>' +
                emptyStateHtml({ icon: 'bi-search', title: '没有匹配的用户', text: '没有用户名或 UID 匹配「' + state.ai.search.trim() + '」。', small: true, action: 'clear-ai-search', actionLabel: '清空搜索' });
        }
        var sums = { calls: 0, failed: 0, prompt: 0, completion: 0, total: 0, cost: 0 };
        var bodyRows = rows.map(function (u) {
            var calls = toNum(u.calls);
            var failed = toNum(u.failedCalls);
            sums.calls += calls; sums.failed += failed;
            sums.prompt += toNum(u.promptTokens); sums.completion += toNum(u.completionTokens);
            sums.total += toNum(u.totalTokens); sums.cost += toNum(u.cost);
            var name = u.username || ('用户 #' + u.userId);
            return '<tr>' +
                '<td><div class="mbta-user-cell"><span class="mbta-avatar mbta-avatar-sm" aria-hidden="true">' + esc(initialOf(name)) + '</span><div class="mbta-user-cell-copy"><span class="mbta-cell-strong">' + esc(name) + '</span><span class="mbta-cell-sub mbta-mono">UID ' + esc(u.userId) + '</span></div></div></td>' +
                '<td class="mbta-num"><span class="mbta-mono">' + fmtInt(calls) + '</span></td>' +
                '<td class="mbta-num"><span class="mbta-mono' + (failed > 0 ? ' mbta-text-danger' : '') + '">' + fmtInt(failed) + '</span></td>' +
                '<td class="mbta-num"><span class="mbta-mono">' + fmtInt(u.promptTokens) + '</span></td>' +
                '<td class="mbta-num"><span class="mbta-mono">' + fmtInt(u.completionTokens) + '</span></td>' +
                '<td class="mbta-num"><span class="mbta-mono mbta-num-strong">' + fmtInt(u.totalTokens) + '</span></td>' +
                '<td class="mbta-num"><span class="mbta-mono">' + fmtMoney(u.cost) + '</span></td>' +
                '<td class="mbta-num"><span class="mbta-mono">' + esc(fmtMs(u.avgLatencyMs)) + '</span></td>' +
                '</tr>';
        }).join('');
        return '<div class="mbta-table-meta"><span>显示 <b>' + fmtInt(rows.length) + '</b> / 共 <b>' + fmtInt(all.length) + '</b> 位用户</span><span>仅统计实时模型调用 · 成本为估算值</span></div>' +
            '<div class="mbta-table-wrap" role="region" aria-label="按用户 AI 用量" tabindex="0">' +
            '<table class="mbta-table mbta-ai-usage-table"><caption class="mbta-sr-only">按用户 AI 用量</caption>' +
            '<thead><tr><th scope="col">用户</th><th scope="col" class="mbta-num">调用</th><th scope="col" class="mbta-num">失败</th><th scope="col" class="mbta-num">输入 Tokens</th><th scope="col" class="mbta-num">输出 Tokens</th><th scope="col" class="mbta-num">总 Tokens</th><th scope="col" class="mbta-num">估算成本</th><th scope="col" class="mbta-num">平均延迟</th></tr></thead>' +
            '<tbody>' + bodyRows + '</tbody>' +
            '<tfoot><tr><td>合计 · ' + fmtInt(rows.length) + ' 位用户</td><td class="mbta-num"><span class="mbta-mono">' + fmtInt(sums.calls) + '</span></td><td class="mbta-num"><span class="mbta-mono' + (sums.failed > 0 ? ' mbta-text-danger' : '') + '">' + fmtInt(sums.failed) + '</span></td><td class="mbta-num"><span class="mbta-mono">' + fmtInt(sums.prompt) + '</span></td><td class="mbta-num"><span class="mbta-mono">' + fmtInt(sums.completion) + '</span></td><td class="mbta-num"><span class="mbta-mono">' + fmtInt(sums.total) + '</span></td><td class="mbta-num"><span class="mbta-mono">' + fmtMoney(sums.cost) + '</span></td><td class="mbta-num"><span class="mbta-muted">—</span></td></tr></tfoot>' +
            '</table></div>';
    }

    function renderAiUsageTable() {
        var area = byId('mbtaAiUsageArea');
        if (!area || !state.dashboard) return;
        area.innerHTML = aiUsageTableHtml(state.dashboard);
    }

    function aiLogsAreaHtml(d) {
        var all = Array.isArray(d.recentLogs) ? d.recentLogs : [];
        var rows = state.ai.onlyFailed ? all.filter(function (l) { return !l.success; }) : all;
        if (!all.length) {
            return emptyStateHtml({ icon: 'bi-terminal', title: '暂无 AI 调用日志', text: '实时模型调用与本地报告生成都会记录在此；本地兜底调用的 Token 为 0。', small: true });
        }
        if (!rows.length) {
            return '<div class="mbta-table-meta"><span>显示 <b>0</b> / 共 <b>' + fmtInt(all.length) + '</b> 条</span></div>' +
                emptyStateHtml({ icon: 'bi-check2-circle', title: '没有失败的调用记录', text: '最近 ' + fmtInt(all.length) + ' 条 AI 调用全部成功。取消勾选「只看失败」可查看全部。', small: true });
        }
        return '<div class="mbta-table-meta"><span>显示 <b>' + fmtInt(rows.length) + '</b> / 共 <b>' + fmtInt(all.length) + '</b> 条</span><span>最近 40 条 · 时间为北京时间</span></div>' + aiLogsTableHtml(rows, false);
    }

    function renderAiLogsTable() {
        var area = byId('mbtaAiLogsArea');
        if (!area || !state.dashboard) return;
        area.innerHTML = aiLogsAreaHtml(state.dashboard);
    }

    function renderAi() {
        var panel = byId('mbtaPanel-ai');
        if (!panel) return;
        if (state.dashboardLoading && !state.dashboard) { panel.innerHTML = aiSkeletonHtml(); return; }
        if (!state.dashboard) { panel.innerHTML = errorStateHtml(state.dashboardError || '加载 AI 用量失败', 'retry-dashboard', '重新加载 AI 数据'); return; }
        var d = state.dashboard;
        var s = d.stats || {};
        var ai = d.ai || {};
        var logsAll = Array.isArray(d.recentLogs) ? d.recentLogs : [];
        var avgLatency = toNum(s.avgLatencyMs);
        var summaryItems = [
            { label: '实时调用', value: fmtInt(s.liveCalls), sub: '全部实时模型调用', tone: 'violet', icon: 'bi-broadcast' },
            { label: '失败调用', value: fmtInt(s.failedCalls), sub: '含超时与格式错误', tone: toNum(s.failedCalls) > 0 ? 'red' : 'muted', icon: 'bi-exclamation-octagon' },
            { label: 'Token 输入 / 输出', value: fmtInt(s.promptTokens) + ' / ' + fmtInt(s.completionTokens), sub: '合计 ' + fmtInt(s.totalTokens), tone: 'cyan', icon: 'bi-hexagon-half' },
            { label: '估算成本', value: fmtMoney(s.totalCost), sub: '按当前单价估算，仅供参考', tone: 'gold', icon: 'bi-coin' },
            { label: '平均延迟', value: avgLatency > 0 ? fmtMs(avgLatency) : '—', sub: '实时模型调用平均', tone: 'cyan', icon: 'bi-stopwatch' },
            { label: '本地兜底调用', value: fmtInt(s.localReportCalls), sub: '0 Token · 不计费', tone: 'green', icon: 'bi-cpu' }
        ];
        var summaryHtml = summaryItems.map(function (x) {
            return '<div class="mbta-ai-summary-item mbta-tone-' + x.tone + '"><span class="mbta-ai-summary-icon" aria-hidden="true"><i class="bi ' + x.icon + '"></i></span><div><span class="mbta-ai-summary-label">' + esc(x.label) + '</span><strong class="mbta-ai-summary-value">' + esc(x.value) + '</strong><span class="mbta-ai-summary-sub">' + esc(x.sub) + '</span></div></div>';
        }).join('');
        panel.innerHTML =
            '<div class="mbta-grid mbta-ai-top"><div class="mbta-span-12">' + aiStatusCardHtml(d, 'ai') + '</div></div>' +
            '<section class="mbta-card mbta-ai-usage-card" aria-labelledby="mbtaAiUsageTitle">' +
            '<div class="mbta-card-head mbta-ai-usage-head"><div><div class="mbta-card-kicker">TOKEN LEDGER</div><h3 class="mbta-card-title" id="mbtaAiUsageTitle">按用户 AI 用量</h3><p class="mbta-card-sub">仅统计实时模型调用（deepseek）；本地心象推演兜底不产生 Token 消耗。</p></div>' +
            '<div class="mbta-ai-usage-tools"><div class="mbta-search-box mbta-search-box-sm"><i class="bi bi-search" aria-hidden="true"></i><input class="mbta-input" id="mbtaAiUsageSearch" type="search" placeholder="搜索用户名 / UID" value="' + esc(state.ai.search) + '" autocomplete="off" aria-label="搜索 AI 用量用户"></div></div></div>' +
            '<div class="mbta-ai-summary" role="list" aria-label="AI 用量摘要">' + summaryHtml + '</div>' +
            '<div id="mbtaAiUsageArea">' + aiUsageTableHtml(d) + '</div>' +
            '</section>' +
            '<section class="mbta-card mbta-ai-logs-card" aria-labelledby="mbtaAiLogsTitle">' +
            '<div class="mbta-card-head"><div><div class="mbta-card-kicker">CALL TRACE</div><h3 class="mbta-card-title" id="mbtaAiLogsTitle">最近 AI 调用日志</h3><p class="mbta-card-sub">最近 ' + fmtInt(logsAll.length) + ' 条（上限 40 条）· 含本地兜底调用 · 失败原因可展开查看。</p></div>' +
            '<label class="mbta-check" for="mbtaAiFailedOnly"><input type="checkbox" id="mbtaAiFailedOnly"' + (state.ai.onlyFailed ? ' checked' : '') + '><span class="mbta-check-box" aria-hidden="true"></span><span>只看失败</span></label></div>' +
            '<div class="mbta-export-strip" aria-label="数据导出"><span class="mbta-export-strip-label"><i class="bi bi-box-arrow-down" aria-hidden="true"></i> 导出数据</span>' +
            '<a class="mbta-btn mbta-btn-ghost mbta-btn-xs" href="/api/mbti/admin/export/tokens"><i class="bi bi-hexagon-half" aria-hidden="true"></i> Token 用量</a>' +
            '<a class="mbta-btn mbta-btn-ghost mbta-btn-xs" href="/api/mbti/admin/export/ai-logs"><i class="bi bi-terminal" aria-hidden="true"></i> AI 调用日志</a>' +
            '<a class="mbta-btn mbta-btn-ghost mbta-btn-xs" href="/api/mbti/admin/export/answers"><i class="bi bi-list-check" aria-hidden="true"></i> 逐题作答</a>' +
            '<a class="mbta-btn mbta-btn-ghost mbta-btn-xs" href="/api/mbti/admin/export/sessions"><i class="bi bi-journal-text" aria-hidden="true"></i> 测评记录</a>' +
            '</div>' +
            '<div id="mbtaAiLogsArea">' + aiLogsAreaHtml(d) + '</div>' +
            '</section>';
    }

    /* ======================================================================
     * 系统设置
     * ====================================================================== */

    function settingsSkeletonHtml() {
        return '<div class="mbta-initial-skel" aria-hidden="true"><div class="mbta-skel mbta-skel-toolbar"></div><div class="mbta-skel mbta-skel-chart"></div><div class="mbta-skel mbta-skel-row"></div></div>' +
            '<p class="mbta-loading-line" role="status"><span class="mbta-spinner" aria-hidden="true"></span> 正在加载系统设置…</p>';
    }

    function normalizeSettings(s) {
        s = s || {};
        var dv = ['public', 'members', 'private'].indexOf(s.defaultVisibility) !== -1 ? s.defaultVisibility : 'public';
        return {
            weeklyLimit: clamp(toNum(s.weeklyLimit, 1), 0, 100),
            standardEnabled: s.standardEnabled !== false,
            fullEnabled: s.fullEnabled !== false,
            aiEnabled: s.aiEnabled !== false,
            followUpEnabled: s.followUpEnabled !== false,
            maxFollowUps: clamp(toNum(s.maxFollowUps, 2), 0, 4),
            aiUnlockDays: clamp(toNum(s.aiUnlockDays, 7), 1, 90),
            publicWallEnabled: s.publicWallEnabled !== false,
            homeBannerEnabled: s.homeBannerEnabled !== false,
            defaultVisibility: dv,
            allowTitleVisibility: s.allowTitleVisibility !== false,
            dataRetentionDays: clamp(toNum(s.dataRetentionDays, 365), 30, 3650)
        };
    }

    function numberFieldHtml(name, label, min, max, value, hint, unit) {
        return '<label class="mbta-field" for="mbtaSet-' + name + '">' +
            '<span class="mbta-field-label">' + esc(label) + '</span>' +
            '<span class="mbta-input-affix"><input class="mbta-input" id="mbtaSet-' + name + '" data-mbta-setting="' + name + '" type="number" inputmode="numeric" min="' + min + '" max="' + max + '" step="1" value="' + esc(value) + '" aria-describedby="mbtaSetHint-' + name + '"><span class="mbta-input-unit">' + esc(unit || '') + '</span></span>' +
            '<span class="mbta-field-hint" id="mbtaSetHint-' + name + '">' + esc(hint) + '</span>' +
            '</label>';
    }

    function toggleFieldHtml(name, label, desc, checked) {
        return '<label class="mbta-toggle-row" for="mbtaSet-' + name + '">' +
            '<span class="mbta-toggle-copy"><strong>' + esc(label) + '</strong><small>' + esc(desc) + '</small></span>' +
            '<span class="mbta-switch"><input type="checkbox" id="mbtaSet-' + name + '" data-mbta-setting="' + name + '"' + (checked ? ' checked' : '') + '><span class="mbta-switch-track" aria-hidden="true"></span></span>' +
            '</label>';
    }

    function settingsStructureHtml(d) {
        var raw = d.settings || {};
        var s = normalizeSettings(raw);
        var vis = s.defaultVisibility;
        var visOpts = mkOption('public', '所有人可见（public）', vis) + mkOption('members', '仅登录用户可见（members）', vis) + mkOption('private', '仅自己可见（private）', vis);
        return '<div class="mbta-page-intro"><div><h2 class="mbta-page-title">系统设置</h2><p class="mbta-page-desc">调整全局配额、版本开放、追问策略与展示开关。保存后即时生效，所有用户下一次请求即采用新配置。</p></div></div>' +
            '<div class="mbta-security-banner" role="note">' +
            '<span class="mbta-security-icon" aria-hidden="true"><i class="bi bi-shield-lock"></i></span>' +
            '<div><strong>密钥安全边界</strong><p>模型密钥仅从服务器环境变量读取，绝不在浏览器或数据库中保存、展示。本页显示的价格、模型名与端点主机均来自服务端运行时配置。</p></div>' +
            '</div>' +
            '<div class="mbta-settings-layout">' +
            '<form class="mbta-settings-form" id="mbtaSettingsForm" novalidate autocomplete="off">' +
            '<section class="mbta-card mbta-settings-card">' +
            '<div class="mbta-card-head"><div><div class="mbta-card-kicker">QUOTA &amp; RHYTHM</div><h3 class="mbta-card-title">配额与节奏</h3><p class="mbta-card-sub">控制每位探索者的基础测评机会、AI 星钥有效期与数据保留参考。</p></div></div>' +
            '<div class="mbta-field-grid mbta-field-grid-3">' +
            numberFieldHtml('weeklyLimit', '全局每周默认基础次数', 0, 100, s.weeklyLimit, '1 = 每人每周一次；0 = 暂停所有非管理员的基础测评；管理员不受限。', '次 / 周') +
            numberFieldHtml('aiUnlockDays', 'AI 星钥有效期', 1, 90, s.aiUnlockDays, '完成标准版 / 完整版后，AI 智能体解锁资格的有效天数。', '天') +
            numberFieldHtml('dataRetentionDays', '数据保留参考天数', 30, 3650, s.dataRetentionDays, '仅作为隐私说明中的保留周期参考，不会自动删除历史数据。', '天') +
            '</div>' +
            '</section>' +
            '<section class="mbta-card mbta-settings-card">' +
            '<div class="mbta-card-head"><div><div class="mbta-card-kicker">VERSIONS &amp; FOLLOW-UP</div><h3 class="mbta-card-title">版本开放与追问</h3><p class="mbta-card-sub">关闭某个版本后，新测评将无法选择该版本；已有记录不受影响。</p></div></div>' +
            '<div class="mbta-toggle-list">' +
            toggleFieldHtml('standardEnabled', '标准版 · 星轨速测', '44 题（40 主轴 + 4 注意力校验），约 5–8 分钟；完成后可解锁 AI 智能体。', s.standardEnabled) +
            toggleFieldHtml('fullEnabled', '完整版 · 深空全析', '88 题（80 主轴 + 8 注意力校验），题量更完整，含边界追问与跨体系采样，生成完整深度报告。', s.fullEnabled) +
            toggleFieldHtml('aiEnabled', 'AI 智能体 · 超维共创', '允许使用 AI 星钥开启 AI 智能体共创测评；未解锁用户不可进入。', s.aiEnabled) +
            toggleFieldHtml('followUpEnabled', '边界追问', '当某个维度偏好接近临界值时，动态追加 1–4 道情景题确认倾向。', s.followUpEnabled) +
            '</div>' +
            '<div class="mbta-field-grid mbta-field-grid-1 mbta-field-inset">' +
            numberFieldHtml('maxFollowUps', '每个维度最多追问数', 0, 4, s.maxFollowUps, '0 = 不追问（即使上方开启）；最多 4 题。', '题') +
            '</div>' +
            '</section>' +
            '<section class="mbta-card mbta-settings-card">' +
            '<div class="mbta-card-head"><div><div class="mbta-card-kicker">SPECTRUM &amp; VISIBILITY</div><h3 class="mbta-card-title">光谱与展示</h3><p class="mbta-card-sub">控制成员光谱、首页宣传位以及头衔可见性的默认策略。</p></div></div>' +
            '<div class="mbta-toggle-list">' +
            toggleFieldHtml('publicWallEnabled', '公开成员光谱', '开启后，成员可在 /Mbti/Spectrum 浏览公开头衔与人格星图卡片。', s.publicWallEnabled) +
            toggleFieldHtml('homeBannerEnabled', '首页宣传展示', '在首页展示人格星图的入口宣传位。', s.homeBannerEnabled) +
            toggleFieldHtml('allowTitleVisibility', '允许用户自设头衔可见范围', '允许用户在「我的星图」中把个人资料与头衔设为公开 / 仅登录用户 / 仅自己可见。', s.allowTitleVisibility) +
            '</div>' +
            '<div class="mbta-field-grid mbta-field-grid-1 mbta-field-inset">' +
            '<label class="mbta-field" for="mbtaSet-defaultVisibility"><span class="mbta-field-label">新用户头衔默认可见范围</span><select class="mbta-select" id="mbtaSet-defaultVisibility" data-mbta-setting="defaultVisibility">' + visOpts + '</select><span class="mbta-field-hint">新用户首次生成档案时采用；用户已自行设置的可见范围不会被覆盖。</span></label>' +
            '</div>' +
            '</section>' +
            '<div class="mbta-settings-savebar">' +
            '<div class="mbta-settings-status" id="mbtaSettingsStatus"><i class="bi bi-check2-circle" aria-hidden="true"></i><span>保存后立即生效；当前显示为已保存配置。</span></div>' +
            '<div class="mbta-settings-saveactions">' +
            '<button type="button" class="mbta-btn mbta-btn-ghost mbta-btn-sm" data-mbta-action="reset-settings"><i class="bi bi-arrow-counterclockwise" aria-hidden="true"></i> 还原为已保存值</button>' +
            '<button type="submit" class="mbta-btn mbta-btn-primary" id="mbtaSettingsSubmit"><i class="bi bi-check2" aria-hidden="true"></i><span>保存系统设置</span></button>' +
            '</div>' +
            '</div>' +
            '</form>' +
            '<aside class="mbta-settings-side">' +
            '<section class="mbta-card mbta-version-card">' +
            '<div class="mbta-card-head"><div><div class="mbta-card-kicker">COMPLIANCE</div><h3 class="mbta-card-title">版本与合规</h3><p class="mbta-card-sub">只读信息，来自当前生效配置。</p></div></div>' +
            '<dl class="mbta-version-list">' +
            '<div><dt>隐私政策版本</dt><dd class="mbta-mono">' + esc(raw.privacyVersion || '—') + '</dd></div>' +
            '<div><dt>免责声明版本</dt><dd class="mbta-mono">' + esc(raw.disclaimerVersion || '—') + '</dd></div>' +
            '<div><dt>配置最近更新</dt><dd>' + esc(fmtFull(raw.updatedAt)) + '</dd></div>' +
            '</dl>' +
            '<p class="mbta-version-note"><i class="bi bi-info-circle" aria-hidden="true"></i> 版本号随隐私政策 / 免责声明内容发布流程维护；本页仅展示当前生效版本，不支持直接修改。</p>' +
            '</section>' +
            '<section class="mbta-card mbta-settings-help">' +
            '<div class="mbta-card-head"><div><div class="mbta-card-kicker">OPERATING NOTES</div><h3 class="mbta-card-title">生效与边界</h3></div></div>' +
            '<ul class="mbta-help-list">' +
            '<li><i class="bi bi-check2" aria-hidden="true"></i><span>保存即生效：配额上限、版本开关与展示策略会立即作用于后续请求。</span></li>' +
            '<li><i class="bi bi-check2" aria-hidden="true"></i><span>管理员账号不受每周基础次数限制，也不适用 AI 行为风控终止；AI 星钥正常完成不占用基础次数，异常终止仍会扣除。</span></li>' +
            '<li><i class="bi bi-check2" aria-hidden="true"></i><span>撤回记录会隐藏头衔并释放本周配额；恢复后头衔可在「我的星图」重新佩戴。</span></li>' +
            '<li><i class="bi bi-check2" aria-hidden="true"></i><span>单用户覆盖在「配额与用户」中按用户单独设置，优先于全局默认。</span></li>' +
            '</ul>' +
            '<button type="button" class="mbta-btn mbta-btn-ghost mbta-btn-sm mbta-help-link" data-mbta-goto="users"><i class="bi bi-people" aria-hidden="true"></i> 前往配额与用户</button>' +
            '</section>' +
            '</aside>' +
            '</div>';
    }

    function renderSettings() {
        var panel = byId('mbtaPanel-settings');
        if (!panel) return;
        if (state.dashboardLoading && !state.dashboard) { panel.innerHTML = settingsSkeletonHtml(); return; }
        if (!state.dashboard) { panel.innerHTML = errorStateHtml(state.dashboardError || '加载系统设置失败', 'retry-dashboard', '重新加载设置'); return; }
        panel.innerHTML = settingsStructureHtml(state.dashboard);
        state.settingsDirty = false;
        setSettingsDirtyUi();
    }

    function setSettingsDirtyUi() {
        var status = byId('mbtaSettingsStatus');
        if (!status) return;
        if (state.settingsDirty) {
            status.className = 'mbta-settings-status mbta-is-dirty';
            status.innerHTML = '<i class="bi bi-exclamation-circle" aria-hidden="true"></i><span>有未保存的更改；点击「保存系统设置」后生效。</span>';
        } else {
            status.className = 'mbta-settings-status';
            status.innerHTML = '<i class="bi bi-check2-circle" aria-hidden="true"></i><span>保存后立即生效；当前显示为已保存配置。</span>';
        }
    }

    function markSettingsDirty() {
        if (!byId('mbtaSettingsForm')) return;
        if (state.settingsDirty) return;
        state.settingsDirty = true;
        setSettingsDirtyUi();
    }

    function markFieldInvalid(el, message) {
        if (!el) return;
        var scope = (el.closest && el.closest('form')) || root;
        Array.prototype.forEach.call(scope.querySelectorAll('.mbta-is-invalid'), function (x) {
            x.classList.remove('mbta-is-invalid');
            x.removeAttribute('aria-invalid');
        });
        el.classList.add('mbta-is-invalid');
        el.setAttribute('aria-invalid', 'true');
        try {
            el.focus({ preventScroll: true });
            if (el.scrollIntoView) el.scrollIntoView({ behavior: scrollBehavior(), block: 'center' });
        } catch (e) { /* ignore */ }
        if (message) toast(message, 'error');
    }

    function readSettingsForm() {
        var form = byId('mbtaSettingsForm');
        if (!form) throw new Error('设置表单不存在');
        function field(name) { return form.querySelector('[data-mbta-setting="' + name + '"]'); }
        function num(name, label, min, max) {
            var el = field(name);
            if (!el) throw new Error('缺少字段：' + label);
            var raw = String(el.value === null || el.value === undefined ? '' : el.value).trim();
            if (!/^\d+$/.test(raw)) {
                var m1 = label + '需填写 ' + min + '–' + max + ' 的整数';
                markFieldInvalid(el, m1);
                throw new Error(m1);
            }
            var n = Number(raw);
            if (n < min || n > max) {
                var m2 = label + '需在 ' + min + '–' + max + ' 之间';
                markFieldInvalid(el, m2);
                throw new Error(m2);
            }
            return n;
        }
        var visEl = field('defaultVisibility');
        var visVal = visEl && ['public', 'members', 'private'].indexOf(visEl.value) !== -1 ? visEl.value : 'public';
        return {
            weeklyLimit: num('weeklyLimit', '全局每周默认基础次数', 0, 100),
            standardEnabled: !!field('standardEnabled').checked,
            fullEnabled: !!field('fullEnabled').checked,
            aiEnabled: !!field('aiEnabled').checked,
            followUpEnabled: !!field('followUpEnabled').checked,
            maxFollowUps: num('maxFollowUps', '每个维度最多追问数', 0, 4),
            aiUnlockDays: num('aiUnlockDays', 'AI 星钥有效期', 1, 90),
            publicWallEnabled: !!field('publicWallEnabled').checked,
            homeBannerEnabled: !!field('homeBannerEnabled').checked,
            defaultVisibility: visVal,
            allowTitleVisibility: !!field('allowTitleVisibility').checked,
            dataRetentionDays: num('dataRetentionDays', '数据保留参考天数', 30, 3650)
        };
    }

    async function submitSettingsForm() {
        var btn = byId('mbtaSettingsSubmit');
        if (!btn || btn.disabled) return;
        var payload;
        try { payload = readSettingsForm(); } catch (err) { return; }
        setButtonBusy(btn, true, '保存中…');
        try {
            var resp = await api(API + '/settings', { method: 'POST', body: payload });
            state.settingsDirty = false;
            if (state.dashboard) state.dashboard.settings = Object.assign({}, state.dashboard.settings || {}, resp.settings || payload);
            toast(resp.message || '系统设置已保存并即时生效', 'success');
            var ok = await loadDashboard({ silent: true });
            if (!ok) renderSettings();
            focusIfLost(['#mbtaSettingsSubmit']);
        } catch (err) {
            toast((err && err.message) || '保存系统设置失败', 'error');
            setButtonBusy(btn, false);
        } finally {
            setButtonBusy(btn, false);
        }
    }

    function resetSettingsForm() {
        state.settingsDirty = false;
        renderSettings();
        toast('已还原为已保存的配置', 'info');
        focusIfLost(['#mbtaSettingsSubmit']);
    }

    /* ======================================================================
     * 记录详情抽屉
     * ====================================================================== */

    var refs = {
        drawerLayer: byId('mbtaDrawerLayer'),
        drawer: byId('mbtaDrawer'),
        drawerInner: byId('mbtaDrawerInner'),
        titleModal: byId('mbtaTitleModal'),
        titleBox: root.querySelector('#mbtaTitleModal .mbta-modal'),
        confirmModal: byId('mbtaConfirmModal'),
        confirmBox: root.querySelector('#mbtaConfirmModal .mbta-modal'),
        exportMenu: byId('mbtaExportMenu'),
        panels: {}
    };
    TABS.forEach(function (t) { refs.panels[t] = byId('mbtaPanel-' + t); });

    var drawerCloseTimer = null;
    var titleCloseTimer = null;

    function syncBodyLock() {
        var locked = !!(state.drawer.open || state.titleModalOpen || state.confirmModalOpen);
        document.body.classList.toggle('mbta-body-lock', locked);
    }

    function inlineEmptyHtml(icon, title, text, action, actionLabel) {
        return '<div class="mbta-inline-empty"><span class="mbta-inline-empty-icon" aria-hidden="true"><i class="bi ' + esc(icon || 'bi-stars') + '"></i></span><div><strong>' + esc(title || '') + '</strong><p>' + esc(text || '') + '</p>' +
            (action ? '<button type="button" class="mbta-btn mbta-btn-ghost mbta-btn-xs" data-mbta-action="' + esc(action) + '"><i class="bi bi-arrow-counterclockwise" aria-hidden="true"></i>' + esc(actionLabel || '重置') + '</button>' : '') +
            '</div></div>';
    }

    function openDrawer(publicId, trigger) {
        publicId = String(publicId || '').trim();
        if (!publicId) return;
        clearTimeout(drawerCloseTimer);
        state.drawer.open = true;
        state.drawer.publicId = publicId;
        state.drawer.trigger = trigger || null;
        state.drawer.data = null;
        state.drawer.error = null;
        state.answerFilter = { search: '', onlyFlagged: false };
        refs.drawerLayer.hidden = false;
        syncBodyLock();
        void refs.drawerLayer.offsetWidth;
        refs.drawerLayer.classList.add('mbta-is-open');
        try { refs.drawer.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
        syncUrl();
        loadDrawerDetail(publicId);
    }

    function closeDrawer() {
        if (!state.drawer.open) return;
        var publicId = state.drawer.publicId;
        var trigger = state.drawer.trigger;
        state.drawer.open = false;
        state.drawer.seq++;
        state.drawer.publicId = null;
        state.drawer.data = null;
        state.drawer.loading = false;
        state.drawer.error = null;
        state.drawer.trigger = null;
        refs.drawerLayer.classList.remove('mbta-is-open');
        syncBodyLock();
        syncUrl();
        clearTimeout(drawerCloseTimer);
        drawerCloseTimer = setTimeout(function () {
            if (!state.drawer.open) {
                refs.drawerLayer.hidden = true;
                refs.drawerInner.innerHTML = '';
            }
        }, prefersReduced() ? 0 : 300);
        setTimeout(function () {
            if (state.drawer.open) return;
            var target = null;
            if (trigger && document.contains(trigger)) target = trigger;
            if (!target && publicId) {
                // 仅从当前可见的分区里寻找触发按钮，避免命中隐藏面板中的同名记录。
                var btns = root.querySelectorAll('.mbta-panel:not([hidden]) [data-mbta-open-session]');
                for (var i = 0; i < btns.length; i++) {
                    if (btns[i].getAttribute('data-mbta-open-session') === publicId) { target = btns[i]; break; }
                }
            }
            if (!target) target = root.querySelector('.mbta-tab.mbta-is-active');
            if (target) { try { target.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
        }, 0);
    }

    async function loadDrawerDetail(publicId, opts) {
        opts = opts || {};
        var quiet = !!opts.quiet;
        var seq = ++state.drawer.seq;
        if (!quiet) {
            state.drawer.loading = true;
            state.drawer.error = null;
            state.drawer.data = null;
            renderDrawer();
        }
        try {
            var data = await api(API + '/session/' + encodeURIComponent(publicId));
            if (seq !== state.drawer.seq || !state.drawer.open || state.drawer.publicId !== publicId) return false;
            state.drawer.loading = false;
            state.drawer.error = null;
            state.drawer.data = data;
            renderDrawer();
            return true;
        } catch (err) {
            if (seq !== state.drawer.seq || !state.drawer.open || state.drawer.publicId !== publicId) return false;
            state.drawer.loading = false;
            if (quiet && state.drawer.data) {
                toast((err && err.message) || '详情刷新失败', 'error');
                return false;
            }
            state.drawer.error = (err && err.message) || '加载详情失败';
            renderDrawer();
            return false;
        }
    }

    function renderDrawer() {
        var inner = refs.drawerInner;
        if (!inner) return;
        if (state.drawer.loading) {
            inner.innerHTML = drawerSkeletonHtml();
            return;
        }
        if (state.drawer.error || !state.drawer.data) {
            inner.innerHTML = drawerErrorHtml(state.drawer.error || '暂无详情数据');
            return;
        }
        inner.innerHTML = drawerLoadedHtml(state.drawer.data);
        requestAnimationFrame(function () {
            if (!state.drawer.open) return;
            var ae = document.activeElement;
            if (!ae || ae === document.body || !refs.drawer.contains(ae)) {
                try { refs.drawer.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
            }
        });
    }

    function drawerCloseBtnHtml() {
        return '<button type="button" class="mbta-icon-btn mbta-drawer-close" data-mbta-action="close-drawer" aria-label="关闭详情抽屉" title="关闭（Esc）"><i class="bi bi-x-lg" aria-hidden="true"></i></button>';
    }

    function drawerSkeletonHtml() {
        return '<div class="mbta-drawer-head mbta-drawer-head-skel">' +
            '<div class="mbta-drawer-head-top"><div class="mbta-eyebrow mbta-eyebrow-sm"><span class="mbta-eyebrow-dot" aria-hidden="true"></span><span class="mbta-eyebrow-en">ASSESSMENT RECORD</span></div>' + drawerCloseBtnHtml() + '</div>' +
            '<h2 class="mbta-sr-only" id="mbtaDrawerTitle">测评记录详情</h2>' +
            '<div class="mbta-skel mbta-skel-title" aria-hidden="true"></div><div class="mbta-skel mbta-skel-line" aria-hidden="true" style="width:70%"></div><div class="mbta-skel mbta-skel-line" aria-hidden="true" style="width:46%"></div>' +
            '</div>' +
            '<div class="mbta-drawer-scroll" id="mbtaDrawerScroll">' +
            '<p class="mbta-loading-line" role="status"><span class="mbta-spinner" aria-hidden="true"></span> 正在读取测评详情…</p>' +
            '<div class="mbta-skel mbta-skel-chart" aria-hidden="true"></div><div class="mbta-skel mbta-skel-row" aria-hidden="true"></div><div class="mbta-skel mbta-skel-row" aria-hidden="true"></div>' +
            '</div>';
    }

    function drawerErrorHtml(message) {
        return '<div class="mbta-drawer-head">' +
            '<div class="mbta-drawer-head-top"><div class="mbta-eyebrow mbta-eyebrow-sm"><span class="mbta-eyebrow-dot" aria-hidden="true"></span><span class="mbta-eyebrow-en">RECORD UNAVAILABLE</span></div>' + drawerCloseBtnHtml() + '</div>' +
            '<h2 class="mbta-drawer-name" id="mbtaDrawerTitle">无法读取记录</h2>' +
            '</div>' +
            '<div class="mbta-drawer-scroll" id="mbtaDrawerScroll">' +
            '<div class="mbta-state mbta-state-error" role="alert"><span class="mbta-state-icon" aria-hidden="true"><i class="bi bi-cloud-slash"></i></span><h4 class="mbta-state-title">详情加载失败</h4><p class="mbta-state-text">' + esc(message || '请求失败，请稍后重试。') + '</p>' +
            '<div class="mbta-state-actions"><button type="button" class="mbta-btn mbta-btn-primary mbta-btn-sm" data-mbta-action="retry-drawer"><i class="bi bi-arrow-clockwise" aria-hidden="true"></i>重新加载</button><button type="button" class="mbta-btn mbta-btn-ghost mbta-btn-sm" data-mbta-action="close-drawer">关闭</button></div></div>' +
            '</div>';
    }

    function awardsInnerHtml(awards) {
        if (!awards || !awards.length) return '';
        return '<div class="mbta-awards"><div class="mbta-mini-label"><i class="bi bi-award" aria-hidden="true"></i> 头衔授予记录</div><div class="mbta-award-list">' + awards.map(function (a) {
            return '<div class="mbta-award-item' + (a.isEquipped ? ' mbta-is-equipped' : '') + '">' +
                '<div class="mbta-award-main"><strong>' + esc(a.title || '—') + '</strong><span>' + esc(a.subtitle || '') + '</span></div>' +
                '<div class="mbta-award-meta">' + rarityBadge(a.rarity) + '<span class="mbta-badge ' + (a.source === 'admin' ? 'mbta-badge-gold' : 'mbta-badge-muted') + ' mbta-badge-xs">' + (a.source === 'admin' ? '管理员授予' : '测评授予') + '</span>' + (a.isEquipped ? '<span class="mbta-badge mbta-badge-green mbta-badge-xs">佩戴中</span>' : '') + '<span class="mbta-award-time">' + esc(fmtShort(a.awardedAt)) + '</span></div>' +
                '</div>';
        }).join('') + '</div></div>';
    }

    function terminationInnerHtml(s) {
        var ev = s.terminationEvidence || {};
        var codeNames = { rapid_contradiction: '短时极端反差', cross_session_anomaly: '跨场次异常' };
        var codes = String(s.terminationCode || '').split(',').map(function (c) { return c.trim(); }).filter(Boolean);
        var tags = codes.map(function (c) {
            return '<span class="mbta-flag mbta-flag-red"><i class="bi bi-exclamation-diamond" aria-hidden="true"></i>' + esc(codeNames[c] || c) + '</span>';
        }).join('');
        var rows = [];
        function row(label, value) { if (value !== undefined && value !== null && value !== '') rows.push('<dt>' + esc(label) + '</dt><dd>' + esc(String(value)) + '</dd>'); }
        row('平均作答用时', ev.averageResponseMs != null ? fmtScore(ev.averageResponseMs) + ' ms' : '');
        row('快速作答占比', ev.fastShare != null ? Math.round(toNum(ev.fastShare) * 100) + '%' : '');
        row('极端两极翻转次数', ev.extremeFlips);
        row('前后半场均值差', ev.halfDiff);
        row('半场反转', ev.halfReversal === true ? '是' : (ev.halfReversal === false ? '否' : ''));
        row('方向反转维度数', ev.reversalAxes);
        row('同题强反转', ev.sameItemOverlap ? (ev.sameItemFlips + ' / ' + ev.sameItemOverlap) : '');
        row('基线类型 / 可信度', ev.baselineType ? (ev.baselineType + ' / ' + (ev.baselineValidity == null ? '—' : ev.baselineValidity)) : '');
        var raw = '';
        try { raw = JSON.stringify(ev, null, 2); } catch (e) { raw = ''; }
        return '<div class="mbta-termination-card" role="region" aria-label="AI 风控终止判定">' +
            '<div class="mbta-term-head"><span class="mbta-term-icon" aria-hidden="true"><i class="bi bi-shield-exclamation"></i></span><div><div class="mbta-eyebrow mbta-eyebrow-sm"><span class="mbta-eyebrow-dot" aria-hidden="true"></span>AI INTEGRITY GUARD · RULE v1</div><h4>' + esc(s.terminationTitle || '作答行为异常') + '</h4></div></div>' +
            '<p class="mbta-term-reason">' + esc(s.terminationReason || 'AI 行为风控检测到异常作答模式，本次测评已终止。') + '</p>' +
            '<div class="mbta-tagrow">' + tags + '<span class="mbta-flag mbta-flag-muted"><i class="bi bi-clock" aria-hidden="true"></i>终止于 ' + esc(fmtFull(s.terminatedAt)) + '</span><span class="mbta-flag mbta-flag-gold"><i class="bi bi-hexagon-half" aria-hidden="true"></i>已作答 ' + fmtInt(toNum(s.coreAnswered) + toNum(s.followUpAnswered)) + ' / ' + fmtInt(toNum(s.coreTarget) + toNum(s.followUpTarget)) + ' 题</span></div>' +
            '<div class="mbta-term-consequences"><span><i class="bi bi-dash-circle" aria-hidden="true"></i> 本周基础次数已扣除（' + (s.countsTowardQuota ? '占用周配额' : '未计入配额') + '）</span><span><i class="bi bi-key" aria-hidden="true"></i> ' + (s.mode === 'ai' ? 'AI 星钥已消耗' : '未解锁 AI 星钥') + '</span><span><i class="bi bi-file-earmark-x" aria-hidden="true"></i> 未生成报告 / 头衔</span></div>' +
            (rows.length ? '<details class="mbta-term-evidence"><summary><i class="bi bi-activity" aria-hidden="true"></i> 查看量化证据（仅管理员可见） <i class="bi bi-chevron-down" aria-hidden="true"></i></summary><dl class="mbta-term-dl">' + rows.join('') + '</dl>' + (raw ? '<pre class="mbta-term-raw">' + esc(raw) + '</pre>' : '') + '</details>' : '') +
            '<p class="mbta-term-hint"><i class="bi bi-info-circle" aria-hidden="true"></i> 管理员账号不受此规则限制。撤回该记录将释放本次扣除的周配额；恢复后重新占用。玩家端展示页为 /Mbti/Terminated/' + esc(String(s.publicId || '')) + '。</p>' +
            '</div>' + awardsInnerHtml((arguments.length > 1 && arguments[1]) || []);
    }

    function summaryInnerHtml(report, awards, s) {
        var parts = '';
        if (s && s.status === 'terminated') return terminationInnerHtml(s, awards);
        if (!report) {
            var answered = toNum(s.coreAnswered) + toNum(s.followUpAnswered);
            var planned = toNum(s.coreTarget) + (s.stage === 'followup' ? toNum(s.followUpTarget) : 0);
            return inlineEmptyHtml('bi-hourglass-split', '报告尚未生成',
                '该记录' + (s.isVoided ? '已被撤回' : (s.status === 'in_progress' ? '仍在作答中' : '尚未生成完整报告')) + '。已作答 ' + fmtInt(answered) + (planned ? ' / ' + fmtInt(planned) : '') + ' 题，当前阶段：' + (stageLabel(s.stage) || '—') + '。完成后会自动生成报告摘要与 AI 解读。') + awardsInnerHtml(awards);
        }
        parts += report.headline ? '<h4 class="mbta-summary-headline">' + esc(report.headline) + '</h4>' : '';
        parts += report.summary ? '<p class="mbta-summary-text">' + esc(report.summary) + '</p>' : '';
        if (report.portrait) {
            parts += '<details class="mbta-summary-more"><summary>展开完整人格肖像 <i class="bi bi-chevron-down" aria-hidden="true"></i></summary><div class="mbta-summary-portrait">' + esc(report.portrait) + '</div></details>';
        }
        if (Array.isArray(report.tags) && report.tags.length) {
            parts += '<div class="mbta-tagrow">' + report.tags.map(function (t) { return '<span class="mbta-tag">' + esc(t) + '</span>'; }).join('') + '</div>';
        }
        if (report.engineLabel || report.generatedAt) {
            parts += '<div class="mbta-summary-meta"><span><i class="bi bi-cpu" aria-hidden="true"></i> ' + esc(report.engineLabel || '') + '</span>' + (report.generatedAt ? '<span><i class="bi bi-clock" aria-hidden="true"></i> 生成于 ' + esc(fmtFull(report.generatedAt)) + '</span>' : '') + '</div>';
        }
        parts += awardsInnerHtml(awards);
        return parts || inlineEmptyHtml('bi-file-earmark', '报告内容为空', '该记录尚未写入报告文本。');
    }

    function dimHtml(d) {
        var leftPct = clamp(toNum(d.leftPercent, 50), 0, 100);
        var rightPct = 100 - leftPct;
        var clarity = clamp(toNum(d.clarity, 0), 0, 100);
        var facets = Array.isArray(d.facets) ? d.facets : [];
        var pref = d.preferenceLabel || d.preference || '—';
        var flags = '';
        if (d.isBorderline) flags += '<span class="mbta-flag mbta-flag-gold"><i class="bi bi-arrows-expand-vertical" aria-hidden="true"></i>边界偏好</span>';
        if (d.followUpAsked) flags += '<span class="mbta-flag mbta-flag-violet"><i class="bi bi-signpost-split" aria-hidden="true"></i>已追问</span>';
        var fac = '';
        if (facets.length) {
            fac = '<details class="mbta-dim-more"><summary>查看 ' + fmtInt(facets.length) + ' 个子面向 <i class="bi bi-chevron-down" aria-hidden="true"></i></summary><div class="mbta-facets">' + facets.map(function (f) {
                var fl = clamp(toNum(f.leftPercent, 50), 0, 100);
                return '<div class="mbta-facet"><div class="mbta-facet-top"><span>' + esc(f.name || '子面向') + '</span><em>' + esc(f.preference || '') + ' ' + fmtInt(fl) + '% · ' + fmtInt(100 - fl) + '%' + (toNum(f.itemCount) > 0 ? ' · ' + fmtInt(f.itemCount) + ' 题' : '') + '</em></div><div class="mbta-facet-bar" aria-hidden="true"><span style="width:' + fl.toFixed(1) + '%"></span></div></div>';
            }).join('') + '</div></details>';
        }
        return '<div class="mbta-dim">' +
            '<div class="mbta-dim-head"><div class="mbta-dim-name"><span class="mbta-dim-label">' + esc(d.label || '维度') + '</span><span class="mbta-dim-axis">' + esc(d.axis || '') + '</span></div><span class="mbta-dim-pref"><i class="bi bi-stars" aria-hidden="true"></i>' + esc(pref) + '</span></div>' +
            '<div class="mbta-dim-bar" role="img" aria-label="' + esc((d.label || '') + '：' + (d.left || '') + ' ' + fmtInt(leftPct) + '%，' + (d.right || '') + ' ' + fmtInt(rightPct) + '%') + '"><span class="mbta-dim-side mbta-dim-side-left" style="width:' + leftPct.toFixed(1) + '%"></span><span class="mbta-dim-side mbta-dim-side-right" style="width:' + rightPct.toFixed(1) + '%"></span><span class="mbta-dim-mid" aria-hidden="true"></span></div>' +
            '<div class="mbta-dim-poles"><span><b>' + esc(d.left || '') + '</b> ' + fmtInt(leftPct) + '%</span><span>' + fmtInt(rightPct) + '% <b>' + esc(d.right || '') + '</b></span></div>' +
            '<div class="mbta-dim-meta"><span class="mbta-dim-clarity">清晰度 <b>' + fmtInt(clarity) + '</b><span class="mbta-clarity-track" aria-hidden="true"><span style="width:' + clarity.toFixed(1) + '%"></span></span></span>' + flags + '</div>' +
            (d.summary ? '<p class="mbta-dim-summary">' + esc(d.summary) + '</p>' : '') + fac +
            '</div>';
    }

    function dimsInnerHtml(report, rMbti) {
        var dims = Array.isArray(rMbti.dimensions) ? rMbti.dimensions : [];
        var followNotes = report && Array.isArray(report.followUpNotes) ? report.followUpNotes : [];
        var fnStack = Array.isArray(rMbti.functionStack) ? rMbti.functionStack : [];
        var parts = '';
        if (!dims.length && !followNotes.length) parts += inlineEmptyHtml('bi-bar-chart', '暂无四维偏好数据', '该报告未包含四维维度结果。');
        if (dims.length) parts += '<div class="mbta-dims">' + dims.map(dimHtml).join('') + '</div>';
        if (followNotes.length) {
            parts += '<div class="mbta-followups"><div class="mbta-mini-label"><i class="bi bi-signpost-split" aria-hidden="true"></i> 边界追问补记</div>' + followNotes.map(function (n) {
                return '<div class="mbta-followup"><div class="mbta-followup-head"><span class="mbta-followup-axis">' + esc(n.axis || '') + '</span><strong>' + esc(n.label || '边界确认') + '</strong></div><p>' + esc(n.text || '') + '</p></div>';
            }).join('') + '</div>';
        }
        var growthOut = '';
        [['strengths', '优势', 'bi-gem'], ['blindspots', '盲区', 'bi-eye-slash'], ['growth', '成长建议', 'bi-arrow-up-right']].forEach(function (t) {
            var arr = Array.isArray(rMbti[t[0]]) ? rMbti[t[0]] : [];
            if (arr.length) growthOut += '<div class="mbta-growth-col"><h5><i class="bi ' + t[2] + '" aria-hidden="true"></i> ' + t[1] + '</h5><ul>' + arr.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul></div>';
        });
        if (growthOut) parts += '<details class="mbta-growth"><summary>优势 · 盲区 · 成长建议 <i class="bi bi-chevron-down" aria-hidden="true"></i></summary><div class="mbta-growth-grid">' + growthOut + '</div></details>';
        if (fnStack.length) {
            parts += '<details class="mbta-fnstack"><summary>认知功能栈 · ' + fmtInt(fnStack.length) + ' 项 <i class="bi bi-chevron-down" aria-hidden="true"></i></summary><div class="mbta-fn-list">' + fnStack.map(function (f) {
                return '<div class="mbta-fn"><span class="mbta-fn-code">' + esc(f.code || '') + '</span><div><strong>' + esc(f.name || '') + (f.role ? ' <em>' + esc(f.role) + '</em>' : '') + '</strong>' + (f.description ? '<p>' + esc(f.description) + '</p>' : '') + '</div></div>';
            }).join('') + '</div></details>';
        }
        return parts;
    }

    function validityInnerHtml(validity) {
        if (!validity || typeof validity !== 'object') {
            return inlineEmptyHtml('bi-shield-check', '尚无有效性评估', '完成作答后才会生成注意力校验、快答检测与可信度评分。');
        }
        var score = clamp(toNum(validity.score, 0), 0, 100);
        var level = ['high', 'medium', 'low'].indexOf(validity.level) !== -1 ? validity.level : (score >= 85 ? 'high' : score >= 70 ? 'medium' : 'low');
        var tone = level === 'high' ? 'green' : level === 'medium' ? 'gold' : 'red';
        var notes = Array.isArray(validity.notes) ? validity.notes : [];
        var adjusted = Array.isArray(validity.adjustedDimensions) ? validity.adjustedDimensions : [];
        var stats = [
            { k: '注意力校验', v: fmtInt(validity.attentionPassed) + ' / ' + fmtInt(validity.attentionTotal), sub: '通过 / 总效度题' },
            { k: '快速作答', v: fmtInt(validity.fastAnswerCount) + ' 题', sub: '低于快答阈值' },
            { k: '极速作答', v: fmtInt(validity.veryFastAnswerCount) + ' 题', sub: '明显低于阈值' },
            { k: '最长连续同选', v: fmtInt(validity.longestSameRun) + ' 题', sub: '同一选项连续选择' },
            { k: '平均响应', v: fmtMs(validity.averageResponseMs), sub: '每题平均用时' },
            { k: '置信系数', v: toNum(validity.confidenceFactor, 1).toFixed(2), sub: '用于维度校准' }
        ].map(function (x) {
            return '<div class="mbta-vstat"><span class="mbta-vstat-k">' + esc(x.k) + '</span><strong class="mbta-vstat-v">' + esc(x.v) + '</strong><span class="mbta-vstat-sub">' + esc(x.sub) + '</span></div>';
        }).join('');
        return '<div class="mbta-validity-panel">' +
            '<div class="mbta-validity-top">' +
            '<div class="mbta-score-ring mbta-score-ring-' + tone + '" style="--mbta-score:' + score.toFixed(1) + '" role="img" aria-label="可信度 ' + fmtInt(score) + ' 分"><div class="mbta-score-ring-inner"><strong>' + fmtInt(score) + '</strong><span>可信度</span></div></div>' +
            '<div class="mbta-validity-main">' +
            '<div class="mbta-validity-labelrow"><span class="mbta-badge mbta-badge-' + tone + '">' + esc(validity.label || VALIDITY_LEVEL_LABELS[level] || '—') + '</span><span class="mbta-validity-level">等级 · ' + esc(VALIDITY_LEVEL_LABELS[level] || level) + '</span></div>' +
            (notes.length ? '<ul class="mbta-note-list">' + notes.map(function (n) { return '<li><i class="bi bi-dot" aria-hidden="true"></i><span>' + esc(n) + '</span></li>'; }).join('') + '</ul>' : '<p class="mbta-muted mbta-validity-no-notes">暂无补充说明。</p>') +
            '</div>' +
            '</div>' +
            '<div class="mbta-vstats">' + stats + '</div>' +
            (adjusted.length ? '<div class="mbta-adjusted"><span class="mbta-mini-label"><i class="bi bi-signpost-split" aria-hidden="true"></i> 经追问校准的维度</span><div class="mbta-tagrow">' + adjusted.map(function (x) { return '<span class="mbta-tag">' + esc(x) + '</span>'; }).join('') + '</div></div>' : '') +
            '<p class="mbta-validity-tip"><i class="bi bi-info-circle" aria-hidden="true"></i> 可信度用于提示作答质量与结果参考价值，不构成心理诊断。</p>' +
            '</div>';
    }

    function traitListHtml(traits) {
        return '<div class="mbta-traits">' + (traits || []).map(function (t) {
            var v = clamp(toNum(t.value, 0), 0, 100);
            return '<div class="mbta-trait"><div class="mbta-trait-top"><span>' + esc(t.label || t.key || '') + '</span><b>' + fmtInt(v) + '</b></div><div class="mbta-trait-bar" role="img" aria-label="' + esc((t.label || '') + ' ' + fmtInt(v)) + '"><span style="width:' + v.toFixed(1) + '%"></span></div>' + (t.blurb ? '<p class="mbta-trait-blurb">' + esc(t.blurb) + '</p>' : '') + '</div>';
        }).join('') + '</div>';
    }

    function systemCardHtml(o) {
        return '<article class="mbta-system">' +
            '<div class="mbta-system-head"><div class="mbta-system-title"><span class="mbta-system-icon" aria-hidden="true"><i class="bi ' + o.icon + '"></i></span><div><strong>' + esc(o.name) + '</strong><span class="mbta-system-en">' + esc(o.en) + '</span></div></div>' + (o.code ? '<span class="mbta-system-code">' + esc(o.code) + '</span>' : '') + '</div>' +
            (o.lead ? '<div class="mbta-system-lead">' + o.lead + '</div>' : '') +
            (o.body || '') +
            (o.summary ? '<p class="mbta-system-summary">' + esc(o.summary) + '</p>' : '') +
            (o.note ? '<p class="mbta-system-note"><i class="bi bi-info-circle" aria-hidden="true"></i> ' + esc(o.note) + '</p>' : '') +
            '</article>';
    }

    function systemsInnerHtml(report) {
        var sys = report && report.systems;
        if (!sys || typeof sys !== 'object') return inlineEmptyHtml('bi-diagram-3', '暂无跨体系数据', '本场报告未包含大五、DISC、九型、霍兰德或依恋分析。');
        var cards = [];
        var bf = sys.bigFive;
        if (bf && ((Array.isArray(bf.traits) && bf.traits.length) || bf.summary)) {
            cards.push(systemCardHtml({ name: '大五人格', en: 'BIG FIVE', icon: 'bi-diagram-3', body: traitListHtml(bf.traits || []), summary: bf.summary, note: bf.note }));
        }
        var disc = sys.disc;
        if (disc && ((Array.isArray(disc.styles) && disc.styles.length) || disc.summary)) {
            var discCode = disc.code || [disc.primary, disc.secondary].filter(function (x) { return !!x; }).join(' / ');
            var discLead = (disc.primary || disc.secondary) ? '<span>主风格 <b>' + esc(disc.primary || '—') + '</b></span><span>次风格 <b>' + esc(disc.secondary || '—') + '</b></span>' : '';
            cards.push(systemCardHtml({ name: 'DISC 行为风格', en: 'DISC', icon: 'bi-people', code: discCode, lead: discLead, body: traitListHtml(disc.styles || []), summary: disc.summary, note: disc.note }));
        }
        var en = sys.enneagram;
        if (en && ((Array.isArray(en.top) && en.top.length) || en.summary)) {
            var top = Array.isArray(en.top) ? en.top : [];
            var enBody = top.length ? '<div class="mbta-enea-list">' + top.map(function (it, i) {
                var sc = clamp(toNum(it.score), 0, 100);
                return '<div class="mbta-enea' + (i === 0 ? ' mbta-is-top' : '') + '"><div class="mbta-enea-head"><span class="mbta-enea-rank">' + (i + 1 < 10 ? '0' : '') + (i + 1) + '</span><strong>' + esc(String(it.code || '') + String(it.wing || '')) + ' · ' + esc(it.name || '') + '</strong><b>' + fmtInt(sc) + '</b></div><div class="mbta-trait-bar" role="img" aria-label="' + esc((it.name || '') + ' ' + fmtInt(sc)) + '"><span style="width:' + sc.toFixed(1) + '%"></span></div>' + (it.summary ? '<p class="mbta-enea-summary">' + esc(it.summary) + '</p>' : '') + '</div>';
            }).join('') + '</div>' : '';
            cards.push(systemCardHtml({ name: '九型人格倾向', en: 'ENNEAGRAM', icon: 'bi-bullseye', body: enBody, summary: en.summary, note: en.note }));
        }
        var holland = sys.holland;
        if (holland && ((Array.isArray(holland.types) && holland.types.length) || holland.summary)) {
            cards.push(systemCardHtml({ name: '霍兰德职业兴趣', en: 'HOLLAND RIASEC', icon: 'bi-compass', code: holland.code, body: traitListHtml(holland.types || []), summary: holland.summary, note: holland.note }));
        }
        var att = sys.attachment;
        if (att && (att.style || att.summary)) {
            var attTraits = [{ label: '依恋焦虑', value: att.anxiety, blurb: '对关系不确定与被抛下的敏感程度' }, { label: '依恋回避', value: att.avoidance, blurb: '对亲密与依赖的回避程度' }];
            cards.push(systemCardHtml({ name: '依恋倾向', en: 'ATTACHMENT', icon: 'bi-heart-pulse', code: att.style || '', body: traitListHtml(attTraits), summary: att.summary, note: att.note }));
        }
        if (!cards.length) return inlineEmptyHtml('bi-diagram-3', '暂无跨体系数据', '本场报告未包含大五、DISC、九型、霍兰德或依恋分析。');
        return '<div class="mbta-systems-grid">' + cards.join('') + '</div>';
    }

    function chaptersInnerHtml(report) {
        var chapters = report && Array.isArray(report.chapters) ? report.chapters : [];
        if (!chapters.length) return inlineEmptyHtml('bi-journal-richtext', '暂无 AI 解读章节', '该报告尚未生成章节式解读；基础报告仍可在完整报告页查看。');
        return '<div class="mbta-chapters">' + chapters.map(function (c, i) {
            return '<details class="mbta-chapter"' + (i === 0 ? ' open' : '') + '><summary><span class="mbta-chapter-icon" aria-hidden="true">' + esc(c.icon || '✦') + '</span><span class="mbta-chapter-title">' + esc(c.title || '解读章节') + '</span><i class="bi bi-chevron-down mbta-chapter-caret" aria-hidden="true"></i></summary><div class="mbta-chapter-body">' + esc(c.content || '') + '</div></details>';
        }).join('') + '</div>';
    }

    function filterAnswers(answers) {
        var q = state.answerFilter.search.trim().toLowerCase();
        return (answers || []).filter(function (a) {
            if (state.answerFilter.onlyFlagged && !a.flagged) return false;
            if (!q) return true;
            var hay = [a.prompt, a.optionText, a.system, a.axis, a.facet, a.flagReason, a.bankItemId, a.questionType, a.stage].map(function (x) { return String(x === null || x === undefined ? '' : x); }).join(' ').toLowerCase();
            return hay.indexOf(q) !== -1;
        });
    }

    function answersCountText(answers, filtered) {
        return '显示 ' + fmtInt(filtered.length) + ' / 共 ' + fmtInt(answers.length) + ' 题';
    }

    function answerRowHtml(a) {
        var seq = a.sequence === null || a.sequence === undefined ? '—' : a.sequence;
        var dir = toNum(a.direction, 0);
        var dirText = dir > 0 ? '正向' : dir < 0 ? '反向' : '—';
        var flagged = !!a.flagged;
        var flagText = flagged ? flagReasonLabel(a.flagReason) : '';
        var attention = !!a.isAttention;
        var expected = a.expectedValue;
        var attnPassed = attention && expected !== null && expected !== undefined && Number(expected) === Number(a.value);
        var marks = '';
        if (attention) {
            marks += '<span class="mbta-mini-tag ' + (attnPassed ? 'mbta-mini-tag-green' : 'mbta-mini-tag-red') + '"><i class="bi ' + (attnPassed ? 'bi-check2' : 'bi-x') + '" aria-hidden="true"></i>' + (attnPassed ? '效度通过' : '效度未通过') + '</span>';
            if (expected !== null && expected !== undefined) marks += '<div class="mbta-cell-sub">期望值 ' + esc(expected) + ' · 实际 ' + esc(a.value) + '</div>';
        }
        if (a.isFollowUp) marks += '<span class="mbta-mini-tag mbta-mini-tag-gold">追问</span>';
        if (a.stage && a.stage !== 'core') marks += '<span class="mbta-mini-tag">' + esc(stageLabel(a.stage)) + '</span>';
        if (!marks) marks = '<span class="mbta-muted">—</span>';
        var sys = '';
        if (a.system) sys += '<span class="mbta-mini-tag mbta-mini-tag-sys">' + esc(a.system) + '</span>';
        if (a.axis) sys += '<span class="mbta-ans-axis">' + esc(a.axis) + '</span>';
        if (a.facet) sys += '<span class="mbta-ans-facet">' + esc(a.facet) + '</span>';
        if (!sys) sys = '<span class="mbta-muted">—</span>';
        var qtype = questionTypeLabel(a.questionType);
        var tags = '';
        if (a.isFollowUp) tags += '<span class="mbta-mini-tag mbta-mini-tag-gold">追问</span>';
        if (attention) tags += '<span class="mbta-mini-tag mbta-mini-tag-violet">效度题</span>';
        if (qtype && !attention && !a.isFollowUp) tags += '<span class="mbta-mini-tag">' + esc(qtype) + '</span>';
        if (flagged) tags += '<span class="mbta-mini-tag mbta-mini-tag-red"><i class="bi bi-exclamation-triangle" aria-hidden="true"></i>' + esc(flagText) + '</span>';
        var valText = a.value === null || a.value === undefined ? '—' : String(a.value);
        return '<tr class="' + (flagged ? 'mbta-is-flagged' : '') + (attention ? ' mbta-is-attention' : '') + '">' +
            '<td class="mbta-mono mbta-ans-seq">' + esc(seq) + '</td>' +
            '<td><div class="mbta-answer-prompt">' + esc(a.prompt || '—') + '</div>' + (tags ? '<div class="mbta-answer-tags">' + tags + '</div>' : '') + '</td>' +
            '<td><div class="mbta-answer-choice">' + esc(a.optionText || ('分值 ' + valText)) + '</div><div class="mbta-cell-sub">分值 ' + esc(valText) + '</div></td>' +
            '<td><div class="mbta-ans-sys">' + sys + '</div><div class="mbta-cell-sub">方向：' + dirText + (qtype ? ' · ' + esc(qtype) : '') + '</div></td>' +
            '<td class="mbta-nowrap"><span class="mbta-mono">' + esc(fmtMs(a.responseMs, '0 ms')) + '</span><div class="mbta-cell-sub">客户端 ' + fmtInt(a.clientMs) + ' ms</div></td>' +
            '<td class="mbta-num"><span class="mbta-mono">' + esc(fmtWeight(a.weight)) + '</span></td>' +
            '<td>' + (flagged ? '<span class="mbta-flag mbta-flag-red"><i class="bi bi-exclamation-triangle" aria-hidden="true"></i>' + esc(flagText) + '</span>' : '<span class="mbta-muted">—</span>') + '</td>' +
            '<td>' + marks + '</td>' +
            '</tr>';
    }

    function answersAreaInnerHtml(answers, filtered) {
        if (!answers.length) return emptyStateHtml({ icon: 'bi-list-ul', title: '暂无作答记录', text: '该记录尚未提交任何题目；若为进行中，作答会随用户提交实时写入。', small: true });
        if (!filtered.length) {
            return '<div class="mbta-state mbta-state-sm"><span class="mbta-state-icon" aria-hidden="true"><i class="bi bi-search"></i></span><h4 class="mbta-state-title">没有符合条件的作答</h4><p class="mbta-state-text">试试更换关键词，或取消「只看异常」。</p><button type="button" class="mbta-btn mbta-btn-ghost mbta-btn-sm" data-mbta-action="clear-answer-filter"><i class="bi bi-arrow-counterclockwise" aria-hidden="true"></i>清除筛选</button></div>';
        }
        return '<div class="mbta-table-wrap mbta-answers-wrap" role="region" aria-label="逐题作答明细" tabindex="0">' +
            '<table class="mbta-table mbta-answers-table"><caption class="mbta-sr-only">逐题作答明细</caption>' +
            '<thead><tr><th scope="col">#</th><th scope="col">题干</th><th scope="col">选择</th><th scope="col">维度 / 体系与方向</th><th scope="col">用时</th><th scope="col" class="mbta-num">权重</th><th scope="col">异常标记</th><th scope="col">效度 / 追问</th></tr></thead>' +
            '<tbody>' + filtered.map(answerRowHtml).join('') + '</tbody></table></div>';
    }

    function answersInnerHtml(answers) {
        var filtered = filterAnswers(answers);
        var attention = 0, follow = 0, flagged = 0;
        answers.forEach(function (a) { if (a.isAttention) attention++; if (a.isFollowUp) follow++; if (a.flagged) flagged++; });
        return '<div class="mbta-answers-tools">' +
            '<div class="mbta-search-box mbta-search-box-sm"><i class="bi bi-search" aria-hidden="true"></i><input class="mbta-input" id="mbtaAnswerSearch" type="search" placeholder="搜索题干 / 选项 / 维度 / 异常原因" value="' + esc(state.answerFilter.search) + '" autocomplete="off" aria-label="搜索作答"></div>' +
            '<label class="mbta-check" for="mbtaAnswerFlagged"><input type="checkbox" id="mbtaAnswerFlagged"' + (state.answerFilter.onlyFlagged ? ' checked' : '') + '><span class="mbta-check-box" aria-hidden="true"></span><span>只看异常</span></label>' +
            '<span class="mbta-answers-count" id="mbtaAnswerCount">' + esc(answersCountText(answers, filtered)) + '</span>' +
            '</div>' +
            '<div class="mbta-answers-summary"><span>效度题 <b>' + fmtInt(attention) + '</b></span><span>追问 <b>' + fmtInt(follow) + '</b></span><span>异常标记 <b>' + fmtInt(flagged) + '</b></span><span>管理员可见全部题目与效度信息</span><span class="mbta-answers-scrollhint"><i class="bi bi-arrows-move" aria-hidden="true"></i> 表格可横向滚动查看全部列</span></div>' +
            '<div id="mbtaAnswersArea">' + answersAreaInnerHtml(answers, filtered) + '</div>';
    }

    function renderAnswersTable() {
        var dd = state.drawer.data;
        var area = byId('mbtaAnswersArea');
        if (!dd || !area) return;
        var answers = Array.isArray(dd.answers) ? dd.answers : [];
        var filtered = filterAnswers(answers);
        area.innerHTML = answersAreaInnerHtml(answers, filtered);
        var count = byId('mbtaAnswerCount');
        if (count) count.textContent = answersCountText(answers, filtered);
    }

    function logCardHtml(l) {
        var ok = !!l.success;
        return '<details class="mbta-ailog' + (ok ? '' : ' mbta-is-failed') + '">' +
            '<summary>' +
            '<span class="mbta-ailog-ico ' + (ok ? 'mbta-ailog-ico-ok' : 'mbta-ailog-ico-fail') + '" aria-hidden="true"><i class="bi ' + (ok ? 'bi-check2' : 'bi-x') + '"></i></span>' +
            '<span class="mbta-ailog-main"><span class="mbta-ailog-top"><strong>' + esc(stepLabel(l.step)) + '</strong><span class="mbta-badge ' + (ok ? 'mbta-badge-green' : 'mbta-badge-red') + ' mbta-badge-xs">' + (ok ? '成功' : '失败') + '</span><span class="mbta-ailog-model">' + esc(l.model || '—') + '</span><span class="mbta-ailog-provider">' + esc(l.provider || '') + '</span></span><span class="mbta-ailog-meta">' + esc(fmtFull(l.createdAt)) + '</span></span>' +
            '<span class="mbta-ailog-metrics"><span><small>Tokens</small><b>' + fmtInt(l.totalTokens) + '</b></span><span><small>估算成本</small><b>' + fmtMoney(l.estimatedCost) + '</b></span><span><small>延迟</small><b>' + esc(fmtMs(l.latencyMs)) + '</b></span></span>' +
            '<i class="bi bi-chevron-down mbta-ailog-caret" aria-hidden="true"></i>' +
            '</summary>' +
            '<div class="mbta-ailog-body">' +
            (l.error ? '<div class="mbta-ailog-error"><i class="bi bi-exclamation-octagon" aria-hidden="true"></i><div><strong>错误信息</strong><p>' + esc(l.error) + '</p></div></div>' : '') +
            '<div class="mbta-ailog-detailrow"><span>Prompt <b>' + fmtInt(l.promptTokens) + '</b></span><span>Completion <b>' + fmtInt(l.completionTokens) + '</b></span><span>Total <b>' + fmtInt(l.totalTokens) + '</b></span><span>Step <b class="mbta-mono">' + esc(l.step || '—') + '</b></span></div>' +
            '<div class="mbta-aitext-grid"><div class="mbta-aitext"><h5>Request</h5><pre>' + esc(l.requestText || '（无请求文本）') + '</pre></div><div class="mbta-aitext"><h5>Response</h5><pre>' + esc(l.responseText || '（无响应文本）') + '</pre></div></div>' +
            '</div>' +
            '</details>';
    }

    function logsInnerHtml(logs) {
        if (!logs.length) return emptyStateHtml({ icon: 'bi-terminal', title: '本场暂无 AI 调用日志', text: '若本场由本地心象推演引擎完成，则不会产生实时模型调用；本地报告生成也会记录在此。', small: true });
        var sumTokens = 0, sumCost = 0, failed = 0;
        logs.forEach(function (l) { sumTokens += toNum(l.totalTokens); sumCost += toNum(l.estimatedCost); if (!l.success) failed++; });
        return '<div class="mbta-ailogs-summary"><span>共 <b>' + fmtInt(logs.length) + '</b> 条</span><span>Token <b>' + fmtInt(sumTokens) + '</b></span><span>估算成本 <b>' + fmtMoney(sumCost) + '</b></span>' + (failed ? '<span class="mbta-is-danger">失败 <b>' + fmtInt(failed) + '</b> 条</span>' : '<span class="mbta-is-ok">全部成功</span>') + '<span class="mbta-ailogs-hint"><i class="bi bi-chevron-down" aria-hidden="true"></i> 展开查看请求 / 响应原文</span></div>' +
            '<div class="mbta-ailogs">' + logs.map(logCardHtml).join('') + '</div>';
    }

    function noteInnerHtml(s) {
        var note = s.adminNote || '';
        return '<div class="mbta-note">' +
            '<label class="mbta-field-label" for="mbtaNoteInput">仅管理员可见 · 最多 1000 字</label>' +
            '<textarea id="mbtaNoteInput" class="mbta-textarea" rows="4" maxlength="1000" placeholder="记录你的观察、沟通或处理依据…">' + esc(note) + '</textarea>' +
            '<div class="mbta-note-foot"><span class="mbta-note-count" id="mbtaNoteCount">' + note.length + ' / 1000</span><button type="button" class="mbta-btn mbta-btn-primary mbta-btn-sm" id="mbtaNoteSave" data-mbta-action="save-note"><i class="bi bi-check2" aria-hidden="true"></i> 保存备注</button></div>' +
            '<p class="mbta-note-tip"><i class="bi bi-info-circle" aria-hidden="true"></i> 备注仅用于后台管理，不会展示给用户，也不会写入报告。保存后会记录到该条测评。</p>' +
            '</div>';
    }

    function updateNoteCount() {
        var ta = byId('mbtaNoteInput');
        var cnt = byId('mbtaNoteCount');
        if (!ta || !cnt) return;
        cnt.textContent = String(ta.value.length) + ' / 1000';
        cnt.classList.toggle('mbta-is-near', ta.value.length >= 950);
    }

    function scrollDrawerTo(el) {
        var wrap = byId('mbtaDrawerScroll');
        if (!wrap || !el) return;
        var top = el.getBoundingClientRect().top - wrap.getBoundingClientRect().top + wrap.scrollTop - 14;
        wrap.scrollTo({ top: Math.max(0, top), behavior: scrollBehavior() });
    }

    function jumpDrawerTo(id) {
        if (!/^mbtaSec-[a-z]+$/.test(String(id || ''))) return;
        var el = byId(id);
        if (el) scrollDrawerTo(el);
    }

    function focusNote() {
        scrollDrawerTo(byId('mbtaSec-note'));
        setTimeout(function () {
            var ta = byId('mbtaNoteInput');
            if (ta) { try { ta.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
        }, prefersReduced() ? 0 : 260);
    }

    function drawerLoadedHtml(dd) {
        var s = dd.session || {};
        var u = dd.user || {};
        var report = dd.report || null;
        var rMbti = (report && report.mbti) || {};
        var answers = Array.isArray(dd.answers) ? dd.answers : [];
        var logs = Array.isArray(dd.aiLogs) ? dd.aiLogs : [];
        var awards = Array.isArray(dd.titleAwards) ? dd.titleAwards : [];
        var validityRaw = dd.validity || (report && report.validity) || null;
        var validity = (validityRaw && typeof validityRaw === 'object') ? validityRaw : null;
        var pid = String(s.publicId || '');
        var uid = toNum(s.userId);
        var isVoided = !!s.isVoided;
        var isTerminated = s.status === 'terminated';
        var isUserDeleted = !!s.userDeleted;
        var mbtiType = rMbti.type || s.mbtiType || '';
        var typeName = rMbti.typeName || '';
        var titleText = rMbti.title || s.title || '';
        var rarity = s.rarity || rMbti.rarity || '';
        var tagline = rMbti.tagline || '';
        var hasReport = !!report;
        var username = s.username || '未知用户';

        var header = '<div class="mbta-drawer-head">' +
            '<div class="mbta-drawer-head-top"><div class="mbta-eyebrow mbta-eyebrow-sm"><span class="mbta-eyebrow-dot" aria-hidden="true"></span><span class="mbta-eyebrow-en">ASSESSMENT RECORD</span><span class="mbta-eyebrow-line" aria-hidden="true"></span><span class="mbta-mono mbta-drawer-id-short">' + esc(shortId(pid)) + '</span></div>' + drawerCloseBtnHtml() + '</div>' +
            '<div class="mbta-drawer-identity">' +
            '<span class="mbta-avatar mbta-avatar-xl" aria-hidden="true">' + esc(initialOf(username)) + '</span>' +
            '<div class="mbta-drawer-idblock">' +
            '<div class="mbta-drawer-name-row"><h2 class="mbta-drawer-name" id="mbtaDrawerTitle">' + esc(username) + '</h2>' + modeBadge(s.mode, s.modeLabel) + statusBadge(s) +
            (s.isAdminBypass || s.isAdmin || u.isAdmin ? '<span class="mbta-badge mbta-badge-violet mbta-badge-xs"><i class="bi bi-shield-check" aria-hidden="true"></i>管理员</span>' : '') +
            (u.visibilityLabel ? '<span class="mbta-badge mbta-badge-muted mbta-badge-xs"><i class="bi bi-eye" aria-hidden="true"></i>' + esc(u.visibilityLabel) + '</span>' : '') +
            '</div>' +
            '<div class="mbta-drawer-idrow"><span class="mbta-drawer-idlabel">记录 ID</span><code class="mbta-drawer-id" id="mbtaDrawerPublicId">' + esc(pid) + '</code><button type="button" class="mbta-copy-btn" data-mbta-action="copy-session-id" aria-label="复制记录 ID" title="复制记录 ID"><i class="bi bi-copy" aria-hidden="true"></i><span>复制</span></button></div>' +
            '</div>' +
            '</div>' +
            '<div class="mbta-drawer-meta">' +
            '<span><i class="bi bi-play-circle" aria-hidden="true"></i> 开始 <b>' + esc(fmtFull(s.startedAt)) + '</b></span>' +
            (isTerminated
                ? '<span><i class="bi bi-x-octagon" aria-hidden="true"></i> 终止 <b>' + esc(s.terminatedAt ? fmtFull(s.terminatedAt) : '—') + '</b></span>'
                : '<span><i class="bi bi-check2-circle" aria-hidden="true"></i> 完成 <b>' + esc(s.completedAt ? fmtFull(s.completedAt) : '未完成') + '</b></span>') +
            '<span><i class="bi bi-activity" aria-hidden="true"></i> 最近活动 <b>' + esc(fmtFull(s.lastActivityAt)) + '</b></span>' +
            (u.email ? '<span><i class="bi bi-envelope" aria-hidden="true"></i> ' + esc(u.email) + '</span>' : '') +
            '</div>' +
            '<div class="mbta-drawer-actions">' +
            (hasReport
                ? '<a class="mbta-btn mbta-btn-primary mbta-btn-sm" href="/Mbti/Report/' + encodeURIComponent(pid) + '" target="_blank" rel="noopener noreferrer"><i class="bi bi-box-arrow-up-right" aria-hidden="true"></i> 查看完整报告</a>'
                : isTerminated
                    ? '<a class="mbta-btn mbta-btn-primary mbta-btn-sm" href="/Mbti/Terminated/' + encodeURIComponent(pid) + '" target="_blank" rel="noopener noreferrer"><i class="bi bi-shield-exclamation" aria-hidden="true"></i> 查看玩家终止说明</a>'
                    : '') +
            '<a class="mbta-btn mbta-btn-ghost mbta-btn-sm" href="/api/mbti/admin/export/answers?publicId=' + encodeURIComponent(pid) + '"><i class="bi bi-filetype-csv" aria-hidden="true"></i> 导出本场作答</a>' +
            '<button type="button" class="mbta-btn mbta-btn-ghost mbta-btn-sm" data-mbta-action="focus-note"><i class="bi bi-pencil-square" aria-hidden="true"></i> 编辑备注</button>' +
            '<button type="button" class="mbta-btn mbta-btn-ghost mbta-btn-sm" data-mbta-action="award-title" data-mbta-user-id="' + uid + '"><i class="bi bi-award" aria-hidden="true"></i> 授予自定义头衔</button>' +
            '<button type="button" class="mbta-btn mbta-btn-sm ' + (isVoided ? 'mbta-btn-soft' : 'mbta-btn-danger-soft') + '" id="mbtaVoidBtn" data-mbta-action="toggle-void"><i class="bi ' + (isVoided ? 'bi-arrow-counterclockwise' : 'bi-slash-circle') + '" aria-hidden="true"></i> ' + (isVoided ? '恢复记录' : '撤回记录') + '</button>' +
            '<button type="button" class="mbta-btn mbta-btn-sm mbta-btn-danger-soft" id="mbtaDeleteBtn" data-mbta-action="delete-session" title="永久删除记录、逐题答案、AI 日志与关联头衔"><i class="bi bi-trash3" aria-hidden="true"></i> 永久删除</button>' +
            '</div>' +
            '</div>';

        var isTimeoutVoid = isVoided && s.voidSource === 'timeout';
        var voidBanner = isVoided
            ? (isTimeoutVoid
                ? '<div class="mbta-void-banner mbta-timeout-banner" role="status"><i class="bi bi-hourglass-split" aria-hidden="true"></i><div><strong>超时自动撤回</strong><span>本场测评开始后超过 1 小时未完成，系统于 ' + esc(fmtFull(s.voidedAt)) + ' 自动撤回；占用的本周基础次数' + (s.mode === 'ai' ? '与本次占用的 AI 星钥' : '') + '已释放，未生成报告或头衔。记录仍保留；如需恢复，需确认' + (s.mode === 'ai' ? '星钥仍可用且未被其他测评占用，' : '') + '恢复后原配额会重新生效。</span></div></div>'
                : '<div class="mbta-void-banner" role="status"><i class="bi bi-slash-circle" aria-hidden="true"></i><div><strong>此记录已撤回</strong><span>对应头衔已从成员光谱隐藏，本周配额占用已释放；记录仍保留，可随时恢复。</span></div></div>')
            : '';
        var termBanner = isTerminated && !isVoided
            ? '<div class="mbta-void-banner mbta-term-banner" role="status"><i class="bi bi-shield-exclamation" aria-hidden="true"></i><div><strong>AI 行为风控已终止本次测评</strong><span>玩家端会看到专属终止说明页；本次基础次数已扣除' + (s.mode === 'ai' ? '，AI 星钥已消耗' : '') + '，未生成报告/头衔/星钥。可在下方查看判定证据；如需返还次数，请撤回记录。</span></div></div>'
            : '';
        var userDeletedBanner = isUserDeleted
            ? '<div class="mbta-void-banner mbta-user-deleted-banner" role="status"><i class="bi bi-person-dash" aria-hidden="true"></i><div><strong>用户已删除全部测评数据</strong><span>该用户于 ' + esc(fmtFull(s.userDeletedAt)) + ' 在「我的星图」删除了自己的测评数据：用户端已不可恢复、不再显示，头衔也已从光谱移除；但管理员审计仍保留本场记录、逐题答案、AI 日志与头衔记录，且<b>本周已用次数未重置</b>。</span></div></div>'
            : '';
        var contextBanner = s.userContextText
            ? '<div class="mbta-void-banner mbta-context-banner" role="status"><i class="bi bi-person-vcard" aria-hidden="true"></i><div><strong>AI 前情探索 · 仅管理员可见</strong><span>' + esc(s.userContextText) + '　<span class="mbta-context-note-tip">仅用于让 AI 出题与解读贴合 ta 当前的生活处境，不参与评分，也不出现在公开光谱中。</span></span></div></div>'
            : '';

        var hero = '<section class="mbta-detail-hero" aria-label="记录概览">' +
            '<div class="mbta-detail-hero-glow" aria-hidden="true"></div>' +
            '<div class="mbta-detail-hero-main">' +
            '<div class="mbta-detail-hero-code"><span class="mbta-detail-type-code' + (mbtiType ? '' : ' mbta-is-pending') + '">' + esc(mbtiType || (isTerminated ? '终止' : '待生成')) + '</span>' +
            '<div class="mbta-detail-hero-copy"><div class="mbta-detail-typerow"><span class="mbta-detail-typename">' + esc(typeName || (hasReport ? '人格星图' : isTerminated ? '作答异常终止' : '星图尚未成形')) + '</span>' + rarityBadge(rarity) + '</div>' +
            '<div class="mbta-detail-title">' + (titleText ? '<i class="bi bi-award" aria-hidden="true"></i> ' + esc(titleText) : '<span class="mbta-muted">' + (isTerminated ? 'AI 风控终止 · 未授予头衔' : '尚未授予头衔') + '</span>') + '</div>' +
            (tagline ? '<p class="mbta-detail-tagline">' + esc(tagline) + '</p>' : (hasReport ? '' : '<p class="mbta-detail-tagline mbta-muted">' + (isTerminated ? '本次未生成报告、头衔或 AI 星钥；下方可查看判定证据与逐题作答。' : '作答完成后将生成完整人格星图与头衔。') + '</p>')) +
            '</div></div>' +
            '<div class="mbta-detail-hero-chips">' +
            (hasValidity(s.validityScore, s.validityLabel) ? validityBadge(s.validityScore, s.validityLabel) : '<span class="mbta-chip mbta-chip-muted">尚无有效度评分</span>') +
            engineBadge(s.engine, s.model) +
            '<span class="mbta-chip"><i class="bi bi-hexagon-half" aria-hidden="true"></i> ' + fmtInt(s.totalTokens) + ' tokens</span>' +
            '<span class="mbta-chip"><i class="bi bi-coin" aria-hidden="true"></i> ' + fmtMoney(s.estimatedCost) + '</span>' +
            '<span class="mbta-chip"><i class="bi bi-cpu" aria-hidden="true"></i> AI 调用 ' + fmtInt(s.aiCalls) + ' 次</span>' +
            '</div>' +
            '</div>' +
            '</section>';

        var secs = [];
        secs.push({ id: 'mbtaSec-report', nav: isTerminated ? '终止' : '摘要', title: isTerminated ? '终止摘要' : '报告摘要', sub: isTerminated ? 'AI 行为风控判定 · 管理员量化证据' : 'Headline & 整体叙事', html: summaryInnerHtml(report, awards, s) });
        if (report) secs.push({ id: 'mbtaSec-dims', nav: '四维', title: '四维偏好', sub: '双极百分比 · 清晰度 · 边界与追问', html: dimsInnerHtml(report, rMbti) });
        if (!isTerminated) secs.push({ id: 'mbtaSec-validity', nav: '有效性', title: '有效性评估', sub: '注意力校验 · 作答节奏 · 可信度', html: validityInnerHtml(validity) });
        if (report) secs.push({ id: 'mbtaSec-systems', nav: '多体系', title: '多体系透视', sub: '大五 · DISC · 九型 · 霍兰德 · 依恋', html: systemsInnerHtml(report) });
        if (report) secs.push({ id: 'mbtaSec-chapters', nav: 'AI 解读', title: 'AI 解读章节', sub: '逐章展开阅读完整解读', html: chaptersInnerHtml(report) });
        secs.push({ id: 'mbtaSec-answers', nav: '逐题作答', title: '逐题作答', sub: '管理员可见全部题目、效度与异常标记', html: answersInnerHtml(answers) });
        secs.push({ id: 'mbtaSec-logs', nav: '调用日志', title: 'AI 调用日志', sub: '逐次调用的 Token、成本、延迟与原文', html: logsInnerHtml(logs) });
        secs.push({ id: 'mbtaSec-note', nav: '管理员备注', title: '管理员备注', sub: '仅后台可见 · 最多 1000 字', html: noteInnerHtml(s) });

        var nav = '<nav class="mbta-detail-nav" aria-label="详情分区快速跳转"><span class="mbta-detail-nav-label">JUMP TO</span><div class="mbta-detail-nav-list">' + secs.map(function (x) {
            return '<button type="button" class="mbta-detail-nav-btn" data-mbta-jump="' + x.id + '">' + esc(x.nav) + '</button>';
        }).join('') + '</div></nav>';

        var sectionsHtml = secs.map(function (x, i) {
            return '<section class="mbta-detail-sec" id="' + x.id + '" aria-labelledby="' + x.id + '-title">' +
                '<div class="mbta-sec-head"><span class="mbta-sec-idx" aria-hidden="true">' + (i + 1 < 10 ? '0' : '') + (i + 1) + '</span><div class="mbta-sec-heading"><h3 class="mbta-sec-title" id="' + x.id + '-title">' + esc(x.title) + '</h3><p class="mbta-sec-sub">' + esc(x.sub) + '</p></div></div>' +
                '<div class="mbta-sec-body">' + x.html + '</div>' +
                '</section>';
        }).join('');

        return header +
            '<div class="mbta-drawer-scroll" id="mbtaDrawerScroll">' +
            voidBanner + termBanner + userDeletedBanner + contextBanner + hero + nav + sectionsHtml +
            '<div class="mbta-drawer-end"><span class="mbta-drawer-end-line" aria-hidden="true"></span><span>EIDOLON · RECORD END</span><span class="mbta-drawer-end-line" aria-hidden="true"></span></div>' +
            '</div>';
    }

    /* ======================================================================
     * 数据加载 / 刷新
     * ====================================================================== */

    async function loadDashboard(opts) {
        opts = opts || {};
        var silent = !!opts.silent;
        var seq = ++state.dashboardSeq;
        if (!silent || !state.dashboard) {
            state.dashboardLoading = true;
            state.dashboardError = null;
            renderOverview();
            renderUsers();
            renderAi();
            if (!state.settingsDirty) renderSettings();
        }
        try {
            var data = await api(API + '/dashboard');
            if (seq !== state.dashboardSeq) return false;
            state.dashboard = data || {};
            state.dashboardLoading = false;
            state.dashboardError = null;
            var gen = byId('mbtaGeneratedAt');
            if (gen) gen.textContent = fmtFull(data.generatedAt) || '—';
            updateTabBadges();
            renderOverview();
            renderUsers();
            renderAi();
            if (!state.settingsDirty) renderSettings();
            return true;
        } catch (err) {
            if (seq !== state.dashboardSeq) return false;
            state.dashboardLoading = false;
            state.dashboardError = (err && err.message) || '加载总览数据失败';
            if (state.dashboard) {
                toast(state.dashboardError, 'error');
                return false;
            }
            renderOverview();
            renderUsers();
            renderAi();
            if (!state.settingsDirty) renderSettings();
            return false;
        }
    }

    async function refreshAfterMutation(opts) {
        opts = opts || {};
        var tasks = [loadDashboard({ silent: true }), loadSessions({ silent: true })];
        if (opts.reloadDetail && state.drawer.open && state.drawer.publicId) {
            tasks.push(loadDrawerDetail(state.drawer.publicId, { quiet: true }));
        }
        await Promise.all(tasks);
    }

    async function refreshAll() {
        if (state.refreshing) return;
        state.refreshing = true;
        var btn = byId('mbtaRefreshBtn');
        if (btn) {
            btn.disabled = true;
            btn.classList.add('mbta-is-busy');
            var ic = btn.querySelector('i');
            if (ic) ic.classList.add('mbta-is-spinning');
        }
        try {
            var tasks = [loadDashboard({ silent: true }), loadSessions({ silent: true })];
            if (state.drawer.open && state.drawer.publicId) tasks.push(loadDrawerDetail(state.drawer.publicId, { quiet: true }));
            var results = await Promise.all(tasks);
            var dashOk = results[0] !== false;
            var sessionsOk = results[1] !== false;
            if (dashOk && sessionsOk) toast('数据已刷新', 'success');
            else if (dashOk || sessionsOk) toast('部分数据刷新失败，请稍后重试', 'error');
        } catch (err) {
            toast('刷新失败，请稍后重试', 'error');
        } finally {
            state.refreshing = false;
            if (btn) {
                btn.disabled = false;
                btn.classList.remove('mbta-is-busy');
                var ic2 = btn.querySelector('i');
                if (ic2) ic2.classList.remove('mbta-is-spinning');
            }
        }
    }

    /* ======================================================================
     * 弹窗：头衔 / 确认
     * ====================================================================== */

    function openTitleModal(info) {
        info = info || {};
        var userId = toNum(info.userId);
        if (userId <= 0) { toast('缺少用户信息，无法授予头衔', 'error'); return; }
        clearTimeout(titleCloseTimer);
        state.titleModalOpen = true;
        state.titleReturnFocus = (document.activeElement instanceof HTMLElement) ? document.activeElement : null;
        byId('mbtaTitleUserId').value = String(userId);
        var titleEl = byId('mbtaTitleInput');
        titleEl.value = '';
        titleEl.classList.remove('mbta-is-invalid');
        titleEl.removeAttribute('aria-invalid');
        byId('mbtaTitleSubtitle').value = '';
        byId('mbtaTitleNote').value = '';
        var type = String(info.mbtiType || '').toUpperCase();
        byId('mbtaTitleType').value = TYPE_NAMES[type] ? type : 'INFJ';
        byId('mbtaTitleRarity').value = 'SR';
        byId('mbtaTitleModalSub').textContent = '为「' + (info.username || ('用户 #' + userId)) + '」授予一枚专属星核头衔，并立即佩戴。将替换该用户已有的管理员头衔。';
        refs.titleModal.hidden = false;
        syncBodyLock();
        void refs.titleModal.offsetWidth;
        requestAnimationFrame(function () { refs.titleModal.classList.add('mbta-is-open'); });
        setTimeout(function () {
            if (!state.titleModalOpen) return;
            var input = byId('mbtaTitleInput');
            if (input) { try { input.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
        }, prefersReduced() ? 0 : 150);
    }

    function closeTitleModal(restoreFocus) {
        if (!state.titleModalOpen) return;
        state.titleModalOpen = false;
        refs.titleModal.classList.remove('mbta-is-open');
        syncBodyLock();
        clearTimeout(titleCloseTimer);
        titleCloseTimer = setTimeout(function () {
            if (!state.titleModalOpen) refs.titleModal.hidden = true;
        }, prefersReduced() ? 0 : 220);
        if (restoreFocus !== false) {
            var target = state.titleReturnFocus;
            state.titleReturnFocus = null;
            if (target && document.contains(target)) { try { target.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
        }
    }

    function askConfirm(cfg) {
        cfg = cfg || {};
        return new Promise(function (resolve) {
            if (state.confirmResolver) {
                var prev = state.confirmResolver;
                state.confirmResolver = null;
                prev(false);
            }
            state.confirmModalOpen = true;
            state.confirmResolver = resolve;
            state.confirmReturnFocus = (document.activeElement instanceof HTMLElement) ? document.activeElement : null;
            byId('mbtaConfirmTitle').textContent = cfg.title || '确认操作';
            var iconWrap = byId('mbtaConfirmIcon');
            iconWrap.className = 'mbta-confirm-icon mbta-confirm-icon-' + (cfg.tone === 'primary' ? 'primary' : 'danger');
            iconWrap.innerHTML = '<i class="bi ' + (cfg.icon || 'bi-exclamation-triangle') + '" aria-hidden="true"></i>';
            var ok = byId('mbtaConfirmOk');
            var cancel = byId('mbtaConfirmCancel');
            ok.textContent = cfg.confirmLabel || '确认';
            cancel.textContent = cfg.cancelLabel || '取消';
            ok.className = 'mbta-btn ' + (cfg.tone === 'primary' ? 'mbta-btn-primary' : 'mbta-btn-danger');
            ok.disabled = false;
            var msg = byId('mbtaConfirmMsg');
            msg.innerHTML = '';
            var lines = Array.isArray(cfg.lines) ? cfg.lines : (cfg.message ? [cfg.message] : []);
            lines.forEach(function (line, i) {
                var p = document.createElement('p');
                p.textContent = String(line);
                if (i === 0) p.className = 'mbta-confirm-lead';
                msg.appendChild(p);
            });
            refs.confirmModal.hidden = false;
            syncBodyLock();
            void refs.confirmModal.offsetWidth;
            requestAnimationFrame(function () { refs.confirmModal.classList.add('mbta-is-open'); });
            setTimeout(function () {
                if (!state.confirmModalOpen) return;
                var target = cfg.tone === 'primary' ? ok : cancel;
                try { target.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
            }, prefersReduced() ? 0 : 130);
        });
    }

    function settleConfirm(result) {
        if (!state.confirmModalOpen) return;
        state.confirmModalOpen = false;
        var resolver = state.confirmResolver;
        state.confirmResolver = null;
        refs.confirmModal.classList.remove('mbta-is-open');
        syncBodyLock();
        setTimeout(function () {
            if (!state.confirmModalOpen) refs.confirmModal.hidden = true;
        }, prefersReduced() ? 0 : 220);
        var target = state.confirmReturnFocus;
        state.confirmReturnFocus = null;
        if (target && document.contains(target)) { try { target.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
        if (resolver) resolver(!!result);
    }

    /* ======================================================================
     * 业务操作
     * ====================================================================== */

    function openAwardFor(el) {
        var userId = toNum(el.getAttribute('data-mbta-user-id'));
        if (userId <= 0) return;
        var username = '';
        var mbtiType = '';
        var dd = state.drawer.data;
        if (state.drawer.open && dd && dd.session && toNum(dd.session.userId) === userId) {
            username = dd.session.username || '';
            mbtiType = (dd.report && dd.report.mbti && dd.report.mbti.type) || dd.session.mbtiType || '';
        }
        if (!username) {
            var users = (state.dashboard && Array.isArray(state.dashboard.users)) ? state.dashboard.users : [];
            for (var i = 0; i < users.length; i++) {
                if (toNum(users[i].userId) === userId) { username = users[i].username || ''; break; }
            }
        }
        var items = state.sessions.items || [];
        if (!mbtiType) {
            for (var j = 0; j < items.length; j++) {
                if (toNum(items[j].userId) === userId && items[j].mbtiType) { mbtiType = items[j].mbtiType; break; }
            }
        }
        if (!username) {
            for (var k = 0; k < items.length; k++) {
                if (toNum(items[k].userId) === userId) { username = items[k].username || ''; break; }
            }
        }
        openTitleModal({ userId: userId, username: username || ('用户 #' + userId), mbtiType: mbtiType || 'INFJ' });
    }

    async function submitTitleForm() {
        var btn = byId('mbtaTitleSubmit');
        if (!btn || btn.disabled) return;
        var userId = toNum(byId('mbtaTitleUserId').value);
        var titleEl = byId('mbtaTitleInput');
        var title = String(titleEl.value || '').trim();
        if (userId <= 0) { toast('缺少用户信息，请关闭弹窗后重试', 'error'); return; }
        if (title.length < 2 || title.length > 24) { markFieldInvalid(titleEl, '头衔名称需为 2–24 个字'); return; }
        var subtitle = String(byId('mbtaTitleSubtitle').value || '').trim();
        var mbtiType = byId('mbtaTitleType').value;
        var rarity = byId('mbtaTitleRarity').value;
        var note = String(byId('mbtaTitleNote').value || '').trim();
        if (!TYPE_NAMES[mbtiType]) { toast('请选择有效的 16 型人格类型', 'error'); byId('mbtaTitleType').focus(); return; }
        if (['SSR', 'SR', 'R'].indexOf(rarity) === -1) { toast('请选择有效的稀有度', 'error'); byId('mbtaTitleRarity').focus(); return; }
        setButtonBusy(btn, true, '授予中…');
        try {
            var resp = await api(API + '/user-title', {
                method: 'POST',
                body: { userId: userId, title: title, subtitle: subtitle, mbtiType: mbtiType, rarity: rarity, note: note }
            });
            closeTitleModal(false);
            toast(resp.message || '头衔已授予并佩戴', 'success');
            var dd = state.drawer.data;
            var reloadDetail = !!(state.drawer.open && dd && dd.session && toNum(dd.session.userId) === userId);
            await refreshAfterMutation({ reloadDetail: reloadDetail });
        } catch (err) {
            toast((err && err.message) || '授予头衔失败，请稍后重试', 'error');
        } finally {
            setButtonBusy(btn, false);
            focusIfLost(['[data-mbta-action="award-title"][data-mbta-user-id="' + userId + '"]', '#mbtaVoidBtn']);
        }
    }

    async function saveQuota(btn) {
        var userId = toNum(btn.getAttribute('data-mbta-user-id'));
        if (userId <= 0) return;
        var limitInput = byId('mbtaQuotaInput-' + userId);
        var noteInput = byId('mbtaQuotaNote-' + userId);
        if (!limitInput) return;
        var raw = String(limitInput.value === null || limitInput.value === undefined ? '' : limitInput.value).trim();
        var weeklyLimit = null;
        if (raw !== '') {
            if (!/^\d+$/.test(raw)) { markFieldInvalid(limitInput, '专属上限需为 0–1000 的整数；留空表示继承全局默认'); return; }
            var n = Number(raw);
            if (n < 0 || n > 1000) { markFieldInvalid(limitInput, '专属上限需在 0–1000 之间（0 表示暂停本周基础机会）'); return; }
            weeklyLimit = n;
        }
        var note = noteInput ? String(noteInput.value || '').trim() : '';
        setButtonBusy(btn, true, '保存中…');
        try {
            var resp = await api(API + '/quota', {
                method: 'POST',
                body: { userId: userId, weeklyLimit: weeklyLimit, note: note }
            });
            toast(resp.message || '配额已更新', 'success');
            await refreshAfterMutation({});
        } catch (err) {
            toast((err && err.message) || '保存配额失败，请稍后重试', 'error');
        } finally {
            setButtonBusy(btn, false);
            focusIfLost(['#mbtaQuotaInput-' + userId]);
        }
    }

    async function resetQuota(btn) {
        var userId = toNum(btn.getAttribute('data-mbta-user-id'));
        if (userId <= 0) return;
        var users = (state.dashboard && Array.isArray(state.dashboard.users)) ? state.dashboard.users : [];
        var username = '用户 #' + userId;
        for (var i = 0; i < users.length; i++) {
            if (toNum(users[i].userId) === userId) { username = users[i].username || username; break; }
        }
        var ok = await askConfirm({
            title: '重置本周已用次数？',
            lines: [
                '将把「' + username + '」本周已使用的测评次数清零，立即恢复剩余基础机会。',
                '此操作不会修改该用户的专属配额上限，也不会影响 AI 星钥。'
            ],
            confirmLabel: '确认重置',
            tone: 'primary',
            icon: 'bi-arrow-counterclockwise'
        });
        if (!ok) return;
        var currentBtn = root.querySelector('[data-mbta-action="reset-quota"][data-mbta-user-id="' + userId + '"]') || btn;
        setButtonBusy(currentBtn, true, '重置中…');
        try {
            var resp = await api(API + '/quota/reset', { method: 'POST', body: { userId: userId } });
            toast(resp.message || '已重置本周已用次数', 'success');
            await refreshAfterMutation({});
        } catch (err) {
            toast((err && err.message) || '重置失败，请稍后重试', 'error');
        } finally {
            setButtonBusy(currentBtn, false);
            focusIfLost(['[data-mbta-action="reset-quota"][data-mbta-user-id="' + userId + '"]']);
        }
    }

    async function saveNote(btn) {
        var dd = state.drawer.data;
        if (!dd || !dd.session) return;
        var ta = byId('mbtaNoteInput');
        if (!ta) return;
        var raw = String(ta.value || '');
        if (raw.length > 1000) { toast('管理员备注最多 1000 字', 'error'); ta.focus(); return; }
        var pid = String(dd.session.publicId || '');
        setButtonBusy(btn, true, '保存中…');
        try {
            var resp = await api(API + '/session/' + encodeURIComponent(pid) + '/note', { method: 'POST', body: { adminNote: raw } });
            dd.session.adminNote = resp.adminNote || null;
            updateNoteCount();
            toast(resp.message || '管理员备注已保存', 'success');
            await refreshAfterMutation({ reloadDetail: false });
        } catch (err) {
            toast((err && err.message) || '保存备注失败，请稍后重试', 'error');
        } finally {
            setButtonBusy(btn, false);
            if (state.drawer.open) focusIfLost(['#mbtaNoteInput', '#mbtaNoteSave']);
        }
    }

    async function toggleVoid(btn) {
        var dd = state.drawer.data;
        if (!dd || !dd.session) return;
        var s = dd.session;
        var pid = String(s.publicId || '');
        var wasVoided = !!s.isVoided;
        if (!wasVoided) {
            var isTerm = s.status === 'terminated';
            var voidLines = isTerm
                ? [
                    '撤回后，本次因 AI 风控终止而扣除的本周基础配额会被释放（若为 AI 版，已消耗的 AI 星钥不会恢复）。',
                    '记录本身仍会保留在后台，可随时恢复；恢复后本次扣除的次数会重新生效。',
                    '玩家仍可在「我的星图」看到该记录曾因 AI 行为风控被终止；如需说明误判原因，可写入管理员备注。'
                ]
                : [
                    '撤回后，该记录关联的头衔会从成员光谱隐藏，并释放其占用的本周基础配额。',
                    '记录本身仍会保留在后台，可随时恢复；恢复后用户可在「我的星图」重新佩戴头衔。',
                    '如需对用户说明，可在管理员备注中记录处理依据。'
                ];
            var ok = await askConfirm({
                title: isTerm ? '确认撤回这条 AI 风控终止记录？' : '确认撤回这条测评记录？',
                lines: voidLines,
                confirmLabel: '确认撤回',
                tone: 'danger',
                icon: 'bi-slash-circle'
            });
            if (!ok) return;
            if (!state.drawer.open || state.drawer.publicId !== pid) return;
        } else if (s.mode === 'ai' && s.voidSource === 'timeout') {
            var okRestore = await askConfirm({
                title: '确认恢复这条超时撤回的 AI 记录？',
                lines: [
                    '恢复后该场会重新变为“进行中”，需要重新占用原先那枚 AI 星钥；若星钥已过期或已被新的 AI 测评使用，将无法恢复。',
                    '恢复只会重新占用原配额，不会额外扣除次数；用户可回到「我的星图」继续作答。'
                ],
                confirmLabel: '确认恢复',
                tone: 'primary',
                icon: 'bi-arrow-counterclockwise'
            });
            if (!okRestore) return;
            if (!state.drawer.open || state.drawer.publicId !== pid) return;
        }
        var currentBtn = byId('mbtaVoidBtn') || btn;
        setButtonBusy(currentBtn, true, wasVoided ? '恢复中…' : '撤回中…');
        try {
            var resp = await api(API + '/session/' + encodeURIComponent(pid) + '/void', { method: 'POST', body: { voided: !wasVoided } });
            toast(resp.message || (wasVoided ? '已恢复该测评记录' : '已撤回该测评记录'), 'success');
            await refreshAfterMutation({ reloadDetail: true });
        } catch (err) {
            toast((err && err.message) || '操作失败，请稍后重试', 'error');
        } finally {
            setButtonBusy(currentBtn, false);
            if (state.drawer.open) focusIfLost(['#mbtaVoidBtn', '.mbta-drawer-close']);
        }
    }

    async function deleteSessionPermanently(btn) {
        var dd = state.drawer.data;
        if (!dd || !dd.session) return;
        var s = dd.session;
        var pid = String(s.publicId || '');
        if (!pid) return;
        var ok = await askConfirm({
            title: '永久删除这条测评记录？',
            lines: [
                '将永久删除该场测评的记录、逐题答案、可信度指标、AI 调用日志与关联头衔，且不可恢复。',
                '若该头衔正在成员光谱展示，将立即从光谱与首页移除；该记录占用的本周配额会被释放。',
                '与“撤回记录”不同：撤回可以随时恢复，而永久删除无法撤销。若只是暂时隐藏，请选择取消并使用“撤回记录”。'
            ],
            confirmLabel: '确认永久删除',
            tone: 'danger',
            icon: 'bi-trash3'
        });
        if (!ok) return;
        if (!state.drawer.open || state.drawer.publicId !== pid) return;
        var currentBtn = byId('mbtaDeleteBtn') || btn;
        setButtonBusy(currentBtn, true, '删除中…');
        try {
            var resp = await api(API + '/session/' + encodeURIComponent(pid), { method: 'DELETE' });
            toast(resp.message || '测评记录已永久删除', 'success');
            closeDrawer();
            await refreshAfterMutation({ reloadDetail: false });
        } catch (err) {
            toast((err && err.message) || '删除失败，请稍后重试', 'error');
            setButtonBusy(currentBtn, false);
            if (state.drawer.open) focusIfLost(['#mbtaDeleteBtn', '#mbtaVoidBtn', '.mbta-drawer-close']);
        }
    }

    async function copySessionId() {
        var dd = state.drawer.data;
        if (!dd || !dd.session) return;
        var text = String(dd.session.publicId || '');
        if (!text) return;
        var ok = false;
        try {
            if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(text); ok = true; }
        } catch (err) { ok = false; }
        if (!ok) {
            try {
                var ta = document.createElement('textarea');
                ta.value = text;
                ta.setAttribute('readonly', '');
                ta.style.position = 'fixed';
                ta.style.top = '-1000px';
                ta.style.opacity = '0';
                document.body.appendChild(ta);
                ta.select();
                ok = document.execCommand('copy');
                document.body.removeChild(ta);
            } catch (err2) { ok = false; }
        }
        toast(ok ? '记录 ID 已复制到剪贴板' : '复制失败，请手动选择记录 ID 复制', ok ? 'success' : 'error');
    }

    function clearAnswerFilter() {
        state.answerFilter = { search: '', onlyFlagged: false };
        var i = byId('mbtaAnswerSearch');
        if (i) i.value = '';
        var c = byId('mbtaAnswerFlagged');
        if (c) c.checked = false;
        renderAnswersTable();
        if (i) { try { i.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
    }

    function clearAiSearch() {
        state.ai.search = '';
        var i = byId('mbtaAiUsageSearch');
        if (i) { i.value = ''; try { i.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
        renderAiUsageTable();
    }

    function handleAction(el) {
        var action = el.getAttribute('data-mbta-action');
        switch (action) {
            case 'close-drawer': closeDrawer(); break;
            case 'retry-dashboard': loadDashboard(); break;
            case 'retry-sessions': loadSessions(); break;
            case 'retry-drawer': if (state.drawer.publicId) loadDrawerDetail(state.drawer.publicId); break;
            case 'refresh-all': refreshAll(); break;
            case 'reset-session-filters': resetSessionFilters(); break;
            case 'clear-session-user': clearSessionUserFilter(); break;
            case 'focus-session-user': var su = byId('mbtaSessionsUser'); if (su) { try { su.focus(); su.scrollIntoView({ block: 'center', behavior: scrollBehavior() }); } catch (e) { /* ignore */ } } break;
            case 'reset-user-filters': resetUserFilters(); break;
            case 'clear-answer-filter': clearAnswerFilter(); break;
            case 'clear-ai-search': clearAiSearch(); break;
            case 'save-quota': saveQuota(el); break;
            case 'reset-quota': resetQuota(el); break;
            case 'award-title': openAwardFor(el); break;
            case 'close-title-modal': closeTitleModal(); break;
            case 'confirm-cancel': settleConfirm(false); break;
            case 'confirm-ok': settleConfirm(true); break;
            case 'copy-session-id': copySessionId(); break;
            case 'focus-note': focusNote(); break;
            case 'save-note': saveNote(el); break;
            case 'toggle-void': toggleVoid(el); break;
            case 'delete-session': deleteSessionPermanently(el); break;
            case 'reset-settings': resetSettingsForm(); break;
            default: break;
        }
    }

    /* ======================================================================
     * 事件委托
     * ====================================================================== */

    function onRootClick(event) {
        var target = event.target instanceof Element ? event.target : null;
        if (!target) return;
        if (refs.exportMenu && refs.exportMenu.contains(target) && target.closest('.mbta-export-item')) {
            refs.exportMenu.open = false;
        }
        var gotoEl = target.closest('[data-mbta-goto]');
        if (gotoEl) { activateTab(gotoEl.getAttribute('data-mbta-goto')); return; }
        var tabEl = target.closest('[data-mbta-tab]');
        if (tabEl) { activateTab(tabEl.getAttribute('data-mbta-tab')); return; }
        var viewUserEl = target.closest('[data-mbta-view-user]');
        if (viewUserEl) { event.preventDefault(); viewUserSessions(viewUserEl.getAttribute('data-mbta-view-user')); return; }
        var openEl = target.closest('[data-mbta-open-session]');
        if (openEl) { event.preventDefault(); openDrawer(openEl.getAttribute('data-mbta-open-session'), openEl); return; }
        var metricEl = target.closest('[data-mbta-metric]');
        if (metricEl) { setChartMetric(metricEl.getAttribute('data-mbta-metric')); return; }
        var pageEl = target.closest('[data-mbta-page]');
        if (pageEl) { if (!pageEl.disabled) goToSessionsPage(pageEl.getAttribute('data-mbta-page')); return; }
        var upageEl = target.closest('[data-mbta-upage]');
        if (upageEl) {
            if (!upageEl.disabled) {
                var tp = Math.max(1, Math.ceil(filteredUsers().length / state.users.pageSize));
                state.users.page = clamp(toNum(upageEl.getAttribute('data-mbta-upage')), 1, tp);
                renderUsersList();
                scrollUsersTop();
            }
            return;
        }
        var jumpEl = target.closest('[data-mbta-jump]');
        if (jumpEl) { jumpDrawerTo(jumpEl.getAttribute('data-mbta-jump')); return; }
        var actionEl = target.closest('[data-mbta-action]');
        if (actionEl) { handleAction(actionEl); return; }
        var rowEl = target.closest('tr[data-mbta-session-row]');
        if (rowEl && !target.closest('a, button, input, select, textarea, summary, label')) {
            var rowBtn = rowEl.querySelector('[data-mbta-open-session]');
            openDrawer(rowEl.getAttribute('data-mbta-session-row'), rowBtn || rowEl);
        }
    }

    function onRootInput(event) {
        var t = event.target;
        if (!t) return;
        if (t.classList && t.classList.contains('mbta-is-invalid')) {
            t.classList.remove('mbta-is-invalid');
            t.removeAttribute('aria-invalid');
        }
        if (t.id === 'mbtaSessionsSearch') { state.sessions.search = t.value; scheduleSessionsSearch(); return; }
        if (t.id === 'mbtaUsersSearch') { state.users.search = t.value; state.users.page = 1; renderUsersList(); return; }
        if (t.id === 'mbtaAnswerSearch') { state.answerFilter.search = t.value; renderAnswersTable(); return; }
        if (t.id === 'mbtaAiUsageSearch') { state.ai.search = t.value; renderAiUsageTable(); return; }
        if (t.id === 'mbtaNoteInput') { updateNoteCount(); }
        if (t.closest && t.closest('#mbtaSettingsForm')) markSettingsDirty();
    }

    function onRootChange(event) {
        var t = event.target;
        if (!t) return;
        if (t.classList && t.classList.contains('mbta-is-invalid')) {
            t.classList.remove('mbta-is-invalid');
            t.removeAttribute('aria-invalid');
        }
        if (t.id === 'mbtaSessionsMode') { state.sessions.mode = t.value; state.sessions.page = 1; loadSessions(); return; }
        if (t.id === 'mbtaSessionsStatus') { state.sessions.status = t.value; state.sessions.page = 1; loadSessions(); return; }
        if (t.id === 'mbtaSessionsUser') { state.sessions.userId = toNum(t.value); state.sessions.page = 1; loadSessions(); return; }
        if (t.id === 'mbtaSessionsPageSize') {
            var ps = toNum(t.value, 20);
            state.sessions.pageSize = (ps === 10 || ps === 20 || ps === 50) ? ps : 20;
            state.sessions.page = 1;
            loadSessions();
            return;
        }
        if (t.id === 'mbtaUsersFilter') { state.users.filter = t.value || 'all'; state.users.page = 1; renderUsersList(); return; }
        if (t.id === 'mbtaAnswerFlagged') { state.answerFilter.onlyFlagged = !!t.checked; renderAnswersTable(); return; }
        if (t.id === 'mbtaAiFailedOnly') { state.ai.onlyFailed = !!t.checked; renderAiLogsTable(); return; }
        if (t.closest && t.closest('#mbtaSettingsForm')) markSettingsDirty();
    }

    function onRootSubmit(event) {
        var t = event.target;
        if (!t) return;
        if (t.id === 'mbtaTitleForm') { event.preventDefault(); submitTitleForm(); return; }
        if (t.id === 'mbtaSettingsForm') { event.preventDefault(); submitSettingsForm(); }
    }

    function onRootKeydown(event) {
        var t = event.target;
        if (!t) return;
        if (t.id === 'mbtaSessionsSearch' && event.key === 'Enter') {
            event.preventDefault();
            clearTimeout(state.sessions.searchTimer);
            state.sessions.page = 1;
            loadSessions();
            return;
        }
        if (t.getAttribute && t.getAttribute('role') === 'tab') {
            var tabs = Array.prototype.slice.call(root.querySelectorAll('[data-mbta-tab]'));
            var i = tabs.indexOf(t);
            if (i === -1) return;
            var next = -1;
            if (event.key === 'ArrowRight') next = (i + 1) % tabs.length;
            else if (event.key === 'ArrowLeft') next = (i - 1 + tabs.length) % tabs.length;
            else if (event.key === 'Home') next = 0;
            else if (event.key === 'End') next = tabs.length - 1;
            if (next !== -1) {
                event.preventDefault();
                tabs[next].focus();
                activateTab(tabs[next].getAttribute('data-mbta-tab'), { scroll: false });
            }
        }
    }

    function onRootPointerMove(event) {
        var t = event.target;
        if (t && t.closest && t.closest('#mbtaTrendChart')) handleChartPointer(event);
    }

    function onRootPointerOut(event) {
        var t = event.target;
        if (!t || !t.closest || !t.closest('#mbtaTrendChart')) return;
        var rel = event.relatedTarget;
        if (!rel || !rel.closest || !rel.closest('#mbtaTrendChart')) hideChartTip();
    }

    function onDocClick(event) {
        if (refs.exportMenu && refs.exportMenu.open) {
            var t = event.target;
            if (t && !refs.exportMenu.contains(t)) refs.exportMenu.open = false;
        }
    }

    function onDocKeydown(event) {
        if (event.key !== 'Escape' && event.key !== 'Esc') return;
        if (state.confirmModalOpen) { event.preventDefault(); settleConfirm(false); return; }
        if (state.titleModalOpen) { event.preventDefault(); closeTitleModal(); return; }
        if (refs.exportMenu && refs.exportMenu.open) { refs.exportMenu.open = false; return; }
        if (state.drawer.open) { event.preventDefault(); closeDrawer(); }
    }

    var resizeTimer = null;
    function onWindowResize() {
        clearTimeout(resizeTimer);
        resizeTimer = setTimeout(function () {
            if (state.activeTab === 'overview') scheduleChartDraw();
        }, 130);
    }

    function onBeforeUnload(event) {
        if (state.settingsDirty) {
            event.preventDefault();
            event.returnValue = '';
        }
    }

    function bindEvents() {
        root.addEventListener('click', onRootClick);
        root.addEventListener('input', onRootInput);
        root.addEventListener('change', onRootChange);
        root.addEventListener('submit', onRootSubmit);
        root.addEventListener('keydown', onRootKeydown);
        root.addEventListener('pointermove', onRootPointerMove);
        root.addEventListener('pointerout', onRootPointerOut);
        document.addEventListener('click', onDocClick);
        document.addEventListener('keydown', onDocKeydown);
        window.addEventListener('resize', onWindowResize);
        window.addEventListener('beforeunload', onBeforeUnload);
        if (typeof ResizeObserver !== 'undefined') {
            var ov = byId('mbtaPanel-overview');
            if (ov) {
                var ro = new ResizeObserver(function () {
                    if (state.activeTab === 'overview') scheduleChartDraw();
                });
                ro.observe(ov);
            }
        }
    }

    /* ======================================================================
     * 初始化
     * ====================================================================== */

    function init() {
        var initialSession = '';
        var initialTab = 'overview';
        try {
            var params = new URLSearchParams(location.search);
            initialSession = String(params.get('session') || '').trim();
            var hash = String(location.hash || '').replace('#', '').toLowerCase();
            if (TABS.indexOf(hash) !== -1) initialTab = hash;
            else if (initialSession) initialTab = 'sessions';
        } catch (err) { initialSession = ''; }
        ensureSessionsStructure();
        activateTab(initialTab, { initial: true });
        bindEvents();
        renderOverview();
        renderUsers();
        renderAi();
        renderSettings();
        renderSessionsBody();
        updateTabBadges();
        loadDashboard();
        loadSessions();
        if (initialSession) openDrawer(initialSession, null);
    }

    init();
})();
