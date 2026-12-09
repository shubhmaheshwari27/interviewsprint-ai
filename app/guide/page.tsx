import type { Metadata } from "next"
import Link from "next/link"
import { Bot, ClipboardList, ShieldCheck } from "lucide-react"
import { Button } from "@/components/ui/button"

export const metadata: Metadata = {
  title: "Setup guide · InterviewSprint AI",
  description: "Set up InterviewSprint with Claude (or ChatGPT, Codex, Cursor) or without any AI, step by step with screenshots.",
}

type Step = { title: string; body: React.ReactNode; shot?: { src: string; alt: string } }

const WITH_AI: Step[] = [
  {
    title: "Create your account and add your skills",
    body: (
      <>
        Sign up with Google or email, then open <b>Settings → Your skills</b> and add the skills you really have.
        The dashboard shows a <b>Get set up</b> checklist that ticks itself as you go.
      </>
    ),
    shot: { src: "/guide/dashboard.png", alt: "Dashboard with the Get set up checklist" },
  },
  {
    title: "Connect your AI (free, no API key)",
    body: (
      <>
        Open <b>Settings → Connect your AI</b>, pick your app and follow its tab:
        <ul className="mt-2 list-disc pl-5 space-y-1">
          <li><b>Claude.ai / Claude desktop:</b> Settings → Connectors → Add custom connector → paste the connector URL → Connect → Allow.</li>
          <li><b>ChatGPT:</b> Settings → Apps &amp; Connectors → Developer mode → Create → paste the URL.</li>
          <li><b>Claude Code:</b> create a personal token and run the <code>claude mcp add …</code> command shown.</li>
          <li><b>Codex / Cursor:</b> copy the config snippet shown in the tab.</li>
        </ul>
        Connected apps and everything they did are listed on the same card. Disconnect any time.
      </>
    ),
    shot: { src: "/guide/connect-ai.png", alt: "Settings, Connect your AI card with tabs for each app" },
  },
  {
    title: "Install the daily job-hunt skill (Claude)",
    body: (
      <>
        On <b>Settings → Daily job-hunt skill</b>, click <b>Download my skill</b>. The zip comes with a profile pre-filled
        from your account. In Claude Code or the desktop app, unzip it into <code>~/.claude/skills/</code>; on claude.ai,
        upload the zip in Settings → Capabilities → Skills. The first run asks a few questions (pay, notice period,
        limits, companies to avoid) and saves them.
      </>
    ),
    shot: { src: "/guide/claude-skill.png", alt: "Settings, Daily job-hunt skill card with the Download my skill button" },
  },
  {
    title: "Sign in to your job portals in Chrome",
    body: (
      <>
        The skill works through <b>Claude in Chrome</b>. Sign in yourself to LinkedIn, Naukri, Instahyre, Wellfound
        and your mail. The skill never types passwords or codes, never accepts terms for you and skips any site that
        is signed out.
      </>
    ),
  },
  {
    title: "Just ask",
    body: (
      <>
        Try these in your AI chat:
        <ul className="mt-2 list-disc pl-5 space-y-1">
          <li>&ldquo;Run my job hunt&rdquo; (applies, networks and emails within your daily limits, then logs everything here)</li>
          <li>&ldquo;Check my job replies&rdquo; (updates statuses, adds interview rounds, flags tests)</li>
          <li>&ldquo;Prepare me for my next interview&rdquo; (writes prep and saves it on the application)</li>
          <li>&ldquo;What should I learn next?&rdquo; (reads your Market Gap)</li>
        </ul>
        In the desktop app or Claude Code you can schedule the run every weekday and the reply check three times a day.
      </>
    ),
    shot: { src: "/guide/application.png", alt: "Application page with the short job summary and interview prep" },
  },
]

const WITHOUT_AI: Step[] = [
  {
    title: "Add applications, or import your tracker",
    body: (
      <>
        Click <b>Add Application</b> and paste the job posting: we keep a short summary (skills, experience, key
        requirements) instead of the full text. Already track jobs in a spreadsheet? Use <b>Settings → Import job-hunt data</b>{" "}
        with a CSV or Excel file.
      </>
    ),
    shot: { src: "/guide/add-application.png", alt: "Add application form" },
  },
  {
    title: "Save jobs in one click with the browser extension",
    body: (
      <>
        Download the extension from <b>Settings → Browser extension</b>, load it in Chrome (chrome://extensions →
        Developer mode → Load unpacked), paste a token, and save any job you are viewing on LinkedIn, Naukri,
        Instahyre, Wellfound, Indeed or a company site.
      </>
    ),
    shot: { src: "/guide/extension.png", alt: "Settings, Browser extension card" },
  },
  {
    title: "Prepare for interviews",
    body: (
      <>
        Open an application and click <b>Generate AI Analysis</b>. Without any AI it uses a built-in offline analysis; add your
        own Gemini, OpenAI or Claude key in <b>Settings → AI provider</b> for richer questions. Prep works from the job
        summary, so it costs very few tokens.
      </>
    ),
  },
  {
    title: "Learn what the market wants",
    body: (
      <>
        <b>Analytics</b> shows which portals respond. <b>Market Gap</b> shows the skills the jobs you screened ask for,
        which ones you have, and which one would unlock the most roles.
      </>
    ),
    shot: { src: "/guide/market-gap.png", alt: "Market Gap page with skill coverage" },
  },
]

