import { BASE, sleep, getPage, waitUi } from './lib.mjs';
const page = await getPage(1440, 900);
await page.goto(BASE + '/PackSort');
await sleep(800);
const info = await page.evaluate(() => ({ url: location.href, title: document.title, text: (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 500), inputs: [...document.querySelectorAll('input')].map((i) => ({ name: i.name, id: i.id, type: i.type, ph: i.placeholder })), forms: [...document.querySelectorAll('form')].map((f) => ({ action: f.getAttribute('action'), method: f.getAttribute('method') })) }));
console.log(JSON.stringify(info, null, 1));
if (info.url.indexOf('/Auth/Login') >= 0) {
  await page.evaluate(() => {
    const u = document.querySelector('input[name="username"], input[name="Username"], input[name="userName"], #Username, #loginUser');
    const p = document.querySelector('input[type="password"]');
    const set = (el, v) => { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); };
    if (u) set(u, 'admin'); if (p) set(p, 'admin123456');
    const f = (u && u.form) || document.querySelector('form'); if (f) f.submit();
  });
  await sleep(1800);
  const after = await page.evaluate(() => ({ url: location.href, title: document.title, text: (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 300) }));
  console.log('AFTER SUBMIT:', JSON.stringify(after));
}
process.exit(0);
