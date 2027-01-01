/* Chris Hopper · 双主题切换（深空 / 晨光）
 * - 用户点选后写入 localStorage("ch-theme")，下次打开、跨页面、PWA 冷启动都沿用；
 * - 没点选过时跟随系统 prefers-color-scheme（Android DayNight / iOS / 桌面皆可）；
 * - 支持 View Transitions 的浏览器用「从按钮扩散的圆形揭示」做切换动画，
 *   不支持时自动降级为颜色平滑渐变；尊重 prefers-reduced-motion。
 */
(function () {
    "use strict";

    var KEY = "ch-theme";
    var root = document.documentElement;
    var motionQuery = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;
    var lightQuery = window.matchMedia ? window.matchMedia("(prefers-color-scheme: light)") : null;
    var meta = document.querySelector('meta[name="theme-color"]');
    var iosBar = document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]');

    function normalize(value) {
        return value === "light" ? "light" : "dark";
    }

    function readStored() {
        try {
            var value = window.localStorage.getItem(KEY);
            return (value === "light" || value === "dark") ? value : null;
        } catch (e) { return null; }
    }

    function store(value) {
        try { window.localStorage.setItem(KEY, value); } catch (e) { }
    }

    function current() {
        return normalize(root.getAttribute("data-theme") || readStored() || (lightQuery && lightQuery.matches ? "light" : "dark"));
    }

    function syncChrome(theme) {
        if (meta) meta.setAttribute("content", theme === "light" ? "#f6f2ea" : "#05060f");
        if (iosBar) iosBar.setAttribute("content", theme === "light" ? "default" : "black-translucent");
        // 安卓原生壳：同步状态栏 / 导航栏 / WebView 底色
        try {
            if (window.ChApp && typeof window.ChApp.setTheme === "function") {
                window.ChApp.setTheme(theme);
            }
        } catch (e) { }
        var buttons = document.querySelectorAll("[data-theme-toggle]");
        for (var i = 0; i < buttons.length; i++) {
            var label = theme === "light" ? "切换到深色模式" : "切换到浅色模式";
            buttons[i].setAttribute("aria-label", label);
            buttons[i].setAttribute("title", label);
            buttons[i].setAttribute("aria-pressed", theme === "light" ? "true" : "false");
        }
    }

    function apply(theme) {
        theme = normalize(theme);
        root.setAttribute("data-theme", theme);
        syncChrome(theme);
    }

    function pulse(button) {
        if (!button) return;
        button.classList.remove("ch-theme-toggle-pulse");
        void button.offsetWidth;
        button.classList.add("ch-theme-toggle-pulse");
        window.setTimeout(function () { button.classList.remove("ch-theme-toggle-pulse"); }, 520);
    }

    function toggle(button, event) {
        var next = current() === "light" ? "dark" : "light";
        if (next === current()) return;
        store(next);
        pulse(button);

        var x = window.innerWidth / 2;
        var y = window.innerHeight / 2;
        if (event && typeof event.clientX === "number" && (event.clientX || event.clientY)) {
            x = event.clientX;
            y = event.clientY;
        } else if (button && button.getBoundingClientRect) {
            var rect = button.getBoundingClientRect();
            x = rect.left + rect.width / 2;
            y = rect.top + rect.height / 2;
        }

        var reduced = motionQuery && motionQuery.matches;
        if (document.startViewTransition && !reduced) {
            root.classList.add("ch-theme-vt");
            var transition;
            try {
                transition = document.startViewTransition(function () { apply(next); });
            } catch (e) {
                root.classList.remove("ch-theme-vt");
                transition = null;
            }
            if (transition) {
                var cleanup = function () { root.classList.remove("ch-theme-vt"); };
                var started = transition.ready ? transition.ready.then(function () {
                    var w = Math.max(window.innerWidth || 0, root.clientWidth || 0);
                    var h = Math.max(window.innerHeight || 0, root.clientHeight || 0);
                    var dx = Math.max(x, w - x);
                    var dy = Math.max(y, h - y);
                    var radius = Math.ceil(Math.sqrt(dx * dx + dy * dy));
                    try {
                        root.animate(
                            { clipPath: ["circle(0px at " + x + "px " + y + "px)", "circle(" + radius + "px at " + x + "px " + y + "px)"] },
                            { duration: 560, easing: "cubic-bezier(.4, 0, .2, 1)", pseudoElement: "::view-transition-new(root)", fill: "both" }
                        );
                    } catch (e2) { /* 动画失败也照常完成切换 */ }
                }) : null;
                if (started && started.catch) started.catch(function () { });
                if (transition.finished && transition.finished.then) {
                    transition.finished.then(function () { apply(next); cleanup(); }, function () { apply(next); cleanup(); });
                } else {
                    window.setTimeout(function () { apply(next); cleanup(); }, 640);
                }
                return;
            }
        }

        root.classList.add("ch-theme-fading");
        apply(next);
        window.setTimeout(function () { root.classList.remove("ch-theme-fading"); }, 580);
    }

    function bind() {
        var buttons = document.querySelectorAll("[data-theme-toggle]");
        for (var i = 0; i < buttons.length; i++) {
            (function (button) {
                if (button.getAttribute("data-theme-bound") === "1") return;
                button.setAttribute("data-theme-bound", "1");
                button.addEventListener("click", function (event) { toggle(button, event); });
            })(buttons[i]);
        }
        syncChrome(current());
    }

    // 初始同步（头部的内联脚本已经提前设置过，这里仅兜底与同步按钮标签）
    apply(current());

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", bind);
    } else {
        bind();
    }

    // 未手动选择过时，跟随系统切换
    if (lightQuery) {
        var onSystemChange = function (event) {
            if (!readStored()) apply(event.matches ? "light" : "dark");
        };
        if (lightQuery.addEventListener) lightQuery.addEventListener("change", onSystemChange);
        else if (lightQuery.addListener) lightQuery.addListener(onSystemChange);
    }

    // 多标签页同步
    window.addEventListener("storage", function (event) {
        if (event.key !== KEY) return;
        var value = event.newValue === "light" || event.newValue === "dark" ? event.newValue : null;
        if (value) {
            root.classList.add("ch-theme-fading");
            apply(value);
            window.setTimeout(function () { root.classList.remove("ch-theme-fading"); }, 580);
        }
    });
})();
