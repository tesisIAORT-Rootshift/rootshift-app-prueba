# CLAUDE.md — project operating notes

This project is run with its delivery partner's delivery system, operated by the partner's
team. The system's tooling lives in the operators' own workspace, not in this repository —
the repo stays exactly what it should be: the project's code, and nothing else.

## What lives here
- the Ground Truth manifest's `repos:` entry for this repo — the binding: which tracker, repo, and environments this project uses.
- `ground-truth/` — **only in the Ground Truth repository**, which is this engagement's source of
  truth (context, domain model, capability specs, decisions) and is a **separate repository**, not a
  folder of this one. There is exactly one of it per engagement, it belongs to this project, and it is
  the reference for what the software must do. A code repository holds code; if you don't see a
  `ground-truth/` here, that is correct — look for the engagement's Ground Truth repo.

## How work arrives
Changes arrive as pull requests through the normal review flow. Review and merge them as you
would any contribution.

**The Ground Truth is versioned like code.** Any change to `ground-truth/` — a new or updated artifact,
an approval, a recorded decision — goes branch → pull request → review → merge; never a direct push to
the base branch. If a merge conflicts on generated files (`_gt-index.json`, `public/`), rebase and
**regenerate** them (rebuild the Explorer) instead of hand-merging the diff.

## For operators
The toolkit location is recorded in `delivery-system.local.json` (git-ignored). The toolkit runs
from that workspace; no delivery-system files — agents, loops, templates, scripts — belong in
this repository. Keep it that way.
