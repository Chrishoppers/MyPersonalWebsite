import { execFileSync } from "node:child_process";

const PY = "C:/Users/CSH/.dsh/dsh-runtimes/dsh-primary-runtime/dependencies/python/python.exe";
const BACKDATE = "C:/Users/CSH/Desktop/1/scripts/_backdate_session.py";
const SHOTS = "C:/Users/CSH/Desktop/1/scripts/ego-shots/";
const BASE = "http://127.0.0.1:5088";

const task = await useTaskSpace("eidolon timeout qa");
const page = task.page("p1");
await page.cdp("Network.setCacheDisabled", { cacheDisabled: true });
await page.cdp("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
await page.goto(BASE + "/Auth/Login?demo=demo&returnUrl=/Mbti");
await page.waitForFunction(() => !!document.querySelector("#landingStatus .e-status-card"), undefined, { timeout: 20000 });
console.log("DEMO_READY", await page.evaluate(() => ({ url: location.pathname + location.search, user: document.querySelector(".e-status-hello h3")?.innerText || null })));

// create a real standard session for demo
const startRes = await page.fetch("/api/mbti/sessions", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ mode: "standard", consent: true }),
});
const start = JSON.parse(startRes.body);
console.log("START", JSON.stringify({ success: start.success, publicId: start.publicId, message: start.message }));
if (!start.success) throw new Error("start failed: " + startRes.body);
const pid = start.publicId;

await page.goto(BASE + "/Mbti/Test/" + pid);
await page.waitForFunction(() => document.querySelectorAll("#testOptions .test-option").length === 5, undefined, { timeout: 20000 });
console.log("TEST_LOADED", await page.evaluate(() => ({ url: location.pathname, title: document.querySelector("#testQuestionText")?.innerText?.slice(0, 40), options: document.querySelectorAll("#testOptions .test-option").length, progress: document.querySelector("#testProgressLabel")?.innerText })));

// age the session past the 1-hour wall clock while the page stays open
console.log("BACKDATE", execFileSync(PY, ["-X", "utf8", BACKDATE, pid, "61"], { encoding: "utf8" }).trim());
await page.waitForTimeout(300);

// user clicks an option -> server should return withdrawn; page should redirect to /Mbti?withdrawn=timeout
await page.click('#testOptions .test-option[data-value="4"]');
await page.waitForFunction(() => location.pathname.toLowerCase() === "/mbti" && new URLSearchParams(location.search).get("withdrawn") === "timeout", undefined, { timeout: 20000 });
await page.waitForFunction(() => {
  const n = document.querySelector(".e-notice");
  return !!n && getComputedStyle(n).opacity === "1";
}, undefined, { timeout: 10000 });
await page.waitForFunction(() => !document.querySelector(".fx-veil") && !!document.querySelector("#landingStatus .e-status-card"), undefined, { timeout: 10000 });
await page.waitForTimeout(500);
console.log("AFTER_REDIRECT", JSON.stringify(await page.evaluate(() => {
  const n = document.querySelector(".e-notice");
  const r = n.getBoundingClientRect();
  return {
    url: location.pathname + location.search,
    notice: n.innerText.trim(),
    noticeRect: { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) },
    activeNow: document.querySelector("#landingStatus .e-status-card")?.innerText?.replace(/\s+/g, " ").slice(0, 160) || null,
    overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
    scrollY: Math.round(scrollY),
  };
}), null, 2));
await page.screenshot({ path: SHOTS + "timeout-user-redirect.png" });

