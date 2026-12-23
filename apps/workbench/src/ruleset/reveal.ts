/**
 * Brings a part of Rules into view, whole, with a little air between it and the slim bar at the top. The bar keeps its own height clear,
 * by the base's keepClear, so without this a panel's frame would touch the bar.
 */
export const reveal = (el: HTMLElement | null): void => {
  if (!el) return;
  el.style.scrollMarginTop = "var(--wx-space-2)";
  el.scrollIntoView({ block: "nearest" });
};
