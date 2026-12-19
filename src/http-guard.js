/**
 * Host-side request fence for /dsh-tts-api.
 *
 * Ported from dsh-voice-scribe's `isTrustedApiRequest` semantics (which follows
 * dsh-dream-skin / dsh-better-sidebar): a mutating API route is reachable only
 * when the Host is loopback (or explicitly trusted by DSH) and, when an Origin
 * header is present, it is same-origin with Host. Browser "simple" cross-site
 * requests are also rejected via sec-fetch-site.
 *
 * Dependency-free so tests can exercise the real predicate directly.
 */

/** Parse a bare host[:port] authority; reject anything URL-ish. */
export function parseAuthority(authority) {
  if (typeof authority !== 'string' || authority === '' || /[\s\\/@?#]/.test(authority)) {
    return undefined
  }
  try {
    return new URL('http://' + authority)
  } catch {
    return undefined
  }
}

export function isLoopbackHostname(hostname) {
  if (hostname === 'localhost' || hostname === '[::1]') return true
  const parts = hostname.split('.')
  return (
    parts.length === 4 &&
    parts[0] === '127' &&
    parts.every((part) => /^\d{1,3}$/.test(part) && Number(part) <= 255)
  )
}

export function canonicalAuthority(entry, entryUrl) {
  const port = entryUrl.port !== '' ? entryUrl.port : new URL('https://' + entry).port
  return port === '' ? entryUrl.hostname : entryUrl.hostname + ':' + port
}

export function assertTrustedAuthority(entry) {
  const entryUrl = parseAuthority(entry)
  if (entryUrl !== undefined && canonicalAuthority(entry, entryUrl) === entry.toLowerCase()) return
  throw new Error(
    'dsh-tts: trustedHosts entry ' + JSON.stringify(entry) + ' is not a bare host[:port] authority',
  )
}

export function isTrustedAuthority(hostUrl, trustedHosts) {
  return trustedHosts.some((entry) => {
    const entryUrl = parseAuthority(entry)
    if (entryUrl === undefined) return false
    return canonicalAuthority(entry, entryUrl) === entryUrl.hostname
      ? entryUrl.hostname === hostUrl.hostname
      : entryUrl.host === hostUrl.host
  })
}

/**
 * Core fence. Returns false for a missing/garbled Host, a non-loopback Host
 * that is not trusted, a cross-site fetch, or an Origin that does not match
 * Host. A string Origin of "null" (file://) fails `new URL("null")` and is
 * therefore rejected, exactly like the reference implementation.
 */
export function isTrustedApiRequest(req, trustedHosts) {
  const headers = req && req.headers ? req.headers : {}
  const host = typeof headers.host === 'string' ? headers.host : undefined
  if (host === undefined) return false
  const hostUrl = parseAuthority(host)
  if (hostUrl === undefined) return false
  if (!isLoopbackHostname(hostUrl.hostname) && !isTrustedAuthority(hostUrl, trustedHosts || [])) {
    return false
  }
  if (headers['sec-fetch-site'] === 'cross-site') return false
  const origin = headers.origin
  if (origin === undefined) return true
  try {
    return new URL(origin).host === hostUrl.host
  } catch {
    return false
  }
}

/**
 * Validate + filter trustedHosts once (callers cache the result). A bad entry
 * must never throw inside a request handler and 500 every API call.
 */
export function buildTrustedHosts(entries, warn) {
  const out = []
  for (const entry of Array.isArray(entries) ? entries : []) {
    try {
      assertTrustedAuthority(entry)
      out.push(entry)
    } catch (error) {
      if (warn) warn(error && error.message ? error.message : String(error))
    }
  }
  return out
}

/** Best-effort service lookup; services may mount after this plugin. */
function serviceFromContext(ctx, name) {
  if (!ctx) return undefined
  try {
    return typeof ctx.get === 'function' ? ctx.get(name) : ctx[name]
  } catch {
    return undefined
  }
}

function authorityFromUrl(value) {
  if (typeof value !== 'string' || value === '') return undefined
  try {
    return new URL(value).host || undefined
  } catch {
    return undefined
  }
}

/** Format a bind host + listening port as a bare host[:port] authority. */
function authorityFromHostPort(host, port) {
  if (typeof host !== 'string' || host === '') return undefined
  const number = Number(port)
  if (!Number.isInteger(number) || number <= 0 || number > 65535) return undefined
  const literal = host.includes(':') && !host.startsWith('[') ? `[${host}]` : host
  const authority = `${literal}:${number}`
  return parseAuthority(authority) === undefined ? undefined : authority
}

/**
 * Best-effort read of the DSH web startup facts and the live webServer.
 *
 * The desktop Host forwards its own requests (Host header set by the HTTP
 * client, Origin stripped), so when the listener binds a non-loopback address
 * the Host header is that bind address. `webServer.getOrigin()` is the
 * authoritative post-bind form; before `listen` binds (or when the bind has no
 * URL form) fall back to `webServer.host/port` and the `webStartup` flags.
 * Anything unavailable leaves the caller with loopback-only, fail-closed
 * behaviour. The service may mount after this plugin, so callers re-read it
 * periodically rather than failing activation.
 */
export function trustedHostsFromContext(ctx) {
  if (!ctx) return []
  const out = []
  const push = (authority) => {
    if (typeof authority !== 'string' || authority === '') return
    if (!out.includes(authority)) out.push(authority)
  }

  const startup = serviceFromContext(ctx, 'webStartup')
  if (startup && Array.isArray(startup.trustedHosts)) {
    for (const entry of startup.trustedHosts) push(entry)
  }

  const webServer = serviceFromContext(ctx, 'webServer')
  if (!webServer) return out

  let origin
  try {
    if (typeof webServer.getOrigin === 'function') origin = webServer.getOrigin()
  } catch {
    origin = undefined
  }
  const originAuthority = authorityFromUrl(origin)
  if (originAuthority !== undefined) {
    push(originAuthority)
    return out
  }

  // Not bound yet (or no URL form): use the configured bind host plus the
  // requested/actual port when both are known.
  let host
  let port
  try {
    host = webServer.host
    port = webServer.port
  } catch {
    // getters may throw before initialization
  }
  const startupHost = startup && typeof startup.host === 'string' ? startup.host : undefined
  const startupPort = startup && startup.port !== undefined ? startup.port : undefined
  push(authorityFromHostPort(host || startupHost, port !== undefined ? port : startupPort))
  return out
}
