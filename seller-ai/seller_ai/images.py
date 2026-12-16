import hashlib
from io import BytesIO

from PIL import Image, ImageOps, UnidentifiedImageError
from werkzeug.utils import secure_filename

from .catalogue import Invalid

MAX_PIXELS = 20_000_000
IMAGE_FORMATS = {"JPEG", "PNG", "WEBP"}


def prepare_image(upload, maximum):
    data = upload.stream.read(maximum + 1)
    if not data or len(data) > maximum:
        raise Invalid(f"Image files must be between 1 byte and {maximum // (1024 * 1024)} MB.")
    try:
        with Image.open(BytesIO(data), formats=sorted(IMAGE_FORMATS)) as opened:
            width, height = opened.size
            if width * height > MAX_PIXELS or getattr(opened, "is_animated", False):
                raise Invalid("Use a single-frame image under 20 megapixels.")
            image = ImageOps.exif_transpose(opened)
            image.thumbnail((1536, 1536))
            preview = BytesIO()
            image.convert("RGB").save(preview, "JPEG", quality=86, optimize=True)
    except (Image.DecompressionBombError, UnidentifiedImageError, OSError, SyntaxError):
        raise Invalid("Upload a readable JPEG, PNG or WebP image.") from None
    return (hashlib.sha256(data).hexdigest(), data, preview.getvalue(), width, height,
            secure_filename(upload.filename or "")[:150] or "product-image")


def attach(connection, org, product_id, images, count=0):
    for index, (digest, original, preview, width, height, name) in enumerate(images, count):
        connection.execute("INSERT OR IGNORE INTO blobs VALUES (?,?,?,?,?,?)",
                           (org, digest, original, preview, width, height))
        connection.execute("INSERT OR IGNORE INTO images VALUES (?,?,?,?,?)", (org, product_id, digest, index, name))
