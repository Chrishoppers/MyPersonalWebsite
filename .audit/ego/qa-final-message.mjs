import fs from 'node:fs';
const task = await useTaskSpace("site-upgrade-qa-20261226");
const p1 = task.page("p1");
const demotask = await useTaskSpace("site-upgrade-qa-demo-20261226");
const p2 = await demotask.newPage();
const sleep = ms => new Promise(r => setTimeout(r, ms));
try {
  await p2.cdp("Emulation.setDeviceMetricsOverride", { width: 1180, height: 860, deviceScaleFactor: 1, mobile: false });
  await p2.goto("http://127.0.0.1:5091/Auth/Login");
  await p2.fill("input[name=username]", "demo");
  await p2.fill("input[name=password]", "demo123456");
  await p2.evaluate(() => document.querySelector("#loginBtn").click());
  await p2.waitForFunction(() => !location.pathname.toLowerCase().includes("/auth/login"), undefined, { timeout: 15000 });
  await p2.goto("http://127.0.0.1:5091/Home/About");
  await p2.waitForFunction(() => window.euiHub && window.euiHub.state === "Connected", undefined, { timeout: 20000 });
  console.log("demo hub ready", await p2.evaluate(() => ({ state: euiHub.state, user: EUI })));

  await p1.cdp("Emulation.setDeviceMetricsOverride", { width: 1440, height: 1100, deviceScaleFactor: 1, mobile: false });
  await p1.goto("http://127.0.0.1:5091/Admin/Dashboard");
  if ((await p1.url()).toLowerCase().includes("/auth/login")) {
    await p1.fill("input[name=username]", "admin");
    await p1.fill("input[name=password]", "admin123456");
    await p1.evaluate(() => document.querySelector("#loginBtn").click());
    await p1.waitForFunction(() => !location.pathname.toLowerCase().includes("/auth/login"), undefined, { timeout: 15000 });
    await p1.goto("http://127.0.0.1:5091/Admin/Dashboard");
  }
  await p1.waitForSelector(".eui-star-admin");
  await p1.waitForFunction(() => window.euiHub && window.euiHub.state === "Connected", undefined, { timeout: 20000 });
  await p1.waitForFunction(() => document.querySelectorAll(".eui-star-user").length >= 2 && document.querySelector("#starRosterUpdated")?.textContent.includes("已同步"), undefined, { timeout: 30000 });
  const roster = await p1.evaluate(() => ({
    users: [...document.querySelectorAll(".eui-star-user")].map(b => b.innerText.replace(/\n/g, " | ")),
    options: [...document.querySelectorAll("#starTarget option")].map(o => o.textContent),
    onlineCount: document.querySelector("#starOnlineCount")?.textContent,
    updated: document.querySelector("#starRosterUpdated")?.textContent,
    scrollWidth: document.documentElement.scrollWidth, innerWidth
  }));
  console.log("ROSTER", roster);
  await p1.evaluate(() => window.scrollTo(0, 470)); await sleep(250);
  await p1.screenshot({ path: "C:/Users/CSH/Desktop/1/.audit/shots/final-admin-roster-live.png" });

  const stamp = "最终验收 " + new Date().toISOString().slice(11, 19);
  const msg = "来自星语台的消息 ✦ " + stamp + "。愿今天的灵感像星星一样亮。";
  await p1.evaluate(() => [...document.querySelectorAll(".eui-star-user")].find(x => x.innerText.includes("demo")).click());
  await p1.evaluate((msg) => { const ta = document.querySelector("#starMessage"); ta.value = msg; ta.dispatchEvent(new Event("input", { bubbles: true })); }, msg);
  console.log("SELECTED", await p1.evaluate(() => ({ target: document.querySelector("#starTarget").value, count: document.querySelector("#starMessageCount").textContent })));
  await p1.evaluate(() => document.querySelector("#starSendBtn").click());
  await p1.waitForFunction(() => ["success", "error"].some(x => document.querySelector("#starSendFeedback")?.classList.contains("is-" + x)), undefined, { timeout: 15000 });
  console.log("SEND RESULT", await p1.evaluate(() => ({ feedback: document.querySelector("#starSendFeedback")?.textContent, cls: document.querySelector("#starSendFeedback")?.className, cleared: !document.querySelector("#starMessage").value, toasts: [...document.querySelectorAll(".eui-toast")].map(x => x.innerText.replace(/\n/g, " | ")) })));
  await p1.screenshot({ path: "C:/Users/CSH/Desktop/1/.audit/shots/final-admin-sent.png" });

  await p2.waitForFunction((needle) => [...document.querySelectorAll(".eui-toast__text")].some(x => x.textContent.includes(needle)), stamp, { timeout: 20000 });
  console.log("DEMO RECEIVE", await p2.evaluate((needle) => ({ title: document.title, toasts: [...document.querySelectorAll(".eui-toast")].map(x => x.innerText.replace(/\n/g, " | ")), match: [...document.querySelectorAll(".eui-toast__text")].filter(x => x.textContent.includes(needle)).map(x => x.textContent) }), stamp));
  await p2.screenshot({ path: "C:/Users/CSH/Desktop/1/.audit/shots/final-demo-received.png" });
} finally {
  await p2.close().catch(() => {});
  try { const old = demotask.page("p3"); await old.close(); } catch (e) { console.log('old tab cleanup', String(e).slice(0,80)); }
}
await sleep(1000);
if ((await p1.url()).includes("/Admin/Dashboard")) console.log("AFTER CLEANUP", await p1.evaluate(() => ({ users: [...document.querySelectorAll(".eui-star-user")].map(x => x.innerText.split("\n")[0]), updated: document.querySelector("#starRosterUpdated")?.textContent })));
