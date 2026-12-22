import type { Img } from './image.js';

export interface OcrWord {
  text: string;
  bbox: { x0: number; y0: number; x1: number; y1: number };
}

export interface OcrLine {
  text: string;
  words: OcrWord[];
  /** In the recognised image's pixels. */
  bbox: { x0: number; y0: number; x1: number; y1: number };
}

/**
 * Text recognition, injected so the reader itself stays plain code: Tesseract in the app and in
 * tests. `mode` is Tesseract's page segmentation: 'block' (6), 'line' (7), 'char' (10), 'sparse' (11).
 */
export interface Ocr {
  read(im: Img, opts: { mode: 'block' | 'line' | 'word' | 'char' | 'sparse'; chars?: string }): Promise<{ text: string; lines: OcrLine[] }>;
}

export const PSM = { block: '6', line: '7', word: '8', char: '10', sparse: '11' } as const;
