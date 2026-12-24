import { commentNameHue } from './comment-names';
import { isTextNode, SVG_NS } from './dom';
import { ICON_PATHS } from './icons';

const DAY_MS = 86_400_000;
const DAYS_PER_MONTH = 30.4375;
const DAYS_PER_YEAR = 365.25;
const SITE_ORIGIN = 'https://news.ycombinator.com';
const PROFILE_HUE = '--hnui-profile-hue';
const PROFILE_ATTRIBUTES = [
  'data-hnui-profile',
  'data-hnui-edit',
  'data-hnui-field',
  'data-hnui-profile-action',
  'data-hnui-pair',
  'data-hnui-hint',
  'data-hnui-submit',
  'data-hnui-empty',
] as const;
const PROFILE_SELECTOR = PROFILE_ATTRIBUTES.map((name) => `[${name}]`).join(', ');

type ProfileField =
  | 'user'
  | 'created'
  | 'karma'
  | 'about'
  | 'email'
  | 'showdead'
  | 'noprocrast'
  | 'maxvisit'
  | 'minaway'
  | 'topcolor'
  | 'delay';
type ProfileAction =
  | 'submitted'
  | 'threads'
  | 'favorites'
  | 'changepw'
  | 'hidden'
  | 'flagged'
  | 'upvoted';

const FIELD_LABELS: Record<Exclude<ProfileField, 'user'>, string> = {
  created: 'Joined',
  karma: 'Karma',
  about: 'About',
  email: 'Email',
  showdead: 'Show dead',
  noprocrast: 'No procrastination',
  maxvisit: 'Max visit',
  minaway: 'Min away',
  topcolor: 'Top color',
  delay: 'Delay',
};

const EDIT_FIELDS: ReadonlyArray<ProfileField> = [
  'email',
  'showdead',
  'noprocrast',
  'maxvisit',
  'minaway',
  'topcolor',
  'delay',
];

const karmaFormatter = new Intl.NumberFormat('en-US');

const textOriginals = new WeakMap<Element, string>();
const editedElements = new Set<Element>();
const nodeOriginals = new WeakMap<Text, string>();
const editedNodes = new Set<Text>();
const addedNodes = new Set<Element>();

const createProfileIcon = (action: ProfileAction): SVGSVGElement => {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  svg.classList.add('hnui-profile-action-icon');
  const path = document.createElementNS(SVG_NS, 'path');
  if (action === 'submitted') {
    path.setAttribute('d', 'M6 4h12v16H6zM9 8h6M9 12h6M9 16h4');
  } else if (action === 'threads') {
    path.setAttribute('d', 'M4 5h16v11H9l-5 4V5z');
  } else if (action === 'favorites') {
    path.setAttribute('d', ICON_PATHS.star);
  } else if (action === 'changepw') {
    path.setAttribute('d', 'M7 11V8a5 5 0 0 1 10 0v3M5 11h14v9H5z');
  } else if (action === 'hidden') {
    path.setAttribute(
      'd',
      'M3 3l18 18M10.6 6.3a9.7 9.7 0 0 1 1.4-.3c5 0 9 6 9 6a17.2 17.2 0 0 1-3 3.7M6.4 7.4A17 17 0 0 0 3 12s4 6 9 6c1.6 0 3-.4 4.3-1M9.9 9.9a3 3 0 0 0 4.2 4.2',
    );
  } else if (action === 'flagged') {
    path.setAttribute('d', ICON_PATHS.flag);
  } else {
    path.setAttribute('d', ICON_PATHS.upvote);
  }
  const filled = action === 'favorites' || action === 'upvoted';
  path.setAttribute('fill', filled ? 'currentColor' : 'none');
  if (!filled) {
    path.setAttribute('stroke', 'currentColor');
    path.setAttribute('stroke-width', '2');
    path.setAttribute('stroke-linecap', 'round');
    path.setAttribute('stroke-linejoin', 'round');
  }
  svg.append(path);
  return svg;
};

export function formatKarma(value: number): string {
  return karmaFormatter.format(value);
}

