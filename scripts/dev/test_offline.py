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
from unittest.mock import patch

import dev_cli as dev

spec = importlib.util.spec_from_file_location("ks_trace", dev.TRACE)
trace = importlib.util.module_from_spec(spec)
spec.loader.exec_module(trace)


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
