# Deploy and release

Updated 15 September 2026. Steps marked **CEO** need a person with the accounts
or the secrets. An AI assistant never does them and never sees the values.

Production: https://triangle-services-os.vercel.app · branch `main` (the
one long-lived branch; Vercel → Settings → Git → Production Branch must say
`main`) · one Supabase database shared by local development, previews and
production.

## How a change reaches production

A push builds a Vercel **preview**. Production changes only when a preview is
promoted (since early September).

1. Run the checks the change needs: `npm run lint`, `npm run check:tenant-identity`,
   `npm run build`, and a signed-in check of what changed.
2. Commit explicit paths — never `git add -A`, other agents keep uncommitted work
   in this checkout — and push.
3. Find the preview built from the commit:
   ```bash
   npx vercel ls -m githubCommitSha=<commit sha>
   ```
4. Check the preview signed in. It reads and writes the live database.
5. Promote it. This changes what everyone sees, so the CEO says yes first:
   ```bash
   npx vercel promote <preview url> --yes
   ```
6. Confirm that https://triangle-services-os.vercel.app/api/version reports the
   commit, then run the checks under *After a release*.

`npm run ship` was written when a push was a release. It waits for production to
report the pushed commit, which does not happen until a promote, so it is not
the release path.

## One-time setup — CEO

```bash
npx vercel login
npx vercel link
```

## Environment variables — CEO

Set them in the **Vercel dashboard** (Project → Settings → Environment
Variables), not on Triangle's own Settings page, for both Production and Preview.
A change takes effect only after a redeploy. `node scripts/push-env-to-vercel.mjs`
copies them from `.env.local` without printing them. Never paste a value into a
chat with any AI.

