import json
import stat
from collections import defaultdict
from io import BytesIO
from pathlib import PurePosixPath
from zipfile import BadZipFile, ZipFile

from flask import current_app, g, jsonify, request
from werkzeug.datastructures import FileStorage

from .catalogue import Invalid
from .db import db, insert_product, sku_exists, write
from .images import attach, prepare_image

IMAGE_SUFFIXES = {".png", ".jpg", ".jpeg", ".webp"}


def source_paths(files, relative):
    if relative is None:
        return [(PurePosixPath(file.filename or ""), file) for file in files]
    try:
        paths = json.loads(relative)
    except ValueError as error:
        raise Invalid("The folder selection could not be read.") from error
    if not isinstance(paths, list) or len(paths) != len(files) or not all(
        isinstance(path, str) and len(path) <= 800 for path in paths
    ):
        raise Invalid("The folder selection does not match the uploaded files.")
    return [(PurePosixPath(path), file) for path, file in zip(paths, files, strict=True)]


def from_zip(upload, maximum):
    data = upload.stream.read(maximum + 1)
    if not data or len(data) > maximum:
        raise Invalid("The ZIP archive exceeds the file size limit.")
    try:
        with ZipFile(BytesIO(data)) as archive:
            infos = [entry for entry in archive.infolist() if not entry.is_dir()]
            if len(infos) > 60 or sum(entry.file_size for entry in infos) > 32 * 1024 * 1024:
                raise Invalid("A ZIP supports up to 60 files and 32 MB after expansion.")
            entries = []
            for entry in infos:
                path = PurePosixPath(entry.filename)
                if path.is_absolute() or "\\" in entry.filename or ".." in path.parts or entry.flag_bits & 1 or (
                    stat.S_ISLNK(entry.external_attr >> 16)
                ):
                    raise Invalid("The ZIP contains a path, link or encryption that cannot be imported safely.")
                if path.suffix.lower() not in IMAGE_SUFFIXES or any(part.startswith(".") for part in path.parts):
                    continue
                if entry.file_size > maximum:
                    raise Invalid("An image in the archive exceeds the file size limit.")
                with archive.open(entry) as opened:
                    contents = opened.read(maximum + 1)
                entries.append((path, FileStorage(BytesIO(contents), filename=path.name)))
            return entries
    except (BadZipFile, OSError, NotImplementedError, RuntimeError) as error:
        raise Invalid("The ZIP archive is unreadable or unsupported.") from error


def put_routes(api, sku_value):
    @api.post("/api/bulk-image-groups")
    def bulk_image_groups():
        maximum = current_app.config["FILE_LIMIT"]
        archive = request.files.get("archive")
        if archive:
            entries = from_zip(archive, maximum)
            browser_root = False
        else:
            files = request.files.getlist("files")
            if not 1 <= len(files) <= 60:
                raise Invalid("Select 1 to 60 image files.")
            entries = source_paths(files, request.form.get("paths"))
            browser_root = True
        accepted = [(path, upload) for path, upload in entries if path.suffix.lower() in IMAGE_SUFFIXES and
                    not path.is_absolute() and ".." not in path.parts and not any(part.startswith(".") for part in path.parts)]
        if not accepted:
            raise Invalid("No supported product images were found.")
        groups = defaultdict(list)
        failures = []
        for path, upload in accepted:
            parts = path.parts[1:] if browser_root and len(path.parts) > 1 else path.parts
            raw_sku = parts[-2] if len(parts) > 1 else path.stem
            try:
                sku = sku_value(raw_sku)
                data = prepare_image(upload, maximum)
                groups[sku.casefold()].append((sku, data))
            except Invalid as error:
                failures.append({"file": str(path), "reason": str(error)})
        created = []
        with write(db()):
            for entries in groups.values():
                sku = entries[0][0]
                photos = {entry[1][0]: entry[1] for entry in entries}
                if sku_exists(db(), g.org, sku):
                    failures.append({"file": sku, "reason": "SKU already exists"})
                    continue
                if len(photos) > 5:
                    failures.append({"file": sku, "reason": "A SKU supports up to five distinct images"})
                    continue
                identifier = insert_product(db(), g.org, sku, "other", {}, g.member["user_id"])
                attach(db(), g.org, identifier, photos.values())
                created.append(identifier)
        return jsonify(created=created, skipped=failures)
