"""Inspect seller templates and replace only mapped cells in the selected worksheet."""
import csv
import json
import hashlib
import os
import posixpath
import re
from decimal import Decimal, InvalidOperation
from io import BytesIO, StringIO
from pathlib import Path
from zipfile import BadZipFile, ZIP_DEFLATED, ZipFile

from lxml import etree
from openpyxl import load_workbook
from openpyxl.utils.cell import column_index_from_string, get_column_letter, range_boundaries

from .catalogue import Invalid, normalized
from .spreadsheets import ALIASES, MAX_COLUMNS, check_zip, header_values, open_catalogue, sample, text

SHEET_NS = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
OFFICE_REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
PACKAGE_REL = "http://schemas.openxmlformats.org/package/2006/relationships"
XML_SPACE = "{http://www.w3.org/XML/1998/namespace}space"
MAX_EXPORT_ROWS = 500
OOXML = (".xlsx", ".xlsm")
MAPPING_FIELDS = (
    "sku", "category", "portal_category", "portal_subcategory",
    "image_1", "image_2", "image_3", "image_4", "image_5", "image_6", "image_7", "image_8",
)


def tag(name):
    return f"{{{SHEET_NS}}}{name}"


def parse_xml(content):
    try:
        root = etree.fromstring(content, parser=etree.XMLParser(resolve_entities=False, no_network=True, load_dtd=False))
    except etree.XMLSyntaxError as error:
        raise Invalid("The workbook contains unreadable XML.") from error
    if root.getroottree().docinfo.doctype:
        raise Invalid("The workbook contains an unsupported XML document type.")
    return root


def trusted_macros(data, filename):
    if not filename.lower().endswith(".xlsm"):
        return False
    trusted = {value.strip().lower() for value in os.getenv("SELLER_AI_TRUSTED_XLSM_SHA256", "").split(",") if value.strip()}
    return hashlib.sha256(data).hexdigest() in trusted


def safe_archive(data, *, allow_macros=False):
    try:
        check_zip(data, allow_macros=allow_macros)
        with ZipFile(BytesIO(data)) as archive:
            parts = archive.namelist()
            if len(parts) != len(set(parts)) or any(
                name.startswith("/") or ".." in name.split("/") or "\\" in name for name in parts
            ):
                raise Invalid("The workbook contains unsafe package entries.")
            if any(name.lower().startswith(("_xmlsignatures/", "xl/activex/", "xl/embeddings/", "xl/macrosheets/")) or
                   "vbaprojectsignature" in name.lower() or
                   (not allow_macros and name.lower().endswith("vbaproject.bin")) for name in parts):
                raise Invalid("Signed workbooks or workbooks with active or embedded objects cannot be safely rendered.")
    except BadZipFile as error:
        raise Invalid("This file is not a readable XLSX workbook.") from error


def worksheet_path(archive, sheet):
    workbook = parse_xml(archive.read("xl/workbook.xml"))
    relation_list = parse_xml(archive.read("xl/_rels/workbook.xml.rels"))
    matches = [item for item in workbook.findall(f"{tag('sheets')}/{tag('sheet')}") if item.get("name") == sheet]
    if len(matches) != 1:
        raise Invalid("The workbook does not contain the selected worksheet.")
    relation_id = matches[0].get(f"{{{OFFICE_REL}}}id")
    for relation in relation_list.findall(f"{{{PACKAGE_REL}}}Relationship"):
        if relation.get("Id") == relation_id and relation.get("TargetMode") != "External" and relation.get("Type", "").endswith("/worksheet"):
            target = relation.get("Target", "")
            path = posixpath.normpath(target.lstrip("/") if target.startswith("/") else posixpath.join("xl", target))
            if path.startswith("xl/") and path in archive.namelist():
                return path
    raise Invalid("The selected worksheet cannot be located safely.")


def leading_rows(data, filename, sheet, header, first):
    with open_catalogue(data, filename, allow_macros=trusted_macros(data, filename)) as (sheets, read_rows):
        if sheet not in {entry["name"] for entry in sheets if entry["state"] == "visible"}:
            raise Invalid("Choose a visible listing sheet.")
        rows = []
        for row_index, row in enumerate(read_rows(sheet), 1):
            if row_index > first:
                break
            rows.append(row)
        if len(rows) < header:
            raise Invalid("The selected header row is empty.")
        return sheets, rows


