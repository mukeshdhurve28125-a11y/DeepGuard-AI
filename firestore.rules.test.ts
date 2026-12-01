/**
 * Phase 0 TDD Security Rules Test Specification (Dirty Dozen Adversarial Suite)
 * Verifies rule invariants against firebase-blueprint.json schema constraints.
 */
import blueprint from './firebase-blueprint.json' with { type: 'json' };

export interface DirtyDozenCase {
  id: number;
  name: string;
  collection: 'users' | 'analyses' | 'reports' | 'settings';
  expectedOutcome: 'PERMISSION_DENIED';
  rationale: string;
  payload: Record<string, unknown>;
}

export const DIRTY_DOZEN_TESTS: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Identity Spoofing on Analysis Create',
    collection: 'analyses',
    expectedOutcome: 'PERMISSION_DENIED',
    rationale: 'incoming().userId must equal request.auth.uid',
    payload: { id: 'DG-TEST-1', userId: 'victim_uid', fileName: 'clip.mp4', mediaType: 'video' },
  },
  {
    id: 2,
    name: 'Self-Assigned Admin Role on Registration',
    collection: 'users',
    expectedOutcome: 'PERMISSION_DENIED',
    rationale: 'incoming().role == "analyst" enforced on create',
    payload: { uid: 'attacker_uid', email: 'a@b.com', displayName: 'Attacker', role: 'admin' },
  },
  {
    id: 3,
    name: 'Privilege Escalation on Profile Update',
    collection: 'users',
    expectedOutcome: 'PERMISSION_DENIED',
    rationale: 'role is immutable and omitted from affectedKeys().hasOnly()',
    payload: { role: 'admin' },
  },
  {
    id: 4,
    name: 'Shadow / Ghost Field Injection',
    collection: 'analyses',
    expectedOutcome: 'PERMISSION_DENIED',
    rationale: 'keys().hasOnly() rejects undeclared fields',
    payload: { id: 'DG-TEST-4', userId: 'attacker_uid', isAdminVerified: true },
  },
  {
    id: 5,
    name: 'Unverified Email Spoofing',
    collection: 'users',
    expectedOutcome: 'PERMISSION_DENIED',
    rationale: 'isVerifiedUser() requires request.auth.token.email_verified == true',
    payload: { email: 'mukeshdhurve28125@gmail.com', email_verified: false },
  },
  {
    id: 6,
    name: 'PII Blanket Read on Users Collection',
    collection: 'users',
    expectedOutcome: 'PERMISSION_DENIED',
    rationale: 'users get/list restricted strictly to isOwner(userId) or isAdmin()',
    payload: { targetPath: '/users/other_uid' },
  },
  {
    id: 7,
    name: 'Unfiltered List Query on Analyses',
    collection: 'analyses',
    expectedOutcome: 'PERMISSION_DENIED',
    rationale: 'allow list enforces resource.data.userId == request.auth.uid',
    payload: { query: 'collection(db, "analyses") without userId filter' },
  },
  {
    id: 8,
    name: 'Orphaned Report Without Parent Analysis',
    collection: 'reports',
    expectedOutcome: 'PERMISSION_DENIED',
    rationale: 'exists(/analyses/$(incoming().analysisId)) must succeed',
    payload: { id: 'REP-1', analysisId: 'NON_EXISTENT_ID', userId: 'attacker_uid' },
  },
  {
    id: 9,
    name: 'Cross-Owner Report Hijack',
    collection: 'reports',
    expectedOutcome: 'PERMISSION_DENIED',
    rationale: 'get(/analyses/$(incoming().analysisId)).data.userId must equal request.auth.uid',
    payload: { id: 'REP-2', analysisId: 'VICTIM_ANALYSIS_ID', userId: 'attacker_uid' },
  },
  {
    id: 10,
    name: 'Document ID Poisoning',
    collection: 'analyses',
    expectedOutcome: 'PERMISSION_DENIED',
    rationale: 'isValidId() blocks oversized (>128 chars) or path-traversal IDs',
    payload: { id: '../admin/override' },
  },
  {
    id: 11,
    name: 'Client Timestamp Forgery',
    collection: 'analyses',
    expectedOutcome: 'PERMISSION_DENIED',
    rationale: 'createdAt and updatedAt must equal server request.time',
    payload: { id: 'DG-TEST-11', createdAt: '2020-01-01T00:00:00Z' },
  },
  {
    id: 12,
    name: 'Terminal Lock Bypass on Archived Analysis',
    collection: 'analyses',
    expectedOutcome: 'PERMISSION_DENIED',
    rationale: 'existing().status != "archived" blocks post-archive mutations',
    payload: { id: 'DG-ARCHIVED', analystNotes: 'Tampered after archive' },
  },
];

// Verify blueprint entity coverage matches test suite
export function assertBlueprintCoverage(): boolean {
  const paths = Object.keys(blueprint.firestore);
  return (
    paths.includes('/users/{userId}') &&
    paths.includes('/analyses/{analysisId}') &&
    paths.includes('/reports/{reportId}') &&
    paths.includes('/settings/{settingId}')
  );
}
