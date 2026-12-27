/* ============================================================================
 * CHRIS HOPPER · 落笔成章 / THE WILD STROKE
 * Homepage overture: draws the ArtierEN wordmark glyph by glyph, blooms the
 * four-point star, waits for the real page to be ready, then hands the finished
 * mark over to the header with a FLIP transition.
 * Progressive enhancement: no stylesheet/script = the normal, complete page.
 * ========================================================================== */
(function () {
    "use strict";

    var root = document.documentElement;
    var intro = document.getElementById("chHomeIntro");
    var ownsBoot = window.__chHomeIntroActive === true;
    var active = !!(intro && ownsBoot && root.classList.contains("ch-intro-pending"));
    var launched = false;
    var cleaned = false;
    var released = false;
    var timers = [];
    var heldElements = [];

    function later(fn, ms) {
        var id = window.setTimeout(fn, ms);
        timers.push(id);
        return id;
    }

    function clearTimers() {
        for (var i = 0; i < timers.length; i++) window.clearTimeout(timers[i]);
        timers = [];
    }

    function releasePage() {
        for (var i = 0; i < heldElements.length; i++) {
            try { heldElements[i].inert = false; } catch (e) { /* older engines */ }
        }
        heldElements = [];
    }

    function cleanup() {
        if (cleaned) return;
        cleaned = true;
        active = false;
        released = true;
        clearTimers();
        releasePage();
        window.removeEventListener("wheel", holdScroll);
        window.removeEventListener("touchmove", holdScroll);
        root.classList.remove("ch-intro-pending", "ch-intro-live", "ch-intro-handoff", "ch-intro-skip");
        root.removeAttribute("data-ch-intro-state");
        if (intro && intro.parentNode) intro.parentNode.removeChild(intro);
        window.__chHomeIntroActive = false;
        try {
            window.dispatchEvent(new CustomEvent("ch:intro-done", { detail: { skipped: wasSkipped } }));
        } catch (e) { /* CustomEvent is ubiquitous; never break the reveal on it */ }
    }

    var wasSkipped = false;

    function abandon() {
        if (cleaned) return;
        cleaned = true;
        active = false;
        released = true;
        clearTimers();
        releasePage();
        window.removeEventListener("wheel", holdScroll);
        window.removeEventListener("touchmove", holdScroll);
        root.classList.remove("ch-intro-pending", "ch-intro-live", "ch-intro-handoff", "ch-intro-skip");
        root.removeAttribute("data-ch-intro-state");
        if (intro && intro.parentNode) intro.parentNode.removeChild(intro);
        window.__chHomeIntroActive = false;
    }

    if (!active || window.__chIntroStarted) {
        if (window.__chIntroStarted || !intro) {
            root.classList.remove("ch-intro-pending", "ch-intro-live", "ch-intro-handoff");
            window.__chHomeIntroActive = false;
            if (intro && intro.parentNode) intro.parentNode.removeChild(intro);
        }
        return;
    }
    window.__chIntroStarted = true;

    var stage = intro.querySelector(".ch-intro__stage");
    var veil = intro.querySelector(".ch-intro__veil");
    var art = intro.querySelector(".ch-intro__art");
    var star = intro.querySelector(".ch-intro__star");
    var burst = intro.querySelector(".ch-intro__burst");
    var flow = intro.querySelector(".ch-intro__track-flow");
    var tip = intro.querySelector(".ch-intro__track-tip");
    var track = intro.querySelector(".ch-intro__track");
    var skipButton = intro.querySelector(".ch-intro__skip");
    var actualBrand = document.querySelector(".eui-header .eui-brand__logo") || document.querySelector(".eui-header .eui-brand");
    var reduce = false;
    try { reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches; } catch (e) { /* normal path */ }

    if (reduce || !stage || !veil || !art || !actualBrand || typeof stage.animate !== "function") {
        abandon();
        return;
    }

    /* ---------------------------------------------------------------
     * Lock the page at its opening frame while the ink is still moving.
     * --------------------------------------------------------------- */
    try { window.scrollTo(0, 0); } catch (e) { /* ignore */ }
    var header = document.querySelector(".eui-header");
    var main = document.querySelector(".eui-main");
    var footer = document.querySelector(".eui-footer");
    [header, main, footer].forEach(function (el) {
        if (el && "inert" in el) {
            el.inert = true;
            heldElements.push(el);
        }
    });

    try {
        root.classList.add("ch-intro-live");
        root.setAttribute("data-ch-intro-state", "inking");
    } catch (e) { /* ignore */ }

    var animations = [];
    function keep(animation) {
        if (animation) animations.push(animation);
        return animation;
    }

    /* ---------------------------------------------------------------
     * 1 · One real pen stroke after another. Each mask follows the medial
     *     axis of an ArtierEN glyph; its dash is the nib travelling along
     *     that route. The outline above simply reveals where ink has been.
     *     No rectangles, no whole-letter fades: 21 distinct gestures.
     * --------------------------------------------------------------- */
    var strokes = intro.querySelectorAll(".ch-intro__ink-stroke");
    var inkTotal = parseFloat(art.getAttribute("data-ch-ink-total")) || 3500;
    var starDelay = parseFloat(art.getAttribute("data-ch-star-delay")) || (inkTotal + 22);
    for (var n = 0; n < strokes.length; n++) {
        var stroke = strokes[n];
        var sdelay = parseFloat(stroke.getAttribute("data-ch-delay")) || 0;
        var sduration = parseFloat(stroke.getAttribute("data-ch-duration")) || 100;
        var slength = parseFloat(stroke.getAttribute("data-ch-length")) || 1;
        try { slength = stroke.getTotalLength() || slength; } catch (e) { /* keep authored length */ }
        /* A round cap at the exact dash boundary still paints a dot. Park the
           dash a few pixels past the path so future strokes stay truly blank. */
        var dashLength = slength + 4;
        stroke.style.strokeDasharray = dashLength.toFixed(2) + " " + dashLength.toFixed(2);
        stroke.style.strokeDashoffset = dashLength.toFixed(2);
        keep(stroke.animate(
            [
                { strokeDashoffset: dashLength.toFixed(2) + "px" },
                { strokeDashoffset: "0px" }
            ],
            {
                duration: sduration,
                delay: sdelay,
                easing: "cubic-bezier(.32,.035,.27,1)",
                fill: "both"
            }
        ));
    }

    /* ---------------------------------------------------------------
     * 2 · The four-point star is the final punctuation: a small spark,
     *     an overshoot, then a soft bloom.
     * --------------------------------------------------------------- */
    if (star) {
        keep(star.animate(
            [
                { opacity: 0, transform: "rotate(-72deg) scale(.16)" },
                { opacity: 1, transform: "rotate(9deg) scale(1.26)", offset: .36 },
                { opacity: 1, transform: "rotate(-3deg) scale(.93)", offset: .56 },
                { opacity: 1, transform: "rotate(1deg) scale(1.035)", offset: .76 },
                { opacity: 1, transform: "rotate(0deg) scale(1)" }
            ],
            { duration: 620, delay: starDelay, easing: "cubic-bezier(.2, .72, .2, 1)", fill: "both" }
        ));
    }
    if (burst) {
        keep(burst.animate(
            [
                { opacity: 0, transform: "scale(.2)" },
                { opacity: .92, transform: "scale(.58)", offset: .16 },
                { opacity: .42, transform: "scale(1.15)", offset: .46 },
                { opacity: 0, transform: "scale(1.9)" }
            ],
            { duration: 880, delay: starDelay + 26, easing: "cubic-bezier(.16, .68, .3, 1)", fill: "both" }
        ));
    }

    /* ---------------------------------------------------------------
     * 3 · A hairline tells the same story: ink arrives from the left,
     *     led by one bright travelling point.
     * --------------------------------------------------------------- */
    var progressDuration = inkTotal + 110;
    if (flow) {
        keep(flow.animate(
            [{ transform: "scaleX(0)" }, { transform: "scaleX(1)" }],
            { duration: progressDuration, delay: 0, easing: "cubic-bezier(.26, .08, .28, 1)", fill: "both" }
        ));
    }
    if (tip && track) {
        var travelWidth = Math.max(0, track.getBoundingClientRect().width);
        keep(tip.animate(
            [
                { transform: "translateX(0px)", opacity: 0 },
                { transform: "translateX(" + (travelWidth * .035).toFixed(2) + "px)", opacity: 1, offset: .045 },
                { transform: "translateX(" + (travelWidth * .86).toFixed(2) + "px)", opacity: 1, offset: .86 },
                { transform: "translateX(" + travelWidth.toFixed(2) + "px)", opacity: 0 }
            ],
            { duration: progressDuration, delay: 0, easing: "cubic-bezier(.26, .08, .28, 1)", fill: "both" }
        ));
    }

    later(function () {
        if (launched) return;
        intro.classList.add("is-complete");
        var cn = intro.querySelector("[data-ch-status]");
        var en = intro.querySelector("[data-ch-status-en]");
        if (cn) cn.textContent = "已落款";
        if (en) en.textContent = "SIGNATURE COMPLETE";
    }, inkTotal + 12);

    /* ---------------------------------------------------------------
     * 4 · Handoff. The finished hero mark flies into the real header,
     *     the veil opens like a curtain and the homepage's own entrance
     *     choreography resumes behind it.
     * --------------------------------------------------------------- */
    function launch(skipped) {
        if (launched || cleaned) return;
        launched = true;
        wasSkipped = !!skipped;
        clearTimers();
        root.setAttribute("data-ch-intro-state", "handoff");
        intro.classList.add("is-handoff");
        if (skipped) {
            root.classList.add("ch-intro-skip");
            intro.classList.add("is-skip");
        }

        var from = stage.getBoundingClientRect();
        var to = actualBrand.getBoundingClientRect();
        if (!to.width || !to.height || !from.width || !from.height) {
            cleanup();
            return;
        }

        var dx = to.left - from.left;
        var dy = to.top - from.top;
        var sx = to.width / from.width;
        var sy = to.height / from.height;
    var flight = skipped ? 420 : 680;
        var chrome = intro.querySelectorAll(".ch-intro__masthead, .ch-intro__whisper, .ch-intro__loader, .ch-intro__skip");

        for (var c = 0; c < chrome.length; c++) {
            var child = chrome[c];
            var fromOpacity = window.getComputedStyle(child).opacity;
            try { child.getAnimations().forEach(function (a) { a.cancel(); }); } catch (e) { /* fine */ }
            keep(child.animate(
                [{ opacity: fromOpacity }, { opacity: 0 }],
                { duration: skipped ? 190 : 330, easing: "ease-out", fill: "forwards" }
            ));
        }

        /* Reveal the real header at the start of the flight. The large mark is
           painted above it; when it lands it dissolves into its identical twin. */
        root.classList.remove("ch-intro-pending");
        root.classList.add("ch-intro-handoff");

        var transformation = "translate3d(" + dx.toFixed(3) + "px," + dy.toFixed(3) + "px,0) scale(" + sx.toFixed(6) + "," + sy.toFixed(6) + ")";
        keep(stage.animate(
            [
                { transform: "translate3d(0px,0px,0) scale(1,1)" },
                { transform: transformation }
            ],
            { duration: flight, easing: skipped ? "cubic-bezier(.4,0,.2,1)" : "cubic-bezier(.62,0,.16,1)", fill: "forwards" }
        ));
        keep(stage.animate(
            [{ opacity: 1 }, { opacity: 1, offset: .74 }, { opacity: 0 }],
            { duration: flight, easing: "cubic-bezier(.45,0,.4,1)", fill: "forwards" }
        ));
        keep(veil.animate(
            [{ opacity: 1 }, { opacity: 1, offset: skipped ? .04 : .1 }, { opacity: 0 }],
            { duration: flight + (skipped ? 30 : 160), easing: "cubic-bezier(.52,0,.26,1)", fill: "forwards" }
        ));

    later(cleanup, flight + (skipped ? 48 : 160));
    }

    function skipIntro() {
        if (launched || cleaned) return;
        launch(true);
    }

    intro.addEventListener("click", function (event) {
        event.preventDefault();
        skipIntro();
    }, false);

    if (skipButton) {
        skipButton.addEventListener("focus", function () {
            try { skipButton.scrollIntoView({ block: "nearest" }); } catch (e) { /* no scroll */ }
        }, false);
    }

    window.addEventListener("keydown", function (event) {
        if (!active || launched) return;
        var key = event.key;
        if (key === "Escape" || key === "Enter" || key === " ") {
            event.preventDefault();
            if (!event.repeat) skipIntro();
        }
    }, false);

    function holdScroll(event) {
        // The lock belongs only to the overture. Once it cleans up (or abandons),
        // ordinary wheel and touch scrolling must return to the browser.
        if (!released && (active || launched)) event.preventDefault();
    }
    window.addEventListener("wheel", holdScroll, { passive: false });
    window.addEventListener("touchmove", holdScroll, { passive: false });

    /* ---------------------------------------------------------------
     * 5 · Wait for the pen to finish AND the page to be ready. If a slow
     *     resource delays load, cap the wait so the loader never lingers.
     * --------------------------------------------------------------- */
    var MIN_DRAW_TIME = starDelay + 520;
    var MAX_GRACE = 220;
    var startedAt = (window.performance && performance.now) ? performance.now() : Date.now();
    var loaded = document.readyState === "complete";
    var deadline = startedAt + MIN_DRAW_TIME + MAX_GRACE;

    if (!loaded) {
        window.addEventListener("load", function onReady() {
            loaded = true;
            if (launched || cleaned) return;
            var elapsed = ((window.performance && performance.now) ? performance.now() : Date.now()) - startedAt;
            if (elapsed >= MIN_DRAW_TIME) launch(false);
        }, { once: true });
    }

    function pollReady() {
        if (launched || cleaned) return;
        var now = (window.performance && performance.now) ? performance.now() : Date.now();
        if (now - startedAt < MIN_DRAW_TIME) {
            later(pollReady, Math.max(30, MIN_DRAW_TIME - (now - startedAt) + 8));
            return;
        }
        if (loaded || now >= deadline) {
            launch(false);
            return;
        }
        later(pollReady, 80);
    }
    later(pollReady, Math.max(0, MIN_DRAW_TIME - (((window.performance && performance.now) ? performance.now() : Date.now()) - startedAt) + 8));

    /* Expose a small read-only status for QA/theme tooling; no control surface. */
    try {
        Object.defineProperty(window, "__chHomeIntro", {
            configurable: true,
            value: {
                get state() { return root.getAttribute("data-ch-intro-state") || "idle"; },
                get skipped() { return wasSkipped; }
            }
        });
    } catch (e) { /* ignore */ }

})();
