const task = await useTaskSpace("eidolon visual qa");
const page = task.page("p1");
await page.cdp("Emulation.clearDeviceMetricsOverride");
await page.cdp("Network.setCacheDisabled", { cacheDisabled: true });
await page.goto("http://127.0.0.1:5088/Auth/Login?demo=demo&returnUrl=/Mbti");
await page.waitForFunction(() => !!document.querySelector("#landingStatus .e-status-card"), undefined, { timeout: 15000 });
await page.waitForTimeout(900);
console.log("FINAL_LANDING_STATUS", await page.evaluate(() => (document.querySelector("#landingStatus")?.innerText || "").replace(/\s+/g, " ").slice(0, 300)));
console.log("CARDS", await page.evaluate(() => [...document.querySelectorAll("[data-mode-card]")].map(c => ({ mode: c.dataset.modeCard, state: c.querySelector("[data-mode-state]")?.innerText.trim().slice(0, 80), disabled: c.querySelector("[data-start-mode]")?.disabled }))));
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/final-landing-hero.png" });
await page.evaluate(() => window.scrollTo(0, document.querySelector("#eidolonStatus").getBoundingClientRect().top + window.scrollY - 30));
await page.waitForTimeout(700);
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/final-landing-status.png" });
await page.evaluate(() => window.scrollTo(0, document.querySelector("#modes").getBoundingClientRect().top + window.scrollY - 35));
await page.waitForTimeout(900);
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/final-modes.png" });

await page.goto("http://127.0.0.1:5088/");
await page.waitForSelector("#eidolonHome");
await page.waitForTimeout(1000);
await page.evaluate(() => { const el = document.querySelector("#eidolonHome"); window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 12); });
await page.waitForTimeout(1300);
console.log("HOME_WALL", await page.evaluate(() => [...document.querySelectorAll(".eidolon-home__wall .e-wall-card")].map(c => ({ name: c.querySelector(".e-wall-card__name")?.innerText, title: c.querySelector(".e-wall-card__title")?.innerText }))));
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/final-home.png" });

await page.goto("http://127.0.0.1:5088/Mbti/Spectrum");
await page.waitForSelector("#spectrumGrid");
await page.waitForTimeout(900);
await page.evaluate(() => window.scrollBy(0, 365));
await page.waitForTimeout(500);
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/final-spectrum.png" });

await page.goto("http://127.0.0.1:5088/Mbti/Me");
await page.waitForFunction(() => { const c = document.querySelector("#meContent"); return c && !c.hidden; }, undefined, { timeout: 15000 });
await page.waitForTimeout(900);
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/final-me.png" });

await page.goto("http://127.0.0.1:5088/Mbti/Report/9f772944e09c4833986fb753cbb33e94");
await page.waitForFunction(() => !!document.querySelector("#reportPage"), undefined, { timeout: 15000 });
await page.waitForTimeout(1000);
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/final-report-hero.png" });

await page.goto("http://127.0.0.1:5088/Auth/Login?demo=admin&returnUrl=/Admin/Mbti");
await page.waitForFunction(() => location.pathname === "/Admin/Mbti" && !!document.querySelector("#mbtiAdmin"), undefined, { timeout: 20000 });
await page.waitForFunction(() => { const g = document.querySelector("#mbtaGeneratedAt"); return g && g.innerText.trim() !== "—" && g.innerText.trim().length > 4; }, undefined, { timeout: 20000 });
await page.waitForTimeout(1300);
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/final-admin.png" });
const stats = await page.evaluate(() => ({ kpis: [...document.querySelectorAll("#mbtaPanel-overview .mbta-kpi")].map(k => k.innerText.replace(/\s+/g, " ").slice(0, 80)) }));
console.log("ADMIN_FINAL", JSON.stringify(stats));
