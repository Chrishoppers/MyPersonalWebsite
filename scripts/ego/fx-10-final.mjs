const task = await useTaskSpace("eidolon aura visual qa");
const page = task.page("p1");
await page.cdp("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
await page.cdp("Network.setCacheDisabled", { cacheDisabled: true });

// Landing after final tuning, with pointer parallax active
await page.goto("http://127.0.0.1:5088/Auth/Login?demo=demo&returnUrl=/Mbti");
await page.waitForFunction(() => !!document.querySelector("#landingStatus .e-status-card"), undefined, { timeout: 20000 });
await page.waitForTimeout(1700);
await page.mouse.move(930, 440);
await page.waitForTimeout(1100);
console.log("LANDING_FINAL", JSON.stringify(await page.evaluate(() => {
  const hero = document.querySelector(".eidolon-hero");
  const img = document.querySelector(".eidolon-hero__art img");
  const btn = document.querySelector(".eidolon-hero__actions .e-btn--gold");
  return {
    px: hero.style.getPropertyValue("--fx-px"), py: hero.style.getPropertyValue("--fx-py"),
    imgTranslate: getComputedStyle(img).translate, imgScale: getComputedStyle(img).scale,
    btnOverflow: getComputedStyle(btn).overflow,
    proof: [...document.querySelectorAll(".proof-num")].map(e => e.textContent),
    indexNums: [...document.querySelectorAll(".e-mode-card__index")].map(e => e.textContent),
    overflow: document.documentElement.scrollWidth === document.documentElement.clientWidth,
    errors: window.__fxErrors || null,
  };
}), null, 2));
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/fx3-landing-hero.png" });

await page.evaluate(() => window.scrollTo(0, document.querySelector("#modes").getBoundingClientRect().top + window.scrollY - 40));
await page.waitForTimeout(1000);
await page.mouse.move(0, 0);
await page.waitForTimeout(300);
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/fx3-modes.png" });

// Spectrum hover after seal / meta fixes
await page.goto("http://127.0.0.1:5088/Mbti/Spectrum");
await page.waitForSelector("#spectrumGrid .e-wall-card");
await page.waitForTimeout(1600);
await page.evaluate(() => window.scrollTo(0, document.querySelector("#spectrumGrid").getBoundingClientRect().top + window.scrollY - 120));
await page.waitForTimeout(700);
const sp = await page.evaluate(() => { const r = document.querySelector(".e-wall-card").getBoundingClientRect(); return { x: r.left + r.width * 0.68, y: r.top + r.height * 0.35 }; });
await page.mouse.move(sp.x, sp.y);
await page.waitForTimeout(700);
console.log("SPECTRUM_FINAL", JSON.stringify(await page.evaluate(() => {
  const c = document.querySelector(".e-wall-card");
  const seal = c.querySelector(".e-wall-card__seal");
  const meta = c.querySelector(".e-wall-card__meta");
  return { sealTransform: getComputedStyle(seal).transform, metaColor: getComputedStyle(meta).color, metaSize: getComputedStyle(meta).fontSize, overflow: document.documentElement.scrollWidth === document.documentElement.clientWidth };
}), null, 2));
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/fx3-spectrum-hover.png" });

// Admin after fixed-canvas rule
await page.goto("http://127.0.0.1:5088/Auth/Login?demo=admin&returnUrl=/Admin/Mbti");
await page.waitForFunction(() => location.pathname === "/Admin/Mbti" && document.querySelectorAll(".mbta-kpi").length >= 8, undefined, { timeout: 25000 });
await page.waitForTimeout(1700);
console.log("ADMIN_FINAL", JSON.stringify(await page.evaluate(() => {
  const c = document.querySelector(".mbti-admin > .fx-constellation");
  const cs = c ? getComputedStyle(c) : null;
  return { canvases: document.querySelectorAll(".fx-constellation").length, position: cs?.position, z: cs?.zIndex, rect: c ? [Math.round(c.getBoundingClientRect().width), Math.round(c.getBoundingClientRect().height)] : null, overflow: document.documentElement.scrollWidth === document.documentElement.clientWidth, kpis: document.querySelectorAll(".mbta-kpi.fx-tilt").length };
}), null, 2));
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/fx3-admin.png" });

// Report hero + validity count final
await page.goto("http://127.0.0.1:5088/Mbti/Report/9f772944e09c4833986fb753cbb33e94");
await page.waitForFunction(() => !!document.querySelector("#reportPage"), undefined, { timeout: 20000 });
await page.waitForTimeout(1700);
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/fx3-report-hero.png" });
await page.evaluate(() => document.querySelector("#validity").scrollIntoView({ block: "start" }));
await page.waitForTimeout(3000);
console.log("REPORT_VALIDITY_FINAL", await page.evaluate(() => ({ score: document.querySelector(".report-validity__scoretext strong")?.innerText, counted: document.querySelector(".report-validity__scoretext strong")?.getAttribute("data-fx-counted"), opacity: getComputedStyle(document.querySelector("#validity")).opacity })));
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/fx3-report-validity.png" });

// Mobile status alignment + report eyebrow
await page.cdp("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
await page.goto("http://127.0.0.1:5088/Mbti");
await page.waitForFunction(() => !!document.querySelector("#landingStatus .e-status-card"), undefined, { timeout: 20000 });
await page.waitForTimeout(1700);
await page.evaluate(() => window.scrollTo(0, document.querySelector("#landingStatus").getBoundingClientRect().top + window.scrollY - 12));
await page.waitForTimeout(700);
console.log("MOBILE_STATUS", await page.evaluate(() => { const ring = document.querySelector(".e-status-ring").getBoundingClientRect(); const main = document.querySelector(".e-status-main").getBoundingClientRect(); return { ringTop: Math.round(ring.top), mainTop: Math.round(main.top), gap: Math.round(main.left - ring.right), overflow: document.documentElement.scrollWidth === document.documentElement.clientWidth }; }));
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/fx3-mobile-status.png" });
await page.goto("http://127.0.0.1:5088/Mbti/Report/9f772944e09c4833986fb753cbb33e94");
await page.waitForFunction(() => !!document.querySelector("#reportPage"), undefined, { timeout: 15000 });
await page.waitForTimeout(1700);
console.log("MOBILE_EYEBROW", await page.evaluate(() => { const e = document.querySelector(".report-hero__copy .e-eyebrow"); const r = e.getBoundingClientRect(); return { h: Math.round(r.height), fs: getComputedStyle(e).fontSize, ls: getComputedStyle(e).letterSpacing, text: e.innerText.replace(/\s+/g, " "), overflow: document.documentElement.scrollWidth === document.documentElement.clientWidth }; }));
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/fx3-mobile-report.png" });

// Reduced motion check (report)
await page.cdp("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
await page.cdp("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
await page.goto("http://127.0.0.1:5088/Mbti/Report/9f772944e09c4833986fb753cbb33e94");
await page.waitForFunction(() => !!document.querySelector("#reportPage"), undefined, { timeout: 20000 });
await page.waitForTimeout(900);
console.log("REDUCED_MOTION", await page.evaluate(() => ({
  reduce: matchMedia("(prefers-reduced-motion: reduce)").matches,
  fx: !!window.__eidolonFXLoaded,
  tilts: document.querySelectorAll(".fx-tilt").length,
  auroraDisplay: document.querySelector(".fx-aurora") ? getComputedStyle(document.querySelector(".fx-aurora")).display : null,
  constellation: document.querySelectorAll(".fx-constellation").length,
  veil: document.querySelectorAll(".fx-veil").length,
  firstDimOpacity: document.querySelector("#dimensions") ? getComputedStyle(document.querySelector("#dimensions")).opacity : null,
  overflow: document.documentElement.scrollWidth === document.documentElement.clientWidth,
})));
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/fx3-reduced-motion.png" });
await page.cdp("Emulation.setEmulatedMedia", { features: [] });
