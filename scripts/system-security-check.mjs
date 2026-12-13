import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function readFile(relPath) {
  return fs.readFileSync(path.join(rootDir, relPath), "utf8");
}

function findRouteFiles(dir) {
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...findRouteFiles(full));
    } else if (entry.name === "route.ts") {
      results.push(path.relative(rootDir, full).replace(/\\/g, "/"));
    }
  }
  return results.sort();
}

const failures = [];
function assertInvariant(condition, message) {
  if (!condition) {
    failures.push(message);
  }
}

// 1. Verify all API routes enforce authentication/authorization guards
const apiDir = path.join(rootDir, "src/app/api");
const routeFiles = findRouteFiles(apiDir);
assertInvariant(routeFiles.length >= 12, `Expected >= 12 API route files, found ${routeFiles.length}`);

const PUBLIC_OR_MIXED_ROUTES = new Set([
  "src/app/api/auth/bootstrap/route.ts",
  "src/app/api/invites/validate/route.ts",
  "src/app/api/supabase/health/route.ts",
  "src/app/api/programs/route.ts",
  "src/app/api/comments/route.ts",
  "src/app/api/webhooks/stripe/route.ts",
]);

for (const rel of routeFiles) {
  const src = readFile(rel);

  if (!PUBLIC_OR_MIXED_ROUTES.has(rel)) {
    assertInvariant(
      src.includes("@/lib/auth/guard"),
      `${rel}: must import auth guard from @/lib/auth/guard`
    );
    assertInvariant(
      /\brequire(Auth|Admin|PlayerOrAdmin|ReferrerOrAdmin)\(/.test(src),
      `${rel}: must invoke a require* auth guard`
    );
  }

  // Ensure no unguarded source: "mock" leak
  if (src.includes('source: "mock"') || src.includes("source: 'mock'")) {
    assertInvariant(
      src.includes("isDemoFallbackAllowed()"),
      `${rel}: returns mock fallback without isDemoFallbackAllowed()`
    );
  }

  // Ensure raw DB/error messages aren't directly leaked via `(error as Error).message`
  assertInvariant(
    !/NextResponse\.json\(\s*\{\s*error:\s*\(error as Error\)\.message/.test(src),
    `${rel}: leaks raw error.message directly in JSON response`
  );
}

// Specific route security assertions
{
  const crmAccounts = readFile("src/app/api/crm/accounts/route.ts");
  assertInvariant(
    (crmAccounts.match(/requireAdmin\(/g) || []).length >= 2,
    "src/app/api/crm/accounts/route.ts: both GET and PATCH must call requireAdmin"
  );
  assertInvariant(
    !crmAccounts.includes("activeSessionId: s.active_session_id"),
    "src/app/api/crm/accounts/route.ts: must not expose raw activeSessionId"
  );

  const crmDetail = readFile("src/app/api/crm/accounts/[id]/route.ts");
  assertInvariant(
    crmDetail.includes("requireAdmin("),
    "src/app/api/crm/accounts/[id]/route.ts: must call requireAdmin"
  );

  const accountRoute = readFile("src/app/api/account/route.ts");
  assertInvariant(
    (accountRoute.match(/requireAuth\(/g) || []).length >= 2,
    "src/app/api/account/route.ts: GET and PATCH must call requireAuth"
  );
  assertInvariant(
    !accountRoute.includes("updates.subscription_status"),
    "src/app/api/account/route.ts: must never allow self-service subscription_status update"
  );

  const bootstrapRoute = readFile("src/app/api/auth/bootstrap/route.ts");
  assertInvariant(
    bootstrapRoute.includes("INITIAL_ADMIN_EMAIL"),
    "src/app/api/auth/bootstrap/route.ts: first-user admin promotion must be gated by INITIAL_ADMIN_EMAIL"
  );
  assertInvariant(
    bootstrapRoute.includes("isBrandNewProfile"),
    "src/app/api/auth/bootstrap/route.ts: free invite mode must only apply to brand-new profiles"
  );

  const programsRoute = readFile("src/app/api/programs/route.ts");
  assertInvariant(
    (programsRoute.match(/requirePlayerOrAdmin\(/g) || []).length >= 2,
    "src/app/api/programs/route.ts: POST and DELETE must call requirePlayerOrAdmin"
  );
  assertInvariant(
    !programsRoute.includes('.from("programs").delete()'),
    "src/app/api/programs/route.ts: physical DELETE on programs is forbidden (must soft-delete)"
  );

  const playbackRoute = readFile("src/app/api/programs/[id]/playback/route.ts");
  assertInvariant(
    playbackRoute.includes("requireAuth(") &&
      playbackRoute.includes("evaluateWatchAccess(") &&
      playbackRoute.includes("verifyActiveUserSession(") &&
      playbackRoute.includes("issueWatchSessionToken("),
    "src/app/api/programs/[id]/playback/route.ts: missing playback auth/access/session/token enforcement"
  );

  const watchRoute = readFile("src/app/api/watch/route.ts");
  assertInvariant(
    watchRoute.includes("requireAdmin(") &&
      watchRoute.includes("requireAuth(") &&
      watchRoute.includes("verifyWatchSessionToken(") &&
      watchRoute.includes("verifyActiveUserSession("),
    "src/app/api/watch/route.ts: must enforce admin GET, auth+session+token POST"
  );
  assertInvariant(
    !/viewer_id:\s*body\.viewerId/.test(watchRoute),
    "src/app/api/watch/route.ts: must never trust body.viewerId"
  );

  const sessionRoute = readFile("src/app/api/session/route.ts");
  assertInvariant(
    sessionRoute.includes("requireAuth(") &&
      sessionRoute.includes("authUser.id") &&
      !sessionRoute.includes("body.userId"),
    "src/app/api/session/route.ts: must call requireAuth and bind user_id from authUser.id (never body.userId)"
  );

  const blobRoute = readFile("src/app/api/blob/upload/route.ts");
  assertInvariant(
    blobRoute.includes("requirePlayerOrAdmin(") &&
      !blobRoute.includes("issueSignedToken") &&
      !blobRoute.includes("video/mp4"),
    "src/app/api/blob/upload/route.ts: must enforce player/admin auth, drop issueSignedToken, and disallow video uploads"
  );

  const bunnyRoute = readFile("src/app/api/bunny/create/route.ts");
  assertInvariant(
    bunnyRoute.includes("requirePlayerOrAdmin("),
    "src/app/api/bunny/create/route.ts: must call requirePlayerOrAdmin"
  );

  const commentsRoute = readFile("src/app/api/comments/route.ts");
  assertInvariant(
    commentsRoute.includes("requireAuth(") &&
      !/user_id:\s*body\.userId/.test(commentsRoute),
    "src/app/api/comments/route.ts: POST must requireAuth and never trust body.userId"
  );
}

// 2. Verify client-side contracts & payout integrity
{
  const contextSrc = readFile("src/context/PlatformContext.tsx");
  assertInvariant(
    !contextSrc.includes('fetch("/api/crm/accounts", { cache: "no-store" })'),
    "src/context/PlatformContext.tsx: must not unconditionally fetch /api/crm/accounts on startup"
  );

  const accountPage = readFile("src/app/account/page.tsx");
  assertInvariant(
    accountPage.includes('fetchWithAuth("/api/account/activity"') &&
      !/fetch\w*\([^)]*\/api\/crm\/accounts\//.test(accountPage),
    "src/app/account/page.tsx: must fetch /api/account/activity instead of /api/crm/accounts/[id]"
  );
  assertInvariant(
    !accountPage.includes('handleSubscriptionChange("継続中")'),
    "src/app/account/page.tsx: must not trigger self-service paid activation"
  );

  const adminPage = readFile("src/app/admin/page.tsx");
  assertInvariant(
    !adminPage.includes("p.playerName ==="),
    "src/app/admin/page.tsx: must not match player programs by display name"
  );

  const adminDetail = readFile("src/components/AdminUserDetailView.tsx");
  assertInvariant(
    !adminDetail.includes("p.playerName ==="),
    "src/components/AdminUserDetailView.tsx: must not match player programs by display name"
  );

  const watchPage = readFile("src/app/page.tsx");
  assertInvariant(
    !watchPage.includes("addWatchMinutes(activeProgramId, 1)"),
    "src/app/page.tsx: legacy wall-clock 10s/60s watch timer must be removed"
  );
}

// 3. Verify SQL schema & security headers
{
  const schemaSql = readFile("supabase/schema.sql");
  const lower = schemaSql.toLowerCase();
  assertInvariant(
    lower.includes("security_invoker = true"),
    "supabase/schema.sql: views must enable security_invoker = true"
  );
  assertInvariant(
    lower.includes("revoke all on public.v_active_referrals, public.v_monthly_ledger from anon, authenticated"),
    "supabase/schema.sql: must revoke direct view access from anon, authenticated"
  );
  assertInvariant(
    lower.includes("on delete restrict"),
    "supabase/schema.sql: watch_logs FKs must use on delete restrict"
  );
  assertInvariant(
    !lower.includes('create policy "viewers can insert own watch logs"'),
    "supabase/schema.sql: must remove direct client watch_logs INSERT RLS policy"
  );
  assertInvariant(
    lower.includes("watch_type text not null default 'free'") &&
      lower.includes("is_counted_for_payout boolean not null default false"),
    "supabase/schema.sql: watch_logs defaults must fail closed (free / false)"
  );
  assertInvariant(
    lower.includes("admin_audit_logs") &&
      lower.includes("get_monthly_program_watch_summary") &&
      lower.includes("claim_or_heartbeat_session") &&
      lower.includes("record_verified_watch_heartbeat"),
    "supabase/schema.sql: missing admin_audit_logs table or SQL RPCs"
  );
  assertInvariant(
    !lower.includes('create policy "referrers can view their active invitees only"'),
    "supabase/schema.sql: must not expose invitee profiles directly via RLS"
  );
  assertInvariant(
    !lower.includes('create policy "players can delete own programs only"') &&
      !lower.includes('create policy "players can insert own programs only"'),
    "supabase/schema.sql: must block direct client mutations on programs via RLS"
  );

  const nextConfig = readFile("next.config.ts");
  assertInvariant(
    nextConfig.includes("Content-Security-Policy") &&
      nextConfig.includes("X-Content-Type-Options") &&
      nextConfig.includes("X-Frame-Options"),
    "next.config.ts: security headers must be configured"
  );

  // 4. P0 security invariants
  const watchTokenSrc = readFile("src/lib/security/watchToken.ts");
  assertInvariant(
    !watchTokenSrc.includes("SUPABASE_SERVICE_ROLE_KEY"),
    "src/lib/security/watchToken.ts: must not fall back to SUPABASE_SERVICE_ROLE_KEY"
  );

  const bootstrapSrc = readFile("src/app/api/auth/bootstrap/route.ts");
  assertInvariant(
    bootstrapSrc.includes("consume_free_invite_token") &&
      !bootstrapSrc.includes('effectiveInviteMode === "free"'),
    "src/app/api/auth/bootstrap/route.ts: unlimited free access must only be granted via consume_free_invite_token RPC"
  );

  const watchRouteSrc = readFile("src/app/api/watch/route.ts");
  assertInvariant(
    watchRouteSrc.includes("watch-rpc-unavailable"),
    "src/app/api/watch/route.ts: must fail closed in production when watch RPC is unavailable"
  );

  const inviteTokensRoute = readFile("src/app/api/admin/invite-tokens/route.ts");
  assertInvariant(
    (inviteTokensRoute.match(/requireAdmin\(/g) || []).length >= 3,
    "src/app/api/admin/invite-tokens/route.ts: GET, POST, PATCH must all call requireAdmin"
  );
  assertInvariant(
    inviteTokensRoute.includes("FREE_INVITE_MAX_USES = 1") &&
      inviteTokensRoute.includes("FREE_INVITE_TTL_HOURS = 24") &&
      !inviteTokensRoute.includes("body.maxUses") &&
      !inviteTokensRoute.includes("body.expiresInDays"),
    "src/app/api/admin/invite-tokens/route.ts: must lock free invite tokens to 1 use and 24 hours without accepting client overrides"
  );

  const adminPayoutsRoute = readFile("src/app/api/admin/payouts/route.ts");
  assertInvariant(
    (adminPayoutsRoute.match(/requireAdmin\(/g) || []).length >= 3,
    "src/app/api/admin/payouts/route.ts: GET, POST, PATCH must all call requireAdmin"
  );

  const stripeWebhookRoute = readFile("src/app/api/webhooks/stripe/route.ts");
  assertInvariant(
    stripeWebhookRoute.includes("verifyStripeWebhookSignature(") &&
      stripeWebhookRoute.includes("STRIPE_WEBHOOK_SECRET"),
    "src/app/api/webhooks/stripe/route.ts: must verify Stripe HMAC signature using STRIPE_WEBHOOK_SECRET"
  );

  const guardSrc = readFile("src/lib/auth/guard.ts");
  assertInvariant(
    guardSrc.includes("export function checkAdminMfa(") &&
      (guardSrc.match(/checkAdminMfa\(/g) || []).length >= 4,
    "src/lib/auth/guard.ts: requireAdmin, requirePlayerOrAdmin, and requireReferrerOrAdmin must enforce checkAdminMfa for admin privilege paths"
  );

  const programsRoute = readFile("src/app/api/programs/route.ts");
  assertInvariant(
    (programsRoute.match(/checkAdminMfa\(/g) || []).length >= 3,
    "src/app/api/programs/route.ts: admin ownership bypass, proxy registration, and cross-player deletion must enforce checkAdminMfa"
  );

  const checkoutRoute = readFile("src/app/api/billing/checkout/route.ts");
  assertInvariant(
    checkoutRoute.includes("expired = await expireStripeCheckoutSession(session.sessionId)") &&
      checkoutRoute.includes("if (expired)"),
    "src/app/api/billing/checkout/route.ts: must only release checkout slot if expiring the orphaned Stripe session succeeds"
  );
}

if (failures.length > 0) {
  console.error("❌ System security policy check FAILED:");
  for (const msg of failures) {
    console.error(`  - ${msg}`);
  }
  process.exit(1);
}

console.log(`✅ System security policy check PASSED (${routeFiles.length} API routes & invariants verified).`);
