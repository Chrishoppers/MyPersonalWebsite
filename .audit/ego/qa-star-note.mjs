const task = await useTaskSpace("site-upgrade-qa-20261226");
const p = task.page("p1");
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const base = "http://127.0.0.1:5091";
const instant = (sel) => p.evaluate((s) => {
  const el = typeof s === "string" ? document.querySelector(s) : null;
  if (!el) return false;
  const top = el.getBoundingClientRect().top + window.scrollY - 26;
  window.scrollTo({ top, left: 0, behavior: "instant" });
  return true;
}, sel);

await p.cdp("Emulation.setDeviceMetricsOverride", { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
await p.goto(base + "/");
await sleep(900);
console.log("home restored", await p.evaluate(() => ({ title: document.title, iw: innerWidth, sw: document.documentElement.scrollWidth, h: document.documentElement.scrollHeight, noteExists: !!document.getElementById("noteCard"), homeHero: document.querySelector(".eui-home-hero-title, .eui-hero h1, h1")?.innerText.slice(0, 80), worlds: document.querySelectorAll(".world-card, .eui-world-card").length })));
await instant("#starNote");
await sleep(1100);
await p.screenshot({ path: "C:/Users/CSH/Desktop/1/.audit/shots/note-desktop-default.png" });
const noteState = () => p.evaluate(() => {
  const card = document.getElementById("noteCard");
  const r = card.getBoundingClientRect();
  return {
    title: document.getElementById("noteTitle").textContent.trim(), no: document.getElementById("noteNo").textContent.trim(),
    element: document.getElementById("noteElement").textContent.trim(), tag: document.getElementById("noteTag").textContent.trim(),
    body: document.getElementById("noteBody").textContent.trim(), action: document.getElementById("noteAction").textContent.trim(),
    dateLine: document.getElementById("noteDateLine").textContent.trim(), resetHidden: document.getElementById("noteReset").hidden,
    tone: card.dataset.tone, opacity: getComputedStyle(card).opacity, cardRect: [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)],
    sw: document.documentElement.scrollWidth, iw: innerWidth, offset: localStorage.getItem(Object.keys(localStorage).find(k => k.includes("starNote")) || "none")
  };
});
const first = await noteState();
console.log("default", first);
if (!first.title || !first.body || first.resetHidden !== true) throw new Error("default note invalid");
if (!(await p.evaluate(() => { const r = document.getElementById("noteCard").getBoundingClientRect(); return r.top >= 0 && r.top < innerHeight - 200 && r.left >= 0 && r.right <= innerWidth; }))) throw new Error("note card not visible in desktop viewport");

await p.evaluate(() => document.querySelector("[data-note-next]").click());
await sleep(650);
const second = await noteState();
console.log("next", second);
if (second.title === first.title || second.no === first.no) throw new Error("next note did not change");
if (second.resetHidden !== false) throw new Error("reset not shown after switching");
if (second.tone === first.tone) console.log("same tone by rotation check", second.tone);
await p.screenshot({ path: "C:/Users/CSH/Desktop/1/.audit/shots/note-desktop-next.png" });

// Copy feedback & text, with a local clipboard mock so headless focus policy cannot hide app behaviour.
await p.evaluate(() => {
  window.__noteCopied = "";
  try { Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async (t) => { window.__noteCopied = t; } } }); }
  catch (e) { window.__noteMockError = e.message; }
  document.getElementById("noteCopy").click();
});
await sleep(250);
console.log("copy", await p.evaluate(() => ({ copied: window.__noteCopied, feedback: document.getElementById("noteCopy").innerText.trim(), mockError: window.__noteMockError || null })));
if (!(await p.evaluate(() => window.__noteCopied.includes(document.getElementById("noteTitle").textContent.trim())))) throw new Error("copy text missing title");

await p.evaluate(() => document.getElementById("noteReset").click());
await sleep(650);
const resetBack = await noteState();
console.log("reset", resetBack);
if (resetBack.title !== first.title || resetBack.resetHidden !== true) throw new Error("reset did not restore today's note");

// Persistence: choose two steps forward, reload, expect the same note and reset available.
await p.evaluate(() => { document.querySelector("[data-note-next]").click(); });
await sleep(500);
await p.evaluate(() => { document.querySelector("[data-note-next]").click(); });
await sleep(500);
const persistedExpected = await noteState();
await p.reload();
await sleep(800);
await instant("#starNote");
await sleep(900);
const restored = await noteState();
console.log("persisted", { expected: persistedExpected.title, afterReload: restored.title, resetHidden: restored.resetHidden });
if (restored.title !== persistedExpected.title || restored.resetHidden !== false) throw new Error("note preference did not persist");
await p.evaluate(() => document.getElementById("noteReset").click());
await sleep(550);

// Mobile view and a screenshot of the two-column -> single-column layout.
await p.cdp("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
await p.goto(base + "/");
await sleep(800);
await instant("#starNote");
await sleep(1000);
console.log("mobile", await p.evaluate(() => {
  const c = document.getElementById("noteCard").getBoundingClientRect();
  const s = document.getElementById("starNote");
  const title = document.getElementById("noteTitle");
  return { sw: document.documentElement.scrollWidth, iw: innerWidth, h: document.documentElement.scrollHeight, card: [Math.round(c.x), Math.round(c.y), Math.round(c.width), Math.round(c.height)], section: Math.round(s.getBoundingClientRect().width), titleSize: getComputedStyle(title).fontSize, titleLine: getComputedStyle(title).lineHeight, cardOpacity: getComputedStyle(document.getElementById("noteCard")).opacity, outside: [...s.querySelectorAll("*")].filter(x => { const r = x.getBoundingClientRect(); return r.width > 0 && (r.right > innerWidth + 2 || r.left < -2); }).slice(0, 8).map(x => String(x.className).slice(0, 60)) };
}));
await p.screenshot({ path: "C:/Users/CSH/Desktop/1/.audit/shots/note-mobile-default.png" });
await p.evaluate(() => document.querySelector("[data-note-next]").click());
await sleep(650);
await p.screenshot({ path: "C:/Users/CSH/Desktop/1/.audit/shots/note-mobile-next.png" });
await p.evaluate(() => document.getElementById("noteReset").click());
await sleep(400);

// Game index now shows the new playable entry.
await p.cdp("Emulation.setDeviceMetricsOverride", { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
await p.goto(base + "/Game");
await sleep(850);
console.log("game index", await p.evaluate(() => {
  const cards = [...document.querySelectorAll(".eui-game-card")];
  const echo = cards.find(c => c.getAttribute("href") === "/StarEcho" || c.querySelector('a[href="/StarEcho"]'));
  const r = echo?.getBoundingClientRect();
  return { title: document.title, cards: cards.length, headings: cards.slice(0, 4).map(c => c.querySelector("h3,h2,.eui-game-card__title")?.textContent.trim()), echo: echo ? { html: echo.outerHTML.slice(0, 300), rect: [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)] } : null, links: cards.map(c => c.querySelector("a")?.getAttribute("href") || c.getAttribute("href")), sw: document.documentElement.scrollWidth, iw: innerWidth, cardsVisible: cards.filter(c => getComputedStyle(c).opacity !== "0").length };
}));
await p.evaluate(() => document.querySelector('a[href="/StarEcho"]').scrollIntoView({ block: "center", behavior: "instant" }));
await sleep(500);
await p.screenshot({ path: "C:/Users/CSH/Desktop/1/.audit/shots/game-with-starecho.png" });

console.log("NOTE_QA_OK");
