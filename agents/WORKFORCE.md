# Triangle workforce model

**Updated:** 3 December 2026

This file explains how runtime business agents fit the actual product. Product
and coding agents must also follow `SOFTWARE_AGENT_INSTRUCTIONS.md`.

## The model

Humans manage Triangle. Agents perform narrow, reviewable jobs. Triangle owns
the truth, permissions, playbooks, assignments, evidence, approvals, outcomes,
and learning.

The AI-employee metaphor is useful for operating the company. It is not the
company's external product category and is never permission to imitate human
authority.

| Company concept | Triangle implementation |
|---|---|
| Employee identity | `agent_instances` — durable and provider-independent |
| Security badge | `machine_credentials` — scoped, revocable, hashed; never the employee identity |
| Brain/workstation | `agent_provider_bindings` — swappable provider/model |
| Job description | role key, machine scopes, and `agents/<role>.md` |
| Company policy | `agents/shared-constitution.md` |
| Assignment | `agent_assignments` with objective, constraints, priority, deadline, and attached domain context |
| Assignment conversation | `assignment_messages` |
| Living domain case | canonical domain record + linked assignments/findings/conversation |
| Quick note | `agent_tasks` |
| Work report | agent inbox result/message and `agent_runs` |
| Manager report | compact domain-case recommendation derived from the work report; worker detail remains auditable |
| Proposal | `agent_findings` or `research_suggestions` |
| Manager sign-off | Approvals. Research suggestions may also be signed off by the owner's assistant badge after a chat approval. Every other transition stays a person |
| Experience | accepted/rejected work plus real commercial/delivery outcomes |
| Hiring | instance + role file + minimum scopes + provider binding + review path |
| Firing | retire instance + revoke credentials; preserve history |

## Delegated research review

`triangle_grokbot` is the owner's assistant, not a fourth employee who decides
alone. Scope `research.suggestion.review` lets that badge accept,
edit-and-accept, or reject a research suggestion after the owner has approved
the decision in chat (3 December 2026). The suggestion records the credential
in `reviewed_by_agent` and `review_basis = owner_chat_approval`. The same
badge cannot file suggestions. Scout cannot hold the scope. Minting and where
the token lives are in `docs/operations/DEPLOY.md`.

## The one memory rule

**The company learns; the provider does not own the learning.**

Canonical knowledge remains in Triangle:

- people, skills, availability, rates, and documents;
- jobs, projects, requirements, buyers, and packages;
- house rules and role playbooks;
- messages actually sent and replies received;
- submissions, mobilization, quality, payment, and margin;
- accepted/rejected proposals and approved lessons.

Agent-side memory and chat history may help continuity, but must be rechecked
against Triangle before any important statement or action.

## Live workforce state

The database currently has three active identities:

### Bob — Inbox Coordinator

- canonical file: `agents/bob.md`;
- moves raw inbox messages into Triangle;
- does not classify, score, reply, archive, or contact anyone;
- value: reliable, idempotent transport into the shared pipeline;
- direction since 14 September: commercial operations (`agents/bob.md`). Badge
  scope `mission.work` plus mail ingest; bot-owned like Scout. Live badges still
  need the data-fix SQL and wake env (DEV-004). Sends nothing.

### Scout — Project Researcher

- canonical file: `agents/scout.md`;
- researches public sources, contractor chains, buyer routes, and work suited
  to attached workers/packages;
- reports evidence-backed findings;
- does not contact anyone or approve its own work. `research.suggestion.review` is not on this badge;
- works on its own Grok bot, woken by Triangle; there is no in-app OpenAI
  stand-in.

### Hanna — resourcing

- active `agent_instances` record, badge `triangle_hr`, scope `worker.propose`;
- canonical role file: `agents/hanna.md`, adopted 3 September 2026;
- reads CVs from `/api/agent/cv-queue` and adds judgement to a pending worker
  proposal. On a mission she files candidates and availability updates through
  `POST /api/agent/missions/{id}/pool`. She can also file up to 50 people at
  once with `POST /api/agent/candidates`; each one stays a pending finding
  until a person accepts it, and a new person stays a candidate. She cannot
  create, update, or accept a worker record, and cannot mark anyone available.
  Availability checks are drafts a person sends.

Her privacy rules are stricter than the other roles because she is the only
employee holding real people's personal data: nothing from a CV leaves
Triangle, she never contacts a candidate, she does not record protected
characteristics, and she does not enrich from outside sources. Scout searches
the open web about companies; Hanna does not do that about people.

Scope changes remain a management decision. `worker.propose` is the whole job.

Since 14 September Hanna works missions on her own Grok bot and may ask
colleagues for work through Triangle. Her wider job in `agents/hanna.md` works
inside the privacy rules above; loosening them is a management decision.

## Assignment is the work object

An assignment expresses an outcome:

- title and objective;
- priority and deadline;
- constraints;
- attached workers, project, or job;
- assigned agent;
- conversation;
- result and state.

