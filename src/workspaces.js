/**
 * Workspace ownership helpers.
 *
 * Session -> workspace is resolved on the host only (MVP §5.2): registry
 * membership first, then the session header cwd against the registry, then a
 * canonical path comparison as a last resort. The client never guesses.
 */

/** Comparison key for a Windows path (case-insensitive, slash-normalized). */
export function canonicalPathKey(path) {
  if (typeof path !== 'string') return ''
  let s = path.trim().replace(/\//g, '\\').replace(/\\+/g, '\\')
  if (!s) return ''
  if (!/^[A-Za-z]:\\?$/.test(s) && !/^\\\\[^\\]+\\[^\\]+\\?$/.test(s)) {
    s = s.replace(/\\+$/, '')
  } else if (!s.endsWith('\\')) {
    s += '\\'
  }
  return s.toLowerCase()
}

export function samePath(left, right) {
  const a = canonicalPathKey(left)
  return a !== '' && a === canonicalPathKey(right)
}

export function baseName(path) {
  if (typeof path !== 'string' || !path) return ''
  const parts = path.replace(/[\\/]+$/, '').split(/[\\/]/)
  return parts[parts.length - 1] || path
}

function entityView(entity) {
  if (!entity || typeof entity !== 'object') return null
  let id
  let path
  let title
  let sessionIds
  try {
    id = entity.id
    path = entity.path
    title = entity.title
    sessionIds = entity.sessionIds
  } catch {
    return null
  }
  if (typeof path !== 'string' || !path) return null
  return {
    id: id === undefined || id === null ? path : String(id),
    path,
    name: typeof title === 'string' && title.trim() ? title.trim() : baseName(path),
    sessionIds: Array.isArray(sessionIds) ? sessionIds.map(String) : [],
  }
}

async function registryList(registry) {
  if (!registry || typeof registry.list !== 'function') return null
  try {
    const value = registry.list()
    const list = value && typeof value.then === 'function' ? await value : value
    return Array.isArray(list) ? list : []
  } catch {
    return null
  }
}

/**
 * Workspace choices for the settings page. Allowed paths that no longer exist
 * in the registry are still returned so the user can uncheck them.
 */
export async function listWorkspaceChoices(registry, allowedWorkspaces = []) {
  const raw = await registryList(registry)
  const source = raw === null ? 'cwd' : 'registry'
  const items = []
  const seen = new Set()
  for (const entity of raw || []) {
    const view = entityView(entity)
    if (!view || seen.has(canonicalPathKey(view.path))) continue
    seen.add(canonicalPathKey(view.path))
    items.push({ id: view.id, path: view.path, name: view.name })
  }
  for (const path of allowedWorkspaces || []) {
    const key = canonicalPathKey(path)
    if (!key || seen.has(key)) continue
    seen.add(key)
    items.push({ id: path, path, name: baseName(path) })
  }
  return { items, source }
}

/**
 * Resolve the workspace a session belongs to.
 *
 * @param {object} input
 * @param {string} input.sessionId
 * @param {string|null} [input.cwd] session.header.cwd when available
 * @param {object|null} [input.registry] ctx.workspaceRegistry
 * @param {string[]} [input.allowedWorkspaces]
 * @returns {Promise<{id:string|null,path:string|null,name:string|null,allowed:boolean,reason?:string}>}
 */
export async function resolveSessionWorkspace(input) {
  const { sessionId, cwd, registry, allowedWorkspaces = [] } = input || {}
  const allowed = new Set((allowedWorkspaces || []).map(canonicalPathKey).filter(Boolean))
  const raw = await registryList(registry)
  let match = null
  if (raw && sessionId) {
    for (const entity of raw) {
      const view = entityView(entity)
      if (view && view.sessionIds.includes(String(sessionId))) {
        match = view
        break
      }
    }
  }

  // Fall back to the session's cwd through the registry's canonical resolver.
  if (!match && cwd && registry && typeof registry.resolveByPath === 'function') {
    try {
      const resolved = await registry.resolveByPath(cwd)
      match = entityView(resolved)
    } catch {
      match = null
    }
  }

  if (match) {
    const isAllowed = allowed.has(canonicalPathKey(match.path))
    return {
      id: match.id,
      path: match.path,
      name: match.name,
      allowed: isAllowed,
      ...(isAllowed ? {} : { reason: 'workspace_not_enabled' }),
    }
  }

  // Registry unavailable or the directory is unowned: compare the raw cwd.
  if (cwd && typeof cwd === 'string' && cwd.trim()) {
    const isAllowed = allowed.has(canonicalPathKey(cwd))
    return {
      id: null,
      path: cwd,
      name: baseName(cwd),
      allowed: isAllowed,
      ...(isAllowed ? {} : { reason: 'workspace_not_enabled' }),
    }
  }

  return { id: null, path: null, name: null, allowed: false, reason: 'ungrouped' }
}

/** Best-effort read of the live session cwd on the host. */
export function sessionCwd(ctx, sessionId) {
  if (!ctx || !sessionId) return null
  try {
    const sessions =
      typeof ctx.get === 'function' ? ctx.get('sessions') : ctx.sessions
    if (!sessions || typeof sessions.get !== 'function') return null
    const session = sessions.get(sessionId)
    const cwd = session && session.header ? session.header.cwd : null
    return typeof cwd === 'string' && cwd ? cwd : null
  } catch {
    return null
  }
}
