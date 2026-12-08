"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { signIn } from "next-auth/react"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { z } from "zod"
import { toast } from "sonner"
import { 
  Form, 
  FormControl, 
  FormField, 
  FormItem, 
  FormLabel, 
  FormMessage 
} from "@/components/ui/form"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import Link from "next/link"
import { DemoLoginButton } from "@/components/auth/DemoLoginButton"

const LoginSchema = z.object({
  email: z.string().email("Invalid email address"),
  password: z.string().min(1, "Password is required"),
})

/** Only same-site paths are allowed as a post-login destination (no open redirects). */
function safeCallback(url?: string): string {
  return url && url.startsWith("/") && !url.startsWith("//") && !url.startsWith("/\\") ? url : "/dashboard"
}

/** Friendly text for the error codes Auth.js puts in the URL (?error=…). */
const SIGN_IN_ERRORS: Record<string, string> = {
  OAuthAccountNotLinked: "This email already has an account with a password. Sign in with your email and password, then Google sign-in will work too.",
  AccessDenied: "Google sign-in was cancelled, or this Google account's email isn't verified.",
  OAuthCallbackError: "Google sign-in didn't complete. Please try again.",
  OAuthSignInError: "Couldn't start Google sign-in. Please try again.",
  Configuration: "Sign-in is temporarily unavailable on our side. Please try again in a minute.",
  CredentialsSignin: "Wrong email or password.",
  SessionRequired: "Please sign in to continue.",
}

export function LoginForm({ callbackUrl, error }: { callbackUrl?: string; error?: string } = {}) {
  const errorMessage = error ? (SIGN_IN_ERRORS[error] ?? "Sign-in didn't complete. Please try again.") : null
  const destination = safeCallback(callbackUrl)
  const [isPending, startTransition] = useTransition()
  const [googleLoading, setGoogleLoading] = useState(false)
  const router = useRouter()

  const form = useForm<z.infer<typeof LoginSchema>>({
    resolver: zodResolver(LoginSchema),
    defaultValues: { email: "", password: "" },
  })

  async function onSubmit(values: z.infer<typeof LoginSchema>) {
    startTransition(async () => {
      const result = await signIn("credentials", {
        email: values.email,
        password: values.password,
        redirect: false,
      })

      if (result?.error) {
        toast.error("Invalid credentials")
      } else {
        toast.success("Welcome back!")
        router.push(destination)
        router.refresh()
      }
    })
  }

  return (
    <div className="space-y-6">
      {errorMessage ? (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700 dark:border-red-900/40 dark:bg-red-950/40 dark:text-red-300">
          {errorMessage}
        </div>
      ) : null}
      <div className="space-y-2 text-center">
        <h1 className="text-3xl font-bold">Login</h1>
        <p className="text-muted-foreground">Enter your credentials to access your dashboard</p>
      </div>

      <Form {...form}>
        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
          <FormField
            control={form.control}
            name="email"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Email</FormLabel>
                <FormControl>
                  <Input placeholder="name@example.com" {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="password"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Password</FormLabel>
                <FormControl>
                  <Input type="password" placeholder="••••••••" {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <Button type="submit" className="w-full" loading={isPending} loadingText="Logging in…" disabled={googleLoading}>
            Login
          </Button>
        </form>
      </Form>

      <div className="relative">
        <div className="absolute inset-0 flex items-center">
          <span className="w-full border-t" />
        </div>
        <div className="relative flex justify-center text-xs uppercase">
          <span className="bg-background px-2 text-muted-foreground">Or continue with</span>
        </div>
      </div>

      <Button 
        variant="outline" 
        className="w-full" 
        loading={googleLoading}
        loadingText="Opening Google…"
        disabled={isPending}
        onClick={() => {
          setGoogleLoading(true)
          signIn("google", { callbackUrl: destination })
        }}
      >
        Continue with Google
      </Button>

      <DemoLoginButton className="w-full" />

      <p className="text-center text-sm text-muted-foreground">
        Don&apos;t have an account?{" "}
        <Link href="/register" className="text-primary hover:underline font-medium">
          Register
        </Link>
      </p>
    </div>
  )
}
