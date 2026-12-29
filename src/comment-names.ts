const NAME_CLASS = 'hnui-comment-name';
const NAME_HUE = '--hnui-name-hue';
const NEW_USER_CLASS = 'hnui-new-user-tag';
const NEW_USER_TEXT = 'new user';
const NAME_HUES = [350, 15, 30, 45, 185, 205, 225, 245, 265, 285, 305, 325] as const;

export function commentNameHue(name: string): number {
  let hash = 2_166_136_261;
  for (const char of name.trim()) {
    hash ^= char.codePointAt(0) ?? 0;
    hash = Math.imul(hash, 16_777_619);
  }
  return NAME_HUES[(hash >>> 0) % NAME_HUES.length] ?? 205;
}

const parseColor = (value: string): [number, number, number] | null => {
  const rgb = /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/u.exec(value);
  if (rgb) {
    return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])];
  }
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/iu.exec(value);
  if (!hex?.[1]) {
    return null;
  }
  const digits =
    hex[1].length === 3
      ? hex[1]
          .split('')
          .map((digit) => digit + digit)
          .join('')
      : hex[1];
  return [
    Number.parseInt(digits.slice(0, 2), 16),
    Number.parseInt(digits.slice(2, 4), 16),
    Number.parseInt(digits.slice(4, 6), 16),
  ];
};

export function isGreenColor(value: string): boolean {
  const parsed = parseColor(value.trim());
  if (!parsed) {
    return false;
  }
  const [red, green, blue] = parsed;
  return green >= red + 20 && green >= blue + 20;
}

const hasGreenStyle = (element: Element): boolean => {
  const styleColor = element.getAttribute('style')?.match(/(?:^|;)\s*color\s*:\s*([^;]+)/iu)?.[1];
  return Boolean(
    (styleColor && isGreenColor(styleColor)) ||
      isGreenColor(element.getAttribute('color') ?? ''),
  );
};

const isGreenName = (anchor: HTMLAnchorElement): boolean => {
  if (hasGreenStyle(anchor)) {
    return true;
  }
  for (const node of anchor.querySelectorAll('[style], [color]')) {
    if (hasGreenStyle(node)) {
      return true;
    }
  }
  if (anchor.classList.contains(NAME_CLASS)) {
    return false;
  }
  const view = anchor.ownerDocument.defaultView;
  if (!view || typeof view.getComputedStyle !== 'function') {
    return false;
  }
  return isGreenColor(view.getComputedStyle(anchor).color);
};

const removeNewUserTag = (anchor: HTMLAnchorElement): void => {
  const next = anchor.nextElementSibling;
  if (next?.classList.contains(NEW_USER_CLASS)) {
    next.remove();
  }
};

const ensureNewUserTag = (anchor: HTMLAnchorElement): void => {
  if (anchor.nextElementSibling?.classList.contains(NEW_USER_CLASS)) {
    return;
  }
  const tag = anchor.ownerDocument.createElement('span');
  tag.className = NEW_USER_CLASS;
  tag.textContent = NEW_USER_TEXT;
  anchor.after(tag);
};

export function applyCommentNameColors(active: boolean): void {
  if (!active) {
    for (const anchor of document.querySelectorAll<HTMLAnchorElement>(`.${NAME_CLASS}`)) {
      anchor.classList.remove(NAME_CLASS);
      anchor.style.removeProperty(NAME_HUE);
    }
    for (const tag of document.querySelectorAll(`.${NEW_USER_CLASS}`)) {
      tag.remove();
    }
    return;
  }
  const anchors = Array.from(document.querySelectorAll<HTMLAnchorElement>(
    '.comhead a[href*="user?id="], .subline a[href*="user?id="]',
  ));
  const states = anchors.map((anchor) => ({ anchor, green: isGreenName(anchor) }));
  for (const { anchor, green } of states) {
    if (green) {
      anchor.classList.remove(NAME_CLASS);
      anchor.style.removeProperty(NAME_HUE);
      ensureNewUserTag(anchor);
      continue;
    }
    removeNewUserTag(anchor);
    if (!anchor.closest('.comhead')) {
      continue;
    }
    const name = (anchor.textContent ?? '').trim();
    if (!name) {
      continue;
    }
    const next = String(commentNameHue(name));
    if (anchor.style.getPropertyValue(NAME_HUE) !== next) {
      anchor.style.setProperty(NAME_HUE, next);
    }
    if (!anchor.classList.contains(NAME_CLASS)) {
      anchor.classList.add(NAME_CLASS);
    }
  }
}
