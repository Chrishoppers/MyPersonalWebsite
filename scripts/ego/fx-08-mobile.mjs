const task = await useTaskSpace("eidolon aura visual qa");
const page = task.page("p1");
await page.cdp("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
await page.cdp("Network.setCacheDisabled", { cacheDisabled: true });
await page.goto("http://127.0.0.1:5088/Auth/Login?demo=demo&returnUrl=/Mbti");
await page.waitForFunction(() => !!document.querySelector("#landingStatus .e-status-card"), undefined, { timeout: 20000 });
await page.waitForTimeout(1800);
async function audit(name, sel) {
  const info = await page.evaluate((sel) => ({
    path: location.pathname,
    overflow: { sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth },
    fx: !!window.__eidolonFXLoaded,
    sel: sel ? !!document.querySelector(sel) : true,
    curves: document.querySelectorAll(".fx-tilt").length,
    bad: [...document.querySelectorAll("body *")].filter(el => {
      const r = el.getBoundingClientRect(); const cs = getComputedStyle(el);
      return r.width > 0 && r.height > 0 && r.right > window.innerWidth + 1 && cs.position !== "fixed" && !el.closest(".e-type-marquee") && !el.closest(".e-ambient") && !el.closest(".eidolon-hero__art") && !el.closest(".eidolon-home__bg") && !el.closest(".fx-aurora") && !el.closest(".fx-constellation") && !el.closest(".fx-veil") && !el.closest(".fx-grain");
    }).slice(0, 4).map(el => ({ tag: el.tagName, cls: (el.className || "").toString().slice(0, 55), right: Math.round(el.getBoundingClientRect().right) })),
  }), sel);
  console.log(name, JSON.stringify(info));
  console.log("SHOT", await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/fx-mobile-" + name + ".png" }));
}
await audit("landing", "#landingStatus");
await page.evaluate(() => window.scrollTo(0, document.querySelector("#modes").getBoundingClientRect().top + window.scrollY - 20));
await page.waitForTimeout(900);
await audit("modes", "[data-mode-card='standard']");

await page.goto("http://127.0.0.1:5088/Mbti/Report/9f772944e09c4833986fb753cbb33e94");
await page.waitForFunction(() => !!document.querySelector("#reportPage"), undefined, { timeout: 15000 });
await page.waitForTimeout(1700);
await audit("report", "#reportPage");
await page.evaluate(() => document.querySelector("#dimensions").scrollIntoView({ block: "start" }));
await page.waitForTimeout(2300);
await audit("report-dims", "#dimensions");

await page.goto("http://127.0.0.1:5088/Mbti/Me");
await page.waitForFunction(() => { const c = document.querySelector("#meContent"); return c && !c.hidden; }, undefined, { timeout: 15000 });
await page.waitForTimeout(1600);
await audit("me", "#meContent");

await page.goto("http://127.0.0.1:5088/Mbti/Spectrum");
await page.waitForSelector("#spectrumGrid .e-wall-card");
await page.waitForTimeout(1600);
await audit("spectrum", "#spectrumGrid");
await page.evaluate(() => window.scrollTo(0, document.querySelector("#spectrumGrid").getBoundingClientRect().top + window.scrollY - 110));
await page.waitForTimeout(800);
await audit("spectrum-cards", "#spectrumGrid .e-wall-card");

await page.goto("http://127.0.0.1:5088/Mbti/Privacy");
await page.waitForSelector(".mbti-legal");
await page.waitForTimeout(1600);
await audit("privacy", ".mbti-legal");
