const task = await useTaskSpace("eidolon v1.0.3 移动与数据可见性");
const page = task.page("p1");
const out = [];
const log = (...a) => { out.push(a.join(" ")); };
await page.cdp("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
await page.cdp("Network.setCacheDisabled", { cacheDisabled: true });
await page.goto("http://127.0.0.1:5088/Auth/Login?demo=admin&returnUrl=/Admin/Mbti");
await page.waitForFunction(() => location.pathname.toLowerCase().startsWith("/admin/mbti"), undefined, { timeout: 25000 });
await page.waitForFunction(() => !!document.querySelector("#mbtaPanel-overview .mbta-kpi"), undefined, { timeout: 25000 });
await page.waitForTimeout(1000);

const collect = () => page.evaluate(() => {
  const tabs = [...document.querySelectorAll(".mbta-tab")].map(t => { const r = t.getBoundingClientRect(); return { text: t.innerText.replace(/\s+/g, " ").trim(), l: Math.round(r.left), r: Math.round(r.right), w: Math.round(r.width), h: Math.round(r.height) }; });
  const sw = document.documentElement.scrollWidth, cw = document.documentElement.clientWidth;
  const fixed = [...document.querySelectorAll("body *")].filter(el => { const s = getComputedStyle(el); const r = el.getBoundingClientRect(); return s.position === "fixed" && s.display !== "none" && s.visibility !== "hidden" && r.width > 0; }).map(el => ({ cls: el.className && String(el.className).slice(0, 50), l: Math.round(el.getBoundingClientRect().left), r: Math.round(el.getBoundingClientRect().right) }));
  return { sw, cw, pageH: document.documentElement.scrollHeight, tabs, fixed };
});
log("OVERVIEW", JSON.stringify(await collect()));
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/v103-admin-overview-mobile.png" });

await page.evaluate(() => document.querySelector('.mbta-tab[data-mbta-tab="sessions"]').click());
await page.waitForTimeout(1400);
const sessions = await page.evaluate(() => {
  const root = document.querySelector("#mbtaPanel-sessions");
  const banner = root.querySelector(".mbta-scope-banner");
  const cards = [...root.querySelectorAll(".mbta-session-card")];
  const tableWrap = root.querySelector(".mbta-sessions-table-wrap");
  const userSel = document.querySelector("#mbtaSessionsUser");
  const r = cards[0]?.getBoundingClientRect();
  return { activeTab: document.querySelector(".mbta-tab.is-active")?.innerText.replace(/\s+/g, " ").trim(), banner: banner?.innerText.replace(/\s+/g, " ").trim(), cards: cards.length, firstCard: r ? { w: Math.round(r.width), l: Math.round(r.left), r: Math.round(r.right), h: Math.round(r.height) } : null, tableDisplay: tableWrap ? getComputedStyle(tableWrap).display : null, options: userSel ? [...userSel.options].map(o => ({ v: o.value, t: o.textContent.trim() })) : null, userSelW: userSel ? Math.round(userSel.getBoundingClientRect().width) : null, bodyText: root.innerText.replace(/\s+/g, " ").slice(0, 320), sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, pageH: document.documentElement.scrollHeight };
});
log("SESSIONS", JSON.stringify(sessions));
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/v103-admin-sessions-mobile.png" });

await page.evaluate(() => { const s = document.querySelector("#mbtaSessionsUser"); s.value = "2"; s.dispatchEvent(new Event("change", { bubbles: true })); });
await page.waitForTimeout(1100);
log("FILTERED", JSON.stringify(await page.evaluate(() => ({ banner: document.querySelector("#mbtaPanel-sessions .mbta-scope-banner")?.innerText.replace(/\s+/g, " ").trim(), cards: document.querySelectorAll("#mbtaPanel-sessions .mbta-session-card").length, options: (() => { const s = document.querySelector("#mbtaSessionsUser"); return s ? { value: s.value, text: s.options[s.selectedIndex]?.textContent.trim() } : null; })() }))));
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/v103-admin-sessions-filtered-mobile.png" });

await page.evaluate(() => document.querySelector(".mbta-session-card").click());
await page.waitForTimeout(1400);
const drawer = await page.evaluate(() => { const d = document.querySelector(".mbta-drawer"); const r = d?.getBoundingClientRect(); return { open: !!document.querySelector(".mbta-drawer-layer.is-open, .mbta-drawer.is-open") || (d && getComputedStyle(d).visibility !== "hidden"), drawer: r ? { w: Math.round(r.width), l: Math.round(r.left), r: Math.round(r.right) } : null, text: d ? d.innerText.replace(/\s+/g, " ").slice(0, 160) : null, sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }; });
log("DRAWER", JSON.stringify(drawer));
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/v103-admin-drawer-mobile.png" });
await page.evaluate(() => document.querySelector('[data-mbta-action="close-drawer"]')?.click());
await page.waitForTimeout(700);

await page.evaluate(() => document.querySelector('.mbta-tab[data-mbta-tab="ai"]').click());
await page.waitForTimeout(1400);
log("AI", JSON.stringify(await page.evaluate(() => { const root = document.querySelector("#mbtaPanel-ai"); const cards = [...root.querySelectorAll(".mbta-log-card")]; const r = cards[0]?.getBoundingClientRect(); const dw = root.querySelector(".mbta-logs-desktop"); return { cards: cards.length, first: r ? { w: Math.round(r.width), l: Math.round(r.left), r: Math.round(r.right) } : null, desktopDisplay: dw ? getComputedStyle(dw).display : null, text: root.innerText.replace(/\s+/g, " ").slice(0, 300), sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }; })));
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/v103-admin-ai-mobile.png" });

await page.evaluate(() => document.querySelector('.mbta-tab[data-mbta-tab="users"]').click());
await page.waitForTimeout(1200);
log("USERS", JSON.stringify(await page.evaluate(() => { const root = document.querySelector("#mbtaPanel-users"); const btn = root.querySelector("[data-mbta-view-user]"); const r = btn?.getBoundingClientRect(); return { userCards: root.querySelectorAll(".mbta-user-card").length, viewBtn: r ? { w: Math.round(r.width), h: Math.round(r.height), text: btn.innerText.trim() } : null, userTopH: Math.round(root.querySelector(".mbta-user-top")?.getBoundingClientRect().height || 0), sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }; })));
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/v103-admin-users-mobile.png", fullPage: false });

await page.evaluate(() => { const root = document.querySelector("#mbtaPanel-users"); const b = [...root.querySelectorAll("[data-mbta-view-user]")].find(x => x.getAttribute("data-mbta-view-user") === "2"); b?.click(); });
await page.waitForTimeout(1600);
log("USER_JUMP", JSON.stringify(await page.evaluate(() => ({ activeTab: document.querySelector('.mbta-tab.is-active')?.innerText.replace(/\s+/g, " ").trim(), banner: document.querySelector("#mbtaPanel-sessions .mbta-scope-banner")?.innerText.replace(/\s+/g, " ").trim(), cards: document.querySelectorAll("#mbtaPanel-sessions .mbta-session-card").length, userSel: (() => { const s = document.querySelector("#mbtaSessionsUser"); return s ? { value: s.value, text: s.options[s.selectedIndex]?.textContent.trim() } : null; })(), pageH: document.documentElement.scrollHeight, scrollY: Math.round(scrollY) }))));
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/v103-admin-userjump-mobile.png" });

console.log(out.join("\n"));
