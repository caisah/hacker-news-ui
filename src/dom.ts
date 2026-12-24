export const SVG_NS = 'http://www.w3.org/2000/svg';

export const isElement = (value: unknown): value is Element =>
  typeof value === 'object' &&
  value !== null &&
  'nodeType' in value &&
  value.nodeType === 1 &&
  'closest' in value;

export const isTextNode = (value: Node): value is Text => value.nodeType === 3;
