import fs from "node:fs/promises";
const task = await useTaskSpace("star-registration-manual");
const page = task.page("p1");
const info = await page.evaluate(() => {
  const img = document.querySelector("#svgCaptchaImg");
  const c = document.createElement("canvas");
  c.width = 640; c.height = 240;
  c.getContext("2d").drawImage(img, 0, 0, 640, 240);
  return {src: img.currentSrc, complete: img.complete, nw: img.naturalWidth, nh: img.naturalHeight, data: c.toDataURL("image/png")};
});
console.log({src:info.src, complete:info.complete, nw:info.nw, nh:info.nh, dataLen:info.data.length});
await fs.writeFile("C:/Users/CSH/Desktop/1/.tmp-doc/shots/raw/captcha-visible.png", Buffer.from(info.data.split(",")[1], "base64"));
