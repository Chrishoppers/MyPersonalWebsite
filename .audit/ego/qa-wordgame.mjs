const task = await useTaskSpace("site-upgrade-qa-20261226");
const page = task.page("p1");
for (const [label, w, h] of [["desktop", 1440, 1000], ["mobile", 390, 844]]) {
  await page.cdp("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile: label === "mobile" });
  await page.goto("http://127.0.0.1:5091/WordGame");
  await page.waitForSelector(".level-card");
  console.log("wordgame", label, await page.evaluate(() => ({
    bg: getComputedStyle(document.body).backgroundColor,
    h1: document.querySelector(".intro-title h1")?.innerText, h1Color: getComputedStyle(document.querySelector(".intro-title h1")).color,
    cards: document.querySelectorAll(".level-card").length,
    firstCard: document.querySelector(".level-card").innerText.replace(/\n/g, " | "),
    firstCardBg: getComputedStyle(document.querySelector(".level-card")).backgroundImage.slice(0, 80),
    firstStage: getComputedStyle(document.querySelector(".stage-btn")).backgroundColor,
    activeStage: getComputedStyle(document.querySelector(".stage-btn.active")).backgroundImage.slice(0, 80),
    iw: innerWidth, sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight
  })));
  await page.screenshot({ path: `C:/Users/CSH/Desktop/1/.audit/shots/new-wordgame-${label}.png` });
  if (label === "desktop") {
    await page.click(".level-card:not(.locked)"); await new Promise(r => setTimeout(r, 700));
    console.log("wordgame start", await page.evaluate(() => ({ gameDisplay: getComputedStyle(document.querySelector("#gamePage")).display, q: document.querySelector("#qCn")?.innerText, inputBg: getComputedStyle(document.querySelector("#qInput")).backgroundColor, titleColor: getComputedStyle(document.querySelector(".g-title")).color })));
    await page.screenshot({ path: "C:/Users/CSH/Desktop/1/.audit/shots/new-wordgame-play.png" });
  }
}
await page.cdp("Emulation.setDeviceMetricsOverride", { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
await page.setViewportSize?.({ width: 1440, height: 1000 });