// now the admin: sessions list should show the timeout-withdrawn record with a dedicated badge
await page.goto(BASE + "/Auth/Login?demo=admin&returnUrl=/Admin/Mbti");
await page.waitForFunction(() => location.pathname.toLowerCase() === "/admin/mbti" && !!document.querySelector("#mbtaPanel-overview .mbta-kpi"), undefined, { timeout: 20000 });
await page.evaluate(() => document.querySelector('.mbta-tab[data-mbta-tab="sessions"]').click());
await page.waitForFunction(() => !!document.querySelector("#mbtaPanel-sessions .mbta-sessions-table-wrap tbody tr"), undefined, { timeout: 15000 });
await page.waitForTimeout(700);
console.log("ADMIN_ROWS", await page.evaluate(() => [...document.querySelectorAll("#mbtaPanel-sessions .mbta-sessions-table-wrap tbody tr")].map((tr) => tr.innerText.replace(/\s+/g, " ").slice(0, 130))));
const timeoutRowFound = await page.evaluate(() => {
  const tr = [...document.querySelectorAll("#mbtaPanel-sessions .mbta-sessions-table-wrap tbody tr")].find((x) => x.innerText.includes("超时撤回"));
  if (!tr) return null;
  tr.scrollIntoView({ block: "center" });
  return tr.innerText.replace(/\s+/g, " ").slice(0, 220);
});
console.log("TIMEOUT_ROW", timeoutRowFound);
await page.waitForTimeout(500);
await page.screenshot({ path: SHOTS + "timeout-admin-list.png" });

// open the drawer for the timeout-withdrawn row
await page.evaluate(() => {
  const tr = [...document.querySelectorAll("#mbtaPanel-sessions .mbta-sessions-table-wrap tbody tr")].find((x) => x.innerText.includes("超时撤回"));
  if (tr) tr.click();
});
await page.waitForFunction(() => {
  const layer = document.querySelector(".mbta-drawer-layer");
  return layer && layer.classList.contains("mbta-is-open") && !!document.querySelector(".mbta-timeout-banner");
}, undefined, { timeout: 15000 });
await page.waitForTimeout(800);
console.log("DRAWER", JSON.stringify(await page.evaluate(() => {
  const b = document.querySelector(".mbta-timeout-banner");
  const btn = [...document.querySelectorAll(".mbta-drawer-layer button")].map((x) => x.innerText.trim()).filter(Boolean).slice(0, 12);
  const r = b.getBoundingClientRect();
  return { banner: b.innerText.replace(/\s+/g, " ").slice(0, 280), bannerRect: { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }, buttons: btn, overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth };
}), null, 2));
await page.screenshot({ path: SHOTS + "timeout-admin-drawer.png" });

// also verify the mobile admin card state (390px) before cleanup
await page.evaluate(() => document.querySelector('.mbta-drawer-layer [data-mbta-action="close-drawer"]')?.click());
await page.waitForTimeout(400);
await page.cdp("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
await page.reload();
await page.waitForFunction(() => location.pathname.toLowerCase() === "/admin/mbti" && !!document.querySelector("#mbtaPanel-overview .mbta-kpi"), undefined, { timeout: 20000 });
await page.evaluate(() => document.querySelector('.mbta-tab[data-mbta-tab="sessions"]').click());
await page.waitForFunction(() => {
  const panel = document.querySelector("#mbtaPanel-sessions");
  return panel && [...panel.querySelectorAll(".mbta-session-card")].length > 0;
}, undefined, { timeout: 15000 });
await page.waitForTimeout(700);
console.log("MOBILE_TIMEOUT", JSON.stringify(await page.evaluate(() => {
  const card = [...document.querySelectorAll("#mbtaPanel-sessions .mbta-session-card")].find((x) => x.innerText.includes("超时撤回"));
  if (!card) return null;
  card.scrollIntoView({ block: "center" });
  return { text: card.innerText.replace(/\s+/g, " ").slice(0, 240), overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth };
}), null, 2));
await page.waitForTimeout(500);
await page.screenshot({ path: SHOTS + "timeout-admin-mobile-card.png" });
await page.cdp("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });

// close drawer and clean up this test session via the admin API
const delRes = await page.fetch("/api/mbti/admin/session/" + pid, { method: "DELETE" });
console.log("CLEANUP", pid, JSON.parse(delRes.body).success);

// return to demo landing for a clean hand-off state
await page.goto(BASE + "/Auth/Login?demo=demo&returnUrl=/Mbti");
await page.waitForFunction(() => !!document.querySelector("#landingStatus .e-status-card"), undefined, { timeout: 20000 });
console.log("END", await page.evaluate(() => ({ url: location.pathname + location.search, user: document.querySelector(".e-status-hello h3")?.innerText || null })));
