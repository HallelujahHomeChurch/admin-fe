"""Bind the static release to its exact source, public configuration and files."""
import argparse
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import re
import tarfile


CONFIG_NAMES = (
    "VITE_SECURE_TRANSFER_ENABLED", "VITE_DONATION_SANDBOX_ENABLED",
    "VITE_SENTRY_DSN", "VITE_SENTRY_ENVIRONMENT", "SENTRY_BUILD_SOURCEMAPS",
    "CI_RELEASE_ARTIFACT_RECIPIENT",
)
MANIFEST = "manifest.json"


def require(condition, message):
    if not condition:
        raise ValueError(message)


def digest(data):
    return hashlib.sha256(data).hexdigest()


def config_digest():
    config = {name: os.environ[name] for name in CONFIG_NAMES}
    require(config["VITE_SECURE_TRANSFER_ENABLED"] in ("true", "false")
            and config["VITE_DONATION_SANDBOX_ENABLED"] in ("true", "false")
            and config["VITE_SENTRY_ENVIRONMENT"] == "production"
            and config["SENTRY_BUILD_SOURCEMAPS"] == "true"
            and re.fullmatch(r"age1[a-z0-9]+", config["CI_RELEASE_ARTIFACT_RECIPIENT"]),
            "Invalid production build configuration")
    return digest(json.dumps(config, sort_keys=True, separators=(",", ":")).encode())


def file_hashes(directory, *, exclude=()):
    require(directory.is_dir() and not directory.is_symlink(), "Invalid release artifact directory")
    hashes = {}
    for path in sorted(directory.rglob("*")):
        name = path.relative_to(directory).as_posix()
        require(not path.is_symlink() and all(c.isprintable() for c in name) and "\\" not in name,
                "Unexpected release artifact path")
        if path.is_file() and name not in exclude:
            hashes[name] = digest(path.read_bytes())
        else:
            require(path.is_dir() or name in exclude, "Unexpected release file type")
    return hashes


def identity(commit, run, attempt):
    require(re.fullmatch(r"[0-9a-f]{40}", commit) and run.isdecimal() and attempt.isdecimal(),
            "Invalid source identity")
    return f"{commit}-{run}-{attempt}"


def verify_public(directory, release_id):
    dist = directory / "dist"
    require(not any(path.suffix.lower() == ".map" for path in dist.rglob("*")),
            "Source maps must never be published")
    require({path.name for path in directory.iterdir()} <= {MANIFEST, "dist", "sourcemaps.tar.gz.age"}
            and (directory / "sourcemaps.tar.gz.age").is_file() and (dist / "assets").is_dir(),
            "Missing encrypted maps or static assets")
    marker = f'name="hhc-app-release" content="{release_id}"'
    require(marker in (dist / "index.html").read_text(), "Unexpected frontend release marker")


def record(directory):
    commit, run, attempt = (os.environ[name] for name in ("GITHUB_SHA", "GITHUB_RUN_ID", "GITHUB_RUN_ATTEMPT"))
    release_id = identity(commit, run, attempt)
    require(os.environ["VITE_APP_RELEASE_ID"] == release_id
            and os.environ["VITE_SENTRY_RELEASE"] == commit, "Unexpected build release identity")
    verify_public(directory, release_id)
    result = {
        "commit": commit, "run": run, "attempt": attempt, "release_id": release_id,
        "config": config_digest(), "files": file_hashes(directory, exclude=(MANIFEST,)),
    }
    manifest = directory / MANIFEST
    manifest.write_text(json.dumps(result, sort_keys=True) + "\n")
    print(f"manifest_sha={digest(manifest.read_bytes())}")
    print(f"config_sha={result['config']}")


def verify(directory, commit, run, attempt, expected_digest):
    manifest = directory / MANIFEST
    require(digest(manifest.read_bytes()) == expected_digest, "Manifest hash mismatch")
    result = json.loads(manifest.read_text())
    release_id = identity(commit, run, attempt)
    require((result["commit"], result["run"], result["attempt"], result["release_id"])
            == (commit, run, attempt, release_id), "Artifact source/run/attempt mismatch")
    require(result["config"] == config_digest(), "Production build configuration changed")
    require(result["files"] == file_hashes(directory, exclude=(MANIFEST,)), "Static artifact hash mismatch")
    verify_public(directory, release_id)
    print(f"Verified static artifact for {release_id}")


def extract_private(archive, destination, public_assets):
    with tarfile.open(archive, mode="r:gz") as source:
        members = source.getmembers()
        require(len({member.name for member in members}) == len(members)
                and all((member.name == "assets" or member.name.startswith("assets/"))
                        and ".." not in PurePosixPath(member.name).parts for member in members),
                "Unexpected private archive path")
        require(all(member.isdir() or member.isfile() for member in source.getmembers()),
                "Unexpected private archive file type")
        source.extractall(destination, filter="data")
    assets = destination / "assets"
    hashes = file_hashes(assets)
    require(any(name.endswith(".map") for name in hashes), "Missing private source maps")
    require({name: sha for name, sha in hashes.items() if not name.endswith(".map")} == file_hashes(public_assets),
            "Private asset bytes differ from the verified production assets")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("config")
    commands.add_parser("record").add_argument("directory", type=Path)
    verify_args = commands.add_parser("verify")
    verify_args.add_argument("directory", type=Path)
    for name in ("commit", "run", "attempt", "digest"):
        verify_args.add_argument(name)
    extract_args = commands.add_parser("extract-private")
    for name in ("archive", "destination", "public_assets"):
        extract_args.add_argument(name, type=Path)
    args = parser.parse_args()
    try:
        if args.command == "config":
            print(config_digest())
        elif args.command == "record":
            record(args.directory)
        elif args.command == "verify":
            verify(args.directory, args.commit, args.run, args.attempt, args.digest)
        else:
            extract_private(args.archive, args.destination, args.public_assets)
    except (ValueError, KeyError, OSError, tarfile.TarError) as exc:
        parser.exit(1, f"Release artifact verification failed: {exc}\n")
