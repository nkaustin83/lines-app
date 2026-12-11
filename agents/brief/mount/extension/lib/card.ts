// What a person is asked. The part of the tool that waits imports this, so it holds nothing of Node's.
export interface Card {
  readonly prompt: string;
  /** The model's pick, when a signed line backs it. */
  readonly lead: string | null;
  readonly options: readonly { readonly id: string; readonly label: string; readonly description?: string }[];
}

export const NONE = "none-of-these";
