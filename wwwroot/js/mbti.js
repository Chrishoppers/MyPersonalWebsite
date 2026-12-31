/* ============================================================
   心象 EIDOLON · shared front-end
   Landing / home showcase / spectrum / Me
   ============================================================ */
(function () {
    'use strict';

    var reducedMotion = false;
    try { reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { }

    function $(sel, root) { return (root || document).querySelector(sel); }
    function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

    function esc(value) {
        return String(value == null ? '' : value).replace(/[&<>"']/g, function (ch) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
        });
    }

    function fmtDate(iso) {
        if (!iso) return '';
        var s = String(iso);
        return s.replace('T', ' ').slice(0, 16);
    }

    async function api(url, options) {
        var opts = Object.assign({ credentials: 'same-origin' }, options || {});
        var headers = Object.assign({ 'Accept': 'application/json' }, opts.headers || {});
        if (opts.body && typeof opts.body === 'string' && !headers['Content-Type']) {
            headers['Content-Type'] = 'application/json';
        }
        opts.headers = headers;
        var res;
        try {
            res = await fetch(url, opts);
        } catch (e) {
            var netErr = new Error('网络连接不太稳定，请稍后重试');
            netErr.network = true;
            throw netErr;
        }
        var text = await res.text();
        var data = null;
        try { data = text ? JSON.parse(text) : {}; } catch (e) { data = { success: false, message: '服务返回了无法解析的内容' }; }
        if (!res.ok) {
            var err = new Error((data && data.message) || ('请求失败（' + res.status + '）'));
            err.status = res.status;
            err.data = data;
            throw err;
        }
        return data;
    }

    function toast(message, type) {
        type = type || 'info';
        var stack = $('#eToastStack');
        if (!stack) {
            stack = document.createElement('div');
            stack.id = 'eToastStack';
            stack.className = 'e-toast-stack';
            stack.setAttribute('aria-live', 'polite');
            document.body.appendChild(stack);
        }
        var el = document.createElement('div');
        el.className = 'e-toast e-toast--' + type;
        el.setAttribute('role', type === 'error' ? 'alert' : 'status');
        var icon = document.createElement('span');
        icon.className = 'e-toast__icon';
        icon.textContent = type === 'error' ? '✕' : (type === 'success' ? '✦' : '◈');
        var text = document.createElement('span');
        text.textContent = message;
        el.appendChild(icon); el.appendChild(text);
        stack.appendChild(el);
        setTimeout(function () {
            el.classList.add('is-out');
            setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 320);
        }, type === 'error' ? 5600 : 3800);
    }

    // ============================================================
    // Starfield (2D canvas)
    // ============================================================
    function initStars(canvas) {
        if (!canvas || !canvas.getContext) return;
        var ctx = canvas.getContext('2d');
        if (!ctx) return;
        var host = canvas.closest('.eidolon-home');
        var stars = [];
        var w = 0, h = 0, dpr = 1;
        var raf = null, last = 0, t = 0;

        function build() {
            dpr = Math.min(window.devicePixelRatio || 1, 2);
            w = host ? host.offsetWidth : window.innerWidth;
            h = host ? host.offsetHeight : window.innerHeight;
            if (!w || !h) return;
            canvas.width = Math.floor(w * dpr);
            canvas.height = Math.floor(h * dpr);
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            var count = Math.max(28, Math.min(130, Math.round((w * h) / 15000)));
            stars = [];
            for (var i = 0; i < count; i++) {
                var tone = Math.random();
                stars.push({
                    x: Math.random() * w,
                    y: Math.random() * h,
                    r: 0.35 + Math.random() * 1.15,
                    a: 0.18 + Math.random() * 0.55,
                    sp: 0.3 + Math.random() * 1.2,
                    ph: Math.random() * Math.PI * 2,
                    c: tone > 0.86 ? '242,207,141' : (tone > 0.7 ? '185,170,255' : '240,242,255')
                });
            }
            draw(t, true);
        }

        function draw(now, force) {
            if (!w || !h) return;
            ctx.clearRect(0, 0, w, h);
            for (var i = 0; i < stars.length; i++) {
                var s = stars[i];
                var alpha = reducedMotion ? s.a : s.a * (0.58 + 0.42 * Math.sin(now * 0.001 * s.sp + s.ph));
                ctx.beginPath();
                ctx.fillStyle = 'rgba(' + s.c + ',' + alpha.toFixed(3) + ')';
                ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
                ctx.fill();
                if (s.r > 1.1) {
                    ctx.beginPath();
                    ctx.fillStyle = 'rgba(' + s.c + ',' + (alpha * 0.14).toFixed(3) + ')';
                    ctx.arc(s.x, s.y, s.r * 3.1, 0, Math.PI * 2);
                    ctx.fill();
                }
            }
            // occasional fine shooting star
            if (!reducedMotion) {
                var cycle = 9000;
                var phase = (now % cycle) / cycle;
                if (phase > 0.86 && phase < 0.95 && w > 500) {
                    var p = (phase - 0.86) / 0.09;
                    var sx = w * (0.15 + p * 0.34);
                    var sy = h * (0.08 + p * 0.19);
                    var grad = ctx.createLinearGradient(sx, sy, sx - 110, sy - 54);
                    grad.addColorStop(0, 'rgba(255,246,226,' + (0.75 * Math.sin(p * Math.PI)).toFixed(3) + ')');
                    grad.addColorStop(1, 'rgba(255,246,226,0)');
                    ctx.strokeStyle = grad;
                    ctx.lineWidth = 1.2;
                    ctx.beginPath();
                    ctx.moveTo(sx, sy);
                    ctx.lineTo(sx - 110, sy - 54);
                    ctx.stroke();
                }
            }
        }

        function loop(now) {
            if (!reducedMotion) {
                if (now - last > 32) { t = now; last = now; draw(now); }
                raf = requestAnimationFrame(loop);
            }
        }

        build();
        if (!reducedMotion) {
            raf = requestAnimationFrame(loop);
            document.addEventListener('visibilitychange', function () {
                if (document.hidden) {
                    if (raf) { cancelAnimationFrame(raf); raf = null; }
                } else if (!raf) {
                    last = 0;
                    raf = requestAnimationFrame(loop);
                }
            });
        }
        var resizeTimer = null;
        window.addEventListener('resize', function () {
            clearTimeout(resizeTimer);
            resizeTimer = setTimeout(function () { build(); }, 180);
        });
        if (host && typeof ResizeObserver !== 'undefined') {
            var ro = new ResizeObserver(function () { clearTimeout(resizeTimer); resizeTimer = setTimeout(build, 160); });
            ro.observe(host);
        }
    }

    // ============================================================
    // Reveal on scroll
    // ============================================================
    function initReveal() {
        var els = $$('.e-reveal');
        if (!els.length) return;
        if (reducedMotion || !('IntersectionObserver' in window)) {
            els.forEach(function (el) { el.classList.add('is-in'); });
            return;
        }
        var io = new IntersectionObserver(function (entries) {
            entries.forEach(function (entry) {
                if (entry.isIntersecting) {
                    entry.target.classList.add('is-in');
                    io.unobserve(entry.target);
                }
            });
        }, { threshold: 0.07, rootMargin: '0px 0px -36px 0px' });
        els.forEach(function (el) { io.observe(el); });
        // 首屏兜底：避免极端情况下观察器不触发导致内容不可见。
        setTimeout(function () {
            els.forEach(function (el) {
                if (!el.classList.contains('is-in') && el.getBoundingClientRect().top < window.innerHeight + 40) {
                    el.classList.add('is-in');
                }
            });
        }, 650);
    }

    // ============================================================
    // LANDING
    // ============================================================
    var landing = null;

    function modeInfo(mode) {
    if (mode === 'full') return { label: '完整版 · 深空全析', eyebrow: 'DEEP EXPLORATION', desc: '80 道主轴题 + 8 道注意力校验。慢下来，看清四维偏好与 16 个面向的温度差。', summary: '完成后将点亮 1 枚完整版专属头衔，并获得 1 枚 AI 星钥。' };
        if (mode === 'ai') return { label: 'AI 智能体 · 超维共创', eyebrow: 'AI CO-CREATION', desc: 'AI 根据你的每次选择实时出题，在边界处追问，把六重人格镜像一并测绘。', summary: '全维报告包含 MBTI、大五、DISC、九型倾向、霍兰德兴趣与依恋风格。' };
    return { label: '标准版 · 星轨速测', eyebrow: 'STANDARD JOURNEY', desc: '40 道主轴题 + 4 道注意力校验。用一杯咖啡的时间，初绘你的四维星图。', summary: '完成后将点亮 1 枚标准版专属头衔，并获得 1 枚 AI 星钥。' };
    }

    function initLanding() {
        var root = $('#eidolonLanding');
        if (!root) return;
        var modal = $('#startModal');
        var state = {
            overview: null, mode: 'standard', minutes: 40, starting: false, lastFocus: null,
            step: 'confirm',
            context: { lifeStage: '', workExperience: '', relationship: '', focus: '', note: '', truthConfirmed: false }
        };

        // ----- starfield + reveal -----
        $$('.e-stars', root).forEach(initStars);
        initReveal();

        // ----- overview loader -----
        async function loadOverview() {
            try {
                var data = await api('/api/mbti/overview');
                state.overview = data || {};
            } catch (e) {
                state.overview = { success: false, loggedIn: false, error: e.message };
            }
            renderStatus();
            updateModeStates();
        }

        function renderStatus() {
            var el = $('#landingStatus');
            if (!el) return;
            var ov = state.overview;
            if (!ov) {
                el.innerHTML = '<div class="e-status-skeleton"><div class="sk sk--circle"></div><div class="sk-lines"><div class="sk sk--line" style="width:32%"></div><div class="sk sk--line" style="width:56%"></div><div class="sk sk--line" style="width:44%"></div></div></div>';
                return;
            }
            if (ov.success === false) {
                el.innerHTML = '<div class="e-status-guest"><div class="e-status-guest__orb">✦</div><div class="e-status-guest__text"><h3>星图信号暂时微弱</h3><p>' + esc(ov.error || '无法读取你的档案。请检查网络后重试。') + '</p></div><div class="e-status-guest__actions"><button type="button" class="e-btn e-btn--gold" data-retry-overview>重新连接</button></div></div>';
                return;
            }
            if (!ov.loggedIn) {
                el.innerHTML =
                    '<div class="e-status-guest">' +
                    '<div class="e-status-guest__orb">✦</div>' +
                    '<div class="e-status-guest__text"><h3>登录，开启你的第一张人格星图</h3><p>每周默认 1 次基础探索 · 完成即点亮专属头衔 · 头衔默认所有人可见，可在「我的星图」随时隐藏。</p></div>' +
                    '<div class="e-status-guest__actions"><a class="e-btn e-btn--gold" href="/Auth/Login?returnUrl=/Mbti">登录并探索 <span>→</span></a><a class="e-btn e-btn--ghost" href="/Auth/Register">注册新账号</a></div>' +
                    '</div>';
                return;
            }

            var quota = ov.quota || {};
            var unlimited = !!quota.unlimited;
            var limit = Math.max(0, Number(quota.limit) || 0);
            var used = unlimited ? 0 : Math.max(0, Number(quota.used) || 0);
            var remaining = unlimited ? 0 : Math.max(0, Number(quota.remaining) || 0);
            var pct = unlimited ? 100 : (limit > 0 ? Math.round((remaining / limit) * 100) : 0);
            var active = ov.activeSession;
            var latest = ov.latestReport;
            var lt = ov.latestTermination;
            var unlock = ov.unlock || {};
            var settings = ov.settings || {};
            var isAdmin = !!ov.isAdmin;

            var pills = '';
            if (isAdmin) pills += '<span class="e-status-pill e-status-pill--gold">👑 管理员 · 不限次数</span>';
            if (lt && !isAdmin && (!latest || (lt.occurredAt && latest.completedAt && lt.occurredAt > latest.completedAt))) {
                pills += '<a class="e-status-pill e-status-pill--rose" href="' + esc(lt.terminatedUrl || ('/Mbti/Terminated/' + encodeURIComponent(lt.publicId))) + '" style="text-decoration:none">最近一次探索被 AI 风控终止</a>';
            }
            if (quota.isOverride) pills += '<span class="e-status-pill e-status-pill--violet">专属配额 ' + esc(quota.limit) + ' 次 / 周</span>';
            pills += '<span class="e-status-pill ' + (unlimited || remaining > 0 ? 'e-status-pill--cyan' : '') + '">' + (unlimited ? '基础测评不限' : (remaining > 0 ? '本周还可开启 ' + remaining + ' 次基础测评' : '本周基础机会已用完')) + '</span>';
            var unlockPill = '';
            if (unlimited) unlockPill = '<span class="e-status-pill e-status-pill--cyan">AI 星钥：管理员直通</span>';
            else if (unlock.available) unlockPill = '<span class="e-status-pill e-status-pill--cyan">AI 星钥可用' + (unlock.expiresAt ? ' · 至 ' + esc(fmtDate(unlock.expiresAt)) : '') + '</span>';
            else unlockPill = '<span class="e-status-pill">AI 星钥：' + esc(unlock.reason || '完成基础版后解锁') + '</span>';

            var hello = '<div class="e-status-hello"><h3>欢迎回来，<em>' + esc(ov.username || '探索者') + '</em></h3>' + pills + '</div>';
            var meta = '';
            var side = '';
            if (active) {
                meta = '你有一场尚未完成的 <b>' + esc(active.modeLabel) + '</b>，已点亮 <b>' + esc(active.answered) + ' / ' + esc(active.planned) + '</b> 颗星。随时可以回来继续。';
                side = '<a class="e-btn e-btn--gold" href="/Mbti/Test/' + encodeURIComponent(active.publicId) + '">继续探索 <span>→</span></a>';
            } else if (latest) {
                meta = '最近点亮：<b>' + esc(latest.mbtiType) + ' · ' + esc(latest.title) + '</b> · 可信度 <span class="hl">' + esc(latest.validityScore) + '</span> · ' + esc(fmtDate(latest.completedAt));
                side = '<a class="e-btn e-btn--gold" href="/Mbti/Report/' + encodeURIComponent(latest.publicId) + '">查看最新报告 <span>→</span></a>';
            } else {
                meta = (unlimited ? '管理员可以直接体验任意版本。' : (remaining > 0 ? '你的星图尚未展开。选一个版本，开始第一次探索。' : '本周基础测评机会已用完，下周一 00:00（北京时间）重置。')) + ' 每周的这一次，请留给认真作答的自己。';
                side = remaining > 0 || unlimited ? '<button type="button" class="e-btn e-btn--gold" data-scroll-modes>选择版本开始 <span>→</span></button>' : '<a class="e-btn e-btn--ghost" href="#modes">查看版本说明</a>';
            }

            el.innerHTML =
                '<div class="e-status-card">' +
                '<div class="e-status-ring" style="--p:' + pct + '" aria-hidden="true"><div class="e-status-ring__inner"><strong>' + (unlimited ? '∞' : esc(remaining)) + '</strong><span>' + (unlimited ? '管理员不限' : '本周剩余') + '</span></div></div>' +
                '<div class="e-status-main">' + hello +
                '<div class="e-status-meta">' + meta + '</div>' +
                '<div class="e-status-sub">' + unlockPill + (quota.nextResetAt ? ' <span style="opacity:.7">· 下次重置 ' + esc(fmtDate(quota.nextResetAt)) + '</span>' : '') + '</div>' +
                '</div>' +
                '<div class="e-status-side"><div class="e-status-actions">' + side + '</div>' +
                '<div class="e-status-actions"><a class="e-status-mini-link" href="/Mbti/Me">我的星图</a><a class="e-status-mini-link" href="/Mbti/Spectrum">成员光谱</a><button type="button" class="e-status-mini-link" data-retry-overview style="background:none;border:0;cursor:pointer;padding:0;">↻ 刷新状态</button></div>' +
                '</div></div>';
        }

        function updateModeStates() {
            var ov = state.overview || {};
            var loggedIn = !!ov.loggedIn;
            var settings = ov.settings || {};
            var quota = ov.quota || {};
            var unlimited = !!quota.unlimited;
            var remaining = unlimited ? 99 : Math.max(0, Number(quota.remaining) || 0);
            var active = ov.activeSession;
            var unlock = ov.unlock || {};

            $$('[data-mode-card]').forEach(function (card) {
                var mode = card.getAttribute('data-mode-card');
                var stateEl = $('[data-mode-state="' + mode + '"]', card);
                var button = $('[data-start-mode="' + mode + '"]', card);
                if (!stateEl || !button) return;
                stateEl.className = 'e-mode-card__state';
                button.disabled = false;
                button.classList.remove('is-disabled');

                var enabled = mode === 'standard' ? settings.standardEnabled !== false : (mode === 'full' ? settings.fullEnabled !== false : settings.aiEnabled !== false);
                if (!enabled) {
                    stateEl.textContent = '该版本暂时关闭，敬请期待下一次星图开启。';
                    stateEl.classList.add('is-warn');
                    button.disabled = true;
                    button.classList.add('is-disabled');
                    return;
                }
                if (!loggedIn) {
                    stateEl.textContent = mode === 'ai' ? '登录后完成标准版或完整版，即可解锁 AI 智能体。' : '登录后即可开始。';
                    return;
                }
                if (active) {
                    stateEl.textContent = '你有一场未完成的探索 · 点击任意版本将继续上次进度。';
                    stateEl.classList.add('is-cyan');
                    return;
                }
                if (mode === 'standard' || mode === 'full') {
                    if (unlimited) {
                        stateEl.textContent = '管理员特权 · 不受每周次数限制。';
                        stateEl.classList.add('is-gold');
                    } else if (remaining > 0) {
                        stateEl.textContent = '本周还可开启 ' + remaining + ' 次基础测评 · 完成即获 AI 星钥。';
                    } else {
                        stateEl.textContent = '本周机会已用完 · ' + (quota.nextResetAt ? fmtDate(quota.nextResetAt) + ' 重置' : '下周一重置');
                        stateEl.classList.add('is-warn');
                        button.disabled = true;
                        button.classList.add('is-disabled');
                    }
                } else {
                    var lock = $('[data-ai-lock]', card);
                    if (unlimited || unlock.available) {
                        stateEl.innerHTML = 'AI 星钥已就绪' + (unlock.expiresAt ? ' · 有效期至 <b>' + esc(fmtDate(unlock.expiresAt)) + '</b>' : '') + ' · 正常完成不占用基础次数，异常终止仍会扣除。';
                        stateEl.classList.add('is-cyan');
                        if (lock) { lock.classList.add('is-unlocked'); lock.innerHTML = '✦ AI 星钥已就绪'; }
                    } else {
                        stateEl.textContent = unlock.reason || '先完成标准版或完整版，即可解锁 AI 智能体。';
                        stateEl.classList.add('is-warn');
                        if (lock) { lock.classList.remove('is-unlocked'); lock.innerHTML = '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="5" y="10" width="14" height="10" rx="2.5"/><path d="M8 10V7a4 4 0 018 0v3" stroke-linecap="round"/></svg> 完成基础版后解锁'; }
                    }
                }
            });

            var heroBtn = $('#heroStartBtn');
            if (heroBtn) {
                var heroSpan = heroBtn.querySelector('span');
                if (heroSpan) heroSpan.textContent = active ? '继续我的星图' : '开启我的星图';
            }
        }

        // ----- modal -----
        var CONTEXT_GROUPS = ['lifeStage', 'workExperience', 'relationship', 'focus'];

        function contextLabel(group) {
            var btn = $('.e-context-group[data-context-group="' + group + '"] .e-context-opt.is-selected strong');
            return btn ? btn.textContent.trim() : '';
        }

        function contextSummaryText() {
            return CONTEXT_GROUPS.map(contextLabel).filter(Boolean).join(' · ');
        }

        function contextComplete() {
            return CONTEXT_GROUPS.every(function (k) { return !!state.context[k]; }) && !!state.context.truthConfirmed;
        }

        function updateContextNext() {
            var btn = $('#contextNext');
            if (btn) btn.disabled = !contextComplete();
        }

        function syncContextUI() {
            $$('.e-context-group', modal).forEach(function (group) {
                var key = group.getAttribute('data-context-group');
                $$('.e-context-opt', group).forEach(function (btn) {
                    var on = btn.getAttribute('data-context-value') === state.context[key];
                    btn.classList.toggle('is-selected', on);
                    btn.setAttribute('aria-checked', on ? 'true' : 'false');
                });
            });
            var truth = $('#contextTruth');
            if (truth) truth.checked = !!state.context.truthConfirmed;
            var note = $('#contextNote');
            if (note) note.value = state.context.note || '';
            var count = $('#contextNoteCount');
            if (count) count.textContent = String((state.context.note || '').length);
            updateContextNext();
        }

        function resetModalScroll() {
            var panel = modal ? $('.e-modal__panel', modal) : null;
            if (panel) panel.scrollTop = 0;
        }

        function setModalStep(step) {
            state.step = step;
            var isContext = state.mode === 'ai' && step === 'context';
            var contextStep = $('#startContextStep');
            var confirmStep = $('#startConfirmStep');
            var contextActions = $('#startContextActions');
            var back = $('#startBackToContext');
            if (contextStep) contextStep.hidden = !isContext;
            if (confirmStep) confirmStep.hidden = isContext;
            if (contextActions) contextActions.hidden = !isContext;
            if (back) back.hidden = !(state.mode === 'ai' && !isContext);
            var title = $('#startModalTitle');
            var eyebrow = $('#startModalEyebrow');
            var desc = $('#startModalDesc');
            if (isContext) {
                if (eyebrow) eyebrow.textContent = 'BEFORE WE BEGIN · 前情探索';
                if (title) title.textContent = '先让星图认识此刻的你';
                if (desc) desc.textContent = 'AI 智能体版会顺着你的回答实时出题。开始前，请先告诉我们你当前真实的生活处境——它只用来调整题目情境与解读视角，不参与评分。';
                var ctxErr = $('#startContextError');
                if (ctxErr) ctxErr.textContent = '';
                syncContextUI();
            } else {
                updateModalSummary();
            }
            resetModalScroll();
        }

        function updateModalSummary() {
            var ov = state.overview || {};
            var settings = ov.settings || {};
            var quota = ov.quota || {};
            var unlimited = !!quota.unlimited;
            var info = modeInfo(state.mode);
            var summary = '';
            var title = $('#startModalTitle');
            var eyebrow = $('#startModalEyebrow');
            var desc = $('#startModalDesc');
            var durWrap = $('#startDurationWrap');
            if (title) title.textContent = (state.mode === 'ai' ? '开启 ' : '开启') + info.label;
            if (eyebrow) eyebrow.textContent = info.eyebrow;
            if (desc) desc.textContent = info.desc;
            if (durWrap) durWrap.hidden = state.mode !== 'ai';

            if (state.mode === 'ai') {
                var meta = null;
                (settings.aiDurations || []).forEach(function (d) { if (Number(d.minutes) === state.minutes) meta = d; });
                var minutesLabel = meta ? meta.label : (state.minutes + ' 分钟');
                var questions = meta ? meta.questions : '';
                var fallbackQuestions = state.minutes === 30 ? 44 : (state.minutes === 50 ? 76 : 60);
        summary = '<b>AI 智能体 · 参考用时约 ' + esc(minutesLabel) + '</b> · 约 ' + esc(questions || fallbackQuestions) + ' 题 · 含 4 道注意力校验与最多 ' + esc(settings.maxFollowUps == null ? 2 : settings.maxFollowUps) + ' 道边界追问。' +
                    '<br>输出报告：MBTI 四维 + 大五交叉映射 + DISC + 九型倾向 + 霍兰德兴趣 + 依恋风格。' +
                    '<br>' + (unlimited ? '<span class="hl">管理员 · 不占用基础次数，也无需星钥。</span>' : (ov.unlock && ov.unlock.expiresAt ? '<span class="hl">本次使用 1 枚 AI 星钥（有效期至 ' + esc(fmtDate(ov.unlock.expiresAt)) + '），正常完成不占用每周基础次数；若被 AI 风控异常终止，仍会扣除本次次数。</span>' : '<span class="hl">本次使用 1 枚 AI 星钥，正常完成不占用每周基础次数。</span>'));
                var ctxText = contextSummaryText();
                if (ctxText) summary += '<br><span class="hl">前情：' + esc(ctxText) + '</span> · <button type="button" class="e-context-edit" data-context-edit>修改前情</button>';
            } else {
                var isFull = state.mode === 'full';
            summary = '<b>' + esc(info.label) + '</b> · ' + (isFull ? '88' : '44') + ' 题（' + (isFull ? '80' : '40') + ' 道主轴题 + ' + (isFull ? '8' : '4') + ' 道注意力校验）· 参考用时约 ' + (isFull ? '12–18' : '5–8') + ' 分钟。' +
                    '<br>完成后点亮 1 枚专属头衔，并获得 1 枚 AI 星钥（有效期 ' + esc(settings.aiUnlockDays == null ? 7 : settings.aiUnlockDays) + ' 天）。' +
                    '<br>' + (unlimited ? '<span class="hl">管理员 · 不占用每周次数。</span>' : '<span class="hl">本次将使用 1 次本周基础机会（剩余 ' + esc(quota.remaining == null ? 0 : quota.remaining) + ' 次）。</span>');
            }
            var sumEl = $('#startSummary');
            if (sumEl) sumEl.innerHTML = summary;
            var err = $('#startError');
            if (err) err.textContent = '';
            var ctxErr = $('#startContextError');
            if (ctxErr) ctxErr.textContent = '';
            var consent = $('#startConsent');
            var confirmBtn = $('#startConfirm');
            if (confirmBtn) confirmBtn.disabled = !(consent && consent.checked);
        }

        function openStartModal(mode) {
            state.mode = mode;
            state.minutes = 40;
            state.lastFocus = document.activeElement;
            state.context.truthConfirmed = false;
            $$('.e-duration-opt').forEach(function (b) { b.classList.toggle('is-active', Number(b.getAttribute('data-minutes')) === 40); });
            var consent = $('#startConsent');
            if (consent) consent.checked = false;
            updateModalSummary();
            setModalStep(mode === 'ai' ? 'context' : 'confirm');
            if (modal) {
                modal.classList.add('is-open');
                modal.setAttribute('aria-hidden', 'false');
                document.body.style.overflow = 'hidden';
                setTimeout(function () {
                    var target = mode === 'ai' ? $('.e-context-opt', modal) : consent;
                    if (target) { try { target.focus({ preventScroll: true }); } catch (e) { } }
                }, 240);
            }
        }

        function closeStartModal() {
            if (!modal || !modal.classList.contains('is-open')) return;
            modal.classList.remove('is-open');
            modal.setAttribute('aria-hidden', 'true');
            document.body.style.overflow = '';
            if (state.lastFocus && state.lastFocus.focus) { try { state.lastFocus.focus({ preventScroll: true }); } catch (e) { } }
        }

        function openStart(mode) {
            var ov = state.overview;
            if (!ov || ov.success === false) { toast('星图状态尚未准备好，请稍后重试', 'error'); loadOverview(); return; }
            if (!ov.loggedIn) {
                location.href = '/Auth/Login?returnUrl=' + encodeURIComponent('/Mbti');
                return;
            }
            if (ov.activeSession) {
                location.href = '/Mbti/Test/' + encodeURIComponent(ov.activeSession.publicId);
                return;
            }
            var settings = ov.settings || {};
            if (mode === 'standard' && settings.standardEnabled === false) { toast('标准版暂时关闭，请选择其他版本', 'info'); return; }
            if (mode === 'full' && settings.fullEnabled === false) { toast('完整版暂时关闭，请选择其他版本', 'info'); return; }
            if (mode === 'ai' && settings.aiEnabled === false) { toast('AI 智能体暂时关闭，请稍后再来', 'info'); return; }
            if (mode === 'standard' || mode === 'full') {
                var q = ov.quota || {};
                if (!q.unlimited && (Number(q.remaining) || 0) <= 0) {
                    var msg = Number(q.limit) === 0 ? '管理员已暂停你本周的基础测评机会，请下周再来或联系管理员。' : ('本周基础测评机会已用完（' + q.used + '/' + q.limit + '），' + (q.nextResetAt ? fmtDate(q.nextResetAt) : '下周一') + ' 重置。');
                    toast(msg, 'info');
                    loadOverview();
                    return;
                }
            }
            if (mode === 'ai') {
                var unlock = ov.unlock || {};
                if (!unlock.available) {
                    toast(unlock.reason || '先完成标准版或完整版，即可解锁 AI 智能体。', 'info');
                    var aiCard = $('[data-mode-card="ai"]');
                    if (aiCard) aiCard.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'center' });
                    return;
                }
            }
            openStartModal(mode);
        }

        async function submitStart() {
            if (state.starting) return;
            var consent = $('#startConsent');
            if (!consent || !consent.checked) { return; }
            var confirmBtn = $('#startConfirm');
            var errEl = $('#startError');
            if (state.mode === 'ai' && !contextComplete()) {
                setModalStep('context');
                var ce = $('#startContextError');
                if (ce) ce.textContent = state.context.truthConfirmed ? '请补全前情探索中的每一项，再继续。' : '请先补全前情，并勾选「以上信息来自真实情况」，再继续。';
                return;
            }
            state.starting = true;
            if (confirmBtn) { confirmBtn.disabled = true; confirmBtn.textContent = '正在展开星图…'; }
            if (errEl) errEl.textContent = '';
            try {
                var payload = { mode: state.mode, consent: true };
                if (state.mode === 'ai') {
                    payload.targetMinutes = state.minutes;
                    payload.userContext = {
                        lifeStage: state.context.lifeStage,
                        workExperience: state.context.workExperience,
                        relationship: state.context.relationship,
                        focus: state.context.focus,
                        note: (state.context.note || '').slice(0, 160),
                        truthConfirmed: !!state.context.truthConfirmed
                    };
                }
                var res = await api('/api/mbti/sessions', { method: 'POST', body: JSON.stringify(payload) });
                if (res.success) {
                    if (res.resumed) toast(res.message || '继续你未完成的探索', 'success');
                    location.href = '/Mbti/Test/' + encodeURIComponent(res.publicId);
                    return;
                }
                if (res.code === 'login_required') { location.href = '/Auth/Login?returnUrl=' + encodeURIComponent('/Mbti'); return; }
                var msg = res.message || '暂时无法开始，请稍后重试';
                if (res.code === 'context_required') {
                    setModalStep('context');
                    var contextErr = $('#startContextError');
                    if (contextErr) contextErr.textContent = msg;
                    toast(msg, 'info');
                    await loadOverview();
                    return;
                }
                if (errEl) errEl.textContent = msg;
                toast(msg, 'error');
                await loadOverview();
            } catch (e) {
                var m = e.message || '网络开小差了，请稍后重试';
                if (errEl) errEl.textContent = m;
                toast(m, 'error');
            } finally {
                state.starting = false;
                if (confirmBtn) { confirmBtn.disabled = !(consent && consent.checked); confirmBtn.innerHTML = '同意并开启星图 <span>→</span>'; }
            }
        }

        // ----- events -----
        function scrollToModes() {
            var modesEl = $('#modes');
            if (modesEl) modesEl.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'start' });
        }

        document.addEventListener('click', function (e) {
            var startBtn = e.target.closest('[data-start-mode]');
            if (startBtn && root.contains(startBtn)) {
                e.preventDefault();
                if (startBtn.disabled) return;
                openStart(startBtn.getAttribute('data-start-mode'));
                return;
            }
            var retry = e.target.closest('[data-retry-overview]');
            if (retry && root.contains(retry)) { e.preventDefault(); loadOverview(); return; }
            var scrollModes = e.target.closest('[data-scroll-modes]');
            if (scrollModes && root.contains(scrollModes)) {
                e.preventDefault();
                scrollToModes();
                return;
            }
        });

        var heroBtn = $('#heroStartBtn');
        if (heroBtn) {
            heroBtn.addEventListener('click', function () {
                var ov = state.overview;
                if (ov && ov.activeSession) { location.href = '/Mbti/Test/' + encodeURIComponent(ov.activeSession.publicId); return; }
                // 探索入口先带用户看清三种版本与各自时长，不替用户默认开始标准版。
                scrollToModes();
            });
        }

        if (modal) {
            $$('[data-close-modal]', modal).forEach(function (el) { el.addEventListener('click', closeStartModal); });
            $$('.e-duration-opt', modal).forEach(function (btn) {
                btn.addEventListener('click', function () {
                    state.minutes = Number(btn.getAttribute('data-minutes')) || 40;
                    $$('.e-duration-opt', modal).forEach(function (b) { b.classList.toggle('is-active', b === btn); });
                    updateModalSummary();
                });
            });
            $$('.e-context-opt', modal).forEach(function (btn) {
                btn.addEventListener('click', function () {
                    var group = btn.closest('.e-context-group');
                    var key = group ? group.getAttribute('data-context-group') : '';
                    if (!key || !Object.prototype.hasOwnProperty.call(state.context, key)) return;
                    state.context[key] = btn.getAttribute('data-context-value') || '';
                    syncContextUI();
                });
            });
            var contextTruth = $('#contextTruth');
            if (contextTruth) contextTruth.addEventListener('change', function () {
                state.context.truthConfirmed = !!contextTruth.checked;
                var ce = $('#startContextError');
                if (ce) ce.textContent = '';
                updateContextNext();
            });
            var contextNote = $('#contextNote');
            if (contextNote) contextNote.addEventListener('input', function () {
                state.context.note = contextNote.value.slice(0, 160);
                var count = $('#contextNoteCount');
                if (count) count.textContent = String(state.context.note.length);
            });
            var contextNext = $('#contextNext');
            if (contextNext) contextNext.addEventListener('click', function () {
                if (!contextComplete()) {
                    var ce = $('#startContextError');
                    if (ce) ce.textContent = '请完成以上四项前情，并勾选「以上信息来自真实情况」。';
                    return;
                }
                setModalStep('confirm');
                var sc = $('#startConsent');
                if (sc) { try { sc.focus({ preventScroll: true }); } catch (e) { } }
            });
            var backToContext = $('#startBackToContext');
            if (backToContext) backToContext.addEventListener('click', function () { setModalStep('context'); });
            modal.addEventListener('click', function (e) {
                var edit = e.target.closest ? e.target.closest('[data-context-edit]') : null;
                if (edit) { e.preventDefault(); setModalStep('context'); }
            });
            var consent = $('#startConsent');
            if (consent) consent.addEventListener('change', function () { var c = $('#startConfirm'); if (c) c.disabled = !consent.checked; });
            var confirmBtn = $('#startConfirm');
            if (confirmBtn) confirmBtn.addEventListener('click', submitStart);
            modal.addEventListener('keydown', function (e) {
                if (e.key === 'Escape') { e.preventDefault(); closeStartModal(); return; }
                var radio = e.target.closest ? e.target.closest('.e-context-opt') : null;
                if (radio && ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].indexOf(e.key) >= 0) {
                    var group = radio.closest('.e-context-group');
                    var radios = group ? $$('.e-context-opt', group) : [];
                    if (radios.length) {
                        e.preventDefault();
                        var idx = radios.indexOf(radio);
                        var nextIdx = idx;
                        if (e.key === 'Home') nextIdx = 0;
                        else if (e.key === 'End') nextIdx = radios.length - 1;
                        else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') nextIdx = (idx - 1 + radios.length) % radios.length;
                        else nextIdx = (idx + 1) % radios.length;
                        radios[nextIdx].click();
                        radios[nextIdx].focus();
                    }
                    return;
                }
                if (e.key === 'Tab') {
                    var focusables = $$('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])', modal).filter(function (el) { return el.offsetParent !== null; });
                    if (!focusables.length) return;
                    var first = focusables[0], last = focusables[focusables.length - 1];
                    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
                    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
                }
            });
        }
        document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeStartModal(); });

        // parallax on hero artwork (subtle)
        if (!reducedMotion && window.matchMedia('(pointer: fine)').matches) {
            var hero = $('.eidolon-hero');
            var art = $('.eidolon-hero__art img');
            var heroSide = $('.eidolon-hero__side');
            if (hero && art) {
                var raf = null;
                hero.addEventListener('mousemove', function (ev) {
                    if (raf) return;
                    raf = requestAnimationFrame(function () {
                        var r = hero.getBoundingClientRect();
                        var dx = (ev.clientX - r.left) / r.width - 0.5;
                        var dy = (ev.clientY - r.top) / r.height - 0.5;
                        art.style.transform = 'scale(1.055) translate3d(' + (-dx * 10).toFixed(1) + 'px,' + (-dy * 7).toFixed(1) + 'px,0)';
                        if (heroSide) heroSide.style.transform = 'translate3d(' + (dx * 7).toFixed(1) + 'px,' + (dy * 5).toFixed(1) + 'px,0)';
                        raf = null;
                    });
                });
                hero.addEventListener('mouseleave', function () {
                    art.style.transform = '';
                    if (heroSide) heroSide.style.transform = '';
                });
            }
        }

        loadOverview();
        window.addEventListener('pageshow', function (ev) { if (ev.persisted) loadOverview(); });
    }

    // ============================================================
    // SPECTRUM
    // ============================================================
    function initSpectrum() {
        $$('.e-stars').forEach(initStars);
        initReveal();
        var grid = $('#spectrumGrid');
        if (!grid) return;
        var cards = $$('.e-wall-card', grid);
        var filters = $$('.e-filter-btn');
        var search = $('#spectrumSearch');
        var countEl = $('#spectrumResultCount');
        var empty = $('#spectrumNoMatch');
        var selected = { EI: '', SN: '', TF: '', JP: '' };

        function apply() {
            var term = (search && search.value ? search.value : '').trim().toLowerCase();
            var shown = 0;
            cards.forEach(function (card) {
                var type = card.getAttribute('data-type') || '';
                var hay = (card.getAttribute('data-search') || '').toLowerCase();
                var ok = true;
                Object.keys(selected).forEach(function (axis) {
                    if (selected[axis] && type.indexOf(selected[axis]) === -1) ok = false;
                });
                if (ok && term && hay.indexOf(term) === -1) ok = false;
                card.classList.toggle('is-hidden', !ok);
                if (ok) shown++;
            });
            if (countEl) countEl.textContent = '正在显示 ' + shown + ' / ' + cards.length + ' 位探索者';
            if (empty) empty.hidden = shown !== 0;
            grid.style.display = shown === 0 ? 'none' : '';
        }

        filters.forEach(function (btn) {
            btn.addEventListener('click', function () {
                var axis = btn.getAttribute('data-axis');
                var letter = btn.getAttribute('data-letter') || '';
                if (axis && Object.prototype.hasOwnProperty.call(selected, axis)) {
                    selected[axis] = letter;
                    $$('.e-filter-btn[data-axis="' + axis + '"]').forEach(function (b) { b.classList.toggle('is-active', b === btn); });
                }
                apply();
            });
        });
        if (search) search.addEventListener('input', apply);
        apply();
    }

    // ============================================================
    // ME PAGE
    // ============================================================
    function initMe() {
        var root = $('#eidolonMe');
        if (!root) return;
        $$('.e-stars', root).forEach(initStars);
        initReveal();
        var state = { overview: null, busy: false };
        var skeleton = $('#meSkeleton');
        var content = $('#meContent');
        var deleteModal = $('#meDeleteModal');

        function openDeleteModal() {
            if (!deleteModal) return;
            state.lastFocus = document.activeElement;
            deleteModal.classList.add('is-open');
            deleteModal.setAttribute('aria-hidden', 'false');
            document.body.style.overflow = 'hidden';
            setTimeout(function () { var b = deleteModal.querySelector('[data-close-delete]'); if (b) try { b.focus(); } catch (e) { } }, 200);
        }
        function closeDeleteModal() {
            if (!deleteModal || !deleteModal.classList.contains('is-open')) return;
            deleteModal.classList.remove('is-open');
            deleteModal.setAttribute('aria-hidden', 'true');
            document.body.style.overflow = '';
            if (state.lastFocus && state.lastFocus.focus) { try { state.lastFocus.focus({ preventScroll: true }); } catch (e) { } }
        }

        function render() {
            var ov = state.overview || {};
            var titles = ov.titles || [];
            var profile = ov.profile || {};
            var settings = ov.settings || {};
            var quota = ov.quota || {};
            var history = ov.history || [];
            var active = ov.activeSession;
            var latest = ov.latestReport;
            var unlock = ov.unlock || {};
            var equipped = null;
            titles.forEach(function (t) { if (t.isEquipped) equipped = t; });
            if (!equipped && profile.equippedTitleId != null) {
                titles.forEach(function (t) { if (t.id === profile.equippedTitleId) equipped = t; });
            }
            if (!equipped && titles.length) equipped = titles[0];
            var visibility = profile.visibility || settings.defaultVisibility || 'public';

            // --- identity ---
            var idEl = $('#meIdentity');
            if (idEl) {
                var html = '<div class="e-me-card__head"><div><div class="e-me-card__eyebrow">IDENTITY</div><h3 class="e-me-card__title">我的星图档案</h3></div><span class="e-status-pill ' + (ov.isAdmin ? 'e-status-pill--gold' : '') + '">' + (ov.isAdmin ? '👑 管理员' : '✦ 星图旅人') + '</span></div>';
                html += '<div class="e-me-identity"><div class="e-me-avatar">' + esc((ov.username || '探').charAt(0).toUpperCase()) + '</div><div class="e-me-identity__main">';
                html += '<div class="e-me-identity__name">' + esc(ov.username || '探索者') + '</div>';
                if (equipped) {
                    html += '<div class="e-me-identity__title">' + esc(equipped.title) + '<small>' + esc(equipped.mbtiType) + '</small></div>';
                    html += '<div class="e-me-identity__meta"><span class="e-rarity-pill rarity-' + esc((equipped.rarity || 'R').toLowerCase()) + '">' + esc(equipped.rarityLabel || equipped.rarity) + '</span><span class="e-status-pill">' + (equipped.source === 'admin' ? '管理员授予' : '星图认证') + '</span>' + (equipped.source === 'admin' && equipped.note ? '<span class="e-status-pill e-status-pill--gold">' + esc(equipped.note) + '</span>' : '') + '</div>';
                    html += '<div class="e-me-identity__sub">' + esc(equipped.tagline || '') + ' · ' + esc(equipped.awardedAtLabel || fmtDate(equipped.awardedAt)) + ' 点亮</div>';
                } else {
                    html += '<div class="e-me-identity__title" style="font-size:1.25rem;color:var(--e-muted);">还没有点亮的头衔</div>';
                    html += '<p class="e-me-identity__empty">完成第一次探索后，你的专属头衔会出现在这里，并可选择让所有人看见。 <a href="/Mbti">去开启人格星图 →</a></p>';
                }
                html += '</div></div>';
                if (titles.length) {
                    var disabled = settings.allowTitleVisibility === false;
                    html += '<div class="e-me-visibility"><label for="meVisibility">头衔展示范围</label><select id="meVisibility" class="e-me-select"' + (disabled ? ' disabled' : '') + '>' +
                        '<option value="public"' + (visibility === 'public' ? ' selected' : '') + '>所有人可见（首页 + 成员光谱）</option>' +
                        '<option value="members"' + (visibility === 'members' ? ' selected' : '') + '>仅登录用户可见</option>' +
                        '<option value="private"' + (visibility === 'private' ? ' selected' : '') + '>仅自己可见</option>' +
                        '</select></div>';
                    html += '<p class="e-me-hint">' + (disabled ? '管理员暂时关闭了可见范围自定义，当前所有头衔仅支持所有人可见。' : '默认所有人可见。完整报告与逐题答案永远不会展示在公开页面。修改后立即生效。') + '</p>';
                }
                idEl.innerHTML = html;
            }

            // --- titles ---
            var titlesEl = $('#meTitles');
            if (titlesEl) {
                var th = '<div class="e-me-card__head"><div><div class="e-me-card__eyebrow">MY CELESTIAL NAMES</div><h3 class="e-me-card__title">已收集的头衔 <span style="font-family:var(--e-mono);font-size:.66rem;color:var(--e-gold);letter-spacing:.1em;">' + titles.length + '</span></h3></div><a href="/Mbti/Spectrum" class="e-text-link">成员光谱 →</a></div>';
                if (!titles.length) {
                    th += '<p class="e-me-empty">还没有头衔。完成标准版、完整版或 AI 智能体探索，就能点亮属于你的星名。</p>';
                } else {
                    th += '<p class="e-me-card__desc">佩戴一枚头衔，它会取代当前展示的名称出现在公开光谱中。你可以随时切换，或把展示范围设为仅自己可见。</p><div class="e-me-titles-list">';
                    titles.forEach(function (t) {
                        var isEq = equipped && equipped.id === t.id;
                        th += '<div class="e-me-title-item rarity-' + esc((t.rarity || 'R').toLowerCase()) + (isEq ? ' is-equipped' : '') + '">' +
                            '<span class="e-me-title-item__badge">' + esc(t.mbtiType) + '</span>' +
                            '<div class="e-me-title-item__main"><div class="e-me-title-item__name">' + esc(t.title) + '</div><div class="e-me-title-item__meta">' + esc(t.rarityLabel || t.rarity) + ' · ' + esc(t.source === 'admin' ? '管理员授予' : (t.subtitle || '星图认证')) + ' · ' + esc(t.awardedAtLabel || fmtDate(t.awardedAt)) + '</div></div>' +
                            '<div class="e-me-title-item__actions">' + (isEq ? '<span class="e-btn e-btn--tiny is-active" aria-current="true">佩戴中</span>' : '<button type="button" class="e-btn e-btn--tiny" data-equip="' + esc(t.id) + '">佩戴这枚</button>') + '</div>' +
                            '</div>';
                    });
                    th += '</div>';
                }
                titlesEl.innerHTML = th;
            }

            // --- history ---
            var histEl = $('#meHistory');
            if (histEl) {
                var doneCount = history.filter(function (h) { return (h.status || 'completed') === 'completed' && !h.isTerminated; }).length;
                var termCount = history.filter(function (h) { return h.isTerminated || h.status === 'terminated'; }).length;
                var hh = '<div class="e-me-card__head"><div><div class="e-me-card__eyebrow">STAR LOG</div><h3 class="e-me-card__title">探索记录</h3></div><span class="e-status-pill">' + doneCount + ' 次已完成' + (termCount ? ' · ' + termCount + ' 次终止' : '') + '</span></div>';
                if (!history.length) {
                    hh += '<p class="e-me-empty">这里还没有点亮的记录。你的每一次探索都会留下独一无二的星图。 <a href="/Mbti">开始第一次探索 →</a></p>';
                } else {
                    hh += '<div class="e-me-history">';
                    history.forEach(function (h) {
                        if (h.isTerminated || h.status === 'terminated') {
                            hh += '<a class="e-history-row e-history-row--terminated" href="' + esc(h.terminatedUrl || ('/Mbti/Terminated/' + encodeURIComponent(h.publicId))) + '">' +
                                '<span class="e-history-row__seal">!</span>' +
                                '<div class="e-history-row__main"><div class="e-history-row__title">本次探索已终止<small>' + esc(h.modeLabel || '') + '</small></div><div class="e-history-row__meta">' + esc(fmtDate(h.terminatedAt || h.completedAt)) + ' · ' + esc(h.terminationTitle || 'AI 行为风控') + ' · 本次次数已扣除</div></div>' +
                                '<div class="e-history-row__score">已终止<b>—</b></div>' +
                                '<span class="e-history-row__arrow">→</span></a>';
                            return;
                        }
                        hh += '<a class="e-history-row" href="/Mbti/Report/' + encodeURIComponent(h.publicId) + '">' +
                            '<span class="e-history-row__seal">' + esc(h.mbtiType || '????') + '</span>' +
                            '<div class="e-history-row__main"><div class="e-history-row__title">' + esc(h.title || '人格星图') + '<small>' + esc(h.modeLabel || '') + '</small></div><div class="e-history-row__meta">' + esc(fmtDate(h.completedAt)) + ' · ' + esc(h.validityLabel || '') + ' · ' + esc(h.engine === 'deepseek' ? 'AI 深度共创' : '心象推演引擎') + '</div></div>' +
                            '<div class="e-history-row__score">可信度<b>' + esc(h.validityScore) + '</b></div>' +
                            '<span class="e-history-row__arrow">→</span></a>';
                    });
                    hh += '</div>';
                }
                histEl.innerHTML = hh;
            }

            // --- quota ---
            var qEl = $('#meQuota');
            if (qEl) {
                var unlimited = !!quota.unlimited;
                var limit = Math.max(0, Number(quota.limit) || 0);
                var remaining = unlimited ? 0 : Math.max(0, Number(quota.remaining) || 0);
                var pct = unlimited ? 100 : (limit > 0 ? Math.round((remaining / limit) * 100) : 0);
                var qh = '<div class="e-me-card__head"><div><div class="e-me-card__eyebrow">WEEKLY PASS</div><h3 class="e-me-card__title">本周探索次数</h3></div></div>' +
                    '<div class="e-me-quota"><div class="e-me-quota__ring" style="--p:' + pct + '"><div class="e-me-quota__ring-inner"><strong>' + (unlimited ? '∞' : esc(remaining)) + '</strong><span>' + (unlimited ? '不限' : '剩余') + '</span></div></div>' +
                    '<div class="e-me-quota__text"><h4>' + (unlimited ? '管理员不限次数' : ('本周已用 ' + esc(quota.used) + ' / ' + esc(quota.limit) + ' 次')) + '</h4><p>' +
                    (unlimited ? '你可以自由体验任意版本；AI 智能体无需星钥。' : ('下一次重置：<span class="hl">' + esc(fmtDate(quota.nextResetAt)) + '</span><br>完成基础测评后获得 1 枚 AI 星钥，AI 版正常完成不占用基础次数；若被 AI 风控异常终止，本次次数仍会扣除。')) +
                    (quota.isOverride ? '<br><span class="hl">管理员为你设置了专属配额' + (quota.note ? '：' + esc(quota.note) : '') + '</span>' : '') +
                    '</p></div></div>';
                if (active) {
                    qh += '<div class="e-me-quick"><a class="e-btn e-btn--gold" href="/Mbti/Test/' + encodeURIComponent(active.publicId) + '">继续未完成的 ' + esc(active.modeLabel) + '（' + esc(active.answered) + '/' + esc(active.planned) + '）→</a></div>';
                } else {
                    qh += '<div class="e-me-quick"><a class="e-btn e-btn--gold" href="/Mbti">前往人格星图 →</a><a class="e-btn e-btn--ghost" href="/Mbti/Spectrum">成员光谱</a></div>';
                }
                qEl.innerHTML = qh;
            }

            // --- latest + unlock ---
            var lEl = $('#meLatest');
            if (lEl) {
                var lh = '<div class="e-me-card__head"><div><div class="e-me-card__eyebrow">LATEST LIGHT</div><h3 class="e-me-card__title">最近一次点亮</h3></div></div>';
                if (latest) {
                    lh += '<div class="e-me-latest__card"><div style="flex:1;min-width:0;"><div class="e-me-latest__type">' + esc(latest.mbtiType) + ' · ' + esc(latest.modeLabel) + '</div><div class="e-me-latest__title">' + esc(latest.title) + '</div><div class="e-me-latest__meta">' + esc(fmtDate(latest.completedAt)) + ' · 可信度 ' + esc(latest.validityScore) + '</div></div></div>' +
                        '<div class="e-me-quick"><a class="e-btn e-btn--gold" href="/Mbti/Report/' + encodeURIComponent(latest.publicId) + '">查看完整报告 →</a></div>';
                } else {
                    lh += '<p class="e-me-empty">还没有点亮的报告。第一张人格星图，等你亲手展开。 <a href="/Mbti">去开始 →</a></p>';
                }
                var unlockHtml;
                if (ov.isAdmin) unlockHtml = '<div class="e-me-latest__meta" style="margin-top:.9rem;padding-top:.8rem;border-top:1px solid rgba(255,255,255,.06);">✦ 管理员可直接开启 AI 智能体，不受星钥限制。</div>';
                else if (unlock.available) unlockHtml = '<div class="e-me-latest__meta" style="margin-top:.9rem;padding-top:.8rem;border-top:1px solid rgba(255,255,255,.06);">✦ AI 星钥已就绪' + (unlock.expiresAt ? '，有效期至 <span class="hl">' + esc(fmtDate(unlock.expiresAt)) + '</span>' : '') + '。前往人格星图开启 AI 超维探索。</div>';
                else unlockHtml = '<div class="e-me-latest__meta" style="margin-top:.9rem;padding-top:.8rem;border-top:1px solid rgba(255,255,255,.06);">✦ AI 星钥：' + esc(unlock.reason || '完成标准版或完整版后解锁。') + '</div>';
                lEl.innerHTML = lh + unlockHtml;
            }

            // --- privacy ---
            var pEl = $('#mePrivacy');
            if (pEl) {
                pEl.innerHTML = '<div class="e-me-card__head"><div><div class="e-me-card__eyebrow">YOUR DATA, YOUR RULES</div><h3 class="e-me-card__title">隐私与数据权利</h3></div></div>' +
                    '<div class="e-privacy-row"><span>导出我的全部测评数据</span><a href="/api/mbti/me/export" download>下载 JSON ↓</a></div>' +
                    '<div class="e-privacy-row"><span>隐私声明</span><a href="/Mbti/Privacy">查看 →</a></div>' +
                    '<div class="e-privacy-row"><span>免责声明</span><a href="/Mbti/Disclaimer">查看 →</a></div>' +
                    '<div class="e-privacy-row"><span>AI 解读与可信度说明</span><a href="/Mbti/Disclaimer#ai">查看 →</a></div>' +
                    '<div class="e-me-danger-zone"><button type="button" class="e-btn e-btn--danger" data-me-delete>删除我的全部测评数据</button></div>' +
                '<p class="e-me-hint">删除后，你的所有报告、逐题答案、头衔（并从成员光谱移除）、AI 日志与同意记录都将从你的账户中永久移除，无法恢复；<b>本周已用次数不会重置</b>，AI 星钥解锁资格也会失效。为安全审计与防滥用，管理员仍会保留相关记录；不会删除你的站点账号。</p>';
            }
        }

        async function load(showSkeleton) {
            if (showSkeleton) {
                if (skeleton) skeleton.hidden = false;
                if (content) content.hidden = true;
            }
            try {
                var ov = await api('/api/mbti/overview');
                if (!ov || !ov.loggedIn) { location.href = '/Auth/Login?returnUrl=' + encodeURIComponent('/Mbti/Me'); return; }
                state.overview = ov;
                render();
                if (skeleton) skeleton.hidden = true;
                if (content) content.hidden = false;
            } catch (e) {
                if (skeleton) {
                    skeleton.hidden = false;
                    skeleton.innerHTML = '<div class="e-me-card" style="grid-column:1/-1;"><p class="e-me-empty">读取你的星图档案失败：' + esc(e.message || '请稍后重试') + '</p><div class="e-me-quick"><button type="button" class="e-btn e-btn--gold" data-me-retry>重新加载</button></div></div>';
                }
                if (content) content.hidden = true;
            }
        }

        // equip
        async function equip(titleId) {
            if (state.busy) return;
            state.busy = true;
            var sel = $('#meVisibility');
            var vis = sel ? sel.value : (state.overview && state.overview.profile ? state.overview.profile.visibility : 'public');
            try {
                var res = await api('/api/mbti/me/profile', { method: 'POST', body: JSON.stringify({ equippedTitleId: Number(titleId), visibility: vis }) });
                if (res.success) { toast(res.message || '头衔已佩戴', 'success'); await load(false); }
                else toast(res.message || '佩戴失败', 'error');
            } catch (e) { toast(e.message || '网络错误，请稍后重试', 'error'); }
            finally { state.busy = false; }
        }

        async function changeVisibility(value) {
            if (state.busy) return;
            state.busy = true;
            try {
                var res = await api('/api/mbti/me/profile', { method: 'POST', body: JSON.stringify({ visibility: value }) });
                if (res.success) { toast(res.message || '展示范围已更新', 'success'); await load(false); }
                else { toast(res.message || '设置失败', 'error'); await load(false); }
            } catch (e) { toast(e.message || '网络错误，请稍后重试', 'error'); await load(false); }
            finally { state.busy = false; }
        }

        async function confirmDelete() {
            if (state.busy) return;
            state.busy = true;
            var btn = deleteModal ? deleteModal.querySelector('[data-delete-confirm]') : null;
            if (btn) { btn.disabled = true; btn.textContent = '正在删除…'; }
            try {
                var res = await api('/api/mbti/me/data', { method: 'DELETE' });
                if (res.success) {
                    toast(res.message || '测评数据已删除', 'success');
                    closeDeleteModal();
                    await load(true);
                } else {
                    toast(res.message || '删除失败，请稍后重试', 'error');
                }
            } catch (e) {
                toast(e.message || '网络错误，请稍后重试', 'error');
            } finally {
                state.busy = false;
                if (btn) { btn.disabled = false; btn.textContent = '确认删除我的测评数据'; }
            }
        }

        // events
        document.addEventListener('click', function (e) {
            if (!root.contains(e.target)) return;
            var equipBtn = e.target.closest('[data-equip]');
            if (equipBtn) { e.preventDefault(); equip(equipBtn.getAttribute('data-equip')); return; }
            var delBtn = e.target.closest('[data-me-delete]');
            if (delBtn) { e.preventDefault(); openDeleteModal(); return; }
            var retryBtn = e.target.closest('[data-me-retry]');
            if (retryBtn) { e.preventDefault(); load(true); return; }
            if (deleteModal && deleteModal.contains(e.target)) {
                if (e.target.closest('[data-delete-confirm]')) { e.preventDefault(); confirmDelete(); return; }
                if (e.target.closest('[data-close-delete]')) { e.preventDefault(); closeDeleteModal(); return; }
            }
        });
        content.addEventListener('change', function (e) {
            if (e.target && e.target.id === 'meVisibility') changeVisibility(e.target.value);
        });
        document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeDeleteModal(); });

        load(true);
    }

    // ============================================================
    // boot
    // ============================================================
    function boot() {
        document.body.classList.add('eidolon-js');
        if ($('#eidolonLanding')) {
            document.body.classList.add('eidolon-body');
            initLanding();
        } else if ($('#eidolonSpectrum')) {
            document.body.classList.add('eidolon-body');
            initSpectrum();
        } else if ($('#eidolonMe')) {
            document.body.classList.add('eidolon-body');
            initMe();
        } else {
            // Homepage showcase
            $$('.e-stars').forEach(initStars);
            initReveal();
        }
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
    else boot();
})();
