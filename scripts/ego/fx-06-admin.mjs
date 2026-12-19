const task = await useTaskSpace("eidolon aura visual qa");
const page = task.page("p1");
await page.cdp("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
await page.goto("http://127.0.0.1:5088/Auth/Login?demo=admin&returnUrl=/Admin/Mbti");
await page.waitForFunction(() => location.pathname === "/Admin/Mbti" && !!document.querySelector("#mbtiAdmin"), undefined, { timeout: 20000 });
await page.waitForFunction(() => document.querySelectorAll(".mbta-kpi").length >= 8, undefined, { timeout: 20000 });
await page.waitForTimeout(1900);
console.log("ADMIN_FX", JSON.stringify(await page.evaluate(() => ({
  fxLoaded: !!window.__eidolonFXLoaded,
  aurora: document.querySelectorAll(".mbti-admin .mbta-bg > .fx-aurora").length,
  canvas: document.querySelectorAll(".mbti-admin > .fx-constellation").length,
  kpis: document.querySelectorAll(".mbta-kpi").length,
  tilts: document.querySelectorAll(".mbta-kpi.fx-tilt").length,
  glares: document.querySelectorAll(".mbta-kpi .fx-glare").length,
  progress: document.querySelectorAll(".fx-progress").length,
  overflow: { sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth },
  kpiTexts: [...document.querySelectorAll(".mbta-kpi")].slice(0, 4).map(e => e.innerText.replace(/\s+/g, " ").slice(0, 60)),
})), null, 2));
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/fx2-admin-overview.png" });
const kp = await page.evaluate(() => { const r = document.querySelector(".mbta-kpi").getBoundingClientRect(); return { x: r.left + r.width * 0.72, y: r.top + r.height * 0.34 }; });
await page.mouse.move(kp.x, kp.y);
await page.waitForTimeout(650);
console.log("ADMIN_KPI_HOVER", await page.evaluate(() => { const e = document.querySelector(".mbta-kpi"); return { cls: e.className, transform: e.style.transform, glare: getComputedStyle(e.querySelector(".fx-glare")).opacity }; }));
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/fx2-admin-kpi-hover.png" });

// sessions tab
await page.click('[data-mbta-tab="sessions"]');
await page.waitForTimeout(1400);
console.log("ADMIN_SESSIONS", await page.evaluate(() => ({ rows: document.querySelectorAll(".mbta-session-row, .mbta-sessions-table tbody tr").length, overflow: document.documentElement.scrollWidth === document.documentElement.clientWidth, panelCls: document.querySelector("#mbtaPanel-sessions")?.className })));
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/fx2-admin-sessions.png" });

// open first record drawer
await page.evaluate(() => { const b = document.querySelector('[data-mbta-open-session]'); if (b) b.click(); });
await page.waitForFunction(() => { const d = document.querySelector("#mbtaDrawerInner"); return d && d.innerText.includes("ASSESSMENT RECORD"); }, undefined, { timeout: 15000 });
await page.waitForTimeout(1500);
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/fx2-admin-drawer.png" });
console.log("DRAWER_FX", await page.evaluate(() => ({ open: !!document.querySelector("#mbtaDrawerInner"), anim: document.querySelector("#mbtaDrawerInner")?.className })));
