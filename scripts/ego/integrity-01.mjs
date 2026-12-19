const task = await createTaskSpace("eidolon integrity QA");
const page = task.page("p1");
const BASE = "http://127.0.0.1:5092";
const TERM_STANDARD = "0cb40ceaed034dae9338ec5f15ef59e2";
const TERM_CROSS = "3f6731294e8d4a7d81cc7b2103f04d46";
await page.cdp("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
await page.cdp("Network.setCacheDisabled", { cacheDisabled: true });

// 1) landing + start modal risk notice
await page.goto(BASE + "/Auth/Login?demo=demo&returnUrl=/Mbti");
await page.waitForFunction(() => !!document.querySelector("#landingStatus .e-status-card"), undefined, { timeout: 20000 });
await page.waitForTimeout(1600);
console.log("LANDING_STATUS", await page.evaluate(() => ({
  status: document.querySelector("#landingStatus")?.innerText.replace(/\s+/g, " ").slice(0, 420),
  riskPill: !!document.querySelector(".e-status-pill--rose"),
  overflow: document.documentElement.scrollWidth === document.documentElement.clientWidth,
})));
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/int-landing-status.png" });
await page.click('[data-mode-card="standard"] [data-start-mode]');
await page.waitForSelector("#startModal.is-open");
await page.waitForTimeout(700);
console.log("START_MODAL", JSON.stringify(await page.evaluate(() => {
  const note = document.querySelector(".e-risk-note");
  return {
    riskText: note?.innerText.replace(/\s+/g, " "),
    noteDisplay: note ? getComputedStyle(note).display : null,
    confirmVisible: (() => { const r = document.querySelector("#startConfirm").getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; })(),
    modalScroll: (() => { const p = document.querySelector(".e-modal__panel"); return p ? [p.scrollHeight, p.clientHeight] : null; })(),
    overflow: document.documentElement.scrollWidth === document.documentElement.clientWidth,
  };
}), null, 2));
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/int-start-modal.png" });
await page.evaluate(() => { const b = document.querySelector("[data-close-modal]"); if (b) b.click(); });
await page.waitForTimeout(500);

// 2) terminated page (desktop)
await page.goto(BASE + "/Mbti/Terminated/" + TERM_STANDARD);
await page.waitForSelector(".mbti-terminated-page", { timeout: 20000 });
await page.waitForTimeout(1800);
console.log("TERMINATED_DESKTOP", JSON.stringify(await page.evaluate(() => ({
  path: location.pathname,
  title: document.title,
  h1: document.querySelector(".term-title")?.innerText.replace(/\s+/g, " "),
  reasonTitle: document.querySelector(".term-card--reason .term-card__title")?.innerText,
  tags: [...document.querySelectorAll(".term-tag")].map(e => e.innerText.trim()),
  consequences: [...document.querySelectorAll(".term-due-list li strong")].map(e => e.innerText),
  quota: document.querySelector(".term-quota")?.innerText.replace(/\s+/g, " "),
  mailto: document.querySelector(".term-callout--amber a")?.getAttribute("href"),
  hasRule: !!document.querySelector(".term-rule"),
  overflow: document.documentElement.scrollWidth === document.documentElement.clientWidth,
  fx: !!window.__eidolonFXLoaded,
})), null, 2));
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/int-terminated-desktop.png" });

// route redirects: /Mbti/Test/{terminated} should land on terminated page
await page.goto(BASE + "/Mbti/Test/" + TERM_CROSS);
await page.waitForSelector(".mbti-terminated-page", { timeout: 20000 });
await page.waitForTimeout(1300);
console.log("TEST_REDIRECT", await page.evaluate(() => ({ path: location.pathname, h1: document.querySelector(".term-title")?.innerText.replace(/\s+/g, " "), tags: [...document.querySelectorAll(".term-tag")].map(e => e.innerText.trim()) })));

// 3) Me history
await page.goto(BASE + "/Mbti/Me");
await page.waitForFunction(() => { const c = document.querySelector("#meContent"); return c && !c.hidden; }, undefined, { timeout: 15000 });
await page.waitForTimeout(1800);
console.log("ME_HISTORY", JSON.stringify(await page.evaluate(() => ({
  terminatedRows: document.querySelectorAll(".e-history-row--terminated").length,
  doneRows: document.querySelectorAll(".e-history-row:not(.e-history-row--terminated)").length,
  head: document.querySelector("#meHistory .e-me-card__head")?.innerText.replace(/\s+/g, " "),
  firstTerm: document.querySelector(".e-history-row--terminated")?.innerText.replace(/\s+/g, " ").slice(0, 160),
})), null, 2));
await page.evaluate(() => { const el = document.querySelector("#meHistory"); if (el) window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 100); });
await page.waitForTimeout(700);
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/int-me-history.png" });

