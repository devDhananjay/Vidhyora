import java.io.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.security.MessageDigest;
import java.util.*;

import org.apache.poi.hssf.usermodel.*;
import org.apache.poi.poifs.filesystem.*;
import org.apache.poi.ss.usermodel.*;
import org.apache.poi.ss.util.CellRangeAddress;
import org.apache.poi.ss.util.AreaReference;
import org.apache.poi.ss.SpreadsheetVersion;

public final class LegacyWorkbook {
    private record Edit(int row, int column, Object value) {}
    private record CellState(CellType type, Object value, short style) {}
    private record SheetState(short visibility, List<String> merges, List<Integer> columns,
                              Map<Integer, List<Object>> rows, Map<Long, CellState> cells) {}
    private record State(List<String> names, Map<String, SheetState> sheets, int styles) {}
    private record Record(int code, byte[] data) {}
    private static final Base64.Decoder B64 = Base64.getDecoder();
    private static final int WORKBOOK = 0x0005;
    private static final int WORKSHEET = 0x0010;

    private static void fail(String message) {
        throw new IllegalArgumentException(message);
    }

    private static String workbookEntry(DirectoryNode root) {
        for (String name : List.of("Workbook", "Book")) {
            if (root.hasEntry(name)) return name;
        }
        fail("A BIFF8 Workbook stream is required.");
        return "";
    }

    private static void assertSafe(DirectoryEntry dir, boolean trustedVba) {
        for (Entry entry : dir) {
            String name = entry.getName().toLowerCase(Locale.ROOT);
            if (name.contains("signature") || name.equals("objectpool") || name.startsWith("mbd")
                    || (!trustedVba && (name.contains("vba") || name.equals("macros")))) {
                fail("Signed, embedded-object or active-content XLS workbooks cannot be generated.");
            }
            if (entry.isDirectoryEntry()) assertSafe((DirectoryEntry) entry, trustedVba);
        }
    }

    private static byte[] readStream(POIFSFileSystem fs, String name) throws IOException {
        try (var stream = fs.createDocumentInputStream(name)) {
            return stream.readAllBytes();
        }
    }

    private static int u16(byte[] bytes, int offset) {
        return (bytes[offset] & 255) | ((bytes[offset + 1] & 255) << 8);
    }

    private static List<Record> biff(byte[] stream) {
        var records = new ArrayList<Record>();
        for (int pos = 0; pos + 4 <= stream.length; ) {
            int code = u16(stream, pos), length = u16(stream, pos + 2);
            if (code == 0 && length == 0) break;
            if (length > 8224 || pos + 4 + length > stream.length) fail("Malformed BIFF8 record.");
            records.add(new Record(code, Arrays.copyOfRange(stream, pos + 4, pos + 4 + length)));
            pos += 4 + length;
        }
        return records;
    }

    private static final Set<Integer> GUARDED_WORKSHEET = Set.of(
        0x0012, 0x007d, 0x00e5, 0x01b0, 0x01b1, 0x01b2, 0x01b8, 0x01be, 0x0879, 0x087a, 0x087b
    );
    private static final Set<Integer> GUARDED_GLOBALS = Set.of(
        0x0018, 0x0031, 0x00e0, 0x0293, 0x041e, 0x0892, 0x087d
    );