def infer_target(label, specs):
    key = normalized(label)
    if key in {normalized(alias) for alias in (*ALIASES["sku"], "seller-sku", "item_sku")}:
        return "sku"
    if key in {"category", "productcategory", "producttype"}:
        return "category"
    if key in {"mainimageurl", "mainimagelocator", "productimageurl", "frontimage", "image1front"}:
        return "image_1"
    suffix = {"sideimage": "image_2", "backimage": "image_3", "detailangle": "image_4", "lookshotimage": "image_5"}
    if key in suffix:
        return suffix[key]
    image = re.fullmatch(r"(?:image)([1-8])(?:url)?", key)
    if image:
        return "image_" + image[1]
    other = re.fullmatch(r"(?:otherimageurl|additionalimage)([1-7])", key)
    if other:
        return "image_" + str(int(other[1]) + 1)
    for field in specs:
        if key in {normalized(alias) for alias in (field, *ALIASES.get(field, ()))}:
            return field
    return ""


def required_labels(row):
    result = {}
    for index, value in enumerate(row[:MAX_COLUMNS], 1):
        label = normalized(text(value))
        if label.startswith(("compulsory", "mandatory", "required")):
            result[index] = True
    return result


def amazon_product_layout(data, filename, sheet):
    if Path(filename).suffix.lower() not in OOXML or sheet != "Template":
        return None
    _, rows = leading_rows(data, filename, sheet, 1, 6)
    if len(rows) < 5 or [normalized(text(cell)) for cell in rows[3][:3]] != [
        "sku", "producttype", "listingaction",
    ] or [text(cell) for cell in rows[4][:3]] != [
        "contribution_sku#1.value", "product_type#1.value", "::record_action",
    ]:
        return None
    # Amazon includes an example listing beneath its machine header. Only exempt the exact
    # example signature. A workbook with a seller-entered SKU on that row remains populated.
    example = len(rows) >= 6 and [text(cell) for cell in rows[5][:3]] == [
        "ABC123", "ACCESSORY", "(Default) Create or Replace",
    ] and text(rows[5][6]) == "Adidas Blue Sneakers"
    return {"header": 4, "first": 7 if example else 6}


def peek(data, filename, sheet=None):
    extension = Path(filename).suffix.lower()
    if extension not in {*OOXML, ".xls", ".csv", ".tsv"}:
        raise Invalid("Upload an XLSX, XLSM, XLS, CSV or TSV seller template.")
    macros = trusted_macros(data, filename)
    if extension in OOXML:
        safe_archive(data, allow_macros=macros)
    result = sample(data, filename, sheet, allow_macros=macros)
    if sheet is None and result["sheet"] != "Template" and any(
        entry["name"] == "Template" and entry["state"] == "visible" for entry in result["sheets"]
    ):
        amazon = amazon_product_layout(data, filename, "Template")
        if amazon:
            result = sample(data, filename, "Template", allow_macros=macros)
    else:
        amazon = amazon_product_layout(data, filename, result["sheet"])
    return result | (amazon or {}) | {"legacy_handoff": extension == ".xls"}


def inspect_template(data, filename, sheet, header, first, specs):
    if not 1 <= header < first <= 101:
        raise Invalid("Choose header and first listing rows within the first 101 rows.")
    layout = peek(data, filename, sheet)
    sheets, rows = leading_rows(data, filename, sheet, header, first)
    headers = header_values(rows[header - 1])
    if not headers:
        raise Invalid("The selected header has no field identifiers.")
    required = required_labels(rows[header - 2]) if header > 1 else {}
    fields = [
        {"column": index, "label": label, "target": infer_target(label, specs), "required": required.get(index, False)}
        for index, label in enumerate(headers, 1) if label and normalized(label) not in
        {"errorstatus", "errormessage", "fieldsdescription", "fieldnames"}
    ]
    first_rules = {}
    if filename.lower().endswith(OOXML):
        with ZipFile(BytesIO(data)) as archive:
            target = parse_xml(archive.read(worksheet_path(archive, sheet)))
            if target.find(tag("sheetProtection")) is not None:
                raise Invalid("This worksheet is protected. Upload the editable seller template.")
        rules = read_rules(data, sheet, first, 1)
        first_rules = {column: values for (_, column), values in rules.items()}
    for field in fields:
        rules = first_rules.get(field["column"], [])
        field["rules"] = rules
    natural_first = layout["first"] if layout["header"] == header else header + 1
    amazon = amazon_product_layout(data, filename, sheet)
    if amazon and (header != amazon["header"] or first < amazon["first"]):
        raise Invalid("Use Amazon’s visible headings on row 4 and start in the blank listing area.")
    return {"sheet": sheet, "header": header, "first": first, "scan_from": min(first, natural_first),
            "sheets": sheets, "fields": fields, "legacy_handoff": layout["legacy_handoff"]}


