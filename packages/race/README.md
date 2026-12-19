# The race

Run decision models on your own labeled cases, and see how often each is right and where its two lines would sit.

```sh
pnpm lines race type --cases mine --models typesafe-ai/jev-1.14.0
```

That says what it would cost and calls nothing. Add `--go --cap 0.25` to run it, and it stops before it spends more than 25 cents. A race's models keep nothing they are sent. A model that does is refused, unless you made an exception for it, for that rule: `lines except <rule> --model <id>`, typed by you, kept in `rules/<rule>/exceptions.json`. Even then it is refused on private cases, and races only cases marked public or made up. Every call also asks that nothing it sends is trained on, and an exception never changes that. A model the Gateway lists with no provider that agrees is dropped from the race before any call, and the plan says so: pick another model.

## Where cases come from

- **Your repo's closed issues:** `pnpm lines cases from owner/name`. An issue is a case when it carries exactly one label that names one of your rule's options. For a private repo, set `GITHUB_TOKEN`. A label Lines put there itself counts too, so race on issues from before it ran, or ones a person has looked at.
- **Your taps in the Brief:** `pnpm lines cases taps`.
- **A file you write,** such as `cases/mine.json`:

```json
{
  "kind": "lines-cases",
  "from": "private",
  "cases": [
    { "id": "1", "title": "Checkout fails on Safari", "body": "Since the last release.", "picks": { "type": "bug" } },
    { "id": "2", "title": "A dark theme", "labels": ["enhancement"] }
  ]
}
```

For a Flag, a case's answer is `yes` or `no`. For a Rate, it is a level's name.

`picks` says which option is right, for each rule by its name. `labels` does the same for any rule one of them names an option of. `from` is `public`, `private`, or `made-up`.

When a repo's labels are not your options, `rules/<rule>/cases.json` folds one into the other:

```json
{ "kind": "lines-case-labels", "version": 1, "fold": { "defect": "bug" } }
```

A Flag almost always needs one, since its answers are yes and no. This makes a `bug` label a yes:

```json
{ "kind": "lines-case-labels", "version": 1, "fold": { "bug": "yes", "enhancement": "no" } }
```

- **Another rule's race:** `pnpm lines race is-bug --same-as type --models vendor/model`. It uses the very cases `type` was last raced on. The right answers are the ones that race recorded. Each issue's words are read from GitHub again, so it needs `GITHUB_TOKEN`, and some may have been edited since. The report sets the two rules side by side on the cases both answered.

Cases are people's words. They stay in `cases/`, which git ignores, and nothing a race writes holds a word of one.

## Where the lines sit

- **The call line:** the lowest score where the cases above it are at least 90 percent right, with 30 or more of them.
- **The file line:** the same at 95 percent, with 100 or more, and only for a rule that can be undone.

A **Flag** has the two lines for yes, and the two for no, each measured on the cases it answered that way. At or above no's file line it does nothing and does not ask you, so the race says how many real yeses that would have let past. You may sign one side and not the other. A side with too few cases says about how many more it needs.

A **Rate** has one pair. Only the exact level counts as right, and the race says how far off the wrong ones were, and which way.

Both are read by the lowest the rate could really be, so a few lucky cases never draw a line. A rule whose models reach neither keeps asking. To sign what a race proposes: `pnpm lines sign <rule>`.
