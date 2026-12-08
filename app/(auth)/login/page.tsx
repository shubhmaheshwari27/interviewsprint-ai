import { LoginForm } from "@/components/auth/LoginForm"

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ callbackUrl?: string | string[]; error?: string | string[] }> }) {
  const { callbackUrl, error } = await searchParams
  return (
    <main className="flex min-h-screen items-center justify-center p-6 bg-slate-50 dark:bg-slate-950">
      <div className="w-full max-w-md bg-white dark:bg-slate-900 p-8 rounded-2xl shadow-xl border border-slate-200 dark:border-slate-800">
        <LoginForm
          callbackUrl={Array.isArray(callbackUrl) ? callbackUrl[0] : callbackUrl}
          error={Array.isArray(error) ? error[0] : error}
        />
      </div>
    </main>
  )
}
