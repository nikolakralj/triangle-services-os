-- ============================================================
-- Migration 059: who reviewed a research suggestion
-- ============================================================
-- reviewed_by_user_id is a person (auth.users). The owner's assistant badge
-- is not a user. When that badge accepts, edits-and-accepts, or rejects a
-- research suggestion, record the credential name and that the owner had
-- already approved the decision in chat.
--
-- No badge is seeded. The token is minted by the CEO with
-- scripts/create-machine-credential.mjs and is never stored in this repo.
--
-- Idempotent. Safe to re-run.
--
-- DO NOT APPLY THIS FROM A CODING AGENT.
-- Local development and Production share one database. Nikola applies it.
--
-- Roll back, in this order:
--   alter table public.research_suggestions
--     drop column if exists review_basis,
--     drop column if exists reviewed_by_agent;
--   notify pgrst, 'reload schema';

alter table public.research_suggestions
  add column if not exists reviewed_by_agent text;

alter table public.research_suggestions
  add column if not exists review_basis text;

comment on column public.research_suggestions.reviewed_by_agent is
  'Machine credential name when a badge reviewed this row. Null when a person reviewed it (reviewed_by_user_id).';

comment on column public.research_suggestions.review_basis is
  'owner_chat_approval: the owner approved this decision in chat before the badge acted.';

notify pgrst, 'reload schema';
