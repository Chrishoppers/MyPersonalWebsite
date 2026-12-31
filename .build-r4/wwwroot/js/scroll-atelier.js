/* ============================================================================
 * CHRIS HOPPER · 星海航记 / THE VOYAGE
 * Homepage-only scroll choreography. No wheel/touch interception: the browser
 * keeps ownership of scrolling; this file only reads scrollY on animation frames
 * and feeds a few GPU-friendly CSS custom properties.
 * ========================================================================== */
(function () {
    "use strict";

    var home = document.querySelector(".eui-home-page");
    if (!home) return;

    var motionQuery = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;
    if (motionQuery && motionQuery.matches) return;

    var hero = home.querySelector(".eui-hero");
    if (!hero) return;

    var chapters = [
        { id: "worlds", num: "01", label: "漫游星图", en: "THE WORLDS" },
        { el: home.querySelector("#constellation"), num: "✦", label: "人格星图", en: "EIDOLON" },
        { id: "notes", num: "02", label: "手记星尘", en: "LATEST NOTES" },
        { id: "works", num: "03", label: "造物星港", en: "SELECTED WORKS" },
        { id: "starNote", num: "04", label: "今日星笺", en: "A NOTE FOR TODAY" },
        { el: home.querySelector(".eui-cta"), num: "05", label: "寄一封信", en: "SAY HELLO" }
    ].map(function (item) {
        var el = item.el || (item.id ? home.querySelector("#" + item.id) : null);
        if (!el) return null;
        if (item.id === "starNote") item.id = "starNote";
        else if (!el.id) el.id = "chHome" + item.num;
        item.el = el;
        item.id = el.id;
        return item;
    }).filter(Boolean);

    home.classList.add("ch-voyage-ready");

    /* ---------- Ink meter: a hairline comet following reading progress ------- */
    var meter = document.createElement("div");
    meter.className = "ch-voyage-meter";
    meter.setAttribute("aria-hidden", "true");
    var meterSpark = document.createElement("i");
    meterSpark.className = "ch-voyage-meter__spark";
    var meterStar = document.createElement("b");
    meterStar.className = "ch-voyage-meter__star";
    meter.appendChild(meterSpark);
    meter.appendChild(meterStar);
    document.body.appendChild(meter);

    /* ---------- Marginalia: a chapter index on wide screens ----------------- */
    var rail = document.createElement("nav");
    rail.className = "ch-voyage-index";
    rail.setAttribute("aria-label", "首页章节");
    var spine = document.createElement("span");
    spine.className = "ch-voyage-index__spine";
    spine.setAttribute("aria-hidden", "true");
    spine.appendChild(document.createElement("i"));
    rail.appendChild(spine);

    var railItems = chapters.map(function (chapter) {
        var link = document.createElement("a");
        link.className = "ch-voyage-index__item";
        link.href = "#" + chapter.id;
        link.setAttribute("aria-label", chapter.label + " · " + chapter.en);

        var label = document.createElement("span");
        label.className = "ch-voyage-index__label";
        var title = document.createElement("b");
        title.textContent = chapter.label;
        var small = document.createElement("small");
        small.textContent = chapter.en;
        label.appendChild(title);
        label.appendChild(small);

        var num = document.createElement("span");
        num.className = "ch-voyage-index__num";
        num.setAttribute("aria-hidden", "true");
        num.textContent = chapter.num;

        var dot = document.createElement("i");
        dot.className = "ch-voyage-index__dot";
        dot.setAttribute("aria-hidden", "true");

        link.appendChild(label);
        link.appendChild(num);
        link.appendChild(dot);
        rail.appendChild(link);
        return link;
    });
    document.body.appendChild(rail);

    var latestY = 0;
    var latestT = 0;
    var velocity = 0;
    var movingTimer = 0;
    var activeIndex = -1;
    var queued = false;

    function setVar(name, value) {
        home.style.setProperty(name, value);
    }

    function update() {
        queued = false;
        var scrollY = window.pageYOffset || document.documentElement.scrollTop || 0;
        var viewportW = document.documentElement.clientWidth || window.innerWidth;
        var viewportH = window.innerHeight || document.documentElement.clientHeight;
        var maxScroll = Math.max(1, document.documentElement.scrollHeight - viewportH);
        var progress = Math.max(0, Math.min(1, scrollY / maxScroll));
        var heroH = Math.max(1, hero.offsetHeight);
        var heroProgress = Math.max(0, Math.min(1, scrollY / (heroH * 0.92)));
        var small = window.innerWidth < 768;
        var depth = small ? 0.66 : 1;

        /* — A slow separation of layers while the hero leaves the viewport — */
        setVar("--ch-copy-y", (-heroProgress * 24 * depth).toFixed(2) + "px");
        setVar("--ch-visual-y", (heroProgress * 10 * depth).toFixed(2) + "px");
        setVar("--ch-orbit-y", (heroProgress * 34 * depth).toFixed(2) + "px");
        setVar("--ch-orbit-zoom", (1 + heroProgress * 0.045).toFixed(4));
        setVar("--ch-ring-one", (heroProgress * 24 * depth).toFixed(2) + "deg");
        setVar("--ch-ring-two", (-heroProgress * 19 * depth).toFixed(2) + "deg");
        setVar("--ch-ring-three", (heroProgress * 28 * depth).toFixed(2) + "deg");

        var starsY = heroProgress * 95 * depth;
        setVar("--ch-stars", "translate3d(0," + starsY.toFixed(2) + "px,0) scale(" + (1 + heroProgress * 0.055).toFixed(4) + ")");

        var auroraAY = heroProgress * 92 * depth;
        var auroraBY = heroProgress * 118 * depth;
        setVar("--ch-aurora-a", "translate3d(" + (-heroProgress * 62 * depth).toFixed(2) + "px," + auroraAY.toFixed(2) + "px,0) scale(" + (1 + heroProgress * 0.12).toFixed(4) + ")");
        setVar("--ch-aurora-b", "translate3d(" + (heroProgress * 56 * depth).toFixed(2) + "px," + auroraBY.toFixed(2) + "px,0) scale(" + (1 + heroProgress * 0.13).toFixed(4) + ")");

        var fade = Math.max(0, Math.min(1, (heroProgress - 0.045) * 3.7));
        setVar("--ch-cue-opacity", (1 - fade).toFixed(3));
        setVar("--ch-cue-y", (heroProgress * 24 * depth).toFixed(2) + "px");

        /* — Movement feedback. Fast scrolling gives the rail a little more light. */
        var now = window.performance && performance.now ? performance.now() : Date.now();
        if (latestT) {
            var instant = Math.abs(scrollY - latestY) / Math.max(8, now - latestT);
            velocity = velocity * 0.72 + instant * 0.28;
        }
        latestY = scrollY;
        latestT = now;
        rail.style.setProperty("--ch-speed", Math.min(1, velocity * 2.8).toFixed(3));

        /* — Top progress particle — */
        var reading = scrollY > 28;
        meter.classList.toggle("is-on", reading);
        var w = Math.max(1, meter.getBoundingClientRect().width || viewportW);
        meterSpark.style.transform = "scaleX(" + progress.toFixed(4) + ")";
        meterStar.style.transform = "translate3d(" + Math.min(w - 3, Math.max(0, w * progress)).toFixed(2) + "px,0,0)";

        /* — Which chapter is crossing the reading line? — */
        var probe = viewportH * 0.38;
        var nextActive = 0;
        for (var i = 0; i < chapters.length; i++) {
            var box = chapters[i].el.getBoundingClientRect();
            if (box.top <= probe) nextActive = i;
            if (box.top <= probe && box.bottom > probe) { nextActive = i; break; }
        }
        if (nextActive !== activeIndex) {
            activeIndex = nextActive;
            for (var j = 0; j < railItems.length; j++) {
                var on = j === activeIndex;
                railItems[j].classList.toggle("is-active", on);
                if (on) railItems[j].setAttribute("aria-current", "location");
                else railItems[j].removeAttribute("aria-current");
            }
        }

        var visibleRail = viewportW >= 1380 && scrollY > heroH * 0.24;
        rail.classList.toggle("is-visible", visibleRail);
        rail.style.setProperty("--ch-rail-progress", Math.max(0.012, progress).toFixed(4));

        /* Decay the speed glow without keeping the frame loop alive. */
        window.clearTimeout(movingTimer);
        movingTimer = window.setTimeout(function () {
            rail.style.setProperty("--ch-speed", "0");
            velocity = 0;
        }, 190);
    }

    function requestTick() {
        if (queued) return;
        queued = true;
        window.requestAnimationFrame(update);
    }

    window.addEventListener("scroll", requestTick, { passive: true });
    window.addEventListener("resize", requestTick, { passive: true });
    window.addEventListener("load", requestTick, { once: true });
    window.addEventListener("pageshow", requestTick, { once: true });
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(requestTick).catch(function () {});
    requestTick();

    /* Live preference changes: fall back to a calm, fully visible page. */
    if (motionQuery && motionQuery.addEventListener) {
        motionQuery.addEventListener("change", function (event) {
            if (!event.matches) return;
            home.classList.remove("ch-voyage-ready");
            meter.parentNode && meter.parentNode.removeChild(meter);
            rail.parentNode && rail.parentNode.removeChild(rail);
            window.removeEventListener("scroll", requestTick);
            window.removeEventListener("resize", requestTick);
        });
    }
})();
