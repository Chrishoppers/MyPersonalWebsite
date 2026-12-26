/* 今日星笺 · 16 original notes for everyday life. */
(function () {
    'use strict';

    var section = document.getElementById('starNote');
    if (!section) return;

    var card = document.getElementById('noteCard');
    var noteNo = document.getElementById('noteNo');
    var noteElement = document.getElementById('noteElement');
    var noteGlyph = document.getElementById('noteGlyph');
    var noteTag = document.getElementById('noteTag');
    var noteTitle = document.getElementById('noteTitle');
    var noteBody = document.getElementById('noteBody');
    var noteAction = document.getElementById('noteAction');
    var noteDateLine = document.getElementById('noteDateLine');
    var noteCopy = document.getElementById('noteCopy');
    var noteReset = document.getElementById('noteReset');
    var nextButtons = Array.prototype.slice.call(section.querySelectorAll('[data-note-next]'));

    var NOTES = [
        { tone: 'fire', element: '火 · FIRE', glyph: '✷', tag: '行动签', title: '先做一点点，路会自己长出来。', body: '我们常以为准备好了才能出发，可很多答案并不在起点，而在走起来之后。先完成一个很小的动作，让犹疑从想象里落回地面。', action: '把今天最想拖延的那件事，拆成一个五分钟就能动手的版本。' },
        { tone: 'water', element: '水 · WATER', glyph: '≈', tag: '留白签', title: '留白不是空白，是让心有时间呼吸。', body: '把每一分钟都填满，看似充实，却容易听不见内心。允许自己有一段没有产出的时间，答案常常在安静里浮上来。', action: '今天留出十分钟，不刷屏幕、不学新东西，只看看窗外。' },
        { tone: 'air', element: '风 · AIR', glyph: '❋', tag: '好奇签', title: '你不必马上擅长，先允许自己笨拙地开始。', body: '真正的门槛往往不是能力，而是不愿被看见不熟练的那份紧张。把第一次当作采集数据，而不是交出答卷。', action: '选一个一直好奇的小东西，问三个问题，不求立刻学会。' },
        { tone: 'earth', element: '土 · EARTH', glyph: '❖', tag: '节奏签', title: '慢，不是落后，是把每一步踩实。', body: '别人的进度像光，很快掠过；你的节奏像树，需要一节一节生长。把目光收回脚下，今天的你只需要比昨天多长出一片叶子。', action: '为明天最重要的一件事，预留一段不被打扰的完整时间。' },
        { tone: 'fire', element: '火 · FIRE', glyph: '✹', tag: '勇气签', title: '勇敢不是不害怕，是带着害怕也往光那边走。', body: '等勇气满格的那天很少真的到来。很多时候，只是深吸一口气，把那条一直躺在草稿箱里的消息发出去。', action: '表达一次真实的想法，哪怕只说给信任的朋友听。' },
        { tone: 'water', element: '水 · WATER', glyph: '◇', tag: '休息签', title: '休息不是奖励，是继续热爱的前提。', body: '你不必用筋疲力尽来证明今天很努力。灯需要关一会儿，才能再一次亮起来；暂时放下，不等于前功尽弃。', action: '今晚早半小时离开屏幕，让眼睛和思绪一起休息。' },
        { tone: 'air', element: '风 · AIR', glyph: '⌁', tag: '表达签', title: '把模糊的感受，写成一句诚实的话。', body: '当我们能说清楚自己怎么了，情绪就不再是一团吓人的雾。不必华丽，也不必一次说对，先写下来，再慢慢靠近真正的意思。', action: '用三句话记录此刻：我在想什么、我感觉如何、我需要什么。' },
        { tone: 'earth', element: '土 · EARTH', glyph: '✧', tag: '积累签', title: '重复不是原地踏步，是在时间里留下指纹。', body: '那些看起来微不足道的日常——读两页书、写几行字、练十分钟——不会立刻发出响声。但它们正在悄悄改变你。', action: '把想长期做的事，缩小到不需要下决心也能完成的尺寸。' },
        { tone: 'fire', element: '火 · FIRE', glyph: '☼', tag: '开始签', title: '不必等新年的钟声，此刻就可以重新开始。', body: '一次失误不会毁掉整天，一个坏的开头也不替你写好结局。每一个瞬间，都允许你重新选择下一小步的方向。', action: '为刚才想放弃的那件事，再做一个只需要两分钟的动作。' },
        { tone: 'water', element: '水 · WATER', glyph: '❉', tag: '连接签', title: '一句真诚的「我在」，比完美的建议更暖。', body: '有人难过时，我们总急着给答案。可大多数时候，对方只是不想独自穿过那片雾。陪着坐一会儿，已经是一种很深的回应。', action: '给一位惦记的人发条消息，只问一句：最近还好吗？' },
        { tone: 'air', element: '风 · AIR', glyph: '⟡', tag: '选择签', title: '选择没有想象中那么可怕，你也不会被一次决定定型。', body: '我们害怕选错，其实是忘了自己拥有修正方向的能力。与其寻找唯一正确的答案，不如带上好奇，看看这一条路会遇见什么。', action: '把纠结的两条路各写下一个「最值得试的理由」。' },
        { tone: 'earth', element: '土 · EARTH', glyph: '✿', tag: '练习签', title: '进步常常很安静，安静到只有你知道。', body: '不是每一次认真都会被谁鼓掌。你在无人处多读的一页书、多试的一遍，都算数。请为那些没被看见的努力，也轻轻鼓一次掌。', action: '记录一件今天比昨天做得更好的小事，再微小也算。' },
        { tone: 'fire', element: '火 · FIRE', glyph: '✦', tag: '更新签', title: '你可以改变想法，这不是摇摆，是你在长出新的自己。', body: '旧的答案曾认真保护过你，但当你看见更多，就不必再把自己困在曾经的结论里。允许更新，是给成长留下一点位置。', action: '挑一个曾经笃定的观点，试着站到反方向想一分钟。' },
        { tone: 'water', element: '水 · WATER', glyph: '◌', tag: '边界签', title: '温柔不是答应所有请求，而是照顾好自己再回应世界。', body: '说「不」不总意味着冲突。清楚的边界像堤岸，不是拒绝河流，而是让它能流向更远的地方。', action: '如果今天精力很满，就对一件不想做的事说：我这次先不参加了。' },
        { tone: 'air', element: '风 · AIR', glyph: '✶', tag: '专注签', title: '把注意力放回眼前，小事也会发出光。', body: '世界总想同时抓住你，但真正属于你的只有此刻这一件事。熄灭多余的提醒，看看认真本身的样子。', action: '接下来十分钟，只做一件事，把其他标签页先收起来。' },
        { tone: 'earth', element: '土 · EARTH', glyph: '☾', tag: '善意签', title: '别急着责怪当时的自己，你已经用拥有的光走了很远。', body: '后来懂得的东西，不该用来苛责过去的迷茫。那个在雾里跌跌撞撞的人，也是一路把你带到这里的同行者。', action: '对过去的一个失误，写一句像安慰朋友那样的话送给自己。' }
    ];

    var STORAGE = 'chrisHopper.starNote.v1.';
    var turning = false;

    function pad2(n) { return String(n).padStart(2, '0'); }
    function dateKey(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
    function dotDate(d) { return d.getFullYear() + '.' + pad2(d.getMonth() + 1) + '.' + pad2(d.getDate()); }

    var today = new Date();
    var dayKey = dateKey(today);
    var baseIndex = (today.getFullYear() * 7 + (today.getMonth() + 1) * 11 + today.getDate() * 3) % NOTES.length;
    var offset = 0;

    try {
        var saved = parseInt(localStorage.getItem(STORAGE + 'offset.' + dayKey), 10);
        if (!isNaN(saved)) offset = ((saved % NOTES.length) + NOTES.length) % NOTES.length;
    } catch (e) { offset = 0; }

    function saveOffset() {
        try {
            if (offset === 0) localStorage.removeItem(STORAGE + 'offset.' + dayKey);
            else localStorage.setItem(STORAGE + 'offset.' + dayKey, String(offset));
        } catch (e) { /* private mode: in-memory only */ }
    }

    function render() {
        var index = (baseIndex + offset) % NOTES.length;
        var note = NOTES[index];
        card.dataset.tone = note.tone;
        noteNo.textContent = pad2(index + 1);
        noteElement.textContent = note.element;
        noteGlyph.textContent = note.glyph;
        noteTag.textContent = note.tag;
        noteTitle.textContent = note.title;
        noteBody.textContent = note.body;
        noteAction.textContent = note.action;
        noteDateLine.textContent = dotDate(today) + ' · ' + (offset === 0 ? '今日星笺' : '第 ' + (offset + 1) + ' 种心情');
        noteReset.hidden = offset === 0;
        noteCopy.innerHTML = '<i class="bi bi-clipboard"></i> 抄下这张星笺';
        noteCopy.dataset.title = note.title;
        noteCopy.dataset.body = note.body;
        noteCopy.dataset.action = note.action;
    }

    function turn(delta) {
        if (turning) return;
        turning = true;
        var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        card.classList.add('is-flipping');
        window.setTimeout(function () {
            offset = (offset + delta + NOTES.length) % NOTES.length;
            saveOffset();
            render();
            try { card.focus({ preventScroll: true }); } catch (e) { /* older browser */ }
            window.setTimeout(function () { card.classList.remove('is-flipping'); turning = false; }, reduce ? 0 : 160);
        }, reduce ? 0 : 190);
    }

    nextButtons.forEach(function (btn) {
        btn.addEventListener('click', function () { turn(1); });
    });
    noteReset.addEventListener('click', function () {
        if (turning || offset === 0) return;
        turning = true;
        card.classList.add('is-flipping');
        var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        window.setTimeout(function () {
            offset = 0;
            saveOffset();
            render();
            window.setTimeout(function () { card.classList.remove('is-flipping'); turning = false; }, reduce ? 0 : 160);
        }, reduce ? 0 : 190);
    });

    noteCopy.addEventListener('click', function () {
        var text = '「' + noteCopy.dataset.title + '」\n' + noteCopy.dataset.body + '\n\n今天可以试试：' + noteCopy.dataset.action + '\n—— Chris hopper · 今日星笺';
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
            noteCopy.innerHTML = ok ? '<i class="bi bi-check2"></i> 已抄进剪贴板' : '<i class="bi bi-clipboard"></i> 复制失败，请再试一次';
            window.setTimeout(function () { noteCopy.innerHTML = '<i class="bi bi-clipboard"></i> 抄下这张星笺'; }, 1800);
        }
        if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(text).then(function () { done(true); }).catch(function () { done(fallbackCopy()); });
        } else {
            done(fallbackCopy());
        }
    });

    render();
})();
