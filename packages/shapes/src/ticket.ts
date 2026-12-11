// A ticket: one proposed action. Frozen Dec 8, 2026, at the end of the engine's step 5.
//
// A frozen shape changes only by the engine lane, in one commit, with one line in that commit that says what
// changed and which lane follows. The test holds it: frozen/ticket.schema.json must equal this schema.
//
// Cards, the call log's readers, and the workbench read tickets, so a ticket says rule, never job.
import { z } from "zod";

const slug = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "lowercase words joined by dashes");
const share = z.number().min(0).max(1);
const when = z.iso.datetime();

export const TicketSchema = z
  .object({
    /** `apply` takes this id and nothing else. */
    id: z.string().regex(/^tkt_[a-f0-9]{24}$/, "a ticket id"),
    /** Tickets from one decision share it. Applying one supersedes the rest. */
    decisionId: z.string().regex(/^dec_[a-f0-9]{24}$/, "a decision id"),
    /** The rule's id. */
    rule: slug,
    /** What the action touches, such as owner/repo#12. Fixed when the ticket is made. */
    subject: z.string().regex(/^[\w.-]+\/[\w.-]+#\d+$/, "owner/repo#number"),
    /** The option this ticket applies. */
    pick: slug,
    /** 0 is the top pick, then the short list. On an "ask" floor, every option in the rule's order. */
    rank: z.number().int().nonnegative(),
    /** This option's own probability, as the model gave it. Null on the floor, or when the model gave none. */
    probability: share.nullable(),
    /** The vendor's confidence in the decision. Null on the floor, or when the vendor gave none. */
    confidence: z.number().finite().nullable(),
    band: z.enum(["sure", "likely", "unsure"]),
    /** True when the rule fell to its floor: no signed line, a missing number, or a model mismatch. */
    floor: z.boolean(),
    undo: z.boolean(),
    outsideEffect: z.boolean(),
    /** The model id that answered. Null when no model answered. */
    modelId: z.string().min(1).nullable(),
    createdAt: when,
    state: z.enum(["open", "applied", "undone", "superseded"]),
    appliedBy: z.string().min(1).optional(),
    appliedAt: when.optional(),
    undoneBy: z.string().min(1).optional(),
    undoneAt: when.optional(),
    /** Present, and true, only on a made-up example. A made-up ticket never applies. */
    madeUp: z.literal(true).optional(),
  })
  .strict()
  .superRefine((t, ctx) => {
    if (t.floor && (t.probability !== null || t.confidence !== null)) {
      ctx.addIssue({ code: "custom", path: ["floor"], message: "A ticket on the floor carries no numbers." });
    }
    if ((t.appliedBy === undefined) !== (t.appliedAt === undefined)) {
      ctx.addIssue({ code: "custom", path: ["appliedAt"], message: "Who applied it and when go together." });
    }
    if ((t.undoneBy === undefined) !== (t.undoneAt === undefined)) {
      ctx.addIssue({ code: "custom", path: ["undoneAt"], message: "Who undid it and when go together." });
    }
    if ((t.state === "applied" || t.state === "undone") && t.appliedBy === undefined) {
      ctx.addIssue({ code: "custom", path: ["state"], message: `A ticket that is ${t.state} names who applied it.` });
    }
    if (t.state === "undone" && t.undoneBy === undefined) {
      ctx.addIssue({ code: "custom", path: ["state"], message: "An undone ticket names who undid it." });
    }
  });

export type Ticket = z.infer<typeof TicketSchema>;
export type TicketState = Ticket["state"];

/** Parses a ticket. Throws, naming what is wrong, when it breaks the shape. */
export function parseTicket(input: unknown): Ticket {
  return TicketSchema.parse(input);
}

/** The shape as JSON Schema. Refinements are checked by parseTicket. */
export function ticketJsonSchema(): unknown {
  return z.toJSONSchema(TicketSchema);
}
