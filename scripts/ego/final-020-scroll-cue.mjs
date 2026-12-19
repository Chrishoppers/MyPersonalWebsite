const OUT = "C:/Users/CSH/Desktop/1/scripts/ego-shots";
const entry = (await listTaskSpaces()).find((s) => s.name === "eidolon v1.0.2 qa");
const task = entry ? await useTaskSpace("eidolon v1.0.2 qa") : await createTaskSpace("eidolon v1.0.2 qa");
const page = task.page("p1");
const state = {};

async function cueState() {
  return await page.evaluate(() => {
    const c = document.querySelector(".e-scroll-cue");
    if (!c) return { exists: false };
    const r = c.getBoundingClientRect();
    const cs = getComputedStyle(c);
    return {
      exists: true,
      visible: c.classList.contains("is-visible"),
      text: c.innerText.replace(/\s+/g, " ").trim(),
      rect: { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) },
      bottom: Math.round(window.innerHeight - r.bottom),
      z: cs.zIndex,
      pointer: cs.pointerEvents,
      oldHeroHint: (() => { const h = document.querySelector(".eidolon-hero__scroll"); return h ? getComputedStyle(h).display : null; })(),
      scrollY: Math.round(window.scrollY),
      scrollable: document.documentElement.scrollHeight - window.innerHeight,
      hasClass: document.documentElement.classList.contains("e-has-scroll-cue"),
      cw: document.documentElement.clientWidth,
      sw: document.documentElement.scrollWidth
    };
  });
}

await page.cdp("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });

// 1) landing (guest): cue visible at top; click to scroll
await page.goto("http://127.0.0.1:5088/Mbti");
await page.waitForFunction(() => { const c = document.querySelector(".e-scroll-cue"); return !!c && c.classList.contains("is-visible"); }, undefined, { timeout: 15000 });
await page.waitForTimeout(800);
state.landingGuest = await cueState();
await page.screenshot({ path: `${OUT}/v102-cue-landing-desktop.png` });
await page.click(".e-scroll-cue");
await page.waitForFunction(() => window.scrollY > 120, undefined, { timeout: 8000 });
await page.waitForTimeout(800);
state.afterClick = await cueState();
await page.screenshot({ path: `${OUT}/v102-cue-landing-scrolled.png` });

// 2) login demo if needed; landing logged-in state + start modal behavior
let ov = await page.evaluate(async () => (await fetch("/api/mbti/overview")).json());
if (!ov.loggedIn) {
  await page.goto("http://127.0.0.1:5088/Auth/Login");
  await page.fill("input[name=username]", "demo");
  await page.fill("input[name=password]", "demo123456");
  await page.click("#loginBtn");
  await page.waitForFunction(() => location.pathname !== "/Auth/Login", undefined, { timeout: 15000 });
}
await page.goto("http://127.0.0.1:5088/Mbti");
await page.waitForFunction(() => { const c = document.querySelector(".e-scroll-cue"); return !!c && c.classList.contains("is-visible"); }, undefined, { timeout: 15000 });
await page.waitForTimeout(900);
state.landingDemo = await cueState();
await page.screenshot({ path: `${OUT}/v102-cue-landing-demo.png` });

await page.click("#heroStartBtn");
await page.waitForFunction(() => document.querySelector("#startModal")?.classList.contains("is-open"), undefined, { timeout: 8000 });
await page.waitForTimeout(350);
state.modalOpen = { open: await page.evaluate(() => document.querySelector("#startModal").classList.contains("is-open")), ...(await cueState()) };
await page.screenshot({ path: `${OUT}/v102-cue-modal.png` });
await page.keyboard.press("Escape");
await page.waitForFunction(() => !document.querySelector("#startModal")?.classList.contains("is-open"), undefined, { timeout: 8000 });
await page.waitForTimeout(400);
state.modalClosed = await cueState();

// 3) report desktop
await page.goto("http://127.0.0.1:5088/Mbti/Report/9f772944e09c4833986fb753cbb33e94");
await page.waitForFunction(() => !!document.querySelector("#reportPage"), undefined, { timeout: 20000 });
await page.waitForTimeout(1100);
state.reportDesktop = await cueState();
await page.screenshot({ path: `${OUT}/v102-cue-report-desktop.png` });

// 4) legal desktop
await page.goto("http://127.0.0.1:5088/Mbti/Privacy");
await page.waitForSelector(".mbti-legal", { timeout: 15000 });
await page.waitForTimeout(900);
state.privacyDesktop = await cueState();

// 5) mobile 390x844: landing + privacy + report
await page.cdp("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
await page.goto("http://127.0.0.1:5088/Mbti");
await page.waitForFunction(() => { const c = document.querySelector(".e-scroll-cue"); return !!c && c.classList.contains("is-visible"); }, undefined, { timeout: 15000 });
await page.waitForTimeout(900);
state.landingMobile = await cueState();
state.landingMobileFixed = await page.evaluate(() => {
  const c = document.querySelector(".e-scroll-cue").getBoundingClientRect();
  const others = [];
  document.querySelectorAll("body *").forEach((el) => {
    const cs = getComputedStyle(el);
    if (cs.position !== "fixed" || cs.visibility === "hidden" || cs.display === "none" || el === document.querySelector(".e-scroll-cue")) return;
    const r = el.getBoundingClientRect();
    if (r.width < 20 || r.height < 20 || r.bottom <= 0 || r.top >= innerHeight) return;
    const overlap = !(r.right < c.left || r.left > c.right || r.bottom < c.top || r.top > c.bottom);
    others.push({ tag: el.tagName, id: el.id, cls: String(el.className || "").slice(0, 70), rect: { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }, overlap });
  });
  return { cue: { x: Math.round(c.x), y: Math.round(c.y), w: Math.round(c.width), h: Math.round(c.height) }, others };
});
await page.screenshot({ path: `${OUT}/v102-cue-landing-mobile.png` });

await page.goto("http://127.0.0.1:5088/Mbti/Privacy");
await page.waitForSelector(".mbti-legal", { timeout: 15000 });
await page.waitForTimeout(900);
state.privacyMobile = await cueState();
await page.screenshot({ path: `${OUT}/v102-cue-privacy-mobile.png` });

await page.goto("http://127.0.0.1:5088/Mbti/Report/9f772944e09c4833986fb753cbb33e94");
await page.waitForFunction(() => !!document.querySelector("#reportPage"), undefined, { timeout: 20000 });
await page.waitForTimeout(1100);
state.reportMobile = await cueState();
await page.screenshot({ path: `${OUT}/v102-cue-report-mobile.png` });

console.log(JSON.stringify(state, null, 2));
