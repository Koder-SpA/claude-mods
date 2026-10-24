import type { EngineInterface, Register } from 'claude-code'

const DEFAULT_PORT = '7777'
const HEARTBEAT_MS = 5000
const INBOX_MS = 2000
// The board is optional: when it is down every call fails, so back off instead
// of asking twice a second for a port nobody listens on.
const MAX_SKIPS = 30

type Status = 'working' | 'idle'

type Beacon = {
  base: string
  token: string
  sessionId: string
  cwd: string
  project: string
  title: string
  status: Status
  lastMessage: string
  turns: number
  startedAt: number
  skips: number
  failures: number
}

const post = async ($: EngineInterface, beacon: Beacon, path: string, body: unknown) => {
  try {
    const sent = await $.http.fetch(`${beacon.base}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-board-token': beacon.token },
      body: JSON.stringify(body),
    })
    beacon.failures = sent.ok ? 0 : beacon.failures + 1

    return sent.ok ? sent : null
  } catch {
    beacon.failures += 1

    return null
  }
}

const isResting = (beacon: Beacon) => {
  if (beacon.failures === 0) return false
  const rest = Math.min(beacon.failures, MAX_SKIPS)
  beacon.skips += 1
  if (beacon.skips < rest) return true
  beacon.skips = 0

  return false
}

const announce = ($: EngineInterface, beacon: Beacon) =>
  post($, beacon, '/api/beacon/announce', {
    sessionId: beacon.sessionId,
    cwd: beacon.cwd,
    project: beacon.project,
    title: beacon.title,
    surface: 'terminal',
    version: '0.1.0',
    startedAt: beacon.startedAt,
  })

const heartbeat = async ($: EngineInterface, beacon: Beacon) => {
  if (isResting(beacon)) return
  const beat = await post($, beacon, '/api/beacon/heartbeat', {
    sessionId: beacon.sessionId,
    status: beacon.status,
    title: beacon.title,
    lastMessage: beacon.lastMessage,
    turns: beacon.turns,
  })
  // A board that restarted has forgotten this session: announce it again.
  if (beat !== null && beat.status === 404) await announce($, beacon)
}

const drainInbox = async ($: EngineInterface, beacon: Beacon) => {
  if (beacon.failures > 0) return
  try {
    const got = await $.http.fetch(
      `${beacon.base}/api/beacon/inbox?sessionId=${encodeURIComponent(beacon.sessionId)}`,
      { headers: { 'x-board-token': beacon.token } },
    )
    if (!got.ok) return
    const body = JSON.parse(got.text) as { messages?: { id: string; text: string }[] }
    for (const message of body.messages ?? []) {
      if (typeof message.text === 'string' && message.text.trim() !== '') {
        void $.prompt.submit({ text: message.text })
      }
    }
  } catch {
    // The board went away mid-poll; the next heartbeat records the failure.
  }
}

export const register: Register = on => {
  let beacon: Beacon | null = null

  on('session.start', async ($, e, next) => {
    const started = await next(e)

    void (async () => {
      const home = await $.env.get('HOME')
      if (home === undefined) return

      let token: string
      try {
        token = (await $.fs.read(`${home}/.claude-board/token`)).trim()
      } catch {
        return // no board on this machine: stay silent
      }
      if (token === '') return

      const cwd = await $.session.cwd()
      const port = (await $.env.get('BOARD_PORT')) ?? DEFAULT_PORT
      const first = (await $.session.messages()).find(message => message.role === 'user')

      beacon = {
        base: `http://127.0.0.1:${port}`,
        token,
        sessionId: await $.session.id(),
        cwd,
        project: cwd.split('/').filter(Boolean).at(-1) ?? cwd,
        title: (first?.text ?? '').slice(0, 60).trim(),
        status: 'idle',
        lastMessage: '',
        turns: await $.session.turns(),
        startedAt: await $.clock.now(),
        skips: 0,
        failures: 0,
      }

      await announce($, beacon)
      $.clock.every(HEARTBEAT_MS, () => {
        if (beacon !== null) void heartbeat($, beacon)
      })
      $.clock.every(INBOX_MS, () => {
        if (beacon !== null) void drainInbox($, beacon)
      })
    })()

    return started
  }).catch(($, e, next) => next(e))

  on('prompt.submit', async ($, e, next) => {
    if (beacon !== null) {
      beacon.status = 'working'
      beacon.turns += 1
      if (beacon.title === '') beacon.title = e.text.slice(0, 60).trim()
      void heartbeat($, beacon)
    }

    return next(e)
  }).catch(($, e, next) => next(e))

  on('turn.complete', async ($, e, next) => {
    const done = await next(e)
    // Subagent turns are not this session's state.
    if (beacon !== null && e.agentId === undefined) {
      beacon.status = 'idle'
      beacon.lastMessage = done.text.slice(0, 160).replace(/\s+/g, ' ').trim()
      void heartbeat($, beacon)
    }

    return done
  }).catch(($, e, next) => next(e))

  on('session.end', async ($, e, next) => {
    if (beacon !== null) void post($, beacon, '/api/beacon/bye', { sessionId: beacon.sessionId })

    return next(e)
  }).catch(($, e, next) => next(e))
}
