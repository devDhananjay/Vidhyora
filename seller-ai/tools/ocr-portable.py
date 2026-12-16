"""OCR isolated in a short-lived local process. It never sends document data to an external service."""
import contextlib
import json
import sys

import numpy as np
from pypdfium2 import PdfDocument
from rapidocr_onnxruntime import RapidOCR


def read_scans():
    selected = [int(value) for value in sys.argv[1:]]
    maximum = 16 * 1024 * 1024
    contents = sys.stdin.buffer.read(maximum + 1)
    if not 1 <= len(selected) <= 8 or len(contents) > maximum:
        raise ValueError("Invalid OCR input.")
    output = {}
    with contextlib.redirect_stdout(sys.stderr):
        recognizer = RapidOCR(intra_op_num_threads=2, inter_op_num_threads=1)
        with PdfDocument(contents) as workbook:
            for number in selected:
                if not 1 <= number <= len(workbook):
                    raise ValueError("Invalid OCR page.")
                with contextlib.closing(workbook[number - 1]) as page:
                    width, height = page.get_size()
                    if max(width, height) <= 0:
                        raise ValueError("Invalid OCR page size.")
                    scale = min(3, 1900 / max(width, height))
                    with contextlib.closing(page.render(scale=scale, may_draw_forms=False)) as bitmap:
                        rgb = np.asarray(bitmap.to_pil().convert("RGB"))
                        lines, _ = recognizer(np.ascontiguousarray(rgb[:, :, ::-1]))
                        output[str(number)] = "\n".join(line[1] for line in (lines or []))[:5000]
    print(json.dumps(output, ensure_ascii=True))


if __name__ == "__main__":
    try:
        read_scans()
    except Exception:
        sys.exit("Local OCR failed.")
