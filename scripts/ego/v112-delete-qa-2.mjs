let task;
try { task = await useTaskSpace("eidolon delete semantics qa"); } catch (e) { task = await createTaskSpace("eidolon delete semantics qa 2"); }
const page = task.page("p1");
const sleep = (ms) => page.waitForTimeout(ms);
const PID = "d311ea90dfea484d9746a066df457d8a";
await page.cdp("Network.setCacheDisabled", { cacheDisabled: true });
await page.cdp("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
try { await page.goto("http://127.0.0.1:5088/Auth/Login"); } catch (e) { console.log("GOTO_WARN_LOGIN", e.message); }
await sleep(900);
await page.fill('input[name="username"]', 'tester');
await page.fill('input[name="password"]', 'demo123456');
await page.click('#loginBtn');
await sleep(1800);
console.log("AFTER_LOGIN", JSON.stringify(await page.evaluate(() => ({ url: location.pathname + location.search, title: document.title, userNav: (document.querySelector(".nav-user, .nav-username, .user-name") || {}).textContent?.trim() || null }))));
try { await page.goto("http://127.0.0.1:5088/Mbti"); } catch (e) { console.log("GOTO_WARN_LANDING", e.message); }
await page.waitForFunction(() => !!document.querySelector("#landingStatus .e-status-card"), undefined, { timeout: 20000 });
await sleep(1500);
console.log("TESTER_LANDING", JSON.stringify(await page.evaluate(() => ({
  url: location.href,
  notice: document.querySelector(".e-notice") ? document.querySelector(".e-notice").innerText.replace(/\s+/g, " ").trim() : null,
  user: document.querySelector("[data-username]")?.getAttribute("data-username") || null,
  bodyHasOldTitle: /月海吟游者|奇点辩论家/.test(document.body.innerText)
}))));
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/v112-tester-after-delete-landing.png" });
try { await page.goto("http://127.0.0.1:5088/Mbti/Report/" + PID); } catch (e) { console.log("GOTO_WARN_REPORT", e.message); }
await page.waitForFunction(() => !!document.querySelector("#landingStatus .e-status-card"), undefined, { timeout: 20000 });
await sleep(1500);
console.log("TESTER_REPORT_REDIRECT", JSON.stringify(await page.evaluate(() => ({
  url: location.href,
  notice: document.querySelector(".e-notice") ? document.querySelector(".e-notice").innerText.replace(/\s+/g, " ").trim() : null,
  reportPage: !!document.querySelector("#reportPage")
}))));
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/v112-tester-after-delete-notice.png" });
try { await page.goto("http://127.0.0.1:5088/Mbti/Test/" + PID); } catch (e) { console.log("GOTO_WARN_TEST", e.message); }
await page.waitForFunction(() => !!document.querySelector("#landingStatus .e-status-card"), undefined, { timeout: 20000 });
await sleep(1200);
console.log("TESTER_TEST_REDIRECT", JSON.stringify(await page.evaluate(() => ({ url: location.href, notice: document.querySelector(".e-notice") ? document.querySelector(".e-notice").innerText.replace(/\s+/g, " ").trim() : null, testPage: !!document.querySelector("#testShell") }))));
try { await page.goto("http://127.0.0.1:5088/Mbti/Me"); } catch (e) { console.log("GOTO_WARN_ME", e.message); }
await page.waitForFunction(() => !!document.querySelector("#eidolonMe"), undefined, { timeout: 20000 });
await sleep(2800);
console.log("TESTER_ME", JSON.stringify(await page.evaluate(() => {
  const me = document.querySelector("#eidolonMe");
  const empty = [...document.querySelectorAll("#eidolonMe [class*='empty'], #eidolonMe [class*='e-hist']")].map(e => (e.className || "") + " :: " + e.innerText.replace(/\s+/g, " ").slice(0, 140)).slice(0, 8);
  return {
    bodyText: (me ? me.innerText : document.body.innerText).replace(/\s+/g, " ").slice(0, 700),
    empty: empty,
    hasTitleName: /月海吟游者|奇点辩论家/.test(me ? me.innerText : document.body.innerText),
    reportLinks: [...document.querySelectorAll('a[href*="/Mbti/Report/"]')].length,
    overflow: document.documentElement.scrollWidth === document.documentElement.clientWidth
  };
}), null, 2));
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/v112-tester-after-delete-me.png" });

// Mobile admin: user_deleted row visible
await page.cdp("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
try { await page.goto("http://127.0.0.1:5088/Auth/Login?demo=admin&returnUrl=/Admin/Mbti"); } catch (e) { console.log("GOTO_WARN_ADMIN_MOBILE", e.message); }
await page.waitForFunction(() => location.pathname.toLowerCase().startsWith("/admin/mbti") && !!document.querySelector("#mbtaPanel-overview .mbta-kpi"), undefined, { timeout: 30000 });
await sleep(900);
await page.evaluate(() => document.querySelector('.mbta-tab[data-mbta-tab="sessions"]').click());
await sleep(1500);
await page.evaluate(() => { const s = document.querySelector("#mbtaSessionsStatus"); if (s) { s.value = "user_deleted"; s.dispatchEvent(new Event("change", { bubbles: true })); } });
await sleep(1600);
console.log("ADMIN_MOBILE_DELETED", JSON.stringify(await page.evaluate(() => {
  const panel = document.querySelector("#mbtaPanel-sessions");
  const cards = [...panel.querySelectorAll(".mbta-session-card")];
  const card = document.querySelector(".mbta-session-card");
  return {
    cards: cards.length,
    cardText: card ? card.innerText.replace(/\s+/g, " ").slice(0, 280) : null,
    hasPill: !!(card && card.querySelector(".mbta-user-deleted-pill")),
    width: card ? Math.round(card.getBoundingClientRect().width) : null,
    pageH: document.documentElement.scrollHeight,
    overflow: document.documentElement.scrollWidth === document.documentElement.clientWidth
  };
})));
await page.evaluate(() => { const c = document.querySelector(".mbta-session-card"); c && c.scrollIntoView({ block: "center" }); });
await sleep(500);
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/v112-admin-deleted-mobile.png" });
