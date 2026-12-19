let task;
try { task = await useTaskSpace("eidolon ai timeout qa"); } catch (e) { task = await createTaskSpace("eidolon ai timeout qa"); }
const page = task.page("p1");
const sleep = (ms) => page.waitForTimeout(ms);
await page.cdp("Network.setCacheDisabled", { cacheDisabled: true });
await page.cdp("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
try { await page.goto("http://127.0.0.1:5088/Auth/Login?demo=admin&returnUrl=/Admin/Mbti"); } catch (e) {}
await page.waitForFunction(() => location.pathname.toLowerCase().startsWith("/admin/mbti") && !!document.querySelector("#mbtaPanel-overview .mbta-kpi"), undefined, { timeout: 25000 });
await sleep(700);
await page.evaluate(() => document.querySelector('.mbta-tab[data-mbta-tab="ai"]').click());
await sleep(1500);
console.log("AI_TIMEOUT_UI", JSON.stringify(await page.evaluate(() => {
  const p = document.querySelector("#mbtaPanel-ai");
  const facts = [...p.querySelectorAll(".mbta-engine-fact")].map(x => x.innerText.replace(/\s+/g, " ").trim());
  const t = p.querySelector(".mbta-engine-title, .mbta-card-title");
  return { facts, title: t ? t.textContent.trim() : null, sel: [...p.querySelectorAll(".mbta-engine-fact")].filter(x => /超时/.test(x.innerText)).map(x => x.innerText.replace(/\s+/g, " ").trim()), sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth };
}), null, 2));
await page.evaluate(() => document.querySelector("#mbtaPanel-ai .mbta-engine").scrollIntoView({ block: "start" }));
await sleep(700);
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/v109-ai-timeout-desktop.png" });
await page.cdp("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
await sleep(900);
await page.evaluate(() => document.querySelector("#mbtaPanel-ai .mbta-engine").scrollIntoView({ block: "start" }));
await sleep(700);
console.log("AI_TIMEOUT_UI_MOBILE", JSON.stringify(await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, facts: [...document.querySelectorAll("#mbtaPanel-ai .mbta-engine-fact")].map(x => x.innerText.replace(/\s+/g, " ").trim()).slice(-2) }))));
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/v109-ai-timeout-mobile.png" });
