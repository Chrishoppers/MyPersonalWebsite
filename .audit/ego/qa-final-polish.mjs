const task = await useTaskSpace("site-upgrade-qa-20261226");
const p = task.page("p1");
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const base = "http://127.0.0.1:5091";
const setView = (width, height) => p.cdp("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: width < 600 });
const scrollInstant = (top) => p.evaluate((y) => window.scrollTo({ top: y, left: 0, behavior: "instant" }), top);

// 1) Game arcade desktop: Star Echo card is in the second position and is fully styled.
await setView(1440, 1000);
await p.goto(base + "/Game");
await sleep(850);
const gameDesktop = await p.evaluate(() => {
  const tiles = [...document.querySelectorAll(".eui-game-tile")];
  const star = document.querySelector('.eui-game-tile[href="/StarEcho"]');
  const r = star.getBoundingClientRect();
  return { tiles: tiles.length, order: tiles.map(t => t.querySelector("h3")?.textContent.trim()), starRect: [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)], h3: star.querySelector("h3")?.textContent.trim(), desc: star.querySelector("p")?.textContent.trim(), icon: star.querySelector("i")?.className, status: star.querySelector(".eui-game-tile__status")?.textContent.trim(), sw: document.documentElement.scrollWidth, iw: innerWidth, opacity: getComputedStyle(star).opacity };
});
console.log("game desktop", gameDesktop);
if (gameDesktop.tiles !== 14 || gameDesktop.h3 !== "星轨回响" || gameDesktop.order[1] !== "星轨回响") throw new Error("arcade entry invalid");
await scrollInstant(gameDesktop.starRect[1] + 30 - 200);
await sleep(650);
await p.screenshot({ path: "C:/Users/CSH/Desktop/1/.audit/shots/final-game-starecho-desktop.png" });

// 2) Game arcade mobile: tile fits and keeps its text/icon.
await setView(390, 844);
await p.goto(base + "/Game");
await sleep(750);
const gameMobile = await p.evaluate(() => {
  const star = document.querySelector('.eui-game-tile[href="/StarEcho"]');
  const r = star.getBoundingClientRect();
  return { rect: [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)], opacity: getComputedStyle(star).opacity, sw: document.documentElement.scrollWidth, iw: innerWidth, outside: [...star.querySelectorAll("*")].filter(x => { const q = x.getBoundingClientRect(); return q.width > 0 && (q.left < r.left - 1 || q.right > r.right + 1); }).map(x => String(x.className)).slice(0, 5) };
});
console.log("game mobile", gameMobile);
if (gameMobile.sw !== 390 || gameMobile.opacity !== "1") throw new Error("game mobile invalid");
await scrollInstant(gameMobile.rect[1] + 140);
await sleep(500);
await p.screenshot({ path: "C:/Users/CSH/Desktop/1/.audit/shots/final-game-starecho-mobile.png" });

// 3) Home note full card on mobile, with all controls visible and within the card.
await p.goto(base + "/");
await sleep(800);
const noteBox = await p.evaluate(() => { const c = document.getElementById("noteCard"); window.scrollTo({ top: c.getBoundingClientRect().top + scrollY - 76, behavior: "instant" }); return null; });
await sleep(1000);
const mobileCard = await p.evaluate(() => {
  const ids = ["noteCard", "noteTitle", "noteBody", "noteAction", "noteCopy", "noteDateLine", "noteReset"];
  const boxes = {};
  for (const id of ids) { const el = document.getElementById(id); const r = el.getBoundingClientRect(); boxes[id] = [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)]; }
  return { boxes, opacity: getComputedStyle(document.getElementById("noteCard")).opacity, sw: document.documentElement.scrollWidth, iw: innerWidth };
});
console.log("note mobile full card", mobileCard);
const c = mobileCard.boxes.noteCard;
for (const id of ["noteTitle", "noteBody", "noteAction", "noteCopy", "noteDateLine"]) {
  const b = mobileCard.boxes[id];
  if (b[0] < c[0] - 1 || b[2] > c[2] + 1 || b[3] > c[3] + 1) throw new Error("note control clipped: " + id + " " + JSON.stringify(b));
}
if (mobileCard.sw !== 390) throw new Error("note mobile overflow");
await p.screenshot({ path: "C:/Users/CSH/Desktop/1/.audit/shots/final-note-mobile-card.png" });
await p.evaluate(() => document.querySelector("[data-note-next]").click());
await p.waitForFunction(() => !document.getElementById("noteCard").classList.contains("is-flipping"), undefined, { timeout: 5000 });
await sleep(250);
console.log("note mobile after next", await p.evaluate(() => { const r = document.getElementById("noteReset").getBoundingClientRect(); const b = document.getElementById("noteCopy").getBoundingClientRect(); return { title: document.getElementById("noteTitle").textContent.trim(), resetHidden: document.getElementById("noteReset").hidden, resetRect: [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)], copyRect: [Math.round(b.left), Math.round(b.top), Math.round(b.right), Math.round(b.bottom)], opacity: getComputedStyle(document.getElementById("noteCard")).opacity }; }));
await p.evaluate(() => window.scrollBy({ top: -145, left: 0, behavior: "instant" }));
await sleep(300);
await p.screenshot({ path: "C:/Users/CSH/Desktop/1/.audit/shots/final-note-mobile-next-card.png" });
await p.evaluate(() => document.getElementById("noteReset").click());
await sleep(500);

