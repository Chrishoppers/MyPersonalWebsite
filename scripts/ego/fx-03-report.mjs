const task = await useTaskSpace("eidolon aura visual qa");
const page = task.page("p1");
await page.cdp("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
await page.cdp("Network.setCacheDisabled", { cacheDisabled: true });
await page.goto("http://127.0.0.1:5088/Mbti/Report/9f772944e09c4833986fb753cbb33e94");
await page.waitForFunction(() => !!document.querySelector("#reportPage"), undefined, { timeout: 20000 });
await page.waitForTimeout(1800);
console.log("REPORT_HERO", JSON.stringify(await page.evaluate(() => ({
  fx: !!window.__eidolonFXLoaded,
  rises: [...document.querySelectorAll(".fx-rise")].map(e => ({ id: e.id, cls: e.classList.contains("is-in"), op: getComputedStyle(e).opacity })),
  glares: document.querySelectorAll("#reportPage .fx-glare").length,
  tilts: document.querySelectorAll("#reportPage .fx-tilt").length,
  spots: document.querySelectorAll("#reportPage .fx-spot").length,
  aurora: document.querySelectorAll("#reportPage .fx-aurora").length,
  const: document.querySelectorAll("#reportPage .fx-constellation").length,
  title: document.querySelector(".report-title")?.innerText,
  overflow: { sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth },
})), null, 2));
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/fx-report-hero.png" });

await page.evaluate(() => document.querySelector("#dimensions").scrollIntoView({ block: "start" }));
await page.waitForTimeout(1700);
console.log("DIMS_STATE", await page.evaluate(() => ({ dimsClass: document.querySelector("#dimensions")?.className, dimsOpacity: getComputedStyle(document.querySelector("#dimensions")).opacity, dimRects: [...document.querySelectorAll(".report-dim")].length, tilt: [...document.querySelectorAll(".report-dim")].map(e => e.classList.contains("fx-tilt")) })));
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/fx-report-dims.png" });

// hover first dimension to test tilt + glare
const dimPoint = await page.evaluate(() => { const r = document.querySelector(".report-dim").getBoundingClientRect(); return { x: r.left + r.width * 0.66, y: r.top + r.height * 0.32 }; });
await page.mouse.move(dimPoint.x, dimPoint.y);
await page.waitForTimeout(500);
console.log("DIM_HOVER", await page.evaluate(() => { const e = document.querySelector(".report-dim"); return { cls: e.className, transform: e.style.transform, glare: getComputedStyle(e.querySelector(".fx-glare")).opacity }; }));
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/fx-report-dims-hover.png" });

await page.evaluate(() => document.querySelector("#narrative").scrollIntoView({ block: "start" }));
await page.waitForTimeout(1500);
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/fx-report-narrative.png" });

await page.evaluate(() => document.querySelector("#validity").scrollIntoView({ block: "start" }));
await page.waitForTimeout(1600);
console.log("VALIDITY", JSON.stringify(await page.evaluate(() => ({
  validityCls: document.querySelector("#validity")?.className,
  validityOpacity: getComputedStyle(document.querySelector("#validity")).opacity,
  score: document.querySelector(".report-validity__scoretext strong")?.innerText,
  countAttr: document.querySelector(".report-validity__scoretext strong")?.getAttribute("data-fx-counted"),
  windowScroll: window.scrollY,
})), null, 2));
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/fx-report-validity.png" });
