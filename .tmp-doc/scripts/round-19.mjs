const task = await useTaskSpace("star-registration-manual");
const page = task.page("p1");
console.log(await page.evaluate(() => ({
 inputs: [...document.querySelectorAll("input,button,form,a")].filter(e=>e.closest(".email-verification-page, [class*=verify]")||e.id||e.name).map(e=>({tag:e.tagName,id:e.id,name:e.name,type:e.type,cls:e.className,text:e.innerText?.trim().slice(0,80),disabled:e.disabled,rect:e.getBoundingClientRect().toJSON()})),
 classes:[...new Set([...document.querySelectorAll("[class]")].flatMap(e=>e.className.split(/\s+/)))].filter(Boolean).filter(c=>/verif|resend|email|code/i.test(c)).slice(0,80),
 htmlSnippet: [...document.querySelectorAll("form")].map(f=>f.outerHTML.slice(0,500))
})));
