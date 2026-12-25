// A press that does something: drawn only where the door says that this person may make it. A press that only moves the page, as Cancel or
// Filter, is a Button. browser/who-may.spec.ts makes every press as a member, an admin and the owner, and fails on one that is refused, on one
// that sends anything and did not ask here, and on one it does not know.
import { Button } from "@wxbase/ui";
import type { ComponentProps } from "react";

import type { May, Press } from "./may.ts";

export function Does({ may, press, ...button }: ComponentProps<typeof Button> & { may: May; press: Press }) {
  return may(press) ? <Button data-press={press} {...button} /> : null;
}
