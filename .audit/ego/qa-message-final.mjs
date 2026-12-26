const task = await useTaskSpace("site-upgrade-qa-20261226");
const p1 = task.page("p1");
const demotask = await useTaskSpace("site-upgrade-qa-demo-20261226");
const p2 = await demotask.newPage();
const shots = "C:/Users/CSH/Desktop/1/.audit/shots/";
const sleep = ms => new Promise(r => setTimeout(r, ms));
await p2.cdp("Emulation.setDeviceMetricsOverride", { width: 1180, height: 860, deviceScaleFactor: 1, mobile: false });
await p2.goto("http://127.0.0.1:5091/Auth/Login");
await p2.fill("input[name=username]", "demo");
await p2.fill("input[name=password]", "demo123456");
console.log("demo form", await p2.evaluate(() => ({ user: document.querySelector('[name=username]').value, pwdLen: document.querySelector('[name=password]').value.length })));
await p2.evaluate(() => document.querySelector("#loginBtn").click());
await sleep(2000);
console.log("demo after login", await p2.url(), await p2.title(), (await p2.evaluate(() => document.body.innerText)).slice(0, 120).replace(/\n/g, " | "));
await p2.waitForFunction(() => window.euiHub && window.euiHub.state === "Connected", undefined, { timeout: 15000 }).catch(async e => console.log("p2 hub wait", await p2.evaluate(() => ({ hub: !!window.euiHub, state: window.euiHub && window.euiHub.state }))));
await p2.goto("http://127.0.0.1:5091/Home/About");
await p2.waitForFunction(() => window.euiHub && window.euiHub.state === "Connected", undefined, { timeout: 15000 });
console.log("demo hub", await p2.evaluate(() => ({ hub: window.euiHub.state, user: window.EUI })));

await p1.cdp("Emulation.setDeviceMetricsOverride", { width: 1440, height: 1100, deviceScaleFactor: 1, mobile: false });
await p1.goto("http://127.0.0.1:5091/Auth/Login");
await p1.fill("input[name=username]", "admin");
await p1.fill("input[name=password]", "admin123456");
await p1.evaluate(() => document.querySelector("#loginBtn").click());
await sleep(2000);
console.log("admin after login", await p1.url(), await p1.title());
await p1.goto("http://127.0.0.1:5091/Admin/Dashboard");
await p1.waitForFunction(() => document.querySelectorAll(".eui-star-user").length >= 2 && document.querySelector("#starRosterUpdated")?.textContent.includes("å·²åŒæ­¥"), undefined, { timeout: 15000 });
const roster = await p1.evaluate(() => ({
  title: document.title,
  users: [...document.querySelectorAll(".eui-star-user")].map(b => ({ id: b.getAttribute("data-user-id"), text: b.innerText.replace(/\n/g, " | ") })),
  options: [...document.querySelectorAll("#starTarget option")].map(o => ({ value: o.value, text: o.textContent })),
  count: document.querySelector("#starOnlineCount")?.textContent,
  listCount: document.querySelector("#starOnlineListCount")?.textContent,
  updated: document.querySelector("#starRosterUpdated")?.textContent,
  selectWrapHeight: document.querySelector(".eui-select-wrap").getBoundingClientRect().height,
  scrollWidth: document.documentElement.scrollWidth
}));
console.log("ADMIN ROSTER", roster);
await p1.evaluate(() => window.scrollTo(0, 470));
await sleep(300);
await p1.screenshot({ path: shots + "after-admin-roster-live.png" });

const stamp = "æ˜Ÿå›¾ QA " + new Date().toISOString().slice(11, 19);
const msg = "æ¥è‡ªæ˜Ÿè¯­å°çš„ä¸€æ¡å®žæ—¶é—®å€™ âœ¦ " + stamp + "ã€‚æ„¿ä½ ä»Šå¤©çš„çµæ„Ÿåƒæ˜Ÿæ˜Ÿä¸€æ ·äº®ã€‚";
await p1.evaluate(() => {
  const btn = [...document.querySelectorAll(".eui-star-user")].find(x => x.innerText.includes("demo"));
  btn.click();
});
const selected = await p1.evaluate(() => ({ target: document.querySelector("#starTarget").value, pressed: [...document.querySelectorAll(".eui-star-user")].filter(x => x.getAttribute("aria-pressed") === "true").map(x => x.innerText.split("\n")[0]) }));
console.log("SELECTED", selected);
await p1.evaluate((msg) => {
  const ta = document.querySelector("#starMessage");
  ta.value = msg;
  ta.dispatchEvent(new Event("input", { bubbles: true }));
}, msg);
console.log("COMPOSER COUNT", await p1.evaluate(() => ({ len: document.querySelector("#starMessage").value.length, shown: document.querySelector("#starMessageCount").textContent })));
await p1.evaluate(() => document.querySelector("#starSendBtn").click());
await p1.waitForFunction(() => ["success", "error"].some(x => document.querySelector("#starSendFeedback")?.classList.contains("is-" + x)), undefined, { timeout: 15000 });
const sendState = await p1.evaluate(() => ({
  feedback: document.querySelector("#starSendFeedback")?.textContent,
  feedbackClass: document.querySelector("#starSendFeedback")?.className,
  cleared: document.querySelector("#starMessage").value === "",
  count: document.querySelector("#starMessageCount").textContent,
  toasts: [...document.querySelectorAll(".eui-toast")].map(x => x.innerText.replace(/\n/g, " | ")),
  btnText: document.querySelector("#starSendBtn").innerText
}));
console.log("SEND RESULT", sendState);
await sleep(300);
await p1.screenshot({ path: shots + "after-admin-sent.png" });

await p2.waitForFunction((needle) => [...document.querySelectorAll(".eui-toast__text")].some(x => x.textContent.includes(needle)), stamp, { timeout: 20000 });
await sleep(250);
const receive = await p2.evaluate((needle) => ({
  toasts: [...document.querySelectorAll(".eui-toast")].map(x => ({ cls: x.className, text: x.innerText.replace(/\n/g, " | ") })),
  match: [...document.querySelectorAll(".eui-toast__text")].filter(x => x.textContent.includes(needle)).map(x => x.textContent),
  scrollWidth: document.documentElement.scrollWidth, innerWidth
}), stamp);
console.log("DEMO RECEIVE", receive);
await p2.screenshot({ path: shots + "after-demo-received.png" });

// Verify admin toast while still visible, then make sure roster stays live without refresh.
await p1.waitForFunction(() => [...document.querySelectorAll(".eui-toast__text")].some(x => x.textContent.includes("æ¶ˆæ¯å·²é€è¾¾")), undefined, { timeout: 5000 }).catch(() => {});
console.log("ADMIN TOASTS", await p1.evaluate(() => [...document.querySelectorAll(".eui-toast")].map(x => x.innerText.replace(/\n/g, " | "))));
await p2.close();
await p1.waitForFunction(() => document.querySelectorAll(".eui-star-user").length === 1, undefined, { timeout: 10000 });
console.log("AFTER DEMO CLOSE", await p1.evaluate(() => ({ users: [...document.querySelectorAll(".eui-star-user")].map(x => x.innerText.split("\n")[0]), updated: document.querySelector("#starRosterUpdated")?.textContent })));
console.log("PAGES", (await task.tabs()).map(x => [x.label, x.title, x.url]));
console.log("STAMP", stamp);

