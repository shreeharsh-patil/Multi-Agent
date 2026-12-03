import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import type { NextAuthOptions } from 'next-auth'
import { isRejectedToken } from '@/lib/auth-store'
import { readReply } from '@/lib/api'

let options: NextAuthOptions
beforeAll(async () => {
  process.env.NEXTAUTH_SECRET = 'test-secret'
  options = (await import('@/lib/auth')).authOptions
})
afterEach(() => vi.unstubAllGlobals())

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const runJwt = (token: Record<string, unknown>) => (options.callbacks!.jwt as any)({ token })

describe('staying signed in', () => {
  it('keeps the backend token when the server is slow or down', () => {
    expect(isRejectedToken(undefined)).toBe(false)
    expect(isRejectedToken(503)).toBe(false)
    expect(isRejectedToken(401)).toBe(true)
  })

  it('renews an expired Google token', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ access_token: 'new', expires_in: 3600 })))
    const token = await runJwt({ accessToken: 'old', refreshToken: 'r', expiresAt: 1 })
    expect(token).toMatchObject({ accessToken: 'new', refreshToken: 'r' })
    expect(token.error).toBeUndefined()
  })

  it('reports a failed renewal and tries again next time', async () => {
    const fetchMock = vi.fn(async () => Response.json({ error: 'invalid_grant' }, { status: 400 }))
    vi.stubGlobal('fetch', fetchMock)
    const token = await runJwt({ accessToken: 'old', refreshToken: 'r', expiresAt: 1 })
    expect(token).toMatchObject({ error: 'RefreshAccessTokenError', expiresAt: 1 })
    await runJwt(token)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })
})

describe('backend replies', () => {
  it('unwraps data and turns failures into readable errors', async () => {
    await expect(readReply(Response.json({ success: true, data: { answer: 'Delhi' } }))).resolves.toEqual({ answer: 'Delhi' })
    await expect(readReply(Response.json({ success: false, error: 'Session not found.' }, { status: 404 }))).rejects.toThrow('Session not found.')
    await expect(readReply(Response.json({ success: false, error: [{ msg: 'x' }] }, { status: 422 }))).rejects.toThrow('(422)')
  })
})
