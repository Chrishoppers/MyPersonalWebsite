const task = await useTaskSpace("eidolon integrity QA");
await task.finish({ keep: [] });
console.log("Integrity QA browser task space closed.");
