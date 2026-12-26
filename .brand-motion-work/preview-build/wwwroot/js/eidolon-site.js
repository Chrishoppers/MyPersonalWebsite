/* EIDOLON shared shell · navigation, notification center and live "星语台" messages.
   Presence and delivery are implemented by the server; this file never sends a userId. */
(function () {
    'use strict';

    var cfg = window.EUI || { userId: 0, isAdmin: 0, isRestricted: false };
    var $ = function (sel, root) { return (root || document).querySelector(sel); };
    var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

    /* ---------- Toast ---------- */
    window.EUIToast = function (message, options) {
        options = options || {};
        var stack = $('#euiToastStack');
        if (!stack) return;
        var toast = document.createElement('div');
        toast.className = 'eui-toast eui-toast--' + (options.type || 'info') + (options.star ? ' eui-toast--star' : '');
        toast.setAttribute('role', 'status');
        var icon = document.createElement('span');
        icon.className = 'eui-toast__icon';
        icon.innerHTML = '<i class="bi ' + (options.icon || 'bi-sparkles') + '"></i>';
        var body = document.createElement('div');
        body.className = 'eui-toast__body';
        if (options.eyebrow) {
            var eyebrow = document.createElement('div');
            eyebrow.className = 'eui-toast__eyebrow';
            eyebrow.textContent = options.eyebrow;
            body.appendChild(eyebrow);
        }
        var text = document.createElement('div');
        text.className = 'eui-toast__text';
        text.textContent = message;
        body.appendChild(text);
        var close = document.createElement('button');
        close.type = 'button';
        close.className = 'eui-toast__close';
        close.setAttribute('aria-label', '关闭提示');
        close.innerHTML = '<i class="bi bi-x-lg"></i>';
        toast.appendChild(icon);
        toast.appendChild(body);
        toast.appendChild(close);
        stack.appendChild(toast);
        requestAnimationFrame(function () { toast.classList.add('is-shown'); });
        var timer = window.setTimeout(function () { removeToast(toast); }, options.duration || 4600);
        function removeToast(el) {
            window.clearTimeout(timer);
            if (!el.parentNode) return;
            el.classList.remove('is-shown');
            window.setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 260);
        }
        close.addEventListener('click', function () { removeToast(toast); });
    };

    /* ---------- Header: scroll state, back-to-top and mobile menu ---------- */
    var header = $('#euiHeader');
    var headerInner = header ? $('.eui-header__inner', header) : null;
    var backToTop = $('#euiBackToTop');
    var headerCompact = null;

    function syncHeader() {
        if (!header) return;
        var compact = window.scrollY > 4;
        if (compact === headerCompact) return;
        headerCompact = compact;
        header.classList.toggle('is-scrolled', compact);

        if (compact && headerInner && headerInner.contains(document.activeElement) && backToTop) {
            backToTop.focus({ preventScroll: true });
        }
        if (headerInner) {
            headerInner.inert = compact;
            if (compact) headerInner.setAttribute('aria-hidden', 'true');
            else headerInner.removeAttribute('aria-hidden');
        }
        if (backToTop) {
            backToTop.tabIndex = compact ? 0 : -1;
            if (compact) backToTop.removeAttribute('aria-hidden');
            else backToTop.setAttribute('aria-hidden', 'true');
        }
        if (compact) {
            if (typeof setMenuOpen === 'function') setMenuOpen(false);
            setNotifOpen(false);
        } else if (backToTop && document.activeElement === backToTop) {
            var brand = $('.eui-brand', header);
            if (brand) brand.focus({ preventScroll: true });
        }
    }
    syncHeader();
    window.addEventListener('scroll', syncHeader, { passive: true });

    if (backToTop) {
        backToTop.addEventListener('click', function () {
            var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
            window.scrollTo({ top: 0, left: 0, behavior: reduce ? 'auto' : 'smooth' });
        });
    }

    var burger = $('.eui-burger');
    var navWrap = $('#primaryNav');
    if (burger && navWrap) {
        var setMenuOpen = function (open) {
            navWrap.classList.toggle('show', open);
            burger.classList.toggle('is-open', open);
            burger.setAttribute('aria-expanded', open ? 'true' : 'false');
            burger.setAttribute('aria-label', open ? '关闭导航菜单' : '打开导航菜单');
        };
        burger.addEventListener('click', function () {
            setMenuOpen(!navWrap.classList.contains('show'));
        });
        navWrap.addEventListener('click', function (e) {
            var link = e.target.closest ? e.target.closest('a') : null;
            if (link && window.innerWidth < 992 && navWrap.classList.contains('show')) {
                setMenuOpen(false);
            }
        });
        document.addEventListener('keydown', function (e) {
            if (e.key === 'Escape' && window.innerWidth < 992 && navWrap.classList.contains('show')) {
                setMenuOpen(false);
                burger.focus();
            }
        });
    }

    /* ---------- Notification center ---------- */
    var notifWrap = $('.eui-notif');
    var notifToggle = $('#notifToggle');
    var notifDropdown = $('#notifDropdown');
    function setNotifOpen(open) {
        if (!notifDropdown || !notifToggle) return;
        notifDropdown.classList.toggle('show', open);
        notifToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
        if (notifWrap) notifWrap.classList.toggle('is-open', open);
    }
    if (notifToggle && notifDropdown) {
        notifToggle.addEventListener('click', function (e) {
            e.stopPropagation();
            setNotifOpen(!notifDropdown.classList.contains('show'));
        });
        notifDropdown.addEventListener('click', function (e) { e.stopPropagation(); });
        document.addEventListener('click', function (e) { if (notifWrap && !notifWrap.contains(e.target)) setNotifOpen(false); });
        document.addEventListener('keydown', function (e) { if (e.key === 'Escape') setNotifOpen(false); });
    }

    function getToken() {
        var input = document.querySelector('#euiAntiForgery input[name="__RequestVerificationToken"], input[name="__RequestVerificationToken"]');
        return input ? input.value : '';
    }
    function updateUnreadBadge(count) {
        var badge = $('.eui-notif .notif-badge');
        if (count > 0) {
            if (!badge) {
                badge = document.createElement('span');
                badge.className = 'notif-badge';
                var toggle = $('#notifToggle');
                if (toggle) toggle.appendChild(badge);
            }
            if (badge) badge.textContent = count > 99 ? '99+' : String(count);
        } else if (badge) {
            badge.remove();
        }
    }
    function readNotifInDom(item) {
        if (!item || item.classList.contains('read')) return;
        item.classList.add('read');
        var badge = $('.eui-notif .notif-badge');
        var count = badge ? (parseInt(badge.textContent, 10) || 0) : 0;
        updateUnreadBadge(Math.max(0, count - 1));
        var newTag = $('.fn-new', item); if (newTag) newTag.remove();
        if (!badge || count <= 1) {
            var markAll = $('#notifMarkAll'); if (markAll) markAll.remove();
            $$('.fn-new').forEach(function (el) { el.remove(); });
        }
    }
    function markRead(id, item) {
        return fetch('/Home/MarkNotificationRead', {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'RequestVerificationToken': getToken() },
            body: 'id=' + encodeURIComponent(id)
        }).then(function (r) { return r.json(); }).then(function (data) {
            if (data && data.success) readNotifInDom(item);
        }).catch(function () { /* keep the link usable even if marking fails */ });
    }
    if (notifDropdown) {
        notifDropdown.addEventListener('click', function (e) {
            if (e.target.closest && e.target.closest('[data-notif-download]')) return;
            var item = e.target.closest ? e.target.closest('.notif-item') : null;
            if (!item) return;
            var id = item.getAttribute('data-id');
            var action = item.getAttribute('data-action');
            var link = e.target.closest ? e.target.closest('a[href]') : null;
            var href = link ? link.getAttribute('href') : action;
            if (action && !link) {
                if (id && !item.classList.contains('read')) markRead(id, item);
                if (window.CHRoute && window.CHRoute.go) window.CHRoute.go(action, "星语");
                else window.location.href = action;
            } else if (link && link.host === window.location.host && id && !link.hasAttribute('download')) {
                e.preventDefault();
                markRead(id, item).then(function () {
                    if (window.CHRoute && window.CHRoute.go) window.CHRoute.go(href, "星语");
                    else window.location.href = href;
                });
            } else if (!link && id && !item.classList.contains('read')) {
                // 没有落点的公告：点击只标记已读，不跳往任何地方。
                markRead(id, item);
            }
        });
        notifDropdown.addEventListener('keydown', function (e) {
            if (e.key !== 'Enter' && e.key !== ' ') return;
            var item = e.target.closest ? e.target.closest('.notif-item[tabindex="0"]') : null;
            if (!item || (e.target.closest && e.target.closest('a'))) return;
            e.preventDefault();
            item.click();
        });
    }
    var markAll = $('#notifMarkAll');
    if (markAll) markAll.addEventListener('click', function () {
        fetch('/Home/MarkAllNotificationsRead', {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'RequestVerificationToken': getToken() }
        }).then(function (r) { return r.json(); }).then(function (data) {
            if (data && data.success) {
                $$('.notif-item').forEach(function (el) { el.classList.add('read'); });
                $$('.fn-new').forEach(function (el) { el.remove(); });
                updateUnreadBadge(0);
                markAll.remove();
                window.EUIToast('所有通知都已标记为已读。', { icon: 'bi-check2-circle' });
            }
        }).catch(function () { window.EUIToast('暂时无法连接到服务器，请稍后再试。', { type: 'error', icon: 'bi-cloud-slash' }); });
    });

    /* ---------- Live presence / 星语台 ----------
       The server adds this connection to the signed-in session automatically.
       Online list is only shown to admins inside /Admin; regular users simply
       receive messages addressed to them. */
    window.euiHub = null;
    function receiveStarMessage(payload) {
        if (!payload || typeof payload !== 'object') return;
        var text = String(payload.message || '').slice(0, 500);
        var sentAt = payload.sentAt ? String(payload.sentAt) : '';
        window.EUIToast(text, {
            type: 'star', star: true, icon: 'bi-stars', eyebrow: '星语台' + (sentAt ? ' · ' + sentAt : ''), duration: 10000
        });
    }
    if (cfg.userId > 0 && window.signalR) {
        try {
            var connection = new signalR.HubConnectionBuilder()
                .withUrl('/messageHub')
                .withAutomaticReconnect([0, 2000, 5000, 10000, 30000])
                .configureLogging(signalR.LogLevel.Warning)
                .build();
            connection.on('ReceiveAdminMessage', receiveStarMessage);
            window.euiHub = connection;
            window.EUIReceiveStarMessage = receiveStarMessage;
            connection.start().catch(function (err) { console.warn('实时服务暂时不可用：', err && err.message ? err.message : err); });
            connection.onreconnected(function () { document.dispatchEvent(new CustomEvent('eui:hub-reconnected')); });
        } catch (err) { console.warn('实时服务初始化失败：', err); }
    }

    /* ---------- Gentle reveal for newly designed surfaces ---------- */
    document.documentElement.classList.add('eui-js');
    if ('IntersectionObserver' in window) {
        var observer = new IntersectionObserver(function (entries) {
            entries.forEach(function (entry) {
                if (entry.isIntersecting) { entry.target.classList.add('is-visible'); observer.unobserve(entry.target); }
            });
        }, { threshold: 0.08, rootMargin: '0px 0px -30px 0px' });
        $$('[data-reveal], .eui-portal, .eui-note-card, .eui-work-card, .eui-constellation').forEach(function (el) { observer.observe(el); });
    } else {
        $$('[data-reveal], .eui-portal, .eui-note-card, .eui-work-card, .eui-constellation').forEach(function (el) { el.classList.add('is-visible'); });
    }
})();
