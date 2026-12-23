import { describe, expect, test } from 'bun:test';
import { join } from 'node:path';

const readStyle = (name: string): Promise<string> =>
  Bun.file(join(import.meta.dir, name)).text();

const luminance = (hex: string): number => {
  const channels = [1, 3, 5].map((offset) => Number.parseInt(hex.slice(offset, offset + 2), 16) / 255);
  const [red, green, blue] = channels.map((channel) =>
    channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4,
  );
  if (red === undefined || green === undefined || blue === undefined) {
    throw new Error(`Invalid hex color: ${hex}`);
  }
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
};

const contrastRatio = (left: string, right: string): number => {
  const leftLuminance = luminance(left);
  const rightLuminance = luminance(right);
  const lighter = Math.max(leftLuminance, rightLuminance);
  const darker = Math.min(leftLuminance, rightLuminance);
  return (lighter + 0.05) / (darker + 0.05);
};

const token = (css: string, name: string): string => {
  const match = new RegExp(`${name}:\\s*(#[0-9a-f]{6})`, 'u').exec(css);
  if (!match?.[1]) {
    throw new Error(`Missing token ${name}`);
  }
  return match[1];
};

const ruleBlock = (css: string, selector: string): string => {
  const start = css.indexOf(`${selector} {`);
  const end = css.indexOf('}', start);
  return css.slice(start, end);
};

describe('drawer switch accessibility', () => {
  test('off-track boundary has at least 3:1 contrast against the panel background', async () => {
    const css = await readStyle('drawer.css');
    const panel = token(css, '--ui-bg');
    const boundary = token(css, '--ui-border-strong');
    expect(contrastRatio(panel, boundary)).toBeGreaterThanOrEqual(3);
    expect(css).toContain('border: 1px solid var(--ui-border-strong);');
  });

  test('light drawer theme keeps text, accent and control boundaries readable', async () => {
    const css = await readStyle('drawer.css');
    const light = ruleBlock(css, ":host([data-dark='false'])");
    const background = token(light, '--ui-bg');
    expect(contrastRatio(token(light, '--ui-text'), background)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(token(light, '--ui-text-muted'), background)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(token(light, '--ui-accent-soft'), background)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(token(light, '--ui-border-strong'), background)).toBeGreaterThanOrEqual(3);
    expect(ruleBlock(css, '.launcher')).toContain('background: var(--ui-launcher-bg);');
  });

  test('forced-colors rules preserve both off and on switch states', async () => {
    const css = await readStyle('drawer.css');
    const forced = /@media \(forced-colors: active\) \{[\s\S]*?\n\}/u.exec(css)?.[0] ?? '';
    expect(forced).toContain('.track');
    expect(forced).toContain('.switch input:checked + .track');
    expect(forced).toContain('HighlightText');
  });
});

