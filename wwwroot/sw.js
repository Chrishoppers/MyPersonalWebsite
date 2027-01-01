/* Chris hopper PWA service worker
 * 策略：
 *  - 静态资源（css/js/图片/字体，仅同源 GET）：缓存优先，后台更新
 *  - 页面导航：只走网络，不缓存 HTML（避免登录态串号/过期页面），断网时回退离线页
 *  - API / SignalR Hub / 支付 / 登录：完全不拦截，交给浏览器
 *  - 修改缓存内容时请把 VERSION 加一
 */
const VERSION = 'ch-pwa-v3';
const STATIC_CACHE = VERSION + '-static';
const OFFLINE_URL = '/offline.html';

const CORE_ASSETS = [
  OFFLINE_URL,
  '/manifest.webmanifest',
  '/images/pwa/icon-192.png',
  '/images/pwa/icon-512.png'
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

self.addEventListener('fetch', function (event) {
  const request = event.request;
  if (request.method !== 'GET') return;

  let url;
  try { url = new URL(request.url); } catch (e) { return; }
  if (url.origin !== self.location.origin) return;
  if (request.headers.has('range')) return;

  // 页面导航：只走网络，成功不缓存；失败回退离线页
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(function () {
        return caches.match(OFFLINE_URL).then(function (res) {
          return res || new Response('离线了，请检查网络后重试。', {
            status: 503,
            headers: { 'Content-Type': 'text/plain; charset=utf-8' }
          });
        });
      })
    );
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
