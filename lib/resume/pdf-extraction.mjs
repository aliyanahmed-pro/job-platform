// PDF.js is imported only by the private parser child. No application imports.
import { getDocument, InvalidPDFException, PasswordException, PasswordResponses } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { MAX_PDF_PAGES, MAX_RAW_TEXT_CHARACTERS } from './parser-protocol.mjs';

// 6.3.289's BinaryDataFactory fetch interface receives { kind, filename }.
// Embedded text needs no external assets in our supported path. Deny all asset
// requests, including document-selected CMaps; never construct a path or URL.
class NoExternalDataFactory {
  fetch = async () => { throw new Error('External assets disabled'); };
}

export async function extractPDFText(bytes) {
  // Reject incomplete snapshots instead of accepting PDF.js cross-reference repair.
  // PDF whitespace and NUL padding may follow the final EOF marker.
  let end = bytes.length;
  while (end && [0, 9, 10, 12, 13, 32].includes(bytes[end - 1])) end--;
  if (end < 5 || ![37, 37, 69, 79, 70].every((byte, i) => bytes[end - 5 + i] === byte)) {
    return { status: 'invalid_file' };
  }
  let task;
  try {
    task = getDocument({
      data: bytes,
      stopAtErrors: true,
      verbosity: 0,
      disableFontFace: true,
      useSystemFonts: false,
      useWorkerFetch: false,
      useWasm: false,
      enableXfa: false,
      enableHWA: false,
      enableWebGPU: false,
      isOffscreenCanvasSupported: false,
      isImageDecoderSupported: false,
      disableRange: true,
      disableStream: true,
      disableAutoFetch: true,
      BinaryDataFactory: NoExternalDataFactory,
    });
    const document = await task.promise;
    const pageCount = document.numPages;
    if (!Number.isInteger(pageCount) || pageCount < 1) return { status: 'invalid_file' };
    if (pageCount > MAX_PDF_PAGES) return { status: 'too_large', reason: 'pages' };
    const parts = [];
    let length = 0;
    const append = value => {
      if (value.length > MAX_RAW_TEXT_CHARACTERS - length) return false;
      length += value.length;
      if (value) parts.push(value);
      return true;
    };
    for (let number = 1; number <= pageCount; number++) {
      if (number > 1 && !append('\n\n')) return { status: 'too_large', reason: 'raw_text' };
      const page = await document.getPage(number);
      let reader;
      let finished = false;
      try {
        reader = page.streamTextContent({ disableNormalization: true, includeMarkedContent: false }).getReader();
        while (true) {
          const { value, done } = await reader.read();
          if (done) { finished = true; break; }
          for (const item of value.items) {
            if (typeof item.str !== 'string') throw new Error('Invalid text item');
            if (!append(item.str) || (item.hasEOL && !append('\n'))) {
              return { status: 'too_large', reason: 'raw_text' };
            }
          }
        }
      } finally {
        try {
          if (reader && !finished) await reader.cancel(new Error('Text extraction stopped'));
        } finally {
          reader?.releaseLock();
          page.cleanup();
        }
      }
    }
    return { status: 'success', text: parts.join(''), pageCount };
  } catch (error) {
    if (error instanceof PasswordException && error.code === PasswordResponses.NEED_PASSWORD) {
      return { status: 'failure', reason: 'password_protected' };
    }
    if (error instanceof InvalidPDFException) return { status: 'invalid_file' };
    return { status: 'failure', reason: 'parser_failed' };
  } finally {
    // Loading-task destruction also destroys its document transport and fake worker.
    // Failure here propagates to the child's sanitized failure handler.
    await task?.destroy();
  }
}
