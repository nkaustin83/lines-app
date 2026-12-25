// What only the owner may do, said to a reader as theirs. To the owner it is so. To an admin or a member it is not: they are told that the owner
// does it. src/ruleset/who-acts.test.ts holds every sentence in src to this, and browser/who-may.spec.ts every one that Rules shows them.
/** Accepting, signing, turning a rule on or off, merging a yes, and answering the Brief are the owner's alone: agents/brief/agent/lib/owner.ts, server/hosted.ts. */
export const TOLD_AS_THEIRS = new RegExp(
  [
    // The Brief asks the owner alone.
    String.raw`\b(?:asks?|asked|brings?) you\b(?! (?:again )?(?:here )?each time)`,
    String.raw`\byou (?:turn|sign|convert|converted|signed|accept|merge|decide|can undo)\b(?! (?:it )?in\b)`,
    String.raw`\byour (?:typed press|taps|yes)\b`,
    String.raw`\byou to merge\b`,
    // Told to do it, with no "you" in the sentence.
    String.raw`\b[Rr]ace (?:it|the rule),? and sign\b`,
    String.raw`(?:^|[.:!?] |["\x60])(?:Merge it|Accept it first|To sign them, open|Look at its last deploy|In Rules, (?:press|convert))\b`,
  ].join("|"),
  "i",
);
