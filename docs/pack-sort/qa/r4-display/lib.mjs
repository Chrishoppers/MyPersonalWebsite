/* Round 4 display E2E shared helpers (real backend 5088, real admin login, API-driven + browser-observed). Adapted from R3 lib. */
export const BASE = 'http://127.0.0.1:5088';
export const SHOTS = 'C:/Users/CSH/Desktop/1/scripts/pack-sort/e2e-r4-display/shots/';
export const REPORTS = 'C:/Users/CSH/Desktop/1/scripts/pack-sort/e2e-r4-display/';
export const fs = await import('node:fs');
fs.mkdirSync(SHOTS, { recursive: true });
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* 专用包装 PackCode（仅由物品声明强制使用；其余按标准箱尺寸+限重推荐）——来自 PackSort/Models/PackSortModels.cs Items。 */
export const PACK_CODE = {
  poster: 'TUBE', tablet: 'PADDED', poster_roll: 'TUBE', coffee: 'BAG', ssd: 'PADDED',
  certificates: 'DOC', icecream: 'COOL', ring: 'GIFT', figure: 'LUX', powerstation: 'HAZ'
};

/* 复刻 PackSortCatalog.Recommend（Models:521-539）：专用包装优先；否则在标准箱（handling 为空）中按 三边+1cm 且不超重 取第一档。 */
export function chooseSpec(order, specs) {
  const pool = specs || [];
  const forced = PACK_CODE[order.sku];
  if (forced) {
    const f = pool.find((s) => s.code === forced);
    if (f) return f;
  }
  const sorted = (order.dimsCm || []).slice().sort((a, b) => a - b);
  const std = pool.filter((s) => !s.handling);
  for (const s of std) {
    const box = (s.dimsCm || []).slice().sort((a, b) => a - b);
    if (sorted[0] + 1 <= box[0] && sorted[1] + 1 <= box[1] && sorted[2] + 1 <= box[2] && order.weightKg <= s.maxWeightKg) return s;
  }
  return std[std.length - 1] || pool[pool.length - 1];
}

export async function getPage(w = 1440, h = 900) {
  const NAME = 'pack-sort-r4-display';
  let task = null;
  try {
    const entries = await listTaskSpaces();
    const e = (entries || []).find((x) => x && x.name === NAME);
    if (!e) task = await createTaskSpace(NAME);
    else if (e.ownership === 'user') task = await claimTaskSpace(NAME);
    else if (e.ownership === 'agentDelegatedToUser') task = await takeOverTaskSpace(NAME);
    else task = await useTaskSpace(NAME);
  } catch (err) {
    task = await createTaskSpace(NAME);
  }
  let page = null;
  // The managed page p1 may be closed (browser restart, earlier run, page limit): reuse the newest live page of the task space, else create one.
  try {
    page = task.page('p1');
    await page.cdp('Runtime.evaluate', { expression: '1' });
  } catch (e) {
    try {
      const ps = (await task.pages()) || [];
      for (const cand of ps.slice().reverse()) {
        const label = cand.label || cand.id || cand;
        try { const p = task.page(label); await p.cdp('Runtime.evaluate', { expression: '1' }); page = p; break; } catch (e3) {}
      }
    } catch (e4) {}
    if (!page) page = await task.newPage();
  }
  await page.cdp('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w < 500 });
  return page;
}

export async function call(page, method, path, body) {
  return await page.evaluate(async ({ method, path, body }) => {
    const opt = { method, headers: {} };
    if (body !== undefined) { opt.headers['Content-Type'] = 'application/json'; opt.body = JSON.stringify(body); }
    const r = await fetch(path, opt);
    const txt = await r.text();
    let data = null;
    try { data = JSON.parse(txt); } catch (e) { data = txt; }
    return { status: r.status, data };
  }, { method, path, body });
}

export async function getState(page, sid) {
  const r = await call(page, 'GET', `/PackSort/api/sessions/${sid}/state`);
  const d = r.data;
  return d && d.state ? d.state : d;
}

export async function getOverview(page) {
  const r = await call(page, 'GET', '/PackSort/api/overview');
  return r.data;
}

export async function waitUi(page, fn, arg, timeout = 9000) {
  try { await page.waitForFunction(fn, arg, { timeout }); return true; } catch (e) { return false; }
}

export async function waitImages(page, timeout = 5000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    const pending = await page.evaluate(() => [...document.images].filter((i) => i.getClientRects().length && i.getAttribute('src') && !i.complete).length);
    if (!pending) return true;
    await sleep(130);
  }
  return false;
}

