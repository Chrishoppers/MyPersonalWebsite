/* ============================================================
   心象 EIDOLON · 沉浸式测评答题器
   重要：测试过程中绝不展示任何中间分数/维度/边界判断。
   ============================================================ */
(function () {
    'use strict';

    var body = document.body;
    var publicId = body.getAttribute('data-public-id') || '';
    var mode = body.getAttribute('data-mode') || 'standard';
    var modeLabel = body.getAttribute('data-mode-label') || '人格星图';
    var targetMinutes = Number(body.getAttribute('data-target-minutes') || 0) || 0;
    // AI 智能体版会预加载后续 2–3 题；预加载命中时几乎即时返回，只留一小段自然的视觉节拍。
    // 未命中时仍由卡片加载遮罩承接真实等待，两种来源不再因速度差而被一眼识破。
    var AI_MIN_THINK_MS = 160;
    var MIN_GEN_SHOW_MS = 2400;
    var reducedMotion = false;
    try { reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { }

    var el = {
        timer: document.getElementById('testTimer'),
        timerLabel: document.getElementById('testTimerLabel'),
        timerClock: document.getElementById('testTimerClock'),
        save: document.getElementById('testSaveState'),
        progressWrap: document.getElementById('testProgressWrap'),
        progressBar: document.getElementById('testProgressBar'),
        progressFill: document.getElementById('testProgressFill'),
        progressComet: document.getElementById('testProgressComet'),
        progressLabel: document.getElementById('testProgressLabel'),
        progressPct: document.getElementById('testProgressPct'),
        progressKicker: document.getElementById('testProgressKicker'),
        progressCaption: document.getElementById('testProgressCaption'),
        card: document.getElementById('testCard'),
        qIndex: document.getElementById('testQIndex'),
        qKind: document.getElementById('testQKind'),
        qText: document.getElementById('testQuestionText'),
        options: document.getElementById('testOptions'),
        loadingText: document.getElementById('testCardLoadingText'),
        early: document.getElementById('testEarlyFinish'),
        exitBtn: document.getElementById('testExitBtn'),
        leaveBtn: document.getElementById('testLeaveBtn'),
        exitModal: document.getElementById('testExitModal'),
        exitConfirm: document.getElementById('testExitConfirm'),
        generating: document.getElementById('testGenerating'),
        genTitle: document.getElementById('genTitle'),
        genSub: document.getElementById('genSub'),
        genSteps: document.getElementById('genSteps'),
        genProgressBar: document.getElementById('genProgressBar'),
        genProgressPct: document.getElementById('genProgressPct'),
        genMeterStage: document.getElementById('genMeterStage'),
        toast: document.getElementById('testToast'),
        aiStatusText: document.getElementById('testAiStatusText')
    };

    var LIKERT = [
        { value: 1, label: '非常不同意', sub: '完全不像我' },
        { value: 2, label: '比较不同意', sub: '不太像我' },
        { value: 3, label: '中立', sub: '一半一半' },
        { value: 4, label: '比较同意', sub: '比较像我' },
        { value: 5, label: '非常同意', sub: '非常像我' }
    ];

    var state = {
        question: null,
        progress: null,
        submitting: false,
        done: false,
        generating: false,
        earlyShownFor: null,
        questionStartedAt: 0,
        timeBase: null,
        timeUp: false,
        autoFinishing: false,
        toastTimer: null,
        genTimer: null,
        genPctRaf: 0,
        genShownAt: 0,
        cardLoadingTimer: null,
        exitLastFocus: null
    };

    // 视觉进度：比真实作答进度慢半拍，并在题目停留时轻微向前“爬行”。
    // 只影响观感——题号、aria-valuetext 始终对应真实答题位置；减少动态偏好下直接显示真实值。
    var progressAnim = {
        key: '',
        target: 0,
        displayed: 0,
        minShown: 0,
        creep: 0,
        creepCap: 0,
        startedAt: 0,
        lastTick: 0,
        raf: 0
    };

    var genProgressState = { shown: 8, target: 8, last: 0, raf: 0 };

    function pad(n) { return n < 10 ? '0' + n : '' + n; }

    function showToast(msg, type) {
        if (!el.toast) return;
        el.toast.textContent = msg;
        el.toast.className = 'test-toast is-show' + (type ? ' is-' + type : '');
        clearTimeout(state.toastTimer);
        state.toastTimer = setTimeout(function () { el.toast.className = 'test-toast'; }, 4200);
    }

    async function api(url, options) {
        var opts = Object.assign({ credentials: 'same-origin' }, options || {});
        var headers = Object.assign({ 'Accept': 'application/json' }, opts.headers || {});
        if (opts.body && !headers['Content-Type']) headers['Content-Type'] = 'application/json';
        opts.headers = headers;
        var res;
        try { res = await fetch(url, opts); }
        catch (e) { var ne = new Error('网络连接不太稳定，请稍后重试'); ne.network = true; throw ne; }
        var text = await res.text();
        var data = null;
        try { data = text ? JSON.parse(text) : {}; } catch (e) { data = { success: false, message: '服务返回了无法解析的内容' }; }
        if (!res.ok) { var err = new Error((data && data.message) || ('请求失败（' + res.status + '）')); err.status = res.status; err.data = data; throw err; }
        return data;
    }

    // ---------------- starfield ----------------
    function initStars() {
        var canvas = document.getElementById('testStars');
        if (!canvas || !canvas.getContext) return;
        var ctx = canvas.getContext('2d');
        if (!ctx) return;
        var stars = [];
        var w = 0, h = 0, dpr = 1, t = 0, last = 0, raf = null;
        function build() {
            dpr = Math.min(window.devicePixelRatio || 1, 2);
            w = window.innerWidth; h = window.innerHeight;
            canvas.width = Math.floor(w * dpr); canvas.height = Math.floor(h * dpr);
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            var count = Math.max(34, Math.min(110, Math.round((w * h) / 16000)));
            stars = [];
            for (var i = 0; i < count; i++) {
                var tone = Math.random();
                stars.push({ x: Math.random() * w, y: Math.random() * h, r: 0.35 + Math.random() * 1.1, a: 0.15 + Math.random() * 0.5, sp: 0.25 + Math.random() * 1.1, ph: Math.random() * Math.PI * 2, c: tone > 0.86 ? '242,207,141' : (tone > 0.7 ? '176,163,255' : '240,242,255') });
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
        window.addEventListener('resize', function () { clearTimeout(timer); timer = setTimeout(build, 150); });
        document.addEventListener('visibilitychange', function () {
            if (document.hidden) { if (raf) { cancelAnimationFrame(raf); raf = null; } }
            else if (!reducedMotion && !raf) { last = 0; raf = requestAnimationFrame(loop); }
        });
    }

    // ---------------- progress / timer ----------------
    function syncTimeBase(progress) {
        if (!progress) return;
        var now = Date.now();
        if (typeof progress.elapsedSec === 'number') {
            state.timeBase = { elapsedSec: progress.elapsedSec, at: now };
        }
        if (typeof progress.remainingSec === 'number') {
            state.timeBase = Object.assign(state.timeBase || {}, { remainingSec: progress.remainingSec });
        }
        tick();
    }

    function paintProgress(value) {
        var shown = Math.max(0, Math.min(99.4, value));
        if (el.progressFill) el.progressFill.style.width = shown.toFixed(2) + '%';
        if (el.progressComet) el.progressComet.style.left = shown.toFixed(2) + '%';
        var rounded = Math.round(shown);
        if (el.progressPct) el.progressPct.textContent = rounded + '%';
        if (el.progressBar) el.progressBar.setAttribute('aria-valuenow', String(rounded));
    }

    function progressTick(ts) {
        progressAnim.raf = 0;
        if (!progressAnim.startedAt) return;
        var elapsed = Math.max(0, ts - progressAnim.startedAt);
        var creepT = Math.min(1, elapsed / 14000);
        progressAnim.creep = progressAnim.creepCap * (1 - Math.pow(1 - creepT, 2.4));
        var goal = Math.min(99.4, progressAnim.target + progressAnim.creep);
        if (goal < progressAnim.minShown) goal = progressAnim.minShown;
        var prev = progressAnim.lastTick || (progressAnim.startedAt - 16);
        if (ts - prev >= 30 || elapsed >= 14000) {
            var dt = Math.min(100, ts - prev);
            progressAnim.lastTick = ts;
            var k = 1 - Math.exp(-dt / 430);
            progressAnim.displayed += (goal - progressAnim.displayed) * k;
            if (Math.abs(goal - progressAnim.displayed) < 0.015) progressAnim.displayed = goal;
            if (progressAnim.displayed < progressAnim.minShown) progressAnim.displayed = progressAnim.minShown;
            progressAnim.minShown = progressAnim.displayed;
            paintProgress(progressAnim.displayed);
        }
        // 爬行结束后停下 rAF，不空转耗电；下一题 applyProgress 会重新启动。
        if (elapsed >= 14000 && Math.abs(goal - progressAnim.displayed) <= 0.02) {
            progressAnim.displayed = goal;
            progressAnim.minShown = goal;
            paintProgress(goal);
            return;
        }
        progressAnim.raf = window.requestAnimationFrame(progressTick);
    }

    function startProgressAnim() {
        if (progressAnim.raf || reducedMotion) return;
        progressAnim.lastTick = progressAnim.startedAt - 16;
        progressAnim.raf = window.requestAnimationFrame(progressTick);
    }

    function applyProgress(progress, question) {
        if (!progress) return;
        state.progress = progress;
        var pct = Math.max(0, Math.min(100, Number(progress.percent) || 0));
        var idx = question && question.index ? question.index : progress.index;
        var planned = Number(progress.planned) || 0;
        if (el.progressWrap && el.progressWrap.classList) el.progressWrap.classList.add('is-progress-smooth');
        if (el.progressLabel && idx && planned) el.progressLabel.textContent = '第 ' + idx + ' 题 / 共 ' + planned + ' 题';
        if (el.progressCaption) el.progressCaption.textContent = (question && question.isFollowUp) ? 'AI 想更懂你一点 · 正在确认一处边界，而非增加分数' : '每一次选择，都是一颗被点亮的星';
        if (el.progressBar && idx && planned) el.progressBar.setAttribute('aria-valuetext', '第 ' + idx + ' 题，共 ' + planned + ' 题');
        if (el.early) el.early.hidden = !(mode === 'ai' && progress.canEarlyFinish && !state.done && !state.generating);
        syncTimeBase(progress);

        if (reducedMotion) {
            progressAnim.key = pct + '|' + planned + '|' + (idx || '');
            progressAnim.target = pct;
            progressAnim.displayed = pct;
            progressAnim.minShown = pct;
            paintProgress(pct);
            return;
        }

        var key = pct + '|' + planned + '|' + (idx || '');
        if (key !== progressAnim.key) {
            progressAnim.key = key;
            progressAnim.target = Math.max(progressAnim.target, pct);
            progressAnim.startedAt = performance.now();
            // 每题最多“预支”下一题进度的约 60%（封顶 2.2%），不会越过下一题的真实目标。
            progressAnim.creepCap = Math.max(0.9, Math.min(2.2, (100 / Math.max(1, planned || 40)) * 0.6));
            progressAnim.creep = 0;
        }
        if (!progressAnim.startedAt) progressAnim.startedAt = performance.now();
        paintProgress(progressAnim.displayed);
        startProgressAnim();
    }

    function formatClock(totalSec) {
        totalSec = Math.max(0, Math.floor(totalSec));
        return pad(Math.floor(totalSec / 60)) + ':' + pad(totalSec % 60);
    }

    function tick() {
        if (!el.timerClock || !state.timeBase) return;
        var elapsed = state.timeBase.elapsedSec + (Date.now() - state.timeBase.at) / 1000;
        if (mode === 'ai' && targetMinutes > 0) {
            var remain = Math.max(0, targetMinutes * 60 - elapsed);
            if (el.timerLabel) el.timerLabel.textContent = remain > 0 ? '目标剩余' : '时间到';
            el.timerClock.textContent = formatClock(remain);
            if (el.timer) {
                el.timer.classList.toggle('is-warning', remain <= 60 && remain > 0);
                el.timer.classList.toggle('is-over', remain <= 0);
            }
            if (remain <= 0) {
                state.timeUp = true;
                var p = state.progress;
                if (!state.autoFinishing && !state.submitting && !state.done && !state.generating && state.question && p && p.canEarlyFinish) {
                    state.autoFinishing = true;
                    finishEarly(true);
                }
            }
        } else {
            if (el.timerLabel) el.timerLabel.textContent = '已专注';
            el.timerClock.textContent = formatClock(elapsed);
            if (el.timer) { el.timer.classList.remove('is-warning', 'is-over'); }
        }
    }

    // ---------------- rendering ----------------
    function buildOptionButtons() {
        if (!el.options) return;
        el.options.innerHTML = '';
        LIKERT.forEach(function (item) {
            var btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'test-option';
            btn.setAttribute('data-value', String(item.value));
            btn.setAttribute('role', 'radio');
            btn.setAttribute('aria-checked', 'false');
            btn.setAttribute('aria-label', item.label + '，' + item.sub);
            var key = document.createElement('span'); key.className = 'test-option__key'; key.textContent = String(item.value);
            var label = document.createElement('span'); label.className = 'test-option__label'; label.textContent = item.label;
            var sub = document.createElement('span'); sub.className = 'test-option__sub'; sub.textContent = item.sub;
            btn.appendChild(key); btn.appendChild(label); btn.appendChild(sub);
            btn.addEventListener('click', function () { submitAnswer(item.value, btn); });
            el.options.appendChild(btn);
        });
        el.options.setAttribute('aria-busy', 'false');
    }

    function lockOptions(locked) {
        if (!el.options) return;
        el.options.classList.toggle('is-locked', !!locked);
        Array.prototype.forEach.call(el.options.querySelectorAll('.test-option'), function (b) {
            b.setAttribute('aria-disabled', locked ? 'true' : 'false');
        });
    }

    function setSaving(isSaving) {
        if (!el.save) return;
        el.save.classList.toggle('is-saving', !!isSaving);
        el.save.innerHTML = '<i></i> ' + (isSaving ? '正在保存这一次选择…' : '每答一题，自动保存');
    }

    function renderQuestion(q, progress, animate) {
        if (!q) return;
        state.question = q;
        state.questionStartedAt = performance.now();
        state.timeUp = false;
        state.autoFinishing = false;

        if (el.qText) {
            el.qText.textContent = q.text || '';
            el.qText.classList.toggle('is-long', (q.text || '').length > 36);
            el.qText.classList.toggle('is-followup', !!q.isFollowUp);
        }
        if (el.qIndex) el.qIndex.textContent = q.isFollowUp ? ('Follow-up ' + pad((progress && progress.answered ? progress.answered - 0 : q.index - 1) || 1)) : ('Question ' + pad(q.index || 1));
        if (el.qIndex && q.isFollowUp) el.qIndex.textContent = 'Follow-up · ' + pad(q.index || 1);
        if (el.qKind) el.qKind.textContent = q.isFollowUp ? 'AI 边界追问' : (mode === 'ai' ? 'AI 即时出题' : '此刻的你');

        buildOptionButtons();
        lockOptions(false);
        setSaving(false);
        if (el.card) {
            el.card.classList.remove('is-loading');
            el.card.setAttribute('aria-busy', 'false');
            if (animate && !reducedMotion) {
                el.card.classList.remove('is-entering');
                void el.card.offsetWidth;
                el.card.classList.add('is-entering');
            }
        }
        if (el.aiStatusText) {
            el.aiStatusText.textContent = mode === 'ai'
                ? 'AI 会根据你的选择实时出题与追问，但不会在测试中透露任何当前分数或倾向'
                : 'AI 会默默观察作答节奏与模式，但不会在测试中透露任何当前分数或倾向';
        }
        if (progress) applyProgress(progress, q);
        if (el.qText) { try { el.qText.focus({ preventScroll: true }); } catch (e) { } }
        if (!reducedMotion && window.scrollY > 40) { window.scrollTo({ top: 0, behavior: 'smooth' }); }
    }

    // ---------------- loading / generating ----------------
    function showCardLoading(show) {
        if (!el.card) return;
        el.card.classList.toggle('is-loading', !!show);
        el.card.setAttribute('aria-busy', show ? 'true' : 'false');
    }

    // ---------------- generating sky (constellation loom) ----------------
    var genSkyCtl = null;
    function initGenSky() {
        var canvas = document.getElementById('genSky');
        if (!canvas || !canvas.getContext) return;
        var ctx = canvas.getContext('2d');
        if (!ctx) return;
        var w = 0, h = 0, dpr = 1, raf = 0, last = 0, active = false, resizeTimer = 0;
        var stars = [], nodes = [], edges = [], dust = [];
        var palettes = ['242,207,141', '169,155,255', '128,227,233'];
        function rnd(a, b) { return a + Math.random() * (b - a); }
        function build() {
            dpr = Math.min(window.devicePixelRatio || 1, 2);
            w = window.innerWidth; h = window.innerHeight;
            canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            stars = [];
            var starCount = Math.max(48, Math.min(130, Math.round((w * h) / 12000)));
            for (var i = 0; i < starCount; i++) {
                stars.push({ x: rnd(0, w), y: rnd(0, h), r: rnd(0.5, 1.7), a: rnd(0.16, 0.62), ph: rnd(0, 6.28), sp: rnd(0.4, 1.25), c: i % 7 === 0 ? palettes[1] : (i % 11 === 0 ? palettes[2] : '232,228,244') });
            }
            nodes = [];
            var nodeCount = w < 640 ? 10 : 16;
            for (var j = 0; j < nodeCount; j++) {
                nodes.push({ x: rnd(w * 0.06, w * 0.94), y: rnd(h * 0.08, h * 0.9), r: rnd(1.1, 2.2), ph: rnd(0, 6.28), dx: rnd(-10, 10), dy: rnd(-8, 8), c: j % 3 === 0 ? palettes[1] : palettes[0] });
            }
            edges = [];
            for (var a = 0; a < nodes.length; a++) {
                var best = -1, bd = 9999;
                for (var b = 0; b < nodes.length; b++) {
                    if (a === b) continue;
                    var dd = Math.hypot(nodes[a].x - nodes[b].x, nodes[a].y - nodes[b].y);
                    if (dd < bd) { bd = dd; best = b; }
                }
                if (best >= 0 && bd < (w < 640 ? 180 : 280)) edges.push([a, best]);
            }
            dust = [];
            for (var k = 0; k < 42; k++) {
                dust.push({ a: rnd(0, 6.28), r: rnd(0.7, 1.35), sp: rnd(0.10, 0.26) * (k % 2 ? 1 : -1), s: rnd(0.7, 2.0), ph: rnd(0, 6.28), c: k % 3 === 0 ? palettes[2] : (k % 2 ? palettes[0] : palettes[1]) });
            }
        }
        function draw(now) {
            if (!w || !h) return;
            var t = reducedMotion ? 0 : now * 0.001;
            ctx.clearRect(0, 0, w, h);
            var f = { x: w * 0.5, y: h * 0.34 };
            var maxDim = Math.max(w, h);
            var g = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, maxDim * 0.62);
            g.addColorStop(0, 'rgba(76, 63, 162, 0.25)');
            g.addColorStop(0.45, 'rgba(32, 34, 84, 0.12)');
            g.addColorStop(1, 'rgba(3, 4, 11, 0)');
            ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
            for (var i = 0; i < stars.length; i++) {
                var s = stars[i];
                var tw = 0.55 + 0.45 * Math.sin(t * s.sp + s.ph);
                ctx.fillStyle = 'rgba(' + s.c + ',' + (s.a * tw).toFixed(3) + ')';
                ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, 6.2832); ctx.fill();
            }
            var pts = [];
            for (var j = 0; j < nodes.length; j++) {
                var n = nodes[j];
                pts.push({ x: n.x + Math.sin(t * 0.17 + n.ph) * n.dx, y: n.y + Math.cos(t * 0.13 + n.ph) * n.dy, c: n.c, r: n.r, ph: n.ph });
            }
            edges.forEach(function (e) {
                var a = pts[e[0]], b = pts[e[1]];
                var dd = Math.hypot(a.x - b.x, a.y - b.y);
                if (dd > 300) return;
                var al = (0.09 + 0.05 * Math.sin(t * 0.55 + a.ph)) * Math.max(0.15, 1 - dd / 300);
                var lg = ctx.createLinearGradient(a.x, a.y, b.x, b.y);
                lg.addColorStop(0, 'rgba(242,207,141,' + al.toFixed(3) + ')');
                lg.addColorStop(1, 'rgba(169,155,255,' + (al * 0.85).toFixed(3) + ')');
                ctx.strokeStyle = lg; ctx.lineWidth = 0.7;
                ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
            });
            pts.forEach(function (p) {
                var pv = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(t * 0.9 + p.ph));
                ctx.fillStyle = 'rgba(' + p.c + ',' + (0.38 + 0.42 * pv).toFixed(3) + ')';
                ctx.beginPath(); ctx.arc(p.x, p.y, p.r + pv * 0.7, 0, 6.2832); ctx.fill();
                ctx.fillStyle = 'rgba(' + p.c + ',0.08)';
                ctx.beginPath(); ctx.arc(p.x, p.y, p.r * 4.2, 0, 6.2832); ctx.fill();
            });
            if (!reducedMotion) {
                for (var q = 0; q < 2; q++) {
                    var cyc = ((t * 0.17 + q * 0.5) % 1);
                    ctx.strokeStyle = 'rgba(242,207,141,' + ((1 - cyc) * 0.10).toFixed(3) + ')';
                    ctx.lineWidth = 0.8;
                    ctx.beginPath(); ctx.arc(f.x, f.y, 120 + cyc * maxDim * 0.3, 0, 6.2832); ctx.stroke();
                }
            }
            var base = Math.min(w, h) * 0.19;
            for (var k = 0; k < dust.length; k++) {
                var d0 = dust[k];
                var ang = d0.a + (reducedMotion ? 0 : t * d0.sp);
                var rad = base * d0.r + Math.sin(t * 0.4 + d0.ph) * 12;
                var px = f.x + Math.cos(ang) * rad * 1.45;
                var py = f.y + Math.sin(ang) * rad * 0.82;
                ctx.fillStyle = 'rgba(' + d0.c + ',' + (0.25 + 0.35 * (0.5 + 0.5 * Math.sin(t * 0.7 + d0.ph))).toFixed(3) + ')';
                ctx.beginPath(); ctx.arc(px, py, d0.s, 0, 6.2832); ctx.fill();
            }
        }
        function loop(now) {
            raf = 0;
            if (!active) return;
            if (now - last >= 31) { last = now; draw(now); }
            raf = requestAnimationFrame(loop);
        }
        function start() {
            active = true; build(); last = 0;
            if (reducedMotion) { draw(0); return; }
            if (!raf) raf = requestAnimationFrame(loop);
        }
        function stop() {
            active = false;
            if (raf) { cancelAnimationFrame(raf); raf = 0; }
            clearTimeout(resizeTimer);
        }
        window.addEventListener('resize', function () {
            if (!active) return;
            clearTimeout(resizeTimer);
            resizeTimer = setTimeout(function () { if (active) { build(); if (reducedMotion) draw(0); } }, 160);
        });
        document.addEventListener('visibilitychange', function () {
            if (document.hidden) { if (raf) { cancelAnimationFrame(raf); raf = 0; } }
            else if (active && !reducedMotion && !raf) { last = 0; raf = requestAnimationFrame(loop); }
        });
        genSkyCtl = { start: start, stop: stop };
    }

    // ---------------- generating progress (slow, non-linear glide) ----------------
    function paintGenProgress(v) {
        var shown = Math.max(0, Math.min(100, v));
        if (el.genProgressBar) el.genProgressBar.style.width = shown.toFixed(1) + '%';
        if (el.genProgressPct) el.genProgressPct.textContent = String(Math.round(shown));
        var track = document.getElementById('genProgressTrack');
        if (track) track.setAttribute('aria-valuenow', String(Math.round(shown)));
    }
    function genPctTick(ts) {
        genProgressState.raf = 0;
        if (!state.generating) return;
        var prev = genProgressState.last || ts - 16;
        var dt = Math.min(80, Math.max(8, ts - prev));
        genProgressState.last = ts;
        var k = reducedMotion ? 1 : (1 - Math.exp(-dt / 520));
        genProgressState.shown += (genProgressState.target - genProgressState.shown) * k;
        if (Math.abs(genProgressState.target - genProgressState.shown) < 0.08) genProgressState.shown = genProgressState.target;
        paintGenProgress(genProgressState.shown);
        if (genProgressState.shown < genProgressState.target - 0.05) genProgressState.raf = requestAnimationFrame(genPctTick);
    }
    function setGenProgressTarget(v, instant) {
        v = Math.max(0, Math.min(96, Number(v) || 0));
        genProgressState.target = v;
        if (instant || reducedMotion) {
            if (genProgressState.raf) { cancelAnimationFrame(genProgressState.raf); genProgressState.raf = 0; }
            genProgressState.shown = v; genProgressState.last = 0; paintGenProgress(v); return;
        }
        if (!genProgressState.raf) { genProgressState.last = 0; genProgressState.raf = requestAnimationFrame(genPctTick); }
    }

    function showGenerating(early) {
        if (state.generating) return;
        state.generating = true;
        state.earlyShownFor = early ? 'final' : 'finish';
        state.genShownAt = Date.now();
        if (el.generating) { el.generating.hidden = false; document.body.style.overflow = 'hidden'; }
        if (el.early) el.early.hidden = true;
        if (el.card) el.card.classList.remove('is-loading');
        if (el.aiStatusText) el.aiStatusText.textContent = '';
        setGenProgressTarget(8, true);
        if (genSkyCtl) genSkyCtl.start();
        // steps animation
        if (el.genSteps) {
            var steps = el.genSteps.querySelectorAll('.gen-step');
            Array.prototype.forEach.call(steps, function (s, i) { s.classList.toggle('is-active', i === 0); s.classList.remove('is-done'); });
            var stepIndex = 0;
            var texts = [
                ['正在编织你的星图', '请保持页面开启，很快就好。你的每一次选择都正在被认真对待。'],
                ['正在校准作答的可信度', '用时、注意力与作答规律正在被换算成每一题的权重；这不是对你的审判。'],
                ['正在融合六重人格镜像', '四维偏好与多体系交叉推演正在交汇，属于你的轮廓逐渐清晰。'],
                ['正在为你点亮星名', '专属头衔、解读与成长航线即将落笔。此刻，请再等一小会儿。']
            ];
            var meterStages = ['读取作答轨迹', '校准可信度与权重', '融合六维镜像', '点亮星名与解读'];
            var targets = [14, 40, 66, 92];
            clearInterval(state.genTimer);
            setGenProgressTarget(targets[0]);
            if (el.genMeterStage) el.genMeterStage.textContent = meterStages[0];
            state.genTimer = setInterval(function () {
                if (!state.generating) return;
                if (stepIndex < 3) {
                    stepIndex++;
                    Array.prototype.forEach.call(steps, function (s, i) {
                        s.classList.toggle('is-active', i === stepIndex);
                        s.classList.toggle('is-done', i < stepIndex);
                    });
                    if (el.genTitle) el.genTitle.textContent = texts[stepIndex][0];
                    if (el.genSub) el.genSub.textContent = texts[stepIndex][1];
                    if (el.genMeterStage) el.genMeterStage.textContent = meterStages[stepIndex];
                    setGenProgressTarget(targets[stepIndex]);
                }
            }, 1500);
            // initial state
            var idx0 = 0;
            if (el.genTitle) el.genTitle.textContent = texts[idx0][0];
            if (el.genSub) el.genSub.textContent = texts[idx0][1];
        }
    }

    function hideGenerating() {
        state.generating = false;
        state.earlyShownFor = null;
        clearInterval(state.genTimer);
        if (genProgressState.raf) { cancelAnimationFrame(genProgressState.raf); genProgressState.raf = 0; }
        if (genSkyCtl) genSkyCtl.stop();
        if (el.generating) { el.generating.hidden = true; document.body.style.overflow = ''; }
        genProgressState.shown = 8; genProgressState.target = 8; genProgressState.last = 0;
        paintGenProgress(8);
    }

    function navigateToReport(reportUrl) {
        if (!reportUrl) { hideGenerating(); state.generating = false; showToast('报告生成完成，但链接丢失了，请前往「我的星图」查看。', 'error'); return; }
        var wait = Math.max(0, MIN_GEN_SHOW_MS - (Date.now() - state.genShownAt));
        setTimeout(function () { location.href = reportUrl; }, wait);
    }

    function goTerminated(res) {
        state.done = true;
        state.submitting = false;
        state.generating = false;
        state.autoFinishing = false;
        clearTimeout(state.cardLoadingTimer);
        hideGenerating();
        var url = (res && res.terminatedUrl) || ('/Mbti/Terminated/' + encodeURIComponent(publicId));
        location.replace(url);
    }

    function goWithdrawn(res) {
        state.done = true;
        state.submitting = false;
        state.generating = false;
        state.autoFinishing = false;
        clearTimeout(state.cardLoadingTimer);
        clearInterval(state.genTimer);
        hideGenerating();
        var url = (res && res.redirectUrl) || '/Mbti?withdrawn=' + ((res && res.autoWithdrawn === false) ? 'admin' : 'timeout');
        location.replace(url);
    }

    function goDeleted(res) {
        state.done = true;
        state.submitting = false;
        state.generating = false;
        state.autoFinishing = false;
        clearTimeout(state.cardLoadingTimer);
        clearInterval(state.genTimer);
        hideGenerating();
        location.replace((res && res.redirectUrl) || '/Mbti?deleted=1');
    }

    // ---------------- exit modal ----------------
    function openExitModal() {
        if (!el.exitModal || state.generating || state.done) return;
        state.exitLastFocus = document.activeElement;
        el.exitModal.classList.add('is-open');
        el.exitModal.setAttribute('aria-hidden', 'false');
        document.body.style.overflow = 'hidden';
        setTimeout(function () { var b = el.exitModal.querySelector('[data-test-close]'); if (b) { try { b.focus(); } catch (e) { } } }, 220);
    }
    function closeExitModal() {
        if (!el.exitModal || !el.exitModal.classList.contains('is-open')) return;
        el.exitModal.classList.remove('is-open');
        el.exitModal.setAttribute('aria-hidden', 'true');
        document.body.style.overflow = '';
        if (state.exitLastFocus && state.exitLastFocus.focus) { try { state.exitLastFocus.focus({ preventScroll: true }); } catch (e) { } }
    }

    // ---------------- actions ----------------
    async function loadState(silent) {
        if (!silent) { showCardLoading(true); if (el.loadingText) el.loadingText.textContent = '正在为你展开星图…'; }
        try {
            var res = await api('/api/mbti/sessions/' + encodeURIComponent(publicId) + '/state');
            if (!res.success) {
                showCardLoading(false);
                if (res.code === 'login_required') { location.href = '/Auth/Login?returnUrl=' + encodeURIComponent(location.pathname); return; }
                if (res.code === 'deleted') { goDeleted(res); return; }
                if (res.code === 'not_found' || res.code === 'forbidden') { location.href = '/Mbti'; return; }
                showToast(res.message || '加载题目失败，请刷新重试', 'error');
                return;
            }
            if (res.withdrawn) { goWithdrawn(res); return; }
            if (res.terminated) { goTerminated(res); return; }
            if (res.done) { state.done = true; if (res.reportUrl) { showGenerating(false); navigateToReport(res.reportUrl); } return; }
            showCardLoading(false);
            if (res.session && res.session.mode) { mode = res.session.mode; modeLabel = res.session.modeLabel || modeLabel; }
            applyProgress(res.progress, res.question);
            renderQuestion(res.question, res.progress, !silent);
        } catch (e) {
            showCardLoading(false);
            showToast(e.message || '加载题目失败，请稍后重试', 'error');
            if (!silent) {
                if (el.qText) el.qText.textContent = '星图信号暂时不稳定';
                if (el.options) el.options.innerHTML = '';
                if (el.qIndex) el.qIndex.textContent = 'CONNECTION LOST';
                if (el.qKind) el.qKind.textContent = '点击下方重试';
            }
            // 提供一个重试入口（用底部 AI 状态行）
            if (el.aiStatusText) el.aiStatusText.textContent = '加载失败，点击这里重试 ↻';
        }
    }

    function scheduleAfterSubmit(isFinalPlanned) {
        clearTimeout(state.cardLoadingTimer);
        if (!isFinalPlanned) {
            state.cardLoadingTimer = setTimeout(function () {
                if (state.submitting) { showCardLoading(true); if (el.loadingText) el.loadingText.textContent = mode === 'ai' ? 'AI 正在为你构思下一道题…' : '正在翻到下一页星图…'; }
            }, 320);
        } else {
            state.cardLoadingTimer = setTimeout(function () {
                if (state.submitting && !state.done) { showGenerating(true); }
            }, 420);
        }
    }

    async function submitAnswer(value, selectedBtn) {
        if (state.submitting || state.done || state.generating || !state.question) return;
        var q = state.question;
        state.submitting = true;
        setSaving(true);
        if (el.options) {
            Array.prototype.forEach.call(el.options.querySelectorAll('.test-option'), function (b) {
                b.classList.remove('is-just-selected');
                b.setAttribute('aria-checked', b === selectedBtn ? 'true' : 'false');
            });
            if (selectedBtn) { selectedBtn.classList.add('is-selected', 'is-just-selected'); }
            lockOptions(true);
        }
        if (el.card) el.card.setAttribute('aria-busy', 'true');
        var clientMs = Math.round(performance.now() - state.questionStartedAt);
        var finalPlanned = !!(state.progress && q.index >= state.progress.planned);
        var answerStartedAt = Date.now();
        scheduleAfterSubmit(finalPlanned);

        try {
            var res = await api('/api/mbti/sessions/' + encodeURIComponent(publicId) + '/answer', {
                method: 'POST',
                body: JSON.stringify({ questionId: q.id, value: value, clientMs: Math.max(0, clientMs) })
            });
            clearTimeout(state.cardLoadingTimer);
            if (!res.success) {
                state.submitting = false;
                showCardLoading(false);
                if (state.generating) hideGenerating();
                lockOptions(false);
                setSaving(false);
                if (el.card) el.card.setAttribute('aria-busy', 'false');
                if (res.code === 'login_required') { location.href = '/Auth/Login?returnUrl=' + encodeURIComponent(location.pathname); return; }
                if (res.code === 'deleted') { goDeleted(res); return; }
                showToast(res.message || '提交失败，请重试', 'error');
                if (res.code === 'stale_question') { await loadState(true); }
                return;
            }
            if (res.withdrawn) { goWithdrawn(res); return; }
            if (res.terminated) { goTerminated(res); return; }
            if (res.done) {
                state.done = true;
                state.submitting = false;
                setSaving(false);
                showGenerating(finalPlanned);
                navigateToReport(res.reportUrl);
                return;
            }
            if (mode === 'ai') {
                var remainThink = AI_MIN_THINK_MS - (Date.now() - answerStartedAt);
                if (remainThink > 0) {
                    showCardLoading(true);
                    if (el.loadingText) el.loadingText.textContent = 'AI 正在为你构思下一道题…';
                    await new Promise(function (resolve) { setTimeout(resolve, remainThink); });
                }
            }
            state.submitting = false;
            setSaving(false);
            if (state.generating) hideGenerating();
            showCardLoading(false);
            if (el.card) el.card.setAttribute('aria-busy', 'false');
            applyProgress(res.progress, res.question);
            renderQuestion(res.question, res.progress, true);
        } catch (e) {
            clearTimeout(state.cardLoadingTimer);
            state.submitting = false;
            if (state.generating) hideGenerating();
            showCardLoading(false);
            setSaving(false);
            lockOptions(false);
            if (el.card) el.card.setAttribute('aria-busy', 'false');
            showToast(e.message || '网络开小差了，这道题尚未保存，请重试', 'error');
            // 若请求可能已到服务端，重新拉取状态避免重复作答。
            if (!e.network) { await loadState(true); }
            else { state.questionStartedAt = performance.now(); }
        }
    }

    async function finishEarly(auto) {
        if (state.submitting || state.done || state.generating) return;
        if (!auto) {
            var ok = window.confirm('现在生成报告吗？\n\n未作答的题目不会计入；若仍有待完成的 AI 边界追问，也会一并跳过。当前已完成的回答都会被保留。');
            if (!ok) return;
        }
        state.submitting = true;
        setSaving(true);
        showGenerating(false);
        try {
            var res = await api('/api/mbti/sessions/' + encodeURIComponent(publicId) + '/finish', { method: 'POST', body: '{}' });
            if (res.success && res.withdrawn) { goWithdrawn(res); return; }
            if (res.success && res.terminated) { goTerminated(res); return; }
            if (res.code === 'deleted') { goDeleted(res); return; }
            if (res.success && res.done) {
                state.done = true;
                state.submitting = false;
                setSaving(false);
                navigateToReport(res.reportUrl);
                return;
            }
            state.submitting = false;
            setSaving(false);
            hideGenerating();
            lockOptions(false);
            if (res.code === 'login_required') { location.href = '/Auth/Login?returnUrl=' + encodeURIComponent(location.pathname); return; }
            showToast(res.message || '暂时还不能生成报告', 'error');
            state.autoFinishing = false;
            await loadState(true);
        } catch (e) {
            state.submitting = false;
            setSaving(false);
            hideGenerating();
            lockOptions(false);
            state.autoFinishing = false;
            showToast(e.message || '生成报告失败，请重试', 'error');
        }
    }

    // ---------------- events ----------------
    if (el.options) {
        el.options.addEventListener('keydown', function (e) {
            var btn = e.target.closest && e.target.closest('.test-option');
            if (!btn) return;
            var list = Array.prototype.slice.call(el.options.querySelectorAll('.test-option'));
            var i = list.indexOf(btn);
            if (e.key === 'ArrowRight' || e.key === 'ArrowDown') { e.preventDefault(); if (list[(i + 1) % list.length]) list[(i + 1) % list.length].focus(); }
            else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') { e.preventDefault(); if (list[(i - 1 + list.length) % list.length]) list[(i - 1 + list.length) % list.length].focus(); }
        });
    }

    document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape') { closeExitModal(); return; }
        if (state.generating || state.done) return;
        if (el.exitModal && el.exitModal.classList.contains('is-open')) return;
        if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
        var tag = (e.target && e.target.tagName || '').toLowerCase();
        if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
        if (e.key >= '1' && e.key <= '5') {
            var v = Number(e.key);
            var btn = el.options ? el.options.querySelector('.test-option[data-value="' + v + '"]') : null;
            if (btn) { e.preventDefault(); submitAnswer(v, btn); }
        }
    });

    [el.exitBtn, el.leaveBtn].forEach(function (b) { if (b) b.addEventListener('click', openExitModal); });
    if (el.exitModal) {
        Array.prototype.forEach.call(el.exitModal.querySelectorAll('[data-test-close]'), function (b) { b.addEventListener('click', closeExitModal); });
        el.exitModal.addEventListener('keydown', function (e) {
            if (e.key !== 'Tab') return;
            var fs = Array.prototype.slice.call(el.exitModal.querySelectorAll('a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])')).filter(function (n) { return n.offsetParent !== null; });
            if (!fs.length) return;
            var first = fs[0], last = fs[fs.length - 1];
            if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
            else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
        });
    }
    if (el.early) el.early.addEventListener('click', function () { finishEarly(false); });

    // retry when load failed (click on AI status row)
    if (el.aiStatusText) {
        el.aiStatusText.addEventListener('click', function () {
            if (el.aiStatusText.textContent.indexOf('重试') !== -1) { loadState(false); }
        });
        el.aiStatusText.style.cursor = 'pointer';
    }

    // ---------------- boot ----------------
    function boot() {
        initGenSky();
        initStars();
        // Kicker per mode
        if (el.progressKicker) el.progressKicker.textContent = mode === 'full' ? 'DEEP EXPLORATION · FULL JOURNEY' : (mode === 'ai' ? 'AI CO-CREATION · SUPER AGENT' : 'STANDARD JOURNEY · STAR TRACK');
        if (el.early) el.early.hidden = true;
        if (el.qKind) el.qKind.textContent = mode === 'ai' ? 'AI 即时出题' : '此刻的你';
        if (el.timerClock) el.timerClock.textContent = mode === 'ai' ? formatClock(targetMinutes * 60) : '00:00';
        if (el.timerLabel) el.timerLabel.textContent = mode === 'ai' ? '目标剩余' : '已专注';
        buildOptionButtons();
        // Initially hide options until question is loaded
        if (el.options) el.options.innerHTML = '';
        // Start a lightweight clock? Wait for state for base; we display placeholder.
        setInterval(tick, 500);
        loadState(false);
        window.addEventListener('pageshow', function (ev) { if (ev.persisted && !state.done && !state.generating) loadState(true); });
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
    else boot();
})();
