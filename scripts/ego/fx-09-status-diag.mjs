const task = await useTaskSpace("eidolon aura visual qa");
const page = task.page("p1");
await page.cdp("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
await page.goto("http://127.0.0.1:5088/Mbti");
await page.waitForFunction(() => !!document.querySelector("#landingStatus .e-status-card"), undefined, { timeout: 20000 });
await page.waitForTimeout(1700);
async function info(label) {
  console.log(label, JSON.stringify(await page.evaluate(() => {
    const pick = (sel) => { const e = document.querySelector(sel); if (!e) return null; const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return { rect: [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)], display: cs.display, flex: cs.flex, pos: cs.position, wrap: cs.flexWrap, pad: cs.padding, gap: cs.gap, ov: cs.overflow }; };
    return { card: pick(".e-status-card"), shell: pick(".e-status-shell"), ring: pick(".e-status-ring"), main: pick(".e-status-main"), side: pick(".e-status-side"), hello: pick(".e-status-hello"), parent: pick(".e-status-shell")?.display };
  }), null, 2));
}
await info("WITH_FX");
await page.evaluate(() => { const l = [...document.querySelectorAll('link[rel="stylesheet"]')].find(x => x.href.includes("eidolon-fx")); if (l) l.disabled = true; });
await page.waitForTimeout(500);
await info("NO_FX_CSS");
await page.evaluate(() => { const l = [...document.querySelectorAll('link[rel="stylesheet"]')].find(x => x.href.includes("eidolon-fx")); if (l) l.disabled = false; });
await page.evaluate(() => { const s = document.createElement("style"); s.id = "dg"; s.textContent = ".e-status-main { flex: 1 1 auto !important; min-width: 100px !important; } .e-status-ring { position: static !important; }"; document.head.appendChild(s); });
await page.waitForTimeout(400);
await info("AFTER_OVERRIDE");
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/fx-mobile-status-diag.png" });
