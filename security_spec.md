# FORMA 2.0 Firestore Security Specification (Phase 0)

## 1. Data Invariants
1. Every editor draft in `/projects/{projectId}` MUST belong to `request.auth.uid` (`ownerId == request.auth.uid`) with `email_verified == true`.
2. FORMA 2.0 projects (`'shareId' in existing()`) keep `/projects/{projectId}`, `/projects/{projectId}/assets`, `/projects/{projectId}/folders`, and `/projects/{projectId}/items` strictly private to the owner (`ownerId == request.auth.uid`). Visitors NEVER gain access to unpublished drafts or private folders/items.
3. Public visitor presentations live strictly inside `/publishedProjects/{shareId}` and its subcollections (`assets`, `folders`, `items`). Only `allow get` (by exact high-entropy `shareId`) is permitted unauthenticated when `isPublished == true`; `allow list` on `/publishedProjects` is restricted to the owner to prevent scraping.
4. All folder & item writes enforce the Master Gate (`get(/databases/$(database)/documents/projects/$(projectId)).data.ownerId == request.auth.uid`) and item creation validates parent folder existence via `exists(...)`.
5. No binary 3D models, PDFs, or images are stored inside Firestore; only Storage paths and download URLs (`<= 2048` chars) are persisted.
6. `cameraSettings.position` and `cameraSettings.target` are strictly 3-element numeric lists (`size() == 3`, all numeric).
7. `floorSettings`, `wallSettings`, `platformSettings`, and `sceneBackdropSettings` validate `mode`/`shape`/`edgeStyle`/`dimensionUnit`/`imageFit`/`category`, hex color (`#RRGGBB`), bounded UV/material/geometry/blur/zoom scalars, and non-binary texture Storage URLs (`<= 2048` chars).
8. `/projects/{projectId}/galleryImages` and `/projects/{projectId}/presets` are strictly private to the authenticated owner (`ownerId == request.auth.uid` and Master Gate verified). `usages` array is guarded to max 4 valid elements (`'floor' | 'wall' | 'scene' | 'platform'`). Visitors on `/p/:shareId` NEVER query `/galleryImages`.
9. `ownerId`, `id`, `projectId`, `shareId`, `shareUsername`, `storagePrefix`, and `createdAt` are immutable once created. Timestamps must equal `request.time`.

## 2. Dirty Dozen Adversarial Payloads
1. Unauthenticated create on `/projects/p1` -> PERMISSION_DENIED.
2. Unverified email user creating `/projects/p1` -> PERMISSION_DENIED.
3. Identity spoofing: `ownerId` set to another user's UID -> PERMISSION_DENIED.
4. Shadow field injection: extra `isAdmin: true` key on project or published snapshot create -> PERMISSION_DENIED.
5. ID poisoning: `projectId` or `shareId` containing `../` or > 128 chars -> PERMISSION_DENIED.
6. Type/array poisoning: `cameraSettings.position` passed with 10 elements or string elements -> PERMISSION_DENIED.
7. Immutable field mutation: updating `ownerId`, `shareId`, or `createdAt` -> PERMISSION_DENIED.
8. Orphaned folder/item write: creating `/projects/nonexistent/folders/f1` or `/items/i1` with nonexistent `folderId` -> PERMISSION_DENIED.
9. Cross-user draft hijacking: creating/reading `/projects/otherUserProject/folders/f1` -> PERMISSION_DENIED.
10. Draft leakage: unauthenticated visitor reading `/projects/v2_proj_with_shareId` -> PERMISSION_DENIED.
11. Unscoped blanket list leak: listing `/projects` or `/publishedProjects` without `ownerId == request.auth.uid` -> PERMISSION_DENIED.
12. Cross-user publish hijack: creating `/publishedProjects/share_abc` pointing to `projectId` owned by another user -> PERMISSION_DENIED.
13. FloorSettings invalid mode or unbounded roughness rejection -> PERMISSION_DENIED.
14. Gallery image `usages` array injection (`['admin', 'floor', 'wall', 'scene']`) or unauthenticated read on `/projects/p1/galleryImages` -> PERMISSION_DENIED.
15. WallSettings blur out of bounds (`blur: 999`) or SceneBackdrop invalid `imageFit` -> PERMISSION_DENIED.
16. PlatformSettings invalid `shape` or unbounded `thickness` rejection -> PERMISSION_DENIED.
