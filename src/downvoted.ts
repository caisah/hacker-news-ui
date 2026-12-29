const TAG_CLASS = 'hnui-downvoted-tag';
const TAG_TEXT = 'downvoted';
const NEW_USER_TAG_CLASS = 'hnui-new-user-tag';
const DOWNVOTED_CLASSES = new Set(['c5a', 'c73', 'c82', 'c88', 'c9c', 'cae', 'cbe', 'cce', 'cdd']);

const tags = new Map<HTMLElement, HTMLElement>();

export function isDownvotedComment(element: Element): boolean {
  const classes = (element.getAttribute('class') ?? '').toLowerCase().split(/\s+/u);
  return classes.includes('commtext') && classes.some((name) => DOWNVOTED_CLASSES.has(name));
}

const findAuthor = (comment: HTMLElement): HTMLAnchorElement | null => {
  const row = comment.closest('tr');
  const head = row?.querySelector<HTMLElement>('.comhead');
  return head?.querySelector<HTMLAnchorElement>('a[href*="user?id="]') ?? null;
};

const createTag = (author: HTMLAnchorElement): HTMLElement => {
  const tag = author.ownerDocument.createElement('span');
  tag.className = TAG_CLASS;
  tag.textContent = TAG_TEXT;
  const next = author.nextElementSibling;
  if (next?.classList.contains(NEW_USER_TAG_CLASS)) {
    next.after(tag);
  } else {
    author.after(tag);
  }
  return tag;
};

export function applyDownvotedTags(active: boolean): void {
  if (!active) {
    for (const tag of tags.values()) {
      tag.remove();
    }
    tags.clear();
    for (const tag of document.querySelectorAll(`.${TAG_CLASS}`)) {
      tag.remove();
    }
    return;
  }

  const desired = new Map<HTMLElement, HTMLAnchorElement>();
  for (const comment of document.querySelectorAll<HTMLElement>('.commtext')) {
    if (!isDownvotedComment(comment)) {
      continue;
    }
    const author = findAuthor(comment);
    if (author) {
      desired.set(comment, author);
    }
  }

  for (const [comment, author] of desired) {
    const existing = tags.get(comment);
    if (existing?.isConnected) {
      continue;
    }
    if (existing) {
      existing.remove();
    }
    tags.set(comment, createTag(author));
  }

  for (const [comment, tag] of tags) {
    if (desired.has(comment) && tag.isConnected) {
      continue;
    }
    tag.remove();
    tags.delete(comment);
  }
}
