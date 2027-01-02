/* Chris hopper PWA service worker
 * 策略：
 *  - 静态资源（css/js/图片/字体，仅同源 GET）：缓存优先，后台更新
 *  - 页面导航：只走网络，不缓存 HTML（避免登录态串号/过期页面）
 *      网络失败 / Render 部署或休眠返回 5xx / 超过 10 秒无响应 → 先显示站内占位页（offline.html）
 *      占位页会每 5 秒探测服务器，恢复后自动刷新
 *  - API / SignalR Hub / 支付 / 登录：完全不拦截，交给浏览器
 *  - 修改缓存内容时请把 VERSION 加一
 */
const VERSION = 'ch-pwa-v7';
const STATIC_CACHE = VERSION + '-static';
const OFFLINE_URL = '/offline.html';
const NAV_TIMEOUT_MS = 10000;

const CORE_ASSETS = [
  OFFLINE_URL,
  '/manifest.webmanifest',
  '/images/pwa/icon-192.png',
  '/images/pwa/icon-512.png',
  '/images/pwa/icon-maskable-512.png',
  '/css/app-shell.css',
  '/css/theme.css',
  '/js/pwa.js',
  '/js/theme.js'
];

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(STATIC_CACHE)
      .then(function (cache) {
        return cache.addAll(CORE_ASSETS.map(function (u) {
          return new Request(u, { cache: 'reload' });
        }));
      })
      .then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys()
      .then(function (keys) {
        return Promise.all(keys.map(function (key) {
          if (key.indexOf('ch-pwa-') === 0 && key !== STATIC_CACHE) {
            return caches.delete(key);
          }
          return Promise.resolve();
        }));
      })
      .then(function () { return self.clients.claim(); })
  );
});

// 实时通信 / 接口 / 敏感路径：一律不缓存
const BYPASS_RE = /^\/(api|Pay|Auth|Admin|signin|logout|hubs?|signalr)\b|^\/(messageHub|partyHub|werewolfHub|solverHub|boardGameHub|ticketHub|spyGameHub|packSortHub|hxdaHub)(\/|$)/i;

// 占位页：服务器部署中 / 唤醒中 / 断网时先顶替页面内容
function offlineFallback() {
  return caches.match(OFFLINE_URL, { cacheName: STATIC_CACHE }).then(function (res) {
    return res || new Response(
      '<!DOCTYPE html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
      '<title>正在连接 · Chris hopper</title><body style="margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#05060f;color:#e8f0ff;font:15px/1.9 system-ui,sans-serif;text-align:center;padding:24px">' +
      '<div><h1 style="font-size:20px">正在连接星图…</h1><p style="color:#8ea4c0">服务器可能正在唤醒或部署新版本，请稍后重新加载。</p>' +
      '<button onclick="location.reload()" style="padding:10px 26px;border-radius:999px;border:1px solid #6aa7d8;background:#12233a;color:#c5ebff">重新加载</button></div></body></html>',
      { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
    );
  });
}

// 页面导航：优先真实页面；部署/休眠期间先显示站内占位页
function handleNavigation(request) {
  const network = fetch(request).catch(function () { return null; });
  const timeout = new Promise(function (resolve) {
    setTimeout(function () { resolve('timeout'); }, NAV_TIMEOUT_MS);
  });

  return Promise.race([network, timeout]).then(function (result) {
    if (result === 'timeout' || result === null) {
      return offlineFallback();
    }
    // Render 部署中 / 服务不可用时通常返回 502 / 503 / 504
    if (result.status >= 500) {
      try { if (result.body) result.body.cancel(); } catch (e) { }
      return offlineFallback();
    }
    return result;
  });
}

self.addEventListener('fetch', function (event) {
  const request = event.request;
  if (request.method !== 'GET') return;

  let url;
  try { url = new URL(request.url); } catch (e) { return; }
  if (url.origin !== self.location.origin) return;
  if (request.headers.has('range')) return;

  // 页面导航：成功不缓存；失败 / 超时 / 5xx 回退站内占位页
  if (request.mode === 'navigate') {
    event.respondWith(handleNavigation(request));
    return;
  }

  // 只处理静态资源
  const dest = request.destination;
  if (dest !== 'style' && dest !== 'script' && dest !== 'image' && dest !== 'font') return;
  if (BYPASS_RE.test(url.pathname)) return;

  event.respondWith(
    caches.open(STATIC_CACHE).then(function (cache) {
      return cache.match(request).then(function (cached) {
        const network = fetch(request).then(function (response) {
          if (response && response.ok && response.type === 'basic') {
            cache.put(request, response.clone()).catch(function () {});
          }
          return response;
        }).catch(function () {
          return cached || Response.error();
        });
        // 缓存优先，同时后台更新（stale-while-revalidate）
        return cached || network;
      });
    })
  );
});
