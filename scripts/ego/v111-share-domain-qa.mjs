const task = await createTaskSpace("eidolon share domain qa 3");
const page = task.page("p1");
const sleep = (ms) => page.waitForTimeout(ms);
await page.cdp("Network.setCacheDisabled", { cacheDisabled: true });
await page.cdp("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
try { await page.goto("http://127.0.0.1:5088/Auth/Login?demo=demo&returnUrl=/Mbti/Report/9f772944e09c4833986fb753cbb33e94"); } catch (e) { console.log("GOTO_WARN", e.message); }
await page.waitForFunction(() => location.pathname.toLowerCase().startsWith("/mbti/report/") && !!document.querySelector("#reportPage") && !!document.querySelector("#reportCopyBtn"), undefined, { timeout: 25000 });
await sleep(1400);
console.log("SHARE_ATTRIBUTES", JSON.stringify(await page.evaluate(() => {
  const a = document.querySelector("#reportCopyBtn");
  const b = document.querySelector("#reportCopyBtnBottom");
  return { top: a.getAttribute("data-share"), bottom: b.getAttribute("data-share"), same: a.getAttribute("data-share") === b.getAttribute("data-share"), secure: window.isSecureContext };
}), null, 2));
await page.evaluate(() => {
  window.__copiedByShare = null;
  try {
    const orig = navigator.clipboard.writeText.bind(navigator.clipboard);
    navigator.clipboard.writeText = async function (t) { window.__copiedByShare = t; return orig(t); };
  } catch (e) { window.__clipboardStubError = String(e); }
  document.querySelector("#reportCopyBtn").scrollIntoView({ block: "center" });
});
await sleep(400);
await page.click("#reportCopyBtn");
await sleep(700);
console.log("COPY_RESULT", JSON.stringify(await page.evaluate(() => ({
  copied: window.__copiedByShare,
  stubError: window.__clipboardStubError || null,
  toast: (() => { const el = [...document.querySelectorAll("*")].find(x => x.children.length === 0 && /已复制/.test(x.textContent || "")); const t = document.querySelector(".toast, .report-toast, [role='status']"); return t ? t.textContent.trim() : (el ? el.textContent.trim() : null); })()
})), null, 2));
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/v111-share-copy-domain.png" });
