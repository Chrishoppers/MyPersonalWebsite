const task = await useTaskSpace("eidolon visual qa");
await task.finish({ keep: [] });
console.log("Browser QA task space closed.");
