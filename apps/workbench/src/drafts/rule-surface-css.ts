// The rule surface's own styles. The shell never styles a draft surface, and the Canvas's shadow root resets what it
// inherits, all but whether the page is light or dark. A system color would follow that and still not be the look's. So
// every color here is one of the look's own --wx tokens, which reach a shadow root and follow the mode.
// src/drafts/contrast.test.ts holds each text at 4.5 to 1 or more, in light and dark.
export const RULE_SURFACE_CSS = `
.rule-draft { display: grid; gap: 14px; padding: 16px; max-width: 46rem; font: 15px/1.45 system-ui, sans-serif; color: var(--wx-text); }
.rule-draft label { display: grid; gap: 6px; font-size: 13px; text-wrap: balance; }
.rule-draft input[type=text], .rule-draft textarea, .rule-draft select { font: inherit; font-size: 16px; padding: 8px 10px; border: 1px solid var(--wx-border-2); border-radius: 6px; background: var(--wx-bg); color: var(--wx-text); min-width: 0; }
.rule-draft textarea { min-height: 4.5rem; resize: vertical; }
.rule-draft fieldset { border: 1px solid var(--wx-border); border-radius: 8px; padding: 10px 12px; display: grid; gap: 10px; margin: 0; min-width: 0; }
.rule-draft legend { font-size: 13px; padding: 0 4px; text-wrap: balance; }
.rule-draft .option { display: grid; grid-template-columns: minmax(0, 12rem) minmax(0, 1fr) auto; gap: 8px; align-items: end; }
.rule-draft .acts { display: flex; gap: 6px; }
.rule-draft .level { grid-template-columns: minmax(0, 9rem) minmax(0, 1fr) auto; }
.rule-draft .row { display: flex; flex-wrap: wrap; gap: 8px 16px; align-items: center; }
.rule-draft .row label { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
.rule-draft input[type=checkbox] { accent-color: var(--wx-accent); }
.rule-draft button { font: inherit; font-size: 14px; padding: 6px 10px; border-radius: 6px; border: 1px solid var(--wx-border-2); background: var(--wx-surface); color: var(--wx-text); }
.rule-draft button:disabled { color: var(--wx-text-2); border-color: var(--wx-border); background: none; cursor: default; }
.rule-draft button:hover:not(:disabled) { border-color: var(--wx-text); }
.rule-draft .note { margin: 0; font-size: 13px; color: var(--wx-text-2); }
@media (max-width: 560px) { .rule-draft .option { grid-template-columns: minmax(0, 1fr); } }
`;
