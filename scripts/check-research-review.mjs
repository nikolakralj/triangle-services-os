// Research suggestion review: Scout cannot accept its own suggestions.
// triangle_grokbot can, and the row records the credential plus the
// owner's chat approval. Isolated. No env, no database, nothing sent.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import ts from "typescript";

const require = createRequire(import.meta.url);
const root = process.cwd();

function moduleLoader(mocks = {}) {
  const cache = new Map();
  return function load(file) {
    const full = path.resolve(root, file);
    if (cache.has(full)) return cache.get(full);
    const code = ts.transpileModule(fs.readFileSync(full, "utf8"), {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        jsx: ts.JsxEmit.ReactJSX,
        esModuleInterop: true,
      },
    }).outputText;
    const mod = { exports: {} };
    cache.set(full, mod.exports);
    const localRequire = (name) => {
      if (name === "server-only") return {};
      if (name in mocks) return mocks[name];
      if (name.startsWith("@/")) {
        const base = "src/" + name.slice(2);
        if (fs.existsSync(path.resolve(root, base + ".ts"))) return load(base + ".ts");
        if (fs.existsSync(path.resolve(root, base + ".tsx"))) return load(base + ".tsx");
      }
      return require(name);
    };
    new Function("require", "module", "exports", code)(localRequire, mod, mod.exports);
    return mod.exports;
  };
}

function read(rel) {
  return fs.readFileSync(path.resolve(root, rel), "utf8");
}

const SUGGESTION = "11111111-1111-4111-8111-111111111111";
const PERSON = "22222222-2222-4222-8222-222222222222";

const tests = [];
function test(name, fn) {
  tests.push([name, fn]);
}

const policy = moduleLoader()("src/lib/data/research-review.ts");
const catalog = moduleLoader()("src/lib/data/agent-scopes.ts");

const SCOUT = ["research.read", "research.suggestion.create"];
const GROK = ["research.suggestion.review"];

test("Scout's preset cannot review, and the review scope is not a hire preset", () => {
  const scout = catalog.ROLE_PRESETS.find((p) => p.key === "scout");
  assert.deepEqual(scout.scopes, SCOUT);
  assert.equal(scout.scopes.includes(policy.RESEARCH_REVIEW_SCOPE), false);
  assert.equal(
    catalog.ROLE_PRESETS.some((p) => p.scopes.includes(policy.RESEARCH_REVIEW_SCOPE)),
    false,
  );
  const spec = catalog.AGENT_SCOPES.find((s) => s.value === policy.RESEARCH_REVIEW_SCOPE);
  assert.ok(spec);
  assert.deepEqual(spec.suggestedFor, []);
});

test("Scout is refused; the review badge is allowed; propose and review cannot combine", () => {
  for (const tool of policy.REVIEW_TOOLS) {
    assert.equal(policy.machineMayUse(SCOUT, tool), false, tool);
    assert.equal(policy.machineMayUse(GROK, tool), true, tool);
    assert.equal(policy.machineMayUse([...GROK, ...SCOUT], tool), false, tool);
    assert.equal(policy.machineMayUse(["admin"], tool), false, tool);
    assert.match(policy.reviewDenialMessage("triangle_scout", tool), /human decision/);
    assert.match(policy.reviewDenialMessage("triangle_scout", tool), new RegExp(tool));
  }
  assert.equal(policy.machineMayUse(SCOUT, "propose_note"), true);
  assert.equal(policy.machineMayUse(GROK, "propose_note"), false);
  assert.equal(policy.machineMayUse(GROK, "list_research_suggestions"), true);
  assert.equal(policy.machineMayUse(SCOUT, "list_research_suggestions"), true);
  assert.match(
    policy.reviewDenialMessage("triangle_grokbot", "propose_note"),
    /does not include the scope/,
  );
  assert.equal(policy.reviewScopeConflict(SCOUT), null);
  assert.equal(policy.reviewScopeConflict(GROK), null);
  assert.match(policy.reviewScopeConflict([...GROK, policy.RESEARCH_PROPOSE_SCOPE]), /cannot also accept/);
});

test("a badge user id is not written into a person column", () => {
  assert.equal(policy.userIdOrNull(`agent:triangle_grokbot`), null);
  assert.equal(policy.userIdOrNull(PERSON), PERSON);
  assert.equal(policy.agentNameFromUserId(`agent:triangle_grokbot`), "triangle_grokbot");
  assert.equal(policy.agentNameFromUserId(PERSON), null);
});

