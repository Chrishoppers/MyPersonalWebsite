const task = await createTaskSpace("eidolon v1.0.3 移动与数据可见性");
const page = task.page("p1");
await page.cdp("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
await page.cdp("Network.setCacheDisabled", { cacheDisabled: true });
await page.goto("http://127.0.0.1:5088/Auth/Login?demo=admin&returnUrl=/Admin/Mbti");
await page.waitForFunction(() => location.pathname.toLowerCase() === "/admin/mbti", undefined, { timeout: 25000 });
await page.waitForFunction(() => document.querySelectorAll("#mbtiAdmin .mbta-kpi").length > 0, undefined, { timeout: 20000 });
await page.waitForTimeout(2500);
console.log("ADMIN_MOBILE", JSON.stringify(await page.evaluate(() => {
  const h = document.documentElement;
  const out = [];
  document.querySelectorAll("#mbtiAdmin *").forEach(el => {
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0 && (r.right > innerWidth + 2 || r.left < -2)) {
      const s = getComputedStyle(el);
      if (s.position !== "fixed" && !el.closest(".mbta-sr-only") && !el.closest("[aria-hidden='true']")) out.push({ tag: el.tagName, cls: String(el.className).slice(0, 80), l: Math.round(r.left), r: Math.round(r.right), w: Math.round(r.width) });
    }
  });
  const wrap = document.querySelector(".mbta-table-wrap");
  const kpis = [...document.querySelectorAll("#mbtiAdmin .mbta-kpi")].slice(0, 4).map(e => Math.round(e.getBoundingClientRect().width));
  return { scrollW: h.scrollWidth, clientW: h.clientWidth, pageH: h.scrollHeight, out: out.slice(0, 12), tableWrap: wrap ? { cw: wrap.clientWidth, sw: wrap.scrollWidth } : null, kpis, tabs: [...document.querySelectorAll("#mbtiAdmin .mbta-tab")].slice(0, 6).map(e => Math.round(e.getBoundingClientRect().width)), title: document.querySelector("#mbtiAdmin h1")?.textContent?.trim() };
}), null, 1));
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/mob3-admin-overview.png" });
await page.evaluate(() => { const b = document.querySelector('#mbtiAdmin [data-mbta-tab="sessions"]'); if (b) b.click(); });
await page.waitForTimeout(1800);
console.log("ADMIN_SESSIONS", JSON.stringify(await page.evaluate(() => {
  const wrap = document.querySelector(".mbta-table-wrap");
  const rows = document.querySelectorAll("[data-mbta-session-row]");
  return { rows: rows.length, wrap: wrap ? { cw: wrap.clientWidth, sw: wrap.scrollWidth, left: Math.round(wrap.getBoundingClientRect().left), right: Math.round(wrap.getBoundingClientRect().right) } : null, bodyOverflow: document.documentElement.scrollWidth === document.documentElement.clientWidth, tableRect: wrap ? wrap.querySelector("table").getBoundingClientRect().toJSON() : null };
}), null, 1));
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/mob3-admin-sessions.png" });
