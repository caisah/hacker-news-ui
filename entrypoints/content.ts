import '../src/page.css';
import { browser } from 'wxt/browser';
import { defineContentScript } from 'wxt/utils/define-content-script';

import { mountDrawer } from '../src/drawer';
import type { DrawerController } from '../src/drawer';
import { applyPageSettings, clearPageSettings } from '../src/page';
import type { Settings } from '../src/settings';
import { createStorageSync } from '../src/storage-sync';
import type { StorageChanges } from '../src/storage-sync';

const SVG_NS = 'http://www.w3.org/2000/svg';
const ROW_HOVER_EXTENSION = 6;
const isElement = (value: unknown): value is Element =>
  typeof value === 'object' &&
  value !== null &&
  'nodeType' in value &&
  value.nodeType === 1 &&
  'closest' in value;

const isTextNode = (value: Node): value is Text => value.nodeType === 3;

const findSubmissionAtPoint = (x: number, y: number): HTMLTableRowElement | null => {
  for (const row of document.querySelectorAll<HTMLTableRowElement>('tr.athing.submission')) {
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
  path.setAttribute('d', 'M12 4l7 7.5h-4.2V20H9.2v-8.5H5L12 4Z');
  path.setAttribute('fill', 'currentColor');
  svg.append(path);
  return svg;
};

const createActionIcon = (action: 'hide' | 'flag'): SVGSVGElement => {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  svg.classList.add('hnui-action-svg');
  const path = document.createElementNS(SVG_NS, 'path');
  if (action === 'hide') {
    path.setAttribute('d', 'M6 6l12 12M18 6 6 18');
  } else {
    path.setAttribute('d', 'M6 3v18M6 4h11l-2.2 4L17 12H6');
  }
  path.setAttribute('fill', 'none');
  path.setAttribute('stroke', 'currentColor');
  path.setAttribute('stroke-width', '2');
  path.setAttribute('stroke-linecap', 'round');
  path.setAttribute('stroke-linejoin', 'round');
  svg.append(path);
  return svg;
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
    const pendingVotes = new WeakSet<HTMLAnchorElement>();
    const actionOriginals = new WeakMap<
      HTMLAnchorElement,
      { text: string; title: string | null; aria: string | null }
    >();
    const actionAnchors = new Set<HTMLAnchorElement>();
    const discussAnchors = new Set<HTMLAnchorElement>();
    const commentAnchors = new Set<HTMLAnchorElement>();
    const creatorLabelWraps = new Map<HTMLSpanElement, Text>();
    const rowspanCells = new Set<HTMLTableCellElement>();
    const rowspanOriginals = new WeakMap<HTMLTableCellElement, string | null>();
    const hiddenCells = new Set<HTMLTableCellElement>();
    const hiddenOriginals = new WeakMap<HTMLTableCellElement, string | null>();
    const delimiterOriginals = new WeakMap<Node, string>();
    const delimiterNodes = new Set<Node>();
    let pageCustomizationsActive = true;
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
      anchor.classList.toggle('hnui-voted', voted);
      anchor.setAttribute('aria-label', voted ? 'Unvote' : 'Upvote');
      const arrow = anchor.querySelector<HTMLElement>('.votearrow');
      if (!arrow) {
        return;
      }
      if (!voteArrowTitles.has(arrow)) {
        voteArrowTitles.set(arrow, arrow.getAttribute('title'));
      }
      arrow.setAttribute('title', voted ? 'Unvote' : 'Upvote');
    };

    const restoreVoteUi = () => {
      for (const anchor of document.querySelectorAll<HTMLAnchorElement>('a[id^="up_"]')) {
        anchor.classList.remove('hnui-voted');
        anchor.removeAttribute('aria-label');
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
          anchor.classList.contains('hnui-voted') ||
          anchor.classList.contains('nosee') ||
          anchor.closest('.votelinks')?.classList.contains('nosee') === true ||
          Boolean(unvote?.querySelector('a'));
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
      if (!anchor || pendingVotes.has(anchor)) {
        return;
      }
      const url = new URL(anchor.href, location.href);
      const wasVoted = anchor.classList.contains('hnui-voted');
      url.searchParams.set('how', wasVoted ? 'un' : 'up');
      url.searchParams.set('js', 't');
      event.preventDefault();
      event.stopPropagation();
      pendingVotes.add(anchor);
      setVoteState(anchor, !wasVoted);
      void fetch(url, { credentials: 'same-origin' })
        .then((response) => {
          if (!response.ok) {
            throw new Error('Vote request failed');
          }
        })
        .catch(() => {
          if (anchor.isConnected) {
            setVoteState(anchor, wasVoted);
          }
        })
        .finally(() => {
          pendingVotes.delete(anchor);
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
          anchor.classList.remove('hnui-action-icon');
          anchor.removeAttribute('data-hnui-action');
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
        }
        actionAnchors.clear();
        return;
      }
      for (const anchor of document.querySelectorAll<HTMLAnchorElement>('a')) {
        if (anchor.classList.contains('hnui-action-icon')) {
          continue;
        }
        const url = new URL(anchor.href, location.href);
        let action: 'hide' | 'flag' | null = null;
        if (url.origin === location.origin) {
          if (url.pathname === '/hide') {
            action = 'hide';
          } else if (url.pathname === '/flag') {
            action = 'flag';
          }
        }
        if (!action && anchor.closest('.subline, .comhead, .navs')) {
          const text = (anchor.textContent ?? '').trim().toLowerCase();
          if (text === 'hide' || text === 'flag') {
            action = text;
          }
        }
        if (!action) {
          continue;
        }
        actionOriginals.set(anchor, {
          text: anchor.textContent ?? '',
          title: anchor.getAttribute('title'),
          aria: anchor.getAttribute('aria-label'),
        });
        anchor.classList.add('hnui-action-icon');
        anchor.setAttribute('data-hnui-action', action);
        anchor.textContent = '';
        anchor.append(createActionIcon(action));
        anchor.setAttribute('title', action);
        anchor.setAttribute('aria-label', action);
        actionAnchors.add(anchor);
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
      let submission: HTMLTableRowElement | null = null;
      if (clickedRow?.matches('tr.athing.submission')) {
        submission = clickedRow;
      } else if (clickedRow?.querySelector(':scope > td.subtext')) {
        const previous = clickedRow.previousElementSibling;
        if (previous && isElement(previous)) {
          submission = previous.closest<HTMLTableRowElement>('tr.athing.submission');
        }
      }
      if (!submission) {
        submission = findSubmissionAtPoint(event.clientX, event.clientY);
      }
      if (!submission || !/^\d+$/u.test(submission.id)) {
        return;
      }
      event.preventDefault();
      location.assign(`item?id=${submission.id}`);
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

    const applyPage = (state: Settings) => {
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
      setRankDots(state.original);
      setScoreText(!state.original);
      applySubmissionRowspans(!state.original);
      applyVoteIcons(!state.original);
      applyActionIcons(!state.original);
      applyCreatorLabels(!state.original && !state.creator);
      applyDiscussMarkers(!state.original);
      setMetaDelimiters(!state.original);
      syncVoteState(!state.original);
    };

    const sync = createStorageSync({
      storage: {
        get: async (keys) => browser.storage.local.get([...keys]),
        set: async (patch) => {
          await browser.storage.local.set(patch);
        },
      },
      onChange: (state, unsaved) => {
        applyPage(state);
        drawer?.update(state, unsaved);
      },
    });

    // Apply the default dark palette before async storage resolves to avoid a flash.
    applyPage(sync.getState());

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
      applyPage(state);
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
      applyCreatorLabels(false);
      applyDiscussMarkers(false);
      setMetaDelimiters(false);
      restoreVoteUi();
      setHoveredSubmission(null);
      if (hoverFrame !== 0) {
        cancelAnimationFrame(hoverFrame);
        hoverFrame = 0;
      }
      document.removeEventListener('click', handleVoteClick, true);
      document.removeEventListener('click', handleRowClick, true);
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseleave', handleMouseLeave);
      window.removeEventListener('scroll', scheduleHoveredSubmission);
      drawer?.destroy();
      drawer = null;
    };

    browser.storage.onChanged.addListener(handleStorageChange);
    window.addEventListener('pagehide', onPageHide);
    document.addEventListener('click', handleVoteClick, true);
    document.addEventListener('click', handleRowClick, true);
    document.addEventListener('mousemove', handleMouseMove, { passive: true });
    document.addEventListener('mouseleave', handleMouseLeave);
    window.addEventListener('scroll', scheduleHoveredSubmission, { passive: true });
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', onDomReady, { once: true });
    }
    ctx.onInvalidated(teardown);

    if (destroyed) {
      return;
    }
    if (document.readyState !== 'loading') {
      mount();
    }
    void sync.load();
  },
});
