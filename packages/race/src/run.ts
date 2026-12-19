// A race: an accepted rule, its cases, and the models a person names. Planning one states its cost and calls nothing.
// Running one needs a cap, and it stops before it passes it. The command line and the hosted workbench call this same code.
import { jobFromRule, questionFingerprint, type Asked, type Job } from "@eve-lines/lane";
import { formOf, parseRule, type AskedAs, type Rule } from "@eve-lines/shapes";

import type { Case, CaseFile } from "./cases.ts";
import { mayRace, trains, wayFor, type RaceModel } from "./models.ts";
import { budget, runPool } from "./money.ts";
import { TARGETS, type Targets } from "./propose.ts";
import { besideOf, type SameAs } from "./same.ts";
import { readRows, type RaceRun } from "./shape.ts";

/** Asks one model about one case. It never throws. */
export type Ask = (model: RaceModel, job: Job, state: Case["state"], options: { readonly zeroDataRetention: boolean; readonly askedAs: AskedAs; readonly signal?: AbortSignal | undefined }) => Promise<Asked>;

export interface Plan {
  readonly rule: Rule;
  readonly job: Job;
  /** The fingerprint of the words it asks. */
  readonly words: string;
  readonly from: CaseFile["from"];
  readonly cases: readonly Case[];
  /** Cases for each option. */
  readonly byOption: Readonly<Record<string, number>>;
  /** The race whose cases these are, when they are one's. */
  readonly sameAs?: SameAs | undefined;
  readonly models: readonly (RaceModel & { readonly exemptionSignedBy?: string | undefined; readonly askedAs: AskedAs; readonly calls: number; readonly usd: number })[];
  /** Each model named that cannot race, and why, in words a person can act on. None of them is asked anything. */
  readonly dropped: readonly { readonly id: string; readonly why: string }[];
  readonly calls: number;
  /** About what it costs, in US dollars. It is rounded up: the gateway counts tokens its own way. */
  readonly estimateUsd: number;
}

/** The mock costs nothing. Any other model says what it costs, or is not raced. */
const MOCK = "mock/decision-1";

/** A token is three letters or more in English, and a call carries a little of the gateway's own. */
const tokensOf = (job: Job, state: Case["state"]) => Math.ceil((JSON.stringify(state).length + JSON.stringify([job.instructions, job.options]).length) / 3) + 200;
const usdOf = (model: RaceModel, job: Job, c: Case) => tokensOf(job, c.state) * model.usdPerInputToken + model.usdPerCall;