def list_values(workbook, sheet, formula, cache):
    formula = (formula or "").removeprefix("=")
    if formula in cache:
        return cache[formula]
    result = None
    if formula.startswith('"') and formula.endswith('"'):
        result = next(csv.reader([formula[1:-1]]), [])
    else:
        named = sheet.defined_names.get(formula) or workbook.defined_names.get(formula)
        try:
            if named is not None and named.type == "RANGE":
                sources = list(named.destinations)
            elif "!" in formula:
                name, cells = formula.rsplit("!", 1)
                sources = [(name.strip("'").replace("''", "'"), cells)]
            else:
                sources = [(sheet.title, formula)] if re.fullmatch(r"\$?[A-Z]+\$?[0-9]+(?::\$?[A-Z]+\$?[0-9]+)?", formula) else []
            options = []
            for name, cells in sources:
                left, top, right, bottom = range_boundaries(cells)
                if not all((left, top, right, bottom)) or right > 1024 or bottom > 10000 or (right-left+1)*(bottom-top+1) > 1000:
                    sources = []
                    break
                tab = workbook[name]
                options.extend(text(cell.value) for row in tab.iter_rows(min_row=top, max_row=bottom, min_col=left, max_col=right)
                               for cell in row if cell.value is not None and cell.data_type not in {"f", "e"})
            if sources:
                result = list(dict.fromkeys(option for option in options if option))
        except (AttributeError, KeyError, TypeError, ValueError):
            result = None
    cache[formula] = result
    return result


def read_rules(data, sheet, first, count):
    book = load_workbook(BytesIO(data), keep_links=False, data_only=False)
    tab = book[sheet]
    cache = {}
    result = {}
    expanded = 0
    try:
        for dv in tab.data_validations.dataValidation if tab.data_validations else ():
            relevant = [(max(first, area.min_row), min(first + count - 1, area.max_row),
                         max(1, area.min_col), min(MAX_COLUMNS, area.max_col))
                        for area in dv.sqref.ranges if area.min_row <= first + count - 1 and area.max_row >= first]
            if not relevant:
                continue
            rule = {"type": dv.type, "operator": dv.operator, "formula1": dv.formula1, "formula2": dv.formula2}
            if dv.type == "list":
                rule["options"] = list_values(book, tab, dv.formula1, cache)
            for top, bottom, left, right in relevant:
                expanded += (bottom - top + 1) * max(0, right - left + 1)
                if expanded > 160000:
                    raise Invalid("The selected range has too many validation rules. Export a smaller batch.")
                for row in range(top, bottom + 1):
                    for column in range(left, right + 1):
                        result.setdefault((row, column), []).append(rule)
    finally:
        book.close()
    return result


def number_rule(value, rule):
    operator = rule["operator"]
    if not operator:
        return None
    try:
        value = Decimal(len(str(value))) if rule["type"] == "textLength" else Decimal(str(value))
    except (InvalidOperation, ValueError, TypeError):
        return False
    try:
        lower = Decimal(rule["formula1"])
        upper = Decimal(rule["formula2"]) if operator in {"between", "notBetween"} else lower
        if not all(number.is_finite() for number in [value, lower, upper]):
            return False
    except (InvalidOperation, TypeError, ValueError):
        return None
    if rule["type"] == "whole" and value != value.to_integral_value():
        return False
    return {
        "between": lower <= value <= upper, "notBetween": not lower <= value <= upper,
        "equal": value == lower, "notEqual": value != lower, "greaterThan": value > lower,
        "lessThan": value < lower, "greaterThanOrEqual": value >= lower, "lessThanOrEqual": value <= lower,
    }.get(operator)


def first_existing_sku(data, filename, settings):
    sku_columns = [field["column"] for field in settings["fields"] if field["target"] == "sku"]
    start = settings.get("scan_from", settings["first"])
    if not sku_columns:
        return None
    with open_catalogue(data, filename, allow_macros=trusted_macros(data, filename)) as (_, rows):
        for row_number, row in enumerate(rows(settings["sheet"]), 1):
            if row_number < start:
                continue
            if row_number > 12000:
                raise Invalid("The selected listing range is too large to check for existing product data.")
            if any(column <= len(row) and text(row[column - 1]) for column in sku_columns):
                return row_number
    return None


