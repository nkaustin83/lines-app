// Leaving a panel that holds something a person would lose, Phase J: a key is shown once. The panel says what asks first, and whatever
// takes the person away from it goes through here. With nothing held, it goes at once.
type Asks = (go: () => void) => void;
let holds: Asks | null = null;

/** While a panel holds something. It gives back what lets go. */
export function askBeforeLeaving(asks: Asks): () => void {
  holds = asks;
  return () => {
    if (holds === asks) holds = null;
  };
}
export const leave = (go: () => void): void => (holds ? holds(go) : go());
