/// <reference types="vite/client" />

// Include Convex's generated server modules so convex-test can resolve the
// function root. Keep declaration files and this helper out of function routes.
const functionModules = Object.fromEntries(
  Object.entries({ ...import.meta.glob("./**/*.ts"), ...import.meta.glob("./_generated/*.ts") })
    .filter(([path]) => path !== "./test.setup.ts" && !path.endsWith(".d.ts")),
);

// Vite excludes this git-ignored directory from import.meta.glob, while
// convex-test needs one generated path to infer the Convex root.
export const modules: Record<string, () => Promise<any>> = {
  ...functionModules,
  "./_generated/server.ts": () => import("./_generated/server"),
};
