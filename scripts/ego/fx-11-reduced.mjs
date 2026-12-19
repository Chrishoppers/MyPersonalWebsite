let task;
try { task = await useTaskSpace("eidolon aura visual qa"); } catch (e) { task = await createTaskSpace("eidolon aura visual qa 2"); }
const page = task.page("p1");
await page.cdp("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
await page.cdp("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
await page.goto("http://127.0.0.1:5088/Mbti/Report/9f772944e09c4833986fb753cbb33e94");
await page.waitForFunction(() => !!document.querySelector("#reportPage"), undefined, { timeout: 20000 });
await page.waitForTimeout(1000);
console.log("REDUCED_MOTION", JSON.stringify(await page.evaluate(() => ({
  reduce: matchMedia("(prefers-reduced-motion: reduce)").matches,
  fx: !!window.__eidolonFXLoaded,
  tilts: document.querySelectorAll(".fx-tilt").length,
  auroraDisplay: document.querySelector(".fx-aurora") ? getComputedStyle(document.querySelector(".fx-aurora")).display : null,
  constellation: document.querySelectorAll(".fx-constellation").length,
  veil: document.querySelectorAll(".fx-veil").length,
  grain: document.querySelectorAll(".fx-grain").length,
  firstDimOpacity: document.querySelector("#dimensions") ? getComputedStyle(document.querySelector("#dimensions")).opacity : null,
  firstDimVis: document.querySelector("#dimensions") ? getComputedStyle(document.querySelector("#dimensions")).visibility : null,
  overflow: document.documentElement.scrollWidth === document.documentElement.clientWidth,
})), null, 2));
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/fx3-reduced-motion.png" });
await page.cdp("Emulation.setEmulatedMedia", { features: [] });
await page.goto("http://127.0.0.1:5088/Mbti");
await page.waitForFunction(() => !!document.querySelector("#landingStatus .e-status-card"), undefined, { timeout: 20000 });
await page.waitForTimeout(1700);
console.log("NORMAL_AGAIN", await page.evaluate(() => ({ reduce: matchMedia("(prefers-reduced-motion: reduce)").matches, tilts: document.querySelectorAll(".fx-tilt").length, fx: !!window.__eidolonFXLoaded })));
