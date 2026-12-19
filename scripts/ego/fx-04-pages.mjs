const task = await useTaskSpace("eidolon aura visual qa");
const page = task.page("p1");
await page.cdp("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
await page.cdp("Network.setCacheDisabled", { cacheDisabled: true });

// Landing after CTA fix
await page.goto("http://127.0.0.1:5088/Mbti");
await page.waitForFunction(() => !!document.querySelector("#landingStatus .e-status-card"), undefined, { timeout: 20000 });
await page.waitForTimeout(1800);
await page.mouse.move(1200, 80);
await page.waitForTimeout(400);
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/fx2-landing-hero.png" });
console.log("LANDING2", await page.evaluate(() => ({ overflow: document.documentElement.scrollWidth === document.documentElement.clientWidth, proof: [...document.querySelectorAll(".proof-num")].map(e => e.textContent), btnOverflow: getComputedStyle(document.querySelector(".eidolon-hero__actions .e-btn--gold")).overflow, title: document.querySelector(".eidolon-hero__title")?.innerText.replace(/\s+/g, " ") })));

// Home showcase
await page.goto("http://127.0.0.1:5088/");
await page.waitForSelector("#eidolonHome");
await page.waitForFunction(() => document.querySelectorAll("#eidolonHome .fx-tilt").length > 0, undefined, { timeout: 8000 });
await page.waitForTimeout(1700);
await page.evaluate(() => { const el = document.querySelector("#eidolonHome"); window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 10); });
await page.waitForTimeout(1500);
console.log("HOME_FX", JSON.stringify(await page.evaluate(() => ({
  fx: !!window.__eidolonFXLoaded,
  aurora: document.querySelectorAll("#eidolonHome > .fx-aurora").length,
  canvas: document.querySelectorAll("#eidolonHome > .fx-constellation").length,
  tilts: document.querySelectorAll("#eidolonHome .fx-tilt").length,
  cards: [...document.querySelectorAll("#eidolonHome .e-wall-card")].map(c => c.innerText.replace(/\s+/g, " ").slice(0, 30)),
  stats: [...document.querySelectorAll("#eidolonHome .eidolon-home__stat strong")].map(e => e.textContent),
  overflow: document.documentElement.scrollWidth === document.documentElement.clientWidth,
})), null, 2));
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/fx2-home.png" });
const wallPoint = await page.evaluate(() => { const r = document.querySelector("#eidolonHome .e-wall-card").getBoundingClientRect(); return { x: r.left + r.width * 0.7, y: r.top + r.height * 0.3 }; });
await page.mouse.move(wallPoint.x, wallPoint.y);
await page.waitForTimeout(650);
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/fx2-home-hover.png" });
console.log("HOME_HOVER", await page.evaluate(() => { const e = document.querySelector("#eidolonHome .e-wall-card"); return { cls: e.className, transform: e.style.transform }; }));

// Spectrum
await page.goto("http://127.0.0.1:5088/Mbti/Spectrum");
await page.waitForSelector("#spectrumGrid .e-wall-card");
await page.waitForTimeout(1700);
console.log("SPECTRUM_FX", await page.evaluate(() => ({
  tilts: document.querySelectorAll("#eidolonSpectrum .fx-tilt").length,
  cards: document.querySelectorAll("#eidolonSpectrum .e-wall-card").length,
  rises: document.querySelectorAll("#eidolonSpectrum .fx-rise").length,
  overflow: document.documentElement.scrollWidth === document.documentElement.clientWidth,
})));
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/fx2-spectrum-top.png" });
await page.evaluate(() => window.scrollBy(0, 440));
await page.waitForTimeout(700);
const specPoint = await page.evaluate(() => { const r = document.querySelector(".e-wall-card").getBoundingClientRect(); return { x: r.left + r.width * 0.72, y: r.top + r.height * 0.32 }; });
await page.mouse.move(specPoint.x, specPoint.y);
await page.waitForTimeout(650);
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/fx2-spectrum-hover.png" });

// Me
await page.goto("http://127.0.0.1:5088/Mbti/Me");
await page.waitForFunction(() => { const c = document.querySelector("#meContent"); return c && !c.hidden; }, undefined, { timeout: 15000 });
await page.waitForTimeout(1900);
console.log("ME_FX", JSON.stringify(await page.evaluate(() => ({
  tilts: document.querySelectorAll("#eidolonMe .fx-tilt").length,
  spots: document.querySelectorAll("#eidolonMe .fx-spot").length,
  rises: [...document.querySelectorAll("#eidolonMe .fx-rise")].map(e => ({ cls: e.className.split(" ").slice(0, 2).join("."), in: e.classList.contains("is-in") })),
  overflow: document.documentElement.scrollWidth === document.documentElement.clientWidth,
})), null, 2));
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/fx2-me-top.png" });
await page.evaluate(() => window.scrollBy(0, 430));
await page.waitForTimeout(900);
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/fx2-me-mid.png" });

// Legal
await page.goto("http://127.0.0.1:5088/Mbti/Privacy");
await page.waitForSelector(".mbti-legal");
await page.waitForTimeout(1700);
console.log("LEGAL_FX", await page.evaluate(() => ({
  fx: !!window.__eidolonFXLoaded,
  aurora: document.querySelectorAll(".mbti-legal > .fx-aurora").length,
  canvas: document.querySelectorAll(".mbti-legal .fx-constellation").length,
  overflow: document.documentElement.scrollWidth === document.documentElement.clientWidth,
  title: document.title,
})));
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/fx2-privacy-top.png" });
