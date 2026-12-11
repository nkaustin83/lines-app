// rules/order.json: the order each issue's cards open in, one order per project and workflow. Frozen Dec 10, 2026, by
// Nate's answer on brief-card-order: "Type, priority, area: what kind of issue, how urgent, then where". A rule not in
// an order comes after the ones that are. A frozen shape changes only by the engine lane, in one commit, with one line
// in that commit that says what changed and which lane follows.
import { z } from "zod";

const slug = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "lowercase words joined by dashes");

export const OrderSchema = z
  .object({
    kind: z.literal("lines-order"),
    version: z.literal(1),
    about: z.string(),
    orders: z
      .array(
        z
          .object({
            project: slug,
            workflow: slug,
            rules: z.array(slug).refine((ids) => new Set(ids).size === ids.length, { message: "A rule is named twice in an order." }),
          })
          .strict(),
      )
      .refine((os) => new Set(os.map((o) => `${o.project}/${o.workflow}`)).size === os.length, { message: "A project and workflow have two orders." }),
  })
  .strict();

export type Order = z.infer<typeof OrderSchema>;

/** Parses rules/order.json. Throws, naming what is wrong. */
export function parseOrder(input: unknown): Order {
  return OrderSchema.parse(input);
}

/** The rule ids in order for a project and workflow, or an empty list. */
export function orderFor(order: Order, project: string, workflow: string): readonly string[] {
  return order.orders.find((o) => o.project === project && o.workflow === workflow)?.rules ?? [];
}

export function orderJsonSchema(): unknown {
  return z.toJSONSchema(OrderSchema);
}
