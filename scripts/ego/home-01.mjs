const task = await useTaskSpace("eidolon visual qa");
const page = task.page("p1");
await page.cdp("Network.clearBrowserCache");
await page.goto("http://127.0.0.1:5088/");
await page.waitForSelector("#eidolonHome");
await page.waitForTimeout(1200);
const info = await page.evaluate(() => ({
  title: document.title,
  home: (() => { const el = document.querySelector("#eidolonHome"); if (!el) return null; const r = el.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height), text: el.innerText.slice(0, 300) }; })(),
  overflow: { sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth },
  cards: [...document.querySelectorAll(".eidolon-home__wall .e-wall-card")].map(c => c.querySelector(".e-wall-card__title")?.innerText),
  imgs: [...document.images].slice(0, 5).map(i => ({ src: i.currentSrc.slice(0, 90), ok: i.complete && i.naturalWidth > 0 })),
}));
console.log(JSON.stringify(info, null, 2));
console.log("SHOT", await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/home-top.png" }));
await page.evaluate(() => { const el = document.querySelector("#eidolonHome"); window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 10); });
await page.waitForTimeout(1200);
console.log("SHOT", await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/home-showcase.png" }));
