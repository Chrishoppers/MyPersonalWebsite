const task = await useTaskSpace("eidolon contact email verify");
await task.finish({ keep: [] });
console.log("Email verification task space closed.");
