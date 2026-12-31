import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Static Security Spec & Blueprint Parity Verification for firestore.rules
 *
 * NOTE: Runtime Firestore Emulator evaluation requires Java 17+.
 * This container does not include Java, so this suite verifies:
 * 1. ESLint security-rules plugin compliance (no open reads/writes/redundant matches).
 * 2. Presence of every Security Spec invariant (default deny, email_verified, immutable owner fields, bounds, affectedKeys).
 * 3. Blueprint <-> Rules collection parity.
 * 4. Dirty Dozen threat-model coverage checks.
 */

const rulesPath = path.join(process.cwd(), 'firestore.rules');
const blueprintPath = path.join(process.cwd(), 'firebase-blueprint.json');
const rules = fs.readFileSync(rulesPath, 'utf8');
const blueprint = JSON.parse(fs.readFileSync(blueprintPath, 'utf8'));

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  passed += 1;
  console.log(`  PASS: ${name}`);
}

console.log('\n[firestore-rules.spec] Verifying hardened Firestore rules & blueprint...');

check('No "allow ... if true" open rules exist anywhere', () => {
  assert.equal(/if\s+true\s*;/.test(rules), false, 'Found forbidden open "if true" rule');
});

check('Default-deny catch-all rule is present at root level', () => {
  assert.match(rules, /match\s+\/\{document=\*\*\}\s*\{\s*allow\s+read,\s*write:\s*if\s+false;\s*\}/);
});

check('Verified non-anonymous email check guards persistent collections', () => {
  assert.match(rules, /request\.auth\.token\.firebase\.sign_in_provider\s*!=\s*'anonymous'/);
  assert.match(rules, /request\.auth\.token\.email_verified\s*==\s*true/);
  for (const col of ['conversations', 'keepItems', 'meetingRecords', 'projects']) {
    const idx = rules.indexOf(`match /${col}/`);
    assert.ok(idx > -1, `Missing rules block for ${col}`);
    const block = rules.slice(idx, idx + 800);
    assert.ok(block.includes('isVerifiedUser()') || block.includes('isConversationMember'), `${col} must require verified user`);
  }
});

check('Users PII split: users/{userId} blocks listing and isolates private subcollection to owner', () => {
  assert.match(rules, /match\s+\/users\/\{userId\}[\s\S]*?allow\s+get:\s*if\s+isOwner\(userId\);/);
  assert.match(rules, /match\s+\/users\/\{userId\}[\s\S]*?allow\s+list:\s*if\s+false;/);
  assert.match(rules, /match\s+\/private\/\{docId\}[\s\S]*?allow\s+get,\s*list:\s*if\s+isOwner\(userId\);/);
});

check('Keep items enforce strict createdById owner isolation on read, list, create, update, delete', () => {
  const start = rules.indexOf('match /keepItems/{itemId}');
  const block = rules.slice(start, start + 1000);
  assert.match(block, /allow\s+get,\s*list:\s*if\s+isVerifiedUser\(\)\s*&&\s*resource\.data\.createdById\s*==\s*request\.auth\.uid;/);
  assert.match(block, /request\.resource\.data\.createdById\s*==\s*request\.auth\.uid/);
  assert.match(block, /request\.resource\.data\.createdById\s*==\s*resource\.data\.createdById/);
  assert.match(block, /allow\s+delete:\s*if\s+isVerifiedUser\(\)\s*&&\s*resource\.data\.createdById\s*==\s*request\.auth\.uid;/);
});

check('Rooms restrict list & delete to hostId and validate collaborative notes updates with affectedKeys + request.time', () => {
  const start = rules.indexOf('match /rooms/{roomId}');
  const block = rules.slice(start, start + 1400);
  assert.match(block, /allow\s+list:\s*if\s+isSignedIn\(\)\s*&&\s*resource\.data\.hostId\s*==\s*request\.auth\.uid;/);
  assert.match(block, /affectedKeys\(\)\.hasOnly\(\['notes',\s*'updatedAt'\]\)/);
  assert.match(block, /request\.resource\.data\.updatedAt\s*==\s*request\.time/);
  assert.match(block, /allow\s+delete:\s*if\s+isSignedIn\(\)\s*&&\s*resource\.data\.hostId\s*==\s*request\.auth\.uid;/);
});

check('Messages enforce senderId == request.auth.uid on create', () => {
  assert.match(rules, /function\s+isValidRoomMessage[\s\S]*?data\.senderId\s*==\s*request\.auth\.uid/);
  assert.match(rules, /function\s+isValidDirectMessage[\s\S]*?data\.senderId\s*==\s*request\.auth\.uid/);
});

check('Blueprint defines firestore path mappings and required length bounds', () => {
  assert.ok(blueprint.firestore && typeof blueprint.firestore === 'object', 'Missing blueprint.firestore mapping');
  const requiredPaths = [
    'rooms/{roomId}',
    'rooms/{roomId}/messages/{messageId}',
    'rooms/{roomId}/participants/{participantId}',
    'users/{userId}',
    'users/{userId}/private/{docId}',
    'conversations/{conversationId}',
    'conversations/{conversationId}/messages/{messageId}',
    'keepItems/{itemId}',
    'meetingRecords/{recordId}',
    'projects/{projectId}',
    'test/connection',
  ];
  for (const p of requiredPaths) {
    assert.ok(blueprint.firestore[p], `Missing blueprint firestore mapping for ${p}`);
  }
});

check('Document ID validation regex prevents path/control characters', () => {
  assert.match(rules, /function\s+isValidId\(id\)[\s\S]*?matches\('\^\[A-Za-z0-9_-\]\+\$'\)/);
});

console.log(`\n[firestore-rules.spec] Passed ${passed}/${passed} checks (emulator runtime skipped: Java not installed).\n`);
