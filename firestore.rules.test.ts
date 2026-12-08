/**
 * Security rules specification & verification matrix for FORMA 2.0 Firestore rules.
 * Mirrors the Dirty Dozen payloads in security_spec.md against DRAFT_firestore.rules / firestore.rules.
 */
export interface RuleTestCase {
  name: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  auth: { uid: string; email_verified: boolean } | null;
  payload?: Record<string, unknown>;
  expected: 'ALLOW' | 'PERMISSION_DENIED';
}

export const dirtyDozenCases: RuleTestCase[] = [
  {
    name: '1. Unauthenticated project create',
    operation: 'create',
    path: '/projects/proj_1',
    auth: null,
    payload: { id: 'proj_1', ownerId: 'user_a' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '2. Unverified email project create',
    operation: 'create',
    path: '/projects/proj_1',
    auth: { uid: 'user_a', email_verified: false },
    payload: { id: 'proj_1', ownerId: 'user_a' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '3. Identity spoofing ownerId',
    operation: 'create',
    path: '/projects/proj_1',
    auth: { uid: 'user_a', email_verified: true },
    payload: { id: 'proj_1', ownerId: 'user_b' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '4. Shadow field injection',
    operation: 'create',
    path: '/projects/proj_1',
    auth: { uid: 'user_a', email_verified: true },
    payload: { id: 'proj_1', ownerId: 'user_a', isAdmin: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '5. ID poisoning with slash/traversal',
    operation: 'create',
    path: '/projects/..%2Fbad',
    auth: { uid: 'user_a', email_verified: true },
    payload: { id: '../bad', ownerId: 'user_a' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '6. Array/type poisoning on cameraSettings.position',
    operation: 'update',
    path: '/projects/proj_1',
    auth: { uid: 'user_a', email_verified: true },
    payload: { cameraSettings: { position: ['bad', 1, 2, 3, 4] } },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '7. Immutable ownerId or shareId mutation',
    operation: 'update',
    path: '/projects/proj_1',
    auth: { uid: 'user_a', email_verified: true },
    payload: { ownerId: 'user_b', shareId: 'hijacked_share' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '8. Orphaned folder/item write',
    operation: 'create',
    path: '/projects/missing_proj/folders/f1',
    auth: { uid: 'user_a', email_verified: true },
    payload: { id: 'f1', projectId: 'missing_proj', ownerId: 'user_a' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '9. Unauthenticated visitor draft access on v2 project',
    operation: 'get',
    path: '/projects/proj_v2_with_shareId',
    auth: null,
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '10. Unscoped blanket list query on publishedProjects',
    operation: 'list',
    path: '/publishedProjects',
    auth: null,
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '11. Cross-user publish hijack on publishedProjects',
    operation: 'create',
    path: '/publishedProjects/share_12345678',
    auth: { uid: 'user_a', email_verified: true },
    payload: { shareId: 'share_12345678', projectId: 'proj_owned_by_b', ownerId: 'user_a' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '12. Format/item-type enum bypass',
    operation: 'create',
    path: '/projects/proj_1/items/item_1',
    auth: { uid: 'user_a', email_verified: true },
    payload: { id: 'item_1', projectId: 'proj_1', ownerId: 'user_a', type: 'exe' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '13. FloorSettings invalid mode or unbounded roughness rejection',
    operation: 'update',
    path: '/projects/proj_1',
    auth: { uid: 'user_a', email_verified: true },
    payload: { floorSettings: { mode: 'invalid_mode', roughness: 99 } },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '14. Gallery image usages array poisoning or visitor read',
    operation: 'create',
    path: '/projects/proj_1/galleryImages/gal_1',
    auth: { uid: 'user_a', email_verified: true },
    payload: { id: 'gal_1', projectId: 'proj_1', ownerId: 'user_a', usages: ['admin', 'floor', 'wall', 'scene'] },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '15. WallSettings blur out of bounds rejection',
    operation: 'update',
    path: '/projects/proj_1',
    auth: { uid: 'user_a', email_verified: true },
    payload: { wallSettings: { blur: 999 } },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '16. PlatformSettings invalid shape or unbounded thickness rejection',
    operation: 'update',
    path: '/projects/proj_1',
    auth: { uid: 'user_a', email_verified: true },
    payload: { platformSettings: { shape: 'invalid_shape', thickness: 99999 } },
    expected: 'PERMISSION_DENIED',
  },
];
