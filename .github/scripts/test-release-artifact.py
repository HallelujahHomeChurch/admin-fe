"""Check public configuration, immutable payload and private-map byte binding."""
import contextlib
import importlib.util
import io
import os
from pathlib import Path
import tarfile
import tempfile
import unittest
from unittest.mock import patch


spec = importlib.util.spec_from_file_location("release_artifact", Path(__file__).with_name("release-artifact.py"))
artifact = importlib.util.module_from_spec(spec)
spec.loader.exec_module(artifact)


class ArtifactTest(unittest.TestCase):
    commit = "1" * 40
    run_id = "42"
    attempt = "2"
    release_id = f"{commit}-{run_id}-{attempt}"

    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.release = self.root / "release"
        self.assets = self.release / "dist/assets"
        self.assets.mkdir(parents=True)
        self.index = self.release / "dist/index.html"
        self.index.write_text(f'<meta name="hhc-app-release" content="{self.release_id}">')
        (self.assets / "bundle.js").write_bytes(b"public bundle")
        (self.release / "sourcemaps.tar.gz.age").write_bytes(b"encrypted fixture")
        environment = patch.dict(os.environ, {
            "GITHUB_SHA": self.commit, "GITHUB_RUN_ID": self.run_id, "GITHUB_RUN_ATTEMPT": self.attempt,
            "VITE_APP_RELEASE_ID": self.release_id, "VITE_SENTRY_RELEASE": self.commit,
            "VITE_SECURE_TRANSFER_ENABLED": "false", "VITE_DONATION_SANDBOX_ENABLED": "false",
            "VITE_SENTRY_DSN": "public fixture", "VITE_SENTRY_ENVIRONMENT": "production",
            "SENTRY_BUILD_SOURCEMAPS": "true", "CI_RELEASE_ARTIFACT_RECIPIENT": "age1fixture",
        })
        environment.start()
        self.addCleanup(environment.stop)
        with contextlib.redirect_stdout(io.StringIO()):
            artifact.record(self.release)
        self.manifest_sha = artifact.digest((self.release / artifact.MANIFEST).read_bytes())

    def verify(self, commit=None, attempt=None, digest=None):
        with contextlib.redirect_stdout(io.StringIO()):
            artifact.verify(self.release, commit or self.commit, self.run_id, attempt or self.attempt,
                            digest or self.manifest_sha)

    def test_accept_exact_artifact(self):
        self.verify()

    def test_reject_config_drift(self):
        with patch.dict(os.environ, {"VITE_DONATION_SANDBOX_ENABLED": "true"}):
            with self.assertRaisesRegex(ValueError, "configuration changed"):
                self.verify()

    def test_reject_tampered_asset(self):
        (self.assets / "bundle.js").write_bytes(b"modified")
        with self.assertRaisesRegex(ValueError, "hash mismatch"):
            self.verify()

    def test_reject_wrong_attempt_or_source(self):
        for candidate in ({"attempt": "1"}, {"commit": "2" * 40}):
            with self.assertRaisesRegex(ValueError, "source/run/attempt mismatch"):
                self.verify(**candidate)

    def test_reject_wrong_manifest(self):
        with self.assertRaisesRegex(ValueError, "Manifest hash mismatch"):
            self.verify(digest="2" * 64)

    def test_reject_public_map(self):
        (self.assets / "bundle.js.map").write_bytes(b"private map")
        with self.assertRaisesRegex(ValueError, "Source maps"):
            artifact.record(self.release)

    def test_reject_symlink(self):
        (self.assets / "linked.js").symlink_to(self.assets / "bundle.js")
        with self.assertRaisesRegex(ValueError, "Unexpected release artifact path"):
            artifact.record(self.release)

    def make_archive(self, bundle, extra=None):
        archive = self.root / "maps.tar.gz"
        with tarfile.open(archive, "w:gz") as maps:
            for name, data in (("assets/bundle.js", bundle), ("assets/bundle.js.map", b"private map"), *(extra or ())):
                member = tarfile.TarInfo(name)
                member.size = len(data)
                maps.addfile(member, io.BytesIO(data))
        return archive

    def test_private_maps_match_exact_public_assets(self):
        archive = self.make_archive(b"public bundle")
        artifact.extract_private(archive, self.root / "private", self.assets)

    def test_private_maps_reject_changed_asset(self):
        archive = self.make_archive(b"different build")
        with self.assertRaisesRegex(ValueError, "Private asset bytes differ"):
            artifact.extract_private(archive, self.root / "private", self.assets)

    def test_private_maps_reject_escape_path(self):
        archive = self.make_archive(b"public bundle", [("assets/../escape", b"bad")])
        with self.assertRaisesRegex(ValueError, "Unexpected private archive path"):
            artifact.extract_private(archive, self.root / "private", self.assets)


if __name__ == "__main__":
    unittest.main()
