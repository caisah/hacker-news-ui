import { isElement } from './dom';

const isSubmissionRow = (element: Element): element is HTMLTableRowElement =>
  element.tagName === 'TR' && element.matches('tr.athing.submission');

export function submissionFromClickedRow(row: Element | null): HTMLTableRowElement | null {
  if (!row || row.closest('.fatitem')) {
    return null;
  }
  if (isSubmissionRow(row)) {
    return row;
  }
  if (!row.querySelector(':scope > td.subtext')) {
    return null;
  }
  const previous = row.previousElementSibling;
  if (!previous || !isElement(previous)) {
    return null;
  }
  return previous.closest<HTMLTableRowElement>('tr.athing.submission');
}
