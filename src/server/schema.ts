import { bigint, boolean, integer, jsonb, pgTable, primaryKey, serial, text, timestamp } from "drizzle-orm/pg-core";
import type { AiStatus, Channel, FindingStatus, Lane, MemberType, Product, Role, Severity, Status } from "@/lib/domain";
import type { Hit, Verdict } from "@/lib/evals";
import type { Basis, Check, Policy, PolicySource, PolicyStatus } from "@/lib/rules";

const ts = (name: string) => timestamp(name, { withTimezone: true });

export const submissions = pgTable("submissions", {
  id: serial("id").primaryKey(),
  title: text("title").notNull(),
  product: text("product").$type<Product>().notNull(),
  channel: text("channel").$type<Channel>().notNull(),
  partnerId: text("partner_id"),
  assetUrl: text("asset_url"),
  submittedBy: text("submitted_by").notNull(),
  assignee: text("assignee"),
  status: text("status").$type<Status>().notNull().default("in_review"),
  currentVersion: integer("current_version").notNull().default(1),
  riskScore: integer("risk_score").notNull().default(0),
  lane: text("lane").$type<Lane>().notNull().default("standard"),
  goLiveAt: ts("go_live_at"),
  createdAt: ts("created_at").notNull().defaultNow(),
  /** When the current version entered the queue. */
  submittedAt: ts("submitted_at").notNull().defaultNow(),
  dueAt: ts("due_at").notNull(),
  decidedAt: ts("decided_at"),
});

export const versions = pgTable("versions", {
  id: serial("id").primaryKey(),
  submissionId: integer("submission_id").notNull().references(() => submissions.id),
  number: integer("number").notNull(),
  body: text("body").notNull(),
  aiStatus: text("ai_status").$type<AiStatus>().notNull(),
  aiStartedAt: ts("ai_started_at"),
  /** What the AI check ran on. Null if it hasn't finished, or ran before this was recorded. */
  aiModel: text("ai_model"),
  /** The library revision this was last screened against. */
  libraryRevision: integer("library_revision").notNull().default(0),
  createdAt: ts("created_at").notNull().defaultNow(),
});

