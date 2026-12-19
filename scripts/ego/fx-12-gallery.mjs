const task = await useTaskSpace("eidolon aura visual qa");
const page = task.page("p1");
await page.cdp("Emulation.setEmulatedMedia", { features: [] });
await page.cdp("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
await page.cdp("Network.setCacheDisabled", { cacheDisabled: true });
await page.goto("http://127.0.0.1:5088/Auth/Login?demo=demo&returnUrl=/Mbti/Report/9f772944e09c4833986fb753cbb33e94");
await page.waitForFunction(() => !!document.querySelector("#reportPage"), undefined, { timeout: 20000 });
await page.waitForTimeout(1400);
await page.evaluate(() => document.querySelector("#systems").scrollIntoView({ block: "start" }));
await page.waitForTimeout(2900);
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/gallery-report-systems.png" });
console.log("REPORT_SYSTEMS", await page.evaluate(() => ({ cls: document.querySelector("#systems")?.className, overflow: document.documentElement.scrollWidth === document.documentElement.clientWidth })));
await page.evaluate(() => document.querySelector("#gifts").scrollIntoView({ block: "start" }));
await page.waitForTimeout(2700);
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/gallery-report-gifts.png" });

// home clean (cursor parked away)
await page.goto("http://127.0.0.1:5088/");
await page.waitForSelector("#eidolonHome");
await page.waitForTimeout(1700);
await page.evaluate(() => { const el = document.querySelector("#eidolonHome"); window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 10); });
await page.mouse.move(10, 10);
await page.waitForTimeout(1500);
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/gallery-home.png" });

// mobile: demo landing status + report
await page.cdp("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
await page.goto("http://127.0.0.1:5088/Mbti");
await page.waitForFunction(() => !!document.querySelector("#landingStatus .e-status-card"), undefined, { timeout: 20000 });
await page.waitForTimeout(1800);
await page.evaluate(() => window.scrollTo(0, document.querySelector("#landingStatus").getBoundingClientRect().top + window.scrollY - 12));
await page.waitForTimeout(800);
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/gallery-mobile-status.png" });
await page.goto("http://127.0.0.1:5088/Mbti/Report/9f772944e09c4833986fb753cbb33e94");
await page.waitForFunction(() => !!document.querySelector("#reportPage"), undefined, { timeout: 15000 });
await page.waitForTimeout(1700);
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/gallery-mobile-report.png" });

// mobile test page (throwaway admin session, then hard delete)
await page.goto("http://127.0.0.1:5088/Auth/Login?demo=admin&returnUrl=/Admin/Mbti");
await page.waitForFunction(() => location.pathname === "/Admin/Mbti" && document.querySelectorAll(".mbta-kpi").length >= 8, undefined, { timeout: 25000 });
const created = await page.fetch("/api/mbti/sessions", {
  method: "POST", headers: { "content-type": "application/json" },
  body: JSON.stringify({ mode: "ai", targetMinutes: 5, consent: true }),
});
const pid = JSON.parse(created.body).publicId;
await page.goto("http://127.0.0.1:5088/Mbti/Test/" + pid);
await page.waitForFunction(() => {
  const t = document.querySelector("#testQuestionText");
  return t && t.innerText.length > 5 && document.querySelectorAll(".test-option").length === 5;
}, undefined, { timeout: 20000 });
await page.waitForTimeout(1900);
console.log("MOBILE_TEST", await page.evaluate(() => ({ overflow: document.documentElement.scrollWidth === document.documentElement.clientWidth, fx: !!window.__eidolonFXLoaded, options: [...document.querySelectorAll(".test-option")].map(e => Math.round(e.getBoundingClientRect().height)), q: document.querySelector("#testQuestionText")?.innerText })));
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/gallery-mobile-test.png" });
const del = await page.fetch("/api/mbti/admin/session/" + pid, { method: "DELETE" });
console.log("CLEANUP", del.status, del.body.slice(0, 100));
