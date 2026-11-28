import { MAX_DOCUMENT_SIZE_BYTES } from '@/integrations/supabase/client';
import { AppError } from '@/utils/errors';

export type SupportedDocumentFormat = 'txt' | 'md' | 'pdf' | 'docx';

export interface ValidatedDocumentFile {
  format: SupportedDocumentFormat;
  canonicalMimeType:
    | 'text/plain'
    | 'text/markdown'
    | 'application/pdf'
    | 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  extension: string;
}

export interface ExtractedTextSegment {
  text: string;
  page?: number;
  section?: string;
}

export interface ExtractedChunkPayload {
  chunkIndex: number;
  content: string;
  tokenCount: number;
  metadata: Record<string, string | number | boolean | null>;
}

export interface FileExtractionResult {
  format: SupportedDocumentFormat;
  extractor: string;
  pageCount: number | null;
  totalCharacters: number;
  chunks: ExtractedChunkPayload[];
}

const EXTENSION_MAP: Record<string, ValidatedDocumentFile> = {
  '.txt': { format: 'txt', canonicalMimeType: 'text/plain', extension: '.txt' },
  '.md': { format: 'md', canonicalMimeType: 'text/markdown', extension: '.md' },
  '.markdown': { format: 'md', canonicalMimeType: 'text/markdown', extension: '.md' },
  '.pdf': { format: 'pdf', canonicalMimeType: 'application/pdf', extension: '.pdf' },
  '.docx': {
    format: 'docx',
    canonicalMimeType:
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    extension: '.docx',
  },
};

const MIME_MAP: Record<string, ValidatedDocumentFile> = {
  'text/plain': EXTENSION_MAP['.txt']!,
  'text/markdown': EXTENSION_MAP['.md']!,
  'text/x-markdown': EXTENSION_MAP['.md']!,
  'application/pdf': EXTENSION_MAP['.pdf']!,
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': EXTENSION_MAP['.docx']!,
};

export function validateDocumentFile(file: File): ValidatedDocumentFile {
  if (!file || file.size <= 0) {
    throw new AppError('VALIDATION_ERROR', 'El archivo seleccionado está vacío.');
  }

  if (file.size > MAX_DOCUMENT_SIZE_BYTES) {
    throw new AppError(
      'VALIDATION_ERROR',
      'El archivo supera el límite máximo permitido de 50 MB.',
    );
  }

  const lowerName = file.name.toLowerCase();
  const dotIndex = lowerName.lastIndexOf('.');
  const ext = dotIndex >= 0 ? lowerName.slice(dotIndex) : '';

  const byExt = EXTENSION_MAP[ext];
  const byMime = file.type ? MIME_MAP[file.type.toLowerCase()] : undefined;
  const resolved = byExt ?? byMime;

  if (!resolved) {
    throw new AppError(
      'VALIDATION_ERROR',
      `Formato no soportado (${ext || file.type || 'desconocido'}). Solo se admiten formatos con procesador verificado: PDF, DOCX, TXT y MD.`,
    );
  }

  return resolved;
}

export async function computeFileSha256(arrayBuffer: ArrayBuffer): Promise<string | null> {
  try {
    if (typeof crypto === 'undefined' || !crypto.subtle) {
      return null;
    }
    const digest = await crypto.subtle.digest('SHA-256', arrayBuffer);
    return Array.from(new Uint8Array(digest))
      .map((byte) => byte.toString(16).padStart(2, '0'))
      .join('');
  } catch {
    return null;
  }
}

export function estimateTokenCount(text: string): number {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.ceil(words * 1.3));
}

/**
 * Splits plain or Markdown text into logical heading-aware segments so chunks
 * retain section metadata traceable back to the source document.
 */
export function splitMarkdownSegments(rawText: string): ExtractedTextSegment[] {
  const normalized = rawText.replace(/\r\n/g, '\n').trim();
  if (!normalized) return [];

  const lines = normalized.split('\n');
  const segments: ExtractedTextSegment[] = [];
  let currentSection: string | undefined;
  let buffer: string[] = [];

  const flush = () => {
    const content = buffer.join('\n').trim();
    if (content) {
      segments.push({ text: content, section: currentSection });
    }
    buffer = [];
  };

  for (const line of lines) {
    const headingMatch = /^#{1,3}\s+(.+)$/.exec(line.trim());
    if (headingMatch) {
      flush();
      currentSection = headingMatch[1]?.trim().slice(0, 140);
      buffer.push(line);
    } else {
      buffer.push(line);
    }
  }
  flush();

  return segments;
}

/**
 * Paragraph/sentence-aware overlapping chunker that strictly preserves
 * document-level metadata (`page`, `section`, `file_name`, `extractor`).
 */
