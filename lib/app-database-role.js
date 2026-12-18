/**
 * Database privileges the running app needs (D9). The audit log is append-only: the app user may
 * read and insert there, never update or delete. Everything else the app touches gets
 * find/insert/update/remove on that collection only, so no database-wide write grant is needed.
 */

const ROLE_NAME = 'forexorbitAppRole';

const READ_WRITE_COLLECTIONS = Object.freeze([
  'Screenshots',
  'assignmentSubmissions',
  // Sign in with Google (lib/google-oauth.js): one row per linked Google identity, _id 'google:<sub>'.
  'authIdentities',
  'assignments',
  'badges',
  'certificateTemplates',
  'certificates',
  'challengeCompletions',
  'challenges',
  'classes',
  'communityMessages',
  'communityNews',
  'communityQuestions',
  'communityReplies',
  'communityRooms',
  'communityVotes',
  'consultationMessages',
  'consultationRequests',
  'consultationSessions',
  'coursePurchases',
  'courses',
  'demoAccounts',
  'demoTaskSubmissions',
  'demoTasks',
  'demoTradeJournal',
  'demoTrades',
  'forumPosts',
  // Communication Centre (lib/communication/inbox.js): Support and Feedback email conversations,
  // their messages, replies and internal notes. Indexes: lib/communication-indexes.js C5-C8.
  'inboxConversations',
  'inboxMessages',
  'instructors',
  // Learning activity (Phase 8, lib/learning-activity.js). Indexes L8/L9: scripts/learning-indexes.js.
  // Practice simulator (Phase 10, lib/trading/). tradingLedger is append-only, below. Market data is
  // written by the import script under an operator account, but sits here because the role is
  // per collection and the app reads it. Indexes: scripts/trading-indexes.js.
  'marketCheckpoints',
  'marketDataSets',
  'marketHealth',
  'marketQuotes',
  'tradingAccountSlots',
  'tradingAccounts',
  'tradingOperations',
  'tradingOrders',
  'tradingPositions',
  'tradingReviews',
  'learningDays',
  'learningMinutes',
  'lessonPurchases',
  'lessons',
  'messages',
  'notifications',
  // Retired phone reset records; kept until they are cleaned up deliberately.
  'passwordPhoneResets',
  'passwordResetSecurityLogs',
  // Email reset links (lib/password-reset-token.js).
  'passwordResetTokens',
  'paymentExceptions',
  'paystackPaymentIntents',
  'paystackPayments',
  // Refund records (lib/payment-refunds.js, Phase 5); indexes built by scripts/refund-indexes.js.
  'paystackRefunds',
  'progress',
  // Quiz attempts and their atomic counters (Phase 9, lib/quiz-attempts.js). Indexes:
  // scripts/assessment-indexes.js.
  'quizAttemptCounters',
  'quizAttempts',
  'quizScores',
  'quizzes',
  'rateLimits',
  'reminders',
  // Cookie sessions (lib/session-core.js, Phase 4.5): find, insert, update and remove only; the
  // indexes are built by a privileged account (scripts/session-indexes.js).
  'sessions',
  'todos',
  'userBadges',
  'userCourseAccess',
  'userLessonAccess',
  'users',
  // Credits for third-party YouTube videos in lessons (lib/video-credit.js), _id 'youtube:<videoId>'.
  'videoCredits',
]);

const APPEND_ONLY_COLLECTIONS = Object.freeze(['adminAuditLog', 'marketIncidents', 'tradingLedger']);

/** The admin "seed experts" route creates these collections and their indexes on first use. */
const SETUP_COLLECTIONS = Object.freeze(['consultationMessages', 'consultationRequests', 'consultationSessions']);

const READ_WRITE_ACTIONS = Object.freeze(['find', 'insert', 'update', 'remove']);
const APPEND_ONLY_ACTIONS = Object.freeze(['find', 'insert']);
const SETUP_ACTIONS = Object.freeze(['createCollection', 'createIndex']);
const DATABASE_ACTIONS = Object.freeze(['listCollections']);

/** Actions that would let the app user alter or remove audit entries. */
const AUDIT_FORBIDDEN_ACTIONS = Object.freeze([
  'update',
  'remove',
  'dropCollection',
  'renameCollectionSameDB',
  'collMod',
  'convertToCapped',
  'compact',
  'dropDatabase',
]);

/** Privileges in MongoDB's `createRole` format for database `db`. */
function rolePrivileges(db) {
  return [
    ...READ_WRITE_COLLECTIONS.map((collection) => ({ resource: { db, collection }, actions: [...READ_WRITE_ACTIONS] })),
    ...APPEND_ONLY_COLLECTIONS.map((collection) => ({ resource: { db, collection }, actions: [...APPEND_ONLY_ACTIONS] })),
    ...SETUP_COLLECTIONS.map((collection) => ({ resource: { db, collection }, actions: [...SETUP_ACTIONS] })),
    { resource: { db, collection: '' }, actions: [...DATABASE_ACTIONS] },
  ];
}

/** The `createRole` command document (mongosh `db.createRole(...)` / `db.updateRole(...)`). */
function createRoleDocument(db) {
  return { role: ROLE_NAME, privileges: rolePrivileges(db), roles: [] };
}

/** `createCollection` -> `CREATE_COLLECTION`: the Atlas Admin API spells actions this way. */
const atlasActionName = (action) => action.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toUpperCase();
const mongoActionName = (action) => action.toLowerCase().replace(/_([a-z])/g, (_, c) => c.toUpperCase());

/**
 * The same privileges in the Atlas Admin API custom-role format (`POST /groups/{id}/customDBRoles/roles`
 * and the Atlas UI JSON): one entry per action, listing every resource it applies to. Generated from
 * rolePrivileges(), never written by hand (scripts/atlas-role.js).
 */
