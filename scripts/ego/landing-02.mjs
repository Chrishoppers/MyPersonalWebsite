const task = await useTaskSpace("eidolon visual qa");
const page = task.page("p1");
await page.reload();
await page.waitForFunction(() => {
  const el = document.querySelector("#landingStatus");
  return !!el && !!el.querySelector(".e-status-guest, .e-status-card");
}, undefined, { timeout: 15000 });

const overflow = await page.evaluate(() => {
  const w = document.documentElement.clientWidth;
  const offenders = [...document.querySelectorAll("body *")].filter(el => {
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && r.right > w + 1 && cs.position !== "fixed";
  }).slice(0, 12).map(el => ({ tag: el.tagName, cls: (el.className || "").toString().slice(0, 80), right: Math.round(el.getBoundingClientRect().right), w: Math.round(el.getBoundingClientRect().width) }));
  return { scrollWidth: document.documentElement.scrollWidth, clientWidth: w, offenders };
});
console.log("OVERFLOW", JSON.stringify(overflow, null, 2));

async function shotAt(selector, name, offset = 0) {
  await page.evaluate(({ selector, offset }) => {
    const el = document.querySelector(selector);
    if (el) window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - offset);
  }, { selector, offset });
  await page.waitForTimeout(1000);
  const hidden = await page.evaluate(() => document.querySelectorAll(".e-reveal:not(.is-in)").length);
  console.log(name, "hiddenReveals=", hidden);
  console.log("SHOT", await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/" + name + ".png" }));
}

await shotAt("#modes", "landing-modes", 40);
await shotAt("#titles", "landing-titles", 40);
await shotAt("#wallPreview", "landing-wall", 40);
await shotAt("#faq", "landing-faq", 40);
await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
await page.waitForTimeout(1000);
console.log("SHOT", await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/landing-final.png" }));
