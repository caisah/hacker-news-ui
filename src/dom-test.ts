import { parseHTML } from 'linkedom';

export function parseTestDocument(html: string) {
  const parsed = parseHTML(html);
  const table = parsed.document.createElement('table');
  const tableProto = Reflect.getPrototypeOf(table);
  if (tableProto && !('rows' in tableProto)) {
    Object.defineProperty(tableProto, 'rows', {
      configurable: true,
      get(this: Element) {
        return Array.from(this.querySelectorAll(':scope > tbody > tr, :scope > tr'));
      },
    });
  }
  const row = parsed.document.createElement('tr');
  const rowProto = Reflect.getPrototypeOf(row);
  if (rowProto && !('cells' in rowProto)) {
    Object.defineProperty(rowProto, 'cells', {
      configurable: true,
      get(this: Element) {
        return Array.from(this.querySelectorAll(':scope > td, :scope > th'));
      },
    });
  }
  return parsed;
}

export function setTestLocation(pathname: string, search = ''): () => void {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'location');
  Object.defineProperty(globalThis, 'location', {
    configurable: true,
    writable: true,
    value: { pathname, search },
  });
  return () => {
    if (descriptor) {
      Object.defineProperty(globalThis, 'location', descriptor);
    } else {
      Reflect.deleteProperty(globalThis, 'location');
    }
  };
}

export function setTestNodeFilter(): () => void {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'NodeFilter');
  Object.defineProperty(globalThis, 'NodeFilter', {
    configurable: true,
    writable: true,
    value: { SHOW_TEXT: 4 },
  });
  return () => {
    if (descriptor) {
      Object.defineProperty(globalThis, 'NodeFilter', descriptor);
    } else {
      Reflect.deleteProperty(globalThis, 'NodeFilter');
    }
  };
}
