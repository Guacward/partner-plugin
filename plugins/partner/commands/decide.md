---
description: Argue out a decision with the partner, let the user choose, and log it
argument-hint: <topic>
---

Run a structured decision on: $ARGUMENTS

1. Read `docs/decisions.md` if it exists. Note any earlier entry on this topic and any `Revisit if` condition it touches.
2. Lay out 2–3 real options. For each: what it is, what it costs, what it makes hard later. Keep each to 3–4 lines.
3. Give your recommendation and the single strongest reason. Then give the strongest case against your own recommendation.
4. Ask the user to choose. Do not proceed until they do.
5. If the user's choice differs from your recommendation and the topic is high-stakes, argue once more only if you have a point you have not made yet. Then offer the `partner-reviewer` agent.
6. Append the result to `docs/decisions.md` (create `docs/` if missing) using the format in the `partner` skill. Fill `Disagreement`, `Reviewer` and `Override` honestly, using `—` when not applicable. Write a concrete `Revisit if`.
