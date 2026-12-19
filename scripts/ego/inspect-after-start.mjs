const spaces = await listTaskSpaces();
console.log("SPACES", spaces.map(s => ({ name: s.name, ownership: s.ownership, state: s.state })));
const task = await useTaskSpace("eidolon visual qa");
const page = task.page("p1");
console.log("URL", await page.url());
console.log("STATE", JSON.stringify(await page.evaluate(() => ({
  modalOpen: document.querySelector("#startModal")?.classList.contains("is-open"),
  error: document.querySelector("#startError")?.innerText,
  confirmText: document.querySelector("#startConfirm")?.innerText,
  confirmDisabled: document.querySelector("#startConfirm")?.disabled,
  toast: document.querySelector("#eToastStack")?.innerText,
  bodyText: document.body.innerText.slice(0, 200)
})), null, 2));
const ov = await page.fetch("/api/mbti/overview");
console.log("OVERVIEW", ov.status, (ov.body || "").slice(0, 1200));
