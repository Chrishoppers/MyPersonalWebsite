const task = await useTaskSpace("eidolon visual qa");
const page = task.page("p1");
await page.waitForTimeout(1600);
const info = await page.evaluate(() => ({
  url: location.href,
  panelHidden: document.querySelector("#mbtaPanel-users")?.hidden,
  panelText: document.querySelector("#mbtaPanel-users")?.innerText.replace(/\s+/g, " ").slice(0, 1500),
  counts: { tr: document.querySelectorAll("#mbtaPanel-users tr").length, cards: document.querySelectorAll("#mbtaPanel-users .mbta-user-card").length, classes: [...new Set([...document.querySelectorAll("#mbtaPanel-users *")].map(e => e.className).filter(c => typeof c === "string" && c.indexOf("user") >= 0))].slice(0, 20) },
  toasts: document.querySelector("#mbtaToasts")?.innerText,
}));
console.log(JSON.stringify(info, null, 2));
console.log("SHOT", await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/admin-users.png" }));
await page.click("#mbtaTab-ai");
await page.waitForFunction(() => !document.querySelector("#mbtaPanel-ai")?.hidden, undefined, { timeout: 5000 });
await page.waitForTimeout(1000);
console.log("AI", await page.evaluate(() => document.querySelector("#mbtaPanel-ai")?.innerText.replace(/\s+/g, " ").slice(0, 900)));
console.log("SHOT", await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/admin-ai.png" }));
await page.click("#mbtaTab-settings");
await page.waitForFunction(() => !document.querySelector("#mbtaPanel-settings")?.hidden, undefined, { timeout: 5000 });
await page.waitForTimeout(900);
console.log("SETTINGS", JSON.stringify(await page.evaluate(() => ({
  text: document.querySelector("#mbtaPanel-settings")?.innerText.replace(/\s+/g, " ").slice(0, 700),
  fields: [...document.querySelectorAll("#mbtaSettingsForm [data-mbta-setting]")].map(e => ({ id: e.id, type: e.type || e.tagName, value: e.type === "checkbox" ? e.checked : e.value })),
})), null, 2));
console.log("SHOT", await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/admin-settings.png" }));