export async function armCreateCapture(page) {
  await page.evaluate(() => {
    window.__r4create = [];
    if (!window.__r4fetchPatched) {
      window.__r4fetchPatched = true;
      const orig = window.fetch;
      window.fetch = function (input, init) {
        const p = orig.apply(this, arguments);
        try {
          const url = typeof input === 'string' ? input : (input && input.url) || '';
          const method = ((init && init.method) || 'GET').toUpperCase();
          if (method === 'POST' && /\/PackSort\/api\/sessions(\?|$)/.test(url)) {
            const body = init && typeof init.body === 'string' ? init.body : null;
            p.then((r) => r.clone().json().then((j) => window.__r4create.push({ body, url, json: j })).catch(() => {})).catch(() => {});
          }
        } catch (e) {}
        return p;
      };
    }
  });
}

export async function scrollTo(page, sel, block = 'center', dy = 0) {
  await page.evaluate(({ sel, block, dy }) => {
    const el = document.querySelector(sel);
    if (!el) return;
    el.scrollIntoView({ block: block || 'center', behavior: 'instant' });
    if (dy) window.scrollBy(0, dy);
  }, { sel, block, dy });
  await sleep(300);
}

export async function scrollTop(page) {
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await sleep(260);
}

export async function viewShot(page, name) {
  await page.screenshot({ path: SHOTS + name });
  return name;
}

