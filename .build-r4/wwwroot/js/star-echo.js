/* 星轨回响 · Star Echo. No dependencies, no server-side state. */
(function () {
    'use strict';

    var root = document.getElementById('starEchoGame');
    if (!root) return;

    var padEls = Array.prototype.slice.call(root.querySelectorAll('.se-pad'));
    var board = document.getElementById('seBoard');
    var roundEl = document.getElementById('seRound');
    var roundFoot = document.getElementById('seRoundFoot');
    var scoreEl = document.getElementById('seScore');
    var bestEl = document.getElementById('seBest');
    var bestFoot = document.getElementById('seBestFoot');
    var shieldEl = document.getElementById('seShield');
    var shieldFoot = document.getElementById('seShieldFoot');
    var coreLabel = document.getElementById('seCoreLabel');
    var coreGlyph = document.getElementById('seCoreGlyph');
    var coreNote = document.getElementById('seCoreNote');
    var statusEl = document.getElementById('seStatus');
    var statusDot = document.getElementById('seStatusDot');
    var startBtn = document.getElementById('seStart');
    var startText = document.getElementById('seStartText');
    var replayBtn = document.getElementById('seReplay');
    var soundBtn = document.getElementById('seSound');
    var resultPanel = document.getElementById('seResult');
    var resultSigil = document.getElementById('seResultSigil');
    var resultKick = document.getElementById('seResultKick');
    var resultTitle = document.getElementById('seResultTitle');
    var resultText = document.getElementById('seResultText');
    var againBtn = document.getElementById('seAgain');
    var shareBtn = document.getElementById('seShare');
    var modeButtons = Array.prototype.slice.call(root.querySelectorAll('.se-mode'));
    var modeNote = document.getElementById('seModeNote');

    var PADS = [
        { name: '琥珀', note: 329.63 },
        { name: '晴空', note: 392.00 },
        { name: '朝霞', note: 493.88 },
        { name: '极光', note: 587.33 }
    ];
    var DAILY_TARGET = 12;
    var KEY_PREFIX = 'chrisHopper.starEcho.v1.';
    var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var selectedMode = 'free';
    var game = null;
    var runCounter = 0;
    var audioContext = null;
    var muted = false;
    var lastResult = null;

    try { muted = localStorage.getItem(KEY_PREFIX + 'muted') === '1'; } catch (e) { muted = false; }

    function wait(ms) {
        return new Promise(function (resolve) { window.setTimeout(resolve, ms); });
    }

    function pad2(n) { return String(n).padStart(2, '0'); }

    function todayKey() {
        var d = new Date();
        return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
    }

    function hashString(str) {
        var h = 2166136261;
        for (var i = 0; i < str.length; i++) {
            h ^= str.charCodeAt(i);
            h = Math.imul(h, 16777619);
        }
        return h >>> 0;
    }

    function mulberry32(seed) {
        var t = seed >>> 0;
        return function () {
            t += 0x6D2B79F5;
            var r = t;
            r = Math.imul(r ^ (r >>> 15), r | 1);
            r ^= r + Math.imul(r ^ (r >>> 7), r | 61);
            return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
        };
    }

    function emptyBest() { return { score: 0, rounds: 0 }; }

    function loadBest(mode) {
        try {
            var raw = localStorage.getItem(KEY_PREFIX + mode);
            if (!raw) return emptyBest();
            var parsed = JSON.parse(raw);
            if (!parsed || typeof parsed.score !== 'number') return emptyBest();
            if (mode === 'daily' && parsed.date !== todayKey()) return emptyBest();
            return parsed;
        } catch (e) { return emptyBest(); }
    }

    function recordBest(g) {
        var score = calcScore(g);
        var prev = loadBest(g.mode);
        var completed = g.mode === 'daily' && g.cleared >= DAILY_TARGET;
        var improved = score > (prev.score || 0) || (score === (prev.score || 0) && completed && !prev.completed);
        if (!improved) return;
        var data = {
            score: score,
            rounds: g.cleared,
            completed: completed
        };
        if (g.mode === 'daily') data.date = todayKey();
        try { localStorage.setItem(KEY_PREFIX + g.mode, JSON.stringify(data)); } catch (e) { /* private mode */ }
    }

    function calcScore(g) {
        if (!g) return 0;
        return g.cleared * 10 + Math.max(0, g.lives) * 3 + (g.mode === 'daily' && g.cleared >= DAILY_TARGET ? 20 : 0);
    }

    function setBoardMode(mode) {
        board.classList.remove('is-watching', 'is-listening', 'is-wrong');
        if (mode) board.classList.add('is-' + mode);
    }

    function setCore(label, glyph, note) {
        coreLabel.textContent = label;
        coreGlyph.textContent = glyph;
        coreNote.textContent = note;
    }

    function setStatus(text, tone) {
        statusEl.textContent = text;
        statusDot.className = 'se-status-dot' + (tone ? ' is-' + tone : '');
    }

    function updateUI() {
        var g = game;
        var active = g && g.phase !== 'done';
        if (!g) {
            roundEl.textContent = '—';
            roundFoot.textContent = selectedMode === 'daily' ? '今日目标 12 段' : '尚未启航';
            scoreEl.textContent = '0';
            shieldEl.textContent = '✦ ✦ ✦';
            shieldEl.classList.remove('is-low');
            shieldEl.setAttribute('aria-label', '还剩三枚星盾');
            shieldFoot.textContent = '答错会消耗一枚';
            replayBtn.disabled = true;
            startText.textContent = selectedMode === 'daily' ? '启航今日星图' : '开启星轨';
        } else {
            roundEl.textContent = g.round > 0 ? pad2(g.round) : '—';
            roundFoot.textContent = g.mode === 'daily' ? g.cleared + ' / ' + DAILY_TARGET + ' 已完成' : (g.round > 0 ? '星轨长度 · ' + g.round : '尚未启航');
            scoreEl.textContent = String(calcScore(g));
            shieldEl.textContent = g.lives > 0 ? new Array(g.lives + 1).join('✦ ') : '—';
            shieldEl.setAttribute('aria-label', '还剩 ' + g.lives + ' 枚星盾');
            shieldEl.classList.toggle('is-low', g.lives <= 1);
            shieldFoot.textContent = g.lives > 0 ? '答错会消耗一枚' : '星盾已耗尽';
            replayBtn.disabled = !(g.phase === 'playing' && g.accepting);
            if (g.phase === 'done') {
                startText.textContent = g.mode === 'daily' && g.cleared >= DAILY_TARGET ? '再走一遍今日航程' : '再听一遍星轨';
            } else {
                startText.textContent = '重新开始';
            }
        }
        var best = loadBest(selectedMode);
        bestEl.textContent = String(best.score || 0);
        if (!best.score) {
            bestFoot.textContent = selectedMode === 'daily' ? '今日尚未留下航程' : '等待第一束光';
        } else if (selectedMode === 'daily') {
            bestFoot.textContent = best.completed ? '今日已完成 · 最佳 ' + best.score + ' 分' : '今日最佳 · ' + (best.rounds || 0) + ' / ' + DAILY_TARGET + ' 段';
        } else {
            bestFoot.textContent = '最佳段位 · ' + (best.rounds || 0) + ' 段';
        }
    }

    function updateModeCopy() {
        modeButtons.forEach(function (btn) {
            var on = btn.dataset.mode === selectedMode;
            btn.classList.toggle('is-active', on);
            btn.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
        modeNote.textContent = selectedMode === 'daily'
            ? '今日航程：共 12 段，星图由今天的日期生成。这一天，所有人听见同一条星轨。'
            : '自由航行：没有终点，看看这一次能记住多长的星轨。';
    }

    /* ---------- sound ---------- */
    function ensureAudio() {
        if (muted) return null;
        var Ctor = window.AudioContext || window.webkitAudioContext;
        if (!Ctor) return null;
        try {
            if (!audioContext) audioContext = new Ctor();
            if (audioContext.state === 'suspended') audioContext.resume();
            return audioContext;
        } catch (e) { return null; }
    }

    function tone(index, seconds) {
        var ctx = ensureAudio();
        if (!ctx) return;
        var now = ctx.currentTime;
        var osc = ctx.createOscillator();
        var gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(PADS[index].note, now);
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.exponentialRampToValueAtTime(0.075, now + 0.025);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + Math.max(0.12, seconds));
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + Math.max(0.14, seconds) + 0.04);
    }

    function errorTone() {
        var ctx = ensureAudio();
        if (!ctx) return;
        try {
            var now = ctx.currentTime;
            var osc = ctx.createOscillator();
            var gain = ctx.createGain();
            osc.type = 'triangle';
            osc.frequency.setValueAtTime(196, now);
            osc.frequency.exponentialRampToValueAtTime(116, now + 0.24);
            gain.gain.setValueAtTime(0.050, now);
            gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start(now);
            osc.stop(now + 0.3);
        } catch (e) { /* ignore audio errors */ }
    }

    function updateSoundButton() {
        soundBtn.setAttribute('aria-pressed', muted ? 'true' : 'false');
        soundBtn.setAttribute('aria-label', muted ? '开启声音' : '关闭声音');
        soundBtn.title = muted ? '声音：关' : '声音：开';
        var icon = soundBtn.querySelector('i');
        if (icon) icon.className = muted ? 'bi bi-volume-mute' : 'bi bi-volume-up';
    }

    /* ---------- game flow ---------- */
    function isCurrent(token) { return !!game && game.token === token; }

    function pickPad(g) {
        var candidate = Math.floor(g.rng() * 4) % 4;
        var seq = g.sequence;
        if (seq.length >= 2 && seq[seq.length - 1] === candidate && seq[seq.length - 2] === candidate) {
            candidate = (candidate + 1 + Math.floor(g.rng() * 3)) % 4;
        }
        return candidate;
    }

    function startGame() {
        runCounter++;
        var token = runCounter;
        var mode = selectedMode;
        var rng;
        if (mode === 'daily') {
            rng = mulberry32(hashString('chris-hopper-star-echo-' + todayKey()));
        } else {
            var seed = (Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0;
            rng = mulberry32(seed);
        }
        game = {
            token: token, mode: mode, sequence: [], cleared: 0, lives: 3, round: 0,
            inputIndex: 0, accepting: false, phase: 'playing', rng: rng
        };
        lastResult = null;
        padEls.forEach(function (p) { p.classList.remove('is-lit'); });
        resultPanel.hidden = true;
        resultPanel.className = 'se-result';
        setBoardMode('');
        setCore('READY', '✦', '准备聆听');
        updateUI();
        setStatus(mode === 'daily' ? '今日航程已启航：一共 12 段，慢慢听。' : '自由航行开始：没有终点，先听听第一束光。', 'live');
        window.setTimeout(function () {
            if (isCurrent(token) && game.phase === 'playing') nextRound(token);
        }, 450);
    }

    function nextRound(token) {
        if (!isCurrent(token)) return;
        var g = game;
        if (g.mode === 'daily' && g.cleared >= DAILY_TARGET) { winGame(token); return; }
        g.round = g.sequence.length + 1;
        g.inputIndex = 0;
        g.accepting = false;
        g.phase = 'playing';
        g.sequence.push(pickPad(g));
        updateUI();
        playSequence(token);
    }

    async function playSequence(token) {
        if (!isCurrent(token)) return;
        var g = game;
        g.accepting = false;
        g.inputIndex = 0;
        setBoardMode('watching');
        setCore('WATCH', '✦', '第 ' + g.round + ' 段 · 请聆听');
        setStatus('先别点——看星符依次亮起，记住它们的顺序。', 'live');
        updateUI();
        await wait(420);
        if (!isCurrent(token)) return;
        var base = g.mode === 'daily'
            ? Math.max(280, 540 - (g.round - 1) * 21)
            : Math.max(260, 540 - (g.round - 1) * 15);
        var lit = Math.max(150, Math.min(300, Math.round(base * 0.62)));
        var gap = Math.max(70, base - lit);
        for (var i = 0; i < g.sequence.length; i++) {
            if (!isCurrent(token)) return;
            var index = g.sequence[i];
            padEls[index].classList.add('is-lit');
            tone(index, lit / 1000 + 0.07);
            await wait(lit);
            padEls[index].classList.remove('is-lit');
            if (!isCurrent(token)) return;
            await wait(gap);
        }
        if (!isCurrent(token) || g.phase !== 'playing') return;
        g.accepting = true;
        setBoardMode('listening');
        setCore('YOUR TURN', '✧', '轮到你了');
        setStatus('轮到你了：按照刚才的顺序，点亮 ' + g.sequence.length + ' 枚星符。', 'live');
        updateUI();
    }

    function flashUserPad(index, correct) {
        var el = padEls[index];
        el.classList.add('is-lit');
        tone(index, correct ? 0.18 : 0.24);
        window.setTimeout(function () { el.classList.remove('is-lit'); }, correct ? 170 : 330);
    }

    function handlePad(index) {
        var g = game;
        if (!g || g.phase !== 'playing' || !g.accepting) return;
        var expected = g.sequence[g.inputIndex];
        var correct = expected === index;
        flashUserPad(index, correct);

        if (correct) {
            g.inputIndex++;
            if (g.inputIndex < g.sequence.length) {
                setStatus('回应正确，继续听下一枚。', 'live');
                return;
            }

            g.accepting = false;
            g.cleared++;
            g.phase = 'between';
            recordBest(g);
            updateUI();
            setBoardMode('');
            setCore('ECHO', '✦', '第 ' + g.cleared + ' 段 · 已回应');
            var token = g.token;
            if (g.mode === 'daily' && g.cleared >= DAILY_TARGET) {
                winGame(token);
                return;
            }
            setStatus('漂亮，第 ' + g.cleared + ' 段星轨完整回应。准备迎接下一束光…', 'done');
            window.setTimeout(function () {
                if (!isCurrent(token)) return;
                game.phase = 'playing';
                nextRound(token);
            }, 720);
        } else {
            g.accepting = false;
            g.inputIndex = 0;
            g.lives--;
            g.phase = 'between';
            updateUI();
            setBoardMode('wrong');
            errorTone();
            setCore('MISS', '×', g.lives > 0 ? '剩余 ' + g.lives + ' 枚星盾' : '星盾耗尽');
            var token2 = g.token;
            if (g.lives > 0) {
                setStatus('这一枚不是刚才的光。别急，还剩 ' + g.lives + ' 枚星盾，听完这一段再试一次。', 'bad');
            } else {
                setStatus('三枚星盾都用完了。没关系，你记住的已经比刚开始更多。', 'bad');
            }
            window.setTimeout(function () {
                if (!isCurrent(token2)) return;
                padEls.forEach(function (p) { p.classList.remove('is-lit'); });
                if (g.lives <= 0) {
                    endGame(token2);
                } else {
                    g.phase = 'playing';
                    playSequence(token2);
                }
            }, 760);
        }
    }

    function endGame(token) {
        if (!isCurrent(token)) return;
        var g = game;
        g.accepting = false;
        g.phase = 'done';
        recordBest(g);
        setBoardMode('');
        padEls.forEach(function (p) { p.classList.remove('is-lit'); });
        setCore('FLIGHT LOG', '✦', g.cleared > 0 ? '记住 ' + g.cleared + ' 段' : '再次出发');
        setStatus('这一次的航程记录已经留下。休息一下，或者再听一遍星轨。', '');
        updateUI();
        setResult(false);
    }

    function winGame(token) {
        if (!isCurrent(token)) return;
        var g = game;
        g.accepting = false;
        g.phase = 'done';
        g.cleared = DAILY_TARGET;
        recordBest(g);
        setBoardMode('');
        padEls.forEach(function (p) { p.classList.remove('is-lit'); });
        setCore('COMPLETE', '✧', '今日星图已点亮');
        setStatus('十二段星轨，全部回应成功。今日航程完成！', 'done');
        updateUI();
        setResult(true);
    }

    function setResult(win) {
        var g = game;
        if (!g) return;
        var score = calcScore(g);
        var best = loadBest(g.mode);
        lastResult = { mode: g.mode, completed: win, rounds: g.cleared, lives: g.lives, score: score };
        resultPanel.hidden = false;
        resultPanel.className = 'se-result' + (win ? ' is-win' : '');
        resultKick.textContent = win ? 'TODAY\'S VOYAGE COMPLETE · ' + todayKey() : 'FLIGHT LOG · ' + todayKey();
        if (win) {
            resultSigil.textContent = '✧';
            resultTitle.textContent = '十二段星轨，全部回应。';
            resultText.textContent = '本次得分 ' + score + ' 分，还剩 ' + g.lives + ' 枚星盾。今日最佳：' + (best.score || score) + ' 分。你刚刚把一整条星图，完整地放进了记忆里。';
        } else {
            resultSigil.textContent = '✦';
            if (g.cleared >= 6) resultTitle.textContent = '很稳的一段航程，星光已经记住了你。';
            else if (g.cleared >= 2) resultTitle.textContent = '记住 ' + g.cleared + ' 段，也是一束了不起的光。';
            else resultTitle.textContent = '第一束光，已经在路上。';
            resultText.textContent = '本局得分 ' + score + ' 分，记住 ' + g.cleared + ' 段星轨。' + (loadBest(g.mode).score ? '当前最佳：' + loadBest(g.mode).score + ' 分。' : '') + '下一局先听，再回应，会越来越长。';
        }
        shareBtn.hidden = !win;
        againBtn.innerHTML = '<i class="bi bi-arrow-clockwise"></i> ' + (win ? '再走一遍' : '再来一局');
        if (win) shareBtn.innerHTML = '<i class="bi bi-clipboard"></i> 复制今日战绩';
        resultPanel.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'nearest' });
    }

    function copyShareText() {
        if (!lastResult || lastResult.mode !== 'daily' || !lastResult.completed) return;
        var date = todayKey();
        var text = '我在 Chris hopper 的「星轨回响」完成了 ' + date + ' 的今日航程：12 / 12 段星轨，得分 ' + lastResult.score + ' 分，剩余 ' + lastResult.lives + ' 枚星盾 ✦ 来听听今天的星图。';
        function fallbackCopy() {
            var ta = document.createElement('textarea');
            ta.value = text;
            ta.setAttribute('readonly', '');
            ta.style.position = 'fixed';
            ta.style.left = '-9999px';
            document.body.appendChild(ta);
            ta.select();
            var ok = false;
            try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
            document.body.removeChild(ta);
            return ok;
        }
        function done(ok) {
            shareBtn.innerHTML = ok ? '<i class="bi bi-check2"></i> 已复制，去分享吧' : '<i class="bi bi-clipboard"></i> 复制失败，请重试';
            window.setTimeout(function () {
                shareBtn.innerHTML = '<i class="bi bi-clipboard"></i> 复制今日战绩';
            }, 1800);
        }
        if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(text).then(function () { done(true); }).catch(function () { done(fallbackCopy()); });
        } else {
            done(fallbackCopy());
        }
    }

    /* ---------- events ---------- */
    padEls.forEach(function (el, index) {
        el.addEventListener('click', function () { handlePad(index); });
    });

    var KEYMAP = { a: 0, s: 1, k: 2, l: 3, '1': 0, '2': 1, '3': 2, '4': 3 };
    document.addEventListener('keydown', function (e) {
        if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
        var tag = (e.target && e.target.tagName) || '';
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
        var key = e.key.toLowerCase();
        if (Object.prototype.hasOwnProperty.call(KEYMAP, key)) {
            if (game && game.phase === 'playing' && game.accepting) {
                e.preventDefault();
                handlePad(KEYMAP[key]);
            }
        }
    });

    startBtn.addEventListener('click', function () {
        ensureAudio();
        startGame();
    });
    againBtn.addEventListener('click', function () {
        ensureAudio();
        startGame();
    });
    replayBtn.addEventListener('click', function () {
        if (game && game.phase === 'playing' && game.accepting) {
            game.accepting = false;
            updateUI();
            playSequence(game.token);
        }
    });
    soundBtn.addEventListener('click', function () {
        muted = !muted;
        try { localStorage.setItem(KEY_PREFIX + 'muted', muted ? '1' : '0'); } catch (e) { /* ignore */ }
        updateSoundButton();
        if (!muted) tone(0, 0.16);
    });
    shareBtn.addEventListener('click', copyShareText);

    modeButtons.forEach(function (btn) {
        btn.addEventListener('click', function () {
            var mode = btn.dataset.mode === 'daily' ? 'daily' : 'free';
            if (mode === selectedMode) return;
            selectedMode = mode;
            updateModeCopy();
            if (game) {
                ensureAudio();
                startGame();
            } else {
                lastResult = null;
                resultPanel.hidden = true;
                setBoardMode('');
                setCore('STANDBY', '✧', '等待启航');
                setStatus('准备好了吗？点击「' + (selectedMode === 'daily' ? '启航今日星图' : '开启星轨') + '」，第一束光就会亮起。', '');
                updateUI();
            }
        });
    });

    updateSoundButton();
    updateModeCopy();
    updateUI();
})();
