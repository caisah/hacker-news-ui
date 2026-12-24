export const FORM_PAGE_ATTR = 'data-hnui-form-page';

const labelOriginals = new WeakMap<Element, string>();
const editedLabels = new Set<Element>();

export function isPagePath(pathname: string, page: string): boolean {
  return pathname.replace(/\/+$/u, '') === page;
}

export function findFormContainer(): HTMLElement | null {
  return (
    document.querySelector<HTMLElement>('#hnmain #bigbox form') ??
    document.querySelector<HTMLElement>('#hnmain form') ??
    document.querySelector<HTMLElement>('#hnmain #bigbox table')
  );
}

export function stripLabelColons(container: HTMLElement): void {
  for (const label of container.querySelectorAll<HTMLTableCellElement>('td:first-child')) {
    const original = label.textContent ?? '';
    if (!original.trim().endsWith(':')) {
      continue;
    }
    if (!labelOriginals.has(label)) {
      labelOriginals.set(label, original);
    }
    const stripped = original.replace(/:\s*$/u, '');
    if (label.textContent !== stripped) {
      label.textContent = stripped;
    }
    editedLabels.add(label);
  }
}

export function restoreLabelColons(): void {
  for (const label of editedLabels) {
    const original = labelOriginals.get(label);
    if (original !== undefined && label.isConnected) {
      label.textContent = original;
    }
  }
  editedLabels.clear();
}
