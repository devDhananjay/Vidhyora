#!/usr/bin/env python3
"""Run the distro's PDF rasterizer and OCR from a private temporary directory."""
import json
import subprocess
import sys
import tempfile
from pathlib import Path

LIMIT = 16 * 1024 * 1024


def main():
    pages = [int(value) for value in sys.argv[1:]]
    source = sys.stdin.buffer.read(LIMIT + 1)
    if not 1 <= len(pages) <= 8 or any(not 1 <= page <= 35 for page in pages) or len(source) > LIMIT:
        raise ValueError("Invalid OCR selection.")
    with tempfile.TemporaryDirectory() as directory:
        root = Path(directory)
        file = root / "source.pdf"
        file.write_bytes(source)
        data = {}
        for page in pages:
            target = root / "scan"
            subprocess.run(["/usr/bin/pdftoppm", "-f", str(page), "-l", str(page), "-scale-to", "1900",
                            "-singlefile", "-png", str(file), str(target)], check=True,
                           stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=5)
            reply = subprocess.run(["/usr/bin/tesseract", str(target.with_suffix(".png")), "stdout", "--psm", "3", "-l", "eng"],
                                   check=True, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, timeout=6)
            data[str(page)] = reply.stdout.decode("utf-8", "replace")[:5000]
        print(json.dumps(data))


if __name__ == "__main__":
    try:
        main()
    except (ValueError, OSError, subprocess.SubprocessError):
        sys.exit("PDF OCR failed.")
