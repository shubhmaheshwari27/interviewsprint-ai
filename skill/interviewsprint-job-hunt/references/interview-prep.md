# Interview prep (no API key needed)

1. `get_application` for the job: role, company, status, notes, interview rounds and `jd`, a short job summary (skills, experience, key requirements). Don't fetch the full posting again unless the user asks.
2. `whoami` for the user's skills, plus the profile's resume facts.
3. Write the guide yourself:
   - 8–15 likely questions for this role and stack (technical first, then behavioral), each with a short model answer built from the user's real experience.
   - Real skill gaps: skills in `jd.skills` that are not in the user's skills, with why they matter.
   - Resume / talking-point tips: which true projects and numbers to lead with.
   - A short plan: what to study each day until the interview.
   Never invent experience; mark anything the user must fill in as `[fill in]`.
4. Save it with `save_interview_prep` so it appears on the application page in InterviewSprint.
5. Give the user a short summary: a 60-second intro, the 5 questions most likely to come up, and 3 questions to ask the interviewer.
6. Optional: if the user wants a study page, build one as an artifact or HTML file from the same content.

Never feed answers during a live or AI-proctored interview or test.
