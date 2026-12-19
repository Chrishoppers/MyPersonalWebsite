const task = await useTaskSpace("eidolon aura visual qa");
const page = task.page("p1");
await page.cdp("Emulation.setEmulatedMedia", { features: [] });
await page.cdp("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
await page.goto("http://127.0.0.1:5088/Mbti");
await page.waitForFunction(() => !!document.querySelector("#landingStatus .e-status-card") && !!window.__eidolonFXLoaded, undefined, { timeout: 20000 });
await page.waitForTimeout(1300);
console.log("FINAL_LANDING", await page.evaluate(() => ({
  fx: !!window.__eidolonFXLoaded,
  asset: document.querySelector('link[href*="eidolon-fx"]')?.getAttribute("href"),
  canvas: document.querySelectorAll(".fx-constellation").length,
  tilts: document.querySelectorAll(".fx-tilt").length,
  overflow: document.documentElement.scrollWidth === document.documentElement.clientWidth,
})));
await page.goto("http://127.0.0.1:5088/");
await page.waitForSelector("#eidolonHome");
await page.waitForTimeout(1500);
console.log("FINAL_HOME", await page.evaluate(() => ({
  showcase: !!document.querySelector("#eidolonHome"),
  fx: !!window.__eidolonFXLoaded,
  canvas: document.querySelectorAll("#eidolonHome > .fx-constellation").length,
  cards: document.querySelectorAll("#eidolonHome .e-wall-card").length,
  overflow: document.documentElement.scrollWidth === document.documentElement.clientWidth,
})));
// unrelated page should not activate FX
const resp = await page.goto("http://127.0.0.1:5088/Home/About");
await page.waitForTimeout(600);
console.log("OTHER_PAGE", await page.evaluate(() => ({ path: location.pathname, title: document.title, fxOn: document.body.classList.contains("fx-on"), canvas: document.querySelectorAll(".fx-constellation").length, hasFxJs: !!window.__eidolonFXLoaded })));
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/fx-other-page.png" });
