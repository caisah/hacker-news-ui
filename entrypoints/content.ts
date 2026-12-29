import '../src/page.css';
import { browser } from 'wxt/browser';
import { defineContentScript } from 'wxt/utils/define-content-script';

import {
  actionFromAnchor,
  favoriteHref,
  isActionResponseFailed,
  isSignedInPage,
} from '../src/actions';
import type { LinkAction, PageAction } from '../src/actions';
import { applyChangePassword } from '../src/change-password';
import { applyCommentNameColors } from '../src/comment-names';
import { applyDownvotedTags } from '../src/downvoted';
import { applyCommentNavIcons, refreshCommentNavToggle } from '../src/comment-nav';
import { isElement, isTextNode, SVG_NS } from '../src/dom';
import { ICON_PATHS } from '../src/icons';
import { mountDrawer } from '../src/drawer';
import type { DrawerController } from '../src/drawer';
import { applyLoginError } from '../src/login-error';
import { applyPageSettings, clearPageSettings } from '../src/page';
import { createGatedApply } from '../src/page-ready';
import { applyQuoteParagraphs } from '../src/quote-paragraphs';
import { submissionFromClickedRow } from '../src/row-click';
import { applySubmitPage } from '../src/submit-page';
import { applyThreadOrder } from '../src/thread-order';
import type { Settings } from '../src/settings';
import { createStorageSync } from '../src/storage-sync';
import type { StorageChanges } from '../src/storage-sync';
import { attachTooltips, setTooltipsEnabled, TOOLTIP_ATTR } from '../src/tooltip';
import { applyUserProfile } from '../src/user-profile';

const ROW_HOVER_EXTENSION = 6;

const findSubmissionAtPoint = (x: number, y: number): HTMLTableRowElement | null => {
  for (const row of document.querySelectorAll<HTMLTableRowElement>('tr.athing.submission')) {
    if (row.closest('.fatitem')) {
      continue;
    }
    const rowRect = row.getBoundingClientRect();
    let { bottom, left, right } = rowRect;
    const next = row.nextElementSibling;
    if (next && isElement(next) && next.querySelector(':scope > td.subtext')) {
      const detailRect = next.getBoundingClientRect();
      bottom = Math.max(bottom, detailRect.bottom);
      left = Math.min(left, detailRect.left);
      right = Math.max(right, detailRect.right);
    }
    if (
      x >= left &&
      x <= right &&
      y >= rowRect.top - ROW_HOVER_EXTENSION &&
      y <= bottom + ROW_HOVER_EXTENSION
    ) {
      return row;
    }
  }
  return null;
};

const createVoteIcon = (): SVGSVGElement => {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  svg.classList.add('hnui-vote-icon');
  const path = document.createElementNS(SVG_NS, 'path');
  path.setAttribute('d', ICON_PATHS.upvote);
  path.setAttribute('fill', 'currentColor');
  svg.append(path);
  return svg;
};

type Action = PageAction;

const createActionIcon = (action: Action, favorited = false): SVGSVGElement => {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  svg.classList.add('hnui-action-svg');
  const path = document.createElementNS(SVG_NS, 'path');
  if (action === 'hide') {
    path.setAttribute('d', 'M6 6l12 12M18 6 6 18');
  } else if (action === 'flag') {
    path.setAttribute('d', ICON_PATHS.flag);
  } else if (action === 'past') {
    path.setAttribute('d', 'M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8M3 3v5h5M12 7v5l4 2');
  } else {
    path.setAttribute('d', ICON_PATHS.star);
  }
  path.setAttribute('fill', action === 'favorite' && favorited ? 'currentColor' : 'none');
  path.setAttribute('stroke', 'currentColor');
  path.setAttribute('stroke-width', action === 'favorite' ? '1.8' : '2');
  path.setAttribute('stroke-linecap', 'round');
  path.setAttribute('stroke-linejoin', 'round');
  svg.append(path);
  return svg;
};


const setFavoriteState = (anchor: HTMLAnchorElement, favorited: boolean) => {
  anchor.classList.toggle('hnui-favorited', favorited);
  const label = favorited ? 'unfavorite' : 'favorite';
  anchor.setAttribute(TOOLTIP_ATTR, label);
  anchor.setAttribute('aria-label', label);
  const path = anchor.querySelector<SVGPathElement>('.hnui-action-svg path');
  if (path) {
    path.setAttribute('fill', favorited ? 'currentColor' : 'none');
  }
};

