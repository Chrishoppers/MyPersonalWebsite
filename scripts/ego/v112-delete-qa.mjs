let task;
try { task = await useTaskSpace("eidolon delete semantics qa"); } catch (e) { task = await createTaskSpace("eidolon delete semantics qa"); }
const page = task.page("p1");
const sleep = (ms) => page.waitForTimeout(ms);
const PID = "d311ea90dfea484d9746a066df457d8a";
await page.cdp("Network.setCacheDisabled", { cacheDisabled: true });
await page.cdp("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
try { await page.goto("http://127.0.0.1:5088/Auth/Login?demo=admin&returnUrl=/Admin/Mbti"); } catch (e) { console.log("GOTO_WARN_ADMIN", e.message); }
await page.waitForFunction(() => location.pathname.toLowerCase().startsWith("/admin/mbti") && !!document.querySelector("#mbtaPanel-overview .mbta-kpi"), undefined, { timeout: 30000 });
await sleep(900);
await page.evaluate(() => document.querySelector('.mbta-tab[data-mbta-tab="sessions"]').click());
await sleep(1700);
console.log("ADMIN_LIST", JSON.stringify(await page.evaluate(() => {
  const panel = document.querySelector("#mbtaPanel-sessions");
  const rows = [...panel.querySelectorAll(".mbta-sessions-table-wrap tbody tr")];
  const tr = rows.find(r => /tester/.test(r.textContent || ""));
  return {
    total: rows.length,
    testerRowText: tr ? tr.innerText.replace(/\s+/g, " ").slice(0, 240) : null,
    userDeletedPill: tr ? !!(tr.querySelector(".mbta-user-deleted-pill")) : false,
    pillText: tr && tr.querySelector(".mbta-user-deleted-pill") ? tr.querySelector(".mbta-user-deleted-pill").innerText.trim() : null,
    statusOptions: [...document.querySelectorAll("#mbtaSessionsStatus option")].map(o => o.textContent.trim()),
    overflow: document.documentElement.scrollWidth === document.documentElement.clientWidth
  };
})));
await page.evaluate(() => { const r = [...document.querySelectorAll("#mbtaPanel-sessions .mbta-sessions-table-wrap tbody tr")].find(r => /tester/.test(r.textContent || "")); r && r.scrollIntoView({ block: "center" }); });
await sleep(500);
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/v112-admin-deleted-list.png" });
// open tester drawer
await page.evaluate(() => { const r = [...document.querySelectorAll("#mbtaPanel-sessions .mbta-sessions-table-wrap tbody tr")].find(r => /tester/.test(r.textContent || "")); r && r.click(); });
await sleep(1800);
console.log("ADMIN_DRAWER", JSON.stringify(await page.evaluate(() => {
  const d = document.querySelector("#mbtaDrawer");
  const banner = document.querySelector(".mbta-user-deleted-banner");
  return {
    drawerOpen: d ? getComputedStyle(d).display !== "none" && d.getBoundingClientRect().width > 0 : false,
    banner: banner ? banner.innerText.replace(/\s+/g, " ").trim() : null,
    title: document.querySelector("#mbtaDrawerTitle") ? document.querySelector("#mbtaDrawerTitle").innerText : null,
    hasPill: !!(d && d.querySelector(".mbta-user-deleted-pill")),
    bodyOverflow: document.documentElement.scrollWidth === document.documentElement.clientWidth
  };
})));
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/v112-admin-deleted-drawer.png" });
await page.keyboard.press("Escape");
await sleep(500);
// filter: user_deleted
await page.evaluate(() => { const s = document.querySelector("#mbtaSessionsStatus"); s.value = "user_deleted"; s.dispatchEvent(new Event("change", { bubbles: true })); });
await sleep(1700);
console.log("FILTER", JSON.stringify(await page.evaluate(() => ({
  rows: [...document.querySelectorAll("#mbtaPanel-sessions .mbta-sessions-table-wrap tbody tr")].map(r => r.innerText.replace(/\s+/g, " ").slice(0, 120)),
  countText: (document.querySelector("#mbtaSessionsCount") || document.querySelector(".mbta-count"))?.innerText || null
})), null, 2));
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/v112-admin-deleted-filter.png" });

// User-side view: tester
try { await page.goto("http://127.0.0.1:5088/Auth/Login?demo=tester&returnUrl=/Mbti"); } catch (e) { console.log("GOTO_WARN_TESTER", e.message); }
await page.waitForFunction(() => !!document.querySelector("#landingStatus .e-status-card"), undefined, { timeout: 20000 });
await sleep(1600);
console.log("TESTER_LANDING", JSON.stringify(await page.evaluate(() => ({
  url: location.href,
  notice: document.querySelector(".e-notice") ? document.querySelector(".e-notice").innerText.replace(/\s+/g, " ").trim() : null,
  user: document.querySelector("[data-username]")?.getAttribute("data-username") || null
}))));
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/v112-tester-after-delete-landing.png" });
try { await page.goto("http://127.0.0.1:5088/Mbti/Report/" + PID); } catch (e) { console.log("GOTO_WARN_REPORT", e.message); }
await page.waitForFunction(() => !!document.querySelector("#landingStatus .e-status-card"), undefined, { timeout: 20000 });
await sleep(1500);
console.log("TESTER_REPORT_REDIRECT", JSON.stringify(await page.evaluate(() => ({
  url: location.href,
  notice: document.querySelector(".e-notice") ? document.querySelector(".e-notice").innerText.replace(/\s+/g, " ").trim() : null,
  reportPage: !!document.querySelector("#reportPage")
}))));
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/v112-tester-after-delete-notice.png" });
try { await page.goto("http://127.0.0.1:5088/Mbti/Me"); } catch (e) { console.log("GOTO_WARN_ME", e.message); }
await page.waitForFunction(() => !!document.querySelector("#eidolonMe"), undefined, { timeout: 20000 });
await sleep(2600);
console.log("TESTER_ME", JSON.stringify(await page.evaluate(() => ({
  historyCards: document.querySelectorAll(".e-history__item, .e-me-history .e-hist, .e-history-item").length,
  historyText: (document.querySelector(".e-history") || document.querySelector(".e-me-history") || document.body).innerText.replace(/\s+/g, " ").slice(0, 220),
  titlesCount: document.querySelectorAll(".e-me-title-card, .e-title-row").length,
  emptyTexts: [...document.querySelectorAll(".e-empty, .e-history-empty, [class*='empty']")].map(e => e.innerText.replace(/\s+/g, " ").slice(0, 120)).slice(0, 5),
  bodyHasTitle: /月海吟游者|奇点辩论家/.test(document.body.innerText),
  hasReportLink: !!document.querySelector('a[href*="/Mbti/Report/"]'),
  error: document.body.innerText.includes("出错了") || document.body.innerText.includes("Exception")
}), null, 2)));
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/v112-tester-after-delete-me.png", fullPage: false });

// Mobile admin: user_deleted row visible
await page.cdp("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
try { await page.goto("http://127.0.0.1:5088/Auth/Login?demo=admin&returnUrl=/Admin/Mbti"); } catch (e) { console.log("GOTO_WARN_ADMIN_MOBILE", e.message); }
await page.waitForFunction(() => location.pathname.toLowerCase().startsWith("/admin/mbti") && !!document.querySelector("#mbtaPanel-overview .mbta-kpi"), undefined, { timeout: 30000 });
await sleep(900);
await page.evaluate(() => document.querySelector('.mbta-tab[data-mbta-tab="sessions"]').click());
await sleep(1500);
await page.evaluate(() => { const s = document.querySelector("#mbtaSessionsStatus"); if (s) { s.value = "user_deleted"; s.dispatchEvent(new Event("change", { bubbles: true })); } });
await sleep(1600);
console.log("ADMIN_MOBILE_DELETED", JSON.stringify(await page.evaluate(() => {
  const panel = document.querySelector("#mbtaPanel-sessions");
  const cards = [...panel.querySelectorAll(".mbta-session-card")];
  const card = document.querySelector(".mbta-session-card");
  return {
    cards: cards.length,
    cardText: card ? card.innerText.replace(/\s+/g, " ").slice(0, 260) : null,
    hasPill: !!(card && card.querySelector(".mbta-user-deleted-pill")),
    width: card ? Math.round(card.getBoundingClientRect().width) : null,
    pageH: document.documentElement.scrollHeight,
    overflow: document.documentElement.scrollWidth === document.documentElement.clientWidth
  };
})));
await page.evaluate(() => { const c = document.querySelector(".mbta-session-card"); c && c.scrollIntoView({ block: "center" }); });
await sleep(500);
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/v112-admin-deleted-mobile.png" });
