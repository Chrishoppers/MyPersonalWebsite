import fs from "node:fs/promises";
const task = await useTaskSpace("star-registration-manual");
const p2 = await task.newPage();
let svg = await fs.readFile("C:/Users/CSH/Desktop/1/.tmp-doc/shots/raw/captcha-current.png", "utf8");
svg = svg.replace('width="320" height="120"', 'width="960" height="360"');
await p2.goto("data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg));
console.log(await p2.screenshot({ path: "C:/Users/CSH/Desktop/1/.tmp-doc/shots/raw/captcha-rendered.png" }));
await p2.close();
