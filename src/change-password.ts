import {
  FORM_PAGE_ATTR,
  findFormContainer,
  isPagePath,
  restoreLabelColons,
  stripLabelColons,
} from './form-page';

const PAGE_ATTR = 'data-hnui-changepw';
const taggedElements = new Set<HTMLElement>();

export function isChangePasswordPath(pathname: string): boolean {
  return isPagePath(pathname, '/changepw');
}

export function applyChangePassword(active: boolean): void {
  if (!active) {
    for (const element of taggedElements) {
      element.removeAttribute(PAGE_ATTR);
      element.removeAttribute(FORM_PAGE_ATTR);
    }
    taggedElements.clear();
    restoreLabelColons();
    return;
  }
  if (!isChangePasswordPath(location.pathname)) {
    return;
  }
  const container = findFormContainer();
  if (!container) {
    return;
  }
  if (!container.hasAttribute(PAGE_ATTR)) {
    container.setAttribute(PAGE_ATTR, '');
    container.setAttribute(FORM_PAGE_ATTR, '');
    taggedElements.add(container);
  }
  stripLabelColons(container);
}