def listing_rows(products, settings, data, filename, options):
    from . import channel_rules

    rules = read_rules(data, settings["sheet"], settings["first"], len(products)) if filename.lower().endswith(OOXML) else {}
    rows, findings = [], []
    marketplace = options.get("marketplace", "")
    content_by_sku = options.get("content_by_sku") or {}
    for offset, product in enumerate(products):
        attrs = json.loads(product["attrs"])
        content = content_by_sku.get(product["sku"])
        verified = {key: item["value"] for key, item in attrs.items() if item["status"] == "verified"}
        verified = channel_rules.listing_copy_fallbacks(verified, content)
        links = (verified.get("image_urls") or "").splitlines()
        values = verified | {"sku": product["sku"]} | product.get("variant", {})
        if marketplace:
            from . import marketplace_categories
            values.update(marketplace_categories.export_values(
                product["category"], marketplace, attrs, options.get("category_label", ""),
            ))
        else:
            values["category"] = options.get("category_label", "")
        values.update({f"image_{index}": value for index, value in enumerate(links[:8], 1)})
        row = {}
        number = settings["first"] + offset

        def issue(level, column, message, target=None):
            findings.append({"sku": product["sku"], "row": number, "column": column, "level": level,
                             "message": message, "target": target})

        if product["status"] != "approved":
            issue("critical", "", "Approve the master product after reviewing its attributes.")
        if product["category"] != options["category"]:
            issue("critical", "", "Product belongs to a different master category.")
        for field in settings["fields"]:
            source = field["target"]
            value = values.get(source) if source else None
            if value is None or value == "":
                if field["required"]:
                    issue("critical", field["label"], "Map a verified value for this required field.", source)
                continue
            if source.startswith("image_") and not re.match(r"^https://[^\s]+$", str(value)):
                issue("critical", field["label"], "Use a public HTTPS image URL.", source)
            cell_rules = rules.get((number, field["column"]), [])
            if field.get("rules") and not cell_rules:
                issue("critical", field["label"], "This row is outside the original workbook rule range.")
            for rule in cell_rules:
                kind = rule["type"]
                if kind == "list" and rule["options"] is not None:
                    match = next((choice for choice in rule["options"] if choice.casefold() == str(value).casefold()), None)
                    if match is None:
                        issue("critical", field["label"], "Value is outside the template dropdown options.", source)
                    else:
                        value = match
                elif kind in {"whole", "decimal", "textLength"}:
                    valid = number_rule(value, rule)
                    if valid is False:
                        issue("critical", field["label"], "Value fails the template's numeric or length rule.", source)
                    elif valid is None and rule["operator"]:
                        issue("warning", field["label"], "This referenced validation rule requires seller-panel verification.")
                elif kind in {"list", "custom", "date", "time"}:
                    issue("warning", field["label"], "This Excel rule requires seller-panel verification.")
            length = field.get("max_length")
            if length and len(str(value)) > length:
                issue("critical", field["label"], f"Use at most {length} characters.", source)
            row[field["column"]] = value
        channel_rules.apply_fallbacks_to_row(settings, values, row, content)
        if marketplace:
            findings.extend(channel_rules.channel_completeness(
                marketplace, product, settings, values, row=number, content=content,
            ))
        rows.append(row)
    return rows, findings


def set_cell(cell, value):
    for child in list(cell):
        if child.tag in {tag("v"), tag("is")}:
            cell.remove(child)
    if type(value) in {float, int}:
        cell.set("t", "n")
        etree.SubElement(cell, tag("v")).text = str(value)
    else:
        cell.set("t", "inlineStr")
        leaf = etree.SubElement(etree.SubElement(cell, tag("is")), tag("t"))
        leaf.set(XML_SPACE, "preserve")
        leaf.text = str(value)


