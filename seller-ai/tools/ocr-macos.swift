import Foundation
import PDFKit
import Vision

struct OCRFailure: Error {}
let selected = CommandLine.arguments.dropFirst().compactMap(Int.init)

do {
    let data = FileHandle.standardInput.readDataToEndOfFile()
    guard selected.count > 0, selected.count <= 8, data.count <= 16_777_216,
          let source = PDFDocument(data: data), !source.isLocked, source.pageCount <= 35 else {
        throw OCRFailure()
    }

    var output: [String: String] = [:]
    for number in selected {
        guard number > 0, let page = source.page(at: number - 1) else { throw OCRFailure() }
        let size = page.bounds(for: .cropBox).size
        guard size.width.isFinite, size.height.isFinite, size.width > 0, size.height > 0 else {
            throw OCRFailure()
        }
        let scale = min(3, 1900 / max(size.width, size.height))
        let thumbnail = page.thumbnail(of: CGSize(width: max(1, size.width * scale), height: max(1, size.height * scale)), for: .cropBox)
        var rect = CGRect(origin: .zero, size: thumbnail.size)
        guard let image = thumbnail.cgImage(forProposedRect: &rect, context: nil, hints: nil) else { throw OCRFailure() }

        let recognition = VNRecognizeTextRequest()
        recognition.recognitionLevel = .fast
        recognition.usesCPUOnly = true
        recognition.usesLanguageCorrection = false
        try VNImageRequestHandler(cgImage: image).perform([recognition])
        let lines = (recognition.results ?? []).compactMap { $0.topCandidates(1).first?.string }
        output[String(number)] = String(lines.joined(separator: "\n").prefix(5000))
    }
    FileHandle.standardOutput.write(try JSONSerialization.data(withJSONObject: output))
} catch {
    let errorType = error as NSError
    FileHandle.standardError.write(Data("PDF OCR failed (\(errorType.domain) \(errorType.code)).\n".utf8))
    exit(1)
}