    private static List<String> guardedBiff(byte[] workbook) throws Exception {
        var result = new ArrayList<String>();
        int group = -1, kind = 0;
        for (Record record : biff(workbook)) {
            if (record.code == 0x0809) {
                if (record.data.length < 4 || u16(record.data, 0) != 0x0600) fail("Only BIFF8 XLS templates are supported.");
                kind = u16(record.data, 2);
                if (kind != WORKBOOK && kind != WORKSHEET) fail("Embedded or macro sheet types are unsupported for native export.");
                group++;
            }
            if (record.code == 0x002f) fail("Unlock the XLS workbook before export.");
            if ((kind == WORKBOOK && GUARDED_GLOBALS.contains(record.code))
                    || (kind == WORKSHEET && GUARDED_WORKSHEET.contains(record.code))) {
                result.add(group + ":" + Integer.toHexString(record.code) + ":" +
                        HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(record.data)));
            }
        }
        return result;
    }

    private static long coordinate(int row, int column) {
        return ((long) row << 8) | column;
    }

    private static List<Edit> readEdits(Path path) throws IOException {
        var edits = new ArrayList<Edit>();
        var seen = new HashSet<Long>();
        for (String line : Files.readAllLines(path, StandardCharsets.US_ASCII)) {
            String[] fields = line.split("\t", 4);
            if (fields.length != 4) fail("Malformed native export row.");
            int row = Integer.parseInt(fields[0]), col = Integer.parseInt(fields[1]);
            if (row < 0 || row > 65535 || col < 0 || col > 255 || !seen.add(coordinate(row, col))) {
                fail("A cell in this export is outside the BIFF8 range or mapped more than once.");
            }
            Object value = switch (fields[2]) {
                case "n" -> Double.parseDouble(fields[3]);
                case "s" -> new String(B64.decode(fields[3]), StandardCharsets.UTF_8);
                default -> throw new IllegalArgumentException("Unsupported XLS cell type.");
            };
            if (value instanceof Double number && !Double.isFinite(number)) fail("XLS cannot store a non-finite number.");
            edits.add(new Edit(row, col, value));
        }
        if (edits.isEmpty() || edits.size() > 25000) fail("Generate one to 25,000 XLS cells per native export.");
        return edits;
    }

    private static CellState cellState(Cell cell) {
        var type = cell.getCellType();
        Object token = switch (type) {
            case STRING -> cell.getStringCellValue();
            case NUMERIC -> cell.getNumericCellValue();
            case BOOLEAN -> cell.getBooleanCellValue();
            case FORMULA -> cell.getCellFormula();
            case ERROR -> cell.getErrorCellValue();
            default -> "";
        };
        return new CellState(type, token, cell.getCellStyle().getIndex());
    }

    private static State snapshot(HSSFWorkbook book) {
        var names = new ArrayList<String>();
        for (Name name : book.getAllNames()) {
            names.add(name.getSheetIndex() + "\t" + name.getNameName() + "\t" + (name.isFunctionName() ? "" : name.getRefersToFormula()) + "\t" + name.isFunctionName());
        }
        var sheets = new LinkedHashMap<String, SheetState>();
        for (Sheet sheet : book) {
            var merges = sheet.getMergedRegions().stream().map(CellRangeAddress::formatAsString).toList();
            var columns = new ArrayList<Integer>(768);
            for (int col = 0; col < 256; col++) {
                columns.add(sheet.getColumnWidth(col));
                columns.add(sheet.isColumnHidden(col) ? 1 : 0);
                var style = sheet.getColumnStyle(col);
                columns.add(style == null ? -1 : (int) style.getIndex());
            }
            var rows = new LinkedHashMap<Integer, List<Object>>();
            var cells = new LinkedHashMap<Long, CellState>();
            for (Row row : sheet) {
                var style = row.getRowStyle();
                rows.put(row.getRowNum(), List.of(row.getHeight(), row.getZeroHeight(), style == null ? -1 : (int) style.getIndex()));
                for (Cell cell : row) cells.put(coordinate(row.getRowNum(), cell.getColumnIndex()), cellState(cell));
            }
            var visibility = (short) book.getSheetVisibility(book.getSheetIndex(sheet)).ordinal();
            sheets.put(sheet.getSheetName(), new SheetState(visibility, merges, columns, rows, cells));
        }
        return new State(names, sheets, book.getNumCellStyles());
    }

    private record AllowedList(List<CellRangeAddress> cells, Set<String> values) {}

    private static Set<String> dropdown(HSSFWorkbook workbook, HSSFSheet sheet, DataValidationConstraint rule) {
        String[] explicit = rule.getExplicitListValues();
        var result = new HashSet<String>();
        if (explicit != null) {
            for (String value : explicit) result.add(value.toUpperCase(Locale.ROOT));
            return result;
        }
        String formula = rule.getFormula1();
        if (formula == null || formula.isBlank()) return result;
        if (formula.charAt(0) == '=') formula = formula.substring(1);
        if (formula.matches("[A-Za-z_][A-Za-z0-9_.]*")) {
            Name name = workbook.getName(formula);
            if (name != null && !name.isFunctionName() && name.getRefersToFormula() != null) formula = name.getRefersToFormula();
        }
        // Only parse a static, internal A1 range. Do not evaluate Excel formulas during export.
        if (!formula.matches("(?:(?:'[^\\[\\]]+'|[A-Za-z0-9_. ]+)!)?\\$?[A-Za-z]{1,3}\\$?[0-9]+(?::\\$?[A-Za-z]{1,3}\\$?[0-9]+)?")) return result;
        var range = new AreaReference(formula, SpreadsheetVersion.EXCEL97);
        var start = range.getFirstCell();
        var end = range.getLastCell();
        var lookup = start.getSheetName() == null ? sheet : workbook.getSheet(start.getSheetName());
        if (lookup == null || (long)(end.getRow() - start.getRow() + 1) * (end.getCol() - start.getCol() + 1) > 2500) return result;
        for (int row = start.getRow(); row <= end.getRow(); row++) {
            var valueRow = lookup.getRow(row);
            if (valueRow == null) continue;
            for (int col = start.getCol(); col <= end.getCol(); col++) {
                var entry = valueRow.getCell(col);
                if (entry == null || entry.getCellType() == CellType.BLANK) continue;
                if (entry.getCellType() == CellType.STRING) result.add(entry.getStringCellValue().toUpperCase(Locale.ROOT));
                else if (entry.getCellType() == CellType.NUMERIC) result.add(numberLabel(entry.getNumericCellValue()));
                else return Set.of();
            }
        }
        return result;
    }

    private static String numberLabel(double value) {
        return java.math.BigDecimal.valueOf(value).stripTrailingZeros().toPlainString();
    }

    private static State writeCells(HSSFWorkbook book, String tab, List<Edit> edits, int first) {
        HSSFSheet sheet = book.getSheet(tab);
        if (sheet == null || book.getSheetVisibility(book.getSheetIndex(sheet)) != SheetVisibility.VISIBLE) {
            fail("Choose the visible seller listing tab.");
        }
        var mergeRegions = sheet.getMergedRegions();
        var validationLists = new ArrayList<AllowedList>();
        for (HSSFDataValidation validation : sheet.getDataValidations()) {
            var rule = validation.getValidationConstraint();
            if (rule.getValidationType() == DataValidationConstraint.ValidationType.LIST) {
                Set<String> allowed = dropdown(book, sheet, rule);
                if (!allowed.isEmpty()) validationLists.add(new AllowedList(Arrays.asList(validation.getRegions().getCellRangeAddresses()), allowed));
            }
        }
        for (Edit edit : edits) {
            if (edit.row < first) fail("An XLS edit would overwrite a header.");
            for (CellRangeAddress range : mergeRegions) {
                if (range.isInRange(edit.row, edit.column)) fail("A mapped XLS cell is merged.");
            }
            var row = sheet.getRow(edit.row);
            if (row == null) row = sheet.createRow(edit.row);
            var cell = row.getCell(edit.column);
            if (cell == null) {
                cell = row.createCell(edit.column);
                var firstRow = sheet.getRow(first);
                var model = firstRow == null ? null : firstRow.getCell(edit.column);
                if (model != null && model != cell) cell.setCellStyle(model.getCellStyle());
                else if (sheet.getColumnStyle(edit.column) != null) cell.setCellStyle(sheet.getColumnStyle(edit.column));
            }
            if (sheet.getProtect() && cell.getCellStyle().getLocked()) {
                fail("Cell " + cell.getAddress().formatAsString() + " is locked by worksheet protection.");
            }
            if (cell.getCellType() != CellType.BLANK
                    && !(cell.getCellType() == CellType.STRING && cell.getStringCellValue().isEmpty())) {
                fail("Cell " + cell.getAddress().formatAsString() + " already contains a value or formula.");
            }
            String entered = edit.value instanceof Double value ? numberLabel(value) : ((String) edit.value).toUpperCase(Locale.ROOT);
            if (validationLists.stream().anyMatch(list -> list.cells.stream().anyMatch(range -> range.isInRange(edit.row, edit.column))
                    && !list.values.contains(entered))) {
                fail("Cell " + cell.getAddress().formatAsString() + " does not match its XLS dropdown options.");
            }
            if (edit.value instanceof Double value) cell.setCellValue(value);
            else cell.setCellValue((String) edit.value);
        }
        return snapshot(book);
    }

    private static void verifySnapshots(State expected, State actual) {
        if (!expected.names.equals(actual.names) || expected.styles != actual.styles ||
                !new ArrayList<>(expected.sheets.keySet()).equals(new ArrayList<>(actual.sheets.keySet()))) {
            fail("The XLS renderer could not preserve workbook names, sheet order or styles.");
        }
        for (String name : expected.sheets.keySet()) {
            var want = expected.sheets.get(name);
            var got = actual.sheets.get(name);
            if (want.visibility != got.visibility || !want.merges.equals(got.merges) || !want.columns.equals(got.columns)
                    || !want.rows.equals(got.rows) || !want.cells.equals(got.cells)) {
                fail("The XLS renderer could not preserve worksheet structure or values on " + name + ".");
            }
        }
    }

    public static void main(String[] args) {
        try {
            if (args.length != 6) fail("Invalid native export arguments.");
            Path source = Path.of(args[0]), editsPath = Path.of(args[1]), output = Path.of(args[2]);
            String sheet = args[3];
            int first = Integer.parseInt(args[4]);
            byte[] original = Files.readAllBytes(source);
            try (var originalFs = new POIFSFileSystem(new ByteArrayInputStream(original));
                 var inputBook = new HSSFWorkbook(new ByteArrayInputStream(original))) {
                String stream = workbookEntry(originalFs.getRoot());
                assertSafe(originalFs.getRoot(), args[5].equals("trusted"));
                var protectedRecords = guardedBiff(readStream(originalFs, stream));
                State desired = writeCells(inputBook, sheet, readEdits(editsPath), first);
                var generated = new ByteArrayOutputStream();
                inputBook.write(generated);
                try (var rendered = new POIFSFileSystem(new ByteArrayInputStream(generated.toByteArray()));
                     var outputBook = new HSSFWorkbook(new ByteArrayInputStream(generated.toByteArray()))) {
                    verifySnapshots(desired, snapshot(outputBook));
                    byte[] workbook = readStream(rendered, workbookEntry(rendered.getRoot()));
                    var renderedRecords = guardedBiff(workbook);
                    if (!protectedRecords.equals(renderedRecords)) {
                        fail("The XLS renderer could not preserve protected validation, formatting or name records.");
                    }
                    originalFs.getRoot().createOrUpdateDocument(stream, new ByteArrayInputStream(workbook));
                    try (var out = Files.newOutputStream(output, StandardOpenOption.CREATE_NEW)) {
                        originalFs.writeFilesystem(out);
                    }
                }
            }
        } catch (IllegalArgumentException error) {
            System.err.println(error.getMessage());
            System.exit(2);
        } catch (Exception error) {
            if (Boolean.getBoolean("vidyora.xls.debug")) error.printStackTrace(System.err);
            System.err.println("Native BIFF8 rendering could not safely read or preserve this workbook.");
            System.exit(3);
        }
    }
}
