const task = await createTaskSpace("eidolon visual qa");
const page = task.page("p1");
await page.goto("http://127.0.0.1:5088/Mbti");
await page.waitForFunction(() => {
  const el = document.querySelector("#landingStatus");
  return !!el && !!el.querySelector(".e-status-guest, .e-status-card");
}, undefined, { timeout: 15000 });
const info = await page.evaluate(() => ({
  title: document.title,
  bodyClass: document.body.className,
  statusText: (document.querySelector("#landingStatus")?.innerText || "").slice(0, 600),
  heroTitle: document.querySelector(".eidolon-hero__title")?.innerText,
  heroRect: (() => { const r = document.querySelector(".eidolon-hero")?.getBoundingClientRect(); return r ? { w: Math.round(r.width), h: Math.round(r.height) } : null; })(),
  cards: [...document.querySelectorAll("[data-mode-card]")].map(c => ({ mode: c.dataset.modeCard, state: c.querySelector("[data-mode-state]")?.innerText?.trim().slice(0, 80), btnDisabled: c.querySelector("[data-start-mode]")?.disabled })),
  images: [...document.images].map(i => ({ src: i.currentSrc || i.src, ok: i.complete && i.naturalWidth > 0, w: i.naturalWidth, h: i.naturalHeight })),
  scrollWidth: document.documentElement.scrollWidth,
  clientWidth: document.documentElement.clientWidth,
  hiddenReveals: [...document.querySelectorAll(".e-reveal")].filter(e => !e.classList.contains("is-in")).length,
}));
console.log(JSON.stringify(info, null, 2));
const shot = await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/landing-guest.png" });
console.log("SHOT", shot);