export function chunkExtractedSegments(
  segments: ExtractedTextSegment[],
  options: {
    fileName: string;
    extractor: string;
    maxChars?: number;
    overlapChars?: number;
  },
): ExtractedChunkPayload[] {
  const maxChars = options.maxChars ?? 900;
  const overlapChars = options.overlapChars ?? 120;
  const chunks: ExtractedChunkPayload[] = [];
  let chunkIndex = 0;

  for (const segment of segments) {
    const cleaned = segment.text
      .replace(/\r\n/g, '\n')
      .replace(/[ \t]+\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();

    if (!cleaned) continue;

    let cursor = 0;
    while (cursor < cleaned.length) {
      let end = Math.min(cursor + maxChars, cleaned.length);
      if (end < cleaned.length) {
        const minSplit = cursor + Math.floor(maxChars * 0.45);
        const paraSplit = cleaned.lastIndexOf('\n\n', end);
        const sentenceSplit = cleaned.lastIndexOf('. ', end);
        const spaceSplit = cleaned.lastIndexOf(' ', end);

        if (paraSplit >= minSplit) {
          end = paraSplit + 2;
        } else if (sentenceSplit >= minSplit) {
          end = sentenceSplit + 2;
        } else if (spaceSplit >= minSplit) {
          end = spaceSplit + 1;
        }
      }

      const content = cleaned.slice(cursor, end).trim();
      if (content) {
        chunks.push({
          chunkIndex,
          content,
          tokenCount: estimateTokenCount(content),
          metadata: {
            file_name: options.fileName,
            extractor: options.extractor,
            page: segment.page ?? null,
            section: segment.section ?? null,
          },
        });
        chunkIndex += 1;
      }

      if (end >= cleaned.length) break;
      cursor = Math.max(end - overlapChars, cursor + 1);
    }
  }

  return chunks;
}

async function extractPdfSegments(
  arrayBuffer: ArrayBuffer,
): Promise<{ segments: ExtractedTextSegment[]; pageCount: number }> {
  const [pdfjsLib, workerUrlModule] = await Promise.all([
    import('pdfjs-dist'),
    import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
  ]);

  pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrlModule.default;

  const loadingTask = pdfjsLib.getDocument({
    data: new Uint8Array(arrayBuffer),
  });
  const pdf = await loadingTask.promise;

  const segments: ExtractedTextSegment[] = [];
  for (let pageNum = 1; pageNum <= pdf.numPages; pageNum += 1) {
    const page = await pdf.getPage(pageNum);
    const textContent = await page.getTextContent();
    const parts: string[] = [];

    for (const item of textContent.items) {
      if ('str' in item && typeof item.str === 'string') {
        parts.push(item.str);
        if ('hasEOL' in item && item.hasEOL) {
          parts.push('\n');
        } else {
          parts.push(' ');
        }
      }
    }

    const pageText = parts.join('').replace(/[ \t]{2,}/g, ' ').trim();
    if (pageText) {
      segments.push({ text: pageText, page: pageNum });
    }
  }

  await pdf.destroy();
  return { segments, pageCount: pdf.numPages };
}

async function extractDocxSegments(arrayBuffer: ArrayBuffer): Promise<ExtractedTextSegment[]> {
  const mammothModule = await import('mammoth/mammoth.browser');
  const mammoth = mammothModule.default;
  const result = await mammoth.extractRawText({ arrayBuffer });
  const text = result.value.trim();
  return text ? [{ text }] : [];
}

export async function readArrayBufferFromFile(file: File): Promise<ArrayBuffer> {
  if (typeof file.arrayBuffer === 'function') {
    return file.arrayBuffer();
  }
  return new Promise<ArrayBuffer>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (reader.result instanceof ArrayBuffer) {
        resolve(reader.result);
      } else {
        reject(new AppError('UNEXPECTED_ERROR', 'No fue posible leer el contenido binario del archivo.'));
      }
    };
    reader.onerror = () =>
      reject(new AppError('UNEXPECTED_ERROR', 'Error al leer el archivo seleccionado.'));
    reader.readAsArrayBuffer(file);
  });
}

async function readTextFromFile(file: File): Promise<string> {
  if (typeof file.text === 'function') {
    return file.text();
  }
  if (typeof file.arrayBuffer === 'function') {
    const buffer = await file.arrayBuffer();
    return new TextDecoder('utf-8').decode(buffer);
  }
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      resolve(typeof reader.result === 'string' ? reader.result : '');
    };
    reader.onerror = () =>
      reject(new AppError('UNEXPECTED_ERROR', 'Error al leer el texto del archivo seleccionado.'));
    reader.readAsText(file, 'utf-8');
  });
}

/**
 * Runs a real format-verified text extractor and returns traceable chunks.
 * Never fabricates content: throws a descriptive AppError if no text can be extracted.
 */
export async function extractAndChunkFile(file: File): Promise<FileExtractionResult> {
  const validated = validateDocumentFile(file);

  let segments: ExtractedTextSegment[] = [];
  let extractor = '';
  let pageCount: number | null = null;

  if (validated.format === 'txt') {
    const text = (await readTextFromFile(file)).trim();
    extractor = 'utf8_plain_text';
    segments = text ? [{ text }] : [];
  } else if (validated.format === 'md') {
    const text = await readTextFromFile(file);
    extractor = 'utf8_markdown_sections';
    segments = splitMarkdownSegments(text);
  } else if (validated.format === 'pdf') {
    const buffer = await readArrayBufferFromFile(file);
    extractor = 'pdfjs-dist';
    const pdfRes = await extractPdfSegments(buffer);
    segments = pdfRes.segments;
    pageCount = pdfRes.pageCount;
  } else if (validated.format === 'docx') {
    const buffer = await readArrayBufferFromFile(file);
    extractor = 'mammoth';
    segments = await extractDocxSegments(buffer);
  }

  const chunks = chunkExtractedSegments(segments, {
    fileName: file.name,
    extractor,
  });

  if (chunks.length === 0) {
    const detail =
      validated.format === 'pdf'
        ? 'El PDF no contiene texto seleccionable (puede tratarse de un documento escaneado sin OCR).'
        : 'El archivo no contiene texto legible para indexar en la memoria empresarial.';
    throw new AppError('VALIDATION_ERROR', detail);
  }

  const totalCharacters = chunks.reduce((acc, item) => acc + item.content.length, 0);

  return {
    format: validated.format,
    extractor,
    pageCount,
    totalCharacters,
    chunks,
  };
}
