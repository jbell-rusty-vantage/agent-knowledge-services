# Archived checkpoint replays: release 0.12.0

The replays for checkpoints 2, 3 and 4 are bound to AI Engineer contract release **0.12.0**. They pin the schema profile fingerprint `sha256:de0b4820cecdeddbd47ba0b505e320596d6eaef1d3a056fdb1e8fadfac25687c`. Their recorded outputs embed that profile's hash, so on 2026-12-14 they stopped matching when `profiles/ai-engineer/profile.json` moved to release 0.15.0 (commits `4413318` and `e9f3e79`). These replays are:

- `fixtures/checkpoint-2/`, read by `scripts/checkpoint-2.mjs`, `check-schema.mjs`, `check-binding.mjs`, `inventory-signed-search.mjs`, `domain-inventory.mjs` and `guidance-trial.mjs`
- the replays in `checkpoint-3.mjs` and `checkpoint-4.mjs`, which read the checkpoint-2 binding and navigation, and the profile-dependent `check-directory.mjs` and `check-selection.mjs`

**They are archived, not regenerated.** They record finished milestones. Rewriting their expected bytes under a new pin would bless a snapshot and add no evidence. The files stay where they are, because the walkthrough pages link to them. None of these scripts belongs to a gate (`dev`, `package.json` or CI). Run against the current profile, they report a profile-hash mismatch, which is expected.

**To reproduce them as recorded**, use the tag `ks-checkpoints-release-0.12.0` (commit `05ce570`):

```bash
git worktree add --detach ../ks-0.12.0 ks-checkpoints-release-0.12.0
cd ../ks-0.12.0 && pnpm install && node scripts/checkpoint-2.mjs --regression --inventory
```

**What replaces them:** real mission fixtures run through the canonical path (Mission Control → Temporal → Knowledge Services → the AI Engineer store). The first is the Frontier Labs Product Intelligence mission (2026-12). The rule from `belllabs-design/platform/development-databases/DATA-LIFECYCLE.md` applies: a fixture bound to a release pin is archived when the pin moves, never silently regenerated.
