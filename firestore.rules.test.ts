/**
 * FraudShield Firestore Security Rules Verification Spec
 *
 * Documents the automated test assertions for all 12 adversarial payloads
 * listed in security_spec.md when run against the Firebase Local Emulator Suite
 * with @firebase/rules-unit-testing.
 */

export interface DirtyDozenCase {
  id: number;
  name: string;
  path: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  expected: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_TESTS: DirtyDozenCase[] = [
  { id: 1, name: 'Unauthenticated write', path: 'users/u1', operation: 'create', expected: 'PERMISSION_DENIED' },
  { id: 2, name: 'Unverified admin email spoof', path: 'users/u1/private/profile', operation: 'get', expected: 'PERMISSION_DENIED' },
  { id: 3, name: 'Shadow field injection (isAdmin)', path: 'users/u1', operation: 'create', expected: 'PERMISSION_DENIED' },
  { id: 4, name: 'Self-assigned admin role', path: 'users/u1/private/profile', operation: 'create', expected: 'PERMISSION_DENIED' },
  { id: 5, name: 'Cross-user PII read', path: 'users/u1/private/profile', operation: 'get', expected: 'PERMISSION_DENIED' },
  { id: 6, name: 'Owner ID spoofing', path: 'users/u1/scenarios/s1', operation: 'create', expected: 'PERMISSION_DENIED' },
  { id: 7, name: 'Client timestamp forgery', path: 'users/u1/decisions/d1', operation: 'create', expected: 'PERMISSION_DENIED' },
  { id: 8, name: 'Oversized / malformed document ID', path: 'users/u1/scenarios/invalid$id', operation: 'create', expected: 'PERMISSION_DENIED' },
  { id: 9, name: 'Invalid currency regex poisoning', path: 'users/u1', operation: 'update', expected: 'PERMISSION_DENIED' },
  { id: 10, name: 'Immutable createdAt mutation', path: 'users/u1', operation: 'update', expected: 'PERMISSION_DENIED' },
  { id: 11, name: 'Cross-user scenario list scraping', path: 'users/u1/scenarios', operation: 'list', expected: 'PERMISSION_DENIED' },
  { id: 12, name: 'Analyst tampering with audit decision', path: 'users/u1/decisions/d1', operation: 'update', expected: 'PERMISSION_DENIED' },
];
