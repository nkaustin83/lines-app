// The rules a spike, a proof, and the tests run: made up, and never anyone's own. So each one passes whatever rules a
// copy of Lines holds, and none can touch a real rule's record.

/** Each in rule.json's shape. */
export const madeUpRuleFiles: readonly unknown[] = [
  {
    "kind": "lines-rule",
    "version": 1,
    "id": "type",
    "question": "Pick the one label that best fits this GitHub issue.",
    "options": [
      {
        "id": "bug",
        "sentence": "Something is broken or behaves the wrong way."
      },
      {
        "id": "enhancement",
        "sentence": "A request for something new, or for something to work better."
      },
      {
        "id": "registry-request",
        "sentence": "A request to add a third-party integration to the registry."
      }
    ],
    "wayOut": null,
    "floor": "ask",
    "undo": true,
    "outsideEffect": false,
    "askOnly": [
      "registry-request"
    ],
    "draftedBy": "made-up-person",
    "acceptedBy": "made-up-person",
    "acceptedAt": "2026-12-07T00:00:00.000Z"
  },
  {
    "kind": "lines-rule",
    "version": 1,
    "id": "priority",
    "question": "Pick how urgent this GitHub issue is.",
    "options": [
      {
        "id": "p0",
        "sentence": "Data is lost or leaked, a secret is exposed, or sessions break with no way around it. Drop other work."
      },
      {
        "id": "p1",
        "sentence": "A main path fails for many people, like deploying, model calls, or approvals, with no easy way around it. Fix it soon."
      },
      {
        "id": "p2",
        "sentence": "Most issues: a bug with a way around it, one setup or provider, the docs or website, or a request. It waits its turn."
      }
    ],
    "wayOut": null,
    "floor": "ask",
    "undo": true,
    "outsideEffect": false,
    "askOnly": [
      "p0"
    ],
    "draftedBy": "made-up-person",
    "acceptedBy": "made-up-person",
    "acceptedAt": "2026-12-07T00:00:00.000Z"
  },
  {
    "kind": "lines-rule",
    "version": 1,
    "id": "area",
    "question": "Pick the part of the app this GitHub issue is about. Pick another-area only when no named area fits.",
    "options": [
      {
        "id": "core",
        "sentence": "The runtime itself: sessions, turns, the agent loop, and its speed, limits, and storage."
      },
      {
        "id": "build",
        "sentence": "Building, bundling, or deploying an agent, and the dev server's snapshots and watchers."
      },
      {
        "id": "tools",
        "sentence": "Defining or running tools, a tool's approval settings included."
      },
      {
        "id": "api",
        "sentence": "The public API or the TypeScript surface, connections defined in code included."
      },
      {
        "id": "hitl",
        "sentence": "Asking a person: approvals, questions, and sign-in prompts."
      },
      {
        "id": "sandbox",
        "sentence": "Sandboxes, and running code in them."
      },
      {
        "id": "subagents",
        "sentence": "Subagents, and handing work to them."
      },
      {
        "id": "channels",
        "sentence": "Channels such as Slack, the web, or MCP."
      },
      {
        "id": "setup",
        "sentence": "Installing it, or starting or setting up a project, with the CLI's setup commands."
      },
      {
        "id": "client",
        "sentence": "The client SDK and the frontend hooks."
      },
      {
        "id": "another-area",
        "sentence": "Some other part of the app: connections, evals, skills, schedules, hooks, the CLI, security, speed, or agent runs."
      }
    ],
    "wayOut": "another-area",
    "floor": "ask",
    "undo": true,
    "outsideEffect": false,
    "askOnly": [
      "another-area"
    ],
    "draftedBy": "made-up-person",
    "acceptedBy": "made-up-person",
    "acceptedAt": "2026-12-07T00:00:00.000Z"
  },
  {
    "kind": "lines-rule",
    "version": 1,
    "id": "has-proof",
    "question": "Pick whether an attachment to this GitHub issue shows the problem the issue reports. An issue that reports no problem does not show one.",
    "options": [
      {
        "id": "shows",
        "sentence": "An attachment shows the problem the issue reports."
      },
      {
        "id": "does-not-show",
        "sentence": "No attachment shows the problem, or the issue reports none."
      }
    ],
    "wayOut": null,
    "floor": "skip",
    "undo": false,
    "outsideEffect": false,
    "askOnly": [],
    "draftedBy": "made-up-person",
    "acceptedBy": "made-up-person",
    "acceptedAt": "2026-12-07T00:00:00.000Z"
  },
  // A Flag and a Rate in the Brief, and one of each that runs only when asked.
  {
    "kind": "lines-rule",
    "version": 1,
    "id": "needs-docs",
    "form": "flag",
    "question": "This GitHub issue asks for a change to the docs.",
    "options": [
      {
        "id": "yes",
        "sentence": "The docs are wrong, missing, or hard to follow."
      },
      {
        "id": "no",
        "sentence": "It is about the app itself, and the docs can stay as they are."
      }
    ],
    "wayOut": null,
    "floor": "ask",
    "undo": true,
    "outsideEffect": false,
    "askOnly": [],
    "draftedBy": "made-up-person",
    "acceptedBy": "made-up-person",
    "acceptedAt": "2026-12-07T00:00:00.000Z"
  },
  {
    "kind": "lines-rule",
    "version": 1,
    "id": "effort",
    "form": "rate",
    "question": "How much work does this GitHub issue ask for?",
    "options": [
      {
        "id": "small",
        "sentence": "An hour or two, in one place."
      },
      {
        "id": "medium",
        "sentence": "A day or two, in a few places."
      },
      {
        "id": "large",
        "sentence": "A week or more, or a new part of the app."
      }
    ],
    "wayOut": null,
    "floor": "ask",
    "undo": true,
    "outsideEffect": false,
    "askOnly": [],
    "draftedBy": "made-up-person",
    "acceptedBy": "made-up-person",
    "acceptedAt": "2026-12-07T00:00:00.000Z"
  },
  {
    "kind": "lines-rule",
    "version": 1,
    "id": "shows-secret",
    "form": "flag",
    "question": "This GitHub issue shows a secret, such as a key or a password.",
    "options": [
      {
        "id": "yes",
        "sentence": "A key, a password, or a token can be read in it."
      },
      {
        "id": "no",
        "sentence": "Nothing in it would let anyone in."
      }
    ],
    "wayOut": null,
    "floor": "ask",
    "undo": true,
    "outsideEffect": false,
    "askOnly": [],
    "draftedBy": "made-up-person",
    "acceptedBy": "made-up-person",
    "acceptedAt": "2026-12-07T00:00:00.000Z"
  },
  // Its levels are named 3, 2, 1, lowest first, which a record would put in number order.
  {
    "kind": "lines-rule",
    "version": 1,
    "id": "severity",
    "form": "rate",
    "question": "How bad is what this GitHub issue reports?",
    "options": [
      {
        "id": "3",
        "sentence": "It is a nuisance, and work goes on."
      },
      {
        "id": "2",
        "sentence": "It stops one person's work."
      },
      {
        "id": "1",
        "sentence": "It stops everyone's work."
      }
    ],
    "wayOut": null,
    "floor": "ask",
    "undo": true,
    "outsideEffect": false,
    "askOnly": [],
    "draftedBy": "made-up-person",
    "acceptedBy": "made-up-person",
    "acceptedAt": "2026-12-07T00:00:00.000Z"
  }
];

/** The ones a made-up Brief runs, in card order. The rest run only when asked. */
export const madeUpBriefRules: readonly string[] = ["type", "priority", "area", "has-proof", "needs-docs", "effort"];

/** What each does, as its labels.json would say. */
export const madeUpRuleTypes: Readonly<Record<string, string>> = {"type": "label", "priority": "label", "area": "label", "has-proof": "mark", "needs-docs": "label", "effort": "label", "shows-secret": "mark", "severity": "label"};
