// Node loader hook: the original server's `import pg from "pg"` receives the embedded database instead.
export async function resolve(specifier, context, next) {
  if (specifier === "pg") return { url: new URL("./pg-embedded.mjs", import.meta.url).href, shortCircuit: true };
  return next(specifier, context);
}