/** A race, planned: what it would ask, and about what that costs. Nothing is called. Or why it may not run. */
export function planRace({
  rule: input,
  cases,
  from,
  models: named,
  exceptions = {},
  sameAs,
}: {
  readonly rule: unknown;
  readonly cases: readonly Case[];
  readonly from: CaseFile["from"];
  readonly models: readonly RaceModel[];
  /** Each model the rule's lines carry a signed exception for, and who signed it. */
  readonly exceptions?: Readonly<Record<string, string>>;
  /** From casesOfRace, when the cases are another race's: the run then says how the two did side by side. */
  readonly sameAs?: SameAs | undefined;
}): { readonly plan: Plan } | { readonly why: string } {
  const rule = parseRule(input);
  if (rule.madeUp) return { why: `${rule.id} is a made-up example. A made-up rule is never raced.` };
  if (rule.acceptedBy === null) return { why: `${rule.id} is a draft. Accept it before you race it.` };
  const job = jobFromRule(rule);
  const options = rule.options.map((o) => o.id);
  if (named.length === 0) return { why: "Name at least one model to race." };
  if (new Set(named.map((m) => m.id)).size !== named.length) return { why: "A model is named twice." };
  // A model no provider of which agrees not to train is dropped before anything is spent, and the plan says why.
  const dropped = named.flatMap((m) => {
    const why = trains(m);
    return why === null ? [] : [{ id: m.id, why }];
  });
  const models = named.filter((m) => trains(m) === null);
  if (models.length === 0) return { why: `${dropped.map((d) => d.why).join(" ")} Nothing was called.` };
  for (const m of models) {
    const why = mayRace(m, from, Object.keys(exceptions));
    if (why) return { why };
  }
  const priceless = models.find((m) => m.id !== MOCK && !(m.usdPerInputToken > 0) && !(m.usdPerCall > 0));
  if (priceless) return { why: `The gateway does not say what ${priceless.id} costs, so no cap would hold. It is not raced.` };
  if (cases.length === 0) return { why: `No case says which of ${rule.id}'s options is right: ${options.join(", ")}.` };
  if (new Set(cases.map((c) => c.id)).size !== cases.length) return { why: "A case is there twice." };
  if (cases.some((c) => !options.includes(c.truth))) return { why: `A case names an option ${rule.id} does not have.` };
  const priced = models.map((m) => ({ ...m, exemptionSignedBy: m.zeroDataRetention === "none" ? exceptions[m.id] : undefined, askedAs: wayFor(formOf(rule), m.id), calls: cases.length, usd: cases.reduce((sum, c) => sum + usdOf(m, job, c), 0) }));
  return {
    plan: {
      rule,
      job,
      words: questionFingerprint(job),
      from,
      cases,
      byOption: Object.fromEntries(options.map((o) => [o, cases.filter((c) => c.truth === o).length])),
      ...(sameAs === undefined ? {} : { sameAs }),
      models: priced,
      dropped,
      calls: priced.reduce((sum, m) => sum + m.calls, 0),
      estimateUsd: priced.reduce((sum, m) => sum + m.usd, 0),
    },
  };
}