def render_xlsx(data, sheet, first, rows, *, filename="template.xlsx"):
    safe_archive(data, allow_macros=trusted_macros(data, filename))
    target = BytesIO()
    try:
        with ZipFile(BytesIO(data)) as source, ZipFile(target, "w") as output:
            path = worksheet_path(source, sheet)
            tree = parse_xml(source.read(path))
            body = tree.find(tag("sheetData"))
            if body is None or tree.find(tag("sheetProtection")) is not None:
                raise Invalid("The selected worksheet cannot be edited safely.")
            row_index = {int(node.get("r")): node for node in body.findall(tag("row")) if node.get("r")}
            dimensions = tree.find(tag("dimension"))
            if dimensions is not None:
                left, top, right, bottom = range_boundaries(dimensions.get("ref"))
            merges = [range_boundaries(cell.get("ref")) for cell in tree.findall(f"{tag('mergeCells')}/{tag('mergeCell')}")]
            for index, values in enumerate(rows, first):
                if not values:
                    continue
                row = row_index.get(index)
                if row is None:
                    later = next((position for position in sorted(row_index) if position > index), None)
                    row = etree.Element(tag("row"), r=str(index))
                    if later is not None:
                        row_index[later].addprevious(row)
                    else:
                        body.append(row)
                    row_index[index] = row
                cell_index = {column_index_from_string(re.match(r"^[A-Z]+", cell.get("r"))[0]): cell
                              for cell in row.findall(tag("c")) if re.fullmatch(r"[A-Z]+[0-9]+", cell.get("r", ""))}
                for column, value in sorted(values.items()):
                    ref = f"{get_column_letter(column)}{index}"
                    existing = cell_index.get(column)
                    if any(x0 <= column <= x1 and y0 <= index <= y1 for x0, y0, x1, y1 in merges):
                        raise Invalid(f"Cell {ref} is merged. Select a listing area outside merged cells.")
                    if existing is not None:
                        if existing.find(tag("f")) is not None or existing.findtext(tag("v")) not in {None, ""} or (
                            "".join(existing.itertext()).strip()
                        ):
                            raise Invalid(f"Cell {ref} already has data or a formula. Choose a blank listing range.")
                    else:
                        existing = etree.Element(tag("c"), r=ref)
                        following = next((other for other in sorted(cell_index) if other > column), None)
                        if following is not None:
                            cell_index[following].addprevious(existing)
                        else:
                            row.insert(len(cell_index), existing)
                        cell_index[column] = existing
                    set_cell(existing, value)
                    if dimensions is not None:
                        left, top, right, bottom = min(left, column), min(top, index), max(right, column), max(bottom, index)
            if dimensions is not None:
                dimensions.set("ref", f"{get_column_letter(left)}{top}:{get_column_letter(right)}{bottom}")
            output.comment = source.comment
            for info in source.infolist():
                content = etree.tostring(tree, encoding="UTF-8", xml_declaration=True) if info.filename == path else source.read(info)
                output.writestr(info, content)
    except Invalid:
        raise
    except (KeyError, TypeError, ValueError, etree.LxmlError) as error:
        raise Invalid("The workbook could not be safely rendered.") from error
    return target.getvalue()


def render_delimited(data, filename, first, values):
    decoder = data.decode("utf-8-sig")
    delimiter = "\t" if filename.lower().endswith(".tsv") else ","
    source = list(csv.reader(StringIO(decoder, newline=""), delimiter=delimiter))
    for index, listing in enumerate(values, first - 1):
        while index >= len(source):
            source.append([])
        target = source[index]
        for column, value in listing.items():
            while len(target) < column:
                target.append("")
            if target[column - 1]:
                raise Invalid(f"Row {index + 1}, column {column} already has data. Choose a blank listing range.")
            if isinstance(value, str) and value.lstrip().startswith(("=", "+", "-", "@", "\t", "\r")):
                raise Invalid(f"Row {index + 1}, column {column} has a formula-like value. Correct it before export.")
            target[column - 1] = str(value)
    output = StringIO(newline="")
    line = "\r\n" if "\r\n" in decoder else "\n"
    csv.writer(output, delimiter=delimiter, lineterminator=line).writerows(source)
    return output.getvalue().encode("utf-8-sig" if data.startswith(b"\xef\xbb\xbf") else "utf-8")


def legacy_handoff(original, filename, settings, rows):
    if len(rows) > MAX_EXPORT_ROWS:
        raise Invalid("Reduce the legacy handoff to at most 500 product rows.")
    sheets, source_rows = leading_rows(original, filename, settings["sheet"], settings["header"], settings["first"])
    headers = header_values(source_rows[settings["header"] - 1])
    output = StringIO(newline="")
    writer = csv.writer(output, lineterminator="\r\n")
    writer.writerow(headers)
    for listing in rows:
        values = []
        for col in range(1, len(headers) + 1):
            value = listing.get(col, "")
            if isinstance(value, str) and value.lstrip().startswith(("=", "+", "-", "@", "\t", "\r")):
                raise Invalid("A listing value could be treated as a formula. Correct it before generating the legacy handoff.")
            values.append(value)
        writer.writerow(values)
    archive = BytesIO()
    with ZipFile(archive, "w", ZIP_DEFLATED) as package:
        package.writestr("original-template.xls", original)
        package.writestr("mapped-values.csv", output.getvalue().encode("utf-8-sig"))
        package.writestr("README.txt", (
            f"Vidyora AI legacy Excel handoff.\n"
            f"Copy mapped-values.csv data rows as values into {settings['sheet']} starting at row {settings['first']}.\n"
            "Keep the original workbook's dropdowns and validation rules. Verify the completed workbook in the seller panel.\n"
            "The CSV and ZIP are working files for manual transfer and are not seller-panel upload formats.\n"
        ))
    return archive.getvalue()
