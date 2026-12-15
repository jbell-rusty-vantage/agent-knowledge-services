# Knowledge Services

For a four-checkout Claude Code or Codex task, use the [AI Engineer cloud skill](.agents/skills/ks-cloud/SKILL.md) and [KS runbook](docs/CLOUD.md). Start from the shared launcher in the Design checkout. Keep the human launch decision, scoped credentials and publication separate.

Use [private GitHub Issues](https://github.com/jbell-rusty-vantage/belllabs-design/issues) for internal work. All skills use the [configured tracker](docs/agents/issue-tracker.md) and [triage labels](docs/agents/triage-labels.md). Preserve this configuration during setup. Never infer the tracker from the implementation remote.

[KS sprint entry](../../belllabs-design/platform/sprints/units/U30.md) · [Unit index](../../belllabs-design/platform/sprints/UNITS.md) · [Pins](../../belllabs-design/platform/sprints/PINS.md) · [Output evidence](../../belllabs-design/platform/sprints/OUTPUTS.md). Make the path from source to assertion, placement and independent readback easy to explain. Use the [shared goals](../../belllabs-design/platform/sprints/README.md) to resolve reversible gaps. Reserve real deep missions for F01–02.

Turn digital sources into evidence that an independent reader can find, check and reuse. KS owns operations and admission. Mission Control runs agents. Domains supply profiles and store bindings.

- [Features and proofs](features/README.md) · [code map](docs/agents/CODE-MAP.md) · [operating rules](docs/OPERATING.md) · [BellLabs implementation spec](../../belllabs-design/platform/knowledge-services/SPEC.md).
- Keep tenant isolation, provenance and immutable captures. Deterministic failures stand. Use published interfaces across repositories. Preserve dirty work on main.
- Default to loopback. Proofs use disposable stores only. Never write Aura 4773dc72 or expose or edit .env. Only packages/host/src/config/database.ts reads database variables. The AI Engineer contract owns its release and migrations. Remote changes require John's go.
- `./dev status` for pins, `./dev check` and `./dev trace check` for verification. Separate local checks from qualification.

<!-- BEGIN GENERATED: agent-docs -->
## Repository guide (generated)

Knowledge preparation, retrieval, evidence, evaluation, publication, and verification; API, MCP, CLI, durable workers, and parser boundaries.

Rules, OKF concept routes, code map, task routes and validation: [docs/agents/REPOSITORY-GUIDE.md](docs/agents/REPOSITORY-GUIDE.md#repository-guide). Concepts: `node .agent-docs/cli.mjs search --repo . --query "your terms"`; code map: `docs/agents/CODE-MAP.md`.

Edit `.agent-docs/config.json` to change the guide; `node .agent-docs/cli.mjs build --repo .` regenerates it and `check` reports drift.
<!-- END GENERATED: agent-docs -->
