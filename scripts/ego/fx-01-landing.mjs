const task = await createTaskSpace("eidolon aura visual qa");
const page = task.page("p1");
await page.cdp("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
await page.goto("http://127.0.0.1:5088/Auth/Login?demo=demo&returnUrl=/Mbti");
await page.waitForFunction(() => !!document.querySelector("#landingStatus .e-status-card"), undefined, { timeout: 20000 });
await page.waitForTimeout(1600);
console.log("FX_STATE", JSON.stringify(await page.evaluate(() => ({
  fxLoaded: !!window.__eidolonFXLoaded,
  fxClasses: ["fx-grain", "fx-progress", "fx-veil", "fx-cursor-glow", "fx-cursor-dot", "fx-aurora", "fx-constellation", "fx-glare", "fx-tilt", "fx-spot"].map(c => [c, document.querySelectorAll("." + c).length]),
  aurora: document.querySelector(".fx-aurora") ? getComputedStyle(document.querySelector(".fx-aurora")).zIndex : null,
  canvas: [...document.querySelectorAll(".fx-constellation")].map(c => ({ w: c.width, h: c.height, rect: [Math.round(c.getBoundingClientRect().width), Math.round(c.getBoundingClientRect().height)] })),
  overflow: { sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, sh: document.documentElement.scrollHeight },
  proof: [...document.querySelectorAll(".proof-num")].map(e => e.textContent),
  heroTitleTransform: getComputedStyle(document.querySelector(".eidolon-hero__title")).transform,
  fonts: { cormorant: document.fonts.check("600 20px 'Cormorant Garamond'"), cinzel: document.fonts.check("600 14px Cinzel") },
})), null, 2));
console.log("SHOT_HERO", await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/fx-landing-hero.png" }));

// scroll to modes and hover a card to see tilt + glare
await page.evaluate(() => window.scrollTo(0, document.querySelector("#modes").getBoundingClientRect().top + window.scrollY - 40));
await page.waitForTimeout(1100);
const cardRect = await page.evaluate(() => { const r = document.querySelector(".e-mode-card").getBoundingClientRect(); return { x: r.left + r.width * 0.62, y: r.top + r.height * 0.36, cx: r.left + r.width / 2, cy: r.top + r.height / 2 }; });
await page.mouse.move(cardRect.x, cardRect.y);
await page.waitForTimeout(600);
console.log("TILT", await page.evaluate(() => {
  const c = document.querySelector(".e-mode-card");
  return { cls: c.className, transform: c.style.transform, mx: c.style.getPropertyValue("--fx-mx"), my: c.style.getPropertyValue("--fx-my"), glare: c.querySelector(".fx-glare") ? getComputedStyle(c.querySelector(".fx-glare")).opacity : null };
}));
console.log("SHOT_MODES", await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/fx-landing-modes-hover.png" }));

await page.evaluate(() => window.scrollTo(0, document.querySelector("#titles").getBoundingClientRect().top + window.scrollY - 30));
await page.waitForTimeout(1100);
console.log("SHOT_TITLES", await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/fx-landing-titles.png" }));
await page.evaluate(() => window.scrollTo(0, document.querySelector(".eidolon-final").getBoundingClientRect().top + window.scrollY - 30));
await page.waitForTimeout(900);
console.log("SHOT_FINAL", await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/fx-landing-final.png" }));
