import csv
import json
import re
from contextlib import contextmanager
from io import BytesIO, StringIO
from pathlib import Path
from zipfile import BadZipFile, ZipFile
from urllib.parse import urlsplit
from xml.etree.ElementTree import ParseError

import xlrd
from defusedxml.common import DefusedXmlException
from openpyxl import Workbook, load_workbook
from openpyxl.cell import WriteOnlyCell
from openpyxl.utils.exceptions import InvalidFileException

from .catalogue import COMMON, SKU, Invalid, attribute, category_for, clean, definitions, normalized

MAX_ROWS = 3000
MAX_COLUMNS = 512
MAX_SHEETS = 80
ALIASES = {
    "sku": ("sku", "seller sku", "seller sku id", "vendorSkuCode", "SKUCode", "item sku", "sku id"),
    "category": ("category", "flipkart category", "marketplace category", "product type", "article type"),
    "portal_category": ("portal category", "vertical", "flipkart vertical", "parent category"),
    "portal_subcategory": ("portal subcategory", "sub category", "subcategory", "leaf category"),
    "name": ("name", "product name", "productDisplayName", "product title", "flipkart product title",
             "item name", "vendorArticleName", "model name", "list view name"),
    "short_description": ("short description", "short title", "list view name", "bullet point"),
    "colour": ("colour", "color", "prominent colour", "Brand Colour (Remarks)", "material colour"),
    "material": ("material", "base material", "base metal"),
    "metal": ("metal", "base metal", "metal type"),
    "quality": ("quality", "steel grade", "purity grade"),
    "purity": ("purity", "karatage", "karat"),
    "plating": ("plating", "plating colour", "finish plating"),
    "finish": ("finish", "surface finish", "metal finish"),
    "brand": ("brand", "source brand", "brand name"),
    "size": ("size", "brand size", "flipkart brand size", "length size"),
    "length": ("length", "necklace length", "chain length"),
    "ring_size": ("ring size", "brand size", "flipkart brand size", "variation"),
    "stone_type": ("stone type", "gemstone", "stone"),
    "gender": ("gender", "audience", "ideal for"),
    "style": ("style", "design style"),
    "occasion": ("occasion", "usage", "wear occasion"),
    "package_contents": ("package contents", "pack of", "whats in the box", "pack quantity"),
    "care_instructions": ("care instructions", "care", "wash care"),
    "hsn": ("hsn", "hsn code", "hsn/sac", "hsn code of product"),
    "gst": ("gst", "gst %", "gst rate", "gst percentage", "tax rate"),
    "gtin": ("gtin", "ean / upc from source", "ean", "upc", "barcode"),
    "mrp": ("mrp", "flipkart mrp ₹", "maximum retail price"),
    "selling_price": ("selling price", "flipkart selling price ₹", "isp", "your selling price", "meesho price"),
    "stock": ("stock", "inventory", "inventory quantity", "quantity", "qty"),
    "weight": ("weight", "net weight (gms)", "gross weight"),
    "description": ("description", "product description", "product details", "long description", "about this item"),
    "search_keywords": ("search keywords", "keywords", "search terms", "key features", "feature bullets", "generic keywords"),
    "thickness": ("thickness", "product thickness", "band thickness", "metal thickness"),
    "pack_quantity": ("pack quantity", "number of items", "pack size"),
    "manufacturer": ("manufacturer", "manufacturer as in flipkart", "manufacturer name and address with pincode", "manufacturer name"),
    "packer": ("packer", "packer as in flipkart", "packer name and address with pincode", "packer name"),
    "importer": ("importer", "importer name"),
    "net_quantity_count": ("net quantity (n)",),
    "country_of_origin": ("country of origin",),
    "jewellery_type": ("myntra article type", "jewellery type", "flipkart type", "type", "article type"),
    "circumference_mm": ("circumference mm", "inside ring circumference mm"),
    "circumference_inches": ("circumference (inches)", "ring circumference inches"),
    "standard_size_on_label": ("is standard size present on label",),
    "warranty": ("warranty", "warranty summary from source"),
    "fit": ("fit", "fit type"),
    "sleeve_length": ("sleeve length", "sleeve"),
    "collar_type": ("collar type", "collar", "neck"),
    "pattern": ("pattern", "print", "design pattern"),
    "rise": ("rise", "waist rise"),
    "denim_wash": ("denim wash", "wash", "wash type"),
    "weave": ("weave", "saree weave"),
    "fabric": ("fabric", "fabric type"),
    "age_group": ("age group", "ideal age", "recommended age"),
    "shoe_type": ("shoe type", "footwear type", "article type"),
    "closure": ("closure", "closure type", "fastening"),
    "size_system": ("size system", "size chart", "size standard"),
    "strap_type": ("strap type", "handle type", "strap"),
    "form_factor": ("form factor", "headphone type", "earphone type"),
    "connectivity": ("connectivity", "connection type", "wireless type"),
    "accessory_type": ("accessory type", "mobile accessory type"),
    "utensil_type": ("utensil type", "cookware type", "kitchen type"),
    "furniture_type": ("furniture type", "furniture category"),
    "shape": ("shape", "product shape"),
    "decor_type": ("decor type", "home decor type"),
    "product_form": ("product form", "form", "item form"),
    "shade": ("shade", "colour shade", "skin shade"),
    "toy_type": ("toy type", "game type"),
    "sport": ("sport", "sport type"),
    "equipment_type": ("equipment type", "fitness equipment"),
    "tool_type": ("tool type", "hardware type"),
    "animal_type": ("animal type", "pet type", "suitable for"),
    "paper_size": ("paper size", "sheet size"),
}
SKU_KEYS = {normalized(key) for key in ALIASES["sku"]}
INVALID_WORKBOOK = (BadZipFile, DefusedXmlException, InvalidFileException, UnicodeDecodeError,
                    csv.Error, xlrd.XLRDError, OSError, KeyError, ValueError, IndexError,
                    RuntimeError, NotImplementedError, OverflowError, ParseError, SyntaxError)


