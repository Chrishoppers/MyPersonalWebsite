const task = await useTaskSpace("pack-sort-r3-display");
const page = task.page("p1");
const out = await page.evaluate(async () => {
  const logs = [];
  window.addEventListener("error", (e) => logs.push("ERR:" + (e.message || e.error)), true);
  window.addEventListener("unhandledrejection", (e) => logs.push("REJ:" + (e.reason && (e.reason.message || e.reason))), true);
  const before = { sel: (document.querySelector("#difficultyCards .diff-card.is-selected") || {}).getAttribute && document.querySelector("#difficultyCards .diff-card.is-selected").getAttribute("data-diff"), mm: (document.querySelector("#materialModeOptions .mm-opt.is-selected") || {}).getAttribute && document.querySelector("#materialModeOptions .mm-opt.is-selected").getAttribute("data-material-mode") };
  let soundOk = null;
  try { soundOk = typeof (window.PS && PS.sound && PS.sound.play); const r = PS.sound.play("click"); soundOk = "called:" + String(r); } catch (e) { soundOk = "THROW:" + (e && e.message); }
  const cardsBox = document.querySelector("#difficultyCards");
  const optsBox = document.querySelector("#materialModeOptions");
  window.__dbg = { cardsBox, optsBox, click: [] };
  cardsBox.addEventListener("click", (e) => window.__dbg.click.push("box:" + (e.target && e.target.getAttribute && e.target.getAttribute("data-diff"))), true);
  const d = document.querySelector('#difficultyCards .diff-card[data-diff="basic"]');
  const p = document.querySelector('#materialModeOptions [data-material-mode="digital"]');
  let clickErr = null;
  try { d.click(); } catch (e) { clickErr = "d:" + e.message; }
  try { p.click(); } catch (e) { clickErr = (clickErr || "") + " p:" + e.message; }
  await new Promise((r) => setTimeout(r, 500));
  const after = { sel: (document.querySelector("#difficultyCards .diff-card.is-selected") || {}).getAttribute && document.querySelector("#difficultyCards .diff-card.is-selected").getAttribute("data-diff"), mm: (document.querySelector("#materialModeOptions .mm-opt.is-selected") || {}).getAttribute && document.querySelector("#materialModeOptions .mm-opt.is-selected").getAttribute("data-material-mode") };
  return { before, after, soundOk, clickErr, logs, dbgClick: window.__dbg.click, sameCardsBox: window.__dbg.cardsBox === document.querySelector("#difficultyCards"), sameOptsBox: window.__dbg.optsBox === document.querySelector("#materialModeOptions"), label: (document.querySelector("#btnStartLabel") || {}).innerText };
});
console.log(JSON.stringify(out, null, 1));
