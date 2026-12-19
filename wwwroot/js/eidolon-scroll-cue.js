/* ============================================================
   心象 EIDOLON · 向下滑动引导
   在长页面顶部显示一枚固定提示；向下滚动后自动让位。
   不改动任何业务数据，也不参与计分/答题。
   ============================================================ */
(function () {
    'use strict';

    var PAGES = [
        { sel: '#reportPage', label: '向下滑动，阅读完整报告', sub: 'SCROLL TO READ' },
        { sel: '.mbti-legal', label: '向下滑动，阅读全文', sub: 'SCROLL TO READ' },
        { sel: '#terminatedPage', label: '向下滑动，查看完整说明', sub: 'SCROLL FOR DETAILS' },
        { sel: '#eidolonSpectrum', label: '向下滑动，查看更多', sub: 'SCROLL TO EXPLORE' },
        { sel: '#eidolonMe', label: '向下滑动，查看更多', sub: 'SCROLL TO EXPLORE' },
        { sel: '#eidolonLanding', label: '向下滑动，探索更多', sub: 'SCROLL TO DISCOVER' },
        { sel: '#eidolonHome', label: '向下滑动，探索更多', sub: 'SCROLL TO DISCOVER' }
    ];
    var SHOW_BELOW_Y = 140;
    var MIN_SCROLLABLE = 180;

    function boot() {
        // 只在一类可滚动的主要内容页出现；答题页/管理后台不打扰。
        if (document.querySelector('.test-shell') || document.querySelector('.mbti-admin')) return;
        var page = null;
        for (var i = 0; i < PAGES.length; i++) {
            if (document.querySelector(PAGES[i].sel)) { page = PAGES[i]; break; }
        }
        if (!page) return;
        if (document.querySelector('.e-scroll-cue')) return;

        document.documentElement.classList.add('e-has-scroll-cue');

        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'e-scroll-cue';
        btn.setAttribute('data-scroll-cue', '');
        btn.setAttribute('aria-label', page.label + '，点击向下滚动');
        btn.innerHTML =
            '<span class="e-scroll-cue__mouse" aria-hidden="true"></span>' +
            '<span class="e-scroll-cue__copy"><b>' + page.label + '</b><small>' + page.sub + '</small></span>' +
            '<span class="e-scroll-cue__chev" aria-hidden="true"></span>';
        document.body.appendChild(btn);

        var lastVisible = null;
        var ticking = false;

        function scrollable() {
            var doc = document.documentElement;
            var height = Math.max(doc.scrollHeight, document.body ? document.body.scrollHeight : 0);
            return height > window.innerHeight + MIN_SCROLLABLE;
        }

        function isBlocked() {
            // 落地页的开始弹窗打开时，引导退场（点击 backdrop 关闭后由 scroll/timer 恢复）。
            return !!document.querySelector('.e-modal.is-open');
        }

        function update() {
            var y = window.pageYOffset || document.documentElement.scrollTop || 0;
            var show = scrollable() && y < SHOW_BELOW_Y && !isBlocked();
            if (show !== lastVisible) {
                btn.classList.toggle('is-visible', show);
                lastVisible = show;
            }
        }

        btn.addEventListener('click', function () {
            var reduce = false;
            try { reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { }
            var maxY = Math.max(0, Math.max(document.documentElement.scrollHeight, document.body.scrollHeight) - window.innerHeight);
            var target = Math.min(maxY, (window.pageYOffset || document.documentElement.scrollTop || 0) + Math.round(window.innerHeight * 0.82));
            try {
                window.scrollTo({ top: target, behavior: reduce ? 'auto' : 'smooth' });
            } catch (e) {
                window.scrollTo(0, target);
            }
        });

        window.addEventListener('scroll', function () {
            if (ticking) return;
            ticking = true;
            (window.requestAnimationFrame || function (fn) { return setTimeout(fn, 16); })(function () {
                ticking = false;
                update();
            });
        }, { passive: true });
        window.addEventListener('resize', update);
        window.addEventListener('load', update);

        // 弹窗关闭后可能没有触发 scroll，补一次轻量检查。
        document.addEventListener('click', function () { setTimeout(update, 80); }, true);
        document.addEventListener('keydown', function (ev) {
            if (ev.key === 'Escape') setTimeout(update, 80);
        });

        update();
        setTimeout(update, 700);
        setTimeout(update, 1600);
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
    else boot();
})();
