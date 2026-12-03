// Who may accept, edit-and-accept, or reject a research suggestion.
//
// Scout files suggestions. The same badge must not approve them. The owner's
// assistant (triangle_grokbot) may, and only after the owner has approved that
// decision in chat. The API cannot see the chat. The scope is the grant, and
// every such review is stamped owner_chat_approval so the row says why a
// badge was allowed to decide.

export const RESEARCH_REVIEW_SCOPE = "research.suggestion.review";
export const RESEARCH_PROPOSE_SCOPE = "research.suggestion.create";
export const RESEARCH_READ_SCOPE = "research.read";

/** Written on research_suggestions.review_basis and on the ai_tool_calls row. */
export const OWNER_CHAT_APPROVAL = "owner_chat_approval";

export const REVIEW_TOOLS = new Set([
  "accept_research_suggestion",
  "reject_research_suggestion",
  "edit_and_accept_research_suggestion",
]);

// Tools absent from this map are never available to a machine badge.
// Review tools are handled first and are not implied by admin or by propose.
const TOOL_SCOPE: Record<string, string> = {
  get_project: RESEARCH_READ_SCOPE,
  get_research_context: RESEARCH_READ_SCOPE,
  list_projects: RESEARCH_READ_SCOPE,
  list_chain_nodes: RESEARCH_READ_SCOPE,
  list_buyer_contacts: RESEARCH_READ_SCOPE,
  list_project_notes: RESEARCH_READ_SCOPE,
  list_research_sources: RESEARCH_READ_SCOPE,
  list_research_suggestions: RESEARCH_READ_SCOPE,
  log_research_source: RESEARCH_PROPOSE_SCOPE,
  propose_chain_node: RESEARCH_PROPOSE_SCOPE,
  propose_buyer_contact: RESEARCH_PROPOSE_SCOPE,
  propose_package_opportunity: RESEARCH_PROPOSE_SCOPE,
  propose_note: RESEARCH_PROPOSE_SCOPE,
};

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function machineMayUse(scopes: string[], toolName: string): boolean {
  if (REVIEW_TOOLS.has(toolName)) {
    return (
      scopes.includes(RESEARCH_REVIEW_SCOPE) &&
      !scopes.includes(RESEARCH_PROPOSE_SCOPE)
    );
  }
  const needed = TOOL_SCOPE[toolName];
  if (!needed) return false;
  if (scopes.includes("admin")) return true;
  if (scopes.includes(needed)) return true;
  return (
    needed === RESEARCH_READ_SCOPE &&
    (scopes.includes(RESEARCH_PROPOSE_SCOPE) ||
      scopes.includes(RESEARCH_REVIEW_SCOPE))
  );
}

export function reviewDenialMessage(name: string, toolName: string): string {
  const head = `Credential "${name}" is not allowed to use ${toolName}.`;
  if (REVIEW_TOOLS.has(toolName)) {
    return `${head} Accepting or rejecting suggestions is a human decision.`;
  }
  return `${head} This badge does not include the scope that tool requires.`;
}

/** A badge that files suggestions cannot also decide them. */
export function reviewScopeConflict(scopes: string[]): string | null {
  if (
    scopes.includes(RESEARCH_REVIEW_SCOPE) &&
    scopes.includes(RESEARCH_PROPOSE_SCOPE)
  ) {
    return "A badge that files suggestions cannot also accept or reject them.";
  }
  return null;
}

/** auth.users id, or null when the caller is a badge (`agent:<name>`) or junk. */
export function userIdOrNull(userId: string | null | undefined): string | null {
  if (!userId || !UUID_RE.test(userId)) return null;
  return userId;
}

/** Credential name carried as `agent:<name>` by the MCP route. */
export function agentNameFromUserId(
  userId: string | null | undefined,
): string | null {
  if (!userId?.startsWith("agent:")) return null;
  const name = userId.slice("agent:".length).trim();
  return name || null;
}