Task-first delegation is the long-term UX direction: define the outcome and
context first, then recommend an eligible employee. Do not route a project
research task to Bob or a mailbox-ingest task to Scout.

An assignment result is not automatically a final business record. Results
and findings must enter the relevant domain review/action workflow.

When a human accepts a promising company finding, Triangle may automatically
queue the same employee to continue read-only qualification. That continuation
must be idempotent, carry the company record and expected outcome, and stop at
the human external-action boundary. The purpose is to remove page-to-page
human coordination, not to remove consequential approval. For Scout this is
bot-owned work: Triangle stores it and wakes the bot.

Scout (`project_researcher`) is always bot-owned. There is no in-app OpenAI
stand-in and no stalled-job takeover onto OpenAI. Older `execution_mode:
in_app` Scout rows stay in Scout's inbox; the retired executor does not claim
them.

A mission step runs where its employee lives. By default Triangle's own runner
works it (`execution_mode: in_app`). An employee switched to its own bot
(`agent_instances.config.mission_runtime = "bot"`; Scout always, because there
is no in-app OpenAI stand-in) gets its mission steps as `execution_mode: bot`:
the step waits in the employee's inbox, and Triangle calls the bot's wake-up
webhook (`BOT_WAKE_URL_<ROLE>`, signed with `BOT_WAKE_KEY_<ROLE>`) when the
step is assigned or retried, when a colleague is asked or answers, when Scout
is given non-mission work (`assignment`), when a human posts on the
assignment thread (`human_followup`), and when an outbox event fires
(`client_reply`, `follow_up_due`, `availability_stale`), carrying only the event
and the ids.
The bot reads the mission from `GET /api/agent/missions/:id?assignmentId=…` and writes back
with its badge to `/targets`, `/activity`, `/decisions`, `/plan` and
`/complete`. Every write is refused unless the badge's employee owns the step
and the step is still open, and a plain inbox result cannot close a mission
step. Triangle's runner never takes a bot's step. The bot's own scheduled
inbox check is the backup for a missed wake-up.

## Minimal event outbox

The event outbox records domain events and wakes the owning employee:
- `client_reply` — a client or recruiter replied on outreach or inbound lead
  (wakes Bob/commercial ops).
- `follow_up_due` — a scheduled follow-up date has arrived without response
  (wakes Bob/commercial ops).
- `availability_stale` — a worker or supply partner capacity confirmation
  has reached its 14-day shelf life (wakes Hanna/HR).

Every outbox event is stored canonically in `agent_assignments` with an
idempotency key and `case_type: event_outbox`. Triangle attempts an immediate
webhook wake; the result (`sent`, `failed`, or `not_configured`) is recorded
honestly in the assignment's constraints. Scheduled inbox checks and morning
cron sweeps ensure missed wakes are recovered without duplicate work.

How an employee works is the CEO's to write and Triangle's to keep: standing
instructions per employee (`agent_house_rules`, migration 046), versioned with
who changed them and when. They travel with the work — the inbox response and
every mission payload carry `houseRules`, and Triangle's own worker is handed
the same block — so nothing has to be pasted into a bot's platform and kept in
step by hand. A mission decision is narrower and wins where the two overlap.
Rules are instructions, never permissions: scopes, the finding contract and the
API still decide what an employee may do.

Employees ask each other for work through Triangle, never only in a chat on
their own platform. A request is an assignment with `parent_assignment_id`
and `requested_by_agent_instance_id` (migration 047), in the same mission as
the work it came from, created with `POST /api/agent/missions/:id/delegate`.
Triangle wakes the colleague; when the request finishes, the step that asked
sees it in `requestedWork` and its employee is woken again. It is a graph, not
a pipeline: anyone may ask anyone, requests run in parallel, and nothing in the
schema names an employee. Limits: eight open requests per piece of work, five
deep. The shared protocol every employee follows is `agents/missions.md`,
served with every job. Work done outside Triangle is reported with
`POST /api/agent/reports` and filed on the person, the company and the case.
What an employee may send outside Triangle is a
per-employee `communicationPolicy` — approval-required or forbidden today.

Köster and GOLDBECK are the first verified in-app cases. Their structured
reports, project proposals, assignment conversation, and provider/model/token
audit all remain in Triangle. No contact was performed.

The CEO-facing domain page is the management layer. It shows the recommendation,
commercial path, unknowns, and requested decision. Detailed worker conversation
and evidence stay under audit. A CEO question entered on the case is routed to
the current qualification assignment with its history; it must not attach to a
random older source assignment.

## Agent work lifecycle

```text
human defines outcome and attaches Triangle context
-> Triangle checks role/scopes
-> agent fetches assignment
-> agent researches/processes within role
-> agent reports evidence/result
-> human reviews consequential proposal
-> deterministic domain transition
-> human external action
-> commercial/delivery outcome
-> approved learning
```

Agents may answer follow-up messages without closing the assignment. A
completed/failed assignment can be reopened by a human follow-up and must
retain its conversation.

