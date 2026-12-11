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
  }
];

/** What each does, as its labels.json would say. */
export const madeUpRuleTypes: Readonly<Record<string, string>> = {"type": "label", "priority": "label", "area": "label", "has-proof": "flag"};
