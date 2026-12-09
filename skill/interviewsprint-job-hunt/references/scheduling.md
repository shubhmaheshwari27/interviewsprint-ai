# Running it every day

Only set these up after the user says yes, and use their time zone.

## Claude desktop app or Claude Code
Create scheduled tasks (the app's scheduled tasks, or `/schedule` in Claude Code):
- **Daily job hunt**, weekdays at 09:30: "Run my InterviewSprint job hunt (daily run) using the interviewsprint-job-hunt skill."
- **Inbox check**, 10:00, 15:00 and 20:00: "Run the inbox check from the interviewsprint-job-hunt skill."
- Optional **weekly review**, Sundays at 18:00: use the connector's `weekly_review` prompt.

Chrome must be open and signed in to the portals when a run starts. A run never signs in for the user.

## claude.ai
Install the skill (Settings → Capabilities → Skills → upload the zip) and connect InterviewSprint as a custom connector. Then say "run my job hunt" whenever you want a run. Scheduled runs need the desktop app or Claude Code.
