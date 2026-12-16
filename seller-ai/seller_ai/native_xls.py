"""Native BIFF8 output through the isolated, bounded Apache POI renderer."""
import base64
import hashlib
import math
import os
import shutil
import subprocess
import tempfile
from pathlib import Path

from .catalogue import Invalid

DEFAULT_CLASSES = Path(__file__).resolve().parent.parent / ".build" / "xls"
OLE_SIGNATURE = b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1"


def classes_path():
    return Path(os.getenv("SELLER_AI_XLS_CLASSES") or DEFAULT_CLASSES)


def available():
    root = classes_path()
    return bool(shutil.which("java") and (root / "LegacyWorkbook.class").is_file() and any(root.glob("poi-*.jar")))


def trusted(workbook):
    approved = {token.strip().lower() for token in os.getenv("SELLER_AI_TRUSTED_XLS_SHA256", "").split(",") if token.strip()}
    return hashlib.sha256(workbook).hexdigest() in approved


def render(workbook, sheet, first, rows):
    if not available():
        raise Invalid("The native XLS export helper is not configured.")
    if not workbook.startswith(OLE_SIGNATURE) or len(workbook) > 16 * 1024 * 1024:
        raise Invalid("Native XLS export requires an OLE2 workbook under 16 MB.")
    edits = []
    for row, values in enumerate(rows, first - 1):
        for column, value in sorted(values.items()):
            if isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value):
                kind, token = "n", str(value)
            elif isinstance(value, str):
                if len(value.encode("utf-16-le", errors="surrogatepass")) > 65534:
                    raise Invalid("An XLS text value exceeds the workbook cell limit.")
                kind, token = "s", base64.b64encode(value.encode()).decode()
            else:
                raise Invalid("A mapped value cannot be stored in a native XLS cell.")
            edits.append(f"{row}\t{column - 1}\t{kind}\t{token}")
    if not 1 <= len(edits) <= 25000:
        raise Invalid("Native XLS export accepts 1 to 25,000 mapped cells per file.")
    root = classes_path().resolve()
    with tempfile.TemporaryDirectory(prefix="vidyora-xls-") as directory:
        path = Path(directory)
        source, inputs, output = path / "source.xls", path / "cells.tsv", path / "out.xls"
        source.write_bytes(workbook)
        inputs.write_text("\n".join(edits) + "\n", encoding="ascii")
        try:
            result = subprocess.run([
                "java", "-Xmx256m", "-cp", os.pathsep.join((str(root), str(root / "*"))), "LegacyWorkbook",
                str(source), str(inputs), str(output), sheet, str(first - 1), "trusted" if trusted(workbook) else "standard",
            ], capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=25, check=False)
        except (OSError, subprocess.TimeoutExpired) as error:
            raise Invalid("The XLS preservation check timed out or could not start. Choose a smaller batch or manual handoff.") from error
        if result.returncode:
            lines = result.stderr.strip().splitlines()
            reason = lines[-1][:220] if lines and result.returncode == 2 else "Native XLS rendering could not preserve this template."
            raise Invalid(reason + " Use a supported blank template or choose manual handoff.")
        if not output.is_file() or output.stat().st_size > 24 * 1024 * 1024:
            raise Invalid("The native XLS output could not be safely read.")
        data = output.read_bytes()
        if not data.startswith(OLE_SIGNATURE):
            raise Invalid("The output did not contain a native XLS workbook.")
        return data
