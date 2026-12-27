/* ============================================================
   心象 EIDOLON · 报告页交互
   ============================================================ */
(function () {
    'use strict';

    var reducedMotion = false;
    try { reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { }
    var page = document.getElementById('reportPage');
    if (!page) return;
    document.body.classList.add('eidolon-js', 'eidolon-body');

    // ---------------- toast ----------------
    var toastTimer = null;
    function toast(msg, type) {
        var stack = document.getElementById('eToastStack');
        if (!stack) {
            stack = document.createElement('div');
            stack.id = 'eToastStack';
            stack.className = 'e-toast-stack';
            stack.setAttribute('aria-live', 'polite');
            document.body.appendChild(stack);
        }
        var el = document.createElement('div');
        el.className = 'e-toast e-toast--' + (type || 'info');
        el.setAttribute('role', type === 'error' ? 'alert' : 'status');
        var icon = document.createElement('span'); icon.className = 'e-toast__icon'; icon.textContent = type === 'error' ? '✕' : '✦';
        var text = document.createElement('span'); text.textContent = msg;
        el.appendChild(icon); el.appendChild(text); stack.appendChild(el);
        setTimeout(function () { el.classList.add('is-out'); setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 320); }, 3400);
    }

    // ---------------- starfield ----------------
    function initStars() {
        var canvas = document.getElementById('reportStars');
        if (!canvas || !canvas.getContext) return;
        var ctx = canvas.getContext('2d');
        if (!ctx) return;
        var stars = [], w = 0, h = 0, dpr = 1, t = 0, last = 0, raf = null;
        function build() {
            dpr = Math.min(window.devicePixelRatio || 1, 2);
            w = window.innerWidth; h = window.innerHeight;
            canvas.width = Math.floor(w * dpr); canvas.height = Math.floor(h * dpr);
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            var count = Math.max(32, Math.min(110, Math.round((w * h) / 16000)));
            stars = [];
            for (var i = 0; i < count; i++) {
                var tone = Math.random();
                stars.push({ x: Math.random() * w, y: Math.random() * h, r: 0.35 + Math.random() * 1.1, a: 0.14 + Math.random() * 0.48, sp: 0.25 + Math.random() * 1.1, ph: Math.random() * Math.PI * 2, c: tone > 0.86 ? '242,207,141' : (tone > 0.7 ? '176,163,255' : '240,242,255') });
            }
            draw(t);
        }
        function draw(now) {
            ctx.clearRect(0, 0, w, h);
            for (var i = 0; i < stars.length; i++) {
                var s = stars[i];
                var a = reducedMotion ? s.a : s.a * (0.55 + 0.45 * Math.sin(now * 0.001 * s.sp + s.ph));
                ctx.beginPath(); ctx.fillStyle = 'rgba(' + s.c + ',' + a.toFixed(3) + ')'; ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2); ctx.fill();
                if (s.r > 1.05) { ctx.beginPath(); ctx.fillStyle = 'rgba(' + s.c + ',' + (a * 0.12).toFixed(3) + ')'; ctx.arc(s.x, s.y, s.r * 3, 0, Math.PI * 2); ctx.fill(); }
            }
        }
        function loop(now) {
            if (reducedMotion) return;
            if (now - last > 34) { t = now; last = now; draw(now); }
            raf = requestAnimationFrame(loop);
        }
        build();
        if (!reducedMotion) raf = requestAnimationFrame(loop);
        var timer = null;
        window.addEventListener('resize', function () { clearTimeout(timer); timer = setTimeout(build, 160); });
        document.addEventListener('visibilitychange', function () {
            if (document.hidden) { if (raf) { cancelAnimationFrame(raf); raf = null; } }
            else if (!reducedMotion && !raf) { last = 0; raf = requestAnimationFrame(loop); }
        });
    }

    // ---------------- bars & ring ----------------
    var barEls = Array.prototype.slice.call(page.querySelectorAll('[data-width]'));
    function fillBars(scope) {
        (scope || barEls).forEach(function (el) {
            var w = Number(el.getAttribute('data-width')) || 0;
            el.style.width = Math.max(0, Math.min(100, w)) + '%';
        });
    }

    var ring = document.getElementById('validityRing');
    var ringCirc = ring ? Number(ring.getAttribute('data-circ') || 0) : 0;
    var ringScore = ring ? Number(ring.getAttribute('data-score') || 0) : 0;
    var ringTarget = ringCirc * (1 - Math.max(0, Math.min(100, ringScore)) / 100);
    function initRing() {
        if (!ring || !ringCirc) return;
        ring.style.transition = 'none';
        ring.setAttribute('stroke-dashoffset', ringCirc.toFixed(2));
        // force style flush
        void ring.getBoundingClientRect();
        ring.style.transition = '';
    }
    function fillRing(instant) {
        if (!ring) return;
        if (instant || reducedMotion) {
            ring.style.transition = 'none';
            ring.setAttribute('stroke-dashoffset', ringTarget.toFixed(2));
        } else {
            ring.style.transition = '';
            ring.setAttribute('stroke-dashoffset', ringTarget.toFixed(2));
        }
    }

    initStars();
    initRing();

    if (reducedMotion || !('IntersectionObserver' in window)) {
        fillBars(); fillRing(true);
    } else {
        // 首屏元素立即动画
        requestAnimationFrame(function () {
            barEls.forEach(function (el) {
                var r = el.getBoundingClientRect();
                if (r.top < window.innerHeight * 1.05) el.style.width = (Number(el.getAttribute('data-width')) || 0) + '%';
            });
            var vr = ring ? ring.closest('.report-validity') : null;
            if (!vr || vr.getBoundingClientRect().top < window.innerHeight) fillRing(false);
        });

        var barObserver = new IntersectionObserver(function (entries) {
            entries.forEach(function (entry) {
                if (!entry.isIntersecting) return;
                var el = entry.target;
                el.style.width = (Number(el.getAttribute('data-width')) || 0) + '%';
                barObserver.unobserve(el);
            });
        }, { threshold: 0.15, rootMargin: '0px 0px -20px 0px' });
        barEls.forEach(function (el) { barObserver.observe(el); });

        var validityBox = ring ? ring.closest('.report-validity') : null;
        if (validityBox) {
            var ringObserver = new IntersectionObserver(function (entries) {
                entries.forEach(function (entry) {
                    if (entry.isIntersecting) { fillRing(false); ringObserver.disconnect(); }
                });
            }, { threshold: 0.28 });
            ringObserver.observe(validityBox);
        }
    }

    window.addEventListener('beforeprint', function () {
        fillBars();
        fillRing(true);
    });

    // ---------------- copy / print ----------------
    function copyText(text) {
        if (navigator.clipboard && window.isSecureContext) {
            return navigator.clipboard.writeText(text);
        }
        return new Promise(function (resolve, reject) {
            try {
                var ta = document.createElement('textarea');
                ta.value = text;
                ta.style.position = 'fixed';
                ta.style.left = '-9999px';
                ta.style.top = '0';
                document.body.appendChild(ta);
                ta.focus(); ta.select();
                var ok = document.execCommand('copy');
                document.body.removeChild(ta);
                ok ? resolve() : reject(new Error('copy failed'));
            } catch (e) { reject(e); }
        });
    }

    Array.prototype.forEach.call(page.querySelectorAll('[data-share]'), function (btn) {
        btn.addEventListener('click', function () {
            var text = btn.getAttribute('data-share') || '';
            // 分享文案只包含头衔、类型与入口，不包含分数、报告链接或任何答案。
            copyText(text).then(function () {
                toast('分享文案已复制 · 只包含头衔与类型，不含分数与报告内容', 'success');
            }).catch(function () {
                toast('浏览器未允许自动复制，请手动选择文案复制', 'error');
            });
        });
    });

    ['reportPrintBtn', 'reportPrintBtnBottom'].forEach(function (id) {
        var b = document.getElementById(id);
        if (b) b.addEventListener('click', function () { window.print(); });
    });

    // smooth-ish reveal for sections using CSS only; nothing else needed.
})();