export function membershipDuration(joinedSeconds: number, nowMs: number): string {
  const days = Math.max(0, Math.floor((nowMs - joinedSeconds * 1000) / DAY_MS));
  if (days >= 365) {
    const years = days / DAYS_PER_YEAR;
    if (years >= 10) {
      return `${Math.floor(years)} years`;
    }
    const rounded = Math.round(years * 10) / 10;
    return `${rounded} ${rounded === 1 ? 'year' : 'years'}`;
  }
  if (days >= 31) {
    const months = Math.floor(days / DAYS_PER_MONTH);
    return `${months} ${months === 1 ? 'month' : 'months'}`;
  }
  if (days >= 1) {
    return `${days} ${days === 1 ? 'day' : 'days'}`;
  }
  return 'today';
}

const isProfileField = (value: string): value is ProfileField =>
  value === 'user' ||
  value === 'created' ||
  value === 'karma' ||
  value === 'about' ||
  EDIT_FIELDS.some((field) => field === value);

export function profileActionFromHref(href: string): ProfileAction | null {
  const url = new URL(href, `${SITE_ORIGIN}/`);
  if (url.origin !== SITE_ORIGIN) {
    return null;
  }
  const path = url.pathname.replace(/^\//u, '');
  return path === 'submitted' ||
    path === 'threads' ||
    path === 'favorites' ||
    path === 'changepw' ||
    path === 'hidden' ||
    path === 'flagged' ||
    path === 'upvoted'
    ? path
    : null;
}

export function isFormatHelpLink(href: string): boolean {
  const url = new URL(href, `${SITE_ORIGIN}/`);
  return url.origin === SITE_ORIGIN && url.pathname === '/formatdoc';
}

const parseKarma = (text: string): number | null => {
  const digits = text.replaceAll(',', '').trim();
  if (!/^\d+$/u.test(digits)) {
    return null;
  }
  const value = Number.parseInt(digits, 10);
  return Number.isFinite(value) ? value : null;
};

const parseJoined = (row: HTMLTableRowElement): number | null => {
  const raw = row.querySelector('[timestamp]')?.getAttribute('timestamp') ?? '';
  const value = Number.parseInt(raw, 10);
  return Number.isFinite(value) && value > 0 ? value : null;
};

const setText = (element: Element, text: string): void => {
  if (!textOriginals.has(element)) {
    textOriginals.set(element, element.textContent ?? '');
  }
  if (element.textContent !== text) {
    element.textContent = text;
  }
  editedElements.add(element);
};

const clearTextNode = (node: Text): void => {
  if (!nodeOriginals.has(node)) {
    nodeOriginals.set(node, node.data);
  }
  if (node.data !== '') {
    node.data = '';
  }
  editedNodes.add(node);
};

function clearUserProfile(): void {
  for (const node of addedNodes) {
    node.remove();
  }
  addedNodes.clear();

  for (const node of editedNodes) {
    const original = nodeOriginals.get(node);
    if (original !== undefined && node.isConnected) {
      node.data = original;
    }
  }
  editedNodes.clear();

  for (const element of editedElements) {
    const original = textOriginals.get(element);
    if (original !== undefined && element.isConnected) {
      element.textContent = original;
    }
  }
  editedElements.clear();

  for (const element of document.querySelectorAll<HTMLElement>(
    `${PROFILE_SELECTOR}, [style*='${PROFILE_HUE}']`,
  )) {
    element.style.removeProperty(PROFILE_HUE);
    for (const name of PROFILE_ATTRIBUTES) {
      element.removeAttribute(name);
    }
  }
}

export function applyUserProfile(active: boolean): void {
  if (!active) {
    clearUserProfile();
    return;
  }
  if (document.documentElement.getAttribute('op') !== 'user') {
    return;
  }
  const table = document.querySelector<HTMLTableElement>(
    '#bigbox > td > table, #bigbox > td > form > table',
  );
  if (!table || table.hasAttribute('data-hnui-profile')) {
    return;
  }

  const fieldRows = new Map<ProfileField, HTMLTableRowElement>();
  const actionRows: Array<{
    row: HTMLTableRowElement;
    links: Array<{ link: HTMLAnchorElement; action: ProfileAction }>;
  }> = [];
  for (const row of Array.from(table.rows)) {
    if (row.querySelector('input[type="submit"]')) {
      row.setAttribute('data-hnui-submit', '');
      continue;
    }
    if (row.cells.length === 1) {
      const cell = row.cells[0];
      if (
        cell &&
        cell.textContent !== null &&
        cell.textContent.trim() !== '' &&
        !cell.querySelector('a, input, select, textarea')
      ) {
        row.setAttribute('data-hnui-hint', '');
      }
      continue;
    }
    if (row.cells.length < 2) {
      continue;
    }
    const labelCell = row.cells[0];
    const valueCell = row.cells[1];
    if (!labelCell || !valueCell) {
      continue;
    }
    const label = (labelCell.textContent ?? '').trim().replace(/:$/u, '').toLowerCase();
    if (isProfileField(label)) {
      fieldRows.set(label, row);
      continue;
    }
    const links = Array.from(valueCell.querySelectorAll<HTMLAnchorElement>('a'));
    const actionLinks = links
      .map((link) => ({ link, action: profileActionFromHref(link.href) }))
      .filter((entry): entry is { link: HTMLAnchorElement; action: ProfileAction } => entry.action !== null);
    if (label === '' && links.length > 0 && actionLinks.length === links.length) {
      actionRows.push({ row, links: actionLinks });
      continue;
    }
    if (
      label === '' &&
      links.length === 0 &&
      (valueCell.textContent ?? '').trim() !== '' &&
      !valueCell.querySelector('input, select, textarea')
    ) {
      row.setAttribute('data-hnui-hint', '');
    }
  }

  const userRow = fieldRows.get('user');
  const usernameCell = userRow?.cells[1];
  const usernameLink = usernameCell?.querySelector<HTMLAnchorElement>('a') ?? null;
  const username = (usernameLink?.textContent ?? '').trim();
  if (!userRow || !usernameCell || !usernameLink || username === '') {
    return;
  }

  const editing = table.querySelector('input:not([type="submit"]), select, textarea') !== null;
  if (editing) {
    table.setAttribute('data-hnui-edit', '');
  }

  table.style.setProperty(PROFILE_HUE, String(commentNameHue(username)));

  for (const [field, row] of fieldRows) {
    row.setAttribute('data-hnui-field', field);
    if (field !== 'user') {
      const labelCell = row.cells[0];
      if (labelCell) {
        setText(labelCell, FIELD_LABELS[field]);
      }
    }
  }

  for (const { row, links } of actionRows) {
    const action = links[0]?.action;
    if (!action) {
      continue;
    }
    row.setAttribute('data-hnui-profile-action', action);
    if (links.length > 1) {
      row.setAttribute('data-hnui-pair', '');
      for (const node of Array.from(row.cells[1]?.childNodes ?? [])) {
        if (isTextNode(node) && (node.textContent ?? '').trim() === '/') {
          clearTextNode(node);
        }
      }
    }
    for (const { link, action: linkAction } of links) {
      const icon = createProfileIcon(linkAction);
      link.prepend(icon);
      addedNodes.add(icon);
    }
  }

  const karmaCell = fieldRows.get('karma')?.cells[1];
  const karma = karmaCell ? parseKarma(karmaCell.textContent ?? '') : null;
  if (karmaCell && karma !== null) {
    setText(karmaCell, formatKarma(karma));
  }

  const createdCell = fieldRows.get('created')?.cells[1];
  const joined = parseJoined(userRow);
  if (createdCell && joined !== null) {
    const duration = membershipDuration(joined, Date.now());
    const age = document.createElement('span');
    age.className = 'hnui-profile-age';
    age.textContent = duration === 'today' ? '· joined today' : `· ${duration} on HN`;
    createdCell.append(age);
    addedNodes.add(age);
  }

  const aboutRow = fieldRows.get('about');
  const aboutCell = aboutRow?.cells[1];
  if (aboutCell && editing && aboutCell.querySelector('textarea')) {
    const help = Array.from(aboutCell.querySelectorAll<HTMLAnchorElement>('a[href]')).find((link) =>
      isFormatHelpLink(link.href),
    );
    if (help) {
      setText(help, 'Formatting help');
    }
  }
  if (
    aboutRow &&
    aboutCell &&
    !aboutCell.querySelector('input, select, textarea') &&
    (aboutCell.textContent ?? '').trim() === ''
  ) {
    aboutRow.setAttribute('data-hnui-empty', '');
  }

  table.setAttribute('data-hnui-profile', '');
}