def image_column(header):
    token = normalized(header)
    return token in {"imageurls", "frontimage", "sideimage", "backimage", "detailangle", "lookshotimage", "image1front",
                     "mainimageurl", "productimageurl", "flipkartfrontphotourl"} or any(
        token == f"{prefix}{index}{suffix}"
        for prefix, suffix in (("vidyoraphoto", "url"), ("flipkartphoto", "url"),
                               ("additionalimage", ""), ("image", "url"), ("otherimageurl", ""), ("image", ""))
        for index in range(1, 9)
    )


def trusted_link(value):
    try:
        url = urlsplit(value)
        return url.scheme in {"https", "http"} and bool(url.hostname) and not url.username and not url.password
    except ValueError:
        return False


def check_zip(file, *, allow_macros=False):
    with ZipFile(BytesIO(file)) as archive:
        parts = archive.infolist()
        if len(parts) > 500 or sum(part.file_size for part in parts) > 48 * 1024 * 1024:
            raise Invalid("Workbook is too large when expanded.")
        if any(part.flag_bits & 1 for part in parts):
            raise Invalid("Unlock the workbook before uploading.")
        if not allow_macros and any("vbaproject" in part.filename.lower() for part in parts):
            raise Invalid("Use a macro-free XLSX or a values-only CSV copy.")


@contextmanager
def open_catalogue(file, filename, *, allow_macros=False):
    extension = Path(filename).suffix.lower()
    try:
        if extension in {".csv", ".tsv"}:
            def csv_rows(sheet):
                yield from csv.reader(StringIO(file.decode("utf-8-sig"), newline=""),
                                      delimiter="\t" if extension == ".tsv" else ",")
            yield [{"name": "Catalogue", "state": "visible"}], csv_rows
        elif extension == ".xls":
            if not file.startswith(bytes.fromhex("d0cf11e0a1b11ae1")):
                raise Invalid("Upload a legacy Excel workbook or save it as XLSX.")
            workbook = xlrd.open_workbook(file_contents=file, on_demand=True, formatting_info=False)
            try:
                if workbook.nsheets > MAX_SHEETS:
                    raise Invalid("Workbook has too many sheets.")
                # xlrd exposes stored values for legacy formula cells and never recalculates.
                def xls_rows(sheet):
                    tab = workbook.sheet_by_name(sheet)
                    yield from (tab.row_values(n) for n in range(tab.nrows))
                yield [{"name": name, "state": ("visible", "hidden", "veryHidden")[min(state, 2)]}
                       for name, state in zip(workbook.sheet_names(), workbook._sheet_visibility, strict=True)], xls_rows
            finally:
                workbook.release_resources()
        elif extension in {".xlsx", ".xlsm"}:
            check_zip(file, allow_macros=allow_macros and extension == ".xlsm")
            workbook = load_workbook(BytesIO(file), read_only=True, data_only=False, keep_links=False)
            try:
                if len(workbook.worksheets) > MAX_SHEETS:
                    raise Invalid("Workbook has too many sheets.")

                def xlsx_rows(sheet):
                    tab = workbook[sheet]
                    tab.reset_dimensions()
                    for row in tab.iter_rows(max_col=MAX_COLUMNS):
                        yield [None if cell.data_type in {"f", "e"} else cell.value for cell in row]

                yield [{"name": tab.title, "state": tab.sheet_state} for tab in workbook.worksheets], xlsx_rows
            finally:
                workbook.close()
        else:
            raise Invalid("Upload an XLSX, XLS, CSV or TSV catalogue.")
    except Invalid:
        raise
    except INVALID_WORKBOOK as error:
        raise Invalid("Could not read the workbook. Check its format and encoding.") from error