| Variable | What it does |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` | Database. Without them production answers 503 rather than falling back to demo data. |
| `DEFAULT_ORGANIZATION_ID` | Triangle's organization. |
| `ENCRYPTION_KEY` | Decrypts connected mailbox passwords. Copy the same value everywhere; a new value means every mailbox must reconnect. |
| `OPENAI_API_KEY`, `OPENAI_MODEL` | Default AI. Optional overrides: `OPENAI_RESEARCH_MODEL`, `OPENAI_OUTREACH_MODEL`, `OPENAI_SCOUT_MODEL`, `OPENAI_SUMMARY_MODEL`. |
| `XAI_API_KEY`, `XAI_MISSION_MODEL` | When the key is set, mission steps run inside Triangle use Grok (default `grok-4.6`) instead of OpenAI. Employees on their own bots do not use it. |
| `CRON_SECRET`, `CRON_ORGANIZATION_ID` | Scheduled jobs. Vercel Cron (`vercel.json`) calls `GET /api/job-intake/sync` at 06:00 UTC and `GET /api/agents/cron` at 07:00 UTC. Hobby cannot run a cron more than once a day, so mail is also read every 10 minutes by `.github/workflows/mail-sync.yml`. That workflow needs the same `CRON_SECRET` as a GitHub Actions secret (Settings → Secrets and variables → Actions). Optional, only if Deployment Protection blocks the call: `VERCEL_AUTOMATION_BYPASS_SECRET`. Optional tuning: `AGENT_CRON_BATCH` (default 3), `AGENT_STALL_HOURS` (default 6). |
| `BOT_WAKE_URL_<ROLE>`, `BOT_WAKE_KEY_<ROLE>` | An employee's wake-up routine: its webhook URL and key. `<ROLE>` is the employee's role key in capitals — `PROJECT_RESEARCHER` for Scout, `HR` for Hanna, `INBOX_COORDINATOR` for Bob. Live Bob: `BOT_WAKE_URL_INBOX_COORDINATOR` / `BOT_WAKE_KEY_INBOX_COORDINATOR`. WhatsApp uses the same pairs: `BOT_WAKE_URL_HR` / `BOT_WAKE_KEY_HR` when Hanna's role key is `hr`, `BOT_WAKE_URL_PROJECT_RESEARCHER` / `BOT_WAKE_KEY_PROJECT_RESEARCHER` for Scout, and `BOT_WAKE_URL_INBOX_COORDINATOR` / `BOT_WAKE_KEY_INBOX_COORDINATOR` for Bob. |
| `WHATSAPP_PHONE_NUMBER_ID` | Meta's test phone number id. Required to send. |
| `WHATSAPP_WABA_ID` | WhatsApp Business Account id. When set, webhooks for a different account are ignored. |
| `WHATSAPP_ACCESS_TOKEN` | Graph API token. Required to send. Never a badge, never a person. |
| `WHATSAPP_APP_SECRET` | App secret. The webhook checks `X-Hub-Signature-256` with it. Required for an inbound POST. If it is unset, the route logs an error and returns 503, and the message is not stored. GET verification only needs `WHATSAPP_VERIFY_TOKEN`, so a verified callback can still drop every inbound until this is set. |
| `WHATSAPP_VERIFY_TOKEN` | The string you type in Meta's webhook form. GET verification compares it to `hub.verify_token`. |
| `WHATSAPP_OWNER_NUMBERS` | Comma-separated E.164. These numbers may reach every bot, including ones added later. Set in Vercel, never in the repository. |
| `WHATSAPP_FIELD_NUMBERS` | Comma-separated E.164. These numbers may reach only Hanna, Bob, and Scout. They cannot ask to change the software or to send an email. A number on both lists is the owner. |
| `WHATSAPP_ALLOWED_NUMBERS` | Deprecated. Used only when both lists above are empty. Comma-separated E.164; other inbound numbers are stored and do not wake anyone, and sends to them are refused. Numbers on this fallback list are the field role. Empty, while the two lists above are also empty, means no allowlist. |
| `WHATSAPP_GRAPH_VERSION` | Optional. Defaults to `v25.0`. |
| `WHATSAPP_TEMPLATE_NAME` | Optional. The one approved template name. Outside the 24-hour window, a person may send only this. |
| `WHATSAPP_TEMPLATE_LANGUAGE` | Optional. Template language code. Defaults to `en`. |
| `WHATSAPP_AUTO_SEND` | Unset or `on`: a reply to an owner or field number sends as soon as the employee files it, inside 24 hours, unless it is a refusal. Set to `off` (or `0`, `false`, `no`) to keep every reply as a draft. No deploy is required beyond changing the variable. |
| `MCP_API_KEY`, `MCP_ORGANIZATION_ID`, `MCP_USER_ID` | Legacy static key for the MCP route. It borrows a user id, so it must never count as a person. |
| `IMPORT_API_SECRET`, `EMAIL_WEBHOOK_SECRET`, `ANTHROPIC_API_KEY`, `SCOUT_SEARCH_COUNTRY`, `SCOUT_SEARCH_TIMEZONE` | Legacy or optional. |

Never set `ENABLE_DEMO_MODE` in production: it turns a missing database
configuration into a signed-in demo session.

## Database migrations — CEO approves each one

Migrations live in `supabase/migrations/`. Files on `main` run through
`052_requirement_roles.sql`. Because every environment shares one database,
a migration is applied only after the CEO approves that migration. After any
column or enum change run `NOTIFY pgrst, 'reload schema';`. Never run seed files
against the live organization.

Known applied, 29 September 2026:

- 044–048, including `048_drafts_keep_what_triangle_wrote.sql` (on `main`),
  applied 11–15 September.
- `049_send_from_triangle.sql` (on `main`) applied by 17 September. Open
  PR #27 (not merged) records that: the connected Gmail mailbox has `can_send`
  on, and the Oliver Hall reply was sent from Triangle and recorded. Do not
  apply 049 again.
- `050_mailbox_observe.sql` and `051_mailbox_space.sql` are live on the
  database, applied 17–18 September for open PRs #29 and #28. Their files are
  not on `main`. PRs #28 and #29 both carry a `050_mailbox_observe.sql`; #29
  also carries `051_mailbox_space.sql`.
- `052_requirement_roles.sql` (on `main`) applied 29 September.

## Badges — the CEO mints them

An employee's bot calls Triangle with a badge (`tri_mc_…`). Mint it in your own
terminal, not through an AI and not with a button whose output an AI can read:

```bash
node scripts/create-machine-credential.mjs <name> <scope>[,scope...] [display name] [job title] [emoji]
```

The token is shown once; paste it only into the bot's own configuration. Minting
under a name that already had a badge re-badges the same employee and keeps its
history.

| Scope | Allows |
| --- | --- |
| `mission.work` | Reading and working mission steps, asking colleagues, reporting back |
| `research.read`, `research.suggestion.create` | Reading research context and filing findings. Cannot accept or reject them |
| `research.suggestion.review` | Accept, edit-and-accept, or reject a research suggestion after the owner approved that decision in chat. Never combine it with `research.suggestion.create` |
| `worker.propose` | The CV queue, candidate / availability proposals on a mission, and `POST /api/agent/candidates` |
| `job_intake.ingest` | Sending mailbox messages into Job Intake |

The owner's assistant reviews research suggestions with its own badge,
`triangle_grokbot`, scope `research.suggestion.review` only. Scout stays on
`research.suggestion.create` and cannot accept its own suggestions. Apply
`059_research_suggestion_review.sql` before the first review, or the accept
fails while trying to record who decided. Mint it yourself:

```bash
node scripts/create-machine-credential.mjs triangle_grokbot research.suggestion.review "Grok Bot" "Owner's assistant"
```

The token is printed once. Put it only in the assistant bot's MCP connection
for `triangle-research` (`Authorization: Bearer` against
`https://triangle-services-os.vercel.app/api/mcp`). Do not commit it, do not
paste it into chat, and do not put it in Vercel or in `.env.local` — this
repository is public. Triangle stores only the SHA-256 hash on
`machine_credentials`. There is no new Triangle env var. Do not give this
badge `MCP_API_KEY` or `research.suggestion.create`.

