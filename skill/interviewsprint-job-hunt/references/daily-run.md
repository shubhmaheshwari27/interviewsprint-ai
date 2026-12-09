# Daily run, step by step

## 1. Login check
Open every portal listed in the profile, each in its own tab (Chrome tools: create your own tab, pass its `tabId`, close it when done). Confirm the avatar or name is visible, not just page text. Signed out, blocked or showing a setup screen → close that tab, list it in the summary, carry on with the rest.

## 2. Apply
- Search with the portal's filters first: posted in the last 24 h (then 3 days, then 7), experience within the profile's cap, preferred cities or remote, keywords from target roles.
- Fit filter: the stack overlaps the must-have list; years asked ≤ the cap (one more only with a strong stack match); not a skip stack; not on the never-contact list; no fee; location fits.
- Before each application: `find_application` with the job URL (or company + role). Already there → skip. Companies often repost the same job under a new id, so also check company + role.
- Prefer short applies (Naukri "Apply", Instahyre "Interested", LinkedIn Easy Apply with 1–2 pages). Skip long external forms for non-target companies and log them as skipped ("External long form").
- Resume: reorder skills and bullets to mirror the job's keywords. Never add a fact. One tailored PDF per role family per day.
- Screening questions: answer only from the profile and its screening answers. Anything else → leave the tab open, mark the job "waiting for you" in the summary, move on.
- Time box: more than ~3 minutes on one form → leave it for the user.
- Log right away: `upsert_application` (or collect and `sync_applications` in one call at the end of a portal) with company, role, url, portal, appliedOn, status APPLIED, location, and a `jd` summary `{ skills, experience, workMode, keyPoints }`. Never paste the full description.
- Log every screened job with `log_market_signals` (date, portal, company, role, experienceBand, decision APPLIED or SKIPPED, blocker, required skills, url).
- LinkedIn last: it rate-limits the fastest. Stop a portal at its daily cap or the first warning.

## 3. Network on LinkedIn
- Invites without a note, within the daily limit: engineers and engineering managers at target companies, tech recruiters, alumni. Skip anyone pending or connected.
- One message to each new connection (accepted since the last run). Recruiter: who you are in one line, stack, notice period, cities, resume attached. Employee: the role and link, two true lines about your experience, a polite referral ask.
- Stop at LinkedIn's weekly invite warning.

## 4. Recruiter emails
- Find addresses in recent hiring posts ("#hiring react developer", "share your resume", city variants), newest first. Keep only posts that pass the fit filter and publish an email for candidates. Skip "comment your email" posts and other job seekers' addresses.
- Dedupe: the tracker plus a Sent-folder search `in:sent to:<address>`.
- Compose in the user's own mail account in Chrome. Subject: `Application – <Role> – <Name> (<experience>, <stack>, <notice>)`. Body under 150 words: the role, two true achievements with numbers, pay/notice line, links. Attach the tailored resume. Check recipient, subject, body and attachment before Send, then confirm it is in Sent.
- Log it: `upsert_application` with portal "Email", channel EMAIL, contact = the address.

## 5. Summary
Signed-in status per site; applications (company, role, portal, link); tabs waiting for the user and why; invites and messages; emails sent; replies; skipped jobs with reasons; anything that failed to log.