def text(value):
    if value is None:
        return ""
    if isinstance(value, float) and value.is_integer():
        return str(int(value))
    return str(value).strip()


def trimmed(row):
    result = [text(value)[:180] for value in row[:MAX_COLUMNS]]
    while result and not result[-1]:
        result.pop()
    return result


def header_label(value):
    return next((line.strip() for line in text(value).splitlines() if line.strip()), "")


def header_values(row):
    return trimmed([header_label(cell) for cell in row[:MAX_COLUMNS]])


def workbook_sheet(sheets, supplied):
    visible = [sheet["name"] for sheet in sheets if sheet["state"] == "visible"]
    if not visible:
        raise Invalid("Workbook has no visible catalogue sheets.")
    if supplied:
        if supplied not in visible:
            raise Invalid("Choose a visible catalogue sheet.")
        return supplied
    preferred = next((name for name in visible if re.fullmatch(r"all[0-9]+skus", normalized(name))), None)
    preferred = preferred or next((name for name in visible if normalized(name).endswith("fillthis")), None)
    auxiliary = {"instructions", "summarysheet", "index", "listingfaqsheet", "imageguidelines",
                 "examplesheet", "validationsheet", "returnreasons", "uploadplan"}
    return preferred or next((name for name in visible if normalized(name) not in auxiliary), visible[0])


def sample(file, filename, sheet=None, *, allow_macros=False):
    with open_catalogue(file, filename, allow_macros=allow_macros) as (sheets, rows):
        selected = workbook_sheet(sheets, sheet)
        preview = []
        headings = []
        for index, row in enumerate(rows(selected), 1):
            if index > 12:
                break
            preview.append(trimmed(row))
            headings.append(header_values(row))
    guess = next((index for index, row in enumerate(headings, 1)
                  if SKU_KEYS.intersection(normalized(column) for column in row)), 1)
    keys = {normalized(key) for key in headings[guess - 1]} if headings else set()
    if "skuid" in keys and normalized(selected).endswith("fillthis"):
        first = guess + 2
    elif "sellerskuid" in keys:
        first = guess + 4
    elif "vendorskucode" in keys:
        first = guess + 1
        while first <= len(preview) and not preview[first - 1]:
            first += 1
    else:
        first = guess + 1
    return {"sheets": sheets, "sheet": selected, "header": guess, "first": first, "preview": preview}


def column_map(headers, fields):
    indexed = {}
    for index, header in enumerate(headers):
        indexed.setdefault(normalized(header), index)
    result = {}
    for key in fields:
        names = ALIASES.get(key, (key,))
        result[key] = next((indexed[normalized(name)] for name in names if normalized(name) in indexed), None)
    return result


