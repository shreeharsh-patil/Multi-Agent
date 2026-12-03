"use client"

/**
 * Simple JWT token store backed by localStorage.
 *
 * Provides functions to read / write / clear the backend-issued JWT
 * access token across page reloads.
 */

const STORAGE_KEY = "freebuff_access_token"

export function getAccessToken(): string | null {
  if (typeof window === "undefined") return null
  return localStorage.getItem(STORAGE_KEY)
}

export function setAccessToken(token: string): void {
  localStorage.setItem(STORAGE_KEY, token)
}

export function clearAccessToken(): void {
  localStorage.removeItem(STORAGE_KEY)
}

export function isAuthenticated(): boolean {
  return !!getAccessToken()
}

/** True when the server refused the token, as opposed to being slow or unreachable. */
export function isRejectedToken(status?: number): boolean {
  return status === 401 || status === 404
}

const SETTLED_EVENT = "backend-auth-settled"
let settled = false

/** Called once the first attempt to connect to the backend has ended, well or badly. */
export function markAuthSettled(): void {
  settled = true
  window.dispatchEvent(new Event(SETTLED_EVENT))
}

export function isAuthReady(): boolean {
  return settled || isAuthenticated()
}

export function subscribeToAuth(listener: () => void): () => void {
  window.addEventListener(SETTLED_EVENT, listener)
  return () => window.removeEventListener(SETTLED_EVENT, listener)
}
