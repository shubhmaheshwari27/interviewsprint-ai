import Link from "next/link"
import { redirect } from "next/navigation"
import { MessageSquarePlus, Link2 } from "lucide-react"
import type { Prisma } from "@prisma/client"
import { auth } from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import { DEMO_READ_ONLY_MESSAGE, getSessionUser } from "@/lib/session-user"
import {
  FEEDBACK_CATEGORIES,
  FEEDBACK_STATUSES,
  type FeedbackCategory,
  type FeedbackStatus,
  isFeedbackAdmin,
} from "@/lib/feedback"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { FeedbackForm } from "@/components/feedback/FeedbackForm"
import { VoteButton } from "@/components/feedback/VoteButton"
import { StatusSelect } from "@/components/feedback/StatusSelect"
import { cn } from "@/lib/utils"

export const metadata = { title: "Feedback · InterviewSprint AI" }

type Props = { searchParams: Promise<{ category?: string; status?: string; sort?: string; from?: string }> }

const STATUS_STYLE: Record<FeedbackStatus, string> = {
  OPEN: "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300",
  PLANNED: "bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-300",
  IN_PROGRESS: "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300",
  DONE: "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300",
  DECLINED: "bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-300",
}

export default async function FeedbackPage({ searchParams }: Props) {
  const [user, session] = await Promise.all([getSessionUser(), auth()])
  if (!user) redirect("/login")
  const admin = isFeedbackAdmin(session?.user?.email)

  const params = await searchParams
  const category = params.category && params.category in FEEDBACK_CATEGORIES ? (params.category as FeedbackCategory) : undefined
  const status = params.status && params.status in FEEDBACK_STATUSES ? (params.status as FeedbackStatus) : undefined
  const sort = params.sort === "new" ? "new" : "top"
  const fromPage = params.from?.startsWith("/dashboard") ? params.from : undefined

  const where: Prisma.FeedbackWhereInput = { ...(category ? { category } : {}), ...(status ? { status } : {}) }
  const items = await prisma.feedback.findMany({
    where,
    orderBy: sort === "new" ? [{ createdAt: "desc" }] : [{ voteCount: "desc" }, { createdAt: "desc" }],
    take: 100,
    select: {
      id: true,
      category: true,
      title: true,
      description: true,
      link: true,
      status: true,
      voteCount: true,
      createdAt: true,
      userId: true,
      // Contact email and page are for the owner only.
      ...(admin ? { contactEmail: true, page: true, user: { select: { email: true } } } : {}),
      votes: { where: { userId: user.id }, select: { id: true } },
    },
  })

  const href = (patch: Record<string, string | undefined>) => {
    const next = { category, status, sort: sort === "top" ? undefined : sort, ...patch }
    const q = new URLSearchParams(Object.entries(next).filter(([, v]) => v) as [string, string][])
    return `/dashboard/feedback${q.size ? `?${q}` : ""}`
  }
  const chip = (active: boolean) =>
    cn(
      "rounded-full border px-3 py-1 text-xs font-medium transition-colors",
      active ? "border-primary bg-primary text-primary-foreground" : "border-slate-200 text-slate-600 hover:border-primary/60 dark:border-slate-700 dark:text-slate-300"
    )

  return (
    <div className="space-y-8">
      <div className="space-y-1.5">
        <h1 className="text-4xl font-bold tracking-tight text-slate-900 dark:text-white">Feedback</h1>
        <p className="text-lg text-muted-foreground">Suggest a feature, report a bug, or upvote what others asked for.</p>
      </div>

      <Card className="border-slate-200 dark:border-slate-800">
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><MessageSquarePlus className="h-5 w-5 text-primary" /> Send feedback</CardTitle>
          <CardDescription>{user.isDemo ? DEMO_READ_ONLY_MESSAGE : "Short and specific works best. You can send up to 5 a day."}</CardDescription>
        </CardHeader>
        <CardContent>
          <FeedbackForm disabled={user.isDemo} fromPage={fromPage} />
        </CardContent>
      </Card>

      <section aria-labelledby="board-heading" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="board-heading" className="text-2xl font-bold text-slate-900 dark:text-white">Board</h2>
          <div className="flex gap-2" role="group" aria-label="Sort">
            <Link href={href({ sort: undefined })} className={chip(sort === "top")} aria-current={sort === "top" ? "true" : undefined}>Most votes</Link>
            <Link href={href({ sort: "new" })} className={chip(sort === "new")} aria-current={sort === "new" ? "true" : undefined}>Newest</Link>
          </div>
        </div>
        <nav className="flex flex-wrap gap-2" aria-label="Filter by type">
          <Link href={href({ category: undefined })} className={chip(!category)}>All types</Link>
          {Object.entries(FEEDBACK_CATEGORIES).map(([value, label]) => (
            <Link key={value} href={href({ category: value })} className={chip(category === value)}>{label}</Link>
          ))}
        </nav>
        <nav className="flex flex-wrap gap-2" aria-label="Filter by status">
          <Link href={href({ status: undefined })} className={chip(!status)}>Any status</Link>
          {Object.entries(FEEDBACK_STATUSES).map(([value, label]) => (
            <Link key={value} href={href({ status: value })} className={chip(status === value)}>{label}</Link>
          ))}
        </nav>

        {items.length === 0 ? (
          <Card className="border-dashed border-2 py-10">
            <CardContent className="text-center text-muted-foreground">
              {category || status ? "Nothing matches these filters." : "No feedback yet. Be the first to suggest something."}
            </CardContent>
          </Card>
        ) : (
          <ul className="space-y-3">
            {items.map((item) => {
              const s = (item.status in FEEDBACK_STATUSES ? item.status : "OPEN") as FeedbackStatus
              const extra = item as typeof item & { contactEmail?: string | null; page?: string | null; user?: { email: string } }
              return (
                <li key={item.id}>
                  <Card className="border-slate-200 dark:border-slate-800">
                    <CardContent className="flex gap-4 p-4">
                      <VoteButton id={item.id} voted={item.votes.length > 0} count={item.voteCount} disabled={user.isDemo} />
                      <div className="min-w-0 flex-1 space-y-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-semibold text-slate-900 dark:text-white">{item.title}</h3>
                          <Badge variant="outline">{FEEDBACK_CATEGORIES[item.category as FeedbackCategory] ?? item.category}</Badge>
                          <span className={cn("rounded-full px-2 py-0.5 text-xs font-medium", STATUS_STYLE[s])}>{FEEDBACK_STATUSES[s]}</span>
                          {item.userId === user.id && <span className="text-xs text-muted-foreground">· yours</span>}
                        </div>
                        <p className="whitespace-pre-line break-words text-sm text-slate-600 dark:text-slate-400">{item.description}</p>
                        <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                          <time dateTime={item.createdAt.toISOString()}>{item.createdAt.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}</time>
                          {item.link && (
                            <a href={item.link} target="_blank" rel="noopener noreferrer nofollow ugc" className="inline-flex items-center gap-1 underline underline-offset-2">
                              <Link2 className="h-3 w-3" aria-hidden /> Attachment link
                            </a>
                          )}
                          {admin && (
                            <>
                              {extra.user?.email && <span>From {extra.user.email}</span>}
                              {extra.contactEmail && <span>Reply to {extra.contactEmail}</span>}
                              {extra.page && <span>On {extra.page}</span>}
                              <StatusSelect id={item.id} status={s} />
                            </>
                          )}
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                </li>
              )
            })}
          </ul>
        )}
      </section>
    </div>
  )
}