Revoking takes effect immediately, with no redeploy:

```bash
node scripts/create-machine-credential.mjs --revoke <name>
```

A sign-in link for a person is a credential too. Run it yourself and send it over
a channel you trust:

```bash
node scripts/login-link.mjs <email> magiclink
```

Login email setup is in [SMTP_SETUP](SMTP_SETUP.md).

## Putting an employee on its own bot

Scout, Hanna and Bob run on their Grok bots. Bob's code path is bot-owned
(DEV-004); live badges still need the data-fix SQL and these wake env vars.

1. On the bot platform, create the bot's webhook routine and copy its URL and key.
2. **CEO:** add `BOT_WAKE_URL_<ROLE>` and `BOT_WAKE_KEY_<ROLE>` in Vercel for
   Production and Preview, then redeploy. For live Bob (`inbox_coordinator`)
   that is `BOT_WAKE_URL_INBOX_COORDINATOR` and `BOT_WAKE_KEY_INBOX_COORDINATOR`.
   Do not invent a URL — only set what the Grok routine actually issued.
3. **CEO:** mint the badge with `mission.work` plus the role's own scopes, and put
   it in the bot. Give the bot its role file from `agents/`; Triangle sends the
   [mission protocol](../../agents/missions.md), house rules and messaging policy
   with every job. Existing Bob badges: run
   `supabase/data-fixes/2026-09-16-bob-mission-work-scope.sql` after previewing
   (local and production share one database).
4. Scout and Bob are always bot-owned in code. Hanna still needs
   `mission_runtime` set to `bot` in `agent_instances.config`.
5. Assign a mission step (or Ask Bob on Today) and check the step's wake record
   (`constraints.wake`): status `sent`, and the bot starts a run. Bob sends
   nothing.

How mission work flows is in the [workforce model](../../agents/WORKFORCE.md).

## After a release

- `/api/version` reports the promoted commit.
- Sign in; Today shows real data, not demo data.
- Settings shows each connected mailbox as Connected, which proves
  `ENCRYPTION_KEY`.
- The changed screen or route works signed in.
- After a bot change, a new mission step wakes its bot.

## WhatsApp pilot — CEO sets Meta; 055 is applied

Approved 1 October 2026 as the one exception to the P0–P4 freeze, and
continued on 2 October: an allowlisted inbound is routed to Scout (a
contractor, company, or subcontractor list, or research), Bob (a commercial
or client follow-up), or Hanna (people, CVs, availability, roles; unsure
goes to Hanna). Only that employee is woken. Who may reach whom is the
`owner` and `field` roles in `WHATSAPP_SENDERS`
(`src/lib/whatsapp/routing.ts`). The phone numbers are
`WHATSAPP_OWNER_NUMBERS` and `WHATSAPP_FIELD_NUMBERS`, because this
repository is public. The owner role may reach every bot. The field role
may reach only Hanna, Bob, and Scout, and may not ask to change the software
or to send an email. A number on neither list is stored and does not wake
anyone. When both lists are empty, `WHATSAPP_ALLOWED_NUMBERS` is still the
allowlist, and every number on it is the field role. A later bot is one
more object on `WHATSAPP_EMPLOYEES` and its key on the roles who may reach
it. A draft may carry one list document, including
xlsx. No CV or worker profile leaves by WhatsApp — not as a file, and not
as a name, email, phone, or rate in the words. An anonymised bio's facts
(initials, role, tickets, languages, availability) may be written. A reply
to an owner or field number sends itself when `WHATSAPP_AUTO_SEND` is unset
or on, the reply is not a refusal, and the contact's last inbound is inside
24 hours. A list document sends with that reply. Everyone else, and every
refusal, stays a draft a person sends.

1. Nikola applied `supabase/migrations/055_whatsapp_routing.sql` on
   2 October 2026. Do not apply it again. It adds `routed_employee` and
   `route_reason`, the attachment columns (`attachment_filename`,
   `attachment_mime`, `attachment_bucket`, `attachment_path`,
   `attachment_kind`, `attachment_source_table`), and the private
   `whatsapp-drafts` bucket, then reloads the PostgREST schema.
   `routed_employee` is a key pattern, so a later bot does not need another
   migration. 054 creates `whatsapp_messages`; 055 alters that table. A
   coding agent does not apply migrations.