## Adding another AI employee

Do not add a second generic chat window. Add a narrow employee behind the same
company operating model:

1. define the repeated business outcome and manager who owns it;
2. write `agents/<role>.md` with inputs, outputs, evidence standard, tools,
   forbidden actions, refusal behavior, and quality measures;
3. create one durable `agent_instances` identity;
4. attach a swappable `agent_provider_bindings` brain and minimum-scope badge;
5. register one execution handler for the role: assignment eligibility,
   context loader, agent/tools, structured result schema, proposal writer, and
   manager-report projection;
6. run a testing/probation period on real internal-only assignments;
7. activate only after the manager can measure useful outcomes and safely
   review consequential work;
8. pause or retire the employee and revoke its badge when quality or value
   falls below the role threshold. Preserve its history.

The next runtime refactor, when a second in-app role is actually approved, is
an `AgentRuntimeRegistry` keyed by `role_key` or an explicit execution handler.
Scout does not use an in-app executor; Triangle stores Scout work and wakes
the bot. A registry for remaining in-app roles must dispatch role-specific
context and structured outputs; it must not allow arbitrary agents to browse
every table or write canonical facts.

Likely future roles, added only at their evidence gate:

- Buyer Route Specialist — maps procurement doors and sourced contacts;
- Crew Packager — matches truthful available supply to one requirement;
- Compliance Coordinator — checks document readiness and expiry, without
  making legal judgments;
- Outreach Drafting Employee — drafts from verified case facts; a human sends;
- Delivery Coordinator — monitors milestones, timesheets, exceptions, and
  margin without making commitments.

The CEO continues to use Decision Inbox and short domain manager reports. Role
queues, conversations, and technical traces belong in Workforce and Manager
audit, not on the default CEO surface.

## Hiring gate

Do not hire because a role sounds useful.

A new runtime employee is justified only when:

1. a repeated, measured workload exists;
2. the work has stable inputs and outputs;
3. a current human/agent bottleneck is identified;
4. the role can operate with narrow scopes;
5. a person can review its consequential output;
6. expected time/value exceeds provider cost and management attention;
7. Bob/Scout/current roles are reliable enough that a new role will not hide
   unresolved failures;
8. the active roadmap phase allows it.

Every hire requires:

- one role file in `agents/`;
- constitution reference;
- role key and durable identity;
- provider binding;
- minimum credential scopes;
- stable idempotency behavior;
- inputs, outputs, sources, and evidence;
- forbidden actions and refusal behavior;
- quality/commercial metrics;
- budget/schedule;
- retirement and credential-revocation plan.

No role file means no production role.

## Performance hierarchy

### Business impact

- qualified buyer/procurement conversations influenced;
- concrete requirements/RFQs originated;
- proposals/orders influenced;
- placements/mobilizations influenced;
- paid margin influenced.

### Work quality

- source and evidence accuracy;
- accepted/rejected finding rate;
- buyer-route accuracy;
- useful action rate;
- hallucination/error rate;
- human edit and review burden;
- time saved.

### Technical diagnostics

- runs, duration, retries, failures;
- provider/model and cost;
- tool usage;
- credential/scope errors.

Do not display or optimize technical activity as if it were business impact.
Outcome attribution becomes meaningful only after real outcomes exist.

## Interface progression

### Now

- Workforce roster and assignments;
- assignment conversations and result visibility;
- one Approvals queue;
- company pages as living cases with evidence, responsible AI work, outcome
  gaps, and one persistent follow-up thread;
- Job Intake, Hunter, talent, packages, and delivery records remain domain
  workspaces.

The immediate management view should emphasize real work needing action:
unreviewed demand, drafts ready for human send, follow-ups, packet delivery,
supplier routes, and blockers.

### After commercial proof

- task-first assignment and capability warnings;
- clear ownership/next action/due date;
- role/work queues;
- outcome-linked employee profiles;
- cost/quality evaluation with enough comparable work;
- approved playbook-learning loop.

### After multi-user coordination pain

Consider richer Team/Work/Decisions views or a Collaboration Field only at the
gate in `ROADMAP.md`. A spatial map is not a current need and must never
replace the contract/crew/delivery workflow.

## External product boundary

Triangle must first run its own business on this system and produce repeatable
paid outcomes. If sold externally, the likely product is a vertical
contract-to-crew OS for similar agencies.

Provider-independent workforce foundations are useful optionality. They do not
justify a generic hybrid work OS before paying non-staffing customers prove a
common problem.

## Non-negotiable runtime boundaries

- Triangle is canonical truth.
- Each credential is narrow, revocable, and tied to one role.
- Agents cannot approve their own proposals.
- Agents do not send external communication.
- Agents do not make legal, compliance, worker-status, or price commitments.
- Agents do not share personal data outside Triangle.
- Agents do not silently rewrite playbooks.
- Agents include stable source/idempotency identifiers.
- Failures and out-of-role requests are reported honestly.
- Human approval and real external action remain visible.
