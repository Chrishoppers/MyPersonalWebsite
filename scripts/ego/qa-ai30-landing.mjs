const task = await createTaskSpace("eidolon final qa");
const page = task.page("p1");
const SHOTS = "C:/Users/CSH/Desktop/1/scripts/ego-shots/";
const sleep = (ms) => page.waitForTimeout(ms);
await page.cdp("Network.setCacheDisabled", { cacheDisabled: true });
await page.cdp("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });

await page.goto("http://127.0.0.1:5088/Auth/Login?demo=admin&returnUrl=/Mbti");
await page.waitForFunction(() => !!document.querySelector("#landingStatus .e-status-card") && !!document.querySelector('[data-start-mode="ai"]'), undefined, { timeout: 20000 });
await sleep(1500);
await page.evaluate(() => window.scrollTo(0, 0));
await sleep(400);
const before = await page.evaluate(() => ({ y: window.scrollY, modal: document.querySelector("#startModal").classList.contains("is-open"), url: location.pathname }));
await page.evaluate(() => document.querySelector("#heroStartBtn").click());
await sleep(1500);
const after = await page.evaluate(() => {
  const r = document.querySelector("#modes").getBoundingClientRect();
  const ov = window.__eidolonLandingState || null;
  return {
    y: Math.round(window.scrollY), modesTop: Math.round(r.top), modesH: Math.round(r.height),
    modalOpen: document.querySelector("#startModal").classList.contains("is-open"),
    modalHidden: document.querySelector("#startModal").getAttribute("aria-hidden"),
    url: location.pathname, heroText: document.querySelector("#heroStartBtn").innerText.trim(),
    aiCardTop: Math.round(document.querySelector('[data-mode-card="ai"]').getBoundingClientRect().top)
  };
});
console.log("SCROLL_AFTER_HERO", JSON.stringify({ before, after }, null, 2));
await page.screenshot({ path: SHOTS + "qa-ai30-01-scroll-to-modes.png" });

// Open the AI modal from the card (after scroll), check default & 30-min choice
await page.evaluate(() => document.querySelector('[data-start-mode="ai"]').click());
await page.waitForFunction(() => document.querySelector("#startModal").classList.contains("is-open"), undefined, { timeout: 5000 });
await sleep(600);
const modal0 = await page.evaluate(() => ({
  title: document.querySelector("#startModalTitle").textContent,
  active: [...document.querySelectorAll(".e-duration-opt")].map(b => [b.getAttribute("data-minutes"), b.classList.contains("is-active"), b.disabled]),
  summary: document.querySelector("#startSummary").innerText,
  wrapHidden: document.querySelector("#startDurationWrap").hidden,
  confirmDisabled: document.querySelector("#startConfirm").disabled
}));
console.log("MODAL_DEFAULT", JSON.stringify(modal0, null, 2));
await page.screenshot({ path: SHOTS + "qa-ai30-02-modal-default.png" });
await page.evaluate(() => document.querySelector('.e-duration-opt[data-minutes="30"]').click());
await sleep(350);
const modal30 = await page.evaluate(() => ({
  active: [...document.querySelectorAll(".e-duration-opt")].map(b => [b.getAttribute("data-minutes"), b.classList.contains("is-active")]),
  summary: document.querySelector("#startSummary").innerText
}));
console.log("MODAL_30", JSON.stringify(modal30, null, 2));
await page.screenshot({ path: SHOTS + "qa-ai30-03-modal-30min.png" });
await page.keyboard.press("Escape");
await sleep(400);
console.log("CLOSED", JSON.stringify(await page.evaluate(() => ({ modal: document.querySelector("#startModal").classList.contains("is-open"), y: Math.round(window.scrollY), url: location.pathname }))));

// Mobile view of landing scroll CTA
await page.cdp("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
await page.goto("http://127.0.0.1:5088/Mbti");
await page.waitForFunction(() => !!document.querySelector("#heroStartBtn"), undefined, { timeout: 15000 });
await sleep(1500);
await page.evaluate(() => document.querySelector("#heroStartBtn").click());
await sleep(1500);
console.log("MOBILE_SCROLL", JSON.stringify(await page.evaluate(() => ({ y: Math.round(window.scrollY), modesTop: Math.round(document.querySelector("#modes").getBoundingClientRect().top), modal: document.querySelector("#startModal").classList.contains("is-open") }))));
await page.screenshot({ path: SHOTS + "qa-ai30-04-mobile-modes.png" });