function scriptedDb(suggestion, opts = {}) {
  const writes = [];
  const svc = {
    from(table) {
      const state = { action: "read" };
      const chain = {
        select() {
          return chain;
        },
        update(payload) {
          state.action = "update";
          writes.push({ table, action: "update", payload });
          return chain;
        },
        insert(payload) {
          state.action = "insert";
          writes.push({ table, action: "insert", payload });
          return chain;
        },
        eq() {
          return chain;
        },
        ilike() {
          return chain;
        },
        limit() {
          return chain;
        },
        maybeSingle() {
          if (state.action === "insert") {
            return Promise.resolve({ data: { id: "final-1" }, error: null });
          }
          return Promise.resolve({ data: suggestion, error: null });
        },
        then(resolve, reject) {
          const error = opts.failAttribution && state.action === "update"
            ? { message: "Could not find the 'reviewed_by_agent' column of 'research_suggestions' in the schema cache" }
            : null;
          return Promise.resolve({ data: null, error }).then(resolve, reject);
        },
      };
      return chain;
    },
  };
  return { svc, writes };
}

function researchApi(suggestion, opts) {
  const db = scriptedDb(suggestion, opts);
  const load = moduleLoader({
    "@/lib/supabase/server": { createServiceSupabaseClient: () => db.svc },
    "@/lib/data/project-packages": { createProjectPackage: async () => ({ id: "pkg" }) },
  });
  return { api: load("src/lib/data/research.ts"), writes: db.writes };
}

const note = {
  id: SUGGESTION,
  org_id: "org-1",
  project_id: "proj-1",
  suggestion_type: "note",
  payload_json: { note_type: "fact", content: "A sourced note." },
  confidence: 80,
  source_url: "https://example.com/source",
  evidence_text: "Quoted evidence from the source page.",
  status: "pending",
  created_by_agent: "triangle_scout",
};

test("a person accept still writes only the person id", async () => {
  const { api, writes } = researchApi(note);
  const result = await api.acceptResearchSuggestion({
    suggestionId: SUGGESTION,
    orgId: "org-1",
    userId: PERSON,
  });
  assert.equal(result.ok, true);
  const update = writes.find((w) => w.action === "update");
  assert.equal(update.payload.reviewed_by_user_id, PERSON);
  assert.equal(update.payload.status, "accepted");
  assert.equal("reviewed_by_agent" in update.payload, false);
  assert.equal("review_basis" in update.payload, false);
});

test("a badge accept records the credential and the chat approval, not a fake user", async () => {
  const { api, writes } = researchApi(note);
  await api.acceptResearchSuggestion({
    suggestionId: SUGGESTION,
    orgId: "org-1",
    userId: "agent:triangle_grokbot",
    reviewedByAgent: "triangle_grokbot",
    reviewBasis: policy.OWNER_CHAT_APPROVAL,
  });
  const update = writes.find((w) => w.action === "update");
  assert.equal(update.payload.reviewed_by_user_id, null);
  assert.equal(update.payload.reviewed_by_agent, "triangle_grokbot");
  assert.equal(update.payload.review_basis, "owner_chat_approval");
  assert.equal(update.payload.status, "accepted");
});

test("edit-and-accept by the badge keeps the same attribution", async () => {
  const { api, writes } = researchApi(note);
  await api.acceptResearchSuggestion({
    suggestionId: SUGGESTION,
    orgId: "org-1",
    userId: "agent:triangle_grokbot",
    editedPayload: { note_type: "fact", content: "Corrected." },
  });
  const update = writes.find((w) => w.action === "update");
  assert.equal(update.payload.status, "edited_and_accepted");
  assert.equal(update.payload.reviewed_by_agent, "triangle_grokbot");
  assert.equal(update.payload.review_basis, "owner_chat_approval");
  assert.deepEqual(update.payload.edited_payload_json, { note_type: "fact", content: "Corrected." });
});

