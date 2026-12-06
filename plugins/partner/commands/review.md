---
description: Call the fresh-context reviewer on the current disagreement
argument-hint: [optional focus]
---

Call the `partner-reviewer` agent on the current disagreement. Extra focus from the user, if any: $ARGUMENTS

1. If there is no current disagreement, say so and ask the user what to review. Stop here.
2. Draft the reviewer's brief, and nothing else:
   - The proposed change: a diff or a precise description, with file paths.
   - The user's position: max 5 lines, stated as strongly and fairly as you can.
   - Your position: max 5 lines.
   Do not include the conversation, your tone, or who said what first.
3. Show the full brief to the user and ask: "Is your position stated fairly? Correct it, or write it yourself." Wait for the answer. You are one side of this dispute, so the user must approve how their side is stated.
4. If the user rewrites their position, use their words verbatim, even if longer than 5 lines. Do not change your own position unless you add a genuinely new point, and say so if you do.
5. Send the approved brief to the `partner-reviewer` agent.
6. Show the reviewer's verdict to the user verbatim.
7. Ask the user for the final call. Then log the outcome in `docs/decisions.md` using the format in the `partner` skill, with the `Reviewer` field filled. Add a new entry that names any earlier entry it changes; never edit old entries.