2. In Meta's app, set the callback URL to
   `https://triangle-services-os.vercel.app/api/whatsapp/webhook`, the verify
   token to the same value as `WHATSAPP_VERIFY_TOKEN`, and subscribe to the
   `messages` field.
3. Add the two pilot recipients on the test number.
4. Create one message template for outside the 24-hour window, with no
   parameters, and set `WHATSAPP_TEMPLATE_NAME` to that name. Set
   `WHATSAPP_TEMPLATE_LANGUAGE` to the template's language (default `en`).
   A document cannot ride on that template. Outside 24 hours, a person may
   send it, and Hanna, Bob, or Scout may send it to the owner or the field
   when the draft's `templateName` is exactly that name.
5. Set the WhatsApp variables above in Vercel (Production and Preview) and
   redeploy. `WHATSAPP_APP_SECRET` has to be set or every inbound POST
   returns 503 and is not stored — on 2 October Production had only
   `WHATSAPP_VERIFY_TOKEN`, so the 09:51 inbound was not stored. Hanna's
   wake is `BOT_WAKE_URL_HR` / `BOT_WAKE_KEY_HR` when her role key is `hr`.
   Scout's wake is `BOT_WAKE_URL_PROJECT_RESEARCHER` /
   `BOT_WAKE_KEY_PROJECT_RESEARCHER`. Bob's wake is
   `BOT_WAKE_URL_INBOX_COORDINATOR` / `BOT_WAKE_KEY_INBOX_COORDINATOR`.
6. Set `WHATSAPP_OWNER_NUMBERS` to your number and `WHATSAPP_FIELD_NUMBERS`
   to Ralph's, comma-separated E.164, in Vercel, and redeploy. Do not put
   the numbers in the repository. Until your number is on the owner list, a
   software-change request from it is refused the same way as Ralph's. A
   number on neither list is stored and does not wake anyone.
7. Inbound messages land on the person and the open case. The routed
   employee drafts with `POST /api/agent/whatsapp/drafts` and their badge
   (`tri_mc_…`). Scout may attach one list (`contentBase64`, or
   `storageBucket` + `storagePath` in `documents` or `whatsapp-drafts`):
   csv, pdf, txt, xls, xlsx, doc, or docx. A reply to your number or to a
   field number is sent as it is filed, inside 24 hours, unless
   `WHATSAPP_AUTO_SEND` is `off`. The response is `sent: true` with a
   `wamid` when it went, and `sent: false` with `held` when it stayed a
   draft. You still approve and press Send for anyone else, and for a reply
   that is outside 24 hours (the approved template only, and not a document).
   A request from a field sender to change the software, or to have Bob send
   an email, is stored as a draft for you and wakes nobody; it is not
   auto-sent. When that sender's message does reach Bob, the handoff says the
   requester may not trigger outbound email, and Bob does not send one.

## Send from Triangle — CEO turns it on per mailbox

A person may review, edit and press Send in Triangle (DEV-013). Nothing is
sent until two things are done, both by the CEO:

1. `049_send_from_triangle.sql` is already applied (17 September; open PR #27).
   It added `mail_accounts.can_send` (default false) and `sent_via` /
   `mail_account_id` / `outbound_rfc822_id` on `outreach_drafts`. Do not apply
   it again.
2. Settings → Mailboxes → on **your own** mailbox tick "Let me send from Triangle".
   Only the owner sees the switch; a colleague's mailbox is never a sender.

The message leaves over SMTP with implicit TLS (port 465) using the password
already stored for reading: Gmail and Microsoft accept the same app password on
`smtp.gmail.com` / `smtp.office365.com`; other domains use `mail.<domain>`. A
refused send is written to the refusal ledger and shown as "Not sent. <reason>";
it is never recorded as sent. Employees (AI) have no path to this: `/api/mail/send`
refuses every badge and the MCP key before reading the body.

## Mail from a bot into Job Intake

A bot can send mailbox messages to `POST /api/job-intake/ingest` with a
`job_intake.ingest` badge; the route runs the same pipeline as the IMAP sync
([Job Intake](../reference/JOB_INTAKE.md)). Before trusting a new mail source,
run it and IMAP over the same window and compare:

```sql
select e.provider_message_id, a.provider, l.role_title, l.team_potential
from inbound_emails e
join mail_accounts a on a.id = e.mail_account_id
left join job_leads l on l.inbound_email_id = e.id
order by e.sent_at desc limit 40;
```

Expect no duplicate `provider_message_id` and the same scores for the same
message.
