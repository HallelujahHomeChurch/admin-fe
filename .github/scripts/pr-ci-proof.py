"""Record and verify the PR CI result for a production source tree."""
import argparse
import io
import json
import os
from pathlib import Path
import re
import subprocess
import zipfile


CI_WORKFLOW = ".github/workflows/ci.yml"
PROOF_SCRIPT = ".github/scripts/pr-ci-proof.py"
PROOF_FILE = "pr-ci-proof.json"
GATE_JOB = "admin-pr-ci"


class ProofError(Exception):
    """The candidate does not have usable PR CI evidence."""


def require(condition, message):
    if not condition:
        raise ProofError(message)


def git(*args):
    return subprocess.check_output(["git", *args], text=True).strip()


def api(resource, *, binary=False):
    result = subprocess.run(["gh", "api", resource], capture_output=True, check=False)
    require(result.returncode == 0, "GitHub could not provide the requested CI evidence")
    return result.stdout if binary else json.loads(result.stdout)


def artifact_name(pr, attempt):
    return f"admin-pr-ci-{pr}-attempt-{attempt}"


def record(destination):
    event = json.loads(Path(os.environ["GITHUB_EVENT_PATH"]).read_text())
    pr = event["pull_request"]
    commit = git("rev-parse", "HEAD")
    parents = git("show", "-s", "--format=%P", commit).split()
    require(os.environ["GITHUB_EVENT_NAME"] == "pull_request", "Expected a PR checkout")
    require(commit == os.environ["GITHUB_SHA"], "PR checkout differs from the Actions commit")
    require(len(parents) == 2 and parents[1] == pr["head"]["sha"], "PR merge parents do not match the event")
    evidence = {
        "repository": os.environ["GITHUB_REPOSITORY"],
        "pr": pr["number"],
        "run": int(os.environ["GITHUB_RUN_ID"]),
        "attempt": int(os.environ["GITHUB_RUN_ATTEMPT"]),
        "commit": commit,
        "base": parents[0],
        "head": parents[1],
        "tree": git("rev-parse", "HEAD^{tree}"),
    }
    destination.write_text(json.dumps(evidence) + "\n")


def read_artifact(repo, run, pr_number):
    name = artifact_name(pr_number, run["run_attempt"])
    artifacts = api(f"{repo}/actions/runs/{run['id']}/artifacts?name={name}")["artifacts"]
    require(len(artifacts) == 1, "Expected one PR CI artifact for the successful run attempt")
    artifact = artifacts[0]
    require(
        artifact["name"] == name and not artifact["expired"] and artifact["size_in_bytes"] <= 16384,
        "PR CI artifact is expired or invalid",
    )
    archive_bytes = api(f"{repo}/actions/artifacts/{artifact['id']}/zip", binary=True)
    with zipfile.ZipFile(io.BytesIO(archive_bytes)) as archive:
        require(archive.namelist() == [PROOF_FILE], "Unexpected files in the PR CI artifact")
        entry = archive.getinfo(PROOF_FILE)
        require(entry.file_size <= 4096, "PR CI evidence is too large")
        return json.loads(archive.read(entry))


def verify_evidence(evidence, repository, candidate_tree, pr, run, tested_commit):
    require(isinstance(evidence, dict), "Invalid PR CI artifact format")
    require(
        all(isinstance(evidence.get(field), str) and re.fullmatch(r"[0-9a-f]{40}", evidence[field])
            for field in ("commit", "base", "head", "tree")),
        "Invalid Git object IDs in evidence",
    )
    require(
        (evidence.get("repository"), evidence.get("pr"), evidence.get("run"), evidence.get("attempt"))
        == (repository, pr["number"], run["id"], run["run_attempt"]),
        "Evidence belongs to a different repository, PR or run attempt",
    )
    require(
        tested_commit["sha"] == evidence["commit"]
        and [parent["sha"] for parent in tested_commit["parents"]] == [evidence["base"], pr["head"]["sha"]]
        and evidence["head"] == pr["head"]["sha"],
        "CI checkout is not the recorded merge of this PR",
    )
    require(
        tested_commit["tree"]["sha"] == evidence["tree"] == candidate_tree,
        "Release Git tree differs from the PR checkout verified by CI",
    )