function atlasAdminApiRole(db) {
  const byAction = new Map();
  for (const privilege of rolePrivileges(db)) {
    for (const action of privilege.actions) {
      const name = atlasActionName(action);
      if (!byAction.has(name)) byAction.set(name, []);
      byAction.get(name).push({ cluster: false, db: privilege.resource.db, collection: privilege.resource.collection });
    }
  }
  return { roleName: ROLE_NAME, actions: [...byAction].map(([action, resources]) => ({ action, resources })), inheritedRoles: [] };
}

/** Back to `createRole` privileges, so a test can prove the Atlas JSON grants exactly rolePrivileges(). */
function privilegesFromAtlasRole(atlas) {
  const byResource = new Map();
  for (const entry of atlas.actions || []) {
    for (const resource of entry.resources || []) {
      const label = JSON.stringify([resource.db, resource.collection, Boolean(resource.cluster)]);
      if (!byResource.has(label)) byResource.set(label, { resource: resource.cluster ? { cluster: true } : { db: resource.db, collection: resource.collection }, actions: [] });
      byResource.get(label).actions.push(mongoActionName(entry.action));
    }
  }
  return [...byResource.values()];
}

function appliesTo(resource, db, collection) {
  if (!resource) return false;
  if (resource.anyResource) return true;
  if (resource.cluster) return false;
  const dbMatches = resource.db === db || resource.db === '';
  const collectionMatches = resource.collection === collection || (resource.collection === '' && !collection.startsWith('system.'));
  return dbMatches && collectionMatches;
}

function actionsOn(privileges, db, collection) {
  const actions = new Set();
  for (const privilege of privileges || []) {
    if (appliesTo(privilege.resource, db, collection)) (privilege.actions || []).forEach((action) => actions.add(action));
  }
  return actions;
}

function resourceLabel(resource) {
  if (!resource) return 'unknown resource';
  if (resource.anyResource) return 'any resource';
  if (resource.cluster) return 'cluster';
  return `${resource.db || '*'}.${resource.collection || '*'}`;
}

/**
 * Every held action the role does not grant on that exact resource: database-wide, other-database,
 * cluster and any-resource grants, and extra actions on app collections.
 */
function excessivePrivileges(privileges, db) {
  const granted = rolePrivileges(db);
  const byLabel = new Map();
  for (const privilege of privileges || []) {
    const resource = privilege.resource || {};
    const allowed = new Set(
      resource.anyResource || resource.cluster
        ? []
        : granted.filter((g) => g.resource.db === resource.db && g.resource.collection === resource.collection).flatMap((g) => g.actions),
    );
    const extra = (privilege.actions || []).filter((action) => !allowed.has(action));
    if (!extra.length) continue;
    const label = resourceLabel(resource);
    const actions = byLabel.get(label) || new Set();
    extra.forEach((action) => actions.add(action));
    byLabel.set(label, actions);
  }
  return [...byLabel].map(([resource, actions]) => ({ resource, actions: [...actions].sort() }));
}

/**
 * Checks a user's effective privileges (from `connectionStatus` with `showPrivileges`) against
 * the role. `ok` needs no write path to the audit log, every action the app uses, and nothing
 * beyond what the role grants.
 */
function evaluatePrivileges(privileges, db) {
  const auditViolations = [];
  for (const collection of APPEND_ONLY_COLLECTIONS) {
    const held = actionsOn(privileges, db, collection);
    const extra = AUDIT_FORBIDDEN_ACTIONS.filter((action) => held.has(action));
    if (extra.length) auditViolations.push({ collection, actions: extra });
  }
  const missing = [];
  const need = (collection, actions) => {
    const held = actionsOn(privileges, db, collection);
    const lacking = actions.filter((action) => !held.has(action));
    if (lacking.length) missing.push({ collection, actions: lacking });
  };
  READ_WRITE_COLLECTIONS.forEach((collection) => need(collection, READ_WRITE_ACTIONS));
  APPEND_ONLY_COLLECTIONS.forEach((collection) => need(collection, APPEND_ONLY_ACTIONS));

  const warnings = [];
  for (const collection of SETUP_COLLECTIONS) {
    const held = actionsOn(privileges, db, collection);
    const lacking = SETUP_ACTIONS.filter((action) => !held.has(action));
    if (lacking.length) warnings.push(`${collection}: ${lacking.join(', ')} (admin "seed experts" route)`);
  }
  const dbHeld = new Set((privileges || []).filter((p) => p.resource && (p.resource.anyResource || ((p.resource.db === db || p.resource.db === '') && p.resource.collection === ''))).flatMap((p) => p.actions || []));
  DATABASE_ACTIONS.filter((action) => !dbHeld.has(action)).forEach((action) => warnings.push(`database: ${action} (admin "seed experts" route)`));

  const excessive = excessivePrivileges(privileges, db);
  return { ok: auditViolations.length === 0 && missing.length === 0 && excessive.length === 0, auditViolations, missing, excessive, warnings };
}

module.exports = {
  APPEND_ONLY_ACTIONS,
  APPEND_ONLY_COLLECTIONS,
  AUDIT_FORBIDDEN_ACTIONS,
  READ_WRITE_ACTIONS,
  READ_WRITE_COLLECTIONS,
  ROLE_NAME,
  SETUP_ACTIONS,
  SETUP_COLLECTIONS,
  atlasAdminApiRole,
  createRoleDocument,
  evaluatePrivileges,
  excessivePrivileges,
  privilegesFromAtlasRole,
  rolePrivileges,
};
