'use client'

import { useEffect, useRef } from 'react'
import { usePathname } from 'next/navigation'
import { SessionProvider as NextAuthSessionProvider, signIn, useSession } from 'next-auth/react'
import { toast } from 'sonner'
import { api } from '@/lib/api'
import { getAccessToken, isRejectedToken, markAuthSettled, setAccessToken } from '@/lib/auth-store'
import type { ReactNode } from 'react'

/**
 * Inner component that runs inside NextAuth SessionProvider
 * and exchanges the Google OAuth session for a backend JWT.
 */
function AuthTokenBridge() {
  const { data: session, status } = useSession()
  const pathname = usePathname()
  const settled = useRef(false)
  const running = useRef(false)

  useEffect(() => {
    if (status !== 'authenticated' || !session?.user?.email) return
    if (settled.current || running.current) return

    const connect = async () => {
      if (getAccessToken()) {
        const me = await api.auth.getMe()
        // Keep the token unless the server says it is bad. A server that is
        // still waking up is not a reason to sign anyone out.
        if (me.success || !isRejectedToken(me.status)) return me.success
      }
      const res = await api.auth.login({
        email: session.user.email!,
        name: session.user.name ?? session.user.email!,
        image: session.user.image ?? undefined,
        google_id: session.user.id,
        access_token: session.accessToken,
        refresh_token: session.refreshToken,
      })
      if (res.success && res.data?.access_token) {
        setAccessToken(res.data.access_token)
        return true
      }
      console.error('Backend authentication exchange failed', { error: res.error || 'No access token returned' })
      if (res.status === 401 && pathname !== '/') {
        toast.error('Your Google sign-in has expired', {
          id: 'google-expired',
          duration: Infinity,
          action: { label: 'Sign in again', onClick: () => void signIn('google', { callbackUrl: pathname }) },
        })
      }
      return false
    }

    running.current = true
    connect()
      .then((connected) => {
        settled.current = connected
        if (connected) window.dispatchEvent(new Event('refresh-conversations-list'))
      })
      .catch((error) => {
        console.error('Backend authentication exchange failed', {
          error: error instanceof Error ? error.message : 'Unknown authentication error',
        })
      })
      .finally(() => {
        running.current = false
        markAuthSettled()
      })
  }, [status, session, pathname])

  return null
}

export function SessionProvider({ children }: { children: ReactNode }) {
  return (
    <NextAuthSessionProvider>
      <AuthTokenBridge />
      {children}
    </NextAuthSessionProvider>
  )
}
