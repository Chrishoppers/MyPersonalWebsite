const t = await useTaskSpace("site-upgrade-qa-20261226");
const p = t.page("p1");
console.log(await p.evaluate(() => ({path:location.pathname, title:document.title, hub:window.euiHub&&window.euiHub.state, users:[...document.querySelectorAll('.eui-star-user')].map(x=>x.innerText.replace(/\n/g,' | ')), updated:document.querySelector('#starRosterUpdated')?.textContent, listExists:!!document.querySelector('.eui-star-admin'), scripts:[...document.scripts].map(s=>s.src.split('/').pop()).filter(x=>x.includes('admin')||x.includes('message'))})));
await new Promise(r=>setTimeout(r,2500));
console.log('again', await p.evaluate(() => ({hub:window.euiHub&&window.euiHub.state, latest:window.euiHub&&window.euiHub.latestRoster, users:[...document.querySelectorAll('.eui-star-user')].map(x=>x.innerText.replace(/\n/g,' | '))})));