/** An image the copy came from. It has no version until the submission is sent. */
export const posters = pgTable("posters", {
  id: serial("id").primaryKey(),
  uploadedBy: text("uploaded_by").notNull(),
  versionId: integer("version_id").references(() => versions.id),
  type: text("type").notNull(),
  /** Base64. */
  data: text("data").notNull(),
  /** What the AI read in it. Null if it couldn't. */
  text: text("text"),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const findings = pgTable("findings", {
  id: serial("id").primaryKey(),
  versionId: integer("version_id").notNull().references(() => versions.id),
  source: text("source").$type<"rules" | "ai">().notNull(),
  ruleId: text("rule_id").notNull(),
  policyVersion: integer("policy_version"),
  severity: text("severity").$type<Severity>().notNull(),
  title: text("title").notNull(),
  quote: text("quote"),
  rationale: text("rationale").notNull(),
  suggestion: text("suggestion").notNull(),
  citation: text("citation").notNull(),
  status: text("status").$type<FindingStatus>().notNull().default("open"),
  resolution: text("resolution"),
});

/** Append-only. The API has no route that updates or deletes these, and a trigger blocks it too. */
export const events = pgTable("events", {
  id: serial("id").primaryKey(),
  submissionId: integer("submission_id").notNull().references(() => submissions.id),
  version: integer("version").notNull(),
  actor: text("actor").notNull(),
  type: text("type").notNull(),
  detail: text("detail").notNull().default(""),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const policies = pgTable("policies", {
  id: text("id").primaryKey(),
  version: integer("version").notNull().default(1),
  status: text("status").$type<PolicyStatus>().notNull(),
  source: text("source").$type<PolicySource>().notNull(),
  severity: text("severity").$type<Severity>().notNull(),
  title: text("title").notNull(),
  requirement: text("requirement").notNull(),
  suggestion: text("suggestion").notNull(),
  citation: text("citation").notNull(),
  products: jsonb("products").$type<Product[]>().notNull(),
  channels: jsonb("channels").$type<Channel[]>().notNull(),
  check: text("check_type").$type<Check>().notNull(),
  phrases: jsonb("phrases").$type<string[]>().notNull(),
  basis: jsonb("basis").$type<Basis[]>().notNull().default([]),
  /** Laws this rests on that changed since someone last checked it. Only a sync adds to it, and only a reviewer clears it. */
  lawChanged: jsonb("law_changed").$type<string[]>().notNull().default([]),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

/** Append-only, like events. The latest id doubles as the library's revision number. */
export const policyVersions = pgTable("policy_versions", {
  id: serial("id").primaryKey(),
  policyId: text("policy_id").notNull().references(() => policies.id),
  version: integer("version").notNull(),
  snapshot: jsonb("snapshot").$type<Policy>().notNull(),
  note: text("note").notNull(),
  actor: text("actor").notNull(),
  createdAt: ts("created_at").notNull().defaultNow(),
});

/** The official text of each law in src/lib/sources.ts, as last fetched. */
export const laws = pgTable("laws", {
  id: text("id").primaryKey(),
  text: text("text").notNull(),
  url: text("url").notNull(),
  amendedOn: text("amended_on"),
  asOf: text("as_of"),
  upcoming: text("upcoming"),
  /** When the text was last fetched successfully. */
  checkedAt: ts("checked_at").notNull(),
  /** When a sync last found different words. Null if it never has. */
  changedAt: ts("changed_at"),
  /** Why the latest attempt failed. The text above is then the last good copy. */
  error: text("error"),
  /** Where the AI's suggestions for this law have got to. Null if it was never asked. */
  draftStatus: text("draft_status").$type<"pending" | "done" | "failed">(),
  draftStartedAt: ts("draft_started_at"),
});

/** Append-only: every wording of a law this library has held. */
export const lawVersions = pgTable("law_versions", {
  id: serial("id").primaryKey(),
  lawId: text("law_id").notNull(),
  text: text("text").notNull(),
  amendedOn: text("amended_on"),
  fetchedAt: ts("fetched_at").notNull(),
});

export const lawSyncs = pgTable("law_syncs", {
  id: serial("id").primaryKey(),
  trigger: text("trigger").$type<"weekly" | "manual">().notNull(),
  actor: text("actor").notNull(),
  startedAt: ts("started_at").notNull().defaultNow(),
  finishedAt: ts("finished_at"),
  checked: integer("checked").notNull().default(0),
  changed: integer("changed").notNull().default(0),
  failed: integer("failed").notNull().default(0),
  error: text("error"),
});

/** Federal Register rules and proposals that touch the watched regulations. */
export const lawNotices = pgTable("law_notices", {
  id: text("id").primaryKey(),
  title: text("title").notNull(),
  type: text("type").notNull(),
  url: text("url").notNull(),
  publishedOn: text("published_on").notNull(),
  effectiveOn: text("effective_on"),
  cfr: text("cfr").notNull(),
});

/** Whether the AI has looked for a gap in the library after a submission was sent back and then approved. */
export const lessons = pgTable("lessons", {
  submissionId: integer("submission_id").primaryKey().references(() => submissions.id),
  draftStatus: text("draft_status").$type<"pending" | "done" | "failed">().notNull(),
  draftStartedAt: ts("draft_started_at").notNull(),
});

/** What the AI thinks a law, or a review, means for the library. Nothing here takes effect until a reviewer approves it. */
export const lawSuggestions = pgTable("law_suggestions", {
  id: serial("id").primaryKey(),
  /** One of these two says where it came from. */
  lawId: text("law_id"),
  submissionId: integer("submission_id").references(() => submissions.id),
  /** The reviewer's own words it rests on, when it came from a review. */
  evidence: text("evidence"),
  kind: text("kind").$type<"update" | "keep" | "new">().notNull(),
  /** Null for a new policy, until it's approved. */
  policyId: text("policy_id").references(() => policies.id),
  policyVersion: integer("policy_version"),
  /** Null when the policy still fits. */
  proposed: jsonb("proposed").$type<Omit<Policy, "id" | "version">>(),
  reason: text("reason").notNull(),
  status: text("status").$type<"open" | "approved" | "dismissed" | "replaced">().notNull().default("open"),
  note: text("note").notNull().default(""),
  resolvedBy: text("resolved_by"),
  resolvedAt: ts("resolved_at"),
  createdAt: ts("created_at").notNull().defaultNow(),
});

/** Append-only: who confirmed a policy still fits after the law under it changed. */
export const lawReviews = pgTable("law_reviews", {
  id: serial("id").primaryKey(),
  policyId: text("policy_id").notNull().references(() => policies.id),
  lawIds: jsonb("law_ids").$type<string[]>().notNull(),
  policyVersion: integer("policy_version").notNull(),
  actor: text("actor").notNull(),
  note: text("note").notNull(),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const evalRuns = pgTable("eval_runs", {
  id: serial("id").primaryKey(),
  dataset: text("dataset").notNull(),
  /** The ads in the dataset when the run started, so later changes to it don't rewrite this run. */
  caseIds: jsonb("case_ids").$type<string[]>().notNull(),
  /** Null when only the wording checks ran. */
  model: text("model"),
  libraryRevision: integer("library_revision").notNull(),
  status: text("status").$type<"running" | "finished" | "stopped">().notNull(),
  startedBy: text("started_by").notNull().references(() => user.id),
  startedAt: ts("started_at").notNull().defaultNow(),
  /** When work last started: later than startedAt if someone resumed the run. */
  activeSince: ts("active_since").notNull().defaultNow(),
  finishedAt: ts("finished_at"),
});

/** One row per ad checked: either a verdict or the reason it failed. */
export const evalResults = pgTable("eval_results", {
  runId: integer("run_id").notNull().references(() => evalRuns.id),
  caseId: text("case_id").notNull(),
  hits: jsonb("hits").$type<Hit[]>().notNull(),
  verdict: text("verdict").$type<Verdict>(),
  error: text("error"),
}, (t) => [primaryKey({ columns: [t.runId, t.caseId] })]);

// ---- Better Auth. Property names are fixed by the library. ----

export const user = pgTable("users", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  role: text("role").$type<Role>().notNull().default("submitter"),
  type: text("member_type").$type<MemberType>(),
  partnerId: text("partner_id"),
  owner: boolean("owner").notNull().default(false),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

/** Append-only, like events: who was given which role, and by whom. */
export const memberChanges = pgTable("member_changes", {
  id: serial("id").primaryKey(),
  userId: text("user_id").notNull(),
  actor: text("actor").notNull(),
  detail: text("detail").notNull(),
  createdAt: ts("created_at").notNull().defaultNow(),
});

/** Append-only: every choice of screening model. The latest one is in force. */
export const aiSettings = pgTable("ai_settings", {
  id: serial("id").primaryKey(),
  model: text("model").notNull(),
  actor: text("actor").notNull(),
  createdAt: ts("created_at").notNull().defaultNow(),
});

/** When each person used ObsequioGPT, to limit it. The questions themselves aren't kept. */
export const askLog = pgTable("ask_log", {
  id: serial("id").primaryKey(),
  userId: text("user_id").notNull(),
  createdAt: ts("created_at").notNull().defaultNow(),
});

/** A link the owner sends to one person, which sets what they join as. */
export const invites = pgTable("invites", {
  id: serial("id").primaryKey(),
  tokenHash: text("token_hash").notNull().unique(),
  email: text("email").notNull(),
  role: text("role").$type<Role>().notNull(),
  type: text("member_type").$type<MemberType>(),
  partnerId: text("partner_id"),
  createdBy: text("created_by").notNull(),
  createdAt: ts("created_at").notNull().defaultNow(),
  expiresAt: ts("expires_at").notNull(),
  acceptedAt: ts("accepted_at"),
  acceptedBy: text("accepted_by"),
  cancelledAt: ts("cancelled_at"),
});

export const session = pgTable("sessions", {
  id: text("id").primaryKey(),
  token: text("token").notNull().unique(),
  userId: text("user_id").notNull().references(() => user.id),
  expiresAt: ts("expires_at").notNull(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

export const account = pgTable("accounts", {
  id: text("id").primaryKey(),
  accountId: text("account_id").notNull(),
  providerId: text("provider_id").notNull(),
  userId: text("user_id").notNull().references(() => user.id),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  accessTokenExpiresAt: ts("access_token_expires_at"),
  refreshTokenExpiresAt: ts("refresh_token_expires_at"),
  scope: text("scope"),
  password: text("password"),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

export const verification = pgTable("verifications", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: ts("expires_at").notNull(),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

export const rateLimit = pgTable("rate_limits", {
  id: text("id").primaryKey(),
  key: text("key").notNull().unique(),
  count: integer("count").notNull(),
  lastRequest: bigint("last_request", { mode: "number" }).notNull(),
});

export const DDL = `
CREATE TABLE IF NOT EXISTS users (
  id text PRIMARY KEY, name text NOT NULL, email text NOT NULL UNIQUE, email_verified boolean NOT NULL DEFAULT false,
  image text, role text NOT NULL DEFAULT 'submitter', title text NOT NULL DEFAULT '', partner_id text,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS sessions (
  id text PRIMARY KEY, token text NOT NULL UNIQUE, user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL, ip_address text, user_agent text,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS accounts (
  id text PRIMARY KEY, account_id text NOT NULL, provider_id text NOT NULL,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  access_token text, refresh_token text, id_token text, access_token_expires_at timestamptz,
  refresh_token_expires_at timestamptz, scope text, password text,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (provider_id, account_id)
);
CREATE TABLE IF NOT EXISTS verifications (
  id text PRIMARY KEY, identifier text NOT NULL, value text NOT NULL, expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS rate_limits (
  id text PRIMARY KEY, key text NOT NULL UNIQUE, count integer NOT NULL, last_request bigint NOT NULL
);
CREATE TABLE IF NOT EXISTS submissions (
  id serial PRIMARY KEY, title text NOT NULL, product text NOT NULL, channel text NOT NULL,
  partner_id text, asset_url text, submitted_by text NOT NULL, assignee text,
  status text NOT NULL DEFAULT 'in_review', current_version integer NOT NULL DEFAULT 1,
  risk_score integer NOT NULL DEFAULT 0, lane text NOT NULL DEFAULT 'standard',
  go_live_at timestamptz, created_at timestamptz NOT NULL DEFAULT now(),
  submitted_at timestamptz NOT NULL DEFAULT now(), due_at timestamptz NOT NULL, decided_at timestamptz
);
CREATE TABLE IF NOT EXISTS versions (
  id serial PRIMARY KEY, submission_id integer NOT NULL REFERENCES submissions(id),
  number integer NOT NULL, body text NOT NULL, ai_status text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(), UNIQUE (submission_id, number)
);
CREATE TABLE IF NOT EXISTS posters (
  id serial PRIMARY KEY, uploaded_by text NOT NULL, version_id integer REFERENCES versions(id), type text NOT NULL,
  data text NOT NULL, text text, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS findings (
  id serial PRIMARY KEY, version_id integer NOT NULL REFERENCES versions(id), source text NOT NULL,
  rule_id text NOT NULL, severity text NOT NULL, title text NOT NULL, quote text, rationale text NOT NULL,
  suggestion text NOT NULL, citation text NOT NULL, status text NOT NULL DEFAULT 'open', resolution text
);
CREATE TABLE IF NOT EXISTS events (
  id serial PRIMARY KEY, submission_id integer NOT NULL REFERENCES submissions(id), version integer NOT NULL,
  actor text NOT NULL, type text NOT NULL, detail text NOT NULL DEFAULT '', created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS policies (
  id text PRIMARY KEY, version integer NOT NULL DEFAULT 1, status text NOT NULL, source text NOT NULL, severity text NOT NULL,
  title text NOT NULL, requirement text NOT NULL, suggestion text NOT NULL, citation text NOT NULL,
  products jsonb NOT NULL, channels jsonb NOT NULL, check_type text NOT NULL, phrases jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS policy_versions (
  id serial PRIMARY KEY, policy_id text NOT NULL REFERENCES policies(id), version integer NOT NULL, snapshot jsonb NOT NULL,
  note text NOT NULL, actor text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), UNIQUE (policy_id, version)
);
CREATE TABLE IF NOT EXISTS laws (
  id text PRIMARY KEY, text text NOT NULL, url text NOT NULL, amended_on text, as_of text, upcoming text,
  checked_at timestamptz NOT NULL, changed_at timestamptz, error text
);
CREATE TABLE IF NOT EXISTS law_versions (
  id serial PRIMARY KEY, law_id text NOT NULL, text text NOT NULL, amended_on text, fetched_at timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS law_syncs (
  id serial PRIMARY KEY, trigger text NOT NULL, actor text NOT NULL, started_at timestamptz NOT NULL DEFAULT now(), finished_at timestamptz,
  checked integer NOT NULL DEFAULT 0, changed integer NOT NULL DEFAULT 0, failed integer NOT NULL DEFAULT 0, error text
);
CREATE TABLE IF NOT EXISTS law_notices (
  id text PRIMARY KEY, title text NOT NULL, type text NOT NULL, url text NOT NULL, published_on text NOT NULL, effective_on text, cfr text NOT NULL
);
CREATE TABLE IF NOT EXISTS law_reviews (
  id serial PRIMARY KEY, policy_id text NOT NULL REFERENCES policies(id), law_ids jsonb NOT NULL, policy_version integer NOT NULL,
  actor text NOT NULL, note text NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS law_suggestions (
  id serial PRIMARY KEY, law_id text NOT NULL, kind text NOT NULL, policy_id text REFERENCES policies(id), policy_version integer,
  proposed jsonb, reason text NOT NULL, status text NOT NULL DEFAULT 'open', note text NOT NULL DEFAULT '',
  resolved_by text, resolved_at timestamptz, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS eval_runs (
  id serial PRIMARY KEY, dataset text NOT NULL, case_ids jsonb NOT NULL, model text, library_revision integer NOT NULL,
  status text NOT NULL, started_by text NOT NULL REFERENCES users(id), started_at timestamptz NOT NULL DEFAULT now(),
  active_since timestamptz NOT NULL DEFAULT now(), finished_at timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS eval_runs_one_running ON eval_runs (status) WHERE status = 'running';
CREATE TABLE IF NOT EXISTS eval_results (
  run_id integer NOT NULL REFERENCES eval_runs(id), case_id text NOT NULL, hits jsonb NOT NULL, verdict text, error text,
  PRIMARY KEY (run_id, case_id)
);
ALTER TABLE law_suggestions ALTER COLUMN law_id DROP NOT NULL;
ALTER TABLE law_suggestions ADD COLUMN IF NOT EXISTS submission_id integer REFERENCES submissions(id);
ALTER TABLE law_suggestions ADD COLUMN IF NOT EXISTS evidence text;
CREATE TABLE IF NOT EXISTS lessons (
  submission_id integer PRIMARY KEY REFERENCES submissions(id), draft_status text NOT NULL, draft_started_at timestamptz NOT NULL
);
ALTER TABLE policies ADD COLUMN IF NOT EXISTS basis jsonb NOT NULL DEFAULT '[]';
ALTER TABLE policies ADD COLUMN IF NOT EXISTS law_changed jsonb NOT NULL DEFAULT '[]';
ALTER TABLE laws ADD COLUMN IF NOT EXISTS draft_status text;
ALTER TABLE laws ADD COLUMN IF NOT EXISTS draft_started_at timestamptz;
ALTER TABLE versions ADD COLUMN IF NOT EXISTS ai_started_at timestamptz;
ALTER TABLE versions ADD COLUMN IF NOT EXISTS ai_model text;
ALTER TABLE versions ADD COLUMN IF NOT EXISTS library_revision integer NOT NULL DEFAULT 0;
ALTER TABLE findings ADD COLUMN IF NOT EXISTS policy_version integer;
ALTER TABLE users ADD COLUMN IF NOT EXISTS member_type text;
ALTER TABLE users ADD COLUMN IF NOT EXISTS owner boolean NOT NULL DEFAULT false;
-- Accounts from before marketers had types.
UPDATE users SET member_type = CASE WHEN partner_id IS NOT NULL THEN 'corporate_affiliate' WHEN id = 'maya' THEN 'internal' ELSE 'independent_affiliate' END
  WHERE role = 'submitter' AND member_type IS NULL;
UPDATE users SET owner = true WHERE id = 'priya' AND NOT EXISTS (SELECT 1 FROM users WHERE owner);
CREATE UNIQUE INDEX IF NOT EXISTS users_one_owner ON users (owner) WHERE owner;
CREATE TABLE IF NOT EXISTS ai_settings (
  id serial PRIMARY KEY, model text NOT NULL, actor text NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS ask_log (
  id serial PRIMARY KEY, user_id text NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ask_log_user ON ask_log (user_id, created_at);
CREATE TABLE IF NOT EXISTS invites (
  id serial PRIMARY KEY, token_hash text NOT NULL UNIQUE, email text NOT NULL, role text NOT NULL, member_type text, partner_id text,
  created_by text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), expires_at timestamptz NOT NULL,
  accepted_at timestamptz, accepted_by text, cancelled_at timestamptz
);
CREATE TABLE IF NOT EXISTS member_changes (
  id serial PRIMARY KEY, user_id text NOT NULL, actor text NOT NULL, detail text NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS submissions_status_due ON submissions (status, due_at);
CREATE UNIQUE INDEX IF NOT EXISTS posters_version ON posters (version_id);
CREATE INDEX IF NOT EXISTS posters_uploader ON posters (uploaded_by, created_at);
CREATE INDEX IF NOT EXISTS findings_version ON findings (version_id);
CREATE INDEX IF NOT EXISTS events_submission ON events (submission_id);
CREATE INDEX IF NOT EXISTS law_versions_law ON law_versions (law_id, id);
CREATE OR REPLACE FUNCTION events_append_only() RETURNS trigger AS $$
BEGIN RAISE EXCEPTION '% is append-only', TG_TABLE_NAME; END $$ LANGUAGE plpgsql;
CREATE OR REPLACE TRIGGER events_no_change BEFORE UPDATE OR DELETE ON events
  FOR EACH ROW EXECUTE FUNCTION events_append_only();
CREATE OR REPLACE TRIGGER ai_settings_no_change BEFORE UPDATE OR DELETE ON ai_settings
  FOR EACH ROW EXECUTE FUNCTION events_append_only();
CREATE OR REPLACE TRIGGER member_changes_no_change BEFORE UPDATE OR DELETE ON member_changes
  FOR EACH ROW EXECUTE FUNCTION events_append_only();
CREATE OR REPLACE TRIGGER policy_versions_no_change BEFORE UPDATE OR DELETE ON policy_versions
  FOR EACH ROW EXECUTE FUNCTION events_append_only();
CREATE OR REPLACE TRIGGER law_versions_no_change BEFORE UPDATE OR DELETE ON law_versions
  FOR EACH ROW EXECUTE FUNCTION events_append_only();
CREATE OR REPLACE TRIGGER law_reviews_no_change BEFORE UPDATE OR DELETE ON law_reviews
  FOR EACH ROW EXECUTE FUNCTION events_append_only();
`;
