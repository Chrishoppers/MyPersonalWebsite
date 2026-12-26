const task = await useTaskSpace("email-preview-ui-qa-20261226");
const p = task.page("p1");
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const root = "file:///C:/Users/CSH/Desktop/1/.audit/emailpreview/";
const shots = "C:/Users/CSH/Desktop/1/.audit/shots/";
const fs = await import("node:fs/promises");
const manifest = JSON.parse(await fs.readFile("C:/Users/CSH/Desktop/1/.audit/emailpreview/manifest.json", "utf8"));
const files = manifest.emails.map(e => e.file);
const buttonFiles = new Set(["39-23-helper.html", "40-24-helper.html", "41-25-7-helper.html", "42-26-helper.html", "43-27-mbti.html", "44-27-tarot.html", "45-27-daily.html", "46-27-game.html", "47-27-boardgame.html", "48-27-train.html", "49-27-blog.html", "50-27-message.html", "51-27-nocturne.html", "52-27-festival.html"]);
const problems = [];
const summary = [];
for (const mode of [{ name: "desktop", width: 900, height: 1100, mobile: false }, { name: "mobile", width: 390, height: 844, mobile: true }]) {
  await p.cdp("Emulation.setDeviceMetricsOverride", { width: mode.width, height: mode.height, deviceScaleFactor: 1, mobile: mode.mobile });
  for (const file of files) {
    await p.goto(root + file);
    await sleep(120);
    const info = await p.evaluate(() => {
      const visible = (el) => { const s = getComputedStyle(el); const r = el.getBoundingClientRect(); return s.display !== "none" && s.visibility !== "hidden" && r.width > 1 && r.height > 1; };
      const bad = [...document.body.querySelectorAll("*")].filter(el => visible(el) && el.scrollWidth > el.clientWidth + 2 && el.clientWidth > 0 && !["a","button","td"].includes(el.tagName.toLowerCase())).slice(0, 4).map(el => [el.tagName, el.className, el.clientWidth, el.scrollWidth]);
      const outside = [...document.body.querySelectorAll("*")].filter(el => visible(el) && (el.getBoundingClientRect().right > innerWidth + 2 || el.getBoundingClientRect().left < -2)).filter(el => !el.closest("[style*='display:none']")).slice(0, 5).map(el => [el.tagName, String(el.className).slice(0,30), Math.round(el.getBoundingClientRect().left), Math.round(el.getBoundingClientRect().right)]);
      const h1 = [...document.querySelectorAll("h1")].filter(visible).map(el => el.innerText.trim()).slice(0,3);
      const emailWidth = Math.max(...[...document.body.querySelectorAll("table")].filter(visible).map(el => Math.round(el.getBoundingClientRect().width)).slice(0,20));
      const links = [...document.querySelectorAll("a[href]")].filter(visible).map(a => ({ text: a.innerText.replace(/\s+/g," ").trim().slice(0,50), href: a.getAttribute("href"), bg: getComputedStyle(a).backgroundColor, color: getComputedStyle(a).color, radius: getComputedStyle(a).borderRadius, h: Math.round(a.getBoundingClientRect().height) })).slice(0,4);
      const buttons = links.filter(a => a.href && a.href.startsWith("https://chris-hopper.org/") && a.bg !== "rgba(0, 0, 0, 0)");
      const firstH1 = [...document.querySelectorAll("h1")].find(visible);
      const h1Style = firstH1 ? getComputedStyle(firstH1) : null;
      const card = firstH1 ? firstH1.closest("td[bgcolor]") : null;
      const badButtons = links.filter(a => a.href && a.href.startsWith("https://chris-hopper.org/") && !(a.radius.includes("999px") && a.h >= 42));
      return { title: document.title, h1, innerWidth, sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight, emailWidth, cardWidth: card ? Math.round(card.getBoundingClientRect().width) : null, h1Font: h1Style ? h1Style.fontFamily : null, h1Weight: h1Style ? h1Style.fontWeight : null, bodyBg: getComputedStyle(document.body).backgroundColor, links, buttons: buttons.map(b => ({ text: b.text, radius: b.radius, h: b.h, bg: b.bg, color: b.color })), badButtons, bad, outside, textStart: document.body.innerText.replace(/\s+/g," ").trim().slice(0,24) };
    });
    const expectButtons = buttonFiles.has(file);
    if (info.sw > mode.width + 1 || info.outside.length || info.bad.length || info.badButtons.length || !info.h1Font.includes("Georgia") || info.bodyBg !== "rgb(7, 8, 18)" || (expectButtons && !info.buttons.length)) problems.push({ file, mode: mode.name, info });
    summary.push({ file, mode: mode.name, ...info });
    await p.screenshot({ path: shots + "email-qa-" + mode.name + "-" + file.replace(".html", ".png") });
  }
}
console.log("EMAIL_UI_QA", JSON.stringify({ checked: summary.length, files: files.length, problems: problems.map(p => ({ file: p.file, mode: p.mode, sw: p.info.sw, outside: p.info.outside, bad: p.info.bad, badButtons: p.info.badButtons, buttons: p.info.buttons.length, h1Font: p.info.h1Font, bodyBg: p.info.bodyBg })) }));
