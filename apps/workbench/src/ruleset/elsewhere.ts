// Rules kept in a repo that is not this Lines' own. It runs the rules it was built with, its own repo's, so one written, raced and signed
// anywhere else is run by nothing: shown on the built app on Dec 19, where an ask by key heard "not on". The page says so wherever a
// person would think otherwise, in these words. Whether another repo is to be offered at all is planning's call.
/** The repo the rules are kept in, and this Lines' own. Null where they are one, or where Vercel does not say which is its own. */
export type Elsewhere = { readonly kept: string; readonly own: string };

/** At the top of Rules, New rule and the form: for one whose rules are there already. `mine`: the owner reads it, who alone may do all three. */
export const keptElsewhere = ({ kept, own }: Elsewhere, mine: boolean): string =>
  `Nothing runs these rules. They are kept in ${kept}, and this Lines runs only the rules in its own repo, ${own}. ${mine ? "You" : "The owner"} can write, race and sign them here, but neither the Brief nor an application uses them. Where ${own} has a rule of the same name, that one answers.`;
/**
 * On the setup page, before the repos are listed: where the App goes. README step 2, item 4, says the same, so one who reads both reads one
 * thing. The name is there only where Vercel says it.
 */
export const installOn = (own: string | null): string =>
  `Install the App on this Lines' own repo${own ? `, ${own}` : ""}: the one Vercel made when you pressed Deploy, or the fork you deployed. Your rules are kept there, and Lines runs no others. Install it too on the repo whose issues the Brief reads. That may be the same one, or any other of yours.`;
/** On the setup page, under the picker, before it is kept. */
export const ifKeptElsewhere = ({ kept, own }: Elsewhere): string => `Rules kept in ${kept} can be written, raced and signed, but this Lines runs only the rules in its own repo, ${own}, so neither the Brief nor an application will use them.`;
/** New rule's two choices, there. */
export const WHERE_ELSEWHERE = {
  brief: "The Brief does not ask it, while your rules are kept in another repo.",
  asked: "Nothing runs it by itself, and no application can ask it, while your rules are kept in another repo.",
} as const;
/** In the form's Before you convert it, there. `mine`: the owner reads it, who alone converts. */
export const convertedElsewhere = (mine: boolean): string => `Once ${mine ? "you convert" : "the owner converts"} it, nothing runs it and no application can ask it, while your rules are kept in another repo.`;
/** In Applications. `none`: its own repo has no rule that is on either. */
export const askedElsewhere = (none: boolean): string => `Your rules are kept in another repo, and an application can ask only the rules in this Lines' own.${none ? " None of those is signed and on, so there is nothing to ask." : ""}`;
