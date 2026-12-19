const task = await useTaskSpace("eidolon aura visual qa");
const page = task.page("p1");
await page.goto("http://127.0.0.1:5088/Mbti/Report/9f772944e09c4833986fb753cbb33e94");
await page.waitForFunction(() => !!document.querySelector("#reportPage"), undefined, { timeout: 20000 });
await page.waitForTimeout(1300);
await page.cdp("Emulation.setEmulatedMedia", { media: "print" });
await page.waitForTimeout(600);
console.log("PRINT_MODE", JSON.stringify(await page.evaluate(() => ({
  grain: getComputedStyle(document.querySelector(".fx-grain")).display,
  progress: getComputedStyle(document.querySelector(".fx-progress")).display,
  aurora: getComputedStyle(document.querySelector(".fx-aurora")).display,
  constellation: getComputedStyle(document.querySelector(".fx-constellation")).display,
  cursor: document.querySelector(".fx-cursor-glow") ? getComputedStyle(document.querySelector(".fx-cursor-glow")).display : "absent",
  sections: [...document.querySelectorAll(".report-section")].map(s => ({ id: s.id, op: getComputedStyle(s).opacity, tr: getComputedStyle(s).transform })),
  titleWeight: getComputedStyle(document.querySelector(".report-title")).fontWeight,
})), null, 2));
await page.cdp("Emulation.setEmulatedMedia", { media: "screen" });
