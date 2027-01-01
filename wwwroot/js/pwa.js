/* PWA 安装引导 + Service Worker 注册
 * 由 Views/Shared/_Layout.cshtml 引入，样式见 css/pwa-install.css
 */
(function () {
    'use strict';

    var standalone = false;
    try {
        standalone = (window.matchMedia && (
            window.matchMedia('(display-mode: standalone)').matches ||
            window.matchMedia('(display-mode: minimal-ui)').matches
        )) || window.navigator.standalone === true;
    } catch (e) { }

    document.documentElement.classList.toggle('ch-pwa-standalone', !!standalone);

    // 1) 注册 Service Worker（仅 HTTPS 或 localhost 生效；失败不影响网页）
    if ('serviceWorker' in navigator) {
        window.addEventListener('load', function () {
            navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(function () { });
        });
    }

    if (standalone) return;

    var deferredPrompt = null;
    var pill = document.getElementById('chPwaPill');
    var sheet = document.getElementById('chPwaSheet');
    var sheetTitle = document.getElementById('chPwaSheetTitle');
    var sheetBody = document.getElementById('chPwaSheetBody');
    if (!pill) return;

    var STORE_KEY = 'ch-pwa-install-dismissed-until';
    var ua = navigator.userAgent || '';
    var isIOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    var isAndroid = /Android/i.test(ua);
    var isWeChat = /MicroMessenger/i.test(ua);
    var isMobile = isIOS || isAndroid || /Mobile/i.test(ua);

    function isDismissed() {
        try {
            var until = parseInt(window.localStorage.getItem(STORE_KEY) || '0', 10);
            return until > Date.now();
        } catch (e) { return false; }
    }
    function dismiss(days) {
        try { window.localStorage.setItem(STORE_KEY, String(Date.now() + days * 86400000)); } catch (e) { }
        hidePill();
        hideSheet();
    }
    function showPill() {
        if (!isDismissed()) pill.hidden = false;
    }
    function hidePill() { pill.hidden = true; }
    function hideSheet() {
        if (sheet) { sheet.hidden = true; sheet.setAttribute('aria-hidden', 'true'); }
    }
    function showSheet(title, html) {
        if (!sheet || !sheetTitle || !sheetBody) return;
        sheetTitle.textContent = title;
        sheetBody.innerHTML = html;
        sheet.hidden = false;
        sheet.setAttribute('aria-hidden', 'false');
    }

    // 2) 安卓 Chrome 等支持 beforeinstallprompt 的浏览器：直接弹出系统安装框
    window.addEventListener('beforeinstallprompt', function (e) {
        e.preventDefault();
        deferredPrompt = e;
        showPill();
    });
    window.addEventListener('appinstalled', function () {
        deferredPrompt = null;
        hidePill();
        hideSheet();
    });

    // 3) 移动端没有 beforeinstallprompt 时（iOS / 微信 / 其他浏览器）仍给出安装入口，点击显示对应步骤
    if (isMobile) {
        window.setTimeout(showPill, 1800);
    }

    pill.addEventListener('click', function () {
        if (deferredPrompt) {
            var evt = deferredPrompt;
            deferredPrompt = null;
            try { evt.prompt(); } catch (e) { }
            if (evt.userChoice && evt.userChoice.then) {
                evt.userChoice.then(function (choice) {
                    if (choice && choice.outcome === 'accepted') hidePill();
                }).catch(function () { });
            }
            return;
        }
        if (isWeChat) {
            showSheet('在浏览器中打开', '微信内无法直接安装。请点右上角 <b>···</b>，选择「在浏览器打开」，再安装到手机。');
        } else if (isIOS) {
            showSheet('添加到主屏幕', '请点 Safari 底部的 <b>分享</b> 按钮，向上滑动选择「添加到主屏幕」，再点右上角「添加」。');
        } else if (isAndroid) {
            showSheet('安装到手机', '请点浏览器右上角菜单，选择「安装应用」或「添加到主屏幕」。');
        } else {
            showSheet('安装到手机', '在手机浏览器中打开本页面后，使用「安装应用」或「添加到主屏幕」。');
        }
    });

    if (sheet) {
        var closers = sheet.querySelectorAll('[data-ch-pwa-close], [data-ch-pwa-never]');
        for (var i = 0; i < closers.length; i++) {
            closers[i].addEventListener('click', function () {
                if (this.hasAttribute('data-ch-pwa-never')) dismiss(30);
                else hideSheet();
            });
        }
    }
})();
