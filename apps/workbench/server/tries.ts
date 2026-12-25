// A write asked again while the database gives no answer. Only for one that is safe to make twice: an answer that was lost says nothing of
// whether the write was made.
import { gaveNoAnswer } from "./no-answer.ts";
import { thrown } from "./trouble.ts";

/** In milliseconds: `ms` in all, `every` until it is asked again with the last one still open, and `pause` after one that failed. */
export type Waits = { readonly ms: number; readonly every: number; readonly pause: number };

/**
 * The first answer to come, of as many tries as there is time for. An earlier try goes on counting, since a database that is slow may
 * answer it yet. An error that is an answer ends it at once: asked again, it would be the same.
 */
export function inTries<T>(work: () => Promise<T>, { ms, every, pause }: Waits): Promise<T> {
  return new Promise((done, fail) => {
    let over = false;
    let next: ReturnType<typeof setTimeout> | undefined;
    let last: unknown = Object.assign(new Error("No answer in time."), { code: "ETIMEDOUT" });
    const end = (tell: () => void) => {
      if (over) return;
      over = true;
      clearTimeout(next);
      clearTimeout(limit);
      tell();
    };
    const again = (wait: number) => {
      clearTimeout(next);
      next = setTimeout(ask, wait);
    };
    const ask = () => {
      again(every);
      work().then(
        (got) => end(() => done(got)),
        (e: unknown) => {
          if (over) return;
          if (!gaveNoAnswer(thrown(e))) return end(() => fail(e));
          last = e;
          again(pause);
        },
      );
    };
    const limit = setTimeout(() => end(() => fail(last)), ms);
    ask();
  });
}
