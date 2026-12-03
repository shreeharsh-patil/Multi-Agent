import { redirect } from 'next/navigation'
import { LoginForm } from './login-form'
import { getSession } from '@/lib/session'

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams
  // The landing page links here, so someone who is already signed in goes straight to the app.
  if (!error && (await getSession())) redirect('/dashboard')
  return <LoginForm initialError={Boolean(error)} />
}
