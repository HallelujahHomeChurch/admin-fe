"""Regression tests for accepting only CI evidence for the deployed tree."""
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
        self.tested_commit = {
            "sha": self.evidence["commit"],
            "tree": {"sha": self.evidence["tree"]},
            "parents": [{"sha": self.evidence["base"]}, {"sha": self.evidence["head"]}],
        }

    def validate(self, candidate_tree=None):
        proof.verify_evidence(
            self.evidence, self.repository, candidate_tree or "d" * 40,
            self.pr, self.run, self.tested_commit,
        )

    def test_accepts_equal_tree(self):
        self.validate()

    def test_rejects_different_tree(self):
        with self.assertRaisesRegex(proof.ProofError, "differs"):
            self.validate("e" * 40)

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
        return data.getvalue()

    def test_reads_exact_artifact_without_extracting_files(self):
        with patch.object(proof, "api", side_effect=[
            {"artifacts": [self.artifact()]}, self.archive(proof.PROOF_FILE),
        ]):
            self.assertEqual(proof.read_artifact("repos/example/admin", self.run, 7), self.evidence)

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


if __name__ == "__main__":
    unittest.main()