function Steps({ steps }: { steps: Step[] }) {
  return (
    <ol className="space-y-12">
      {steps.map((s, i) => (
        <li key={s.title} className="grid gap-5 md:grid-cols-5 items-start">
          <div className="md:col-span-2">
            <div className="flex items-center gap-3">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-semibold text-primary-foreground">{i + 1}</span>
              <h3 className="text-lg font-semibold text-slate-900 dark:text-white">{s.title}</h3>
            </div>
            <div className="mt-3 text-sm leading-6 text-slate-600 dark:text-slate-400">{s.body}</div>
          </div>
          {s.shot && (
            <figure className="md:col-span-3 overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm bg-white">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={s.shot.src} alt={s.shot.alt} width={1280} height={800} loading="lazy" className="w-full h-auto" />
              <figcaption className="sr-only">{s.shot.alt}</figcaption>
            </figure>
          )}
        </li>
      ))}
    </ol>
  )
}

export default function GuidePage() {
  return (
    <main className="min-h-screen bg-gradient-to-b from-slate-50 to-slate-100 dark:from-slate-950 dark:to-slate-900">
      <div className="mx-auto max-w-6xl px-6 py-14">
        <Link href="/" className="text-sm text-muted-foreground hover:underline">← InterviewSprint AI</Link>
        <h1 className="mt-4 text-4xl font-bold tracking-tight text-slate-900 dark:text-white">Setup guide</h1>
        <p className="mt-3 max-w-2xl text-slate-600 dark:text-slate-400">
          Two ways to use InterviewSprint. With an AI assistant it can run your daily job hunt for you; without one it is
          a fast tracker with analytics and interview prep. Everything here is free.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Button asChild><a href="#with-ai"><Bot className="mr-2 h-4 w-4" /> With Claude or another AI</a></Button>
          <Button asChild variant="outline"><a href="#without-ai"><ClipboardList className="mr-2 h-4 w-4" /> Without AI</a></Button>
          <Button asChild variant="ghost"><Link href="/register">Create account</Link></Button>
        </div>

        <section id="with-ai" className="mt-16 scroll-mt-8">
          <h2 className="text-2xl font-bold text-slate-900 dark:text-white mb-8">With Claude (or ChatGPT, Codex, Cursor)</h2>
          <Steps steps={WITH_AI} />
        </section>

        <section id="without-ai" className="mt-20 scroll-mt-8">
          <h2 className="text-2xl font-bold text-slate-900 dark:text-white mb-8">Without AI</h2>
          <Steps steps={WITHOUT_AI} />
        </section>

        <section className="mt-20 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/70 dark:bg-slate-900/60 p-6">
          <h2 className="flex items-center gap-2 text-xl font-bold text-slate-900 dark:text-white"><ShieldCheck className="h-5 w-5 text-primary" /> Good to know</h2>
          <ul className="mt-4 grid gap-3 text-sm text-slate-600 dark:text-slate-400 md:grid-cols-2">
            <li><b>Cost:</b> the app, the connector and the skill are free. Your AI app's own plan limits still apply.</li>
            <li><b>Token-light:</b> we never store or send full job descriptions, only a short summary made on our server without AI.</li>
            <li><b>Your data:</b> each connection only sees your own account. Disconnect apps or delete tokens in Settings.</li>
            <li><b>Honest by design:</b> the skill only rewords true facts from your profile and leaves unknown form questions for you.</li>
            <li><b>Safe limits:</b> daily caps per portal, stops at the first rate-limit warning, never emails anyone twice.</li>
            <li><b>Try first:</b> the demo account shows everything with sample data, read-only.</li>
          </ul>
          <p className="mt-4 text-sm"><Link href="/privacy" className="underline underline-offset-2">Privacy policy</Link></p>
        </section>
      </div>
    </main>
  )
}
