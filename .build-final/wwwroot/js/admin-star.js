/* 星语台 · admin presence + direct message composer */
(function () {
    'use strict';

    var form = document.getElementById('starMessageForm');
    if (!form) return;

    var $ = function (id) { return document.getElementById(id); };
    var roster = $('starRoster');
    var select = $('starTarget');
    var textarea = $('starMessage');
    var count = $('starMessageCount');
    var sendBtn = $('starSendBtn');
    var feedback = $('starSendFeedback');
    var refreshBtn = $('starRefreshRoster');
    var listCount = $('starOnlineListCount');
    var onlineCount = $('starOnlineCount');
    var updatedLabel = $('starRosterUpdated');
    var state = { users: [], selected: 0, loading: false, sending: false, reloadTimer: 0, hubBound: false };
    var ownId = Number((window.EUI && window.EUI.userId) || 0);

    function setFeedback(message, type) {
        if (!feedback) return;
        feedback.textContent = message || '';
        feedback.className = 'eui-star-compose__status' + (type ? ' is-' + type : '');
    }

    function token() {
        var input = form.querySelector('input[name="__RequestVerificationToken"]') || document.querySelector('input[name="__RequestVerificationToken"]');
        return input ? input.value : '';
    }

    function setSelected(id) {
        state.selected = Number(id) || 0;
        if (select) select.value = String(state.selected);
        if (!roster) return;
        roster.querySelectorAll('.eui-star-user').forEach(function (button) {
            var active = Number(button.getAttribute('data-user-id')) === state.selected;
            button.classList.toggle('is-selected', active);
            button.setAttribute('aria-pressed', active ? 'true' : 'false');
        });
    }

    function renderRoster() {
        if (!roster) return;
        var users = state.users;
        if (listCount) listCount.textContent = String(users.length);
        if (onlineCount) onlineCount.textContent = String(users.length);
        if (select) {
            var previous = state.selected;
            var fragment = document.createDocumentFragment();
            var all = document.createElement('option');
            all.value = '0';
            all.textContent = '所有在线用户' + (users.length ? '（' + users.length + ' 人）' : '');
            fragment.appendChild(all);
            users.forEach(function (user) {
                var option = document.createElement('option');
                option.value = String(user.id);
                option.textContent = user.username + (user.realName ? ' · ' + user.realName : '');
                fragment.appendChild(option);
            });
            select.replaceChildren(fragment);
            var stillOnline = previous === 0 || users.some(function (user) { return Number(user.id) === previous; });
            setSelected(stillOnline ? previous : 0);
        }

        roster.replaceChildren();
        if (!users.length) {
            var empty = document.createElement('div');
            empty.className = 'eui-star-roster__empty';
            var icon = document.createElement('span');
            icon.innerHTML = '<i class="bi bi-moon-stars"></i>';
            var title = document.createElement('strong');
            title.textContent = '此刻还没有已登录用户在线';
            var hint = document.createElement('p');
            hint.textContent = '有人打开站点后，就会出现在这里。点击刷新按钮可以立即重新查看。';
            empty.appendChild(icon);
            empty.appendChild(title);
            empty.appendChild(hint);
            roster.appendChild(empty);
            return;
        }

        var list = document.createElement('div');
        list.className = 'eui-star-roster__list';
        users.forEach(function (user) {
            var button = document.createElement('button');
            button.type = 'button';
            button.className = 'eui-star-user';
            button.setAttribute('data-user-id', String(user.id));
            button.setAttribute('aria-pressed', 'false');
            button.title = '选择 ' + user.username + ' 作为收件人';

            var avatar = document.createElement('span');
            avatar.className = 'eui-star-user__avatar';
            avatar.textContent = (user.username || '星').trim().charAt(0).toUpperCase();

            var info = document.createElement('span');
            info.className = 'eui-star-user__info';
            var name = document.createElement('strong');
            name.textContent = user.username || '访客';
            info.appendChild(name);
            var metaParts = [];
            if (user.realName) metaParts.push('真名：' + user.realName);
            if (user.tag) metaParts.push('标签：' + user.tag);
            if (!metaParts.length) metaParts.push(Number(user.id) === ownId ? '这是你 · 在线' : '已登录 · 可接收消息');
            var meta = document.createElement('small');
            meta.textContent = metaParts.join(' · ');
            info.appendChild(meta);

            var status = document.createElement('span');
            status.className = 'eui-star-user__state';
            if (Number(user.id) === ownId) {
                status.classList.add('is-self');
                status.textContent = '我';
            } else {
                var dot = document.createElement('i');
                dot.setAttribute('aria-hidden', 'true');
                status.appendChild(dot);
                status.appendChild(document.createTextNode('在线'));
            }

            button.appendChild(avatar);
            button.appendChild(info);
            button.appendChild(status);
            list.appendChild(button);
        });
        roster.appendChild(list);
        setSelected(state.selected);
    }

    function stamp() {
        if (!updatedLabel) return;
        var now = new Date();
        var pad = function (n) { return n < 10 ? '0' + n : String(n); };
        updatedLabel.textContent = '已同步 · ' + pad(now.getHours()) + ':' + pad(now.getMinutes()) + ':' + pad(now.getSeconds());
    }

    async function loadRoster(manual) {
        if (state.loading) return;
        state.loading = true;
        if (refreshBtn) {
            refreshBtn.classList.add('is-spinning');
            refreshBtn.disabled = true;
        }
        if (manual && !state.users.length && roster) {
            roster.innerHTML = '<div class="eui-star-roster__loading"><span class="eui-loading-ring"></span> 正在接收星图信号…</div>';
        }
        try {
            var response = await fetch('/Admin/GetOnlineUsers', {
                method: 'GET', credentials: 'same-origin', cache: 'no-store',
                headers: { 'Accept': 'application/json', 'X-Requested-With': 'XMLHttpRequest' }
            });
            if (!response.ok) throw new Error('HTTP ' + response.status);
            var type = response.headers.get('content-type') || '';
            if (type.indexOf('application/json') === -1) throw new Error('session');
            var data = await response.json();
            if (!data || !data.success) throw new Error((data && data.message) || '无法读取在线名单');
            state.users = Array.isArray(data.users) ? data.users : [];
            renderRoster();
            stamp();
        } catch (error) {
            var expired = error && error.message === 'session';
            if (roster && !state.users.length) {
                roster.innerHTML = '';
                var box = document.createElement('div');
                box.className = 'eui-star-roster__error';
                var icon = document.createElement('i');
                icon.className = 'bi ' + (expired ? 'bi-shield-lock' : 'bi-cloud-slash');
                var title = document.createElement('strong');
                title.textContent = expired ? '登录状态可能已失效' : '暂时无法接收在线名单';
                var hint = document.createElement('p');
                hint.textContent = expired ? '请刷新页面；如果仍然如此，请重新登录管理员账号。' : '请检查网络或服务状态，然后点击右上角的刷新按钮重试。';
                box.appendChild(icon);
                box.appendChild(title);
                box.appendChild(hint);
                roster.appendChild(box);
            }
            if (window.EUIToast) {
                window.EUIToast(expired ? '登录状态可能已失效，请刷新页面。' : '在线名单刷新失败，请稍后再试。', { type: 'error', icon: 'bi-cloud-slash' });
            }
        } finally {
            state.loading = false;
            if (refreshBtn) {
                refreshBtn.classList.remove('is-spinning');
                refreshBtn.disabled = false;
            }
        }
    }

    function queueReload() {
        window.clearTimeout(state.reloadTimer);
        state.reloadTimer = window.setTimeout(function () { loadRoster(false); }, 280);
    }

    if (roster) {
        roster.addEventListener('click', function (event) {
            var button = event.target.closest ? event.target.closest('.eui-star-user') : null;
            if (!button) return;
            setSelected(Number(button.getAttribute('data-user-id')) || 0);
            if (textarea) textarea.focus();
        });
    }
    if (select) {
        select.addEventListener('change', function () { setSelected(Number(select.value) || 0); });
    }
    if (refreshBtn) {
        refreshBtn.addEventListener('click', function () { loadRoster(true); });
    }

    function refreshCount() {
        if (!textarea || !count) return;
        count.textContent = String(textarea.value.length);
        count.parentNode.classList.toggle('is-near-limit', textarea.value.length >= 450);
    }
    if (textarea) {
        textarea.addEventListener('input', refreshCount);
        textarea.addEventListener('keydown', function (event) {
            if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
                event.preventDefault();
                if (typeof form.requestSubmit === 'function') form.requestSubmit();
            }
        });
        refreshCount();
    }

    form.querySelectorAll('[data-phrase]').forEach(function (button) {
        button.addEventListener('click', function () {
            if (!textarea) return;
            textarea.value = button.getAttribute('data-phrase') || '';
            refreshCount();
            textarea.focus();
            textarea.setSelectionRange(textarea.value.length, textarea.value.length);
            setFeedback('已填入快捷短语，可以继续修改后发送。', 'info');
        });
    });

    form.addEventListener('submit', async function (event) {
        event.preventDefault();
        if (state.sending) return;
        if (!textarea) return;
        var message = textarea.value.trim();
        if (!message) {
            setFeedback('请先写一条消息。', 'error');
            textarea.focus();
            return;
        }
        if (message.length > 500) {
            setFeedback('消息请控制在 500 字以内。', 'error');
            textarea.focus();
            return;
        }
        state.sending = true;
        var original = sendBtn.querySelector('span');
        sendBtn.disabled = true;
        sendBtn.classList.add('is-sending');
        if (original) original.textContent = '发送中…';
        setFeedback('正在把消息送往目的地…', 'info');

        try {
            var body = new URLSearchParams();
            body.set('message', message);
            body.set('targetUserId', String(state.selected || 0));
            body.set('__RequestVerificationToken', token());
            var response = await fetch('/Admin/SendOnlineMessage', {
                method: 'POST', credentials: 'same-origin',
                headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8', 'Accept': 'application/json', 'RequestVerificationToken': token() },
                body: body.toString()
            });
            if (!response.ok) throw new Error('HTTP ' + response.status);
            var type = response.headers.get('content-type') || '';
            if (type.indexOf('application/json') === -1) throw new Error('session');
            var data = await response.json();
            if (!data || !data.success) {
                var errorMessage = (data && data.error) || '发送失败，请稍后重试。';
                setFeedback(errorMessage, 'error');
                if (window.EUIToast) window.EUIToast(errorMessage, { type: 'error', icon: 'bi-exclamation-circle' });
                loadRoster(false);
                return;
            }
            var targetName = data.targetName || '在线用户';
            var successText = '已送达至 ' + targetName + (data.recipients ? '（' + data.recipients + ' 人）' : '');
            setFeedback(successText + '。', 'success');
            textarea.value = '';
            refreshCount();
            if (window.EUIToast) window.EUIToast('消息已送达至 ' + targetName + '。', { type: 'success', star: true, icon: 'bi-send-check', eyebrow: '星语台 · 发送成功' });
            loadRoster(false);
        } catch (error) {
            var failureText = error && error.message === 'session' ? '登录状态可能已失效，请刷新页面后重新登录。' : '网络开小差了，消息没有发送，请稍后再试。';
            setFeedback(failureText, 'error');
            if (window.EUIToast) window.EUIToast(failureText, { type: 'error', icon: 'bi-cloud-slash' });
        } finally {
            state.sending = false;
            sendBtn.disabled = false;
            sendBtn.classList.remove('is-sending');
            if (original) original.textContent = '发送消息';
        }
    });

    var exportButton = $('starExportStats');
    if (exportButton) {
        exportButton.addEventListener('click', function () {
            var rows = [];
            var quote = function (value) { return '"' + String(value == null ? '' : value).replace(/"/g, '""') + '"'; };
            document.querySelectorAll('.eui-admin-details .stat-grid .stat-item').forEach(function (item) {
                var labelEl = item.querySelector('.label');
                var valueEl = item.querySelector('.value');
                var label = labelEl ? labelEl.textContent.trim() : '';
                var value = valueEl ? valueEl.textContent.trim() : '';
                if (label) rows.push({ label: label, value: value });
            });
            var csv = '\uFEFF统计项,数值\r\n' + quote('导出时间') + ',' + quote(new Date().toLocaleString('zh-CN')) + '\r\n';
            rows.forEach(function (row) { csv += quote(row.label) + ',' + quote(row.value) + '\r\n'; });
            var blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
            var link = document.createElement('a');
            link.href = URL.createObjectURL(blob);
            link.download = 'dashboard_stats_' + new Date().toISOString().slice(0, 10) + '.csv';
            document.body.appendChild(link);
            link.click();
            link.remove();
            window.setTimeout(function () { URL.revokeObjectURL(link.href); }, 1500);
        });
    }

    function bindHub(attempt) {
        if (state.hubBound) return;
        if (window.euiHub) {
            state.hubBound = true;
            window.euiHub.on('OnlineUsersUpdated', queueReload);
            return;
        }
        if ((attempt || 0) < 20) window.setTimeout(function () { bindHub((attempt || 0) + 1); }, 400);
    }
    document.addEventListener('eui:hub-reconnected', function () { loadRoster(false); });
    window.addEventListener('focus', function () { loadRoster(false); });
    document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') loadRoster(false); });

    loadRoster(false);
    bindHub(0);
    window.setInterval(function () { if (document.visibilityState === 'visible' && !state.sending) loadRoster(false); }, 30000);
})();
