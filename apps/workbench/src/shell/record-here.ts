// What the page on the stage is about, by its address, as the base writes it there. Null where no record is open.
import type { Pointer } from "@wxbase/contracts";

export function recordHere({ search }: Pick<Location, "search">): Pointer | null {
  const at = new URLSearchParams(search);
  const [app, type, ...rest] = (at.get("layout") === "record" ? (at.get("of") ?? "") : "").split("/");
  const id = rest.join("/");
  return app && type && id ? { app, type, id } : null;
}