describe('dark page accessibility', () => {
  test('scopes every dark rule under the theme attribute', async () => {
    const css = await readStyle('page.css');
    expect(css).not.toMatch(/html\[data-hnui-dark\]/u);
    expect(css).toContain('html[data-hnui-theme][data-hnui-dark]');
  });

  test('links never use underlines and reveal hover/focus details', async () => {
    const css = await readStyle('page.css');
    expect(css).not.toContain('text-decoration: underline');
    expect(css).toMatch(/html\[data-hnui-theme\] a \{\n {2}text-decoration: none;/u);
    expect(css).toMatch(/html\[data-hnui-theme\] a:hover \{\n {2}color: var\(--hnui-accent-soft\);\n {2}text-decoration: none;/u);
    expect(css).toMatch(
      /html\[data-hnui-theme\] #hnmain table:has\(tr\.athing\.submission\) \{\n {2}width: 100%;/u,
    );
    expect(css).toMatch(
      /html\[data-hnui-theme\] #hnmain :is\([\s\S]*?tr\.athing\.submission:hover[\s\S]*?\{\n {2}background-color: var\(--hnui-link-hover-bg\);/u,
    );
    expect(css).toMatch(/border-top-left-radius: 10px;/u);
    expect(css).toMatch(/border-bottom-left-radius: 10px;/u);
    expect(css).toMatch(/border-bottom-right-radius: 10px;/u);
    expect(css).toMatch(
      /html\[data-hnui-theme\] #hnmain tr\.spacer:has\(\+ tr\.athing\.submission\) \{\n {2}height: 18px !important;/u,
    );
    expect(css).toMatch(/a:focus-visible \{[\s\S]*?outline: 2px solid var\(--hnui-accent-soft\);/u);
    expect(css).toMatch(/html\[data-hnui-theme\] \.hnmore \{\n {2}text-decoration: none;/u);
    const subtextRule = /\.subtext a,\nhtml\[data-hnui-theme\] \.comhead a,\nhtml\[data-hnui-theme\] \.yclinks a \{([^}]*)\}/u.exec(
      css,
    )?.[1];
    expect(subtextRule).not.toContain('text-decoration: underline');
    expect(css).toMatch(/html\[data-hnui-theme\] \.subtext \.score \{\n {2}color: var\(--hnui-accent-soft\);/u);
    expect(css).toMatch(/html\[data-hnui-theme\] \.votearrow \{[\s\S]*?width: 30px !important;/u);
    expect(css).toMatch(/html\[data-hnui-theme\] \.votearrow \.hnui-vote-icon \{/u);
    expect(css).toMatch(
      /html\[data-hnui-theme\] #hnmain \.rank \{\n {2}display: inline-flex;\n {2}align-items: center;/u,
    );
    expect(css).toMatch(/--hnui-link-hover-bg: rgb\(31 35 40 \/ 0\.06\);/u);
    expect(css).toMatch(/--hnui-link-hover-bg: rgb\(255 255 255 \/ 0\.07\);/u);
    expect(css).toMatch(
      /html\[data-hnui-theme\] #hnmain tr\.athing\.submission > td\.votelinks \{\n {2}padding-right: 12px;\n\}/u,
    );
    expect(css).toContain("html[data-hnui-theme] [id^='unv_']");
  });

  test('renders the story URL block inline with tighter parentheses and a left margin', async () => {
    const css = await readStyle('page.css');
    expect(css).toMatch(
      /html\[data-hnui-theme\] \.titleline \.sitebit \{\n {2}display: inline-block;\n {2}margin-left: 6px;\n {2}column-gap: 0;\n\}/u,
    );
  });

  test('removes disabled details from flow permanently', async () => {
    const css = await readStyle('page.css');
    expect(css).toMatch(/html\[data-hnui-theme\]\[data-hnui-hide~='rank'\] #hnmain \.rank,/u);
    expect(css).toMatch(/html\[data-hnui-theme\]\[data-hnui-hide~='discuss'\] #hnmain \.hnui-discuss-link,\n/u);
    expect(css).toMatch(/html\[data-hnui-theme\]\[data-hnui-hide~='comments'\] #hnmain \.hnui-comments-link \{\n {2}display: none;/u);
    expect(css).toMatch(/html\[data-hnui-theme\]\[data-hnui-hide~='rank'\] #hnmain tr\.athing\.submission > td\.title:first-child \{\n {2}width: 0;/u);
    expect(css).toMatch(
      /html\[data-hnui-theme\]\[data-hnui-hide~='upvoteButton'\]:not\(\[data-hnui-hide~='rank'\]\) #hnmain tr\.athing\.submission > td\.title:first-child \{[\s\S]*?width: 46px;[\s\S]*?padding-right: 10px;/u,
    );
    expect(css).toMatch(/html\[data-hnui-theme\]\[data-hnui-hide~='upvoteButton'\] #hnmain \.votelinks > \* \{\n {2}display: none;/u);
    expect(css).not.toMatch(/data-hnui-hide~='past'\] #hnmain \.pagetop:hover/u);
    expect(css).not.toMatch(/html\[data-hnui-theme\]\[data-hnui-hide\] #hnmain :is\(/u);
  });

  test('keeps row spacing while extending the hover hit area vertically', async () => {
    const css = await readStyle('page.css');
    expect(css).toMatch(
      /html\[data-hnui-theme\] #hnmain \.athing\.submission \.title \{\n {2}padding-top: 4px;/u,
    );
    expect(css).toMatch(
      /html\[data-hnui-theme\] #hnmain \.subtext \{\n {2}padding-top: 2px;\n {2}padding-bottom: 5px;/u,
    );
    expect(css).toMatch(/box-shadow:\s*0 -6px 0 0 var\(--hnui-link-hover-bg\)/u);
    expect(css).toMatch(/tr\.athing\.submission\.hnui-hovered/u);
  });

  test('header hides delimiters and places the front-page date on its own dimmed line', async () => {
    const css = await readStyle('page.css');
    expect(css).toMatch(/html\[data-hnui-theme\] \.pagetop \{\n {2}display: block;\n {2}color: transparent;\n {2}font-size: 0;/u);
    expect(css).toMatch(
      /html\[data-hnui-theme\] \.pagetop font \{\n {2}display: block;[\s\S]*?color: #4a1c00;[\s\S]*?font-size: calc\(/u,
    );
  });

  test('headlines scale proportionally larger than body text', async () => {
    const css = await readStyle('page.css');
    expect(css).toMatch(/html\[data-hnui-theme\] \.titleline \{\n {2}font-size: 1\.15em;/u);
  });

  test('does not reserve space or shift the page layout for the launcher', async () => {
    const css = await readStyle('page.css');
    expect(css).not.toContain('data-hnui-launcher');
    expect(css).not.toContain('--hnui-launcher-space');
  });

  test('light background variants retain readable text contrast', async () => {
    const css = await readStyle('page.css');
    const base = 'html[data-hnui-theme]:not([data-hnui-dark])';
    const text = token(ruleBlock(css, base), '--hnui-text');
    const muted = token(ruleBlock(css, base), '--hnui-text-muted');
    const accent = token(ruleBlock(css, base), '--hnui-accent-soft');
    const backgrounds = [
      token(ruleBlock(css, base), '--hnui-bg'),
      ...['ink', 'slate', 'espresso'].map((id) =>
        token(ruleBlock(css, `${base}[data-hnui-bg='${id}']`), '--hnui-bg'),
      ),
    ];
    for (const background of backgrounds) {
      expect(contrastRatio(text, background)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(muted, background)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(accent, background)).toBeGreaterThanOrEqual(4.5);
    }
  });

  test('dark background variants retain readable text contrast', async () => {
    const css = await readStyle('page.css');
    const base = 'html[data-hnui-theme][data-hnui-dark]';
    const text = token(ruleBlock(css, base), '--hnui-text');
    const muted = token(ruleBlock(css, base), '--hnui-text-muted');
    const backgrounds = [
      token(ruleBlock(css, base), '--hnui-bg'),
      ...['ink', 'slate', 'espresso'].map((id) =>
        token(ruleBlock(css, `${base}[data-hnui-bg='${id}']`), '--hnui-bg'),
      ),
    ];
    for (const background of backgrounds) {
      expect(contrastRatio(text, background)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(muted, background)).toBeGreaterThanOrEqual(4.5);
    }
  });

  test('configures light swatches, larger sliders, step controls, font field and launcher inset', async () => {
    const drawer = await readStyle('drawer.css');
    for (const background of ['graphite', 'ink', 'slate', 'espresso']) {
      expect(drawer).toContain(
        `:host([data-dark='false']) .swatch[data-background='${background}'] .chip`,
      );
    }
    expect(drawer).toMatch(/\.select \{[\s\S]*?width: 100%;/u);
    expect(drawer).toMatch(/\.range \{[\s\S]*?height: 44px;/u);
    expect(drawer).toMatch(/::-webkit-slider-thumb \{[\s\S]*?width: 24px;[\s\S]*?height: 24px;/u);
    expect(drawer).toMatch(/\.step \{[\s\S]*?width: 44px;[\s\S]*?height: 44px;/u);
    expect(drawer).toMatch(/\.launcher \{[\s\S]*?position: absolute;[\s\S]*?top: 32px;[\s\S]*?right: 32px;/u);
  });
});
