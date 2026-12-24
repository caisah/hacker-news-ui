import { afterEach, describe, expect, test } from 'bun:test';
import { parseHTML } from 'linkedom';
import { attachTooltips, hideTooltip, positionTooltip, setTooltipsEnabled } from './tooltip';

const viewport = { height: 800, width: 1000 };
const target = { bottom: 340, left: 400, right: 440, top: 300 };
const tooltip = { height: 24, width: 100 };

describe('positionTooltip', () => {
  test('centers the tooltip above the target', () => {
    expect(positionTooltip(target, tooltip, viewport)).toEqual({ left: 370, top: 268 });
  });

  test('clamps the tooltip inside the horizontal viewport margins', () => {
    expect(
      positionTooltip({ ...target, left: 0, right: 44 }, tooltip, viewport).left,
    ).toBe(8);
    expect(
      positionTooltip({ ...target, left: 960, right: 1000 }, tooltip, viewport).left,
    ).toBe(892);
  });

  test('flips below the target when there is no room above', () => {
    expect(
      positionTooltip({ ...target, bottom: 44, top: 4 }, tooltip, viewport).top,
    ).toBe(52);
  });

  test('clamps the tooltip inside a short viewport', () => {
    expect(
      positionTooltip(
        { ...target, bottom: 50, top: 10 },
        tooltip,
        { height: 70, width: 1000 },
      ).top,
    ).toBe(38);
  });

  test('keeps an oversized tooltip at the top-left viewport margin', () => {
    expect(
      positionTooltip(target, { height: 900, width: 1200 }, viewport),
    ).toEqual({ left: 8, top: 8 });
  });
});

const wait = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

const fire = (target: EventTarget, type: string, relatedTarget?: EventTarget | null): void => {
  const event = new window.Event(type, { bubbles: true });
  if (relatedTarget !== undefined) {
    Object.defineProperty(event, 'relatedTarget', { value: relatedTarget });
  }
  target.dispatchEvent(event);
};

let restore = (): void => {};

const setup = (html: string) => {
  const parsed = parseHTML(html);
  const previousDocument = globalThis.document;
  const previousWindow = globalThis.window;
  const previousSetTimeout = globalThis.setTimeout;
  const previousDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'setTimeout');
  globalThis.document = parsed.document;
  globalThis.window = parsed;
  Object.defineProperty(parsed, 'innerHeight', { value: 800, configurable: true });
  Object.defineProperty(parsed, 'innerWidth', { value: 1000, configurable: true });
  const detach = attachTooltips(parsed.document);
  setTooltipsEnabled(true);
  restore = () => {
    globalThis.document = previousDocument;
    globalThis.window = previousWindow;
    if (previousDescriptor) {
      Object.defineProperty(globalThis, 'setTimeout', previousDescriptor);
    } else {
      globalThis.setTimeout = previousSetTimeout;
    }
  };
  return { document: parsed.document, detach };
};

describe('attachTooltips', () => {
  afterEach(() => {
    setTooltipsEnabled(false);
    hideTooltip();
    restore();
  });

  test('stays open while the pointer remains on the target instead of auto-hiding', async () => {
    const delays: Array<number> = [];
    const { document, detach } = setup(
      '<!doctype html><html><body><button id="b" data-hnui-tooltip="Refresh">go</button></body></html>',
    );
    const originalSetTimeout = globalThis.setTimeout;
    Object.defineProperty(globalThis, 'setTimeout', {
      configurable: true,
      writable: true,
      value: (callback: () => void, delay?: number) => {
        delays.push(delay ?? 0);
        return originalSetTimeout(callback, delay);
      },
    });

    const target = document.getElementById('b');
    if (!target) {
      throw new Error('missing target');
    }
    fire(target, 'pointerover');
    const host = document.querySelector<HTMLElement>('hn-ui-tooltip');
    expect(host?.hidden).toBe(false);
    expect(delays).toEqual([]);
    await wait(50);
    expect(host?.hidden).toBe(false);
    detach();
  });

  test('stays open when the pointer moves from the target onto the tooltip', async () => {
    const { document, detach } = setup(
      '<!doctype html><html><body><button id="b" data-hnui-tooltip="Refresh">go</button></body></html>',
    );
    const target = document.getElementById('b');
    if (!target) {
      throw new Error('missing target');
    }
    fire(target, 'pointerover');
    const host = document.querySelector<HTMLElement>('hn-ui-tooltip');
    if (!host) {
      throw new Error('missing tooltip host');
    }
    expect(host.hidden).toBe(false);

    fire(target, 'pointerout', host);
    fire(host, 'pointerover');
    await wait(220);
    expect(host.hidden).toBe(false);

    fire(host, 'pointerout', null);
    await wait(220);
    expect(host.hidden).toBe(true);
    detach();
  });

  test('only wires aria-describedby when the tooltip adds information beyond aria-label', () => {
    const { document, detach } = setup(
      '<!doctype html><html><body><button id="same" data-hnui-tooltip="Upvote" aria-label="Upvote">go</button><button id="more" data-hnui-tooltip="Toggle favorite" aria-label="Favorite">go</button></body></html>',
    );
    const same = document.getElementById('same');
    const more = document.getElementById('more');
    if (!same || !more) {
      throw new Error('missing targets');
    }
    fire(same, 'pointerover');
    expect(same.getAttribute('aria-describedby')).toBeNull();
    fire(same, 'pointerout', null);
    hideTooltip();
    fire(more, 'pointerover');
    expect(more.getAttribute('aria-describedby')).toBe('hnui-tooltip');
    hideTooltip();
    expect(more.getAttribute('aria-describedby')).toBeNull();
    detach();
  });
});
