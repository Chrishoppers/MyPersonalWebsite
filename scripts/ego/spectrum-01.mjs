const task = await useTaskSpace("eidolon visual qa");
const page = task.page("p1");
await page.goto("http://127.0.0.1:5088/Mbti/Spectrum");
await page.waitForSelector("#spectrumGrid");
await page.waitForTimeout(1000);
const initial = await page.evaluate(() => ({
  cards: [...document.querySelectorAll("#spectrumGrid .e-wall-card")].map(c => ({ type: c.dataset.type, title: c.querySelector(".e-wall-card__title")?.innerText, name: c.querySelector(".e-wall-card__name")?.innerText, hidden: c.classList.contains("is-hidden") })),
  count: document.querySelector("#spectrumResultCount")?.innerText,
  overflow: { sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth },
}));
console.log("INITIAL", JSON.stringify(initial, null, 2));
console.log("SHOT", await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/spectrum-top.png" }));
await page.evaluate(() => window.scrollBy(0, 400));
await page.waitForTimeout(500);
console.log("SHOT", await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/spectrum-grid.png" }));

await page.click('.e-filter-btn[data-axis="TF"][data-letter="T"]');
await page.waitForTimeout(400);
console.log("FILTER_T", await page.evaluate(() => ({
  count: document.querySelector("#spectrumResultCount")?.innerText,
  visible: [...document.querySelectorAll("#spectrumGrid .e-wall-card:not(.is-hidden)")].map(c => c.querySelector(".e-wall-card__title")?.innerText),
  emptyHidden: document.querySelector("#spectrumNoMatch")?.hidden,
})));
await page.fill("#spectrumSearch", "不存在的人zzz");
await page.waitForTimeout(400);
console.log("SEARCH_NONE", await page.evaluate(() => ({
  count: document.querySelector("#spectrumResultCount")?.innerText,
  visibleCount: document.querySelectorAll("#spectrumGrid .e-wall-card:not(.is-hidden)").length,
  emptyHidden: document.querySelector("#spectrumNoMatch")?.hidden,
})));
await page.fill("#spectrumSearch", "");
await page.click('.e-filter-btn[data-axis="TF"][data-letter=""]');
await page.fill("#spectrumSearch", "奇点");
await page.waitForTimeout(400);
console.log("SEARCH_HIT", await page.evaluate(() => ({
  count: document.querySelector("#spectrumResultCount")?.innerText,
  visible: [...document.querySelectorAll("#spectrumGrid .e-wall-card:not(.is-hidden)")].map(c => c.querySelector(".e-wall-card__title")?.innerText),
})));
