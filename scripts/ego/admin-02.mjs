const task = await useTaskSpace("eidolon visual qa");
const page = task.page("p1");
await page.click("#mbtaTab-sessions");
await page.waitForFunction(() => {
  const p = document.querySelector("#mbtaPanel-sessions");
  return p && !p.hidden && p.querySelectorAll("tr[data-mbta-session-row]").length > 0;
}, undefined, { timeout: 15000 });
await page.waitForTimeout(800);
console.log("SESSIONS", JSON.stringify(await page.evaluate(() => ({
  rows: [...document.querySelectorAll("#mbtaPanel-sessions tr[data-mbta-session-row]")].map(r => r.innerText.replace(/\s+/g, " ").slice(0, 150)),
  overflow: { sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth },
  errors: [...document.querySelectorAll(".mbta-inline-warn, .mbta-state-error")].map(e => e.innerText.slice(0, 120)),
})), null, 2));
console.log("SHOT", await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/admin-sessions.png" }));

await page.click('#mbtaPanel-sessions [data-mbta-open-session] >> nth=0');
await page.waitForFunction(() => {
  const l = document.querySelector("#mbtaDrawerLayer");
  const d = document.querySelector("#mbtaDrawerInner");
  return l && !l.hidden && d && d.innerText.trim().length > 80;
}, undefined, { timeout: 15000 });
await page.waitForTimeout(1500);
console.log("DRAWER", JSON.stringify(await page.evaluate(() => ({
  title: document.querySelector("#mbtaDrawerTitle")?.innerText,
  textStart: document.querySelector("#mbtaDrawerInner")?.innerText.replace(/\s+/g, " ").slice(0, 900),
  sections: [...document.querySelectorAll("#mbtaDrawerInner [class*='section-title'], #mbtaDrawerInner h3, #mbtaDrawerInner h4")].map(e => e.innerText.replace(/\s+/g, " ").slice(0, 50)).slice(0, 20),
  overflow: { sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth },
})), null, 2));
console.log("SHOT", await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/admin-drawer-top.png" }));
await page.evaluate(() => { const inner = document.querySelector("#mbtaDrawerInner"); inner.scrollTop = Math.min(inner.scrollHeight * 0.42, 1700); });
await page.waitForTimeout(700);
console.log("SHOT", await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/admin-drawer-mid.png" }));
await page.evaluate(() => { const inner = document.querySelector("#mbtaDrawerInner"); inner.scrollTop = inner.scrollHeight; });
await page.waitForTimeout(700);
console.log("SHOT", await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/admin-drawer-bottom.png" }));
await page.click('#mbtaDrawerInner [data-mbta-action="close-drawer"] >> nth=0');
await page.waitForFunction(() => document.querySelector("#mbtaDrawerLayer")?.hidden === true, undefined, { timeout: 5000 });

await page.click("#mbtaTab-users");
await page.waitForFunction(() => {
  const p = document.querySelector("#mbtaPanel-users");
  return p && !p.hidden && p.querySelectorAll("tr").length > 1;
}, undefined, { timeout: 10000 });
await page.waitForTimeout(700);
console.log("USERS", JSON.stringify(await page.evaluate(() => ({
  text: document.querySelector("#mbtaPanel-users")?.innerText.replace(/\s+/g, " ").slice(0, 1000),
  rows: document.querySelectorAll("#mbtaPanel-users tr").length,
})), null, 2));
console.log("SHOT", await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/admin-users.png" }));

await page.click("#mbtaTab-ai");
await page.waitForFunction(() => !document.querySelector("#mbtaPanel-ai")?.hidden, undefined, { timeout: 5000 });
await page.waitForTimeout(800);
console.log("AI_PANEL", await page.evaluate(() => document.querySelector("#mbtaPanel-ai")?.innerText.replace(/\s+/g, " ").slice(0, 800)));
console.log("SHOT", await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/admin-ai.png" }));

await page.click("#mbtaTab-settings");
await page.waitForFunction(() => !document.querySelector("#mbtaPanel-settings")?.hidden, undefined, { timeout: 5000 });
await page.waitForTimeout(800);
console.log("SETTINGS", JSON.stringify(await page.evaluate(() => ({
  text: document.querySelector("#mbtaPanel-settings")?.innerText.replace(/\s+/g, " ").slice(0, 900),
  fields: [...document.querySelectorAll("#mbtaSettingsForm [data-mbta-setting]")].map(e => ({ id: e.id, type: e.type || e.tagName, value: e.type === 'checkbox' ? e.checked : e.value })),
})), null, 2));
console.log("SHOT", await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/admin-settings.png" }));
