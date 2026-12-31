/* ============================================================================
 * CHRIS HOPPER · BETWEEN PAGES / 下一幕
 * ASTRAL PASSAGE / 星门启幕
 * Real page hand-offs get a cinematic blue-hour passage: an iris opens from
 * the control you touched, a celestial seal appears, and the next scene is
 * revealed through a closing/ascending aperture once it is ready.
 * No fetch/pjax, no fake progress; reduced-motion users skip it entirely.
 * ========================================================================== */
(function () {
    "use strict";

    var root = document.documentElement;
    var curtain = document.getElementById("chRouteCurtain");
    if (!curtain) return;

    var KEY = "ch-route-arrival";
    var reduce = false;
    try { reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches; } catch (e) { /* normal */ }

    var state = { leaving: false, revealTimer: 0, failSafe: 0, revealed: false };
    var titleEl = curtain.querySelector("[data-ch-route-title]");
    var metaEl = curtain.querySelector("[data-ch-route-meta]");
    var defaultTitle = titleEl ? titleEl.textContent : "正在展开下一站";
    var defaultMeta = metaEl ? metaEl.textContent : "A NEW CHAPTER";
    var EXIT_MS = 720;
    var FADE_MS = 900;
    var ARRIVAL_BEAT = 860;

    function storeSet() {
        try { window.sessionStorage.setItem(KEY, "1"); } catch (e) { /* private mode: animate this page only */ }
    }
    function storeTake() {
        try {
            var has = window.sessionStorage.getItem(KEY) === "1";
            window.sessionStorage.removeItem(KEY);
            return has;
        } catch (e) { return false; }
    }

    function setCopy(title, meta) {
        var copy = title || defaultTitle;
        if (titleEl) {
            titleEl.textContent = "";
            Array.from(copy).forEach(function (ch, i) {
                var glyph = document.createElement("span");
                glyph.className = "ch-route__glyph";
                if (ch === "·" || ch === "•" || ch === "—") glyph.className += " ch-route__glyph--sep";
                else if (/\s/.test(ch)) glyph.className += " ch-route__glyph--space";
                glyph.style.setProperty("--i", String(i));
                glyph.textContent = ch;
                titleEl.appendChild(glyph);
            });
        }
        if (metaEl) metaEl.textContent = meta || defaultMeta;
    }

    /* The iris begins at the exact control the visitor touched. Keyboard and
       scripted hand-offs use the viewport centre so the composition stays calm. */
    function setOrigin(x, y) {
        var w = window.innerWidth || 390;
        var h = window.innerHeight || 844;
        if (!isFinite(x) || !isFinite(y) || (x === 0 && y === 0)) { x = w / 2; y = h / 2; }
        x = Math.max(0, Math.min(w, x));
        y = Math.max(0, Math.min(h, y));
        curtain.style.setProperty("--ch-route-x", x.toFixed(1) + "px");
        curtain.style.setProperty("--ch-route-y", y.toFixed(1) + "px");
    }

    function rectOrigin(el) {
        if (!el || !el.getBoundingClientRect) return null;
        var r = el.getBoundingClientRect();
        if (!r.width && !r.height) return null;
        return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    }

    function tidy() {
        window.clearTimeout(state.failSafe);
        root.classList.remove("ch-route-leaving", "ch-route-arriving");
        curtain.classList.remove("is-visible", "is-out");
        curtain.setAttribute("aria-hidden", "true");
        state.leaving = false;
        state.revealTimer = 0;
        state.revealed = false;
    }

    function leave(title, meta, origin) {
        if (reduce || state.leaving) return false;
        state.leaving = true;
        setOrigin(origin ? origin.x : NaN, origin ? origin.y : NaN);
        setCopy(title || defaultTitle, meta || "ROUTE IN MOTION");
        root.classList.add("ch-route-leaving");
        curtain.classList.add("is-visible");
        curtain.classList.remove("is-out");
        curtain.setAttribute("aria-hidden", "false");
        storeSet();
        window.clearTimeout(state.failSafe);
        /* If a response turns out to be a download or gets cancelled, never
           strand the current page behind the veil. */
        state.failSafe = window.setTimeout(function () {
            if (state.leaving && document.visibilityState !== "hidden") tidy();
        }, 12000);
        return true;
    }

    function reveal() {
        if (state.revealed || !root.classList.contains("ch-route-arriving")) return;
        state.revealed = true;
        window.clearTimeout(state.revealTimer);
        curtain.classList.add("is-visible");
        curtain.classList.remove("is-out");
        curtain.setAttribute("aria-hidden", "true");
        /* Let the inline arrival styles hand off to the normal transition. */
        void curtain.offsetWidth;
        root.classList.remove("ch-route-arriving");
        curtain.classList.add("is-out");
        window.setTimeout(function () {
            if (!root.classList.contains("ch-route-arriving")) {
                curtain.classList.remove("is-visible", "is-out");
                curtain.setAttribute("aria-hidden", "true");
                state.revealed = false;
            }
        }, FADE_MS);
    }

    function beginArrival() {
        setOrigin(window.innerWidth / 2, window.innerHeight / 2);
        curtain.classList.add("is-visible");
        curtain.classList.remove("is-out");
        curtain.setAttribute("aria-hidden", "false");
        setCopy(defaultTitle, "LOADING THE NEXT SCENE");
        var landedAt = ((window.performance && performance.now) ? performance.now() : Date.now());
        var introRunning = !!document.getElementById("chHomeIntro") && root.classList.contains("ch-intro-pending");
        /* The home overture is already an arrival animation; simply lift this
           curtain to let the handwritten mark take over. Other pages get a
           brief, deliberate beat before the quiet reveal. */
        var minShow = introRunning ? 170 : ARRIVAL_BEAT;
        var maxWait = introRunning ? 720 : 2600;
        var done = false;

        function schedule() {
            if (done) return;
            done = true;
            var wait = Math.max(0, minShow - (((window.performance && performance.now) ? performance.now() : Date.now()) - landedAt));
            state.revealTimer = window.setTimeout(reveal, wait);
        }

        if (introRunning) {
            schedule();
            return;
        }
        if (document.readyState === "complete") schedule();
        else window.addEventListener("load", schedule, { once: true });
        state.failSafe = window.setTimeout(schedule, maxWait);
    }

    /* ---- Departure: ordinary same-tab links ----------------------------- */
    function eligibleAnchor(event, a) {
        if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return false;
        if (a.hasAttribute("download")) return false;
        var target = a.getAttribute("target");
        if (target && target !== "_self") return false;
        var raw = a.getAttribute("href");
        if (!raw || raw.charAt(0) === "#" || /^\s*(javascript|mailto|tel|data):/i.test(raw)) return false;
        var url;
        try { url = new URL(a.href, window.location.href); } catch (e) { return false; }
        if (url.origin !== window.location.origin) return false;
        if (url.pathname === window.location.pathname && url.search === window.location.search) return false; // in-page anchor or query-only hash link
        return url;
    }

    function readableLabel(a) {
        var label = a.getAttribute("data-ch-route-label") || a.getAttribute("aria-label") || "";
        if (!label) {
            var clone = a.cloneNode(true);
            var quiet = clone.querySelectorAll("i,svg,.badge,.icon,[aria-hidden='true']");
            for (var q = 0; q < quiet.length; q++) quiet[q].remove();
            label = clone.textContent || "";
        }
        label = label.replace(/[\s\u00a0]+/g, " ").trim();
        if (label.length > 12) label = label.slice(0, 12) + "…";
        return label;
    }

    document.addEventListener("click", function (event) {
        if (reduce || state.leaving) return;
        var a = event.target && event.target.closest ? event.target.closest("a[href]") : null;
        if (!a) return;
        if (eligibleAnchor(event, a) === false) return;
        var px = event.clientX, py = event.clientY;
        if (!px && !py) { var hit = rectOrigin(a); if (hit) { px = hit.x; py = hit.y; } }
        if (!leave("正在前往 · " + (readableLabel(a) || "下一站"), "ROUTE IN MOTION", { x: px, y: py })) return;
        event.preventDefault();
        var href = a.href;
        window.setTimeout(function () {
            window.location.href = href;
        }, EXIT_MS);
    }, false);

    /* ---- Departure: programmatic navigation & AJAX form redirects --------- */
    /* Chromium exposes the Navigation API. Listening here also catches
       window.location.href = … after a successful async form submission. */
    try {
        if (window.navigation && typeof window.navigation.addEventListener === "function") {
            window.navigation.addEventListener("navigate", function (event) {
                if (reduce || state.leaving || event.defaultPrevented || !event.cancelable) return;
                /* A form submission is not a link-like GET. Intercepting it and
                   retrying with location.href would silently turn a login POST
                   into a GET and drop the credentials. Let native submissions
                   (and their redirects) travel untouched. */
                if (event.formData) return;
                var d = event.destination;
                if (!d || d.sameDocument || event.hashChange || event.downloadRequest) return;
                if (event.navigationType === "traverse" || event.navigationType === "reload") return;
                var url;
                try { url = new URL(d.url); } catch (e) { return; }
                if (url.origin !== window.location.origin) return;
                if (!leave("正在前往下一幕", "ROUTE IN MOTION")) return;
                event.preventDefault();
                var target = url.href;
                window.setTimeout(function () { window.location.href = target; }, EXIT_MS);
            }, false);
        }
    } catch (e) { /* browsers without Navigation API use the link handler */ }

    /* Public, tiny helper for scripted hand-offs (notification centre etc.). */
    window.CHRoute = {
        go: function (href, label, origin) {
            if (!href) return;
            if (reduce || !leave("正在前往 · " + (label || "下一站"), "ROUTE IN MOTION", origin)) {
                window.location.href = href;
                return;
            }
            window.setTimeout(function () { window.location.href = href; }, EXIT_MS);
        },
        /* For classic POST forms. Call from a submit listener after
           event.preventDefault(): the curtain paints first, then native
           form.submit() sends every field and the antiforgery token intact. */
        submit: function (form, label, meta) {
            if (!form) return;
            var origin = rectOrigin(document.activeElement && form.contains(document.activeElement) ? document.activeElement : form);
            if (reduce || state.leaving || !leave("正在前往 · " + (label || "下一站"), meta || "ROUTE IN MOTION", origin)) {
                form.submit();
                return;
            }
            window.setTimeout(function () { form.submit(); }, EXIT_MS);
        },
        get active() { return state.leaving || root.classList.contains("ch-route-arriving"); }
    };

    /* ---- Arrival: cover from first paint, lift once the page is ready ---- */
    var arrivingFromHead = root.classList.contains("ch-route-arriving");
    if (arrivingFromHead) {
        storeTake();
        beginArrival();
    } else {
        tidy();
    }

    /* Reload/back/forward may restore this document from the back-forward cache.
       Replay the same arrival beat instead of showing the untouched old page. */
    window.addEventListener("pagehide", function () {
        if (reduce) return;
        storeSet();
        window.clearTimeout(state.revealTimer);
    }, false);

    window.addEventListener("pageshow", function (event) {
        if (reduce || !event.persisted) return;
        window.clearTimeout(state.revealTimer);
        window.clearTimeout(state.failSafe);
        state.leaving = false;
        state.revealed = false;
        root.classList.remove("ch-route-leaving");
        curtain.classList.remove("is-visible", "is-out");
        if (storeTake()) {
            root.classList.add("ch-route-arriving");
            beginArrival();
        } else {
            root.classList.remove("ch-route-arriving");
            curtain.setAttribute("aria-hidden", "true");
        }
    }, false);
})();