export async function fullShot(page, name) {
  const m = await page.evaluate(() => ({ w: document.documentElement.scrollWidth, h: document.documentElement.scrollHeight }));
  const shot = await page.cdp('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { x: 0, y: 0, width: m.w, height: Math.min(m.h, 16000), scale: 1 } });
  fs.writeFileSync(SHOTS + name, Buffer.from(shot.data, 'base64'));
  return name + ' ' + m.w + 'x' + m.h;
}

/* 原始码 / 条码审计：innerText 明文、innerHTML 明文、可见条码图数量、条码 URL 出现次数、破图。 */
export async function audit(page) {
  return await page.evaluate(() => {
    const txt = document.body.innerText || '';
    const html = document.body.innerHTML || '';
    const pat = /PSSORD:|PSSPEC:|PSLABEL:|PSNUM:|PSORD:|PSSKU:/g;
    const vis = [...document.images].filter((i) => i.getClientRects().length);
    /* 注意：Index 首屏“工牌 PACKING PASS”上的 /PackSort/Barcode?text=AURORA-PACKER-PASS 是静态品牌装饰条码，
       不属于任何订单 / 规格 / 标签 / 数字物料，也不承载任务数据；物料条码审计需排除它（并单独记录数量以便核对）。
       不能按 /PackSort/OrderSheet/ 链接排除——那是打印订单条码页的入口，不是条码资源。 */
    const isPassBadge = (i) => /[?&]text=AURORA-PACKER-PASS(&|$)/.test(i.getAttribute('src') || '');
    const passImgs = vis.filter(isPassBadge).length;
    const passUrls = (html.match(/\/PackSort\/Barcode\?text=AURORA-PACKER-PASS[^"'&]*/g) || []).length;
    const materialHtml = html.replace(/\/PackSort\/Barcode\?text=AURORA-PACKER-PASS[^"']*/g, '');
    const allBarcodeSrcs = [...document.images].map((i) => i.getAttribute('src') || '').filter((s) => /\/PackSort\/Barcode/.test(s) && !/AURORA-PACKER-PASS/.test(s));
    const visBarcodeSrcs = vis.map((i) => i.getAttribute('src') || '').filter((s) => /\/PackSort\/Barcode/.test(s) && !/AURORA-PACKER-PASS/.test(s));
    const isGoodsSrc = (s) => /[?&]text=PSSKU/.test(s);
    return {
      innerLeak: Array.from(new Set(txt.match(pat) || [])),
      htmlLeak: Array.from(new Set(html.match(pat) || [])),
      barcodeImgs: vis.filter((i) => /\/PackSort\/Barcode/.test(i.getAttribute('src') || '') && !isPassBadge(i)).length,
      barcodeUrlInHtml: (materialHtml.match(/\/PackSort\/Barcode/g) || []).length,
      visBarcodeSrcs, allBarcodeSrcs,
      nonGoodsBarcodeSrcs: allBarcodeSrcs.filter((s) => !isGoodsSrc(s)),
      nonGoodsBarcodeImgs: vis.filter((i) => /\/PackSort\/Barcode/.test(i.getAttribute('src') || '') && !isPassBadge(i) && !isGoodsSrc(i.getAttribute('src') || '')).length,
      goodsBarcodeImgs: vis.filter((i) => isGoodsSrc(i.getAttribute('src') || '')).length,
      emptySrcImgs: [...document.images].filter((i) => i.getClientRects().length && !(i.getAttribute('src') || '').trim()).length,
      noSrcImgs: [...document.images].filter((i) => i.getClientRects().length && !i.hasAttribute('src')).length,
      barcodeImgsWithEmptySrc: [...document.querySelectorAll('img')].filter((i) => i.getClientRects().length && /barcode|bc-|goods/i.test(String(i.className) + ' ' + String(i.parentElement && i.parentElement.className)) && !(i.getAttribute('src') || '').trim()).length,
      passBadgeImgs: passImgs,
      passBadgeUrls: passUrls,
      orderSheetLinks: (html.match(/\/PackSort\/OrderSheet\//g) || []).length,
      orderSheetVisible: [...document.querySelectorAll('a[href*="/PackSort/OrderSheet/"]')].filter((a) => a.getClientRects().length > 0).length,
      badImgs: vis.filter((i) => i.getAttribute('src') && i.complete && i.naturalWidth === 0).map((i) => (i.getAttribute('src') || '').slice(0, 80)),
      pendingImgs: vis.filter((i) => i.getAttribute('src') && !i.complete).length,
      imgCount: vis.length
    };
  });
}

/* 响应式布局审计（390 移动端专项）：页面级横向溢出 + 可见元素越界（忽略声明了横向裁剪/滚动的祖先内的元素）+ 关键新组件是否在视口内、文本是否溢出。 */
export async function auditLayout(page, at) {
  return await page.evaluate((at) => {
    const vw = window.innerWidth;
    const doc = document.documentElement;
    const clipped = (el) => {
      let p = el.parentElement;
      while (p && p !== document.body && p !== document.documentElement) {
        const cs = getComputedStyle(p);
        if (/(auto|scroll|hidden|clip)/.test(cs.overflowX)) return true;
        p = p.parentElement;
      }
      return false;
    };
    const bad = [];
    const all = document.querySelectorAll('#view-landing *, #view-lobby *, #view-playing *, #view-finished *');
    for (const el of all) {
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || cs.opacity === '0') continue;
      /* 纯装饰层（aria-hidden="true"，如 hero 光晕/轨道环）有意溢出并被页面 overflow-x 裁剪，不属于内容横向溢出。 */
      if (el.closest('[aria-hidden="true"]')) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 1 || r.height < 1) continue;
      if (r.right > vw + 1 || r.left < -1) {
        if (clipped(el)) continue;
        bad.push({ tag: el.tagName.toLowerCase(), cls: String(typeof el.className === 'string' ? el.className : '').slice(0, 56), left: Math.round(r.left), right: Math.round(r.right) });
      }
    }
    const seen = new Set(); const overflow = [];
    for (const b of bad) { const k = b.tag + '|' + b.cls + '|' + b.left + '|' + b.right; if (!seen.has(k)) { seen.add(k); overflow.push(b); } }
    const boxes = (sel) => [...document.querySelectorAll(sel)].filter((e) => { const cs = getComputedStyle(e); return cs.display !== 'none' && cs.visibility !== 'hidden' && e.getClientRects().length; }).map((e) => {
      const b = e.getBoundingClientRect();
      return { x: Math.round(b.left), r: Math.round(b.right), w: Math.round(b.width), h: Math.round(b.height), sw: e.scrollWidth, cw: e.clientWidth };
    });
    return {
      at: at || '', vw, innerW: window.innerWidth, docW: doc.scrollWidth, bodyW: document.body.scrollWidth, scrollX: Math.round(window.scrollX || 0), scrollY: Math.round(scrollY),
      overflowCount: bad.length, overflow: overflow.slice(0, 16),
      diffCards: boxes('#difficultyCards .diff-card'), matOpts: boxes('#materialModeOptions .mm-opt'), timeOpts: boxes('#timeLimitOptions > *'), rateRows: boxes('#landingRates .rate-row'),
      lbRows: boxes('#leaderboardBody .lb-row'), lbTabs: boxes('#leaderboardTabs > *'), lbFilters: boxes('#leaderboardFilters > *'), lbMeta: boxes('#lbSummary'),
      historyRows: boxes('#historyBody .hist-row'), shiftBadges: boxes('#view-playing .shift-title > *, #view-playing .shift-stats > *'),
      judgeOpts: boxes('#view-playing .judge-opt'), specOpts: boxes('#view-playing .spec-opt'), numItems: boxes('#view-playing .num-ro-item'),
      labelCards: boxes('#view-playing .label-card'), incidentCards: boxes('#view-playing .incident-card'), aiPanel: boxes('#view-playing #aiPanel'),
      histRows: boxes('#historyBody .hist-row')
    };
  }, at || '');
}

export async function readUi(page) {
  return await page.evaluate(() => {
    const q = (s) => document.querySelector(s);
    const txt = (s) => { const e = q(s); return e ? e.innerText.replace(/\s+/g, ' ').trim() : null; };
    const view = ['landing', 'lobby', 'playing', 'finished'].find((v) => { const e = q('#view-' + v); return e && !e.hidden; }) || null;
    const ws = q('#workspace');
    const stage = ws ? ws.querySelector('.stage') : null;
    const active = q('#view-playing .spec-options') || q('#view-playing .judge-grid');
    return {
      view,
      wsStageClass: stage ? stage.className : null,
      wsText: ws ? ws.innerText.replace(/\s+/g, ' ').trim() : '',
      ticket: txt('#view-playing .ticket'),
      inputs: [...document.querySelectorAll('#view-playing input, #view-playing textarea, #view-playing select')].map((i) => i.tagName + ':' + (i.id || i.name || i.type)),
      numForm: !!q('#numForm'), numSubmit: !!q('#numSubmit'),
      numItems: [...document.querySelectorAll('#view-playing .num-ro-item')].map((e) => (e.getAttribute('data-num-key') || '?') + '=' + ((e.querySelector('.nro-value b') || {}).innerText || '')),
      numHero: txt('#view-playing .num-ro-hero'),
      numHead: txt('#view-playing .stage-head'),
      numTips: [...document.querySelectorAll('#view-playing .num-ro-tips > *')].map((e) => e.innerText.replace(/\s+/g, ' ').trim().slice(0, 110)),
      numKicker: txt('#view-playing .nrr-kicker'),
      numCount: txt('#view-playing .nrr-count'),
      hasReadonly: !!q('#view-playing .stage-numeric-ro'),
      mode: (() => { const e = q('#view-playing .stage-numeric, #view-playing .stage'); return e ? e.getAttribute('data-mode') : null; })(),
      wsCount: q('#ordersCount') ? q('#ordersCount').innerText.replace(/\s+/g, ' ').trim() : null,
      orderCards: [...document.querySelectorAll('#ordersList .order-card')],
      orderCardsN: document.querySelectorAll('#ordersList .order-card').length,
      cardTexts: [...document.querySelectorAll('#ordersList .order-card')].slice(0, 4).map((e) => e.innerText.replace(/\s+/g, ' ').trim().slice(0, 150)),
      physNotes: [...document.querySelectorAll('#view-playing .oc-physical, #view-playing .order-physical, #view-playing .osp-card, #view-playing .spec-physical-note, #view-playing .label-physical')].map((e) => e.innerText.replace(/\s+/g, ' ').trim().slice(0, 110)),
      aiText: txt('#aiPanel') ? txt('#aiPanel').slice(0, 520) : null,
      incCards: [...document.querySelectorAll('#aiPanel .incident-card')].map((e) => ({ kind: e.getAttribute('data-kind'), text: e.innerText.replace(/\s+/g, ' ').trim().slice(0, 300) })),
      incStandby: txt('#aiPanel .incident-standby'),
      incHist: [...document.querySelectorAll('#aiPanel .incident-hist .ih-row')].map((e) => e.innerText.replace(/\s+/g, ' ').trim().slice(0, 130)),
      feed: [...document.querySelectorAll('#feedList .feed-item')].slice(0, 8).map((e) => e.innerText.replace(/\s+/g, ' ').trim().slice(0, 140)),
      toasts: [...document.querySelectorAll('#psToasts .ps-toast, #psToasts .toast')].map((e) => e.innerText.replace(/\s+/g, ' ').trim().slice(0, 150)),
      shift: { diff: txt('#shiftDiffBadge'), ai: txt('#shiftAiBadge'), mode: txt('#shiftModeText'), timed: txt('#shiftTimedBadge'), timerLabel: txt('#statTimerLabel'), stats: [txt('#statTimer'), txt('#statProgress'), txt('#statEarned'), txt('#statDeducted'), txt('#statEventBonus'), txt('#statNet')], topbarText: txt('#view-playing .shift-strip'), topbarScrollW: (() => { const e = q('#view-playing .shift-strip'); return e ? { sw: e.scrollWidth, cw: e.clientWidth, h: Math.round(e.getBoundingClientRect().height) } : null; })() },
      timedBadge: txt('#shiftTimedBadge'), timerCls: (() => { const e = q('#view-playing .sstat.stat-timer'); return e ? e.className : null; })(),
      goodsCardImgs: [...document.querySelectorAll('#ordersList .order-card img')].map((i) => (i.getAttribute('src') || '').slice(0, 70)), orderCardImgs: [...document.querySelectorAll('#ordersList .order-card img')].map((i) => ({ src: (i.getAttribute('src') || '').slice(0, 70), ok: i.complete && i.naturalWidth > 0 })),
      sheet: (() => { const r = q('#railOrderSheet'); return r ? { hidden: r.hidden, href: r.getAttribute('href') } : null; })(),
      labels: [...document.querySelectorAll('#view-playing .label-card')].map((e) => ({ cls: e.className, txt: e.innerText.replace(/\s+/g, ' ').trim().slice(0, 80), img: !!e.querySelector('img') })),
      gridInfo: (() => { const g = q('#view-playing .label-grid'); return g ? { n: g.children.length, cols: getComputedStyle(g).gridTemplateColumns.split(' ').length, ch: g.clientHeight, sh: g.scrollHeight } : null; })(),
      specInfo: (() => { const g = q('#view-playing .spec-options'); return g ? { n: g.children.length, cls: g.className, codes: [...g.children].map((c) => c.getAttribute('data-spec')) } : null; })(),
      judgeInfo: (() => { const g = q('#view-playing .judge-grid'); return g ? { n: g.children.length, codes: [...g.children].map((c) => c.getAttribute('data-spec')) } : null; })(),
      recText: (() => { const e = q('#view-playing .rec-tag, #view-playing .rec-tag-auto'); return e ? e.innerText.replace(/\s+/g, ' ').trim() : null; })(),
      stageTitle: txt('#view-playing .stage-title'),
      stageEyebrow: txt('#view-playing .stage-eyebrow'),
      barcodeCards: [...document.querySelectorAll('#view-playing .spec-barcode-card, #view-playing .label-barcode, #view-playing .order-scan-card, #view-playing .lc-barcode-box, #view-playing .oc-barcode, #view-playing .order-scan-wrap')].map((e) => ({ cls: String(e.className).slice(0, 60), img: !!e.querySelector('img') })),
      extraTags: [...document.querySelectorAll('#view-playing .is-extra, #view-playing .extra-tag, #view-playing .oc-extra-tag, #view-playing .tc-extra, #view-playing .lc-extra-tag, #view-playing .label-card.is-extra')].map((e) => e.innerText.replace(/\s+/g, ' ').trim().slice(0, 50)).filter((t, i, a) => a.indexOf(t) === i),
      banner: txt('#view-playing .order-banner'),
      wsBarcodes: ws ? { imgs: [...ws.querySelectorAll('img')].filter((i) => /\/PackSort\/Barcode/.test(i.getAttribute('src') || '')).length, urls: (ws.innerHTML.match(/\/PackSort\/Barcode/g) || []).length } : { imgs: 0, urls: 0 }
    };
  });
}

export async function readLobby(page) {
  return await page.evaluate(() => {
    const q = (s) => document.querySelector(s);
    const txt = (s) => { const e = q(s); return e ? e.innerText.replace(/\s+/g, ' ').trim() : null; };
    return {
      view: ['landing', 'lobby', 'playing', 'finished'].find((v) => { const e = q('#view-' + v); return e && !e.hidden; }) || null,
      banner: txt('#lobbyDiffBanner'),
      flow: txt('#lobbyFlowText'),
      orderCount: txt('#lobbyOrderCount'), orderCount2: txt('#lobbyOrderCount2'),
      rateRange: txt('#lobbyRateRange'), rateRangeSub: txt('#lobbyRateRangeSub'),
      materials: txt('#lobbyMaterialCount'), materialSub: txt('#lobbyMaterialSub'),
      qr: !!q('#view-lobby img[src*="Qr"], #view-lobby img[src*="qr"], #view-lobby .lobby-qr img, #view-lobby .qr-box img, #view-lobby canvas'),
      imgs: [...document.querySelectorAll('#view-lobby img')].filter((i) => i.getClientRects().length).map((i) => ({ src: (i.getAttribute('src') || '').slice(0, 56), ok: i.complete && i.naturalWidth > 0 })),
      orderSheet: (() => { const b = q('#btnLobbyOrderSheet'); return b ? { hidden: b.hidden, href: b.getAttribute('href'), text: b.innerText.trim() } : null; })(),
      room: txt('#lobbyRoomCode'),
      title: txt('#view-lobby h1, #view-lobby .lobby-title')
    };
  });
}

export async function readFinish(page) {
  return await page.evaluate(() => {
    const q = (s) => document.querySelector(s);
    const txt = (s) => { const e = q(s); return e ? e.innerText.replace(/\s+/g, ' ').trim() : null; };
    return {
      badge: txt('#finishDiffBadge'), sub: txt('#finishSub'), meta: txt('#finishDiffMeta'), payslipDiff: txt('#finishPayslipDiff'),
      headline: txt('#finishHeadline'), eyebrow: txt('#finishEyebrow'), timedBadge: txt('#finishTimedBadge'),
      lb: { panelHidden: (() => { const e = q('#finishLbPanel'); return e ? e.hidden : null; })(), txt: txt('#finishLbPanel'), pill: txt('#finishLbPill'), body: txt('#finishLbBody') },
      money: [...document.querySelectorAll('#view-finished .finish-money > *')].map((e) => e.innerText.replace(/\s+/g, ' ').trim()),
      eventRow: txt('#finishEventRow'), eventBonus: txt('#finishEventBonus'), eventCount: txt('#finishEventCount'),
      earned: txt('#finishEarned'), deduction: txt('#finishDeduction'), eventKpi: txt('#finishEventKpi'), net: txt('#finishNet'),
      kpis: [...document.querySelectorAll('#view-finished .finish-kpis > *')].map((e) => e.innerText.replace(/\s+/g, ' ').trim()),
      orders: [...document.querySelectorAll('#finishOrderList > *')].slice(0, 14).map((e) => e.innerText.replace(/\s+/g, ' ').trim().slice(0, 140)),
      ledger: [...document.querySelectorAll('#finishLedger > *')].slice(0, 30).map((e) => e.innerText.replace(/\s+/g, ' ').trim().slice(0, 120)),
      buttons: ['#btnPlayAgain', '#btnFinishHome', '#btnFinishOrderSheet'].map((s) => { const b = q(s); return b ? { id: s, hidden: b.hidden, text: b.innerText.replace(/\s+/g, ' ').trim(), href: b.getAttribute('href') } : null; }),
      badImgs: [...document.images].filter((i) => i.getClientRects().length && i.getAttribute('src') && i.complete && i.naturalWidth === 0).map((i) => (i.getAttribute('src') || '').slice(0, 70))
    };
  });
}

/* 登录守卫：若被重定向到 /Auth/Login 则真实填表登录 admin/admin123456。 */
export async function ensureAdminLogin(page) {
  await page.goto(BASE + '/PackSort');
  await sleep(500);
  const url = await page.evaluate(() => location.pathname);
  if (url.indexOf('/Auth/Login') >= 0 || url.indexOf('/Login') >= 0) {
    await waitUi(page, () => !!document.querySelector('input[name="username"], input[name="Username"], #loginUser, #Username'), undefined, 8000);
    await page.evaluate(() => {
      const u = document.querySelector('input[name="username"], input[name="Username"], #loginUser, #Username, input[name="userName"]');
      const p = document.querySelector('input[type="password"]');
      const set = (el, v) => { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); };
      if (u) set(u, 'admin');
      if (p) set(p, 'admin123456');
      const f = (u && u.form) || document.querySelector('form');
      if (f) f.submit();
    });
    /* 等登录 POST 完成并离开 /Auth/Login（服务刚重启时可能较慢）。 */
    for (let i = 0; i < 40; i++) {
      await sleep(250);
      let p = '';
      try { p = await page.evaluate(() => location.pathname); } catch (e) { continue; }
      if (p.indexOf('/Auth/Login') < 0) break;
    }
    await sleep(300);
    await page.goto(BASE + '/PackSort');
    await sleep(600);
  }
  return await page.evaluate(() => location.pathname);
}
