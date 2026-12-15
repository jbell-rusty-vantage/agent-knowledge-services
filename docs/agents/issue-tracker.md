# GitHub Issues

Use [private BellLabs Issues](https://github.com/jbell-rusty-vantage/belllabs-design/issues) with the project label **project: BellLabs Knowledge Platform**. See the [register](../specs/belllabs-knowledge-platform/GITHUB.md). Use GH-n in Refs trailers for this repository's private tracker and retain OVE aliases for historical work. Keep all private issue text out of public repositories.

Use the installed Matt Pocock `to-spec` and `to-tickets` skills: self-contained user stories/decisions/testing, then context-sized vertical slices with native blocking relations. Use expand/migrate/contract for wide mechanical changes. Apply one category (`Feature` or `bug`) and one triage-state label (`ready-for-agent` for specified work). Blocked work stays visibly blocked; this label means specified, not deployable.

Every issue includes Provenance: this program's source conversation/date, source document paths and inspected revisions, ADRs, glossary terms and a stable local slice ID. Paths belong in Provenance; behavioral briefs use interfaces and outcomes rather than fragile file-edit recipes.

GitHub Issues is the delivery-status authority after promotion. Versioned architecture/specifications remain in this repository; amend them when issue decisions change. Local issue files are retained publication snapshots and must not become a competing live status board.

Use the GitHub connector or authenticated gh with the explicit private target. Search by feature, build ID or historical alias before creating a new issue. Include the affected codebase in the issue. Check native parent links, blockers and status. Refresh the local cache with `./dev trace github pull`. If access fails, report the missing read and preserve the previous snapshot. Local files are drafts or evidence.

```sh
gh issue list --repo jbell-rusty-vantage/belllabs-design --state all --search "KSP-F01 in:title,body"
gh issue view 11 --repo jbell-rusty-vantage/belllabs-design --comments
gh api repos/jbell-rusty-vantage/belllabs-design/issues/11/dependencies/blocked_by --paginate
```

Drafts belong in ignored `.scratch/<feature>/`; official specification packages live under `docs/specs/`. Do not publish incomplete or placeholder issue bodies. Do not close parent scope issues until acceptance is demonstrated.

The owner explicitly waived interview/quiz pauses and preapproved this program's planning and publication on 2026-10-10. That is not evidence of implementation, deployment or final-fixture success.

The subsequent owner request explicitly adds interviews for unfinished schema, native-agent and retrieval decisions. Prior waiver applies to publishing the plan, not to inventing those answers. Q01–Q04 use ready-for-human; unresolved implementation acceptance contracts use needs-info. Preserve native blockers and update architecture plus tracker when answers arrive.
