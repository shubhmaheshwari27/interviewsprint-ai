import Link from "next/link"
import { redirect } from "next/navigation"
import { Briefcase, KeyRound, Mail, Shield, User, Wrench } from "lucide-react"
import { auth } from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"

export const metadata = { title: "Profile · InterviewSprint AI" }

/** Only real account data: nothing on this page is a placeholder. */
export default async function ProfilePage() {
  const session = await auth()
  if (!session?.user?.id) redirect("/login")

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: {
      name: true,
      email: true,
      image: true,
      createdAt: true,
      isDemo: true,
      skills: true,
      password: true,
      accounts: { select: { provider: true } },
      _count: { select: { applications: true } },
    },
  })
  if (!user) redirect("/login")

  const signIn = [
    ...(user.password ? ["Email and password"] : []),
    ...[...new Set(user.accounts.map((a) => a.provider))].map((p) => (p === "google" ? "Google" : p)),
  ]
  const memberSince = user.createdAt.toLocaleDateString("en-GB", { month: "long", year: "numeric" })

  return (
    <div className="space-y-10">
      <div className="space-y-1.5">
        <h1 className="text-4xl font-bold tracking-tight text-slate-900 dark:text-white">Your Profile</h1>
        <p className="text-lg text-muted-foreground">Your account details.</p>
      </div>

      <div className="grid gap-8 lg:grid-cols-3">
        <Card className="overflow-hidden border-slate-200 dark:border-slate-800 lg:col-span-1 h-fit">
          <div className="h-24 bg-gradient-to-r from-primary/20 via-primary/10 to-transparent" />
          <CardContent className="pt-0 -mt-12 text-center">
            <div className="inline-block rounded-full border-4 border-white dark:border-slate-950 shadow-xl mb-4">
              <Avatar className="h-24 w-24">
                <AvatarImage src={user.image || ""} alt="" />
                <AvatarFallback className="text-2xl">{user.name?.charAt(0) ?? "?"}</AvatarFallback>
              </Avatar>
            </div>
            <h2 className="text-2xl font-bold">{user.name ?? "No name set"}</h2>
            <p className="text-muted-foreground text-sm">{user.email}</p>
            {user.isDemo && <Badge variant="secondary" className="mt-3 rounded-full">Read-only demo account</Badge>}
            <p className="mt-4 text-sm text-muted-foreground">Member since {memberSince}</p>
          </CardContent>
        </Card>

        <Card className="border-slate-200 dark:border-slate-800 lg:col-span-2">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <User className="h-5 w-5 text-primary" /> Account
            </CardTitle>
            <CardDescription>To change your skills, connect an AI app or manage tokens, use Settings.</CardDescription>
          </CardHeader>
          <CardContent>
            <dl className="grid gap-6 sm:grid-cols-2">
              <div className="space-y-1">
                <dt className="text-sm font-medium text-muted-foreground flex items-center gap-2"><Mail className="h-3.5 w-3.5" /> Email</dt>
                <dd className="font-semibold break-all">{user.email}</dd>
              </div>
              <div className="space-y-1">
                <dt className="text-sm font-medium text-muted-foreground flex items-center gap-2"><KeyRound className="h-3.5 w-3.5" /> Sign-in</dt>
                <dd className="font-semibold">{signIn.length ? signIn.join(" · ") : "Not set"}</dd>
              </div>
              <div className="space-y-1">
                <dt className="text-sm font-medium text-muted-foreground flex items-center gap-2"><Briefcase className="h-3.5 w-3.5" /> Applications tracked</dt>
                <dd className="font-semibold">{user._count.applications}</dd>
              </div>
              <div className="space-y-1">
                <dt className="text-sm font-medium text-muted-foreground flex items-center gap-2"><Wrench className="h-3.5 w-3.5" /> Skills</dt>
                <dd className="font-semibold">
                  {user.skills.length ? `${user.skills.length} listed` : <Link href="/dashboard/settings" className="underline underline-offset-2">Add your skills</Link>}
                </dd>
              </div>
            </dl>
            {user.skills.length > 0 && (
              <div className="mt-6 flex flex-wrap gap-2">
                {user.skills.map((s) => <Badge key={s} variant="secondary">{s}</Badge>)}
              </div>
            )}
            <p className="mt-8 flex items-center gap-2 text-sm text-muted-foreground">
              <Shield className="h-4 w-4" /> Your data is only visible to you. See the <Link href="/privacy" className="underline underline-offset-2">privacy policy</Link>.
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
