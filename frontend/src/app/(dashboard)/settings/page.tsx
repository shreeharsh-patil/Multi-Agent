'use client'

import { useState, useEffect } from 'react'
import { useSession, signIn, signOut } from 'next-auth/react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { StatusBadge } from '@/components/flawik/status-badge'
import { Switch } from '@/components/ui/switch'
import { api } from '@/lib/api'
import { clearAccessToken } from '@/lib/auth-store'
import Link from 'next/link'
import { CalendarDays, CheckCircle2, CheckSquare, HardDrive, Loader2, LogOut, Mail, type LucideIcon } from 'lucide-react'

const GOOGLE_SERVICES: ReadonlyArray<{ name: string; use: string; icon: LucideIcon; href?: string }> = [
  { name: 'Drive', use: 'Find, open and save files', icon: HardDrive, href: '/drive' },
  { name: 'Calendar', use: 'List, create and move events', icon: CalendarDays },
  { name: 'Gmail', use: 'Search and read email', icon: Mail },
  { name: 'Tasks', use: 'Read and update to-do lists', icon: CheckSquare },
]

export default function SettingsPage() {
  const { data: session } = useSession()
  const expired = Boolean(session?.accessToken && session.error)
  const connected = Boolean(session?.accessToken) && !expired

  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [settingsError, setSettingsError] = useState<string | null>(null)
  const [settingsSuccess, setSettingsSuccess] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [preferences, setPreferences] = useState({
    theme: 'light',
    defaultModel: 'gemini-2.5-flash',
    notifications: true,
    language: 'en',
    useOpendocumentsRag: false,
  })

  useEffect(() => {
    const loadPreferences = async () => {
      try {
        const res = await api.auth.getMe()
        if (res.success && res.data) {
          setName(res.data.name || '')
          setPreferences({
            theme: res.data.preferences?.theme ?? 'light',
            defaultModel: res.data.preferences?.defaultModel ?? 'gemini-2.5-flash',
            notifications: res.data.preferences?.notifications ?? true,
            language: res.data.preferences?.language ?? 'en',
            useOpendocumentsRag: res.data.preferences?.useOpendocumentsRag ?? false,
          })
        }
      } catch (e) {
        console.error('Failed to load preferences', e)
      } finally {
        setLoading(false)
      }
    }
    loadPreferences()
  }, [])

  const handleTogglePreference = async (key: string, value: any) => {
    const prevPrefs = preferences
    const updatedPrefs = { ...prevPrefs, [key]: value }
    setPreferences(updatedPrefs)
    setSettingsError(null)
    try {
      const res = await api.auth.updateMe({ preferences: updatedPrefs })
      if (!res.success) {
        setSettingsError(res.error || 'Failed to save preference')
        setPreferences(prevPrefs)
      }
    } catch (e) {
      setSettingsError('Failed to save preference')
      setPreferences(prevPrefs)
    }
  }

  const handleProfileSave = async () => {
    setSaving(true)
    setSettingsError(null)
    setSettingsSuccess(null)
    try {
      const res = await api.auth.updateMe({ name })
      if (res.success) {
        setSettingsSuccess('Profile updated')
      } else {
        setSettingsError(res.error || 'Failed to update profile')
      }
    } catch (e) {
      setSettingsError('Failed to update profile')
    } finally {
      setSaving(false)
    }
  }

  const handleLogout = async () => {
    clearAccessToken()
    await signOut({ callbackUrl: '/login' })
  }

  if (loading) {
    return (
      <div className="flex h-[50vh] items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    )
  }

  return (
    <div className="mx-auto w-full min-w-0 max-w-3xl space-y-8 pb-12 animate-fade-in">
      <div>
        <h1 className="text-2xl font-semibold text-foreground sm:text-[28px]">Settings</h1>
        <p className="text-sm text-muted-foreground mt-1">Your account, connections and preferences</p>
      </div>

      {settingsError && (
        <div className="bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-3 rounded-[8px] flex items-center justify-between">
          <span>{settingsError}</span>
          <Button variant="link" size="sm" className="text-red-700 underline p-0 h-auto" onClick={() => setSettingsError(null)}>
            Dismiss
          </Button>
        </div>
      )}

      {settingsSuccess && (
        <div className="bg-green-50 border border-green-200 text-green-700 text-sm px-4 py-3 rounded-[8px] flex items-center justify-between">
          <span>{settingsSuccess}</span>
          <Button variant="link" size="sm" className="text-green-700 underline p-0 h-auto" onClick={() => setSettingsSuccess(null)}>
            Dismiss
          </Button>
        </div>
      )}

      {/* Profile */}
      <Card>
        <CardHeader className="p-6 pb-0">
          <CardTitle className="text-base font-semibold">
            Profile
          </CardTitle>
          <CardDescription>Manage your account information</CardDescription>
        </CardHeader>
        <CardContent className="space-y-5 p-6">
          <div className="grid gap-2">
            <Label htmlFor="name">Name</Label>
            <Input id="name" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="email">Email</Label>
            <Input id="email" type="email" value={session?.user?.email || ''} disabled className="opacity-70" />
          </div>
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <CheckCircle2 className="h-4 w-4 text-[#1f8a65]" />
            Signed in with Google
          </div>
          <Button onClick={handleProfileSave} disabled={saving}>
            {saving && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
            Save Changes
          </Button>
        </CardContent>
      </Card>

      {/* Google services */}
      <Card>
        <CardHeader className="p-6 pb-0">
          <CardTitle className="text-base font-semibold">Google services</CardTitle>
          <CardDescription>One Google sign-in covers all of these. Agents only use them when you ask.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-5 p-6">
          <ul className="divide-y divide-border rounded-lg border border-border">
            {GOOGLE_SERVICES.map(({ name: service, use, icon: Icon, href }) => (
              <li key={service} className="flex items-center gap-3 px-4 py-3">
                <Icon className="h-[18px] w-[18px] shrink-0 text-muted-foreground" strokeWidth={1.75} aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-foreground">{href && connected ? <Link href={href} className="hover:underline">{service}</Link> : service}</p>
                  <p className="text-[13px] text-muted-foreground">{use}</p>
                </div>
                <StatusBadge tone={connected ? 'ok' : expired ? 'error' : 'off'}>{connected ? 'Connected' : expired ? 'Expired' : 'Not connected'}</StatusBadge>
              </li>
            ))}
          </ul>
          <Button variant={connected ? 'outline' : 'default'} onClick={() => signIn('google', { callbackUrl: '/settings' })}>
            {connected || expired ? 'Reconnect Google' : 'Connect Google'}
          </Button>
        </CardContent>
      </Card>

      {/* Knowledge */}
      <section>
        <Card>
          <CardHeader className="p-6 pb-0">
            <CardTitle className="text-base font-semibold">
                Document search
            </CardTitle>
            <CardDescription>Use your own OpenDocuments server instead of the built-in search</CardDescription>
          </CardHeader>
          <CardContent className="space-y-5 p-6">
            <div className="flex items-center justify-between">
              <div className="space-y-0.5">
                <Label>Enable OpenDocuments</Label>
                <p className="text-sm text-muted-foreground">
                  Send file searches to OpenDocuments
                </p>
              </div>
              <Switch
                checked={preferences.useOpendocumentsRag}
                onCheckedChange={(checked) => handleTogglePreference('useOpendocumentsRag', checked)}
              />
            </div>

          </CardContent>
        </Card>
      </section>

      {/* Notifications */}
      <Card>
        <CardHeader className="p-6 pb-0">
          <CardTitle className="text-base font-semibold">
            Notifications
          </CardTitle>
          <CardDescription>Configure your notification preferences</CardDescription>
        </CardHeader>
        <CardContent className="p-6">
          <div className="flex items-center justify-between">
            <div className="space-y-0.5">
              <Label>Push Notifications</Label>
              <p className="text-sm text-muted-foreground">Receive push notifications</p>
            </div>
            <Switch
              checked={preferences.notifications}
              onCheckedChange={(checked) => handleTogglePreference('notifications', checked)}
            />
          </div>
        </CardContent>
      </Card>

      {/* Sign Out */}
      <Card className="border-destructive/20">
        <CardHeader className="p-6 pb-0">
          <CardTitle className="text-base font-semibold">
            Sign Out
          </CardTitle>
          <CardDescription>End your current session</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4 p-6">
          <p className="text-sm text-muted-foreground leading-relaxed">
            Signed in as <span className="font-semibold text-foreground">{session?.user?.email || 'Unknown'}</span>.
            Signing out will redirect you to the login page.
          </p>
          <Button
            variant="outline"
            className="gap-2 border-destructive/30 text-destructive hover:bg-destructive/5 hover:text-destructive"
            onClick={handleLogout}
          >
            <LogOut className="h-4 w-4" />
            Sign Out
          </Button>
        </CardContent>
      </Card>
    </div>
  )
}
