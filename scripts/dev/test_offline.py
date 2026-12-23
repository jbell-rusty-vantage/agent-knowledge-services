"""No repository writes, provider calls, database access or installed packages required."""

import contextlib
import importlib.util
import io
import json
import os
import tarfile
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

import dev_cli as dev
import planes
import storage_catalog as storage

spec = importlib.util.spec_from_file_location("ks_trace", dev.TRACE)
trace = importlib.util.module_from_spec(spec)
spec.loader.exec_module(trace)


class Storage(unittest.TestCase):
    def setUp(self):
        self.registry = planes.load().planes
        self.ai = storage.describe(self.registry, "aieng-storage")
        self.bio = storage.describe(self.registry, "biotech-storage")

    def test_profile_and_reader_only_sql(self):
        for profile, count in ((self.ai, 11), (self.bio, 4)):
            self.assertEqual(len(profile["buckets"]), count)
            for verb in ("inspect", "layout", "links"):
                sql = storage.query(profile["domain"], verb)
                self.assertEqual(planes.classify(sql, write=False, installer=""), "read")
        self.assertNotIn("orchestration.artifact", storage.query("biotech", "links"))
        self.assertNotIn("source_intake", storage.query("aieng", "links"))
        with patch.object(planes, "open_session", side_effect=AssertionError):
            with contextlib.redirect_stdout(io.StringIO()) as out:
                self.assertEqual(planes.main(["storage", "map", "--plane", "biotech-storage"]), 0)
                self.assertEqual(json.loads(out.getvalue()), self.bio)
            with contextlib.redirect_stdout(io.StringIO()) as out:
                self.assertEqual(planes.main(["storage", "links", "--plane", "aieng-storage", "--sql-only"]), 0)
                self.assertEqual(out.getvalue().strip(), storage.query("aieng", "links"))

    def test_reject_mixed_identity_or_unprotected_bucket(self):
        for change in ({"parent": "aieng-db"}, {"project_ref": self.ai["project_ref"]},
                       {"posture": "disposable"}, {"protected_buckets": []}):
            with patch.dict(self.registry["biotech-storage"], change), self.assertRaises(ValueError):
                storage.describe(self.registry, "biotech-storage")

    def test_proposals_are_separate_from_inventory(self):
        for profile, absent in [(self.ai, set()), (self.bio, {"derivative", "intent", "evidence"})]:
            self.assertFalse(profile["writer_verified"])
            routes = profile["proposed_routes"]
            self.assertEqual({role for role, route in routes.items() if not route["in_inventory"]}, absent)
        self.assertEqual(self.bio["proposed_routes"]["original"]["bucket"], "source-intake")

    def test_inventory_diff(self):
        rows = [
            dict(bucket=name, public=False, objects_rls=True, filtered=False, allowed_mime_types=None,
                 file_size_limit=spec["limit_mib"] * 1024**2 if "limit_mib" in spec else None)
            for name, spec in self.bio["buckets"].items()
        ]
        self.assertEqual(storage.report(self.bio, "inspect", rows)["review"], [])
        rows[0].update(public=True, objects_rls=False, filtered=True, file_size_limit=1, allowed_mime_types=[])
        rows[-1]["bucket"] = "unknown"
        self.assertEqual(len(storage.report(self.bio, "inspect", rows)["review"]), 7)

    def test_layout_distinguishes_known_keys_from_legacy_and_published_media(self):
        row = dict(bucket="source-intake", objects=2, intake_keys=2, ks_keys=0, filtered=False)
        self.assertFalse(storage.report(self.bio, "layout", [row])["review"])
        row.update(intake_keys=0)
        self.assertTrue(storage.report(self.bio, "layout", [row])["review"])
        row.update(bucket="media-streams")
        self.assertFalse(storage.report(self.bio, "layout", [row])["review"])
        row.update(bucket="research-ingestion-intents")
        self.assertTrue(storage.report(self.ai, "layout", [row])["review"])
        row.update(ks_keys=2)
        self.assertFalse(storage.report(self.ai, "layout", [row])["review"])

    def test_empty_or_partial_links_never_verify(self):
        row = dict(source="orchestration.artifact", refs=1, unmatched=0, size_differences=0, filtered=False)
        self.assertFalse(storage.report(self.ai, "links", [row])["review"])
        self.assertTrue(storage.report(self.bio, "links", [row])["review"])
        for change in ({"refs": 0}, {"unmatched": 1}, {"size_differences": 1}, {"filtered": True}):
            self.assertTrue(storage.report(self.ai, "links", [row | change])["review"])

    def test_snapshot_recomputes_verdict_and_refuses_substitution(self):
        row = dict(source="orchestration.artifact", refs=2, unmatched=1, size_differences=0, filtered=False)
        data = storage.report(self.ai, "links", [row])
        data.update(observed="2026-12-16T03:00:00Z", review=[])
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "rows.json"
            path.write_text(json.dumps(data), encoding="utf-8")
            self.assertTrue(storage.replay(self.ai, "links", path)["review"])
            path.write_text(json.dumps(data) + " " * 1_000_001, encoding="utf-8")
            with self.assertRaises(ValueError):
                storage.replay(self.ai, "links", path)
            path.write_text(json.dumps(data), encoding="utf-8")
            for profile, verb in [(self.bio, "links"), (self.ai, "inspect")]:
                with self.assertRaises(ValueError):
                    storage.replay(profile, verb, path)
            for bad in ([row, row], [row | {"refs": False}], [row | {"path": "private"}]):
                path.write_text(json.dumps(data | {"observations": bad}), encoding="utf-8")
                with self.assertRaises(ValueError):
                    storage.replay(self.ai, "links", path)

    def test_inspection_uses_parent_reader_and_fails_on_drift(self):
        def run(reg, args, command, sql, work):
            self.assertEqual((args.plane, args.role, args.yes_remote), ("biotech-db", "reader", False))
            session = SimpleNamespace(rows=lambda *a, **kw: ([], [], False, 0))
            self.assertTrue(work(session)["review"])
            return 0

        with patch.object(planes, "_run", side_effect=run):
            self.assertEqual(planes.main(["storage", "inspect", "--plane", "biotech-storage"]), 1)


