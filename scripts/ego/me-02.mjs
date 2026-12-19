const task = await useTaskSpace("eidolon visual qa");
const page = task.page("p1");
async function openMe() {
  await page.goto("http://127.0.0.1:5088/Auth/Login?demo=demo&returnUrl=/Mbti/Me");
  await page.waitForFunction(() => {
    const c = document.querySelector("#meContent");
    return !!c && !c.hidden && !!document.querySelector("#meIdentity")?.innerText.trim();
  }, undefined, { timeout: 15000 });
  await page.waitForTimeout(500);
}
await openMe();

// 1) Equip the ESFJ title through UI
await page.evaluate(() => {
  const item = [...document.querySelectorAll(".e-me-title-item")].find(el => el.innerText.includes("暖阳共情者"));
  item?.querySelector("[data-equip]")?.click();
});
await page.waitForFunction(() => {
  const eq = document.querySelector(".e-me-title-item.is-equipped .e-me-title-item__name");
  return !!eq && eq.innerText.trim() === "暖阳共情者";
}, undefined, { timeout: 10000 });
console.log("EQUIPPED", await page.evaluate(() => ({
  equipped: document.querySelector(".e-me-title-item.is-equipped .e-me-title-item__name")?.innerText,
  header: document.querySelector("#meIdentity .e-me-identity__title")?.innerText.replace(/\s+/g, " "),
  toasts: [...document.querySelectorAll(".e-toast")].map(t => t.innerText),
})));

// 2) Hide from public wall
await page.selectOption("#meVisibility", "private");
await page.waitForFunction(() => document.querySelector("#meVisibility")?.value === "private" && !document.querySelector("#meIdentity")?.innerText.includes("头衔展示范围\n所有人可见"), undefined, { timeout: 10000 }).catch(() => {});
await page.waitForTimeout(1300);
console.log("PRIVATE_SET", await page.evaluate(() => ({
  vis: document.querySelector("#meVisibility")?.value,
  toasts: [...document.querySelectorAll(".e-toast")].map(t => t.innerText),
  identitySnippet: document.querySelector("#meIdentity")?.innerText.replace(/\s+/g, " ").slice(-150),
})));

await page.goto("http://127.0.0.1:5088/Mbti/Spectrum");
await page.waitForSelector("#spectrumGrid");
await page.waitForTimeout(600);
console.log("SPECTRUM_PRIVATE", await page.evaluate(() => ({
  cards: [...document.querySelectorAll("#spectrumGrid .e-wall-card")].map(c => c.querySelector(".e-wall-card__name")?.innerText),
  count: document.querySelector("#spectrumResultCount")?.innerText,
})));

// 3) back to Me, set public, re-equip ENTP
await openMe();
await page.selectOption("#meVisibility", "public");
await page.waitForTimeout(1300);
console.log("PUBLIC_SET", await page.evaluate(() => ({
  vis: document.querySelector("#meVisibility")?.value,
  toasts: [...document.querySelectorAll(".e-toast")].map(t => t.innerText),
})));
await page.evaluate(() => {
  const item = [...document.querySelectorAll(".e-me-title-item")].find(el => el.innerText.includes("奇点辩论家"));
  item?.querySelector("[data-equip]")?.click();
});
await page.waitForFunction(() => {
  const eq = document.querySelector(".e-me-title-item.is-equipped .e-me-title-item__name");
  return !!eq && eq.innerText.trim() === "奇点辩论家";
}, undefined, { timeout: 10000 });
console.log("RESTORED", await page.evaluate(() => ({
  equipped: document.querySelector(".e-me-title-item.is-equipped .e-me-title-item__name")?.innerText,
  vis: document.querySelector("#meVisibility")?.value,
  title: document.querySelector("#meIdentity .e-me-identity__title")?.innerText.replace(/\s+/g, " "),
})));
