const task = await createTaskSpace("eidolon context report qa");
const page = task.page("p1");
const BASE = "http://127.0.0.1:5097";
const SHOTS = "C:/Users/CSH/Desktop/1/scripts/ego-shots/";
const PID = "e577263291fc451d8b315f1f1a7fdf0b";
const sleep = (ms) => page.waitForTimeout(ms);

await page.cdp("Network.setCacheDisabled", { cacheDisabled: true });
await page.cdp("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
await page.goto(BASE + "/Auth/Login?demo=admin&returnUrl=/Mbti/Report/" + PID);
await page.waitForFunction(() => location.pathname.toLowerCase() === "/mbti/report/" + "e577263291fc451d8b315f1f1a7fdf0b".toLowerCase(), undefined, { timeout: 30000 });
await page.waitForFunction(() => !!document.querySelector(".report-hero, .report-titlebar, .report-cover, .report-shell"), undefined, { timeout: 30000 });
await sleep(4200);
const reportState = await page.evaluate(() => {
  const n = document.querySelector(".report-context-note");
  const h1 = document.querySelector(".report-hero h1, .report-hero__title, .report-titlebar h1, h1");
  return {
    url: location.pathname,
    h1: h1 ? h1.innerText.trim() : null,
    noteText: n ? n.innerText.trim() : null,
    noteRect: n ? (() => { const r = n.getBoundingClientRect(); return { top: Math.round(r.top + scrollY), h: Math.round(r.height), w: Math.round(r.width) }; })() : null,
    noteDisplay: n ? getComputedStyle(n).display : null,
    sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth,
    loaderVisible: !!document.querySelector(".site-loader, .page-loader, .loader-screen, #siteLoader")
  };
});
console.log("REPORT", JSON.stringify(reportState));
await page.screenshot({ path: SHOTS + "qa-ctx-12-report-desktop.png" });
if (reportState.noteRect) {
  await page.evaluate(() => document.querySelector(".report-context-note").scrollIntoView({ block: "center" }));
  await sleep(900);
  await page.screenshot({ path: SHOTS + "qa-ctx-13-report-context.png" });
}

await page.goto(BASE + "/Admin/Mbti?session=" + PID);
await page.waitForFunction(() => !!document.querySelector(".mbta-drawer, .mbta-drawer-open, [class*='drawer']"), undefined, { timeout: 30000 });
await sleep(3500);
const adminState = await page.evaluate(() => {
  const b = document.querySelector(".mbta-context-banner");
  const drawer = document.querySelector(".mbta-drawer");
  return {
    url: location.pathname + location.search,
    bannerText: b ? b.innerText.trim() : null,
    bannerRect: b ? (() => { const r = b.getBoundingClientRect(); return { top: Math.round(r.top), h: Math.round(r.height), w: Math.round(r.width) }; })() : null,
    drawerOpen: drawer ? drawer.className : null,
    sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth,
    errors: window.__errors || null
  };
});
console.log("ADMIN", JSON.stringify(adminState));
await sleep(700);
await page.screenshot({ path: SHOTS + "qa-ctx-14-admin-drawer-context.png" });

const del = await page.evaluate(async (pid) => (await fetch('/api/mbti/admin/session/' + pid, { method: 'DELETE' })).status, PID);
console.log("DELETE", del);
