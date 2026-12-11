// Import this first, and the agent's files second, with `await import`. It makes this a spike, so the rules a test runs
// are made up, and no test holds a copy of Lines to anyone's own rules. And the agent's own imports name no extension, as
// eve's build wants, where Node wants one.
import { registerHooks } from "node:module";

process.env.LINES_SPIKE = "1";

registerHooks({
  resolve(specifier, context, next) {
    try {
      return next(specifier, context);
    } catch (error) {
      if (!specifier.startsWith(".")) throw error;
      return next(`${specifier}.ts`, context);
    }
  },
});
