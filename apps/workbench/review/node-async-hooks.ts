// In place of node:async_hooks, for the walk alone, which runs the server's own code in a browser. server/heard.ts notes with it what goes
// wrong at a question of the sign-in library's. The walk's sign-in is made up and asks no database, so there is nothing to note: the work
// runs, and no question is ever told whose it is.
export class AsyncLocalStorage<T> {
  run<R>(_: T, work: () => R): R {
    return work();
  }
  getStore(): T | undefined {
    return undefined;
  }
}