/** Runs a planned race, under a cap. Refuses, calling nothing, when the cap is none or under what it states. */
export async function runRace(
  plan: Plan,
  {
    capUsd,
    ask,
    report,
    targets = TARGETS,
    workers = 6,
    now = () => new Date(),
    signal,
    onRow = () => {},
  }: {
    /** The most it may spend, in US dollars. */
    readonly capUsd: number;
    readonly ask: Ask;
    /** Where the run is kept, for the lines' evidence. */
    readonly report: string;
    readonly targets?: Targets;
    readonly workers?: number;
    readonly now?: () => Date;
    readonly signal?: AbortSignal;
    /** Told of each row as it comes, so a run that stops keeps what it paid for. */
    readonly onRow?: (row: RaceRun["rows"][number]) => void;
  },
): Promise<{ readonly run: RaceRun } | { readonly why: string }> {
  if (!Number.isFinite(capUsd) || capUsd < 0) return { why: "Set a cap: the most this race may spend." };
  if (plan.estimateUsd > capUsd) return { why: `It would cost about ${(plan.estimateUsd * 100).toFixed(2)} cents, and its cap is ${(capUsd * 100).toFixed(2)}. Nothing was called.` };

  const money = budget(capUsd);
  const rows: RaceRun["rows"] = [];
  const answeredOnce = new Set<string>();
  // Each case goes to every model before the next case, so the models race side by side, and a race that stops part way
  // leaves them about equally far. Planning's order of Dec 18, on Nate's question of the same day.
  const calls = plan.cases.flatMap((c) => plan.models.map((model) => ({ model, c })));
  // A signal that ran out of time says so by its reason, as AbortSignal.timeout gives it. Any other is a person's.
  const late = () => (signal?.reason as { name?: unknown } | undefined)?.name === "TimeoutError";
  const { stopped, byCap } = await runPool(calls, {
    workers,
    money,
    kindOf: ({ model }) => model.id,
    estimateOf: ({ model, c }) => usdOf(model, plan.job, c),
    halted: () => signal?.aborted === true && (late() ? "Stopped when its time was up." : true),
    call: async ({ model, c }) => {
      const first = !rows.some((r) => r.model === model.id);
      const asked = await ask(model, plan.job, c.state, { zeroDataRetention: model.zeroDataRetention !== "none", askedAs: model.askedAs, signal });
      const { pick, probability, modelId, place } = asked.reading;
      const row = { case: c.id, model: model.id, truth: c.truth, pick, p: probability, ...(plan.rule.form === "rate" ? { place: place ?? null } : {}), usd: asked.costUsd, ms: asked.ms, answeredBy: modelId, error: asked.error };
      rows.push(row);
      onRow(row);
      if (asked.error === null) answeredOnce.add(model.id);
      // An answer with no bill keeps all that was set aside for it, so silence never spends past the cap. A call that
      // failed is counted at its estimate. A model whose first call fails is asked nothing more.
      return { usd: asked.error === null ? asked.costUsd : usdOf(model, plan.job, c), drop: first && asked.error !== null };
    },
  });

  // Kept by model, then by case, whatever order the answers came in: the same answers are the same run, to the last digit.
  const [byModel, byCase] = [plan.models.map((m) => m.id), plan.cases.map((c) => c.id)].map((ids) => new Map(ids.map((id, i) => [id, i]))) as [Map<string, number>, Map<string, number>];
  rows.sort((a, b) => byModel.get(a.model)! - byModel.get(b.model)! || byCase.get(a.case)! - byCase.get(b.case)!);

  const base: Omit<RaceRun, "models"> = {
    kind: "lines-race-run",
    version: 1,
    rule: plan.rule.id,
    ...(plan.rule.form === undefined ? {} : { form: plan.rule.form as "flag" | "rate" }),
    ...(plan.rule.form === "rate" ? { levels: plan.rule.options.map((o) => o.id) } : {}),
    ...(plan.sameAs === undefined ? {} : { sameAs: besideOf(rows, plan.models.map((m) => m.id), plan.rule, plan.sameAs) }),
    words: plan.words,
    mayFile: plan.rule.undo && !plan.rule.outsideEffect,
    askOnly: [...plan.rule.askOnly],
    ranAt: now().toISOString(),
    from: plan.from,
    cases: { ...plan.byOption },
    targets: { ...targets },
    capUsd,
    estimateUsd: plan.estimateUsd,
    spentUsd: rows.reduce((sum, r) => sum + (r.usd ?? 0), 0),
    unbilled: rows.filter((r) => r.error === null && r.usd === null).length,
    stopped,
    rows,
  };
  // What a stopped race spent is spent, so its words say what to do: the true one for what stopped it.
  const finished = plan.models.some((m) => rows.filter((x) => x.model === m.id).length >= plan.cases.length);
  const next = `${finished ? "Only a model that finished may have lines." : "No model finished, so there are no lines."} ${
    byCap ? "The cap stopped it: race fewer models or fewer cases, or give it a higher cap."
    : late() ? "Its time ran out: race fewer models or fewer cases."
    : "A person stopped it: race it again to the end, or with fewer models or fewer cases."
  }`;
  const models = plan.models.map((m) => {
    const raced = readRows(base, { id: m.id, zeroDataRetention: m.zeroDataRetention !== "none", exemptionSignedBy: m.exemptionSignedBy, ...(plan.rule.form === undefined ? {} : { askedAs: m.askedAs }) }, report);
    // Part of a race is not the race: which cases it reached is chance.
    if (raced.asked >= plan.cases.length) return raced;
    const why = stopped !== null ? `It was asked ${raced.asked} of ${plan.cases.length} cases before the race stopped. ${next}` : raced.why;
    const shut = (side: NonNullable<typeof raced.sides>["yes"]) => ({ ...side, line: null, why });
    return { ...raced, line: null, why, ...(raced.sides ? { sides: { yes: shut(raced.sides.yes), no: shut(raced.sides.no) }, letPast: null } : {}) };
  });
  return { run: { ...base, models } };
}
