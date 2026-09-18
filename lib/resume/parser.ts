import 'server-only';

export type ResumeByteKind = 'pdf_candidate' | 'unsupported' | 'malformed';

export function classifyResumeBytes(bytes: Uint8Array): ResumeByteKind {
  const startsWith = (signature: number[]) =>
    bytes.length >= signature.length && signature.every((value, index) => bytes[index] === value);
  if (startsWith([0x25, 0x50, 0x44, 0x46, 0x2d])) return 'pdf_candidate';
  // Local entry, empty archive, and spanning ZIP signatures. Never inflate ZIP input.
  if ([[0x50, 0x4b, 0x03, 0x04], [0x50, 0x4b, 0x05, 0x06], [0x50, 0x4b, 0x07, 0x08]]
    .some(startsWith)) return 'unsupported';
  if (startsWith([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])) return 'unsupported';
  return 'malformed';
}

export type PDFParserResult =
  | { status: 'success'; text: string; pageCount: number }
  | { status: 'not_implemented' }
  | { status: 'invalid_file' }
  | { status: 'too_large'; reason: 'pages' | 'raw_text' }
  | { status: 'failure'; reason: 'password_protected' | 'timeout' | 'resource_limit' | 'parser_failed' };

// Input has passed byte-size and signature checks only, NOT full PDF validation.
// Checkpoint 2B must validate the document and enforce limits inside an isolated,
// terminable parser. A Promise timeout alone cannot stop CPU-bound parsing.
export async function parsePDF(bytes: Uint8Array): Promise<PDFParserResult> {
  if (classifyResumeBytes(bytes) !== 'pdf_candidate') return { status: 'invalid_file' };
  return { status: 'not_implemented' };
}