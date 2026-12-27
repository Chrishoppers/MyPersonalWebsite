/* ============================================================
   AURORA PACKFLOW · 打印中心 / 三档实物物料包（v5.0 · 第三轮）
   print.js — 三档物料包切换（8 / 12 / 16 箱型 × 10 / 16 / 24 标签 × 10 数字）、
              分页图集灯箱（缩放 / 翻页 / 键盘）、当前计费规则读取
              （16 档计件 + 扣款系数 + 订单数）、实体物料订单条码页入口、
              页内导航高亮、滚动显现。无外部依赖。
   动态文本一律使用 textContent，不拼接 innerHTML。
   ============================================================ */
(function () {
    'use strict';

    var API_OVERVIEW = '/PackSort/api/overview';
    var PRINT_BASE = '/pack-sort/print/';
    var NOTICE_KEY = 'ps-print-notice-v4';
    var KIT_KEY = 'ps-print-kit-v1';

    /* ---------- 计费规则：16 档计件 + 5 项扣款 + 订单数 ---------- */
    var RATE_KEYS = [
        'pieceRateXS', 'pieceRateS', 'pieceRatePADDED', 'pieceRateTUBE', 'pieceRateM', 'pieceRateL', 'pieceRateXL', 'pieceRateXXL',
        'pieceRateBAG', 'pieceRateDOC', 'pieceRateCOOL', 'pieceRateMEGA',
        'pieceRateCRATE', 'pieceRateHAZ', 'pieceRateGIFT', 'pieceRateLUX'
    ];
    var PENALTY_KEYS = ['penaltyWrongCode', 'penaltyWrongSpec', 'penaltyWrongLabel', 'penaltyWrongOrder', 'penaltyWrongQty'];
    var DEFAULTS = {
        pieceRateXS: 4, pieceRateS: 5, pieceRatePADDED: 4.8, pieceRateTUBE: 5.2, pieceRateM: 6, pieceRateL: 7.5, pieceRateXL: 9, pieceRateXXL: 12,
        pieceRateBAG: 4.5, pieceRateDOC: 5.5, pieceRateCOOL: 11, pieceRateMEGA: 16,
        pieceRateCRATE: 14, pieceRateHAZ: 13, pieceRateGIFT: 10, pieceRateLUX: 15,
        penaltyWrongCode: 1, penaltyWrongSpec: 2, penaltyWrongLabel: 1.5, penaltyWrongOrder: 2, penaltyWrongQty: 1,
        ordersPerRound: 6
    };
    var DEFAULT_ORDERS = 6;
    var MIN_ORDERS = 4;
    var MAX_ORDERS = 8;
    /* 难度系数与订单偏移的静态兜底；overview.difficulties 存在时优先采用服务端值 */
    var DIFFICULTY_FALLBACK = {
        basic: { mult: 1, offset: 0 },
        advanced: { mult: 1.25, offset: 2 },
        master: { mult: 1.5, offset: 4 }
    };
    var DIFFICULTY_CODES = ['basic', 'advanced', 'master'];
    var STATUS_TEXT = {
        loading: '正在读取当前规则…',
        ok: '已同步 · 当前生效规则',
        warn: '未登录 · 显示默认标准',
        error: '读取失败 · 显示默认标准'
    };

    /* ---------- 三档物料包（与 print-assets 第三轮产物一一对应） ----------
       pages：各分册页数；all 为合集总页数 = specs + labels + numeric。
       分页预览图：preview-{kit}-{kind}-p{n}.png（每页 1320×1867）；
       整包拼版图：preview-{kit}-{kind}.png（整包纵向拼版，仅页面展示用）。 */
    var KIT_ORDER = ['basic', 'advanced', 'master'];
    var KITS = {
        basic: {
            code: 'basic', name: '基础班', level: 'L1', mode: '推荐带教',
            pages: { specs: 1, labels: 2, numeric: 1, all: 4 },
            pdfs: {
                specs: 'packaging-specs.pdf',
                labels: 'labels.pdf',
                numeric: 'numeric-cards.pdf',
                all: 'all-in-one.pdf'
            }
        },
        advanced: {
            code: 'advanced', name: '进阶班', level: 'L2', mode: '自主判箱',
            pages: { specs: 2, labels: 2, numeric: 1, all: 5 },
            pdfs: {
                specs: 'advanced-packaging-specs.pdf',
                labels: 'advanced-labels.pdf',
                numeric: 'advanced-numeric-cards.pdf',
                all: 'advanced-all-in-one.pdf'
            }
        },
        master: {
            code: 'master', name: '大师班', level: 'L3', mode: '盲判多码',
            pages: { specs: 2, labels: 3, numeric: 1, all: 6 },
            pdfs: {
                specs: 'master-packaging-specs.pdf',
                labels: 'master-labels.pdf',
                numeric: 'master-numeric-cards.pdf',
                all: 'master-all-in-one.pdf'
            }
        }
    };
    var KINDS = {
        specs: { eyebrow: 'PACKAGING SPECS', title: '包装规格卡' },
        labels: { eyebrow: 'SHIPPING LABELS', title: '运输标签贴纸' },
        numeric: { eyebrow: 'DIGIT CONFIRMATION', title: '数字确认卡' },
        all: { eyebrow: 'ALL-IN-ONE BUNDLE', title: '合集 · 逐页预览' }
    };
    var ALL_KIND_ORDER = ['specs', 'labels', 'numeric'];

    var state = {
        kit: 'basic',
        gallery: null,
        index: 0,
        zoom: false,
        lastFocus: null,
        rates: null,
        values: null,
        rated: false,
        loading: false
    };

    /* ---------- 小工具 ---------- */
    function el(id) {
        return document.getElementById(id);
    }

    function all(selector, root) {
        return Array.prototype.slice.call((root || document).querySelectorAll(selector));
    }

    function pad2(n) {
        return n < 10 ? '0' + n : String(n);
    }

    function formatMoney(value) {
        var n = Number(value);
        if (!isFinite(n)) return '0.00';
        return (Math.round((n + Number.EPSILON) * 100) / 100).toFixed(2);
    }

    function formatMult(value) {
        var n = Number(value);
        if (!isFinite(n)) return '1.0';
        return (Math.round(n * 100) / 100).toFixed(2).replace(/0$/, '');
    }

    /* 与后端 decimal Math.Round(amount * multiplier, 2) 的默认 MidpointRounding.ToEven 对齐 */
    function round2HalfEven(value) {
        var scaled = value * 100;
        var floor = Math.floor(scaled + 1e-9);
        var frac = scaled - floor;
        if (Math.abs(frac - 0.5) < 1e-6) {
            return (floor % 2 === 0 ? floor : floor + 1) / 100;
        }
        return Math.round(scaled) / 100;
    }

    function clampOrders(value) {
        var n = Number(value);
        if (!isFinite(n)) return DEFAULT_ORDERS;
        n = Math.round(n);
        return Math.min(MAX_ORDERS, Math.max(MIN_ORDERS, n));
    }

    function formatDateTime(value) {
        if (!value) return '';
        var d = new Date(value);
        if (isNaN(d.getTime())) return '';
        return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
    }

    function flash(node) {
        if (!node || !node.classList) return;
        node.classList.remove('rate-flash');
        void node.offsetWidth;
        node.classList.add('rate-flash');
    }

    function toast(message, tone, icon) {
        var host = el('toasts');
        if (!host) return;
        var item = document.createElement('div');
        item.className = 'ps-toast' + (tone === 'error' ? ' is-error' : tone === 'success' ? ' is-success' : '');
        item.setAttribute('role', tone === 'error' ? 'alert' : 'status');
        var ic = document.createElement('i');
        ic.className = 'bi ' + (icon || (tone === 'error' ? 'bi-exclamation-circle' : tone === 'success' ? 'bi-check-circle' : 'bi-info-circle'));
        ic.setAttribute('aria-hidden', 'true');
        var span = document.createElement('span');
        span.textContent = message;
        item.appendChild(ic);
        item.appendChild(span);
        host.appendChild(item);
        while (host.children.length > 4) {
            host.removeChild(host.firstChild);
        }
        window.setTimeout(function () {
            item.classList.add('is-leaving');
            window.setTimeout(function () {
                if (item.parentNode) item.parentNode.removeChild(item);
            }, 280);
        }, 3600);
    }

    /* ---------- 打印 ---------- */
    function initPrint() {
        all('[data-action="print"]').forEach(function (btn) {
            btn.addEventListener('click', function () {
                try {
                    window.print();
                } catch (e) {
                    toast('当前浏览器不支持直接打印，请使用浏览器菜单或 Ctrl+P。', 'error');
                }
            });
        });
    }

    /* ---------- 打印提示条（关闭后本机记住） ---------- */
    function initNotice() {
        var notice = el('printNotice');
        if (!notice) return;
        var dismissed = false;
        try {
            dismissed = window.localStorage.getItem(NOTICE_KEY) === '1';
        } catch (e) { /* 隐私模式忽略 */ }
        if (dismissed) notice.hidden = true;
        var btn = el('btnDismissNotice');
        if (btn) {
            btn.addEventListener('click', function () {
                notice.hidden = true;
                try {
                    window.localStorage.setItem(NOTICE_KEY, '1');
                } catch (e) { /* 忽略 */ }
            });
        }
    }

    /* ---------- 三档物料包切换 ---------- */
    function normalizeKit(code) {
        return Object.prototype.hasOwnProperty.call(KITS, code) ? code : 'basic';
    }

    function activateKit(code, opts) {
        opts = opts || {};
        code = normalizeKit(code);
        var changed = state.kit !== code;
        state.kit = code;
        var cfg = KITS[code];

        var tabs = all('[data-kit-tab]');
        tabs.forEach(function (tab) {
            var on = tab.getAttribute('data-kit-tab') === code;
            tab.classList.toggle('is-active', on);
            tab.setAttribute('aria-selected', on ? 'true' : 'false');
            tab.setAttribute('tabindex', on ? '0' : '-1');
        });
        all('[data-kit-panel]').forEach(function (panel) {
            var on = panel.getAttribute('data-kit-panel') === code;
            panel.classList.toggle('is-active', on);
            if (on) panel.removeAttribute('hidden');
            else panel.setAttribute('hidden', '');
        });

        /* Hero 主按钮与 PDF 合集联动 */
        var dl = el('heroDownloadAll');
        if (dl) {
            dl.setAttribute('href', PRINT_BASE + cfg.pdfs.all);
            dl.setAttribute('download', cfg.pdfs.all);
        }
        var allLabel = document.querySelector('[data-kit-all-label]');
        if (allLabel) allLabel.textContent = '下载' + cfg.name + '合集（' + cfg.pages.all + ' 页）';

        if (changed || !opts.silent) {
            var live = el('kitLive');
            if (live && !opts.silent) {
                live.textContent = '已切换到' + cfg.name + '物料包（' + cfg.level + ' · ' + cfg.mode + ' · 共 ' + cfg.pages.all + ' 页物料）。';
            }
            try {
                window.sessionStorage.setItem(KIT_KEY, code);
            } catch (e) { /* 忽略 */ }
        }

        /* 让当前档位在横向切换条中居中可见 */
        var switcher = el('kitSwitcher');
        var activeTab = document.querySelector('[data-kit-tab="' + code + '"]');
        if (switcher && activeTab) {
            var maxScroll = Math.max(0, switcher.scrollWidth - switcher.clientWidth);
            if (maxScroll > 4) {
                var target = activeTab.offsetLeft - (switcher.clientWidth - activeTab.offsetWidth) / 2;
                target = Math.max(0, Math.min(maxScroll, target));
                try {
                    switcher.scrollTo({ left: target, behavior: opts.silent ? 'auto' : 'smooth' });
                } catch (e) {
                    switcher.scrollLeft = target;
                }
            }
        }
    }

    function initKits() {
        var tabs = all('[data-kit-tab]');
        if (!tabs.length) return;

        var initial = 'basic';
        var hash = (window.location.hash || '').toLowerCase();
        if (hash === '#kit-advanced') initial = 'advanced';
        else if (hash === '#kit-master') initial = 'master';
        else {
            try {
                var saved = window.sessionStorage.getItem(KIT_KEY);
                if (saved && Object.prototype.hasOwnProperty.call(KITS, saved)) initial = saved;
            } catch (e) { /* 忽略 */ }
        }
        state.kit = initial;
        activateKit(initial, { silent: true });

        tabs.forEach(function (tab, idx) {
            tab.addEventListener('click', function () {
                var code = tab.getAttribute('data-kit-tab');
                if (code !== state.kit) activateKit(code);
            });
            tab.addEventListener('keydown', function (e) {
                var key = e.key;
                var next = -1;
                if (key === 'ArrowRight' || key === 'ArrowDown') next = (idx + 1) % tabs.length;
                else if (key === 'ArrowLeft' || key === 'ArrowUp') next = (idx - 1 + tabs.length) % tabs.length;
                else if (key === 'Home') next = 0;
                else if (key === 'End') next = tabs.length - 1;
                if (next < 0) return;
                e.preventDefault();
                var target = tabs[next];
                target.focus();
                if (target.getAttribute('data-kit-tab') !== state.kit) activateKit(target.getAttribute('data-kit-tab'));
            });
        });

        window.addEventListener('hashchange', function () {
            var h = (window.location.hash || '').toLowerCase();
            if (h === '#kit-advanced') activateKit('advanced');
            else if (h === '#kit-master') activateKit('master');
            else if (h === '#kit-basic') activateKit('basic');
        });
    }

    /* ---------- 滚动显现 ---------- */
    function initReveal() {
        var items = all('.reveal');
        if (!items.length) return;
        var reduce = false;
        try {
            reduce = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
        } catch (e) { /* 忽略 */ }
        if (reduce || !('IntersectionObserver' in window)) {
            items.forEach(function (item) { item.classList.add('is-in'); });
            return;
        }
        var io = new IntersectionObserver(function (entries) {
            entries.forEach(function (entry) {
                if (entry.isIntersecting) {
                    entry.target.classList.add('is-in');
                    io.unobserve(entry.target);
                }
            });
        }, { threshold: 0.06, rootMargin: '0px 0px -5% 0px' });
        items.forEach(function (item) { io.observe(item); });
    }

    /* ---------- 页内导航高亮 ---------- */
    function initNavSpy() {
        var links = all('.print-nav-link[data-spy]');
        if (!links.length || !('IntersectionObserver' in window)) return;
        var sections = [];
        var byId = {};
        links.forEach(function (link) {
            var id = link.getAttribute('data-spy');
            var section = el(id);
            if (section && !byId[id]) {
                byId[id] = link;
                sections.push(section);
            }
        });
        if (!sections.length) return;
        var visible = {};
        var io = new IntersectionObserver(function (entries) {
            entries.forEach(function (entry) {
                visible[entry.target.id] = entry.isIntersecting;
            });
            var current = null;
            for (var i = 0; i < sections.length; i++) {
                if (visible[sections[i].id]) {
                    current = sections[i].id;
                    break;
                }
            }
            if (!current) return;
            links.forEach(function (link) {
                var on = link.getAttribute('data-spy') === current;
                link.classList.toggle('is-active', on);
                if (on) link.setAttribute('aria-current', 'location');
                else link.removeAttribute('aria-current');
            });
        }, { rootMargin: '-30% 0px -55% 0px', threshold: 0 });
        sections.forEach(function (section) { io.observe(section); });
    }

    /* ---------- 灯箱：三档 × 四类物料 × 逐页分页 ---------- */
    function galleryKeys() {
        var keys = [];
        KIT_ORDER.forEach(function (kit) {
            ['specs', 'labels', 'numeric', 'all'].forEach(function (kind) {
                keys.push(kit + '-' + kind);
            });
        });
        return keys;
    }

    /* 图集构建：非合集按该分册页数拆页；合集按 规格 → 标签 → 数字 顺序串联所有分页。 */
    function getGallery(key) {
        if (!key || typeof key !== 'string') return null;
        for (var i = 0; i < KIT_ORDER.length; i++) {
            var kit = KIT_ORDER[i];
            if (key.indexOf(kit + '-') !== 0) continue;
            var kind = key.slice(kit.length + 1);
            if (!Object.prototype.hasOwnProperty.call(KINDS, kind)) return null;
            var cfg = KITS[kit];
            var info = KINDS[kind];
            var images = [];
            var pageTitles = [];
            var kinds = kind === 'all' ? ALL_KIND_ORDER : [kind];
            kinds.forEach(function (part) {
                var pages = cfg.pages[part] || 1;
                for (var p = 1; p <= pages; p++) {
                    images.push('preview-' + kit + '-' + part + '-p' + p + '.png');
                    pageTitles.push(KINDS[part].title + ' · 第 ' + p + ' / ' + pages + ' 页');
                }
            });
            var pdfName = cfg.pdfs[kind];
            return {
                key: key,
                kit: kit,
                kitName: cfg.name,
                level: cfg.level,
                mode: cfg.mode,
                kind: kind,
                images: images,
                pageTitles: pageTitles,
                total: images.length,
                pdf: PRINT_BASE + pdfName,
                pdfName: pdfName,
                label: cfg.name + ' · ' + info.title
            };
        }
        return null;
    }

    function altTextFor(gallery, index) {
        if (gallery.kind === 'all') {
            return gallery.kitName + '合集预览 · 第 ' + (index + 1) + ' / ' + gallery.total + ' 页 · ' + gallery.pageTitles[index];
        }
        var base = gallery.kitName + KINDS[gallery.kind].title + '预览大图';
        return gallery.total > 1 ? base + ' · 第 ' + (index + 1) + ' / ' + gallery.total + ' 页' : base;
    }

    function setZoom(on) {
        var scroll = el('lbScroll');
        var btn = el('lbZoom');
        var txt = el('lbZoomText');
        state.zoom = !!on;
        if (scroll) {
            scroll.classList.toggle('is-zoomed', state.zoom);
            scroll.scrollTop = 0;
            scroll.scrollLeft = 0;
        }
        if (btn) {
            btn.setAttribute('aria-pressed', state.zoom ? 'true' : 'false');
            var ic = btn.querySelector('i');
            if (ic) ic.className = 'bi ' + (state.zoom ? 'bi-zoom-out' : 'bi-zoom-in');
        }
        if (txt) txt.textContent = state.zoom ? '适应窗口' : '放大查看';
    }

    function renderLightbox(animate) {
        var g = state.gallery;
        if (!g) return;
        var total = g.images.length;
        var single = total <= 1;
        if (state.index < 0) state.index = 0;
        if (state.index >= total) state.index = total - 1;
        var cfg = KITS[g.kit];

        var img = el('lbImage');
        if (img) {
            img.setAttribute('src', PRINT_BASE + g.images[state.index]);
            img.setAttribute('alt', altTextFor(g, state.index));
            if (animate) {
                img.classList.remove('lb-swap');
                void img.offsetWidth;
                img.classList.add('lb-swap');
            }
        }
        var eyebrow = el('lbEyebrow');
        if (eyebrow) {
            eyebrow.textContent = g.kind === 'all'
                ? (g.level + ' · ALL-IN-ONE · ' + g.kitName + ' ' + cfg.pages.all + ' 页合集')
                : (g.level + ' · ' + KINDS[g.kind].eyebrow);
        }
        var title = el('lbTitle');
        if (title) title.textContent = g.label;

        var pdf = el('lbPdf');
        if (pdf) {
            pdf.setAttribute('href', g.pdf);
            pdf.setAttribute('title', '在新窗口打开 PDF：' + g.pdfName);
        }

        var dots = el('lbDots');
        if (dots) {
            while (dots.firstChild) dots.removeChild(dots.firstChild);
            dots.hidden = single;
            for (var i = 0; i < total; i++) {
                (function (index) {
                    var dot = document.createElement('button');
                    dot.type = 'button';
                    dot.className = 'lb-dot' + (index === state.index ? ' is-on' : '');
                    dot.setAttribute('aria-label', '查看第 ' + (index + 1) + ' 页 · ' + g.pageTitles[index]);
                    if (index === state.index) dot.setAttribute('aria-current', 'true');
                    dot.addEventListener('click', function () {
                        if (state.index === index) return;
                        state.index = index;
                        setZoom(false);
                        renderLightbox(true);
                    });
                    dots.appendChild(dot);
                })(i);
            }
        }
        var prev = el('lbPrev');
        var next = el('lbNext');
        if (prev) prev.hidden = single;
        if (next) next.hidden = single;

        var count = el('lbCount');
        if (count) {
            if (single) {
                count.textContent = '单页 · A4 纵向';
            } else if (g.kind === 'all') {
                count.textContent = pad2(state.index + 1) + ' / ' + pad2(total) + ' 页 · ' + g.pageTitles[state.index];
            } else {
                count.textContent = pad2(state.index + 1) + ' / ' + pad2(total) + ' 页 · ' + KINDS[g.kind].title;
            }
        }
    }

    function openLightbox(key, trigger) {
        var gallery = getGallery(key);
        var dialog = el('kitLightbox');
        if (!gallery || !dialog) return false;
        state.gallery = gallery;
        state.index = 0;
        state.lastFocus = trigger || document.activeElement || null;
        setZoom(false);
        renderLightbox(false);
        document.body.classList.add('lb-open');
        if (typeof dialog.showModal === 'function') {
            if (!dialog.open) {
                try {
                    dialog.showModal();
                } catch (e) {
                    dialog.setAttribute('open', '');
                }
            }
        } else {
            dialog.setAttribute('open', '');
        }
        var closeBtn = el('lbClose');
        if (closeBtn) {
            try { closeBtn.focus(); } catch (e) { /* 忽略 */ }
        }
        return true;
    }

    function restoreLightboxFocus() {
        var target = state.lastFocus;
        state.lastFocus = null;
        if (!target || typeof target.focus !== 'function') return;
        try {
            if (!document.contains || document.contains(target)) target.focus({ preventScroll: true });
        } catch (e) {
            try { target.focus(); } catch (e2) { /* 忽略 */ }
        }
    }

    function afterLightboxClose() {
        if (!document.body.classList.contains('lb-open')) return;
        document.body.classList.remove('lb-open');
        state.gallery = null;
        state.index = 0;
        setZoom(false);
        restoreLightboxFocus();
    }

    function closeLightbox() {
        var dialog = el('kitLightbox');
        if (!dialog) return;
        if (typeof dialog.close === 'function' && dialog.open) {
            try {
                dialog.close();
            } catch (e) {
                dialog.removeAttribute('open');
            }
        } else {
            dialog.removeAttribute('open');
        }
        afterLightboxClose();
    }

    function stepLightbox(delta) {
        var g = state.gallery;
        if (!g) return;
        var total = g.images.length;
        if (total <= 1) return;
        state.index = (state.index + delta + total) % total;
        setZoom(false);
        renderLightbox(true);
    }

    function initLightbox() {
        var dialog = el('kitLightbox');
        if (!dialog) return;

        all('[data-lightbox]').forEach(function (trigger) {
            trigger.addEventListener('click', function (e) {
                e.preventDefault();
                openLightbox(trigger.getAttribute('data-lightbox'), trigger);
            });
        });

        var closeBtn = el('lbClose');
        if (closeBtn) closeBtn.addEventListener('click', closeLightbox);

        var prev = el('lbPrev');
        if (prev) prev.addEventListener('click', function () { stepLightbox(-1); });
        var next = el('lbNext');
        if (next) next.addEventListener('click', function () { stepLightbox(1); });

        var zoomBtn = el('lbZoom');
        if (zoomBtn) zoomBtn.addEventListener('click', function () { setZoom(!state.zoom); });

        var img = el('lbImage');
        if (img) {
            img.addEventListener('click', function (e) {
                e.stopPropagation();
                setZoom(!state.zoom);
            });
        }
        var scroll = el('lbScroll');
        if (scroll) {
            scroll.addEventListener('click', function (e) {
                if (e.target === scroll && state.zoom) setZoom(false);
            });
        }

        dialog.addEventListener('click', function (e) {
            if (e.target === dialog) closeLightbox();
        });
        dialog.addEventListener('cancel', function (e) {
            e.preventDefault();
            closeLightbox();
        });
        dialog.addEventListener('close', afterLightboxClose);
        dialog.addEventListener('keydown', function (e) {
            if (e.key === 'Escape') {
                e.preventDefault();
                closeLightbox();
            } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
                if (state.zoom) return; /* 放大时方向键用于滚动画布 */
                e.preventDefault();
                stepLightbox(e.key === 'ArrowLeft' ? -1 : 1);
            }
        });
    }

    /* ---------- 实体物料：订单条码页入口 ---------- */
    function renderPhysicalSheet(data) {
        var link = el('physicalSheetLink');
        var plain = el('physicalSheetPlain');
        var status = el('physicalSheetStatus');
        if (!link || !plain) return;
        var sid = data && data.activeSessionId ? String(data.activeSessionId) : '';
        var physical = !!(data && data.activeSessionMaterialMode === 'physical');
        var hasSession = !!sid;
        if (hasSession && physical) {
            link.hidden = false;
            plain.hidden = true;
            link.setAttribute('href', '/PackSort/OrderSheet/' + encodeURIComponent(sid));
        } else {
            link.hidden = true;
            plain.hidden = false;
            if (link.getAttribute('href') !== '/PackSort') link.setAttribute('href', '/PackSort');
            if (status) {
                status.textContent = hasSession
                    ? '当前对局使用数字物料模式；若要让订单条码单独打印，请在显示端开局时开启「实体物料模式」，这里就会出现本局订单条码页入口。'
                    : '当前没有进行中的对局；开局后开启实体物料模式，这里会显示本局订单条码页入口。';
            }
        }
    }

    /* ---------- 计费规则 ---------- */
    function resolveDifficulties(data) {
        var resolved = {};
        DIFFICULTY_CODES.forEach(function (code) {
            resolved[code] = {
                mult: DIFFICULTY_FALLBACK[code].mult,
                offset: DIFFICULTY_FALLBACK[code].offset,
                orderCount: null
            };
        });
        var list = data && Array.isArray(data.difficulties) ? data.difficulties : [];
        list.forEach(function (item) {
            if (!item || !item.code || !resolved[item.code]) return;
            var mult = Number(item.penaltyMultiplier);
            if (isFinite(mult) && mult > 0 && mult <= 10) resolved[item.code].mult = mult;
            var offset = Number(item.orderOffset);
            if (isFinite(offset) && offset >= 0 && offset <= 10) resolved[item.code].offset = Math.round(offset);
            var orderCount = Number(item.orderCount);
            if (isFinite(orderCount) && orderCount >= 1 && orderCount <= 30) resolved[item.code].orderCount = Math.round(orderCount);
        });
        return resolved;
    }

    function setRatesStatus(kind) {
        var box = el('ratesStatus');
        var text = el('ratesStatusText');
        if (box) box.setAttribute('data-state', kind);
        if (text) text.textContent = STATUS_TEXT[kind] || STATUS_TEXT.loading;
    }

    function setRatesLoading(loading) {
        state.loading = !!loading;
        var retry = el('btnRatesRetry');
        if (retry) {
            retry.disabled = state.loading;
            var label = retry.querySelector('span');
            if (label) label.textContent = state.loading ? '读取中…' : '重新读取';
        }
        var quick = el('ratesQuickGame');
        if (quick) quick.setAttribute('aria-busy', state.loading ? 'true' : 'false');
    }

    function hideRatesNotice() {
        var notice = el('ratesNotice');
        if (notice) notice.hidden = true;
    }

    function showRatesNotice(reason) {
        var notice = el('ratesNotice');
        if (!notice) return;
        var auth = reason === 'auth';
        var title = el('ratesNoticeTitle');
        var text = el('ratesNoticeText');
        var login = el('ratesLoginLink');
        notice.classList.toggle('is-error', !auth);
        if (title) title.textContent = auth ? '登录后查看当前规则' : '规则读取失败 · 已显示默认标准';
        if (text) {
            text.textContent = auth
                ? '当前显示的是系统默认标准，实际金额以管理员配置为准。登录状态可能已失效，请重新登录后刷新本页。'
                : '未能读取到计费规则服务，当前展示系统默认值，实际金额以管理员配置为准。请检查网络后点击「重新读取」。';
        }
        if (login) {
            login.hidden = !auth;
            login.setAttribute('href', '/Auth/Login?returnUrl=' + encodeURIComponent('/PackSort/Print#rates'));
        }
        notice.hidden = false;
    }

    function setText(id, value) {
        var node = el(id);
        if (node) node.textContent = value;
    }

    function renderRates(data, source, reason) {
        var settings = data && data.settings && typeof data.settings === 'object' ? data.settings : null;
        var values = {};
        RATE_KEYS.concat(PENALTY_KEYS).forEach(function (key) {
            var raw = settings ? Number(settings[key]) : NaN;
            values[key] = isFinite(raw) ? raw : DEFAULTS[key];
        });
        var ordersRaw = settings ? Number(settings.ordersPerRound) : NaN;
        var orders = clampOrders(isFinite(ordersRaw) ? ordersRaw : DEFAULT_ORDERS);
        values.ordersPerRound = orders;
        state.values = values;
        state.rated = true;

        RATE_KEYS.forEach(function (key) {
            all('[data-rate="' + key + '"]').forEach(function (node) {
                node.textContent = formatMoney(values[key]);
                flash(node);
            });
        });
        PENALTY_KEYS.forEach(function (key) {
            all('[data-rate="' + key + '"]').forEach(function (node) {
                node.textContent = formatMoney(values[key]);
                flash(node);
            });
        });
        all('[data-rate="ordersPerRound"]').forEach(function (node) {
            node.textContent = String(orders);
            flash(node);
        });

        var diffs = resolveDifficulties(data);
        DIFFICULTY_CODES.forEach(function (code) {
            all('[data-coef-mult="' + code + '"]').forEach(function (node) {
                node.textContent = formatMult(diffs[code].mult);
            });
            var tierOrders = diffs[code].orderCount != null ? diffs[code].orderCount : orders + diffs[code].offset;
            all('[data-orders-tier="' + code + '"]').forEach(function (node) {
                node.textContent = String(tierOrders);
            });
        });

        var basePenalty = values.penaltyWrongSpec;
        all('[data-coef-base]').forEach(function (node) {
            node.textContent = formatMoney(basePenalty);
        });
        all('[data-coef-out]').forEach(function (node) {
            var code = node.getAttribute('data-coef-out');
            var info = code && diffs[code] ? diffs[code] : null;
            node.textContent = formatMoney(info ? round2HalfEven(basePenalty * info.mult) : basePenalty);
        });

        var scale = el('ordersScale');
        if (scale) {
            for (var i = 0; i < scale.children.length; i++) {
                var step = scale.children[i];
                if (!step || step.tagName !== 'SPAN') continue;
                var b = step.querySelector('b');
                var value = b ? parseInt(b.textContent, 10) : (i + 4);
                if (!isFinite(value)) value = i + 4;
                step.classList.toggle('is-on', value <= orders);
                step.classList.toggle('is-current', value === orders);
            }
        }

        setText('ratesUpdatedAt', settings && formatDateTime(settings.updatedAtUtc) ? formatDateTime(settings.updatedAtUtc) : '—');
        setText('ratesUpdatedBy', settings && settings.updatedBy ? String(settings.updatedBy) : '—');

        var isAdmin = !!(data && data.isAdmin);
        var quickAdmin = el('ratesQuickAdmin');
        if (quickAdmin) quickAdmin.hidden = !isAdmin;
        var adminLink = el('ratesAdminLink');
        if (adminLink) adminLink.hidden = !isAdmin;
        var adminPlain = el('ratesAdminPlain');
        if (adminPlain) adminPlain.hidden = isAdmin;

        renderPhysicalSheet(source === 'server' ? data : null);

        if (source === 'server') {
            setRatesStatus('ok');
            hideRatesNotice();
        } else {
            setRatesStatus(reason === 'auth' ? 'warn' : 'error');
            showRatesNotice(reason === 'auth' ? 'auth' : 'error');
        }
        return values;
    }

    function loadRates() {
        if (state.loading) return Promise.resolve(state.rates);
        setRatesLoading(true);
        setRatesStatus('loading');
        hideRatesNotice();

        var finish = function (data, source, reason) {
            state.rates = source === 'server' ? data : null;
            var values = renderRates(source === 'server' ? data : null, source, reason);
            setRatesLoading(false);
            return values;
        };

        if (typeof window.fetch !== 'function') {
            return Promise.resolve(finish(null, 'default', 'error'));
        }

        return window.fetch(API_OVERVIEW, {
            method: 'GET',
            credentials: 'same-origin',
            cache: 'no-store',
            headers: { 'Accept': 'application/json, text/plain, */*' }
        }).then(function (res) {
            if (res.status === 401 || res.status === 403) return { fail: 'auth' };
            if (!res.ok) return { fail: 'error' };
            var ct = (res.headers && res.headers.get ? res.headers.get('content-type') : '') || '';
            ct = ct.toLowerCase();
            if (ct.indexOf('application/json') === -1 && ct.indexOf('+json') === -1) return { fail: 'auth' };
            return res.json().then(function (data) {
                if (!data || typeof data !== 'object' || !data.settings || typeof data.settings !== 'object') {
                    return { fail: 'error' };
                }
                return { ok: data };
            }, function () {
                return { fail: 'error' };
            });
        }).catch(function () {
            return { fail: 'error' };
        }).then(function (result) {
            if (result && result.ok) return finish(result.ok, 'server', '');
            var reason = result && result.fail === 'auth' ? 'auth' : 'error';
            return finish(null, 'default', reason);
        });
    }

    function initRates() {
        var retry = el('btnRatesRetry');
        if (retry) {
            retry.addEventListener('click', function () {
                loadRates();
            });
        }
        loadRates();
    }

    /* ---------- 启动 ---------- */
    function init() {
        initPrint();
        initNotice();
        initKits();
        initReveal();
        initNavSpy();
        initLightbox();
        initRates();
    }

    window.PackSortPrint = {
        version: '5.0',
        refreshRates: loadRates,
        setKit: activateKit,
        getKit: function () { return state.kit; },
        openLightbox: openLightbox,
        closeLightbox: closeLightbox,
        galleryKeys: galleryKeys,
        getGallery: getGallery,
        keys: { rates: RATE_KEYS.slice(), penalties: PENALTY_KEYS.slice() },
        defaults: DEFAULTS,
        round2HalfEven: round2HalfEven,
        get rates() { return state.rates; },
        get values() { return state.values; }
    };

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