// 4) Tablet widths: verify both new blocks fit without horizontal overflow.
for (const [w, h] of [[768, 1024], [1024, 900], [360, 800]]) {
  await setView(w, h);
  await p.goto(base + "/");
  await sleep(750);
  const home = await p.evaluate(() => { const c = document.getElementById("noteCard").getBoundingClientRect(); const s = document.getElementById("starNote"); return { sw: document.documentElement.scrollWidth, iw: innerWidth, card: [Math.round(c.left), Math.round(c.width), Math.round(c.right)], section: Math.round(s.getBoundingClientRect().width) }; });
  await p.goto(base + "/StarEcho");
  await sleep(750);
  const echo = await p.evaluate(() => { const b = document.getElementById("seBoard").getBoundingClientRect(); const core = document.querySelector(".se-core").getBoundingClientRect(); window.scrollTo(10000, 0); const maxScrollX = window.scrollX; window.scrollTo(0, 0); const offenders = [...document.querySelectorAll("a,button,input,select,textarea,h1,h2,h3,p,article,form")].filter(x => { const q = x.getBoundingClientRect(); return q.width > 0 && (q.right > innerWidth + 1 || q.left < -1) && getComputedStyle(x).visibility !== "hidden"; }).map(x => x.tagName + "." + String(x.className).slice(0, 45)); return { sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, iw: innerWidth, maxScrollX, offenders: offenders.slice(0, 8), board: [Math.round(b.left), Math.round(b.width), Math.round(b.right)], core: [Math.round(core.left), Math.round(core.top), Math.round(core.width)] }; });
  console.log("responsive", w, "home", home, "echo", echo);
  if (home.sw > home.iw || home.card[2] > home.iw || echo.maxScrollX !== 0 || echo.offenders.length || echo.core[2] < 1) throw new Error("horizontal overflow at " + w);
  if (w === 768) {
    await p.evaluate(() => document.querySelector('.se-demo')?.scrollIntoView({ block: "start", behavior: "instant" }));
    await scrollInstant(0);
    await sleep(400);
    await p.screenshot({ path: "C:/Users/CSH/Desktop/1/.audit/shots/final-starecho-tablet.png" });
  }
}

// 5) Real pointer test for Star Echo's copy button + reset of QA gameplay storage.
await setView(1440, 1000);
await p.goto(base + "/StarEcho");
await sleep(750);
console.log("echo storage", await p.evaluate(() => Object.fromEntries(Object.entries(localStorage).filter(([k]) => /echo/i.test(k)))));
const shareVisible = await p.evaluate(() => { const b = document.getElementById("seShare"); const r = document.getElementById("seResult"); return !b.hidden && !r.hidden && b.getClientRects().length > 0; });
console.log("share visible from stored completed daily", shareVisible, await p.evaluate(() => ({ btnHidden: document.getElementById("seShare").hidden, resultHidden: document.getElementById("seResult").hidden })));
if (shareVisible) {
  await p.evaluate(() => { window.__echoCopied = ""; try { Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async (t) => { window.__echoCopied = t; } } }); } catch(e) { window.__echoCopyErr = e.message; } });
  await p.click("#seShare");
  await sleep(250);
  console.log("echo copy result", await p.evaluate(() => ({ len: window.__echoCopied.length, hasTitle: window.__echoCopied.includes("十二段星轨"), feedback: document.getElementById("seShare").innerText.trim(), err: window.__echoCopyErr || null, text: window.__echoCopied.slice(0, 180) })));
  if (!(await p.evaluate(() => window.__echoCopied.includes("十二段星轨")))) throw new Error("echo share text missing");
}
// Clear only the QA browser's gameplay persistence, leaving the app and other storage untouched.
await p.evaluate(() => { for (const k of Object.keys(localStorage)) if (/echo|star.?note/i.test(k)) localStorage.removeItem(k); });
await p.goto(base + "/StarEcho");
await sleep(650);
console.log("echo fresh after QA cleanup", await p.evaluate(() => ({ status: document.getElementById("seStatus")?.textContent.trim(), start: document.getElementById("seStartText")?.textContent.trim(), shareHidden: document.getElementById("seShare")?.hidden, boardTiles: document.querySelectorAll(".se-pad").length, storage: Object.keys(localStorage).filter(k => /echo/i.test(k)) })));
console.log("FINAL_POLISH_OK");
