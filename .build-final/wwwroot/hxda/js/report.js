/* ============================================================
   回响档案 · 玩家上报 + 干预执行 + WebSocket
   文件：wwwroot/hxda/js/report.js
   依赖：storage.js
   ============================================================ */

(function () {
    'use strict';

    var API = '/api/hxda';

    function getPlayerId() {
        var id = Store.get('hxda_player_id', '');
        if (!id) {
            id = 'p_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8);
            Store.set('hxda_player_id', id);
        }
        return id;
    }

    /* ============ 上报玩家 ============ */
    function report() {
        var data = {
            id: getPlayerId(),
            visitorName: Store.get('visitor_name', ''),
            realName: Store.get('gate_signature_name', ''),
            signatureImage: Store.get('gate_signature_image', ''),
            signatureDate: Store.get('gate_signature_date', ''),
            adminLoggedIn: Store.get('admin_logged_in', false),
            onlineOverride: Store.get('online_override', ''),
            attention: Store.get('attention', 0),
            refreshCount: Store.get('refresh_count', 0),
            tabSwitches: Store.get('tab_switches', 0),
            searchCount: Store.get('search_count', 0),
            nodeRead: JSON.stringify(Store.get('node_read', [])),
            pmMessages: JSON.stringify(Store.get('pm_messages', [])),
            endingsSeen: JSON.stringify(Store.get('ending_all_seen', [])),
            currentPage: location.pathname,
            gatePassed: Store.get('gate_passed', false),
            gateSignatureName: Store.get('gate_signature_name', '')
        };

        fetch(API + '/report', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(data)
        }).catch(function () { });
    }

    /* ============ 上报事件 ============ */
    function reportEvent(type, data) {
        fetch(API + '/event', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                playerId: getPlayerId(),
                type: type,
                data: typeof data === 'string' ? data : JSON.stringify(data)
            })
        }).catch(function () { });
    }

    /* ============ 定时上报 ============ */
    setInterval(report, 30000);
    report();

    window.addEventListener('beforeunload', function () {
        try {
            navigator.sendBeacon(API + '/report',
                new Blob([JSON.stringify({
                    id: getPlayerId(),
                    currentPage: '/exit',
                    lastSeenAt: new Date().toISOString()
                })], { type: 'application/json' }));
        } catch (e) { }
    });

    /* ============ 干预轮询（降级） ============ */
    function poll() {
        fetch(API + '/poll?playerId=' + getPlayerId())
            .then(function (r) { return r.json(); })
            .then(function (data) {
                if (data && data.commands) data.commands.forEach(executeCommand);
            })
            .catch(function () { });
    }
    setInterval(poll, 15000);

    /* ============ 干预执行 ============ */
    var _fx = { ctx: null };

    function fxCtx() {
        if (_fx.ctx) return _fx.ctx;
        try { _fx.ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { }
        return _fx.ctx;
    }

    function fxRand(arr) { return arr[Math.floor(Math.random() * arr.length)]; }

    function fxScream() {
        var ctx = fxCtx();
        if (!ctx) return;
        try {
            var t = ctx.currentTime;
            var osc = ctx.createOscillator();
            var gain = ctx.createGain();
            osc.type = 'sawtooth';
            osc.frequency.setValueAtTime(700, t);
            osc.frequency.exponentialRampToValueAtTime(1800, t + 0.12);
            osc.frequency.exponentialRampToValueAtTime(240, t + 0.45);
            gain.gain.setValueAtTime(0.001, t);
            gain.gain.exponentialRampToValueAtTime(0.65, t + 0.03);
            gain.gain.exponentialRampToValueAtTime(0.001, t + 0.55);
            osc.connect(gain); gain.connect(ctx.destination);
            osc.start(t); osc.stop(t + 0.55);
        } catch (e) { }
    }

    function fxShriek() {
        var ctx = fxCtx();
        if (!ctx) return;
        try {
            var t = ctx.currentTime;
            var osc = ctx.createOscillator();
            var gain = ctx.createGain();
            osc.type = 'sine';
            osc.frequency.setValueAtTime(1200, t);
            osc.frequency.exponentialRampToValueAtTime(5200, t + 0.5);
            osc.frequency.exponentialRampToValueAtTime(180, t + 0.9);
            gain.gain.setValueAtTime(0.001, t);
            gain.gain.exponentialRampToValueAtTime(0.38, t + 0.02);
            gain.gain.exponentialRampToValueAtTime(0.001, t + 1);
            osc.connect(gain); gain.connect(ctx.destination);
            osc.start(t); osc.stop(t + 1);
        } catch (e) { }
    }

    function fxOverlay(html, css) {
        var d = document.createElement('div');
        d.style.cssText = css;
        if (html) d.innerHTML = html;
        document.body.appendChild(d);
        return d;
    }

    function fxJumpScare(img) {
        var images = [
            '/images/horror/face1.png', '/images/horror/face2.png', '/images/horror/face3.png',
            '/images/horror/skull.png', '/images/horror/demon.png', '/images/horror/scream.png',
            '/images/horror/blood_eyes.png', '/images/horror/wisp.svg', '/images/horror/smile.svg',
            '/images/horror/hollow.svg',
            '/hxda/img/glitch_face.jpg', '/hxda/img/look_back.jpg', '/hxda/img/remembered.jpg',
            '/hxda/img/page43.jpg', '/hxda/img/404_bg.jpg', '/hxda/img/hand_2.png'
        ];
        if (img && img !== 'random') {
            images = [(img.indexOf('/') !== -1 ? img : '/images/horror/' + img)];
        }
        var src = fxRand(images);
        var overlay = fxOverlay('', 'position:fixed;inset:0;z-index:9999999;background:#000;display:flex;align-items:center;justify-content:center;pointer-events:none;overflow:hidden;');
        var im = document.createElement('img');
        im.src = src;
        im.style.cssText = 'width:100vw;height:100vh;object-fit:cover;filter:contrast(1.4) brightness(0.6) saturate(1.25);';
        im.onerror = function () {
            im.style.display = 'none';
            overlay.innerHTML = '<div style="color:#a00;font-size:18vw;font-weight:900;font-family:Courier New,monospace;text-shadow:0 0 60px #a00;">回 头</div>';
        };
        overlay.appendChild(im);
        fxScream();
        if (window.GameAudio) GameAudio.once('static', { volume: 0.3 });
        var start = Date.now();
        var shake = setInterval(function () {
            var e = (Date.now() - start) / 320;
            if (e >= 1) { clearInterval(shake); overlay.remove(); return; }
            overlay.style.transform = 'translate(' + ((Math.random() - 0.5) * 28) + 'px,' + ((Math.random() - 0.5) * 28) + 'px) scale(' + (1 + Math.random() * 0.07) + ')';
        }, 30);
    }

    function fxBlood() {
        var c = document.createElement('canvas');
        c.width = window.innerWidth; c.height = window.innerHeight;
        c.style.cssText = 'position:fixed;inset:0;z-index:9999996;pointer-events:none;';
        document.body.appendChild(c);
        var ctx = c.getContext('2d');
        var drops = [];
        for (var i = 0; i < 16; i++) {
            drops.push({ x: Math.random() * c.width, y: -30 - Math.random() * c.height, len: 40 + Math.random() * 150, w: 2 + Math.random() * 6, sp: 4 + Math.random() * 6 });
        }
        var start = Date.now();
        (function frame() {
            var e = (Date.now() - start) / 3200;
            if (e >= 1) { c.remove(); return; }
            ctx.clearRect(0, 0, c.width, c.height);
            ctx.fillStyle = 'rgba(110,0,0,0.6)'; ctx.fillRect(0, 0, c.width, 6);
            ctx.fillStyle = 'rgba(130,0,0,0.75)';
            for (var i = 0; i < drops.length; i++) {
                var d = drops[i];
                d.y += d.sp;
                if (d.y > c.height) { d.y = -30 - Math.random() * c.height; d.x = Math.random() * c.width; }
                ctx.fillRect(d.x, d.y, d.w, d.len);
            }
            requestAnimationFrame(frame);
        })();
    }

    function fxSignal() {
        var s = fxOverlay('', 'position:fixed;inset:0;z-index:9999999;pointer-events:none;background:repeating-linear-gradient(0deg,#000 0px,#000 2px,#fff 2px,#fff 3px,#000 3px,#000 5px);mix-blend-mode:screen;opacity:0.9;');
        if (window.GameAudio) GameAudio.once('static', { volume: 0.35 });
        setTimeout(function () { s.remove(); }, 420);
    }

    function fxNegative() {
        document.body.style.filter = 'invert(1) hue-rotate(90deg)';
        setTimeout(function () { document.body.style.filter = ''; }, 200);
    }

    function fxFakeCrash() {
        var d = fxOverlay('', 'position:fixed;inset:0;z-index:9999999;background:#0a7bff;color:#fff;font-family:"Segoe UI",Arial,sans-serif;padding:8vh 8vw;pointer-events:none;');
        d.innerHTML =
            '<div style="font-size:8rem;">:(</div>' +
            '<div style="font-size:1.6rem;margin-top:1rem;">你的电脑遇到问题，需要重新启动。</div>' +
            '<div style="font-size:1rem;margin-top:0.6rem;color:rgba(255,255,255,0.85);">我们只收集某些错误信息，然后为你重新启动。</div>' +
            '<div style="font-size:1rem;margin-top:2rem;color:rgba(255,255,255,0.7);"><span id="fxCrashPct">0% 完成</span></div>';
        if (window.GameAudio) GameAudio.once('static', { volume: 0.25 });
        var pct = 0;
        var iv = setInterval(function () {
            pct += 3 + Math.random() * 8;
            var p = Math.floor(Math.min(100, pct));
            var el = document.getElementById('fxCrashPct');
            if (el) el.textContent = p + '% 完成';
            if (p >= 100) { clearInterval(iv); setTimeout(function () { d.remove(); }, 350); }
        }, 110);
    }

    function fxFakeCamera() {
        var d = fxOverlay('', 'position:fixed;inset:0;z-index:9999999;background:#000;pointer-events:none;overflow:hidden;');
        var c = document.createElement('canvas');
        c.width = window.innerWidth; c.height = window.innerHeight;
        c.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;';
        d.appendChild(c);
        var rec = fxOverlay('● REC 00:00:13', 'position:absolute;top:18px;left:18px;color:#f00;font-family:"Courier New",monospace;font-size:16px;z-index:2;');
        d.appendChild(rec);
        var ts = fxOverlay('CAM_03 · ' + new Date().toLocaleString(), 'position:absolute;bottom:18px;left:18px;color:rgba(255,255,255,0.4);font-family:"Courier New",monospace;font-size:12px;z-index:2;');
        d.appendChild(ts);
        var ctx = c.getContext('2d');
        var start = Date.now();
        var dur = 4600;
        (function frame() {
            var e = (Date.now() - start) / dur;
            if (e >= 1) { d.remove(); return; }
            ctx.fillStyle = '#050505'; ctx.fillRect(0, 0, c.width, c.height);
            for (var i = 0; i < 320; i++) {
                var g = Math.floor(Math.random() * 60);
                ctx.fillStyle = 'rgb(' + g + ',' + g + ',' + g + ')';
                ctx.fillRect(Math.random() * c.width, Math.random() * c.height, 1.5, 1.5);
            }
            ctx.save();
            ctx.filter = 'blur(18px)';
            var cx = c.width / 2 + Math.sin(Date.now() / 300) * 9;
            var cy = c.height * 0.62;
            var sc = 1 + Math.sin(Date.now() / 500) * 0.04;
            ctx.fillStyle = 'rgba(75,75,88,0.6)';
            ctx.beginPath(); ctx.arc(cx, cy - 92 * sc, 27 * sc, 0, Math.PI * 2); ctx.fill();
            ctx.beginPath(); ctx.ellipse(cx, cy, 42 * sc, 82 * sc, 0, 0, Math.PI * 2); ctx.fill();
            ctx.restore();
            requestAnimationFrame(frame);
        })();
    }

    function fxTextNodes() {
        var walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
            acceptNode: function (node) {
                var p = node.parentElement;
                if (p && !p.closest('script') && !p.closest('style') && node.textContent.trim().length > 2) return NodeFilter.FILTER_ACCEPT;
                return NodeFilter.FILTER_REJECT;
            }
        });
        var nodes = []; var n;
        while ((n = walker.nextNode())) nodes.push(n);
        return nodes;
    }

    function fxGlitchText() {
        var chars = '▓▒░█▀▄▌▐■□◢◣◤◥#%&@!?/\\|<>{}[]~☠';
        var nodes = fxTextNodes();
        if (!nodes.length) return;
        var count = 8 + Math.floor(Math.random() * 12);
        for (var i = 0; i < count; i++) {
            var t = fxRand(nodes);
            var orig = t.textContent;
            var glitched = '';
            for (var j = 0; j < orig.length; j++) {
                glitched += (orig[j] !== ' ' && orig[j] !== '\n' && Math.random() < 0.5) ? fxRand(chars.split('')) : orig[j];
            }
            t.textContent = glitched;
            (function (t, orig) { setTimeout(function () { t.textContent = orig; }, 1100 + Math.random() * 1500); })(t, orig);
        }
    }

    function fxEraseText() {
        var nodes = fxTextNodes();
        if (!nodes.length) return;
        var count = 6 + Math.floor(Math.random() * 10);
        for (var i = 0; i < count; i++) {
            var t = fxRand(nodes);
            var orig = t.textContent;
            (function (t, orig, i) {
                setTimeout(function () {
                    t.textContent = '';
                    setTimeout(function () { t.textContent = orig; }, 1800 + Math.random() * 2200);
                }, i * 160);
            })(t, orig, i);
        }
    }

    function fxManipulate(text) {
        var phrases = [
            '你 在 看 什 么', '别 看 了', '我 在 这 里', '回 头',
            '你 身 后 有 人', '你 的 名 字 我 记 得', '这 不 是 第 一 次',
            '你 已 经 来 过', '别 关 掉 这 个 窗 口', '我 看 得 见 你 的 屏 幕',
            '它 就 在 你 后 面', '快 跑', '你 就 是 下 一 个', '林 默 看 见 了'
        ];
        var msg = text || fxRand(phrases);

        /* 1) 悄悄改掉正文里一个词 */
        var nodes = fxTextNodes();
        if (nodes.length) {
            var t = fxRand(nodes);
            var orig = t.textContent;
            t.textContent = msg;
            t.parentElement.style.color = 'rgba(160,0,0,0.85)';
            (function (t, orig) { setTimeout(function () { t.textContent = orig; t.parentElement.style.color = ''; }, 2600); })(t, orig);
        }

        /* 2) 在页面随机处浮现极淡红字 */
        var f = document.createElement('div');
        f.textContent = msg;
        f.style.cssText =
            'position:fixed;left:' + (8 + Math.random() * 80) + '%;top:' + (8 + Math.random() * 80) + '%;' +
            'color:rgba(160,0,0,0.28);font-family:SimSun,serif;font-size:' + (18 + Math.random() * 22) + 'px;' +
            'font-weight:bold;letter-spacing:4px;z-index:9999998;pointer-events:none;' +
            'transform:rotate(' + (Math.random() * 40 - 20) + 'deg);';
        document.body.appendChild(f);
        setTimeout(function () { f.remove(); }, 3200);

        /* 3) 标题被改掉 */
        var oldTitle = document.title;
        document.title = msg.replace(/\s/g, '');
        setTimeout(function () { document.title = oldTitle; }, 2600);
    }

    function fxAutoType() {
        var inputs = document.querySelectorAll('input[type="text"], textarea');
        if (!inputs.length) return;
        var el = fxRand(Array.prototype.slice.call(inputs));
        var msgs = ['你是谁', '我看到你了', '不要回答', '救命', '我在你后面', '它来了'];
        var text = fxRand(msgs);
        var i = 0;
        try { el.focus(); } catch (e) { }
        var iv = setInterval(function () {
            i++;
            el.value = text.slice(0, i);
            if (i >= text.length) {
                clearInterval(iv);
                setTimeout(function () { el.value = ''; try { el.blur(); } catch (e) { } }, 2500);
            }
        }, 120);
    }

    function fxWhisper(text) {
        var d = document.createElement('div');
        d.style.cssText =
            'position:fixed;top:20%;left:50%;transform:translateX(-50%);' +
            'color:rgba(160,0,0,0.9);font-family:SimSun,serif;font-size:26px;' +
            'z-index:9999999;pointer-events:none;text-shadow:0 0 20px rgba(0,0,0,0.8);letter-spacing:0.2em;';
        d.textContent = text || '……';
        document.body.appendChild(d);
        setTimeout(function () { d.remove(); }, 4000);
    }

    function fxTitle(text) {
        var old = document.title;
        document.title = text || '回来了';
        setTimeout(function () { document.title = old; }, 2500);
    }

    function fxScare(level) {
        var lv = parseInt(level, 10) || 1;
        if (lv <= 1) {
            fxWhisper('我 在 这 里');
            fxTitle('你 在 看 什 么');
            document.body.style.cursor = 'none';
            setTimeout(function () { document.body.style.cursor = ''; }, 500);
            fxNegative();
        } else if (lv === 2) {
            fxJumpScare();
        } else {
            fxJumpScare();
            fxScream();
            setTimeout(function () { fxJumpScare(); fxSignal(); }, 900);
            setTimeout(function () { fxBlood(); fxShriek(); fxGlitchText(); }, 1800);
            setTimeout(function () { fxFakeCrash(); }, 2600);
            setTimeout(function () { fxEraseText(); fxAutoType(); fxNegative(); }, 3800);
        }
    }

    function executeCommand(cmd) {
        if (!cmd || !cmd.type) return;
        var type = String(cmd.type);
        var payload = cmd.payload;

        try {
            switch (type) {
                case 'glitch': document.body.style.filter = 'invert(1) hue-rotate(90deg)'; setTimeout(function () { document.body.style.filter = ''; }, 600); break;
                case 'static': fxSignal(); break;
                case 'whisper': fxWhisper(payload); break;
                case 'jumpscare': case '突脸': fxJumpScare(payload); break;
                case 'scare': case '吓人': fxScare(payload); break;
                case 'lin_message': case '接管林默':
                    if (window.PmController && window.PmController.addLinMessage) window.PmController.addLinMessage(payload);
                    else { var pend = Store.get('pm_pending_admin', []); pend.push(String(payload || '')); Store.set('pm_pending_admin', pend); }
                    break;
                case 'lin_image':
                    if (window.PmController && window.PmController.addLinImage) window.PmController.addLinImage(payload);
                    break;
                case 'manipulate': case '操控': fxManipulate(payload); break;
                case 'title': case '改标题': fxTitle(payload); break;
                case 'fake_camera': case '摄像头': fxFakeCamera(); break;
                case 'blood': case '血': fxBlood(); break;
                case 'scream_sound': case '尖叫': fxScream(); break;
                case 'shriek': case '尖啸': fxShriek(); break;
                case 'signal': case '信号': fxSignal(); break;
                case 'negative': case '反色': fxNegative(); break;
                case 'erase_text': case '抹除': fxEraseText(); break;
                case 'glitch_text': case '乱码': fxGlitchText(); break;
                case 'self_type': case '自动打字': fxAutoType(); break;
                case 'fake_crash': case '蓝屏': fxFakeCrash(); break;
                case 'redirect': window.location.href = payload; break;
                case 'alert': alert(payload || ''); break;
                case 'rename':
                    document.querySelectorAll('#userName, #userInfo').forEach(function (el) { if (el) el.innerHTML = '<b>' + (payload || '') + '</b>'; });
                    break;
                case 'audio': try { new Audio(payload).play().catch(function () { }); } catch (e) { } break;
                case 'attention_set':
                    var v = parseInt(payload, 10);
                    if (!isNaN(v)) Store.set('attention', v);
                    break;
                case 'lock':
                    document.body.style.pointerEvents = 'none';
                    setTimeout(function () { document.body.style.pointerEvents = ''; }, parseInt(payload, 10) || 3000);
                    break;
            }
        } catch (e) { }
    }

    /* ============ WebSocket ============ */
    var ws = null;
    function connectWs() {
        try {
            if (typeof signalR === 'undefined') return;
            ws = new signalR.HubConnectionBuilder()
                .withUrl('/hxdaHub')
                .withAutomaticReconnect()
                .build();

            ws.on('Command', function (cmd) { executeCommand(cmd); });

            ws.start().then(function () {
                ws.invoke('JoinPlayer', getPlayerId());
            }).catch(function () { });
        } catch (e) { }
    }
    connectWs();

    setInterval(function () {
        if (ws && ws.state === 'Connected') {
            ws.invoke('Heartbeat', getPlayerId()).catch(function () { });
        }
    }, 15000);

    /* ============ 暴露接口 ============ */
    window.HxdaReport = {
        report: report,
        event: reportEvent
    };
})();