def verify(observe):
    repository = os.environ["GITHUB_REPOSITORY"]
    repo = f"repos/{repository}"
    candidate = os.environ["GITHUB_SHA"]
    require(os.environ["GITHUB_REF"] == "refs/heads/main", "Production candidate must come from main")
    require(git("rev-parse", "HEAD") == candidate, "Release checkout differs from the Actions commit")
    candidate_tree = git("rev-parse", "HEAD^{tree}")
    pulls = [
        pr for pr in api(f"{repo}/commits/{candidate}/pulls?per_page=100")
        if pr["merged_at"] and pr["merge_commit_sha"] == candidate
        and pr["base"]["ref"] == "main" and pr["base"]["repo"]["full_name"] == repository
    ]
    require(len(pulls) == 1, "Expected one merged PR for this main commit")
    pr = pulls[0]
    workflow = api(f"{repo}/actions/workflows/ci.yml")
    require(workflow["path"] == CI_WORKFLOW, "PR CI workflow path has changed")
    runs = api(f"{repo}/actions/workflows/ci.yml/runs?event=pull_request&head_sha={pr['head']['sha']}&per_page=100")
    run = next((item for item in runs["workflow_runs"]
                if item["workflow_id"] == workflow["id"] and item["event"] == "pull_request"
                and item["head_sha"] == pr["head"]["sha"] and item["head_branch"] == pr["head"]["ref"]
                and item["head_repository"] and pr["head"]["repo"]
                and item["head_repository"]["id"] == pr["head"]["repo"]["id"]), None)
    require(run is not None and run["status"] == "completed" and run["conclusion"] == "success",
            "Latest PR CI run for this head has not passed")
    jobs = api(f"{repo}/actions/runs/{run['id']}/attempts/{run['run_attempt']}/jobs?per_page=100")["jobs"]
    require(all(sum(job["name"] == name and job["conclusion"] == "success" for job in jobs) == 1
                for name in ("verify", GATE_JOB)), "PR verification and its required check did not both pass")

    evidence = read_artifact(repo, run, pr["number"])
    require(isinstance(evidence, dict) and re.fullmatch(r"[0-9a-f]{40}", str(evidence.get("commit"))),
            "Invalid checkout commit in PR CI artifact")
    tested_commit = api(f"{repo}/git/commits/{evidence['commit']}")
    verify_evidence(evidence, repository, candidate_tree, pr, run, tested_commit)
    require(subprocess.run(["git", "merge-base", "--is-ancestor", evidence["base"], candidate]).returncode == 0,
            "PR CI merged against a base outside this release history")
    policy_unchanged = subprocess.run(
        ["git", "diff", "--quiet", evidence["base"], candidate, "--", CI_WORKFLOW, PROOF_SCRIPT]
    ).returncode == 0
    require(observe or policy_unchanged, "PR changed CI evidence policy and needs bootstrap verification")
    print(f"PR #{pr['number']} CI run {run['id']} attempt {run['run_attempt']} verified Git tree {candidate_tree}.")
    if not policy_unchanged:
        print("CI evidence policy changed in this bootstrap release. Existing release verification still applies.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("record").add_argument("destination", type=Path)
    commands.add_parser("verify").add_argument("--observe", action="store_true")
    args = parser.parse_args()
    try:
        if args.command == "record":
            record(args.destination)
        else:
            verify(args.observe)
    except ProofError as exc:
        parser.exit(1, f"PR CI verification failed: {exc}\n")
    except (KeyError, OSError, TypeError, ValueError, zipfile.BadZipFile, subprocess.CalledProcessError):
        parser.exit(1, "PR CI verification failed: missing or malformed GitHub evidence\n")


if __name__ == "__main__":
    main()
