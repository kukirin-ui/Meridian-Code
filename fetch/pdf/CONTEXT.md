# Pdf

NullCloud's PDF text extraction on the phone.

- Kind: service · state: built · after: -

## Files

`NcPdf` uses Android's own `PdfRenderer` and text-content API (Android 15 / API 35 or newer). It rejects a known input size above 100 MB, processes at most 120 pages and 400,000 characters, and reports unsupported Android versions, extraction errors and truncation explicitly.

Downloaded PDFs are bounded by `fetch/download` before extraction; shared-file imports use the same extraction limits.

- `src/android/java/com/meridian/nullcloud/NcPdf.java`
