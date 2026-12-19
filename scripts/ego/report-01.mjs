const task = await useTaskSpace("eidolon visual qa");
const page = task.page("p1");
await page.goto("http://127.0.0.1:5088/Auth/Login?demo=demo&returnUrl=/Mbti/Report/9f772944e09c4833986fb753cbb33e94");
await page.waitForFunction(() => !!document.querySelector("#reportPage"), undefined, { timeout: 20000 });
await page.waitForTimeout(1600);
const info = await page.evaluate(() => ({
  url: location.href,
  title: document.title,
  reportTitle: document.querySelector(".report-title")?.innerText,
  code: document.querySelector(".report-code")?.innerText,
  sections: [...document.querySelectorAll(".report-section")].map(s => ({ id: s.id, h2: s.querySelector("h2")?.innerText, h: Math.round(s.getBoundingClientRect().height) })),
  systems: [...document.querySelectorAll(".report-system")].map(s => ({ sys: s.dataset.system, h: Math.round(s.getBoundingClientRect().height), h3: s.querySelector("h3")?.innerText })),
  validity: document.querySelector("#validityRing")?.getAttribute("stroke-dashoffset"),
  overflow: { sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth },
  bodyOffset: document.body.innerText.indexOf("错误") >= 0 || document.body.innerText.indexOf("Exception") >= 0,
  bodySnippet: document.body.innerText.slice(0, 400),
}));
console.log(JSON.stringify(info, null, 2));
const shots = [
  ["#reportPage", "report-hero", 0],
  ["#dimensions", "report-dims", 40],
  ["#narrative", "report-narrative", 40],
  ["#gifts", "report-gifts", 40],
  ["#systems", "report-systems", 40],
  ["#validity", "report-validity", 40],
  ["#share", "report-share", 40],
];
for (const [sel, name, offset] of shots) {
  await page.evaluate(({ sel, offset }) => { const el = document.querySelector(sel); window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - offset); }, { sel, offset });
  await page.waitForTimeout(sel === "#systems" ? 1700 : 1300);
  console.log("SHOT", await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/" + name + ".png" }));
}
