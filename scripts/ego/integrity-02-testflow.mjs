const fs = await import("node:fs/promises");
const core = JSON.parse(await fs.readFile("C:/Users/CSH/Desktop/1/Data/mbti-core-bank.json", "utf8"));
const meta = {};
for (const it of core.mbti) meta[it.text.trim()] = { kind: "mbti", dir: it.direction };
for (const it of core.attention) meta[it.text.trim()] = { kind: "attention", expected: it.expected };
const task = await useTaskSpace("eidolon integrity QA");
const page = task.page("p1");
const BASE = "http://127.0.0.1:5092";
await page.cdp("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
await page.cdp("Network.setCacheDisabled", { cacheDisabled: true });
await page.goto(BASE + "/Auth/Login?demo=demo&returnUrl=/Mbti");
await page.waitForFunction(() => !!document.querySelector("#landingStatus .e-status-card"), undefined, { timeout: 20000 });
await page.waitForTimeout(1400);
await page.click('[data-mode-card="standard"] [data-start-mode]');
await page.waitForSelector("#startModal.is-open");
await page.waitForTimeout(450);
await page.click("label.e-consent");
await page.waitForFunction(() => !document.querySelector("#startConfirm").disabled, undefined, { timeout: 3000 });
await page.click("#startConfirm");
await page.waitForFunction(() => location.pathname.startsWith("/Mbti/Test/"), undefined, { timeout: 20000 });
await page.waitForFunction(() => { const t = document.querySelector("#testQuestionText"); return t && t.innerText.length > 5 && document.querySelectorAll(".test-option").length === 5; }, undefined, { timeout: 20000 });
await page.waitForTimeout(1600);
console.log("TEST_NOTE", JSON.stringify(await page.evaluate(() => {
  const n = document.querySelector(".test-integrity-note");
  const r = n ? n.getBoundingClientRect() : null;
  return { text: n?.innerText.replace(/\s+/g, " "), display: n ? getComputedStyle(n).display : null, rect: r ? [Math.round(r.top), Math.round(r.bottom)] : null, viewportH: innerHeight, overflow: document.documentElement.scrollWidth === document.documentElement.clientWidth };
}), null, 2));
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/int-test-note.png" });

let mbtiCount = 0;
let path = await page.evaluate(() => location.pathname);
for (let i = 0; i < 14 && path.startsWith("/Mbti/Test/"); i++) {
  const q = await page.evaluate(() => ({ text: (document.querySelector("#testQuestionText")?.innerText || "").trim(), idx: document.querySelector("#testQIndex")?.innerText || "" }));
  const m = meta[q.text];
  let v = 4;
  if (m && m.kind === "attention") v = m.expected;
  else if (m && m.kind === "mbti") { const d = mbtiCount % 2 === 0 ? 2 : -2; v = 3 + d * m.dir; mbtiCount++; }
  await page.waitForTimeout(880);
  await page.keyboard.press(String(v));
  await page.waitForFunction((prev) => location.pathname.startsWith("/Mbti/Terminated/") || (document.querySelector("#testQIndex")?.innerText && document.querySelector("#testQIndex")?.innerText !== prev && !document.querySelector("#testCard")?.classList.contains("is-loading")), q.idx, { timeout: 15000 });
  await page.waitForTimeout(260);
  path = await page.evaluate(() => location.pathname);
  console.log("STEP", i + 1, "value", v, "mbtiCount", mbtiCount, "path", path);
}
await page.waitForFunction(() => location.pathname.startsWith("/Mbti/Terminated/"), undefined, { timeout: 15000 });
await page.waitForSelector(".mbti-terminated-page", { timeout: 15000 });
await page.waitForTimeout(1900);
const termUrl = await page.evaluate(() => location.href);
console.log("TERMINATED_OWNER", JSON.stringify(await page.evaluate(() => ({
  url: location.pathname,
  adminBanner: !!document.querySelector(".term-admin-banner"),
  h1: document.querySelector(".term-title")?.innerText.replace(/\s+/g, " "),
  reasonTitle: document.querySelector(".term-card--reason .term-card__title")?.innerText,
  tags: [...document.querySelectorAll(".term-tag")].map(e => e.innerText.replace(/\s+/g, " ")),
  quota: document.querySelector(".term-quota")?.innerText.replace(/\s+/g, " "),
  buttons: [...document.querySelectorAll(".term-btn")].map(e => e.innerText.replace(/\s+/g, " ")),
  overflow: document.documentElement.scrollWidth === document.documentElement.clientWidth,
})), null, 2));
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/int-terminated-owner.png" });

// mobile owner page
await page.cdp("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
await page.goto(termUrl);
await page.waitForSelector(".mbti-terminated-page", { timeout: 15000 });
await page.waitForTimeout(1700);
console.log("TERMINATED_OWNER_MOBILE", await page.evaluate(() => ({ overflow: document.documentElement.scrollWidth === document.documentElement.clientWidth, h1: document.querySelector(".term-title")?.innerText.replace(/\s+/g, " "), h1Height: Math.round(document.querySelector(".term-title")?.getBoundingClientRect().height || 0), adminBanner: !!document.querySelector(".term-admin-banner") })));
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/int-terminated-owner-mobile.png" });

// mobile start modal risk notice
await page.goto(BASE + "/Mbti");
await page.waitForFunction(() => !!document.querySelector("#landingStatus .e-status-card"), undefined, { timeout: 20000 });
await page.waitForTimeout(1400);
await page.click('[data-mode-card="standard"] [data-start-mode]');
await page.waitForSelector("#startModal.is-open");
await page.waitForTimeout(600);
console.log("START_MODAL_MOBILE", JSON.stringify(await page.evaluate(() => {
  const p = document.querySelector(".e-modal__panel");
  const b = document.querySelector("#startConfirm").getBoundingClientRect();
  const n = document.querySelector(".e-risk-note").getBoundingClientRect();
  return { panel: p ? { sh: p.scrollHeight, ch: p.clientHeight, overflowY: getComputedStyle(p).overflowY, top: Math.round(p.getBoundingClientRect().top), bottom: Math.round(p.getBoundingClientRect().bottom) } : null, riskRect: [Math.round(n.top), Math.round(n.bottom)], confirmRect: [Math.round(b.top), Math.round(b.bottom)], vh: innerHeight, overflow: document.documentElement.scrollWidth === document.documentElement.clientWidth };
}), null, 2));
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/int-start-modal-mobile.png" });
