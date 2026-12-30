import { estimateWidth } from './character-widths';
import { boxAround, transformPoint, type Box, type Matrix } from './geometry';
import { tidyText, type TextRun } from './page-text';

/** The parts of a PDF.js annotation used here. */
interface Annotation {
  subtype?: string;
  rect?: [number, number, number, number];
  hidden?: boolean;
  fieldType?: string;
  fieldValue?: string | string[] | null;
  checkBox?: boolean;
  radioButton?: boolean;
  exportValue?: string;
  buttonValue?: string;
  /** Lines as laid out by the application that filled the field in. */
  textContent?: string[];
  defaultAppearanceData?: { fontSize?: number };
}

const CHECKED = '[X]';
const UNCHECKED = '[ ]';
const TEXT_INSET = 2;
const LARGEST_AUTOMATIC_SIZE = 12;

/**
 * Text typed into form fields and text boxes. It is stored beside the page, not
 * on it, so a filled-in application would otherwise read as a blank form.
 */
export function readFields(annotations: Annotation[], viewportTransform: Matrix): TextRun[] {
  return annotations.flatMap((annotation) => {
    if (annotation.hidden || !annotation.rect) return [];
    const [left, bottom, right, top] = annotation.rect;
    const box = boxAround([transformPoint(viewportTransform, left, bottom), transformPoint(viewportTransform, right, top)]);
    if (annotation.checkBox || annotation.radioButton) return [checkMark(annotation, box)];
    return typedLines(annotation, box);
  });
}

function checkMark(annotation: Annotation, box: Box): TextRun {
  const ownValue = annotation.checkBox ? annotation.exportValue : annotation.buttonValue;
  const checked = annotation.fieldValue === ownValue && annotation.fieldValue !== 'Off';
  return { text: checked ? CHECKED : UNCHECKED, x0: box.x0, x1: box.x1, top: box.y0, bottom: box.y1, size: box.y1 - box.y0 };
}

function typedLines(annotation: Annotation, box: Box): TextRun[] {
  const isTyped = annotation.subtype === 'FreeText' || annotation.fieldType === 'Tx' || annotation.fieldType === 'Ch';
  if (!isTyped) return [];
  const value = Array.isArray(annotation.fieldValue) ? annotation.fieldValue.join(', ') : (annotation.fieldValue ?? '');
  const lines = (annotation.textContent ?? value.split(/\r\n?|\n/)).map(tidyText);
  if (!lines.some(Boolean)) return [];

  const pitch = (box.y1 - box.y0) / lines.length;
  const size = Math.min(annotation.defaultAppearanceData?.fontSize || LARGEST_AUTOMATIC_SIZE, pitch * 0.8);
  return lines.flatMap((text, index) => {
    if (!text) return [];
    const center = box.y0 + pitch * (index + 0.5);
    const x0 = box.x0 + TEXT_INSET;
    return [{ text, x0, x1: Math.min(x0 + estimateWidth(text) * size, box.x1), top: center - size * 0.55, bottom: center + size * 0.55, size }];
  });
}
