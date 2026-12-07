export type AppRoute =
  | { name: 'home' }
  | { name: 'upload' }
  | { name: 'editor'; projectId?: string }
  | { name: 'viewer' }
  | { name: 'open' }
  | { name: 'public-share'; shareId: string }
  | { name: 'public-project'; username: string; projectId: string };

export function parsePathname(pathname: string): AppRoute {
  const clean = pathname.replace(/\/+$/, '') || '/';

  if (clean === '/') {
    return { name: 'home' };
  }
  if (clean === '/upload') {
    return { name: 'upload' };
  }
  if (clean === '/editor') {
    return { name: 'editor' };
  }
  const editorMatch = clean.match(/^\/editor\/([a-zA-Z0-9_\-]+)$/);
  if (editorMatch) {
    return { name: 'editor', projectId: editorMatch[1] };
  }
  if (clean === '/viewer') {
    return { name: 'viewer' };
  }
  if (clean === '/open') {
    return { name: 'open' };
  }

  const shareMatch = clean.match(/^\/p\/([a-zA-Z0-9_\-]+)$/);
  if (shareMatch) {
    return {
      name: 'public-share',
      shareId: shareMatch[1],
    };
  }

  const publicMatch = clean.match(/^\/p\/([a-zA-Z0-9_\-]+)\/([a-zA-Z0-9_\-]+)$/);
  if (publicMatch) {
    return {
      name: 'public-project',
      username: publicMatch[1].toLowerCase(),
      projectId: publicMatch[2],
    };
  }

  return { name: 'home' };
}

export function routeToPath(route: AppRoute): string {
  switch (route.name) {
    case 'home':
      return '/';
    case 'upload':
      return '/upload';
    case 'editor':
      return route.projectId ? `/editor/${route.projectId}` : '/editor';
    case 'viewer':
      return '/viewer';
    case 'open':
      return '/open';
    case 'public-share':
      return `/p/${route.shareId}`;
    case 'public-project':
      return `/p/${route.username}/${route.projectId}`;
  }
}

export type ParsedLinkResult =
  | { ok: true; kind: 'share'; shareId: string; path: string }
  | { ok: true; kind: 'legacy'; username: string; projectId: string; path: string }
  | { ok: false; error: string };

/**
 * Validates and extracts either permanent :shareId (/p/:shareId)
 * or legacy (:username, :id) (/p/:username/:id) from a pasted FORMA share link.
 */
export function parseSharedProjectLink(rawInput: string): ParsedLinkResult {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return {
      ok: false,
      error: 'Pegá un enlace compartido para poder buscar el proyecto.',
    };
  }

  let pathname = '';

  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      pathname = parsed.pathname;
    } catch {
      return {
        ok: false,
        error: 'La URL ingresada no tiene un formato válido.',
      };
    }
  } else {
    pathname = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  }

  const normalized = pathname.replace(/\/+$/, '');

  const shareMatch = normalized.match(/^\/p\/([a-zA-Z0-9_\-]+)$/);
  if (shareMatch) {
    const shareId = shareMatch[1];
    return {
      ok: true,
      kind: 'share',
      shareId,
      path: `/p/${shareId}`,
    };
  }

  const legacyMatch = normalized.match(/^\/p\/([a-zA-Z0-9_\-]+)\/([a-zA-Z0-9_\-]+)$/);
  if (legacyMatch) {
    const username = legacyMatch[1].toLowerCase();
    const projectId = legacyMatch[2];
    return {
      ok: true,
      kind: 'legacy',
      username,
      projectId,
      path: `/p/${username}/${projectId}`,
    };
  }

  return {
    ok: false,
    error:
      'El formato del enlace no corresponde a un proyecto de FORMA. Debe seguir el formato /p/codigo-del-proyecto.',
  };
}
