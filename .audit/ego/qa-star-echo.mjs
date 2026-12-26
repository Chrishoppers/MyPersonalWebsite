const task = await useTaskSpace("site-upgrade-qa-20261226");
const p = task.page("p1");
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const base = "http://127.0.0.1:5091";
await p.cdp("Emulation.setDeviceMetricsOverride", { width: 1440, height: 1100, deviceScaleFactor: 1, mobile: false });
await p.goto(base + "/StarEcho");
await sleep(900);
await p.screenshot({ path: "C:/Users/CSH/Desktop/1/.audit/shots/echo-desktop-top.png" });
console.log("initial", await p.evaluate(() => ({
  title: document.title, path: location.pathname, statusText: document.querySelector("#seStatus")?.textContent,
  start: document.querySelector("#seStart")?.innerText, pads: document.querySelectorAll(".se-pad").length,
  board: Math.round(document.querySelector("#seBoard").getBoundingClientRect().width),
  sw: document.documentElement.scrollWidth, iw: innerWidth, h: document.documentElement.scrollHeight,
  gameBg: getComputedStyle(document.querySelector(".se-game")).backgroundImage.slice(0, 120),
  errors: document.body.innerText.includes("Exception"),
  outside: [...document.querySelectorAll(".se-page *")].filter(x => { const r = x.getBoundingClientRect(); return r.width > 0 && (r.right > innerWidth + 2 || r.left < -2); }).slice(0, 6).map(x => String(x.className).slice(0, 50))
})));
await p.evaluate(() => window.scrollTo(0, Math.max(0, document.getElementById("starEchoGame").offsetTop - 80)));
await sleep(400);
await p.screenshot({ path: "C:/Users/CSH/Desktop/1/.audit/shots/echo-desktop-start.png" });

// Observe illumination order directly from the DOM (the game state stays private in its closure).
await p.evaluate(() => {
  window.__echoLog = [];
  window.__captureEcho = false;
  if (window.__echoObs) window.__echoObs.disconnect();
  window.__echoObs = new MutationObserver((muts) => {
    if (!window.__captureEcho) return;
    for (const m of muts) {
      if (m.type === "attributes" && m.target.classList.contains("se-pad") && m.target.classList.contains("is-lit") && !(m.oldValue || "").includes("is-lit")) {
        window.__echoLog.push(Number(m.target.dataset.pad));
      }
    }
  });
  window.__echoObs.observe(document.getElementById("seBoard"), { subtree: true, attributes: true, attributeFilter: ["class"], attributeOldValue: true });
  window.__captureEcho = true;
});
await p.evaluate(() => document.getElementById("seStart").click());
await p.waitForFunction(() => document.querySelector("#seStatus").textContent.includes("轮到你了"), undefined, { timeout: 8000 });

async function snapshot(label) {
  return await p.evaluate((label) => ({
    label, status: document.querySelector("#seStatus").textContent, round: document.querySelector("#seRound").textContent,
    foot: document.querySelector("#seRoundFoot").textContent, score: document.querySelector("#seScore").textContent,
    best: document.querySelector("#seBest").textContent, bestFoot: document.querySelector("#seBestFoot").textContent,
    shield: document.querySelector("#seShield").textContent, core: document.querySelector("#seCoreNote").textContent,
    resultHidden: document.querySelector("#seResult").hidden, log: window.__echoLog.slice()
  }), label);
}

let seq = await p.evaluate(() => window.__echoLog.slice());
console.log("round 1", await snapshot("round1"));
if (seq.length !== 1) throw new Error("expected 1-step sequence, got " + JSON.stringify(seq));
await sleep(350);
await p.screenshot({ path: "C:/Users/CSH/Desktop/1/.audit/shots/echo-desktop-round1.png" });

async function answer(sequence) {
  await p.evaluate(() => { window.__captureEcho = false; });
  await p.evaluate((s) => { for (const i of s) document.querySelector('.se-pad[data-pad="' + i + '"]').click(); }, sequence);
}

await answer(seq);
await sleep(140);
console.log("after correct", await p.evaluate(() => ({ status: document.querySelector("#seStatus").textContent, score: document.querySelector("#seScore").textContent })));
await p.evaluate(() => { window.__echoLog = []; window.__captureEcho = true; });