// 4) admin: overview, terminated filter, drawer
await page.goto(BASE + "/Auth/Login?demo=admin&returnUrl=/Admin/Mbti");
await page.waitForFunction(() => location.pathname === "/Admin/Mbti" && document.querySelectorAll(".mbta-kpi").length >= 8, undefined, { timeout: 25000 });
await page.waitForTimeout(1700);
console.log("ADMIN_KPI", await page.evaluate(() => ({ totalSub: document.querySelector(".mbta-kpi .mbta-kpi-sub")?.innerText, overflow: document.documentElement.scrollWidth === document.documentElement.clientWidth })));
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/int-admin-overview.png" });
await page.click('[data-mbta-tab="sessions"]');
await page.waitForTimeout(900);
await page.evaluate(() => {
  const sel = document.querySelector("#mbtaSessionsStatus");
  sel.value = "terminated";
  sel.dispatchEvent(new Event("change", { bubbles: true }));
});
await page.waitForTimeout(1500);
console.log("ADMIN_FILTER", await page.evaluate(() => ({
  rows: [...document.querySelectorAll(".mbta-row")].map(r => r.innerText.replace(/\s+/g, " ").slice(0, 120)),
  statusOptions: [...document.querySelectorAll("#mbtaSessionsStatus option")].map(o => o.innerText),
})));
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/int-admin-terminated-list.png" });
await page.evaluate(() => { const b = document.querySelector("[data-mbta-open-session]"); if (b) b.click(); });
await page.waitForFunction(() => { const d = document.querySelector("#mbtaDrawerInner"); return d && d.innerText.includes("ASSESSMENT RECORD"); }, undefined, { timeout: 15000 });
await page.waitForTimeout(1500);
console.log("ADMIN_DRAWER", JSON.stringify(await page.evaluate(() => ({
  status: document.querySelector("#mbtaDrawerInner .mbta-drawer-name-row")?.innerText.replace(/\s+/g, " "),
  termCard: !!document.querySelector(".mbta-termination-card"),
  termTitle: document.querySelector(".mbta-termination-card h4")?.innerText,
  terms: document.querySelector(".mbta-termination-card")?.innerText.replace(/\s+/g, " ").slice(0, 320),
  evidenceSummary: document.querySelector(".mbta-term-evidence summary")?.innerText.replace(/\s+/g, " "),
  sections: [...document.querySelectorAll("#mbtaDrawerInner .mbta-sec-title")].map(e => e.innerText),
  hasReportLink: !!document.querySelector('#mbtaDrawerInner a[href*="/Mbti/Terminated/"]'),
})), null, 2));
await page.evaluate(() => { const d = document.querySelector(".mbta-term-evidence"); if (d) d.open = true; });
await page.waitForTimeout(500);
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/int-admin-drawer.png" });

// 5) mobile terminated page
await page.cdp("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
await page.goto(BASE + "/Mbti/Terminated/" + TERM_STANDARD);
await page.waitForSelector(".mbti-terminated-page", { timeout: 20000 });
await page.waitForTimeout(1800);
console.log("TERMINATED_MOBILE", await page.evaluate(() => ({
  overflow: { sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth },
  h1Size: getComputedStyle(document.querySelector(".term-title")).fontSize,
  cards: document.querySelectorAll(".term-card").length,
  buttons: [...document.querySelectorAll(".term-btn")].map(b => Math.round(b.getBoundingClientRect().height)),
})));
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/int-terminated-mobile.png" });
await page.evaluate(() => window.scrollTo(0, document.querySelector(".term-rule").getBoundingClientRect().top + window.scrollY - 20));
await page.waitForTimeout(800);
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/int-terminated-mobile-rule.png" });
