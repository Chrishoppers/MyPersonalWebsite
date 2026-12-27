const fs = require("fs");
const r = JSON.parse(fs.readFileSync("report-r3-advanced-digital.json", "utf8"));
console.log("top keys:", Object.keys(r));
for (const k of Object.keys(r)) { const v = r[k]; console.log(k, Array.isArray(v) ? "array["+v.length+"]" : typeof v, typeof v === "object" && !Array.isArray(v) ? Object.keys(v).slice(0,20) : ""); }
const f = r.findings || r;
const orders = f.orders || (r.findings && r.findings.orders);
console.log("orders?", orders && orders.length);
if (orders) { const o = orders[0]; console.log("order0 keys:", Object.keys(o)); console.log("orderCard:", JSON.stringify(o.orderCard)); console.log("specStage:", JSON.stringify(o.specStage).slice(0,1200)); console.log("rec2:", JSON.stringify(o.specStage2 || o.spec2 || "").slice(0,500)); }
const audits = (r.findings && r.findings.audits) || r.audits || [];
console.log("audits:", JSON.stringify(audits.map(x=>({at:x.at,imgs:x.barcodeImgs,urls:x.barcodeUrlInHtml}))).slice(0,1400));
