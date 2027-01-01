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

    // 注册 Service Worker（仅 HTTPS 或 localhost 生效；失败不影响网页）
    if ('serviceWorker' in navigator) {
        window.addEventListener('load', function () {
            navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(function () { });
        });
    }
})();
