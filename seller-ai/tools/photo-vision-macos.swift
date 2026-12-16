import Foundation
import Vision

let data = FileHandle.standardInput.readDataToEndOfFile()
guard !data.isEmpty && data.count <= 5 * 1024 * 1024 else { exit(1) }
do {
    let request = VNClassifyImageRequest()
    try VNImageRequestHandler(data: data, options: [:]).perform([request])
    let labels: [[String: Any]] = (request.results ?? []).prefix(12).map {
        ["label": $0.identifier, "score": $0.confidence]
    }
    FileHandle.standardOutput.write(try JSONSerialization.data(withJSONObject: labels))
} catch {
    FileHandle.standardError.write(Data("Local image classification failed.\n".utf8))
    exit(1)
}