const applyVoteIcons = (active: boolean) => {
  if (!active) {
    for (const icon of document.querySelectorAll('.hnui-vote-icon')) {
      icon.remove();
    }
    return;
  }
  for (const arrow of document.querySelectorAll<HTMLElement>('.votearrow')) {
    if (!arrow.querySelector('.hnui-vote-icon')) {
      arrow.append(createVoteIcon());
    }
  }
};

export default defineContentScript({
  matches: ['https://news.ycombinator.com/*'],
  runAt: 'document_start',
  allFrames: false,
  main(ctx) {
    if (document.contentType !== 'text/html') {
      return;
    }

    let styledRoot: HTMLElement | null = null;
    let destroyed = false;
    let drawer: DrawerController | null = null;
    const rankOriginals = new WeakMap<HTMLElement, string>();
    const scoreOriginals = new WeakMap<HTMLElement, string>();
    const voteArrowTitles = new WeakMap<HTMLElement, string | null>();
    const voteAnchorAria = new WeakMap<HTMLAnchorElement, string | null>();
    const voteStates = new WeakMap<HTMLAnchorElement, boolean>();
    const pendingVotes = new WeakSet<HTMLAnchorElement>();
    const pendingFavorites = new WeakSet<HTMLAnchorElement>();
    const actionOriginals = new WeakMap<
      HTMLAnchorElement,
      { text: string; title: string | null; aria: string | null }
    >();
    const actionCache = new WeakMap<
      HTMLAnchorElement,
      { key: string; link: LinkAction | null }
    >();
    const actionAnchors = new Set<HTMLAnchorElement>();
    const discussAnchors = new Set<HTMLAnchorElement>();
    const commentAnchors = new Set<HTMLAnchorElement>();
    const creatorLabelWraps = new Map<HTMLSpanElement, Text>();
    const loginInputLabels = new Map<HTMLInputElement, string | null>();
    const rowspanCells = new Set<HTMLTableCellElement>();
    const rowspanOriginals = new WeakMap<HTMLTableCellElement, string | null>();
    const hiddenCells = new Set<HTMLTableCellElement>();
    const hiddenOriginals = new WeakMap<HTMLTableCellElement, string | null>();
    const delimiterOriginals = new WeakMap<Node, string>();
    const delimiterNodes = new Set<Node>();
    let pageCustomizationsActive = true;
    let pageReady = false;
    let pendingApply: Settings | null = null;
    let applyFrame = 0;
    let hoveredSubmission: HTMLTableRowElement | null = null;
    let hoverFrame = 0;
    let pointerX = 0;
    let pointerY = 0;

    const setRankDots = (visible: boolean) => {
      for (const rank of document.querySelectorAll<HTMLElement>('.rank')) {
        if (!rankOriginals.has(rank)) {
          rankOriginals.set(rank, rank.textContent ?? '');
        }
        const original = rankOriginals.get(rank) ?? '';
        const next = visible ? original : original.replace(/\.\s*$/u, '');
        if (rank.textContent !== next) {
          rank.textContent = next;
        }
      }
    };

    const setScoreText = (active: boolean) => {
      for (const score of document.querySelectorAll<HTMLElement>('.score')) {
        if (!scoreOriginals.has(score)) {
          scoreOriginals.set(score, score.textContent ?? '');
        }
        const original = scoreOriginals.get(score) ?? '';
        const next = active ? original.replace(/\s*points?\s*$/iu, '') : original;
        if (score.textContent !== next) {
          score.textContent = next;
        }
      }
    };

    const setVoteState = (anchor: HTMLAnchorElement, voted: boolean) => {
      voteStates.set(anchor, voted);
      anchor.classList.toggle('hnui-voted', voted);
      const label = voted ? 'Unvote' : 'Upvote';
      if (!voteAnchorAria.has(anchor)) {
        voteAnchorAria.set(anchor, anchor.getAttribute('aria-label'));
      }
      anchor.setAttribute('aria-label', label);
      anchor.setAttribute(TOOLTIP_ATTR, label);
      const arrow = anchor.querySelector<HTMLElement>('.votearrow');
      if (!arrow) {
        return;
      }
      if (!voteArrowTitles.has(arrow)) {
        voteArrowTitles.set(arrow, arrow.getAttribute('title'));
      }
      arrow.removeAttribute('title');
    };

    const restoreVoteUi = () => {
      for (const anchor of document.querySelectorAll<HTMLAnchorElement>('a[id^="up_"]')) {
        anchor.classList.remove('hnui-voted');
        anchor.removeAttribute(TOOLTIP_ATTR);
        if (voteAnchorAria.has(anchor)) {
          const originalAria = voteAnchorAria.get(anchor) ?? null;
          if (originalAria === null) {
            anchor.removeAttribute('aria-label');
          } else {
            anchor.setAttribute('aria-label', originalAria);
          }
          voteAnchorAria.delete(anchor);
        }
        const arrow = anchor.querySelector<HTMLElement>('.votearrow');
        if (!arrow) {
          continue;
        }
        const originalTitle = voteArrowTitles.get(arrow);
        if (originalTitle === null) {
          arrow.removeAttribute('title');
        } else if (originalTitle !== undefined) {
          arrow.setAttribute('title', originalTitle);
        }
      }
    };

    const syncVoteState = (active: boolean) => {
      if (!active) {
        restoreVoteUi();
        return;
      }
      for (const anchor of document.querySelectorAll<HTMLAnchorElement>('a[id^="up_"]')) {
        const id = anchor.id.slice(3);
        const unvote = document.getElementById(`unv_${id}`);
        const voted =
          voteStates.get(anchor) ??
          (anchor.classList.contains('hnui-voted') ||
            anchor.classList.contains('nosee') ||
            anchor.closest('.votelinks')?.classList.contains('nosee') === true ||
            Boolean(unvote?.querySelector('a')));
        setVoteState(anchor, voted);
      }
    };

    const handleVoteClick = (event: MouseEvent) => {
      if (
        !pageCustomizationsActive ||
        event.button !== 0 ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey
      ) {
        return;
      }
      const target = event.target;
      if (!isElement(target)) {
        return;
      }
      const anchor = target.closest<HTMLAnchorElement>('a[id^="up_"]');
      if (!anchor) {
        return;
      }
      if (pendingVotes.has(anchor)) {
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      const url = new URL(anchor.href, location.href);
      if (url.origin !== location.origin || !isSignedInPage(document)) {
        return;
      }
      const wasVoted = anchor.classList.contains('hnui-voted');
      url.searchParams.set('how', wasVoted ? 'un' : 'up');
      url.searchParams.set('js', 't');
      event.preventDefault();
      event.stopPropagation();
      pendingVotes.add(anchor);
      setVoteState(anchor, !wasVoted);
      void fetch(url, { credentials: 'same-origin' })
        .then((response) => {
          if (isActionResponseFailed(response)) {
            throw new Error('Vote request failed');
          }
        })
        .catch(() => {
          if (!anchor.isConnected) {
            return;
          }
          if (pageCustomizationsActive) {
            setVoteState(anchor, wasVoted);
          } else {
            voteStates.set(anchor, wasVoted);
          }
        })
        .finally(() => {
          pendingVotes.delete(anchor);
        });
    };

    const setFavoriteAnchorState = (anchor: HTMLAnchorElement, favorited: boolean) => {
      const original = actionOriginals.get(anchor);
      if (original) {
        original.text = favorited ? 'unfavorite' : 'favorite';
      }
      anchor.setAttribute('href', favoriteHref(anchor.href, favorited, location.href));
      if (anchor.classList.contains('hnui-action-icon')) {
        setFavoriteState(anchor, favorited);
      } else {
        anchor.classList.remove('hnui-favorited');
        anchor.textContent = favorited ? 'unfavorite' : 'favorite';
      }
    };

    const handleFavoriteClick = (event: MouseEvent) => {
      if (
        !pageCustomizationsActive ||
        event.button !== 0 ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey
      ) {
        return;
      }
      const target = event.target;
      if (!isElement(target)) {
        return;
      }
      const anchor = target.closest<HTMLAnchorElement>('a[data-hnui-action="favorite"]');
      if (!anchor) {
        return;
      }
      if (pendingFavorites.has(anchor)) {
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      const url = new URL(anchor.href, location.href);
      if (url.origin !== location.origin || !isSignedInPage(document)) {
        return;
      }
      const wasFavorited = anchor.classList.contains('hnui-favorited');
      if (wasFavorited) {
        url.searchParams.set('un', 't');
      } else {
        url.searchParams.delete('un');
      }
      event.preventDefault();
      event.stopPropagation();
      pendingFavorites.add(anchor);
      setFavoriteAnchorState(anchor, !wasFavorited);
      void fetch(url, { credentials: 'same-origin' })
        .then((response) => {
          if (isActionResponseFailed(response)) {
            throw new Error('Favorite request failed');
          }
        })
        .catch(() => {
          if (anchor.isConnected) {
            setFavoriteAnchorState(anchor, wasFavorited);
          }
        })
        .finally(() => {
          pendingFavorites.delete(anchor);
        });
    };

    const applyActionIcons = (active: boolean) => {
      if (!active) {
        for (const anchor of actionAnchors) {
          const original = actionOriginals.get(anchor);
          if (!original) {
            continue;
          }
          anchor.textContent = original.text;
          anchor.classList.remove('hnui-action-icon', 'hnui-favorited');
          anchor.removeAttribute('data-hnui-action');
          anchor.removeAttribute(TOOLTIP_ATTR);
          if (original.title === null) {
            anchor.removeAttribute('title');
          } else {
            anchor.setAttribute('title', original.title);
          }
          if (original.aria === null) {
            anchor.removeAttribute('aria-label');
          } else {
            anchor.setAttribute('aria-label', original.aria);
          }
          actionOriginals.delete(anchor);
        }
        actionAnchors.clear();
        return;
      }
      for (const anchor of document.querySelectorAll<HTMLAnchorElement>(
        '.subline a, .comhead a',
      )) {
        if (anchor.classList.contains('hnui-action-icon')) {
          continue;
        }
        if (anchor.closest('.navs, .onstory')) {
          continue;
        }
        const text = (anchor.textContent ?? '').trim().toLowerCase();
        const isHnpast = anchor.matches('a.hnpast');
        const key = `${anchor.getAttribute('href') ?? ''}\u0000${text}\u0000${isHnpast ? '1' : '0'}`;
        const cached = actionCache.get(anchor);
        let link: LinkAction | null;
        if (cached?.key === key) {
          link = cached.link;
        } else {
          link = actionFromAnchor(anchor, location.origin);
          actionCache.set(anchor, { key, link });
        }
        if (!link) {
          continue;
        }
        actionOriginals.set(anchor, {
          text: anchor.textContent ?? '',
          title: anchor.getAttribute('title'),
          aria: anchor.getAttribute('aria-label'),
        });
        anchor.classList.add('hnui-action-icon');
        anchor.setAttribute('data-hnui-action', link.action);
        anchor.removeAttribute('title');
        anchor.textContent = '';
        anchor.append(createActionIcon(link.action, link.favorited));
        if (link.action === 'favorite') {
          setFavoriteState(anchor, link.favorited);
        } else {
          anchor.setAttribute(TOOLTIP_ATTR, link.action);
          anchor.setAttribute('aria-label', link.action);
        }
        actionAnchors.add(anchor);
      }
    };

    const applyLoginLabels = (active: boolean) => {
      if (!active) {
        for (const [input, original] of loginInputLabels) {
          if (original === null) {
            input.removeAttribute('aria-label');
          } else {
            input.setAttribute('aria-label', original);
          }
        }
        loginInputLabels.clear();
        return;
      }
      if (!document.querySelector('body > form > input[name="creating"]')) {
        return;
      }
      for (const input of document.querySelectorAll<HTMLInputElement>(
        'body > form input[name="acct"], body > form input[name="pw"]',
      )) {
        const label = input.name === 'acct' ? 'Username' : 'Password';
        if (!loginInputLabels.has(input)) {
          loginInputLabels.set(input, input.getAttribute('aria-label'));
        }
        if (input.getAttribute('aria-label') !== label) {
          input.setAttribute('aria-label', label);
        }
      }
    };

    const applyCreatorLabels = (hidden: boolean) => {
      if (!hidden) {
        for (const [span, text] of creatorLabelWraps) {
          if (span.parentNode) {
            span.replaceWith(text);
          }
        }
        creatorLabelWraps.clear();
        return;
      }
      for (const anchor of document.querySelectorAll<HTMLAnchorElement>(
        '.subline a[href*="user?id="]',
      )) {
        const previous = anchor.previousSibling;
        if (!previous || !isTextNode(previous)) {
          continue;
        }
        const text = previous;
        if ((text.nodeValue ?? '').trim().toLowerCase() !== 'by') {
          continue;
        }
        const span = document.createElement('span');
        span.className = 'hnui-creator-label';
        text.replaceWith(span);
        span.append(text);
        creatorLabelWraps.set(span, text);
      }
    };

    const handleCommentNavClick = (event: MouseEvent) => {
      if (!pageCustomizationsActive) {
        return;
      }
      const target = event.target;
      if (!isElement(target)) {
        return;
      }
      const anchor = target.closest<HTMLAnchorElement>('.comtr .navs .togg');
      if (!anchor) {
        return;
      }
      // HN rewrites the toggle label inside its own click handler; re-render after it.
      window.setTimeout(() => {
        if (!destroyed && pageCustomizationsActive) {
          refreshCommentNavToggle(anchor);
        }
      }, 0);
    };

    const applyDiscussMarkers = (active: boolean) => {
      if (!active) {
        for (const anchor of discussAnchors) {
          anchor.classList.remove('hnui-discuss-link');
        }
        discussAnchors.clear();
        for (const anchor of commentAnchors) {
          anchor.classList.remove('hnui-comments-link');
        }
        commentAnchors.clear();
        return;
      }
      for (const anchor of document.querySelectorAll<HTMLAnchorElement>('.subline a')) {
        const text = (anchor.textContent ?? '').trim().toLowerCase();
        if (text === 'discuss') {
          if (!anchor.classList.contains('hnui-discuss-link')) {
            anchor.classList.add('hnui-discuss-link');
          }
          discussAnchors.add(anchor);
        } else if (/^\d+\s+comments?$/u.test(text)) {
          if (!anchor.classList.contains('hnui-comments-link')) {
            anchor.classList.add('hnui-comments-link');
          }
          commentAnchors.add(anchor);
        }
      }
    };

    const setHoveredSubmission = (row: HTMLTableRowElement | null) => {
      if (hoveredSubmission === row) {
        return;
      }
      hoveredSubmission?.classList.remove('hnui-hovered');
      hoveredSubmission = row;
      hoveredSubmission?.classList.add('hnui-hovered');
    };

    const updateHoveredSubmission = () => {
      hoverFrame = 0;
      if (!pageCustomizationsActive) {
        setHoveredSubmission(null);
        return;
      }
      setHoveredSubmission(findSubmissionAtPoint(pointerX, pointerY));
    };

    const scheduleHoveredSubmission = () => {
      if (hoverFrame !== 0) {
        return;
      }
      hoverFrame = requestAnimationFrame(updateHoveredSubmission);
    };

    const handleMouseMove = (event: MouseEvent) => {
      pointerX = event.clientX;
      pointerY = event.clientY;
      scheduleHoveredSubmission();
    };

    const handleMouseLeave = () => {
      setHoveredSubmission(null);
    };

    const handleRowClick = (event: MouseEvent) => {
      if (
        !pageCustomizationsActive ||
        event.defaultPrevented ||
        event.button !== 0 ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey
      ) {
        return;
      }
      const selection = window.getSelection();
      if (selection && !selection.isCollapsed && (selection.toString() ?? '').trim() !== '') {
        return;
      }
      const target = event.target;
      if (!isElement(target) || target.closest('a, button, input, select, textarea, summary, label, [role="button"]')) {
        return;
      }
      const clickedRow = target.closest<HTMLTableRowElement>('tr');
      const submission = submissionFromClickedRow(clickedRow);
      if (submission) {
        if (!/^\d+$/u.test(submission.id)) {
          return;
        }
        event.preventDefault();
        location.assign(`item?id=${submission.id}`);
        return;
      }
      const pointSubmission = findSubmissionAtPoint(event.clientX, event.clientY);
      if (!pointSubmission || !/^\d+$/u.test(pointSubmission.id)) {
        return;
      }
      event.preventDefault();
      location.assign(`item?id=${pointSubmission.id}`);
    };

    const setMetaDelimiters = (active: boolean) => {
      if (!active) {
        for (const node of delimiterNodes) {
          const original = delimiterOriginals.get(node);
          if (original !== undefined && node.nodeValue !== original) {
            node.nodeValue = original;
          }
        }
        delimiterNodes.clear();
        return;
      }
      const walk = (node: Node) => {
        if (node.nodeType === 3) {
          const value = node.nodeValue ?? '';
          if (value.includes('|')) {
            if (!delimiterOriginals.has(node)) {
              delimiterOriginals.set(node, value);
            }
            const next = (delimiterOriginals.get(node) ?? value).replaceAll('|', '');
            if (node.nodeValue !== next) {
              node.nodeValue = next;
              delimiterNodes.add(node);
            }
          }
          return;
        }
        for (const child of node.childNodes) {
          walk(child);
        }
      };
      for (const root of document.querySelectorAll<HTMLElement>(
        '.subline, .comhead, .yclinks',
      )) {
        walk(root);
      }
    };

    const applySubmissionRowspans = (active: boolean) => {
      if (!active) {
        for (const cell of rowspanCells) {
          const original = rowspanOriginals.get(cell);
          if (original === null || original === undefined) {
            cell.removeAttribute('rowspan');
          } else {
            cell.setAttribute('rowspan', original);
          }
        }
        rowspanCells.clear();
        for (const cell of hiddenCells) {
          const original = hiddenOriginals.get(cell);
          if (original === null || original === undefined) {
            cell.removeAttribute('hidden');
          } else {
            cell.setAttribute('hidden', original);
          }
        }
        hiddenCells.clear();
        return;
      }
      for (const row of document.querySelectorAll<HTMLTableRowElement>(
        'tr.athing.submission',
      )) {
        const next = row.nextElementSibling;
        if (!next || !isElement(next) || next.tagName !== 'TR') {
          continue;
        }
        const subtext = next.querySelector(':scope > td.subtext');
        const spacer = next.querySelector<HTMLTableCellElement>(':scope > td[colspan="2"]');
        const rank = row.querySelector<HTMLTableCellElement>(':scope > td.title:first-child');
        const vote = row.querySelector<HTMLTableCellElement>(':scope > td.votelinks');
        if (!subtext || !spacer || !rank || !vote) {
          continue;
        }
        for (const cell of [rank, vote]) {
          if (!rowspanCells.has(cell)) {
            rowspanCells.add(cell);
            rowspanOriginals.set(cell, cell.getAttribute('rowspan'));
          }
          if (cell.getAttribute('rowspan') !== '2') {
            cell.setAttribute('rowspan', '2');
          }
        }
        if (!hiddenCells.has(spacer)) {
          hiddenCells.add(spacer);
          hiddenOriginals.set(spacer, spacer.getAttribute('hidden'));
        }
        if (!spacer.hidden) {
          spacer.hidden = true;
        }
      }
    };

    const applyTransforms = (state: Settings) => {
      applyUserProfile(pageCustomizationsActive);
      applyChangePassword(pageCustomizationsActive);
      applySubmitPage(pageCustomizationsActive);
      setRankDots(state.original);
      setScoreText(!state.original);
      applySubmissionRowspans(!state.original);
      applyVoteIcons(!state.original);
      applyActionIcons(!state.original);
      applyCommentNavIcons(!state.original);
      applyThreadOrder(!state.original);
      applyQuoteParagraphs(!state.original);
      applyLoginLabels(!state.original);
      applyLoginError(!state.original);
      applyCreatorLabels(!state.original && !state.creator);
      applyCommentNameColors(!state.original);
      applyDownvotedTags(!state.original);
      applyDiscussMarkers(!state.original);
      setMetaDelimiters(!state.original);
      syncVoteState(!state.original);
    };

    const gatedTransforms = createGatedApply(applyTransforms);

    const applyTheme = (state: Settings) => {
      const root = document.documentElement;
      if (!root) {
        return;
      }
      styledRoot = root;
      pageCustomizationsActive = !state.original;
      if (!pageCustomizationsActive) {
        setHoveredSubmission(null);
      }
      applyPageSettings(root, state);
      setTooltipsEnabled(state.tooltips);
    };

    const scheduleTransforms = (state: Settings) => {
      if (!pageReady) {
        gatedTransforms.apply(state);
        return;
      }
      pendingApply = state;
      if (applyFrame !== 0) {
        return;
      }
      applyFrame = requestAnimationFrame(() => {
        applyFrame = 0;
        const next = pendingApply;
        pendingApply = null;
        if (destroyed || next === null) {
          return;
        }
        gatedTransforms.apply(next);
      });
    };

    const sync = createStorageSync({
      storage: {
        get: async (keys) => browser.storage.local.get([...keys]),
        set: async (patch) => {
          await browser.storage.local.set(patch);
        },
      },
      onChange: (state, unsaved) => {
        applyTheme(state);
        scheduleTransforms(state);
        drawer?.update(state, unsaved);
      },
    });

    // Apply the default dark palette before async storage resolves to avoid a flash.
    applyTheme(sync.getState());

    const mount = () => {
      if (destroyed || drawer || !document.body) {
        return;
      }
      drawer = mountDrawer({
        onChange: sync.updateLocal,
        onReset: sync.reset,
        onRetry: sync.retry,
      });
      const state = sync.getState();
      pageReady = true;
      applyTheme(state);
      gatedTransforms.markReady(state);
      drawer.update(state, sync.hasUnsaved());
    };

    const onDomReady = () => {
      mount();
    };

    const handleStorageChange = (changes: StorageChanges, areaName: string) => {
      sync.handleStorageChange(changes, areaName);
    };

    const onPageHide = () => {
      void sync.flushOnExit();
    };

    const detachTooltips = attachTooltips(document);

    const teardown = () => {
      if (destroyed) {
        return;
      }
      sync.destroy();
      destroyed = true;
      browser.storage.onChanged.removeListener(handleStorageChange);
      window.removeEventListener('pagehide', onPageHide);
      document.removeEventListener('DOMContentLoaded', onDomReady);
      if (styledRoot) {
        clearPageSettings(styledRoot);
      }
      setRankDots(true);
      setScoreText(false);
      applySubmissionRowspans(false);
      applyVoteIcons(false);
      applyActionIcons(false);
      applyCommentNavIcons(false);
      applyThreadOrder(false);
      applyQuoteParagraphs(false);
      applyLoginLabels(false);
      applyLoginError(false);
      applyCreatorLabels(false);
      applyCommentNameColors(false);
      applyDownvotedTags(false);
      applyDiscussMarkers(false);
      setMetaDelimiters(false);
      applyUserProfile(false);
      applyChangePassword(false);
      applySubmitPage(false);
      restoreVoteUi();
      setHoveredSubmission(null);
      if (hoverFrame !== 0) {
        cancelAnimationFrame(hoverFrame);
        hoverFrame = 0;
      }
      if (applyFrame !== 0) {
        cancelAnimationFrame(applyFrame);
        applyFrame = 0;
      }
      pendingApply = null;
      document.removeEventListener('click', handleVoteClick, true);
      document.removeEventListener('click', handleFavoriteClick, true);
      document.removeEventListener('click', handleCommentNavClick, true);
      document.removeEventListener('click', handleRowClick, true);
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseleave', handleMouseLeave);
      window.removeEventListener('scroll', scheduleHoveredSubmission);
      setTooltipsEnabled(false);
      detachTooltips();
      drawer?.destroy();
      drawer = null;
    };

    browser.storage.onChanged.addListener(handleStorageChange);
    window.addEventListener('pagehide', onPageHide);
    document.addEventListener('click', handleVoteClick, true);
    document.addEventListener('click', handleFavoriteClick, true);
    document.addEventListener('click', handleCommentNavClick, true);
    document.addEventListener('click', handleRowClick, true);
    document.addEventListener('mousemove', handleMouseMove, { passive: true });
    document.addEventListener('mouseleave', handleMouseLeave);
    window.addEventListener('scroll', scheduleHoveredSubmission, { passive: true });
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', onDomReady, { once: true });
    } else {
      onDomReady();
    }
    ctx.onInvalidated(teardown);

    if (destroyed) {
      return;
    }
    void sync.load();
  },
});
