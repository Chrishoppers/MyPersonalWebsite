const task = await useTaskSpace("site-upgrade-qa-20261226");
const page = task.page("p1");
await page.cdp("Emulation.setDeviceMetricsOverride", { width: 888, height: 760, deviceScaleFactor: 1, mobile: false });
const qa = { username: "admin", password: "admin123456" };
await page.goto("http://127.0.0.1:5091/Auth/Login");
if (new URL(await page.url()).pathname.toLowerCase().includes("/auth/login")) {
  await page.fill("input[name=username]", qa.username);
  await page.fill("input[name=password]", qa.password);
  console.log("login form", await page.evaluate(() => ({ user: document.querySelector('[name=username]').value, pwdLen: document.querySelector('[name=password]').value.length })));
  await page.evaluate(() => document.querySelector("#loginBtn").click());
  await new Promise(r => setTimeout(r, 1800));
  console.log("after login click", await page.url(), await page.title());
}
console.log("login result", await page.url(), await page.title());
await page.cdp("Emulation.setDeviceMetricsOverride", { width: 1440, height: 1100, deviceScaleFactor: 1, mobile: false });
await page.goto("http://127.0.0.1:5091/Admin/Dashboard");
await page.waitForSelector(".eui-star-admin");
await page.waitForFunction(() => document.querySelector("#starRosterUpdated")?.textContent.includes("已同步"), undefined, { timeout: 15000 });
console.log("ADMIN", await page.evaluate(() => ({
  title: document.title,
  path: location.pathname,
  innerWidth,
  scrollWidth: document.documentElement.scrollWidth,
  height: document.documentElement.scrollHeight,
  users: [...document.querySelectorAll('.eui-star-user')].map(b => b.innerText.replace(/\n/g, ' | ')),
  targetOptions: [...document.querySelectorAll('#starTarget option')].map(o => o.textContent),
  updated: document.querySelector('#starRosterUpdated')?.textContent,
  onlineCount: document.querySelector('#starOnlineCount')?.textContent,
  metricRects: [...document.querySelectorAll('.eui-admin-metric')].map(x => { const r = x.getBoundingClientRect(); return [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)] }),
  heroRect: document.querySelector('.eui-admin-hero').getBoundingClientRect().toJSON(),
  overflowers: [...document.querySelectorAll('.eui-star-admin *')].filter(x => x.scrollWidth > x.clientWidth + 2 && getComputedStyle(x).overflowX === 'visible').slice(0, 8).map(x => x.className)
})));
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/.audit/shots/after-admin-desktop.png" });
await page.evaluate(() => window.scrollTo(0, 800));
await new Promise(r => setTimeout(r, 300));
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/.audit/shots/after-admin-ops.png" });
console.log(await page.evaluate(() => ({ scrollY, visibility: document.visibilityState })));
