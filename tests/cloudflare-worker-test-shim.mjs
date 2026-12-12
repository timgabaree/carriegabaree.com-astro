import {registerHooks} from 'node:module';
// Node fixtures do not have Cloudflare's built-in runtime. Shim only the class
// constructor here so the test can exercise the named entrypoint's own method.
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier !== 'cloudflare:workers') return nextResolve(specifier, context);
    return {
      url: 'data:text/javascript,export class WorkerEntrypoint { constructor(ctx, env) { this.ctx = ctx; this.env = env; } }',
      shortCircuit: true,
    };
  },
});
