"""Regression tests for accepting only CI evidence for the deployed tree."""
import hashlib
import importlib.util
import io
import json
from pathlib import Path
import unittest
from unittest.mock import patch
import zipfile


spec = importlib.util.spec_from_file_location("pr_ci_proof", Path(__file__).with_name("pr-ci-proof.py"))
proof = importlib.util.module_from_spec(spec)
spec.loader.exec_module(proof)


class EvidenceTest(unittest.TestCase):
    def setUp(self):
        self.repository = "example/admin"
        self.pr = {"number": 7, "head": {"sha": "a" * 40}}
        self.run = {"id": 8, "run_attempt": 2}
        self.evidence = {
            "repository": self.repository,
            "pr": 7,
            "run": 8,
            "attempt": 2,
            "commit": "b" * 40,
            "base": "c" * 40,
            "head": "a" * 40,
            "tree": "d" * 40,
        }
        self.manifest = b"synthetic signed manifest"
        self.evidence["manifest_sha"] = hashlib.sha256(self.manifest).hexdigest()
        self.tested_commit = {
            "sha": self.evidence["commit"],
            "tree": {"sha": self.evidence["tree"]},
            "parents": [{"sha": self.evidence["base"]}, {"sha": self.evidence["head"]}],
        }

    def validate(self, candidate_tree=None, candidate_parent=None):
        proof.verify_evidence(
            self.evidence, self.repository, candidate_tree or "d" * 40,
            candidate_parent or "c" * 40, self.pr, self.run, self.tested_commit,
        )

    def test_accepts_equal_tree(self):
        self.validate()

    def test_rejects_different_tree(self):
        with self.assertRaisesRegex(proof.ProofError, "differs"):
            self.validate("e" * 40)

    def test_rejects_different_candidate_parent(self):
        with self.assertRaisesRegex(proof.ProofError, "exact parent"):
            self.validate(candidate_parent="e" * 40)

    def test_rejects_different_pr_head(self):
        self.pr["head"]["sha"] = "e" * 40
        with self.assertRaisesRegex(proof.ProofError, "not the recorded merge"):
            self.validate()

    def test_rejects_previous_attempt(self):
        self.evidence["attempt"] = 1
        with self.assertRaisesRegex(proof.ProofError, "run attempt"):
            self.validate()

    def test_rejects_wrong_repository(self):
        self.evidence["repository"] = "different/admin"
        with self.assertRaisesRegex(proof.ProofError, "different repository"):
            self.validate()

    def test_rejects_invalid_git_id(self):
        self.evidence["commit"] = "../bad"
        with self.assertRaisesRegex(proof.ProofError, "Invalid Git object"):
            self.validate()

    def artifact(self):
        return {
            "id": 42,
            "name": proof.artifact_name(7, 2),
            "expired": False,
            "size_in_bytes": 500,
        }

    def archive(self, filename):
        data = io.BytesIO()
        with zipfile.ZipFile(data, "w") as archive:
            archive.writestr(filename, json.dumps(self.evidence))
            archive.writestr(proof.MANIFEST_FILE, self.manifest)
        return data.getvalue()

    def test_reads_exact_artifact_without_extracting_files(self):
        with patch.object(proof, "api", side_effect=[
            {"artifacts": [self.artifact()]}, self.archive(proof.PROOF_FILE),
        ]):
            self.assertEqual(proof.read_artifact("repos/example/admin", self.run, 7), (self.evidence, self.manifest))

    def test_rejects_tampered_manifest(self):
        self.evidence["manifest_sha"] = "2" * 64
        with patch.object(proof, "api", side_effect=[
            {"artifacts": [self.artifact()]}, self.archive(proof.PROOF_FILE),
        ]):
            with self.assertRaisesRegex(proof.ProofError, "manifest hash differs"):
                proof.read_artifact("repos/example/admin", self.run, 7)

    def test_attestation_requires_exact_source_and_workflow(self):
        with patch.object(proof.subprocess, "run") as command:
            command.return_value.returncode = 1
            with self.assertRaisesRegex(proof.ProofError, "attestation"):
                proof.verify_attestation(self.manifest, self.repository, 7, self.evidence["commit"])
            args = command.call_args.args[0]
            self.assertIn(f"{self.repository}/{proof.CI_WORKFLOW}", args)
            self.assertIn("refs/pull/7/merge", args)
            self.assertIn(self.evidence["commit"], args)
            self.assertIn("--deny-self-hosted-runners", args)

    def test_rejects_expired_artifact(self):
        artifact = self.artifact()
        artifact["expired"] = True
        with patch.object(proof, "api", return_value={"artifacts": [artifact]}):
            with self.assertRaisesRegex(proof.ProofError, "expired"):
                proof.read_artifact("repos/example/admin", self.run, 7)

    def test_rejects_path_in_archive(self):
        with patch.object(proof, "api", side_effect=[
            {"artifacts": [self.artifact()]}, self.archive("../" + proof.PROOF_FILE),
        ]):
            with self.assertRaisesRegex(proof.ProofError, "Unexpected files"):
                proof.read_artifact("repos/example/admin", self.run, 7)

    def dist_receipt(self):
        self.evidence.update({
            "version": 2, "artifact_id": 9, "artifact_digest": "e" * 64,
            "manifest_sha": "f" * 64, "config": "1" * 64,
        })
        return {
            "id": 9, "name": f"admin-dist-{self.evidence['commit']}-{self.run['run_attempt']}",
            "expired": False, "workflow_run": {"id": self.run["id"]},
            "digest": "sha256:" + self.evidence["artifact_digest"],
        }

    def test_accept_exact_production_artifact_receipt(self):
        artifact = self.dist_receipt()
        with patch.object(proof, "config_digest", return_value=self.evidence["config"]), \
             patch.object(proof, "api", return_value=artifact):
            proof.verify_dist("repos/example/admin", self.run, self.evidence)

    def test_reject_mismatched_production_configuration(self):
        self.dist_receipt()
        with patch.object(proof, "config_digest", return_value="2" * 64):
            with self.assertRaisesRegex(proof.ProofError, "configuration changed"):
                proof.verify_dist("repos/example/admin", self.run, self.evidence)

    def test_reject_invalid_production_artifact_receipt(self):
        for field, value in (("id", 10), ("expired", True), ("workflow_run", {"id": 10}),
                             ("digest", "sha256:" + "a" * 64), ("name", "wrong")):
            artifact = self.dist_receipt()
            artifact[field] = value
            with patch.object(proof, "config_digest", return_value=self.evidence["config"]), \
                 patch.object(proof, "api", return_value=artifact):
                with self.assertRaisesRegex(proof.ProofError, "differs"):
                    proof.verify_dist("repos/example/admin", self.run, self.evidence)


if __name__ == "__main__":
    unittest.main()
