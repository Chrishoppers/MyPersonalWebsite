/* ==========================================================================
   AURORA PACKFLOW · 订单条码页脚本（实体物料模式）
   - 打印按钮：提示 + 调起系统打印（A4 / 实际大小 100%）
   - 候场状态：轮询 overview，显示端一开局自动刷新出订单卡
   - 纯原生 JS，无外部依赖；不读取/输出任何条码原始值
   ========================================================================== */
(function () {
  'use strict';

  var POLL_MS = 4000;
  var POLL_MAX = 45; // 约 3 分钟；之后由用户手动刷新

  function ready(fn) {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', fn);
    } else {
      fn();
    }
  }

  function init() {
    var body = document.body;
    var toast = document.getElementById('osToast');
    var toastText = document.getElementById('osToastText');
    var toastTimer = null;

    function showToast(message) {
      if (!toast || !toastText) return;
      toastText.textContent = String(message || '');
      toast.hidden = false;
      window.requestAnimationFrame(function () {
        toast.classList.add('is-show');
      });
      window.clearTimeout(toastTimer);
      toastTimer = window.setTimeout(function () {
        toast.classList.remove('is-show');
        window.setTimeout(function () {
          if (!toast.classList.contains('is-show')) toast.hidden = true;
        }, 260);
      }, 2600);
    }

    /* ---------- 打印 ---------- */
    var printBtn = document.getElementById('btnSheetPrint');
    if (printBtn) {
      printBtn.addEventListener('click', function () {
        showToast('已打开打印对话框 · 建议 A4 彩色、实际大小 100%，关闭「适合页面」');
        // 等提示条先绘制一帧，再调起打印对话框
        window.setTimeout(function () {
          try {
            window.print();
          } catch (err) {
            showToast('未能自动调起打印，请按 Ctrl+P / ⌘P 手动打印');
          }
        }, 80);
      });
    }

    /* ---------- 手动刷新（候场 / 空状态） ---------- */
    var refreshBtns = Array.prototype.slice.call(document.querySelectorAll('#btnOsRefresh'));
    refreshBtns.forEach(function (btn) {
      btn.addEventListener('click', function () {
        if (btn.disabled) return;
        btn.disabled = true;
        var label = btn.querySelector('.os-btn-full');
        if (label) label.textContent = '正在刷新…';
        else btn.textContent = '正在刷新…';
        window.setTimeout(function () {
          window.location.reload();
        }, 120);
      });
    });

    /* ---------- 候场自动检测：显示端一开局，自动刷新出订单卡 ---------- */
    var status = String(body.getAttribute('data-session-status') || '');
    var sessionId = String(body.getAttribute('data-session-id') || '');
    if (status !== 'Lobby' || !sessionId) return;
    if (typeof window.fetch !== 'function') return;

    var polls = 0;
    var stopped = false;
    var timer = null;

    function stop() {
      stopped = true;
      if (timer) window.clearTimeout(timer);
    }

    function schedule() {
      if (stopped || polls >= POLL_MAX) return;
      timer = window.setTimeout(poll, POLL_MS);
    }

    function poll() {
      if (stopped || polls >= POLL_MAX) return;
      if (document.hidden) { schedule(); return; }
      polls += 1;

      fetch('/PackSort/api/overview', {
        method: 'GET',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { 'Accept': 'application/json', 'X-Requested-With': 'fetch' }
      }).then(function (res) {
        var ct = String(res.headers.get('content-type') || '').toLowerCase();
        if (!res.ok || ct.indexOf('json') === -1) throw new Error('overview unavailable');
        return res.json();
      }).then(function (data) {
        if (stopped || !data) return;
        // 本局已离开候场：刷新本页，让服务端渲染出订单卡 / 归档态
        var activeId = data.activeSessionId || '';
        var activeStatus = String(data.activeSessionStatus || '');
        if (activeId === sessionId && activeStatus && activeStatus !== 'Lobby') {
          stop();
          window.location.reload();
          return;
        }
        // 本局已不是当前活跃对局（例如已被新开一局顶替）：也刷新一次，让页面给出空/失效提示
        if (activeId && activeId !== sessionId) {
          stop();
          window.location.reload();
          return;
        }
        schedule();
      }).catch(function () {
        // 登录失效 / 网络波动 / 页面切到后台：静默重试，不打扰用户
        schedule();
      });
    }

    document.addEventListener('visibilitychange', function () {
      if (!document.hidden && !stopped) {
        if (timer) window.clearTimeout(timer);
        poll();
      }
    });

    schedule();
  }

  ready(init);
})();
