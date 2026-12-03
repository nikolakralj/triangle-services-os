// Client-safe: what a badge can be allowed to do, in words a manager can
// judge. Scope names are the contract with the API; these descriptions are
// how someone decides whether to grant one.
//
// Deliberately small. Most scopes are things an agent can do without a human
// in the loop. research.suggestion.review is the exception: it carries a
// decision the owner already made in chat, and it must never sit on the
// badge that filed the suggestion.

export interface ScopeSpec {
  value: string;
  label: string;
  description: string;
  /** Roles that normally carry it, for the hire form's presets. */
  suggestedFor: string[];
}

export const AGENT_SCOPES: ScopeSpec[] = [
  {
    value: "research.read",
    label: "Read project research",
    description:
      "Look at projects, contractor chains and buyer contacts. Read-only — cannot change anything.",
    suggestedFor: ["scout"],
  },
  {
    value: "research.suggestion.create",
    label: "Propose research findings",
    description:
      "File companies, contacts and package opportunities against a project. They land in Approvals; the agent cannot accept its own.",
    suggestedFor: ["scout"],
  },
  {
    value: "research.suggestion.review",
    label: "Review research suggestions",
    description:
      "Accept, correct-and-accept, or reject a research suggestion after the owner has approved that decision in chat. Never grant this to the badge that files suggestions.",
    suggestedFor: [],
  },
  {
    value: "job_intake.ingest",
    label: "Read the job inbox",
    description:
      "Forward recruiter email into Triangle for scoring. Cannot send mail, only bring it in.",
    suggestedFor: ["inbox"],
  },
  {
    value: "mission.work",
    label: "Work own mission and assignment steps",
    description:
      "Pick up and finish the employee's own mission steps and assignments: draft the next commercial move, file what Triangle already knows, ask a colleague, report back. Cannot send external mail by itself — a person still sends.",
    suggestedFor: ["inbox"],
  },
  {
    value: "worker.propose",
    label: "Read CVs and propose people",
    description:
      "Read uploaded CVs, propose people and availability on a mission, and file a batch of candidates for approval. Cannot add anyone to the Talent Pool or mark them available — a human accepts in Approvals.",
    suggestedFor: ["hr"],
  },
];

export const SCOPE_BY_VALUE = new Map(AGENT_SCOPES.map((s) => [s.value, s]));

/** Ready-made jobs, so hiring does not start with a blank form. */
export const ROLE_PRESETS: Array<{
  key: string;
  displayName: string;
  roleTitle: string;
  emoji: string;
  scopes: string[];
  description: string;
}> = [
  {
    key: "hr",
    displayName: "Hanna",
    roleTitle: "Resourcing · reads CVs and keeps the pool current",
    emoji: "👤",
    scopes: ["worker.propose"],
    description:
      "Reads CVs you upload and works out the trade, skills and real certificates behind them.",
  },
  {
    key: "scout",
    displayName: "Scout",
    roleTitle: "Business Development · project researcher",
    emoji: "🔍",
    scopes: ["research.read", "research.suggestion.create"],
    description:
      "Searches the market for projects and contracts that fit your available crews.",
  },
  {
    key: "inbox",
    displayName: "Bob",
    roleTitle: "Commercial Operations · follow-through and mail ingest",
    emoji: "📥",
    scopes: ["job_intake.ingest", "mission.work"],
    description:
      "Turns intelligence into the next commercial move, keeps work moving, and files recruiter mail. Drafts only — cannot send mail.",
  },
];
