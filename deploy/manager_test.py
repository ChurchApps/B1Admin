import json
import os
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
import manager


class ManagerTest(unittest.TestCase):
    def setUp(self):
        scratch = tempfile.TemporaryDirectory()
        self.addCleanup(scratch.cleanup)
        self.addCleanup(os.chdir, os.getcwd())
        os.chdir(scratch.name)
        Path(".control").mkdir()
        Path(".env").write_text("SMTP_PASS=secret\nB1_VERSION=1.0.0\nPUBLIC_URL=http://localhost\n")

    def test_no_secrets_or_arbitrary_settings(self):
        with patch("manager.run", return_value=subprocess.CompletedProcess([], 0, "api\n")):
            self.assertNotIn("secret", json.dumps(manager.status()))
        for values in [{"B1_VERSION": "evil"}, {"PEXELS_KEY": "a\nCOMPOSE_FILE=evil"},
                       {"PEXELS_KEY": "foo'bar"}, {"PEXELS_KEY": 3}]:
            with self.assertRaises(ValueError):
                manager.changes({"group": "photos", "values": values})
        for action in ["logs", "restore", "install", "backup; echo"]:
            with self.assertRaises(ValueError):
                manager.submit({"action": action, "confirm": action, "snapshot": "../.env"})

    def test_audit_and_nightly_warning(self):
        Path(".nightly-failed").touch()
        with patch("manager.run", return_value=subprocess.CompletedProcess([], 0, "api\n")):
            self.assertTrue(manager.status()["backupWarning"])
        with patch("manager.configure"):
            manager.submit({"action": "configure", "confirm": "configure", "group": "photos",
                            "values": {"PEXELS_KEY": "keep-private"}}, "ExampleUser")
            with manager.LOCK:
                entries = Path("maintenance.jsonl").read_text()
                self.assertNotIn("keep-private", entries)
                self.assertEqual([json.loads(line)["state"] for line in entries.splitlines()], ["running", "complete"])
                self.assertIn("ExampleUser", entries)
        with self.assertRaises(ValueError):
            manager.submit({"action": "rollback", "confirm": "rollback", "snapshot": "stale"})

    def test_environment_recovery(self):
        update = manager.changes({"group": "photos", "values": {"PEXELS_KEY": "sample $value #1"}})
        original = Path(".env").read_bytes()
        with patch("manager.run", side_effect=[subprocess.CalledProcessError(1, []), None]) as call:
            with self.assertRaises(subprocess.CalledProcessError):
                manager.configure(update)
            self.assertEqual(call.call_count, 2)
        self.assertEqual(original, Path(".env").read_bytes())
        with patch("manager.run"):
            manager.configure(update)
        cfg = subprocess.check_output(["docker", "compose", "--env-file", ".env", "-f",
                                       manager.ROOT / "docker-compose.yml", "config", "--format", "json"])
        self.assertEqual(json.loads(cfg)["services"]["api"]["environment"]["PEXELS_KEY"].replace("$$", "$"), "sample $value #1")
        self.assertEqual(Path(".env").stat().st_mode & 0o777, 0o600)

    def test_only_completed_snapshots(self):
        name = "nightly/20261102-090100-A0bC1234"
        snapshot = Path("backups") / name
        snapshot.mkdir(parents=True)
        self.assertFalse(manager.backups())
        (snapshot / "SHA256SUMS").touch()
        self.assertEqual(manager.backups(), [name])
        with patch("manager.run") as run:
            self.assertTrue(manager.submit({"action": "restore", "confirm": "restore", "snapshot": name}))
            with manager.LOCK:
                run.assert_called_once_with(["./deploy/b1", "restore", "backups/" + name])


if __name__ == "__main__":
    unittest.main()
