const task = await useTaskSpace("eidolon visual qa");
const page = task.page("p1");
await page.cdp("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
await page.goto("http://127.0.0.1:5088/Auth/Login?demo=demo&returnUrl=/Mbti");
await page.waitForFunction(() => !!document.querySelector("#landingStatus .e-status-card"), undefined, { timeout: 15000 });
await page.waitForTimeout(900);

async function audit(name, selector) {
  const info = await page.evaluate((selector) => ({
    url: location.pathname,
    innerWidth: window.innerWidth,
    scrollWidth: document.documentElement.scrollWidth,
    overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
    selectorExists: selector ? !!document.querySelector(selector) : true,
    offenders: [...document.querySelectorAll("body *")].filter(el => {
      const r = el.getBoundingClientRect(); const cs = getComputedStyle(el);
      return r.width > 0 && r.height > 0 && r.right > window.innerWidth + 1 && cs.position !== "fixed" && !el.closest(".e-type-marquee") && !el.closest(".e-ambient");
    }).slice(0, 5).map(el => ({ tag: el.tagName, cls: (el.className || "").toString().slice(0, 60), right: Math.round(el.getBoundingClientRect().right) })),
  }), selector);
  console.log(name, JSON.stringify(info));
  console.log("SHOT", await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/mobile-" + name + ".png" }));
}
await audit("landing", "#landingStatus");
await page.evaluate(() => window.scrollTo(0, document.querySelector("#modes").offsetTop - 10));
await page.waitForTimeout(800);
await audit("landing-modes", "[data-mode-card='standard']");

if (false) {
  // placeholder: may start a fresh mobile test below
}
await page.goto("http://127.0.0.1:5088/Mbti/Report/9f772944e09c4833986fb753cbb33e94");
await page.waitForFunction(() => !!document.querySelector("#reportPage"), undefined, { timeout: 15000 });
await page.waitForTimeout(1200);
await audit("report-hero", "#reportPage");
await page.evaluate(() => document.querySelector("#dimensions").scrollIntoView());
await page.waitForTimeout(900);
await audit("report-dims", "#dimensions");

await page.goto("http://127.0.0.1:5088/Mbti/Me");
await page.waitForFunction(() => { const c = document.querySelector("#meContent"); return c && !c.hidden; }, undefined, { timeout: 15000 });
await page.waitForTimeout(800);
await audit("me", "#meContent");

await page.goto("http://127.0.0.1:5088/Mbti/Spectrum");
await page.waitForSelector("#spectrumGrid");
await page.waitForTimeout(700);
await audit("spectrum", "#spectrumGrid");

await page.goto("http://127.0.0.1:5088/Mbti/Privacy");
await page.waitForSelector(".mbti-legal");
await page.waitForTimeout(500);
await audit("privacy", ".mbti-legal");
