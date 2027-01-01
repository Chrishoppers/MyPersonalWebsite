/* Chris hopper · Service Worker 注册 + 已安装 App 环境识别
 * 安装引导悬浮窗已移除；从 App / 主屏幕独立窗口打开时，站点会隐藏「下载安卓 App」等安装入口。
 * 样式见 css/app-shell.css
 */
(function () {
    'use strict';

    function detectAppShell() {
        try {
            if (window.matchMedia && (
                window.matchMedia('(display-mode: standalone)').matches ||
                window.matchMedia('(display-mode: minimal-ui)').matches
            )) return true;
            if (window.navigator.standalone === true) return true;
            var ua = navigator.userAgent || '';
            if (/ChrisHopperApp\//i.test(ua)) return true;              // 明确的应用标记（1.0.1+）
            if (/Android/i.test(ua) && /;\s*wv\)/i.test(ua)) return true; // 安卓 WebView（含 1.0.0 安装包）
        } catch (e) { }
        return false;
    }

    if (detectAppShell()) {
        document.documentElement.classList.add('ch-app-shell');
    }

    // 原生安卓壳内提供「检查应用更新」入口，打开原生更新界面
    function bindNativeUpdateEntry() {
        try {
            var nativeApp = window.ChApp;
            if (!nativeApp || typeof nativeApp.openUpdate !== 'function') return;
            var link = document.getElementById('chAppUpdateLink');
            if (!link) return;
            link.style.display = 'inline-flex';
            link.addEventListener('click', function (event) {
                event.preventDefault();
                try { nativeApp.openUpdate(); } catch (e) { }
            });
        } catch (e) { }
    }
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', bindNativeUpdateEntry);
    } else {
        bindNativeUpdateEntry();
    }

    // 首次访问提醒：应用自动检查更新功能上线（每位访客/每台设备只提示一次）
    function showUpdateFeatureNoticeOnce() {
        try {
            var key = 'ch-update-feature-notice-v1';
            try {
                if (window.localStorage && localStorage.getItem(key) === '1') return;
            } catch (e) { }
            if (document.body && document.body.classList.contains('eui-admin-page')) return;
            try { if (window.localStorage) localStorage.setItem(key, '1'); } catch (e) { }

            var nativeApp = window.ChApp;
            var hasNative = !!(nativeApp && typeof nativeApp.openUpdate === 'function');
            var box = document.createElement('div');
            box.className = 'ch-feature-notice';
            box.setAttribute('role', 'status');
            box.setAttribute('aria-live', 'polite');
            box.innerHTML =
                '<span class="ch-feature-notice__icon" aria-hidden="true">&#8635;</span>' +
                '<div class="ch-feature-notice__body">' +
                '  <strong class="ch-feature-notice__title">新功能 · 应用自动更新</strong>' +
                '  <p class="ch-feature-notice__text">星图安卓版现在会自动检查新版本了。在页面底部「站点」栏点「检查应用更新」，有新版本时会打开专属更新界面，由你确认后下载安装。</p>' +
                '</div>' +
                '<div class="ch-feature-notice__actions">' +
                '  <button type="button" class="ch-feature-notice__btn ch-feature-notice__dismiss">知道了</button>' +
                '  <a class="ch-feature-notice__btn ch-feature-notice__btn--primary ch-feature-notice__action" href="/Home/Download">' +
                (hasNative ? '打开更新界面' : '下载安卓版') +
                '</a>' +
                '</div>';
            document.body.appendChild(box);

            box.querySelector('.ch-feature-notice__dismiss').addEventListener('click', function () { box.remove(); });
            box.querySelector('.ch-feature-notice__action').addEventListener('click', function (event) {
                if (!hasNative) { box.remove(); return; }
                event.preventDefault();
                box.remove();
                try { nativeApp.openUpdate(); } catch (e) { }
            });
            document.addEventListener('keydown', function (event) {
                if (event.key === 'Escape' && box.parentNode) box.remove();
            });
        } catch (e) { }
    }
    function scheduleUpdateFeatureNotice() {
        window.setTimeout(showUpdateFeatureNoticeOnce, 700);
    }
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', scheduleUpdateFeatureNotice);
    } else {
        scheduleUpdateFeatureNotice();
    }

    // 注册 Service Worker（仅 HTTPS 或 localhost 生效；失败不影响网页）
    if ('serviceWorker' in navigator) {
        window.addEventListener('load', function () {
            navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(function () { });
        });
    }
})();
