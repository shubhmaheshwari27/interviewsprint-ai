import { Card, CardContent } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { formatDigest, type JdDigest } from "@/lib/jd-digest"

/** The compact job summary we keep instead of the full posting. */
export function JdDigestCard({ digest, legacyText }: { digest: JdDigest | null; legacyText?: string | null }) {
  if (!digest) {
    return (
      <Card>
        <CardContent className="pt-6 text-sm text-muted-foreground">
          No job description yet. Edit this application and paste the posting: we keep a short summary (skills, experience,
          key requirements) and drop the rest, so AI prep stays fast and cheap.
        </CardContent>
      </Card>
    )
  }

  const kept = formatDigest(digest).length
  const saved = digest.sourceChars > kept ? Math.round((1 - kept / digest.sourceChars) * 100) : null
  const facts = [digest.experience, digest.workMode, digest.employment, digest.education].filter(Boolean) as string[]

  return (
    <Card>
      <CardContent className="pt-6 space-y-4 text-sm">
        {facts.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {facts.map((f) => (
              <Badge key={f} variant="outline">{f}</Badge>
            ))}
          </div>
        )}
        {digest.skills.length > 0 && (
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground mb-2">Skills asked for</p>
            <div className="flex flex-wrap gap-1.5">
              {digest.skills.map((s) => (
                <Badge key={s} variant="secondary">{s}</Badge>
              ))}
            </div>
          </div>
        )}
        {digest.keyPoints.length > 0 && (
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground mb-2">Key requirements</p>
            <ul className="list-disc pl-5 space-y-1 text-slate-600 dark:text-slate-400">
              {digest.keyPoints.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          </div>
        )}
        <p className="text-xs text-muted-foreground">
          Short summary made on our server without AI.
          {saved !== null && saved > 0 ? ` It is ${saved}% smaller than the original posting, so AI prep uses far fewer tokens.` : ""}
        </p>
        {legacyText && (
          <details className="text-xs">
            <summary className="cursor-pointer text-muted-foreground">Original text (saved before summaries)</summary>
            <div className="mt-2 whitespace-pre-wrap text-slate-600 dark:text-slate-400">{legacyText}</div>
          </details>
        )}
      </CardContent>
    </Card>
  )
}
