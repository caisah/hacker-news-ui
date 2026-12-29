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

describe('drawer tabs', () => {
  test('places details and comments configs in separate tabs after typography', async () => {
    const source = await Bun.file(join(import.meta.dir, 'drawer.ts')).text();
    const css = await readStyle('drawer.css');
    const typography = source.indexOf('Typography');
    const tabs = source.indexOf('role="tablist"');
    expect(typography).toBeGreaterThan(-1);
    expect(tabs).toBeGreaterThan(typography);
    expect(source).toContain('role="tab" id="hnui-tab-details" aria-controls="hnui-panel-details"');
    expect(source).toContain('role="tab" id="hnui-tab-comments" aria-controls="hnui-panel-comments"');
    expect(source).toMatch(/id="hnui-panel-comments"[^>]*hidden/u);
    expect(css).toMatch(/\.tabpanel\[hidden\] \{\n {2}display: none;/u);
  });
});

describe('tooltip accessibility', () => {
  test('keeps tooltip text readable and supports forced colors', async () => {
    const css = await Bun.file(join(import.meta.dir, 'tooltip.css')).text();
    expect(contrastRatio(token(css, 'background'), token(css, 'color'))).toBeGreaterThanOrEqual(4.5);
    expect(css).toContain('@media (forced-colors: active)');
    expect(css).toContain('CanvasText');
  });
});

describe('dark page accessibility', () => {
  test('scopes every dark rule under the theme attribute', async () => {
    const css = await readStyle('page.css');
    expect(css).not.toMatch(/html\[data-hnui-dark\]/u);
    expect(css).toContain('html[data-hnui-theme][data-hnui-dark]');
  });

  test('keeps prose links visibly underlined while navigation links stay uncluttered', async () => {
    const css = await readStyle('page.css');
    expect(css).toMatch(/html\[data-hnui-theme\] a \{\n {2}text-decoration: none;/u);
    expect(css).toMatch(/html\[data-hnui-theme\] a:hover \{\n {2}color: var\(--hnui-accent-soft\);\n {2}text-decoration: none;/u);
    expect(css).toMatch(
      /html\[data-hnui-theme\] \.comment a,\nhtml\[data-hnui-theme\] \.commtext a \{\n {2}color: var\(--hnui-link\);\n {2}text-decoration: underline;\n {2}text-underline-offset: 2px;\n\}/u,
    );
    expect(css).toMatch(
      /html\[data-hnui-theme\] \.toptext a,\nhtml\[data-hnui-theme\] \.default:not\(:has\(\.comment\)\) p a \{\n {2}color: var\(--hnui-accent-soft\);\n {2}text-decoration: underline;/u,
    );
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
    expect(css).toMatch(
      /html\[data-hnui-theme\]\[op='newcomments'\] \.votearrow \{\n {2}width: 22px !important;\n {2}height: 22px !important;\n\}/u,
    );
    expect(css).toMatch(
      /html\[data-hnui-theme\]\[op='newcomments'\] #hnmain tr\.athing:not\(\.comtr\):not\(:has\(\.comtr\)\):has\(td\.default \.comhead\):has\(\.hnui-action-icon\) td\.votelinks center \{\n {2}height: 28px;\n\}/u,
    );
    expect(css).toMatch(/html\[data-hnui-theme\] \.votearrow \.hnui-vote-icon \{/u);
    expect(css).toMatch(
      /html\[data-hnui-theme\] #hnmain \.rank \{\n {2}display: inline-flex;\n {2}align-items: center;/u,
    );
    expect(css).toMatch(/--hnui-link-hover-bg: rgb\(31 35 40 \/ 0\.06\);/u);
    expect(css).toMatch(/--hnui-link-hover-bg: rgb\(255 255 255 \/ 0\.07\);/u);
    expect(css).not.toContain('--hnui-row-hover-bg');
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

  test('darkens the story domain label on hover and keyboard focus with an accessible chip background', async () => {
    const css = await readStyle('page.css');
    const light = ruleBlock(css, 'html[data-hnui-theme]:not([data-hnui-dark])');
    const dark = ruleBlock(css, 'html[data-hnui-theme][data-hnui-dark]');
    for (const theme of [light, dark]) {
      const hover = token(theme, '--hnui-sitestr-hover');
      expect(luminance(hover)).toBeLessThan(luminance(token(theme, '--hnui-text-muted')));
      expect(contrastRatio(hover, token(theme, '--hnui-sitestr-hover-bg'))).toBeGreaterThanOrEqual(4.5);
    }
    expect(css).toMatch(
      /html\[data-hnui-theme\] \.titleline \.sitebit:hover \.sitestr,\nhtml\[data-hnui-theme\] \.titleline \.sitebit a:focus-visible \.sitestr \{\n {2}color: var\(--hnui-sitestr-hover\);\n {2}background-color: var\(--hnui-sitestr-hover-bg\);\n {2}border-radius: 3px;\n\}/u,
    );
  });

  test('keeps topic header title and action colors stable on hover', async () => {
    const css = await readStyle('page.css');
    expect(css).toMatch(
      /html\[data-hnui-theme\] #hnmain \.fatitem tr\.athing\.submission:hover > td,\nhtml\[data-hnui-theme\] #hnmain \.fatitem tr\.athing\.submission:hover \+ tr > td,\nhtml\[data-hnui-theme\] #hnmain \.fatitem tr\.athing\.submission \+ tr:hover > td,\nhtml\[data-hnui-theme\] #hnmain \.fatitem tr\.athing\.submission:has\(\+ tr:hover\) > td \{\n {2}background-color: transparent !important;\n {2}box-shadow: none !important;\n\}/u,
    );
    expect(css).toMatch(
      /html\[data-hnui-theme\] \.fatitem \.titleline a:hover \{\n {2}color: var\(--hnui-link\);\n\}/u,
    );
    expect(css).toMatch(
      /html\[data-hnui-theme\] \.fatitem \.titleline a:visited:hover \{\n {2}color: var\(--hnui-visited\);\n\}/u,
    );
    expect(css).toMatch(
      /html\[data-hnui-theme\] \.subtext a:hover,[\s\S]*?\{\n {2}color: var\(--hnui-accent-soft\);\n {2}background-color: var\(--hnui-link-hover-bg\);\n {2}border-radius: 3px;\n\}/u,
    );
  });

  test('colors the selected favorite star with the theme accent', async () => {
    const css = await readStyle('page.css');
    expect(css).toMatch(
      /html\[data-hnui-theme\] \.subline \.hnui-action-icon\.hnui-favorited,[\s\S]*?\{\n {2}color: var\(--hnui-accent-soft\);\n\}/u,
    );
  });

  test('keeps action icon clicks on the anchor and keeps 24px targets', async () => {
    const css = await readStyle('page.css');
    const actionIcon = ruleBlock(
      css,
      'html[data-hnui-theme] .subline .hnui-action-icon,\nhtml[data-hnui-theme] .comhead .hnui-action-icon',
    );
    expect(actionIcon).toContain('min-width: 24px;');
    expect(actionIcon).toContain('min-height: 24px;');
    expect(css).toMatch(
      /html\[data-hnui-theme\] \.hnui-action-icon svg \{\n {2}display: block;\n {2}width: 1em;\n {2}height: 1em;\n {2}pointer-events: none;\n\}/u,
    );
  });

  test('aligns comment vote arrows with the author line and styles comment nav icons', async () => {
    const css = await readStyle('page.css');
    expect(css).toMatch(
      /html\[data-hnui-theme\] #hnmain tr\.athing\.comtr \.votelinks \{\n {2}width: 1%;\n {2}vertical-align: top;\n\}/u,
    );
    expect(css).toMatch(
      /html\[data-hnui-theme\] #hnmain tr\.athing\.comtr \.votelinks center \{\n {2}min-height: 0;\n {2}height: 49px;\n\}/u,
    );
    expect(css).toMatch(
      /html\[data-hnui-theme\] #hnmain tr\.athing\.comtr:not\(:has\(\.hnui-nav-icon\)\) \.votelinks center \{\n {2}height: 25px;\n\}/u,
    );
    expect(css).toMatch(
      /html\[data-hnui-theme\] #hnmain tr:not\(\.comtr\):not\(\.comtr tr\):not\(:has\(\.comtr\)\):has\(td\.default \.comhead\) td\.votelinks center \{\n {2}min-height: 0;\n {2}height: 25px;\n\}/u,
    );
    expect(css).toMatch(
      /html\[data-hnui-theme\] \.comtr \.navs \.hnui-nav-icon \{\n {2}display: inline-flex;\n {2}align-items: center;\n {2}gap: 3px;/u,
    );
    expect(css).toMatch(
      /html\[data-hnui-theme\] \.comtr \.navs \.hnui-nav-svg \{\n {2}display: block;\n {2}width: 24px;\n {2}height: 24px;\n {2}pointer-events: none;\n\}/u,
    );
  });

  test('shows comment vote arrows only on action hover, focus or voted state', async () => {
    const css = await readStyle('page.css');
    expect(css).toMatch(
      /@media \(hover: hover\) \{\n {2}html\[data-hnui-theme\] #hnmain tr\.athing\.comtr \.votelinks,[\s\S]*?\{\n {4}opacity: 0;\n {2}\}/u,
    );
    expect(css).toMatch(
      /html\[data-hnui-theme\] #hnmain tr\.athing\.comtr:has\(\.comhead:hover\) \.votelinks,\n {2}html\[data-hnui-theme\] #hnmain tr\.athing\.comtr:has\(\.votelinks:hover\) \.votelinks,\n {2}html\[data-hnui-theme\] #hnmain tr\.athing\.comtr:has\(\.comhead:focus-within\) \.votelinks,[\s\S]*?\{\n {4}opacity: 1;\n {2}\}/u,
    );
    expect(css).not.toMatch(/tr\.athing\.comtr:hover \.votelinks/u);
    expect(css).toMatch(/tr\.athing\.comtr:has\(\.hnui-voted\) \.votelinks,/u);
  });

  test('uses quiet neutral buttons with soft borders and bounded form controls', async () => {
    const css = await readStyle('page.css');
    expect(css).not.toContain('--hnui-border');
    expect(css).not.toContain('--hnui-accent-hover');
    expect(css).toMatch(
      /html\[data-hnui-theme\] input:not\(\[type='checkbox'\]\)[^\n]*\nhtml\[data-hnui-theme\] textarea,\nhtml\[data-hnui-theme\] select,\nhtml\[data-hnui-theme\] button \{\n {2}box-sizing: border-box;\n {2}max-width: 100%;\n {2}min-height: 44px;\n {2}padding: 9px 12px;\n {2}border: 1px solid var\(--hnui-field-border\);\n {2}border-radius: 12px;/u,
    );
    expect(css).toMatch(
      /html\[data-hnui-theme\] input\[type='submit'\],\nhtml\[data-hnui-theme\] input\[type='button'\],\nhtml\[data-hnui-theme\] input\[type='reset'\] \{[\s\S]*?border: 1px solid var\(--hnui-button-border\);[\s\S]*?border-radius: 12px;[\s\S]*?background-color: var\(--hnui-surface\);[\s\S]*?box-shadow: 0 2px 10px rgb\(0 0 0 \/ 0\.[0-9]+\);[\s\S]*?text-transform: capitalize;/u,
    );
    expect(css).toMatch(
      /html\[data-hnui-theme\] input\[type='submit'\]:hover,\nhtml\[data-hnui-theme\] input\[type='button'\]:hover,\nhtml\[data-hnui-theme\] input\[type='reset'\]:hover \{\n {2}background-color: var\(--hnui-surface\);\n {2}color: var\(--hnui-accent-soft\);\n {2}border-color: var\(--hnui-button-border-hover\);\n {2}box-shadow: 0 4px 14px rgb\(0 0 0 \/ 0\.[0-9]+\);/u,
    );
    expect(css).not.toContain('background-color: var(--hnui-accent);');
    expect(css).toMatch(
      /html\[data-hnui-theme\] button \{\n {2}min-height: 44px;\n {2}padding: 8px 16px;\n {2}border: 1px solid var\(--hnui-button-border\);[\s\S]*?text-transform: capitalize;/u,
    );
    expect(css).toMatch(
      /html\[data-hnui-theme\] button:hover \{\n {2}background-color: var\(--hnui-surface\);\n {2}color: var\(--hnui-accent-soft\);\n {2}border-color: var\(--hnui-button-border-hover\);\n {2}box-shadow:/u,
    );
  });

  test('renders a larger vote arrow for story titles only', async () => {
    const css = await readStyle('page.css');
    expect(css).toMatch(
      /html\[data-hnui-theme\] #hnmain tr\.athing\.submission \.votearrow \{\n {2}width: 44px !important;\n {2}height: 44px !important;\n\}/u,
    );
    expect(css).toMatch(
      /html\[data-hnui-theme\] #hnmain #bigbox tr\.athing\.submission \.votearrow \{\n {2}width: 30px !important;\n {2}height: 30px !important;\n\}/u,
    );
  });

  test('removes disabled details from flow permanently', async () => {
    const css = await readStyle('page.css');
    expect(css).toMatch(/html\[data-hnui-theme\]\[data-hnui-hide~='rank'\] #hnmain \.rank,/u);
    expect(css).toMatch(/html\[data-hnui-theme\]\[data-hnui-hide~='discuss'\] #hnmain \.hnui-discuss-link,\n/u);
    expect(css).toMatch(/html\[data-hnui-theme\]\[data-hnui-hide~='comments'\] #hnmain \.hnui-comments-link \{\n {2}display: none;/u);
    expect(css).toMatch(/html\[data-hnui-theme\]\[data-hnui-hide~='rank'\] #hnmain tr\.athing\.submission > td\.title:first-child \{\n {2}width: 0;/u);
    expect(css).toMatch(/html\[data-hnui-theme\]\[op='item'\] #hnmain tr\.athing\.submission > td\.title:first-child \{\n {2}width: 0;/u);
    expect(css).toMatch(
      /html\[data-hnui-theme\]\[data-hnui-hide~='upvoteButton'\]:not\(\[data-hnui-hide~='rank'\]\) #hnmain tr\.athing\.submission > td\.title:first-child \{[\s\S]*?width: 46px;[\s\S]*?padding-right: 10px;/u,
    );
    expect(css).toMatch(/html\[data-hnui-theme\]\[data-hnui-hide~='upvoteButton'\] #hnmain tr\.athing\.submission \.votelinks > \* \{\n {2}display: none;/u);
    expect(css).toMatch(/html\[data-hnui-theme\]\[data-hnui-hide~='past'\] #hnmain \.hnui-action-icon\[data-hnui-action='past'\],/u);
    expect(css).not.toMatch(/data-hnui-hide~='past'\] #hnmain \.pagetop:hover/u);
    expect(css).not.toMatch(/html\[data-hnui-theme\]\[data-hnui-hide\] #hnmain :is\(/u);
  });

  test('scopes submission and comment visibility to their own rows', async () => {
    const css = await readStyle('page.css');
    expect(css).toMatch(/html\[data-hnui-theme\]\[data-hnui-hide~='creator'\] #hnmain \.subline a\[href\*='user\?id='\],/u);
    expect(css).not.toMatch(/data-hnui-hide~='creator'\][^,]*\.comhead/u);
    expect(css).toMatch(/html\[data-hnui-theme\]\[data-hnui-hide~='commentName'\] #hnmain \.comhead a\[href\*='user\?id='\],/u);
    expect(css).toMatch(/html\[data-hnui-theme\]\[data-hnui-hide~='commentTime'\] #hnmain \.comhead \.age,/u);
    expect(css).toMatch(/html\[data-hnui-theme\]\[data-hnui-hide~='commentNext'\] #hnmain \.comtr \.navs \.hnui-nav-next,/u);
    expect(css).toMatch(/html\[data-hnui-theme\]\[data-hnui-hide~='commentPrevious'\] #hnmain \.comtr \.navs \.hnui-nav-prev,/u);
    expect(css).toMatch(/html\[data-hnui-theme\]\[data-hnui-hide~='commentCollapse'\] #hnmain \.comtr:not\(\.coll\) \.navs \.hnui-nav-toggle \{\n {2}display: none;/u);
    expect(css).toMatch(/html\[data-hnui-theme\]\[data-hnui-hide~='commentUpvotes'\] #hnmain tr\.athing\.comtr \.votelinks > \*/u);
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
    expect(css).toMatch(
      /\) > td\[rowspan\] \{\n {2}box-shadow:\n {4}0 -6px 0 0 var\(--hnui-link-hover-bg\),\n {4}0 6px 0 0 var\(--hnui-link-hover-bg\);/u,
    );
    expect(css).toMatch(
      /\) > td:first-child\[rowspan\] \{\n {2}border-bottom-left-radius: 10px;/u,
    );
    expect(css).not.toMatch(
      /> td:first-child\[rowspan\] \{\n {2}border-top-left-radius: 10px;\n {2}border-bottom-left-radius: 10px;/u,
    );
    expect(css).toMatch(/tr\.athing\.submission\.hnui-hovered/u);
  });

  test('rounds the left hover edge when Rank or Rank and Upvote button are hidden', async () => {
    const css = await readStyle('page.css');
    expect(css).toMatch(
      /html\[data-hnui-theme\]\[data-hnui-hide~='rank'\] #hnmain :is\([\s\S]*?\) > td\.votelinks \{\n {2}border-top-left-radius: 10px;\n {2}border-bottom-left-radius: 10px;\n\}/u,
    );
    expect(css).toMatch(
      /html\[data-hnui-theme\]\[data-hnui-hide~='rank'\] #hnmain :is\([\s\S]*?\) > td:nth-child\(2\):not\(\.votelinks\) \{\n {2}border-top-left-radius: 10px;\n\}/u,
    );
    expect(css).toMatch(
      /html\[data-hnui-theme\]\[data-hnui-hide~='rank'\]\[data-hnui-hide~='upvoteButton'\] #hnmain :is\([\s\S]*?\) > td\.title:last-child \{\n {2}border-top-left-radius: 10px;\n\}/u,
    );
    expect(css).toMatch(
      /html\[data-hnui-theme\]\[data-hnui-hide~='rank'\]\[data-hnui-hide~='upvoteButton'\] #hnmain :is\([\s\S]*?\) > td\.subtext \{\n {2}border-bottom-left-radius: 10px;\n\}/u,
    );
  });

  test('header hides delimiters and places the front-page date on its own dimmed line', async () => {
    const css = await readStyle('page.css');
    expect(css).toMatch(/html\[data-hnui-theme\] \.pagetop \{\n {2}display: block;\n {2}color: transparent;\n {2}font-size: 0;/u);
    expect(css).toMatch(
      /html\[data-hnui-theme\] \.pagetop font \{\n {2}display: block;[\s\S]*?color: var\(--hnui-on-accent-muted\);[\s\S]*?font-size: calc\(/u,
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
    const surfaces = [
      token(ruleBlock(css, base), '--hnui-surface'),
      ...['ink', 'slate', 'espresso'].map((id) =>
        token(ruleBlock(css, `${base}[data-hnui-bg='${id}']`), '--hnui-surface'),
      ),
    ];
    for (const background of backgrounds) {
      expect(contrastRatio(text, background)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(muted, background)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(accent, background)).toBeGreaterThanOrEqual(4.5);
    }
    for (const surface of surfaces) {
      expect(contrastRatio(text, surface)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(muted, surface)).toBeGreaterThanOrEqual(4.5);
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
    const surfaces = [
      token(ruleBlock(css, base), '--hnui-surface'),
      ...['ink', 'slate', 'espresso'].map((id) =>
        token(ruleBlock(css, `${base}[data-hnui-bg='${id}']`), '--hnui-surface'),
      ),
    ];
    for (const background of backgrounds) {
      expect(contrastRatio(text, background)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(muted, background)).toBeGreaterThanOrEqual(4.5);
    }
    for (const surface of surfaces) {
      expect(contrastRatio(text, surface)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(muted, surface)).toBeGreaterThanOrEqual(4.5);
    }
  });

  test('form field borders stay at least 3:1 against page and card surfaces on every preset', async () => {
    const css = await readStyle('page.css');
    const border = token(ruleBlock(css, 'html[data-hnui-theme]'), '--hnui-field-border');
    const light = 'html[data-hnui-theme]:not([data-hnui-dark])';
    const dark = 'html[data-hnui-theme][data-hnui-dark]';
    for (const base of [light, dark]) {
      const presets = [base, ...['ink', 'slate', 'espresso'].map((id) => `${base}[data-hnui-bg='${id}']`)];
      for (const preset of presets) {
        const block = ruleBlock(css, preset);
        expect(contrastRatio(border, token(block, '--hnui-bg'))).toBeGreaterThanOrEqual(3);
        expect(contrastRatio(border, token(block, '--hnui-surface'))).toBeGreaterThanOrEqual(3);
      }
    }
  });

  test('styles the login page as a scoped split card with a readable quiet action', async () => {
    const css = await readStyle('page.css');
    expect(css).toContain("html[data-hnui-theme][data-hnui-bg]:not(:has(#hnmain)):has(> body > form > input[name='creating']) body");
    expect(css).toContain("body > b[data-hnui-login-heading='login']");
    expect(css).toContain("body > b[data-hnui-login-heading='create']");
    expect(css).not.toContain('body > b:nth-of-type');
    expect(css).toMatch(/grid-template-areas:\n {4}'brand brand'\n {4}'loginHeading createHeading'/u);
    expect(css).toMatch(/\n {4}'loginError \.'\n {4}'forgot \.';/u);
    expect(css).toMatch(/@media \(max-width: 720px\) \{[\s\S]*?'loginHeading'[\s\S]*?'createHeading'/u);
    const submit = ruleBlock(
      css,
      "html[data-hnui-theme][data-hnui-bg]:not(:has(#hnmain)):has(> body > form > input[name='creating']) body > form > input[type='submit']",
    );
    expect(submit).toContain('border: 1px solid var(--hnui-button-border);');
    expect(submit).toContain('background-color: var(--hnui-surface);');
    expect(submit).toContain('color: var(--hnui-text);');
    const light = ruleBlock(css, 'html[data-hnui-theme]:not([data-hnui-dark])');
    const dark = ruleBlock(css, 'html[data-hnui-theme][data-hnui-dark]');
    expect(contrastRatio(token(light, '--hnui-text'), token(light, '--hnui-surface'))).toBeGreaterThanOrEqual(4.5);
    expect(css).toContain('body .hnui-login-error {\n  color: var(--hnui-error);');
    expect(contrastRatio(token(light, '--hnui-error'), token(light, '--hnui-surface'))).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(token(dark, '--hnui-error'), token(dark, '--hnui-surface'))).toBeGreaterThanOrEqual(4.5);
  });

  test('styles the change password page as a centered card with bounded fields', async () => {
    const css = await readStyle('page.css');
    expect(css).toMatch(
      /html\[data-hnui-theme\] \[data-hnui-form-page\] \{\n {2}box-sizing: border-box;\n {2}width: 100%;\n {2}margin: 8px auto 0;/u,
    );
    expect(css).toMatch(/html\[data-hnui-theme\] \[data-hnui-changepw\] \{\n {2}max-width: 520px;\n\}/u);
    expect(css).toMatch(
      /html\[data-hnui-theme\] \[data-hnui-changepw\]::before \{\n {2}content: 'Change password';\n\}/u,
    );
    expect(css).toMatch(
      /html\[data-hnui-theme\] #hnmain \[data-hnui-form-page\] input:not\(\[type='hidden'\]\):not\(\[type='submit'\]\) \{[\s\S]*?border: 1px solid var\(--hnui-field-border\);[\s\S]*?background-color: var\(--hnui-bg\);/u,
    );
    const submit = ruleBlock(
      css,
      "html[data-hnui-theme] [data-hnui-form-page] input[type='submit']",
    );
    expect(submit).toContain('border: 1px solid var(--hnui-button-border);');
    expect(submit).toContain('background-color: var(--hnui-surface);');
    expect(submit).toContain('color: var(--hnui-text);');
    expect(
      contrastRatio(
        token(ruleBlock(css, 'html[data-hnui-theme]:not([data-hnui-dark])'), '--hnui-text'),
        token(ruleBlock(css, 'html[data-hnui-theme]:not([data-hnui-dark])'), '--hnui-surface'),
      ),
    ).toBeGreaterThanOrEqual(4.5);
  });

  test('styles the submit page as a centered card with bounded fields and notes', async () => {
    const css = await readStyle('page.css');
    expect(css).toMatch(/html\[data-hnui-theme\] \[data-hnui-submit-page\] \{\n {2}max-width: 760px;\n\}/u);
    expect(css).toMatch(
      /html\[data-hnui-theme\] \[data-hnui-submit-page\]::before \{\n {2}content: 'Submit';\n\}/u,
    );
    expect(css).toMatch(
      /html\[data-hnui-theme\] \[data-hnui-submit-page\] textarea \{\n {2}box-sizing: border-box;\n {2}display: block;\n {2}width: 100%;\n {2}min-height: 132px;/u,
    );
    expect(css).toContain('[data-hnui-submit-page] tr[data-hnui-submit-or]');
    expect(css).toContain('[data-hnui-submit-page] tr[data-hnui-submit-note]');
    expect(css).toContain('[data-hnui-submit-page] tr[data-hnui-submit-action]');
  });

  test('styles the logged-in profile edit form with profile card patterns', async () => {
    const css = await readStyle('page.css');
    expect(css).toContain("table[data-hnui-profile] tr[data-hnui-field='email']");
    expect(css).toContain('tr[data-hnui-profile-action]');
    expect(css).not.toMatch(/table\[data-hnui-profile\][^\n]*tr\[data-hnui-action\]/u);
    expect(css).toMatch(
      /table\[data-hnui-profile\] tr:is\([\s\S]*?\[data-hnui-field='delay'\][\s\S]*?\) :is\(input, select\) \{\n {2}box-sizing: border-box;\n {2}width: 100%;\n {2}min-height: 44px;\n {2}padding: 9px 12px;/u,
    );
    expect(css).toMatch(
      /table\[data-hnui-profile\] tr:is\([\s\S]*?\[data-hnui-field='delay'\][\s\S]*?\) select \{\n {2}padding-right: 34px;\n\}/u,
    );
    expect(css).toMatch(
      /html\[data-hnui-theme\] select \{\n {2}padding: 9px 34px 9px 12px;[\s\S]*?appearance: none;/u,
    );
    expect(css).toMatch(
      /table\[data-hnui-profile\] tr\[data-hnui-field='about'\] textarea \{\n {2}box-sizing: border-box;\n {2}display: block;\n {2}width: 100%;\n {2}min-height: 120px;/u,
    );
    expect(css).toMatch(/table\[data-hnui-profile\] tr\[data-hnui-hint\] \{\n {2}display: block;\n {2}grid-column: 1 \/ -1;/u);
    expect(css).toMatch(
      /table\[data-hnui-profile\]\[data-hnui-edit\] tr\[data-hnui-pair\] \{\n {2}grid-column: 1 \/ -1;\n\}/u,
    );
    const submit = ruleBlock(
      css,
      "html[data-hnui-theme] #hnmain #bigbox table[data-hnui-profile] tr[data-hnui-submit] input[type='submit']",
    );
    expect(submit).toContain('border: 1px solid var(--hnui-button-border);');
    expect(submit).toContain('background-color: var(--hnui-surface);');
    expect(submit).toContain('color: var(--hnui-text);');
    expect(
      contrastRatio(
        token(ruleBlock(css, 'html[data-hnui-theme]:not([data-hnui-dark])'), '--hnui-text'),
        token(ruleBlock(css, 'html[data-hnui-theme]:not([data-hnui-dark])'), '--hnui-surface'),
      ),
    ).toBeGreaterThanOrEqual(4.5);
  });

  test('configures light swatches, larger sliders, step controls, font field and launcher inset', async () => {
    const drawer = await readStyle('drawer.css');
    for (const background of ['graphite', 'ink', 'slate', 'espresso']) {
      expect(drawer).toContain(
        `:host([data-dark='false']) .swatch[data-background='${background}'] .chip`,
      );
    }
    expect(drawer).toMatch(/\.select \{[\s\S]*?width: 100%;/u);
    expect(drawer).toMatch(
      /\.select \{[\s\S]*?padding: 10px 34px 10px 12px;[\s\S]*?appearance: none;/u,
    );
    expect(drawer).toMatch(/\.range \{[\s\S]*?height: 44px;/u);
    expect(drawer).toMatch(/::-webkit-slider-thumb \{[\s\S]*?width: 24px;[\s\S]*?height: 24px;/u);
    expect(drawer).toMatch(/\.step \{[\s\S]*?width: 44px;[\s\S]*?height: 44px;/u);
    expect(drawer).toMatch(/\.launcher \{[\s\S]*?position: absolute;[\s\S]*?top: 32px;[\s\S]*?right: 32px;/u);
  });
});

describe('comment quotes', () => {
  test('style markdown quote paragraphs with a left bar and muted text', async () => {
    const css = await readStyle('page.css');
    expect(css).toMatch(
      /html\[data-hnui-theme\] \.commtext \.hnui-quote,\nhtml\[data-hnui-theme\] \.toptext \.hnui-quote \{\n {2}margin: 0;\n {2}padding-left: 12px;\n {2}border-left: 3px solid var\(--hnui-accent-soft\);\n {2}color: var\(--hnui-text-muted\);\n\}/u,
    );
  });
});

describe('comment code blocks', () => {
  test('let comment tables fill the row so pre blocks are not clipped', async () => {
    const css = await readStyle('page.css');
    expect(css).toMatch(
      /html\[data-hnui-theme\] table\.comment-tree > tbody > tr > td > table \{\n {2}width: 100%;\n\}/u,
    );
    expect(css).toMatch(
      /html\[data-hnui-theme\] table\.comment-tree td\.ind \{\n {2}width: 1%;\n\}/u,
    );
    const pre = ruleBlock(css, 'html[data-hnui-theme] pre');
    expect(pre).toContain('max-width: 100%;');
    expect(pre).toContain('overflow-x: auto;');
  });
});

describe('design consistency', () => {
  const pageLight = 'html[data-hnui-theme]:not([data-hnui-dark])';
  const pageDark = 'html[data-hnui-theme][data-hnui-dark]';
  const drawerLight = ":host([data-dark='false'])";
  const drawerDark = ':host';

  test('shares one palette between page, drawer and tooltip', async () => {
    const page = await readStyle('page.css');
    const drawer = await readStyle('drawer.css');
    const tooltip = await readStyle('tooltip.css');
    const shared: Array<[string, string]> = [
      ['--hnui-bg', '--ui-bg'],
      ['--hnui-surface', '--ui-surface'],
      ['--hnui-text', '--ui-text'],
      ['--hnui-text-muted', '--ui-text-muted'],
      ['--hnui-accent', '--ui-accent'],
      ['--hnui-accent-soft', '--ui-accent-soft'],
      ['--hnui-error', '--ui-danger'],
    ];
    for (const [pageToken, drawerToken] of shared) {
      expect(token(ruleBlock(drawer, drawerLight), drawerToken)).toBe(
        token(ruleBlock(page, pageLight), pageToken),
      );
      expect(token(ruleBlock(drawer, drawerDark), drawerToken)).toBe(
        token(ruleBlock(page, pageDark), pageToken),
      );
    }
    const darkBg = token(ruleBlock(page, pageDark), '--hnui-bg');
    const darkText = token(ruleBlock(page, pageDark), '--hnui-text');
    expect(tooltip).toContain(`background: ${darkBg};`);
    expect(tooltip).toContain(`color: ${darkText};`);
    expect(tooltip).toContain('border-radius: 8px;');
  });

  test('drawer follows every page background preset', async () => {
    const page = await readStyle('page.css');
    const drawer = await readStyle('drawer.css');
    for (const background of ['ink', 'slate', 'espresso']) {
      const pairs: Array<[string, string]> = [
        [`${pageLight}[data-hnui-bg='${background}']`, `:host([data-dark='false'][data-background='${background}'])`],
        [`${pageDark}[data-hnui-bg='${background}']`, `:host([data-dark='true'][data-background='${background}'])`],
      ];
      for (const [pageSelector, drawerSelector] of pairs) {
        const pageBlock = ruleBlock(page, pageSelector);
        const drawerBlock = ruleBlock(drawer, drawerSelector);
        expect(token(drawerBlock, '--ui-bg')).toBe(token(pageBlock, '--hnui-bg'));
        expect(token(drawerBlock, '--ui-surface')).toBe(token(pageBlock, '--hnui-surface'));
      }
    }
    const source = await Bun.file(join(import.meta.dir, 'drawer.ts')).text();
    expect(source).toContain('host.dataset.background = state.background;');
  });

  test('uses shared neutral button, input and card geometry with soft borders', async () => {
    const page = await readStyle('page.css');
    const drawer = await readStyle('drawer.css');
    expect(page).not.toContain('#ff8529');
    expect(page.match(/#1b1b1b/gu)?.length).toBe(2);
    expect(page).toContain('--hnui-button-border: rgb(31 35 40 / 0.2);');
    expect(page).toContain('--hnui-button-border: rgb(255 255 255 / 0.22);');
    expect(page).toContain('--hnui-button-border-hover: rgb(31 35 40 / 0.32);');
    expect(page).toContain('--hnui-button-border-hover: rgb(255 255 255 / 0.34);');
    expect(drawer).toContain('--ui-button-border: rgb(31 35 40 / 0.2);');
    expect(drawer).toContain('--ui-button-border: rgb(255 255 255 / 0.22);');
    expect(drawer).toContain('--ui-button-border-hover: rgb(31 35 40 / 0.32);');
    expect(drawer).toContain('--ui-button-border-hover: rgb(255 255 255 / 0.34);');
    expect(page).toContain('--hnui-on-accent: #1b1b1b;');
    expect(ruleBlock(page, 'html[data-hnui-theme] .morelink')).toContain('border-radius: 12px;');
    expect(ruleBlock(page, 'html[data-hnui-theme] .morelink')).toContain('min-height: 44px;');
    expect(ruleBlock(page, 'html[data-hnui-theme] .morelink')).toContain(
      'border: 1px solid var(--hnui-button-border);',
    );
    expect(ruleBlock(page, 'html[data-hnui-theme] .morelink:hover')).toContain(
      'color: var(--hnui-accent-soft);',
    );
    const profileCard = ruleBlock(page, 'html[data-hnui-theme] #hnmain #bigbox table[data-hnui-profile]');
    expect(profileCard).toContain('border-radius: 18px;');
    expect(profileCard).toContain('box-shadow: var(--hnui-card-shadow);');
    const formCard = ruleBlock(page, 'html[data-hnui-theme] [data-hnui-form-page]');
    expect(formCard).toContain('border-radius: 18px;');
    expect(formCard).toContain('box-shadow: var(--hnui-card-shadow);');
    const submitBase = ruleBlock(
      page,
      "html[data-hnui-theme] input[type='submit'],\nhtml[data-hnui-theme] input[type='button'],\nhtml[data-hnui-theme] input[type='reset']",
    );
    expect(submitBase).toContain('border-radius: 12px;');
    expect(submitBase).toContain('min-height: 44px;');
    expect(submitBase).toContain('border: 1px solid var(--hnui-button-border);');
    for (const selector of [
      "html[data-hnui-theme] #hnmain #bigbox table[data-hnui-profile] tr[data-hnui-submit] input[type='submit']",
      "html[data-hnui-theme] [data-hnui-form-page] input[type='submit']",
    ]) {
      const block = ruleBlock(page, selector);
      expect(block).toContain('border-radius: 12px;');
      expect(block).toContain('min-height: 44px;');
      expect(block).toContain('border: 1px solid var(--hnui-button-border);');
      expect(block).toContain('background-color: var(--hnui-surface);');
      expect(block).toContain('color: var(--hnui-text);');
    }
    for (const selector of ['.select', '.swatch', '.step', '.icon-button', '.reset', '.retry', '.status']) {
      expect(ruleBlock(drawer, selector)).toContain('border-radius: 12px;');
    }
    for (const selector of ['.launcher', '.reset', '.step', '.select', '.retry']) {
      expect(ruleBlock(drawer, selector)).toContain('border: 1px solid var(--ui-button-border);');
    }
    expect(ruleBlock(drawer, '.track')).toContain('border: 1px solid var(--ui-border-strong);');
    expect(ruleBlock(drawer, '.panel')).toContain('border-radius: 18px 0 0 18px;');
    expect(drawer).not.toContain('border-radius: 7px;');
    expect(drawer).not.toContain('border-radius: 9px;');
  });
});
