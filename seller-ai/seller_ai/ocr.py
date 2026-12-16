import importlib.util
import json
import os
import re
import signal
import subprocess
import sys
from pathlib import Path

from .catalogue import Invalid

MAX_SCANS = 8


def command():
    setting = os.getenv("SELLER_AI_PDF_OCR", "")
    if setting:
        path = Path(setting).resolve()
        return [str(path)] if path.is_file() and os.access(path, os.X_OK) else None
    root = Path(__file__).resolve().parent.parent
    if all(importlib.util.find_spec(module) for module in ("rapidocr_onnxruntime", "pypdfium2")):
        return [sys.executable, str(root / "tools" / "ocr-portable.py")]
    native = root / ".build" / "ocr-macos"
    return [str(native)] if native.is_file() and os.access(native, os.X_OK) else None


def scan_missing(contents, pages):
    selection = [index for index, value in enumerate(pages, 1) if sum(character.isalnum() for character in value) < 6]
    executable = command()
    if not executable or not selection:
        return pages
    if len(selection) > MAX_SCANS:
        raise Invalid(f"Split scanned PDFs into files with at most {MAX_SCANS} scanned pages.")
    try:
        with subprocess.Popen([*executable, *map(str, selection)], stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                              stderr=subprocess.DEVNULL, start_new_session=True) as child:
            try:
                output, _ = child.communicate(contents, timeout=45)
            except subprocess.TimeoutExpired:
                os.killpg(child.pid, signal.SIGKILL)
                child.communicate()
                raise
            if child.returncode or len(output) > 128 * 1024:
                raise ValueError("Unexpected OCR result")
        recognized = json.loads(output)
        if not isinstance(recognized, dict):
            raise ValueError("Invalid OCR output")
        for page in selection:
            result = recognized.get(str(page), "")
            if not isinstance(result, str):
                raise ValueError("Invalid OCR page")
            result = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f]", "", result).strip()
            if result:
                pages[page - 1] = "OCR transcription. Verify against the original scan.\n" + result[:4938]
    except (OSError, ValueError, subprocess.SubprocessError) as error:
        if any(sum(character.isalnum() for character in page) >= 6 for page in pages):
            return pages
        raise Invalid("The scan could not be read. Try a clearer PDF or split it into smaller files.") from error
    return pages
