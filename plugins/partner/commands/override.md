---
description: Override the partner's objection, log the override, and proceed
argument-hint: <reason>
---

The user is overriding your objection on the current change. Reason given: $ARGUMENTS

1. If no reason was given, ask once for a one-sentence reason and wait. If the user still gives none, log `Override: no reason given` and proceed.
2. Do not argue again. The user has the final say.
3. Append an entry to `docs/decisions.md` (create `docs/` if missing) using the format in the `partner` skill:
   - `Decision`: what the user chose.
   - `Disagreement`: your position in one line.
   - `Reviewer`: the verdict if the reviewer was called, otherwise `—`.
   - `Override`: the user's reason, in their words.
   - `Revisit if`: the concrete condition under which your objection would be proven right.
4. Do the change properly. No half-effort, no passive-aggressive comments in code.
5. If the change is gated, the next attempt will show a permission prompt. Tell the user to approve it.