// Round 2 & 3: demonstrate that the sequence grows and the score/best update.
for (let round = 2; round <= 3; round++) {
  await p.waitForFunction(() => document.querySelector("#seStatus").textContent.includes("轮到你了"), undefined, { timeout: 10000 });
  seq = await p.evaluate(() => window.__echoLog.slice());
  console.log("round " + round, await snapshot("round" + round));
  if (seq.length !== round) throw new Error("expected length " + round + ", got " + JSON.stringify(seq));
  await answer(seq);
  await sleep(140);
  await p.evaluate(() => { window.__echoLog = []; window.__captureEcho = true; });
}

// A deliberate mistake should consume a shield, replay the SAME sequence, and not end the run.
await p.waitForFunction(() => document.querySelector("#seStatus").textContent.includes("轮到你了"), undefined, { timeout: 10000 });
const seqBeforeMiss = await p.evaluate(() => window.__echoLog.slice());
// We already accepted the 3-step round, so the next ready state is the 4-step round.
if (seqBeforeMiss.length !== 4) throw new Error("expected 4 pads before deliberate miss, got " + JSON.stringify(seqBeforeMiss));
await p.evaluate(() => { window.__captureEcho = false; });
await p.evaluate((s) => { document.querySelector('.se-pad[data-pad="' + ((s[0] + 1) % 4) + '"]').click(); }, seqBeforeMiss);
await sleep(180);
console.log("after miss", await snapshot("after-miss"));
const missState = await p.evaluate(() => ({ shield: document.querySelector("#seShield").textContent, dot: document.querySelector("#seStatusDot").className, board: document.getElementById("seBoard").className }));
if (!missState.shield.includes("✦ ✦") || missState.shield.includes("✦ ✦ ✦")) throw new Error("shield was not consumed: " + missState.shield);
await p.evaluate(() => { window.__echoLog = []; window.__captureEcho = true; });
await p.waitForFunction(() => document.querySelector("#seStatus").textContent.includes("轮到你了"), undefined, { timeout: 10000 });
const replaySeq = await p.evaluate(() => window.__echoLog.slice());
console.log("replayed sequence", JSON.stringify(replaySeq));
if (JSON.stringify(replaySeq) !== JSON.stringify(seqBeforeMiss)) throw new Error("replay differed from the missed sequence");

// Two more deliberate misses exhaust the three shields and show the result panel.
async function burnShield() {
  await p.evaluate(() => { window.__captureEcho = false; });
  await p.evaluate((s) => { document.querySelector('.se-pad[data-pad="' + ((s[0] + 1) % 4) + '"]').click(); }, seqBeforeMiss);
  await sleep(180);
}
await p.evaluate(() => { window.__echoLog = []; window.__captureEcho = true; });
await burnShield();
console.log("after miss 2", await snapshot("after-miss-2"));
await p.waitForFunction(() => document.querySelector("#seStatus").textContent.includes("轮到你了"), undefined, { timeout: 10000 });
await p.evaluate(() => { window.__captureEcho = false; });
await burnShield();
await p.waitForFunction(() => !document.querySelector("#seResult").hidden, undefined, { timeout: 6000 });
console.log("game over", await p.evaluate(() => ({
  title: document.querySelector("#seResultTitle").textContent, text: document.querySelector("#seResultText").textContent,
  kick: document.querySelector("#seResultKick").textContent, score: document.querySelector("#seScore").textContent,
  best: document.querySelector("#seBest").textContent, shield: document.querySelector("#seShield").textContent,
  shareHidden: document.querySelector("#seShare").hidden, start: document.querySelector("#seStart").innerText
})));
await p.evaluate(() => document.querySelector("#seResult").scrollIntoView({ block: "center" }));
await sleep(300);
await p.screenshot({ path: "C:/Users/CSH/Desktop/1/.audit/shots/echo-desktop-result.png" });

// Switch to the daily voyage, which restarts the game immediately.
await p.evaluate(() => { window.__echoLog = []; window.__captureEcho = true; });
await p.evaluate(() => document.querySelector('.se-mode[data-mode="daily"]').click());
await sleep(250);
console.log("daily started", await p.evaluate(() => ({ note: document.querySelector("#seModeNote").textContent, roundFoot: document.querySelector("#seRoundFoot").textContent, bestFoot: document.querySelector("#seBestFoot").textContent, modePressed: document.querySelector('.se-mode[data-mode="daily"]').getAttribute("aria-pressed") })));