test("a badge reject records the credential and the chat approval", async () => {
  const { api, writes } = researchApi(note);
  await api.rejectResearchSuggestion({
    suggestionId: SUGGESTION,
    orgId: "org-1",
    userId: "agent:triangle_grokbot",
    reason: "The source does not support the company.",
  });
  const update = writes.find((w) => w.action === "update");
  assert.equal(update.payload.status, "rejected");
  assert.equal(update.payload.reviewed_by_user_id, null);
  assert.equal(update.payload.reviewed_by_agent, "triangle_grokbot");
  assert.equal(update.payload.review_basis, "owner_chat_approval");
});

test("a badge accept of a contact does not put the credential into created_by", async () => {
  const contact = {
    ...note,
    suggestion_type: "buyer_contact",
    payload_json: {
      name: "Ada Example",
      company: "Example GmbH",
      email: "ada@example.com",
      role_reason: "Buys the package",
    },
  };
  const { api, writes } = researchApi(contact);
  const result = await api.acceptResearchSuggestion({
    suggestionId: SUGGESTION,
    orgId: "org-1",
    userId: "agent:triangle_grokbot",
  });
  assert.equal(result.finalRecordId, "final-1");
  const insert = writes.find((w) => w.table === "buyer_contacts" && w.action === "insert");
  assert.equal(insert.payload.created_by, null);
  assert.equal(insert.payload.full_name, "Ada Example");
});

test("a badge review names the migration when the attribution columns are missing", async () => {
  const { api } = researchApi(note, { failAttribution: true });
  await assert.rejects(
    () => api.acceptResearchSuggestion({
      suggestionId: SUGGESTION,
      orgId: "org-1",
      userId: "agent:triangle_grokbot",
    }),
    /059_research_suggestion_review\.sql/,
  );
});

test("the tool-call audit keeps the credential and drops the non-user id", async () => {
  const { api, writes } = researchApi(note);
  await api.logAiToolCall({
    orgId: "org-1",
    userId: "agent:triangle_grokbot",
    agentName: "triangle_grokbot",
    toolName: "accept_research_suggestion",
    inputJson: { suggestion_id: SUGGESTION },
    outputJson: {
      output: { ok: true },
      reviewed_by: "triangle_grokbot",
      review_basis: "owner_chat_approval",
    },
    success: true,
  });
  const row = writes.find((w) => w.table === "ai_tool_calls");
  assert.equal(row.payload.user_id, null);
  assert.equal(row.payload.agent_name, "triangle_grokbot");
  assert.equal(row.payload.output_json.reviewed_by, "triangle_grokbot");
  assert.equal(row.payload.output_json.review_basis, "owner_chat_approval");
});

class JsonRes {
  constructor(body) {
    this.body = body;
  }
  async json() {
    return this.body;
  }
}

const calls = [];
let machine = null;
const route = moduleLoader({
  "@/lib/auth/machine": { verifyMachineToken: async () => machine },
  "@/lib/supabase/server": {
    createServiceSupabaseClient: () => ({}),
    requireApiAccess: async () => ({ ok: false, error: "no session" }),
  },
  "@/lib/data/research": {
    acceptResearchSuggestion: async (p) => {
      calls.push(["accept", p]);
      return { ok: true, finalRecordId: "final-1" };
    },
    rejectResearchSuggestion: async (p) => {
      calls.push(["reject", p]);
      return { ok: true };
    },
    createResearchSuggestion: async (p) => {
      calls.push(["propose", p]);
      return { id: "sug" };
    },
    logResearchSource: async () => ({ id: "src" }),
    logAiToolCall: async (p) => {
      calls.push(["audit", p]);
    },
  },
  "next/server": { NextResponse: { json: (body) => new JsonRes(body) } },
})("src/app/api/mcp/route.ts");

function rpc(name, args) {
  return route.POST(new Request("http://localhost/api/mcp", {
    method: "POST",
    headers: { authorization: "Bearer tri_mc_test", "content-type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: { name, arguments: args },
    }),
  }));
}

