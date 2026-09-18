export type ResumeContentHash = `sha256:${string}`;

export type ResumeExtractionResult =
  | {
      status: 'success';
      format: 'pdf';
      text: string;
      contentHash: ResumeContentHash;
      extractorVersion: 'resume-extraction-v1';
      pageCount: number;
      coverage: 'embedded_text_only';
    }
  | { status: 'unauthenticated' }
  | { status: 'profile_missing' }
  | { status: 'no_resume' }
  | { status: 'unsupported_format' }
  | { status: 'invalid_file'; reason: 'invalid_path' | 'empty_file' | 'malformed' }
  | { status: 'no_extractable_text' }
  | { status: 'too_large'; reason: 'bytes' | 'pages' | 'raw_text' | 'normalized_text' }
  | {
      status: 'extraction_failed';
      reason:
        | 'authentication_unavailable'
        | 'profile_unavailable'
        | 'download_unavailable'
        | 'parser_not_implemented'
        | 'password_protected'
        | 'timeout'
        | 'resource_limit'
        | 'parser_failed';
    };

export type ResumeExtractionFailure = Exclude<ResumeExtractionResult, { status: 'success' }>;