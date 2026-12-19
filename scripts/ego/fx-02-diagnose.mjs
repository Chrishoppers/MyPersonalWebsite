const task = await useTaskSpace("eidolon aura visual qa");
const page = task.page("p1");
await page.evaluate(() => window.scrollTo(0, 0));
await page.waitForTimeout(800);
console.log("ELEMENTS_AT_BAND", JSON.stringify(await page.evaluate(() => {
  const els = document.elementsFromPoint(42, 525).slice(0, 8);
  return els.map(e => ({ tag: e.tagName, id: e.id, cls: (e.className || "").toString().slice(0, 80), bg: getComputedStyle(e).backgroundImage.slice(0, 120), rect: [Math.round(e.getBoundingClientRect().left), Math.round(e.getBoundingClientRect().top), Math.round(e.getBoundingClientRect().width), Math.round(e.getBoundingClientRect().height)] }));
}), null, 2));
console.log("EL_RECTS", JSON.stringify(await page.evaluate(() => {
  return [".eidolon-hero", ".eidolon-hero__art", ".eidolon-hero__copy", ".eidolon-hero__actions", ".eidolon-hero__side", ".eidolon-hero__title"].map(sel => {
    const e = document.querySelector(sel); if (!e) return [sel, null];
    const r = e.getBoundingClientRect(); const cs = getComputedStyle(e);
    return [sel, { left: Math.round(r.left), top: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height), pos: cs.position, overflow: cs.overflow, z: cs.zIndex }];
  });
}), null, 2));
// screenshot after hiding art sweep pseudo
await page.evaluate(() => { const s = document.createElement("style"); s.id = "diag1"; s.textContent = ".eidolon-hero__art::after { display:none !important; }"; document.head.appendChild(s); });
await page.waitForTimeout(300);
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/fx-diag-no-art-sweep.png" });
await page.evaluate(() => { document.getElementById("diag1").remove(); const s = document.createElement("style"); s.id = "diag2"; s.textContent = ".eidolon-hero__actions .e-btn--gold::before { display:none !important; }"; document.head.appendChild(s); });
await page.waitForTimeout(300);
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/fx-diag-no-cta-ring.png" });
await page.evaluate(() => { document.getElementById("diag2").remove(); const s = document.createElement("style"); s.id = "diag3"; s.textContent = ".fx-glare { display:none !important; } .fx-spot::before { display:none !important; } .eidolon-hero__title em { animation:none !important; }"; document.head.appendChild(s); });
await page.waitForTimeout(300);
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/fx-diag-no-glare.png" });