class Contracts(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.root = Path(directory.name)
        self.enterContext(patch.object(dev, "ROOT", self.root))
        self.vendor = self.root / "vendor/aiengineer-database-contract-0.15.0.tgz"
        self.vendor.parent.mkdir()
        self.package = self.root / "packages/persistence"
        self.installed = self.package / "node_modules" / dev.CONTRACT
        self.installed.mkdir(parents=True)
        self.package.joinpath("package.json").write_text(json.dumps({
            "dependencies": {dev.CONTRACT: f"file:../../vendor/{self.vendor.name}"}
        }))
        data = b'{"version":"0.15.0"}'
        member = tarfile.TarInfo("package/contract.version.json")
        member.size = len(data)
        with tarfile.open(self.vendor, "w:gz") as archive:
            archive.addfile(member, io.BytesIO(data))

    def test_drift_and_malformed_records(self):
        def status():
            return dev.contract_pin()["installed"]["packages/persistence"]["status"]

        self.assertEqual(status(), "missing")
        manifest = {"name": dev.CONTRACT, "version": "0.15.0"}
        self.installed.joinpath("package.json").write_text(json.dumps(manifest))
        record = self.installed / "contract.version.json"
        record.write_text('{"version":"0.12.0"}')
        self.assertEqual(status(), "mismatch")
        record.write_text("[]")
        self.assertEqual(status(), "invalid")
        record.write_text("not json")
        self.assertEqual(status(), "unreadable")
        record.write_text('{"version":"0.15.0"}')
        self.assertTrue(dev.contract_pin()["installed_matches_pin"])
        self.vendor.write_bytes(b"corrupt")
        self.assertFalse(dev.contract_pin()["consistent"])
        self.assertEqual(status(), "unverified")

    def test_no_probe_or_invalid_setting_in_offline_output(self):
        with patch.object(dev, "answers", side_effect=AssertionError), patch.object(dev, "git", return_value=""), \
                patch.dict(os.environ, {dev.RELEASE_CHECK_VARIABLE: "private-marker"}), \
                contextlib.redirect_stdout(io.StringIO()) as output:
            self.assertEqual(dev.status(True), 0)
        self.assertNotIn("private-marker", output.getvalue())
        status = json.loads(output.getvalue())
        self.assertIsNone(status["local_services"])
        self.assertFalse(status["contract"]["database_release"]["observed"])

    def test_bare_clone_replay_refuses_without_spawning(self):
        with patch.object(dev, "run", side_effect=AssertionError), contextlib.redirect_stderr(io.StringIO()):
            self.assertEqual(dev.replay(), 3)


class Gate(unittest.TestCase):
    def test_format_checks_all_diagnostics_even_on_mixed_checkouts(self):
        def result(paths, withheld=0):
            report = {
                "summary": {"diagnosticsNotPrinted": withheld, "errors": len(paths)},
                "diagnostics": [
                    {"category": "format", "severity": "error", "location": {"path": p}} for p in paths
                ],
            }
            return SimpleNamespace(returncode=int(bool(paths)), stdout=json.dumps(report))

        windows = [f"{n}.ts" for n in range(25)]
        for first, second, expected in [
            (result(windows), result(["lf.ts"]), 0),
            (result(windows), result(["lf.ts", "24.ts"]), 1),
            (result(windows, 1), result([]), 1),
        ]:
            with patch.object(dev.subprocess, "run", side_effect=[first, second]), contextlib.redirect_stderr(io.StringIO()):
                self.assertEqual(dev.format_step(["pnpm"]), expected)

    def test_full_summary_keeps_a_failed_verify_even_if_surface_parity_passes(self):
        with tempfile.TemporaryDirectory() as folder, contextlib.ExitStack() as stack:
            Path(folder, "node_modules").mkdir()
            stack.enter_context(patch.object(dev, "DOCS_CLI", Path(folder, ".agent-docs/cli.mjs")))
            for key, value in {"ROOT": Path(folder), "pnpm": lambda: ["pnpm"], "node": lambda: "node",
                               "run": lambda cmd, label: int("verify" in cmd), "git": lambda *args: "",
                               "replay": lambda: 0, "retrieval_step": lambda: 0, "format_step": lambda manager: 0}.items():
                stack.enter_context(patch.object(dev, key, value))
            out = stack.enter_context(contextlib.redirect_stdout(io.StringIO()))
            self.assertEqual(dev.check(True), 1)
            summary = json.loads(out.getvalue())
            self.assertEqual(summary["gate"], "full")
            self.assertNotIn("not_run", summary)
            self.assertEqual(summary["steps"]["pnpm verify"], "failed")
            self.assertEqual(summary["steps"]["surface parity"], "passed")


class Trace(unittest.TestCase):
    def test_unique_snapshot_build_only(self):
        refs = trace.commit_refs("", {"refs": ["MCB-104 | MCB-114 | MCB-115"]})
        self.assertEqual(refs["refs"], ["MCB-104", "MCB-114", "MCB-115"])
        graph = trace.Graph()
        graph.snapshot = {"complete": False}
        graph.node("GH-160", "issue", title="MCB-104 Registry", legacy="OVE-289")
        graph.node("GH-161", "issue", title="MCB-114 Duplicate")
        graph.node("GH-162", "issue", title="MCB-114 More")
        graph.node("GH-163", "issue", title="MCB-1150 More")
        graph.edge("example", "implements", "MCB-104")
        trace.resolve_aliases(graph)
        self.assertFalse(graph.resolves("MCB-104"))
        graph.snapshot["complete"] = True
        trace.resolve_aliases(graph)
        self.assertTrue(graph.resolves("MCB-104"))
        self.assertFalse(graph.resolves("MCB-114"))
        self.assertFalse(graph.resolves("MCB-115"))
        self.assertEqual(graph.aliases["OVE-289"], "GH-160")
        self.assertEqual(graph.edges, [("example", "implements", "GH-160")])

    def test_misplaced_interview_cannot_verify_session(self):
        source = next(s for s in trace.EXTERNAL_SOURCES if s["name"] == "design-mc-fv")
        with tempfile.TemporaryDirectory() as folder:
            session = Path(folder) / "FV-S1"
            session.mkdir()
            with patch.object(trace, "EXTERNAL_SOURCES", ({**source, "root": Path(folder)},)):
                for ident in ["FV-S4", "FV-S1"]:
                    (session / "ANSWERS.md").write_text(f"---\ntype: Interview Answers\nid: {ident}\n---\n")
                    graph = trace.Graph()
                    trace.collect_external(graph)
                    self.assertEqual(graph.resolves("FV-S1"), ident == "FV-S1")
                    self.assertFalse(graph.resolves("FV-S4"))


if __name__ == "__main__":
    unittest.main()
