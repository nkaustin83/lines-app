// A run's money. It stops before it passes its cap, whatever is in flight.

/**
 * Every call reserves before it is made and settles to its bill after, so calls in flight together cannot pass the cap. A
 * kind of call not yet billed reserves ten times its estimate; after that, half again the most a call of its kind has
 * been billed over its estimate. On Dec 9 a first run passed its cap by 0.09 cents: one model was billed eight times its
 * estimate, and eight calls were in flight.
 */
export const FIRST_RESERVE = 10;

export interface Budget {
  readonly capUsd: number;
  spent(): number;
  /** The amount set aside for one call, or null when setting it aside would pass the cap. */
  reserve(kind: string, estimate: number): number | null;
  /** `billed` is null when the bill never came: what was set aside stays spent, and the next of its kind sets aside as much. */
  settle(kind: string, estimate: number, reserved: number, billed: number | null): void;
}

export function budget(capUsd: number): Budget {
  let spent = 0;
  const over: Record<string, number> = {};
  return {
    capUsd,
    spent: () => spent,
    reserve(kind, estimate) {
      const reserved = estimate * (kind in over ? (over[kind] as number) * 1.5 : FIRST_RESERVE);
      if (spent + reserved > capUsd) return null;
      spent += reserved;
      return reserved;
    },
    settle(kind, estimate, reserved, billed) {
      if (billed === null) return;
      spent += billed - reserved;
      // A call billed nothing still makes its kind known: the gateway bills some calls at no cost.
      if (estimate > 0) over[kind] = Math.max(over[kind] ?? 1, billed / estimate);
    },
  };
}

/**
 * Runs calls, at most `workers` at once, never past the cap. The first call of each kind runs alone, so its bill is known
 * before others of its kind are in flight. A call that cannot reserve stops the run and stays unmade. `call(job)` resolves
 * `{ usd }`, its bill, and never throws: a failed call resolves with usd 0. `drop` on a kind's first call takes the rest
 * of its kind out.
 */
export async function runPool<J, R extends { readonly usd?: number | null; readonly drop?: boolean }>(
  jobs: readonly J[],
  {
    workers,
    money,
    kindOf,
    estimateOf,
    call,
    onDone = () => {},
    halted = () => false,
  }: {
    readonly workers: number;
    readonly money: Budget;
    readonly kindOf: (job: J) => string;
    readonly estimateOf: (job: J) => number;
    readonly call: (job: J) => Promise<R>;
    readonly onDone?: (job: J, result: R) => void;
    /** True once a person has asked it to stop, or why else it has to, in words. */
    readonly halted?: () => boolean | string;
  },
): Promise<{ readonly stopped: string | null; readonly byCap: boolean; readonly left: number }> {
  let queue = [...jobs];
  let stopped: string | null = null;
  let byCap = false;
  async function once(job: J): Promise<R | null> {
    const kind = kindOf(job);
    const estimate = estimateOf(job);
    const reserved = money.reserve(kind, estimate);
    if (reserved === null) {
      if (stopped === null) byCap = true;
      stopped ??= `Stopped before passing ${(money.capUsd * 100).toFixed(1)} cents.`;
      return null;
    }
    const result = await call(job);
    money.settle(kind, estimate, reserved, result.usd === undefined ? 0 : result.usd);
    onDone(job, result);
    return result;
  }
  const stopNow = () => {
    const halt = stopped === null && halted();
    if (halt) stopped = halt === true ? "Stopped when asked." : halt;
    return stopped !== null;
  };
  const firsts = new Map<string, J>();
  for (const job of queue) if (!firsts.has(kindOf(job))) firsts.set(kindOf(job), job);
  for (const job of firsts.values()) {
    if (stopNow()) break;
    queue.splice(queue.indexOf(job), 1);
    const result = await once(job);
    if (result === null) queue.unshift(job);
    else if (result.drop) queue = queue.filter((j) => kindOf(j) !== kindOf(job));
  }
  async function worker() {
    while (queue.length && !stopNow()) {
      const job = queue.shift() as J;
      if ((await once(job)) === null) {
        queue.unshift(job);
        break;
      }
    }
  }
  await Promise.all(Array.from({ length: workers }, worker));
  return { stopped, byCap, left: queue.length };
}
