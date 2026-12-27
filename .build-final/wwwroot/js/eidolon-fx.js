/* ============================================================
 * EIDOLON · Aether FX
 * 高级氛围与交互动效层：星轨粒子、极光、星尘光标、滚动流光、
 * 3D 倾斜 / 高光追踪、入场揭示与数字滚动。
 * 纯渐进增强：脚本失败时不影响任何功能。
 * ============================================================ */
(function () {
    "use strict";
    if (window.__eidolonFXLoaded) return;
    window.__eidolonFXLoaded = true;

    var reduce = false;
    var fine = false;
    try { reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches; } catch (e) { /* ignore */ }
    try { fine = window.matchMedia("(hover: hover) and (pointer: fine)").matches; } catch (e) { /* ignore */ }

    var page = document.querySelector(".eidolon-page");
    var home = document.querySelector(".eidolon-home");
    var testShell = document.querySelector(".test-shell");
    var admin = document.querySelector(".mbti-admin");
    var legal = document.querySelector(".mbti-legal");
    if (!page && !home && !testShell && !admin && !legal) return;

    var body = document.body;
    var doc = document;
    body.classList.add("fx-on");
    var playful = !admin && !legal;

    function make(tag, cls) {
        var el = doc.createElement(tag);
        if (cls) el.className = cls;
        return el;
    }
    function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
    function on(el, evt, fn, opts) { try { el.addEventListener(evt, fn, opts || false); } catch (e) { /* ignore */ } }

    /* ---------------------------------------------------------
     * 0. 静态氛围：film grain / top progress / entry veil
     * --------------------------------------------------------- */
    var grain = make("div", "fx-grain");
    grain.setAttribute("aria-hidden", "true");
    body.appendChild(grain);

    var progress = make("div", "fx-progress");
    progress.setAttribute("aria-hidden", "true");
    var progressFill = make("i");
    progress.appendChild(progressFill);
    body.appendChild(progress);

    function updateProgress() {
        var rootEl = doc.documentElement;
        var max = rootEl.scrollHeight - window.innerHeight;
        var ratio = max > 0 ? clamp(window.scrollY / max, 0, 1) : 0;
        progressFill.style.transform = "scaleX(" + ratio.toFixed(4) + ")";
    }
    on(window, "scroll", updateProgress, { passive: true });
    on(window, "resize", updateProgress, { passive: true });
    updateProgress();

    function showVeil() {
        var veil = make("div", "fx-veil");
        veil.setAttribute("aria-hidden", "true");
        veil.innerHTML = "<span>✦</span>";
        body.appendChild(veil);
        var removed = false;
        function remove() { if (removed) return; removed = true; if (veil.parentNode) veil.parentNode.removeChild(veil); }
        on(veil, "animationend", function (e) { if (e.target === veil) remove(); });
        window.setTimeout(remove, 1500);
    }
    if (!reduce && !admin && !window.__chHomeIntroActive) showVeil();

    /* ---------------------------------------------------------
     * 1. 极光帷幕
     * --------------------------------------------------------- */
    function buildAurora() {
        var a = make("div", "fx-aurora");
        a.setAttribute("aria-hidden", "true");
        a.innerHTML = "<i></i><i></i><i></i><i></i>";
        return a;
    }

    if (page) page.appendChild(buildAurora());
    if (home) home.appendChild(buildAurora());
    if (testShell) testShell.insertBefore(buildAurora(), testShell.firstChild);
    if (legal) legal.appendChild(buildAurora());
    if (admin) {
        var bgHost = admin.querySelector(".mbta-bg");
        if (bgHost) bgHost.appendChild(buildAurora());
    }

    /* ---------------------------------------------------------
     * 2. 星轨粒子 +  constellation lines (canvas)
     * --------------------------------------------------------- */
    function mountConstellation(host, fixed, density) {
        if (!host || reduce) return;
        var canvas = make("canvas", "fx-constellation");
        canvas.setAttribute("aria-hidden", "true");
        host.appendChild(canvas);
        var ctx = canvas.getContext("2d");
        if (!ctx) { canvas.remove(); return; }

        var w = 1, h = 1, dpr = 1;
        var particles = [];
        var pointer = { x: -9999, y: -9999, active: false };
        var raf = 0, lastFrame = 0, startTime = performance.now();
        var palette = [
            [243, 211, 152],
            [171, 156, 255],
            [140, 232, 238],
            [246, 241, 232]
        ];

        function measure() {
            if (fixed) {
                w = Math.max(1, window.innerWidth);
                h = Math.max(1, window.innerHeight);
            } else {
                var r = host.getBoundingClientRect();
                w = Math.max(1, r.width);
                h = Math.max(1, r.height);
            }
            dpr = Math.min(window.devicePixelRatio || 1, 2);
            canvas.width = Math.round(w * dpr);
            canvas.height = Math.round(h * dpr);
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            buildParticles();
        }

        function buildParticles() {
            var area = w * h;
            var count = Math.round(clamp(area / 17000, 24, 66) * (density || 1));
            if (!fine) count = Math.round(count * 0.62);
            particles = [];
            for (var i = 0; i < count; i++) {
                var c = palette[i % palette.length];
                particles.push({
                    x: Math.random() * w,
                    y: Math.random() * h,
                    vx: (Math.random() - 0.5) * 0.2,
                    vy: (Math.random() - 0.5) * 0.2,
                    r: 0.6 + Math.random() * 1.6,
                    a: 0.22 + Math.random() * 0.48,
                    phase: Math.random() * Math.PI * 2,
                    twinkle: 0.35 + Math.random() * 1.1,
                    wobble: 0.25 + Math.random() * 0.7,
                    color: c
                });
            }
        }

        function mapPointer(e) {
            if (!pointer.enabled) return;
            if (fixed) {
                pointer.x = e.clientX;
                pointer.y = e.clientY;
                pointer.active = true;
            } else {
                var r = host.getBoundingClientRect();
                var x = e.clientX - r.left;
                var y = e.clientY - r.top;
                pointer.active = x >= -40 && y >= -40 && x <= r.width + 40 && y <= r.height + 40;
                pointer.x = x;
                pointer.y = y;
            }
        }
        pointer.enabled = fine;
        if (fine) {
            on(window, "pointermove", mapPointer, { passive: true });
            on(document, "pointerleave", function () { pointer.active = false; });
            on(window, "blur", function () { pointer.active = false; });
        }

        function draw(ts) {
            raf = window.requestAnimationFrame(draw);
            if (doc.hidden) return;
            if (ts - lastFrame < 30) return;
            lastFrame = ts;
            var t = (ts - startTime) / 1000;
            ctx.clearRect(0, 0, w, h);

            var i, j, p, q;
            // gentle drift + twinkle
            for (i = 0; i < particles.length; i++) {
                p = particles[i];
                p.x += p.vx + Math.sin(t * p.wobble + p.phase) * 0.055;
                p.y += p.vy + Math.cos(t * p.wobble * 0.8 + p.phase) * 0.04;
                if (p.x < -20) p.x = w + 20;
                if (p.x > w + 20) p.x = -20;
                if (p.y < -20) p.y = h + 20;
                if (p.y > h + 20) p.y = -20;
                p.alpha = p.a * (0.55 + 0.45 * Math.sin(t * p.twinkle + p.phase));
                if (pointer.active) {
                    var pdx = pointer.x - p.x;
                    var pdy = pointer.y - p.y;
                    var pd = Math.sqrt(pdx * pdx + pdy * pdy);
                    if (pd < 170 && pd > 1) {
                        p.x += (pdx / pd) * 0.22;
                        p.y += (pdy / pd) * 0.22;
                    }
                }
            }

            // constellation lines
            ctx.lineWidth = 0.65;
            var maxDist = w < 600 ? 92 : 118;
            for (i = 0; i < particles.length; i++) {
                p = particles[i];
                for (j = i + 1; j < particles.length; j++) {
                    q = particles[j];
                    var dx = p.x - q.x;
                    var dy = p.y - q.y;
                    var d2 = dx * dx + dy * dy;
                    if (d2 > maxDist * maxDist) continue;
                    var d = Math.sqrt(d2);
                    var lineA = (1 - d / maxDist) * 0.14 * Math.min(1, p.alpha * 1.5) * Math.min(1, q.alpha * 1.5);
                    if (lineA < 0.008) continue;
                    var gold = p.color[0] === 243 || q.color[0] === 243;
                    ctx.strokeStyle = gold
                        ? "rgba(243,211,152," + lineA.toFixed(3) + ")"
                        : "rgba(166,160,255," + lineA.toFixed(3) + ")";
                    ctx.beginPath();
                    ctx.moveTo(p.x, p.y);
                    ctx.lineTo(q.x, q.y);
                    ctx.stroke();
                }
            }

            // link to pointer
            if (pointer.active) {
                for (i = 0; i < particles.length; i++) {
                    p = particles[i];
                    var ddx = pointer.x - p.x;
                    var ddy = pointer.y - p.y;
                    var dd = Math.sqrt(ddx * ddx + ddy * ddy);
                    if (dd < 190) {
                        var pa = (1 - dd / 190) * 0.3;
                        if (pa > 0.01) {
                            ctx.strokeStyle = "rgba(243,211,152," + pa.toFixed(3) + ")";
                            ctx.lineWidth = 0.7;
                            ctx.beginPath();
                            ctx.moveTo(p.x, p.y);
                            ctx.lineTo(pointer.x, pointer.y);
                            ctx.stroke();
                        }
                        p.x += (ddx / Math.max(1, dd)) * 0.18;
                        p.y += (ddy / Math.max(1, dd)) * 0.18;
                    }
                }
                var pg = ctx.createRadialGradient(pointer.x, pointer.y, 0, pointer.x, pointer.y, 34);
                pg.addColorStop(0, "rgba(243,211,152,0.16)");
                pg.addColorStop(0.45, "rgba(171,156,255,0.07)");
                pg.addColorStop(1, "rgba(243,211,152,0)");
                ctx.fillStyle = pg;
                ctx.beginPath();
                ctx.arc(pointer.x, pointer.y, 34, 0, Math.PI * 2);
                ctx.fill();
            }

            // glowing dust
            for (i = 0; i < particles.length; i++) {
                p = particles[i];
                var rgb = p.color[0] + "," + p.color[1] + "," + p.color[2];
                ctx.fillStyle = "rgba(" + rgb + "," + p.alpha.toFixed(3) + ")";
                ctx.beginPath();
                ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
                ctx.fill();
                if (p.r > 1.25 && p.alpha > 0.35) {
                    ctx.fillStyle = "rgba(" + rgb + "," + (p.alpha * 0.13).toFixed(3) + ")";
                    ctx.beginPath();
                    ctx.arc(p.x, p.y, p.r * 4.4, 0, Math.PI * 2);
                    ctx.fill();
                }
            }

            // occasional shooting star
            var cycle = 13 + (density || 1) * 2;
            var local = t % cycle;
            if (local < 0.9) {
                var k = local / 0.9;
                var sx = w * 0.18 + k * w * 0.55;
                var sy = h * (0.12 + (density || 1) * 0.02) + k * h * 0.28;
                var grad = ctx.createLinearGradient(sx - 90, sy - 42, sx, sy);
                grad.addColorStop(0, "rgba(243,211,152,0)");
                grad.addColorStop(1, "rgba(255,244,215," + (0.6 * Math.sin(k * Math.PI)).toFixed(3) + ")");
                ctx.strokeStyle = grad;
                ctx.lineWidth = 1.1;
                ctx.beginPath();
                ctx.moveTo(sx - 90, sy - 42);
                ctx.lineTo(sx, sy);
                ctx.stroke();
            }
        }

        measure();
        on(window, "resize", measure, { passive: true });
        if (window.ResizeObserver && !fixed) {
            try { new ResizeObserver(measure).observe(host); } catch (e) { /* ignore */ }
        }
        raf = window.requestAnimationFrame(draw);
    }

    if (page) {
        if (page.id === "reportPage") {
            var reportHero = page.querySelector(".report-hero");
            if (reportHero) mountConstellation(reportHero, false, 0.9);
        } else {
            mountConstellation(page, true, 0.95);
        }
    }
    if (home) mountConstellation(home, false, 1);
    // 答题页已有独立的 testStars 星空画布；这里不再叠第二层全屏粒子，
    // 把帧时间留给题目切换、计时与输入反馈。
    if (admin) mountConstellation(admin, true, 0.85);

    /* ---------------------------------------------------------
     * 3. 星尘光标 + 点击星屑
     * --------------------------------------------------------- */
    function initCursor() {
        if (!fine || reduce) return;
        var glow = make("div", "fx-cursor-glow");
        var dot = make("div", "fx-cursor-dot");
        glow.setAttribute("aria-hidden", "true");
        dot.setAttribute("aria-hidden", "true");
        body.appendChild(glow);
        body.appendChild(dot);
        var tx = window.innerWidth / 2, ty = window.innerHeight / 2;
        var gx = tx, gy = ty;
        var seen = false;
        var interactiveSel = "a,button,.e-mode-card,.e-title-card,.e-wall-card,.test-option,.report-dim,.report-system,.report-listcard,.report-chapter,.mbta-tab,.mbta-kpi,.e-filter-btn,.e-try-btn,.e-me-title-item,.e-faq summary,[role='button']";

        on(document, "pointermove", function (e) {
            if (e.pointerType === "touch") return;
            tx = e.clientX; ty = e.clientY;
            if (!seen) {
                seen = true;
                gx = tx; gy = ty;
                glow.classList.add("is-on");
                dot.classList.add("is-on");
            }
        }, { passive: true });
        on(document, "pointerdown", function () { dot.classList.add("is-down"); }, { passive: true });
        on(document, "pointerup", function () { dot.classList.remove("is-down"); }, { passive: true });
        on(document, "pointerover", function (e) {
            var t = e.target && e.target.closest ? e.target.closest(interactiveSel) : null;
            dot.classList.toggle("is-hover", !!t);
        }, { passive: true });
        on(document, "mouseleave", function () {
            glow.classList.remove("is-on");
            dot.classList.remove("is-on");
            dot.classList.remove("is-hover");
        });
        on(window, "blur", function () {
            glow.classList.remove("is-on");
            dot.classList.remove("is-on");
        });

        function loop() {
            window.requestAnimationFrame(loop);
            if (doc.hidden) return;
            gx += (tx - gx) * 0.105;
            gy += (ty - gy) * 0.105;
            glow.style.transform = "translate3d(" + gx.toFixed(1) + "px," + gy.toFixed(1) + "px,0)";
            dot.style.transform = "translate3d(" + tx.toFixed(1) + "px," + ty.toFixed(1) + "px,0)";
        }
        window.requestAnimationFrame(loop);
    }

    function initSparks() {
        if (!fine || reduce || !playful) return;
        var colors = ["#f3d398", "#ab9cff", "#8ce8ee", "#fff5d8"];
        on(document, "pointerdown", function (e) {
            if (e.button !== 0) return;
            if (e.target && e.target.closest && e.target.closest("input,textarea,select,[contenteditable]")) return;
            var n = 7 + Math.floor(Math.random() * 4);
            for (var i = 0; i < n; i++) {
                var s = make("span", "fx-spark");
                s.setAttribute("aria-hidden", "true");
                var ang = (Math.PI * 2 * i) / n + Math.random() * 0.7;
                var dist = 20 + Math.random() * 46;
                s.style.left = e.clientX + "px";
                s.style.top = e.clientY + "px";
                s.style.setProperty("--fx-dx", (Math.cos(ang) * dist).toFixed(1) + "px");
                s.style.setProperty("--fx-dy", (Math.sin(ang) * dist).toFixed(1) + "px");
                s.style.setProperty("--fx-size", (2 + Math.random() * 3).toFixed(1) + "px");
                s.style.setProperty("--fx-color", colors[i % colors.length]);
                s.style.animationDelay = (Math.random() * 60).toFixed(0) + "ms";
                body.appendChild(s);
                (function (node) { window.setTimeout(function () { if (node.parentNode) node.parentNode.removeChild(node); }, 950); })(s);
            }
        }, { passive: true });

        // click ripple inside test options
        on(document, "pointerdown", function (e) {
            var opt = e.target && e.target.closest ? e.target.closest(".test-option") : null;
            if (!opt) return;
            var r = opt.getBoundingClientRect();
            var rip = make("span", "fx-ripple");
            rip.setAttribute("aria-hidden", "true");
            rip.style.setProperty("--rx", (e.clientX - r.left).toFixed(0) + "px");
            rip.style.setProperty("--ry", (e.clientY - r.top).toFixed(0) + "px");
            var active = opt.querySelector(".test-option__key");
            var col = "#f3d398";
            if (active) {
                var cs = getComputedStyle(active).color;
                if (cs && cs.indexOf("rgb") === 0) col = cs.replace("rgb(", "rgba(").replace(")", ", 0.24)");
            }
            rip.style.setProperty("--tone", col);
            opt.appendChild(rip);
            window.setTimeout(function () { if (rip.parentNode) rip.parentNode.removeChild(rip); }, 850);
        }, true);
    }

    // 答题过程保持专注与流畅：不挂载鼠标追踪光斑、点击星屑、选项水波纹。
    // 交卷后进入报告页（新页面）会重新初始化 FX，鼠标光效与星图自然恢复。
    if (!testShell) {
        initCursor();
        initSparks();
    }

    /* ---------------------------------------------------------
     * 3b. 首屏景深视差（鼠标移动时的轻微漂移）
     * --------------------------------------------------------- */
    function initParallax() {
        if (!fine || reduce) return;
        var hosts = [];
        var hero = doc.querySelector(".eidolon-hero");
        var homeHost = doc.querySelector("#eidolonHome");
        if (hero) hosts.push(hero);
        if (homeHost) hosts.push(homeHost);
        if (!hosts.length) return;
        var raf = 0, pending = null;
        function clearOthers(keep) {
            if (!keep) pending = null;
            hosts.forEach(function (h) {
                if (h === keep) return;
                h.style.setProperty("--fx-px", "0");
                h.style.setProperty("--fx-py", "0");
            });
        }
        function apply() {
            raf = 0;
            if (!pending) return;
            pending.h.style.setProperty("--fx-px", pending.px.toFixed(3));
            pending.h.style.setProperty("--fx-py", pending.py.toFixed(3));
        }
        on(window, "pointermove", function (e) {
            if (e.pointerType === "touch") return;
            var found = null;
            for (var i = 0; i < hosts.length; i++) {
                var r = hosts[i].getBoundingClientRect();
                if (e.clientY >= r.top && e.clientY <= r.bottom) { found = hosts[i]; break; }
            }
            if (!found) { clearOthers(null); return; }
            clearOthers(found);
            var rr = found.getBoundingClientRect();
            var px = clamp((e.clientX - rr.left) / Math.max(1, rr.width), 0, 1) - 0.5;
            var py = clamp((e.clientY - rr.top) / Math.max(1, rr.height), 0, 1) - 0.5;
            pending = { h: found, px: px, py: py };
            if (!raf) raf = window.requestAnimationFrame(apply);
        }, { passive: true });
        on(document, "mouseleave", function () { clearOthers(null); });
    }

    initParallax();

    /* ---------------------------------------------------------
     * 4. 3D tilt + cursor glare + spotlight
     * --------------------------------------------------------- */
    var IO = ("IntersectionObserver" in window) ? window.IntersectionObserver : null;
    var revealIO = null;
    if (IO) {
        revealIO = new IO(function (entries) {
            entries.forEach(function (entry) {
                if (entry.isIntersecting) {
                    entry.target.classList.add("is-in");
                    revealIO.unobserve(entry.target);
                }
            });
        }, { threshold: 0.07, rootMargin: "0px 0px -5% 0px" });
    }

    function bindTilt(el, strength) {
        if (el.hasAttribute("data-fx-tilt")) return;
        if (el.offsetWidth === 0 && el.offsetHeight === 0) return;
        el.setAttribute("data-fx-tilt", "1");
        el.classList.add("fx-tilt");
        var glare = make("span", "fx-glare");
        glare.setAttribute("aria-hidden", "true");
        el.appendChild(glare);
        var raf = 0, rx = 0, ry = 0, mx = 50, my = 50;
        function apply() {
            raf = 0;
            el.style.transform = "perspective(1000px) rotateX(" + rx.toFixed(2) + "deg) rotateY(" + ry.toFixed(2) + "deg) translateY(-5px) scale(1.012)";
            el.style.setProperty("--fx-mx", mx.toFixed(1) + "%");
            el.style.setProperty("--fx-my", my.toFixed(1) + "%");
        }
        on(el, "pointerenter", function (e) {
            if (e.pointerType === "touch") return;
            el.classList.add("is-tilting", "is-glaring");
        });
        on(el, "pointermove", function (e) {
            if (e.pointerType === "touch") return;
            var r = el.getBoundingClientRect();
            if (r.width < 2 || r.height < 2) return;
            var px = clamp((e.clientX - r.left) / r.width, 0, 1);
            var py = clamp((e.clientY - r.top) / r.height, 0, 1);
            ry = (px - 0.5) * strength * 2;
            rx = -(py - 0.5) * strength * 2;
            mx = px * 100; my = py * 100;
            if (!raf) raf = window.requestAnimationFrame(apply);
        });
        function leave() {
            el.classList.remove("is-tilting", "is-glaring");
            el.style.transform = "";
        }
        on(el, "pointerleave", leave);
        on(el, "pointercancel", leave);
    }

    function bindSpot(el) {
        if (el.hasAttribute("data-fx-spot")) return;
        el.setAttribute("data-fx-spot", "1");
        el.classList.add("fx-spot");
        var glare = make("span", "fx-glare");
        glare.setAttribute("aria-hidden", "true");
        el.appendChild(glare);
        on(el, "pointerenter", function (e) {
            if (e.pointerType === "touch") return;
            el.classList.add("is-glaring");
        });
        on(el, "pointermove", function (e) {
            if (e.pointerType === "touch") return;
            var r = el.getBoundingClientRect();
            if (!r.width || !r.height) return;
            var px = clamp((e.clientX - r.left) / r.width, 0, 1) * 100;
            var py = clamp((e.clientY - r.top) / r.height, 0, 1) * 100;
            el.style.setProperty("--fx-mx", px.toFixed(1) + "%");
            el.style.setProperty("--fx-my", py.toFixed(1) + "%");
        });
        on(el, "pointerleave", function () { el.classList.remove("is-glaring"); });
    }

    function enhanceTiltAndSpot() {
        if (!fine || reduce) return;
        var tiltSel = [];
        var spotSel = [];
        var strength = 4.6;
        var id = page ? page.id : "";

        if (id === "eidolonLanding") {
            tiltSel = [".e-mode-card", ".e-title-card", ".e-trust-card", ".e-system", ".e-wall-card"];
            spotSel = [".e-status-shell", ".eidolon-final__inner"];
            strength = 5;
        } else if (id === "reportPage") {
            tiltSel = [".report-dim", ".report-listcard", ".report-system"];
            spotSel = [".report-portrait", ".report-validity", ".report-share__card"];
            strength = 3.4;
        } else if (id === "eidolonSpectrum") {
            tiltSel = [".e-wall-card"];
            strength = 4.6;
        } else if (id === "eidolonMe") {
            tiltSel = [".e-me-card"];
            spotSel = [".e-me-title-item"];
            strength = 2.6;
        }
        if (home) tiltSel = tiltSel.concat([".e-wall-card"]);
        // 答题卡不做跟随鼠标的高光（受 testShell 保护，答题页不挂载指针光效）。
        if (admin) tiltSel = tiltSel.concat([".mbta-kpi"]);

        try {
            tiltSel.forEach(function (sel) {
                Array.prototype.forEach.call(doc.querySelectorAll(sel), function (el) {
                    bindTilt(el, strength);
                });
            });
            spotSel.forEach(function (sel) {
                Array.prototype.forEach.call(doc.querySelectorAll(sel), function (el) {
                    bindSpot(el);
                });
            });
        } catch (e) { /* ignore individual binding errors */ }
    }

    /* ---------------------------------------------------------
     * 5. 入场揭示（report sections / Me cards）
     * --------------------------------------------------------- */
    function enhanceReveal() {
        if (reduce) return;
        var els = [];
        if (page && page.id === "reportPage") {
            els = els.concat(Array.prototype.slice.call(page.querySelectorAll(".report-section:not(#portrait)")));
        }
        if (page && page.id === "eidolonMe") {
            els = els.concat(Array.prototype.slice.call(page.querySelectorAll(".e-me-card")));
        }
        els.forEach(function (el) {
            if (el.hasAttribute("data-fx-rise")) return;
            el.setAttribute("data-fx-rise", "1");
            el.classList.add("fx-rise");
            var r = el.getBoundingClientRect();
            if (r.top < window.innerHeight * 0.95) {
                window.requestAnimationFrame(function () {
                    window.requestAnimationFrame(function () { el.classList.add("is-in"); });
                });
            } else if (revealIO) {
                revealIO.observe(el);
            } else {
                el.classList.add("is-in");
            }
        });
    }

    /* ---------------------------------------------------------
     * 6. 数字滚动（少量精选大数字）
     * --------------------------------------------------------- */
    var countIO = null;
    if (IO) {
        countIO = new IO(function (entries) {
            entries.forEach(function (entry) {
                if (!entry.isIntersecting) return;
                countIO.unobserve(entry.target);
                animateNumber(entry.target);
            });
        }, { threshold: 0.5 });
    }

    function animateNumber(el) {
        if (reduce) return;
        if (el.getAttribute("data-fx-counted")) return;
        var raw = (el.textContent || "").trim();
        if (!/^\d{1,3}$/.test(raw)) return;
        var target = parseInt(raw, 10);
        if (target < 3) return;
        el.setAttribute("data-fx-counted", "1");
        var start = null;
        var dur = 1150;
        function step(ts) {
            if (start === null) start = ts;
            var p = clamp((ts - start) / dur, 0, 1);
            var eased = 1 - Math.pow(1 - p, 3);
            el.textContent = String(Math.max(1, Math.round(target * eased)));
            if (p < 1) window.requestAnimationFrame(step);
            else el.textContent = String(target);
        }
        window.requestAnimationFrame(step);
    }

    function enhanceCount() {
        if (reduce) return;
        var sel = ".proof-num, .eidolon-home__stat strong, #reportPage .report-validity__scoretext strong";
        Array.prototype.forEach.call(doc.querySelectorAll(sel), function (el) {
            if (el.getAttribute("data-fx-counted")) return;
            var raw = (el.textContent || "").trim();
            if (!/^\d{1,3}$/.test(raw)) return;
            if (parseInt(raw, 10) < 3) return;
            el.setAttribute("data-fx-counting", "1");
            if (countIO) countIO.observe(el);
            else animateNumber(el);
        });
    }

    enhanceTiltAndSpot();
    enhanceReveal();
    enhanceCount();

    /* ---------------------------------------------------------
     * 7. 动态内容（Me / Admin / 登录状态）自动补挂
     * --------------------------------------------------------- */
    if (!testShell && "MutationObserver" in window) {
        var scheduled = false;
        var mo = new window.MutationObserver(function (mutations) {
            var relevant = false;
            for (var i = 0; i < mutations.length; i++) {
                var m = mutations[i];
                if (!m.addedNodes || !m.addedNodes.length) continue;
                for (var j = 0; j < m.addedNodes.length; j++) {
                    var n = m.addedNodes[j];
                    if (n.nodeType !== 1) continue;
                    if (n.classList && (n.classList.contains("fx-glare") || n.classList.contains("fx-spark") || n.classList.contains("fx-ripple") || n.classList.contains("fx-constellation") || n.classList.contains("fx-aurora") || n.classList.contains("fx-veil") || n.classList.contains("fx-progress") || n.classList.contains("fx-cursor-glow") || n.classList.contains("fx-cursor-dot") || n.classList.contains("fx-grain"))) continue;
                    relevant = true;
                    break;
                }
                if (relevant) break;
            }
            if (!relevant || scheduled) return;
            scheduled = true;
            window.setTimeout(function () {
                scheduled = false;
                enhanceTiltAndSpot();
                enhanceReveal();
                enhanceCount();
                updateProgress();
            }, 200);
        });
        try { mo.observe(body, { childList: true, subtree: true }); } catch (e) { /* ignore */ }
    }

    // Console keeps layout-based reveal correct when fonts/images load late.
    on(window, "load", function () {
        updateProgress();
        enhanceCount();
    });
    on(window, "resize", function () {
        if (scheduled) { /* observer will re-run */ }
    }, { passive: true });
})();