test("the MCP route refuses Scout and allows the assistant badge", async () => {
  calls.length = 0;
  machine = {
    orgId: "org-1",
    credentialId: "cred-scout",
    name: "triangle_scout",
    scopes: SCOUT,
    agentInstanceId: null,
  };
  for (const name of ["accept_research_suggestion", "reject_research_suggestion", "edit_and_accept_research_suggestion"]) {
    const body = await (await rpc(name, {
      suggestion_id: SUGGESTION,
      reason: "Not this one.",
      edited_payload: { content: "x" },
    })).json();
    assert.equal(body.error.code, -32003);
    assert.match(body.error.message, /triangle_scout/);
    assert.match(body.error.message, /human decision/);
    assert.match(body.error.message, new RegExp(name));
  }
  assert.equal(calls.length, 0);

  machine = {
    orgId: "org-1",
    credentialId: "cred-grok",
    name: "triangle_grokbot",
    scopes: GROK,
    agentInstanceId: null,
  };
  const accepted = await (await rpc("accept_research_suggestion", { suggestion_id: SUGGESTION })).json();
  assert.equal(accepted.result.content[0].type, "text");
  const edited = await (await rpc("edit_and_accept_research_suggestion", {
    suggestion_id: SUGGESTION,
    edited_payload: { content: "Corrected." },
  })).json();
  assert.ok(edited.result);
  const rejected = await (await rpc("reject_research_suggestion", {
    suggestion_id: SUGGESTION,
    reason: "Source does not support it.",
  })).json();
  assert.ok(rejected.result);

  const accepts = calls.filter((c) => c[0] === "accept").map((c) => c[1]);
  assert.equal(accepts.length, 2);
  for (const p of accepts) {
    assert.equal(p.userId, "agent:triangle_grokbot");
    assert.equal(p.orgId, "org-1");
    assert.equal(p.reviewedByAgent, "triangle_grokbot");
    assert.equal(p.reviewBasis, "owner_chat_approval");
  }
  assert.deepEqual(accepts[1].editedPayload, { content: "Corrected." });
  const reject = calls.find((c) => c[0] === "reject")[1];
  assert.equal(reject.reviewedByAgent, "triangle_grokbot");
  assert.equal(reject.reviewBasis, "owner_chat_approval");
  assert.equal(reject.reason, "Source does not support it.");

  const audits = calls.filter((c) => c[0] === "audit").map((c) => c[1]);
  assert.equal(audits.length, 3);
  for (const row of audits) {
    assert.equal(row.agentName, "triangle_grokbot");
    assert.equal(row.userId, "agent:triangle_grokbot");
    assert.equal(row.outputJson.reviewed_by, "triangle_grokbot");
    assert.equal(row.outputJson.review_basis, "owner_chat_approval");
    assert.equal(row.success, true);
  }

  const proposed = await (await rpc("propose_note", {
    project_id: SUGGESTION,
    note_type: "fact",
    content: "Should not be filed.",
    source_url: "https://example.com/source",
    evidence_text: "Quoted evidence that is long enough.",
  })).json();
  assert.equal(proposed.error.code, -32003);
  assert.match(proposed.error.message, /triangle_grokbot/);
  assert.match(proposed.error.message, /does not include the scope/);
  assert.equal(calls.some((c) => c[0] === "propose"), false);
});

test("the migration adds attribution columns and does not seed a token", () => {
  const sql = read("supabase/migrations/059_research_suggestion_review.sql");
  assert.match(sql, /reviewed_by_agent/);
  assert.match(sql, /review_basis/);
  assert.match(sql, /owner_chat_approval/);
  assert.match(sql, /notify pgrst, 'reload schema'/);
  assert.doesNotMatch(sql, /tri_mc_/);
  assert.doesNotMatch(sql, /token_hash/);
  assert.doesNotMatch(sql, /insert into public\.machine_credentials/i);
});

test("minting refuses a badge that both files and reviews", () => {
  const script = read("scripts/create-machine-credential.mjs");
  assert.match(script, /triangle_grokbot/);
  assert.match(script, /research\.suggestion\.review/);
  assert.match(script, /cannot also accept or reject/);
  const hire = read("src/app/api/agents/employees/route.ts");
  assert.match(hire, /reviewScopeConflict/);
  const route = read("src/app/api/mcp/route.ts");
  assert.match(route, /machineMayUse/);
  assert.match(route, /delegatedReview/);
});

let failed = 0;
for (const [name, fn] of tests) {
  try {
    await fn();
    console.log("✓ " + name);
  } catch (err) {
    failed++;
    console.error("✗ " + name);
    console.error(err);
  }
}
if (failed > 0) {
  process.exit(1);
} else {
  console.log("\nAll research-review checks passed.");
}
