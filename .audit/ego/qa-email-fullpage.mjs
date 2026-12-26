const task = await useTaskSpace("email-preview-ui-qa-20261226");
const p = task.page("p1");
await p.cdp("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
for (const file of ["41-25-7-helper.html", "52-27-festival.html", "28-13b.html", "39-23-helper.html"]) {
  await p.goto("file:///C:/Users/CSH/Desktop/1/.audit/emailpreview/" + file);
  await new Promise(r => setTimeout(r, 200));
  const info = await p.evaluate(() => ({ sh: document.documentElement.scrollHeight, sw: document.documentElement.scrollWidth, buttons: [...document.querySelectorAll('a[target="_blank"]')].map(a => { const r=a.getBoundingClientRect(); return { text:a.innerText.trim(), bottom:Math.round(r.bottom+scrollY), left:Math.round(r.left), right:Math.round(r.right), h:Math.round(r.height) }; }) }));
  console.log(file, JSON.stringify(info));
  await p.screenshot({ path: "C:/Users/CSH/Desktop/1/.audit/shots/email-full-mobile-" + file.replace(".html", ".png"), fullPage: true });
}
