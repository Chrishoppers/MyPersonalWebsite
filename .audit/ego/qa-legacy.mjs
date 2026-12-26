const task = await useTaskSpace("site-upgrade-qa-20261226");
const page = task.page("p1");
await page.cdp("Emulation.setDeviceMetricsOverride", { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
for (const [name, path] of [["typing", "/TypingGame"], ["memory", "/MemoryGame"], ["idiom", "/IdiomGame"], ["daily", "/DailyQuestion"], ["suggest", "/GameSuggestion"], ["feedback", "/Feedback"], ["tarot", "/Tarot"]]) {
  await page.goto("http://127.0.0.1:5091" + path);
  await new Promise(r => setTimeout(r, 850));
  const info = await page.evaluate(() => {
    const h = document.querySelector("h1");
    const hs = h ? getComputedStyle(h) : null;
    return { title: document.title, path: location.pathname, h1: h?.innerText, h1Color: hs?.color, h1Font: hs?.fontFamily?.split(",")[0], bg: getComputedStyle(document.body).backgroundColor, iw: innerWidth, sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight };
  });
  console.log(name, JSON.stringify(info));
  await page.screenshot({ path: `C:/Users/CSH/Desktop/1/.audit/shots/polish-${name}-desktop.png` });
}
// quick smoke interactions on the three shared brain games
await page.goto("http://127.0.0.1:5091/MemoryGame"); await page.waitForSelector(".card"); await page.evaluate(() => document.querySelector(".card").click()); await new Promise(r => setTimeout(r, 350));
console.log("memory click", await page.evaluate(() => ({ flipped: document.querySelectorAll(".card.flipped").length })));
await page.goto("http://127.0.0.1:5091/TypingGame"); await page.waitForSelector("#input"); await page.fill("#input", "a"); await new Promise(r => setTimeout(r, 200));
console.log("typing click", await page.evaluate(() => ({ time: document.querySelector("#time").textContent, input: document.querySelector("#input").value })));
await page.goto("http://127.0.0.1:5091/IdiomGame"); await page.waitForSelector("#startBtn"); await page.click("#startBtn"); await new Promise(r => setTimeout(r, 300));
console.log("idiom start", await page.evaluate(() => ({ area: getComputedStyle(document.querySelector("#gameArea")).display, options: document.querySelectorAll(".option-btn").length, slot: document.querySelector(".idiom-slot")?.textContent })));
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/.audit/shots/polish-idiom-playing.png" });
