#!/usr/bin/env python3
"""Build the isolated BIFF8 helper from pinned Maven Central artifacts."""
import hashlib
import subprocess
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parents[2]
BUILD = ROOT / ".build" / "xls"
BASE = "https://repo.maven.apache.org/maven2/"


def prepare(line):
    expected, coordinate = line.split()
    target = BUILD / coordinate.rsplit("/", 1)[-1]
    if target.exists() and hashlib.sha256(target.read_bytes()).hexdigest() == expected:
        return
    with urlopen(BASE + coordinate, timeout=25) as response:
        contents = response.read(12 * 1024 * 1024)
    if hashlib.sha256(contents).hexdigest() != expected:
        raise RuntimeError("Integrity check failed for " + coordinate)
    target.write_bytes(contents)


def main():
    BUILD.mkdir(parents=True, exist_ok=True)
    with ThreadPoolExecutor(max_workers=4) as workers:
        list(workers.map(prepare, Path(__file__).with_name("libraries.sha256").read_text().splitlines()))
    subprocess.run(["javac", "--release", "17", "-cp", str(BUILD / "*"), "-d", str(BUILD),
                    str(Path(__file__).with_name("LegacyWorkbook.java"))], check=True)
    print("Native XLS export helper prepared.")


if __name__ == "__main__":
    main()
