const task = await useTaskSpace("star-registration-manual");
const page = task.page("p1");
const r = await page.fetch("http://127.0.0.1:5091/Captcha/Index", { saveAs: "C:/Users/CSH/Desktop/1/.tmp-doc/shots/raw/captcha-current.png" });
console.log({ok:r.ok,status:r.status});
console.log(await page.evaluate(() => { const img=document.querySelector('#svgCaptchaImg'); return {src:img.src,w:img.naturalWidth,h:img.naturalHeight,rect:img.getBoundingClientRect().toJSON()}; }));
