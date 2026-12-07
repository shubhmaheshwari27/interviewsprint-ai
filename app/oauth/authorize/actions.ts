"use server"

import { redirect } from "next/navigation"
import { getSessionUser } from "@/lib/session-user"
import { issueAuthorizationCode, validateAuthorizeRequest } from "@/lib/mcp/authorize"
import { buildRedirect } from "@/lib/mcp/oauth"

/**
 * Approve or deny an AI app's connection request. The original query string is
 * re-validated here; nothing from the form is trusted on its own.
 */
export async function decideAuthorization(formData: FormData) {
  const query = String(formData.get("query") ?? "")
  const decision = String(formData.get("decision") ?? "")
  const params = Object.fromEntries(new URLSearchParams(query)) as Record<string, string>

  const user = await getSessionUser()
  if (!user) redirect(`/login?callbackUrl=${encodeURIComponent(`/oauth/authorize?${query}`)}`)

  const v = await validateAuthorizeRequest(params)
  if (!v.ok) {
    if ("redirect" in v) redirect(buildRedirect(v.redirect, { error: v.error, error_description: v.description, state: v.state }))
    redirect(`/oauth/authorize?${query}`)
  }

  if (decision !== "approve" || user.isDemo) {
    redirect(buildRedirect(v.req.redirectUri, { error: "access_denied", error_description: "The user declined the connection.", state: v.req.state }))
  }

  const code = await issueAuthorizationCode(user.id, v.req)
  redirect(buildRedirect(v.req.redirectUri, { code, state: v.req.state }))
}