def records(file, filename, sheet, header, first, categories, sku_column=None, *, columns=None, maximum=MAX_ROWS, report_invalid_only=False):
    if not 1 <= header < first <= 101:
        raise Invalid("Choose a header and a later first data row within the first 101 rows.")
    results = []
    skipped = []
    category_mappings = {}
    with open_catalogue(file, filename) as (sheets, rows):
        selected = workbook_sheet(sheets, sheet)
        for index, row in enumerate(rows(selected), 1):
            if index >= maximum + first:
                raise Invalid(f"Split the catalogue into sheets of at most {maximum:,} rows.")
            if index == header:
                headers = header_values(row)
                base = column_map(headers, ("sku", "category"))
                if columns:
                    for key in ("sku", "category"):
                        if key in columns:
                            base[key] = columns[key] - 1 if columns[key] else None
                if sku_column is not None:
                    if not 1 <= sku_column <= len(headers):
                        raise Invalid("Select an existing SKU column.")
                    base["sku"] = sku_column - 1
                if base["sku"] is None:
                    raise Invalid("Select the column containing product SKUs.")
            if index < first or not any(value is not None and value != "" for value in row):
                continue

            if columns and any(column > len(headers) for column in columns.values()):
                raise Invalid("Select columns from the chosen header row.")

            def cell(column):
                return text(row[column]) if column is not None and column < len(row) else ""

            sku = cell(base["sku"])
            if not SKU.fullmatch(sku) or normalized(sku) in SKU_KEYS:
                skipped.append({"row": index, "reason": "Missing or invalid SKU"})
                continue
            category = category_for(cell(base["category"]), categories)
            if category == "other":
                category = category_for(selected, categories)
            if category not in category_mappings:
                specs = definitions(category, categories)
                mapped = column_map(headers, specs)
                if columns:
                    mapped.update({key: column - 1 if column else None
                                   for key, column in columns.items() if key in specs})
                category_mappings[category] = (specs, mapped)
            specs, mapped = category_mappings[category]
            attrs = {}
            for key, column in mapped.items():
                raw = cell(column)
                if not raw:
                    continue
                source = {"file": Path(filename).name[:180], "sheet": selected, "row": index,
                          "column": headers[column], "column_index": column + 1}
                try:
                    value = clean(raw, specs[key])
                    attrs[key] = attribute(value, specs[key], "supplier_catalogue", "needs_review", evidence=source)
                except Invalid:
                    source["original_value"] = raw[:4000]
                    attrs[key] = attribute(None, specs[key], "supplier_catalogue", "conflict", evidence=source)
            image_fields = [column for column, title in enumerate(headers) if image_column(title) and cell(column)]
            if image_fields:
                urls = list(dict.fromkeys(value.strip() for column in image_fields for value in cell(column).splitlines()
                                          if value.strip()))
                if urls:
                    source = {"file": Path(filename).name[:180], "sheet": selected, "row": index,
                              "column": ", ".join(headers[column] for column in image_fields)}
                    value = "\n".join(urls)
                    safe = len(value) <= 4000 and all(trusted_link(url) for url in urls)
                    if not safe:
                        source["original_value"] = value[:4000]
                    attrs["image_urls"] = attribute(value if safe else None, specs["image_urls"], "supplier_catalogue",
                                                    "needs_review" if safe else "conflict", evidence=source)
            results.append((index, sku, category, attrs))
    if not results and not (report_invalid_only and skipped):
        raise Invalid("No product rows found. Check the sheet, header, first row and SKU column.")
    return results, skipped


def export_workbook(products, categories):
    workbook = Workbook(write_only=True)
    catalogue = workbook.create_sheet("Master Catalogue")
    evidence = workbook.create_sheet("Attribute Evidence")
    keys = list(COMMON) + sorted({key for row in products for key in row["attrs"]} - COMMON.keys())
    catalogue.append(["SKU", "Category", "Status", *keys])
    evidence.append(["SKU", "Attribute", "Value", "Type", "Status", "Source", "Confidence", "Evidence", "Updated at"])
    def safe_row(sheet, values):
        cells = []
        for value in values:
            cell = WriteOnlyCell(sheet, value=value)
            if isinstance(value, str):
                cell.data_type = "s"
            cells.append(cell)
        return cells

    for row in products:
        attrs = row["attrs"]
        category = categories.get(row["category"], {}).get("label", row["category"])
        catalogue.append(safe_row(catalogue, [row["sku"], category, row["status"],
                                              *(attrs.get(key, {}).get("value") for key in keys)]))
        for key, field in attrs.items():
            evidence.append(safe_row(evidence, [
                row["sku"], key, field["value"], field["type"], field["status"], field["source"],
                field["confidence"], json.dumps(field["evidence"], ensure_ascii=False) if field["evidence"] else None,
                field["updated_at"],
            ]))
    output = BytesIO()
    workbook.save(output)
    output.seek(0)
    return output
