const task = await useTaskSpace("eidolon visual qa");
const page = task.page("p1");
await page.goto("http://127.0.0.1:5088/Auth/Login?demo=demo&returnUrl=/Mbti");
await page.waitForFunction(() => location.pathname === "/Mbti" && !!document.querySelector("#landingStatus .e-status-card"), undefined, { timeout: 20000 });
await page.waitForTimeout(700);
const info = await page.evaluate(() => ({
  url: location.href,
  status: (document.querySelector("#landingStatus")?.innerText || "").replace(/\s+/g, " ").slice(0, 500),
  cards: [...document.querySelectorAll("[data-mode-card]")].map(c => ({ mode: c.dataset.modeCard, state: c.querySelector("[data-mode-state]")?.innerText?.trim().slice(0, 120), btnDisabled: c.querySelector("[data-start-mode]")?.disabled })),
  overflow: { sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth },
}));
console.log(JSON.stringify(info, null, 2));
console.log("SHOT", await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/landing-loggedin.png" }));

// open standard modal
await page.click('[data-mode-card="standard"] [data-start-mode]');
await page.waitForSelector("#startModal.is-open");
await page.waitForTimeout(500);
const modal = await page.evaluate(() => ({
  title: document.querySelector("#startModalTitle")?.innerText,
  desc: document.querySelector("#startModalDesc")?.innerText,
  summary: document.querySelector("#startSummary")?.innerText,
  confirmDisabled: document.querySelector("#startConfirm")?.disabled,
  durationHidden: document.querySelector("#startDurationWrap")?.hidden,
  focused: document.activeElement?.id || document.activeElement?.tagName,
}));
console.log("MODAL", JSON.stringify(modal, null, 2));
console.log("SHOT", await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/landing-modal.png" }));