let dailySeq = [];
for (let round = 1; round <= 12; round++) {
  await p.waitForFunction(() => document.querySelector("#seStatus").textContent.includes("轮到你了"), undefined, { timeout: 15000 });
  dailySeq = await p.evaluate(() => window.__echoLog.slice());
  if (dailySeq.length !== round) throw new Error("daily round " + round + " had sequence " + JSON.stringify(dailySeq));
  if (round === 1 || round === 12) console.log("daily round " + round, await snapshot("daily" + round));
  await p.evaluate(() => { window.__captureEcho = false; });
  await p.evaluate((s) => { for (const i of s) document.querySelector('.se-pad[data-pad="' + i + '"]').click(); }, dailySeq);
  await sleep(180);
  if (round < 12) await p.evaluate(() => { window.__echoLog = []; window.__captureEcho = true; });
}
await p.waitForFunction(() => !document.querySelector("#seResult").hidden, undefined, { timeout: 5000 });
await sleep(500);
console.log("daily complete", await p.evaluate(() => ({
  title: document.querySelector("#seResultTitle").textContent, text: document.querySelector("#seResultText").textContent,
  kick: document.querySelector("#seResultKick").textContent, score: document.querySelector("#seScore").textContent,
  best: document.querySelector("#seBest").textContent, foot: document.querySelector("#seRoundFoot").textContent,
  round: document.querySelector("#seRound").textContent, isWin: document.querySelector("#seResult").classList.contains("is-win"),
  shareHidden: document.querySelector("#seShare").hidden, status: document.querySelector("#seStatus").textContent,
  dailyStorage: localStorage.getItem("chrisHopper.starEcho.v1.daily"), freeStorage: localStorage.getItem("chrisHopper.starEcho.v1.free")
})));
console.log("daily sequence", dailySeq.join(""));
await p.evaluate(() => document.getElementById("seResult").scrollIntoView({ block: "center" }));
await sleep(500);
await p.screenshot({ path: "C:/Users/CSH/Desktop/1/.audit/shots/echo-desktop-win.png" });

await p.cdp("Browser.grantPermissions", { origin: base, permissions: ["clipboardReadWrite", "clipboardSanitizedWrite"] });
await p.evaluate(() => document.getElementById("seShare").click());
await sleep(500);
console.log("share feedback", await p.evaluate(() => document.getElementById("seShare").innerText.trim()));
console.log("clipboard", await p.evaluate(async () => { try { return (await navigator.clipboard.readText()).slice(0, 200); } catch (e) { return "read-error: " + e.message; } }));

// Mobile layout: initial visual and the game area after starting.
await p.cdp("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
await p.goto(base + "/StarEcho");
await sleep(700);
console.log("mobile initial", await p.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: innerWidth, h: document.documentElement.scrollHeight, board: Math.round(document.getElementById("seBoard").getBoundingClientRect().width), core: Math.round(document.querySelector(".se-core").getBoundingClientRect().width), outside: [...document.querySelectorAll(".se-page *")].filter(x => { const r = x.getBoundingClientRect(); return r.width > 0 && (r.right > innerWidth + 2 || r.left < -2); }).slice(0, 6).map(x => String(x.className).slice(0, 50)) })));
await p.screenshot({ path: "C:/Users/CSH/Desktop/1/.audit/shots/echo-mobile-top.png" });
await p.evaluate(() => document.querySelector('.se-mode[data-mode="daily"]').click());
await sleep(180);
await p.evaluate(() => document.getElementById("seStart").click());
await p.waitForFunction(() => document.querySelector("#seStatus").textContent.includes("轮到你了"), undefined, { timeout: 8000 });
await p.evaluate(() => document.getElementById("seBoardShell").scrollIntoView({ block: "center" }));
await sleep(300);
await p.screenshot({ path: "C:/Users/CSH/Desktop/1/.audit/shots/echo-mobile-play.png" });

console.log("ECHO_QA_OK");
