export const BACKGROUNDS = [
  { id: 'graphite', label: 'Graphite' },
  { id: 'ink', label: 'Ink' },
  { id: 'slate', label: 'Slate' },
  { id: 'espresso', label: 'Espresso' },
] as const;

export type BackgroundId = (typeof BACKGROUNDS)[number]['id'];

export const FONTS = [
  { id: 'system', label: 'System' },
  { id: 'verdana', label: 'Verdana' },
  { id: 'georgia', label: 'Georgia' },
  { id: 'mono', label: 'Monospace' },
] as const;

export type FontId = (typeof FONTS)[number]['id'];

export const NUMERIC_KEYS = [
  'textSize',
  'letterSpacing',
  'paragraphSpacing',
  'lineSpacing',
  'pageWidth',
] as const;

export type NumericKey = (typeof NUMERIC_KEYS)[number];

export const DETAIL_VISIBILITY_KEYS = [
  'upvotes',
  'rank',
  'upvoteButton',
  'creator',
  'time',
  'flag',
  'past',
  'discuss',
  'hide',
  'comments',
] as const;

export type DetailVisibilityKey = (typeof DETAIL_VISIBILITY_KEYS)[number];

export const COMMENT_VISIBILITY_KEYS = [
  'commentUpvotes',
  'commentName',
  'commentTime',
  'commentNext',
  'commentPrevious',
  'commentCollapse',
] as const;

export type CommentVisibilityKey = (typeof COMMENT_VISIBILITY_KEYS)[number];

export const VISIBILITY_KEYS = [
  ...DETAIL_VISIBILITY_KEYS,
  ...COMMENT_VISIBILITY_KEYS,
] as const;

export type VisibilityKey = (typeof VISIBILITY_KEYS)[number];

export const DETAIL_VISIBILITY_LABELS: Record<DetailVisibilityKey, string> = {
  upvotes: 'Upvotes',
  rank: 'Rank',
  upvoteButton: 'Upvote button',
  creator: 'Creator',
  time: 'Time',
  flag: 'Flag',
  past: 'Past',
  discuss: 'Discuss',
  hide: 'Hide',
  comments: 'Comments',
};

export const COMMENT_VISIBILITY_LABELS: Record<CommentVisibilityKey, string> = {
  commentUpvotes: 'Upvotes',
  commentName: 'Name',
  commentTime: 'Time',
  commentNext: 'Next',
  commentPrevious: 'Previous',
  commentCollapse: 'Collapse',
};

export const NUMERIC_SETTINGS: Record<
  NumericKey,
  { label: string; min: number; max: number; step: number; unit: string }
> = {
  textSize: { label: 'Text size', min: 12, max: 30, step: 1, unit: 'px' },
  letterSpacing: { label: 'Letter spacing', min: -0.05, max: 0.15, step: 0.01, unit: 'em' },
  paragraphSpacing: { label: 'Paragraph spacing', min: 0, max: 2, step: 0.1, unit: 'em' },
  lineSpacing: { label: 'Line spacing', min: 0.8, max: 2.2, step: 0.1, unit: '' },
  pageWidth: { label: 'Page width', min: 25, max: 100, step: 1, unit: '%' },
};

export type Settings = {
  dark: boolean;
  original: boolean;
  tooltips: boolean;
  background: BackgroundId;
  font: FontId;
  textSize: number;
  letterSpacing: number;
  paragraphSpacing: number;
  lineSpacing: number;
  pageWidth: number;
} & Record<VisibilityKey, boolean>;

export const SETTING_KEYS = [
  'dark',
  'original',
  'tooltips',
  'background',
  'font',
  'textSize',
  'letterSpacing',
  'paragraphSpacing',
  'lineSpacing',
  'pageWidth',
  ...VISIBILITY_KEYS,
] as const satisfies ReadonlyArray<keyof Settings>;

export type SettingKey = (typeof SETTING_KEYS)[number];

export const DEFAULT_SETTINGS: Settings = {
  dark: true,
  original: false,
  tooltips: false,
  background: 'graphite',
  font: 'system',
  textSize: 18,
  letterSpacing: 0,
  paragraphSpacing: 0.8,
  lineSpacing: 1.5,
  pageWidth: 85,
  upvotes: true,
  rank: true,
  upvoteButton: true,
  creator: true,
  time: true,
  flag: true,
  past: true,
  discuss: true,
  hide: true,
  comments: true,
  commentUpvotes: true,
  commentName: true,
  commentTime: true,
  commentNext: true,
  commentPrevious: true,
  commentCollapse: true,
};

const isBackgroundId = (value: unknown): value is BackgroundId =>
  BACKGROUNDS.some((background) => background.id === value);

const isFontId = (value: unknown): value is FontId => FONTS.some((font) => font.id === value);

const isSettingKey = (value: string): value is SettingKey =>
  SETTING_KEYS.some((key) => key === value);

const parseBoolean = (value: unknown, fallback: boolean): boolean =>
  typeof value === 'boolean' ? value : fallback;

const isOnStep = (value: number, min: number, step: number): boolean => {
  const steps = (value - min) / step;
  return Math.abs(steps - Math.round(steps)) <= 1e-8;
};

const parseNumeric = (key: NumericKey, value: unknown): number => {
  const { max, min, step } = NUMERIC_SETTINGS[key];
  return typeof value === 'number' &&
    Number.isFinite(value) &&
    value >= min &&
    value <= max &&
    isOnStep(value, min, step)
    ? value
    : DEFAULT_SETTINGS[key];
};

type SettingValidator = { [K in SettingKey]: (value: unknown) => Settings[K] };

const SETTING_VALIDATORS: SettingValidator = {
  dark: (value) => parseBoolean(value, DEFAULT_SETTINGS.dark),
  original: (value) => parseBoolean(value, DEFAULT_SETTINGS.original),
  tooltips: (value) => parseBoolean(value, DEFAULT_SETTINGS.tooltips),
  background: (value) => (isBackgroundId(value) ? value : DEFAULT_SETTINGS.background),
  font: (value) => (isFontId(value) ? value : DEFAULT_SETTINGS.font),
  textSize: (value) => parseNumeric('textSize', value),
  letterSpacing: (value) => parseNumeric('letterSpacing', value),
  paragraphSpacing: (value) => parseNumeric('paragraphSpacing', value),
  lineSpacing: (value) => parseNumeric('lineSpacing', value),
  pageWidth: (value) => parseNumeric('pageWidth', value),
  upvotes: (value) => parseBoolean(value, DEFAULT_SETTINGS.upvotes),
  rank: (value) => parseBoolean(value, DEFAULT_SETTINGS.rank),
  upvoteButton: (value) => parseBoolean(value, DEFAULT_SETTINGS.upvoteButton),
  creator: (value) => parseBoolean(value, DEFAULT_SETTINGS.creator),
  time: (value) => parseBoolean(value, DEFAULT_SETTINGS.time),
  flag: (value) => parseBoolean(value, DEFAULT_SETTINGS.flag),
  past: (value) => parseBoolean(value, DEFAULT_SETTINGS.past),
  discuss: (value) => parseBoolean(value, DEFAULT_SETTINGS.discuss),
  hide: (value) => parseBoolean(value, DEFAULT_SETTINGS.hide),
  comments: (value) => parseBoolean(value, DEFAULT_SETTINGS.comments),
  commentUpvotes: (value) => parseBoolean(value, DEFAULT_SETTINGS.commentUpvotes),
  commentName: (value) => parseBoolean(value, DEFAULT_SETTINGS.commentName),
  commentTime: (value) => parseBoolean(value, DEFAULT_SETTINGS.commentTime),
  commentNext: (value) => parseBoolean(value, DEFAULT_SETTINGS.commentNext),
  commentPrevious: (value) => parseBoolean(value, DEFAULT_SETTINGS.commentPrevious),
  commentCollapse: (value) => parseBoolean(value, DEFAULT_SETTINGS.commentCollapse),
};

const assignSetting = <K extends SettingKey>(
  target: Settings,
  key: K,
  value: Settings[K],
): void => {
  target[key] = value;
};

const assignPartial = <K extends SettingKey>(
  target: Partial<Settings>,
  key: K,
  value: Settings[K],
): void => {
  target[key] = value;
};

export const sanitizeSetting = <K extends SettingKey>(
  key: K,
  value: unknown,
): Settings[K] => SETTING_VALIDATORS[key](value);

export function sanitizeSettings(source: unknown): Settings {
  const next: Settings = { ...DEFAULT_SETTINGS };
  if (typeof source !== 'object' || source === null || Array.isArray(source)) {
    return next;
  }
  for (const [key, value] of Object.entries(source)) {
    if (isSettingKey(key)) {
      assignSetting(next, key, SETTING_VALIDATORS[key](value));
    }
  }
  return next;
}

export function pickSettings(
  source: Settings,
  keys: ReadonlySet<SettingKey>,
): Partial<Settings> {
  const patch: Partial<Settings> = {};
  for (const key of SETTING_KEYS) {
    if (keys.has(key)) {
      assignPartial(patch, key, source[key]);
    }
  }
  return patch;
}

export function formatNumericValue(key: NumericKey, value: number): string {
  const { step, unit } = NUMERIC_SETTINGS[key];
  const decimals = step.toString().split('.')[1]?.length ?? 0;
  const fixed = value.toFixed(decimals);
  const trimmed = decimals > 0 ? fixed.replace(/0+$/u, '').replace(/\.$/u, '') : fixed;
  return `${trimmed}${unit}`;
}

export function stepNumericValue(
  key: NumericKey,
  value: number,
  direction: -1 | 1,
): number {
  const { max, min, step } = NUMERIC_SETTINGS[key];
  const decimals = step.toString().split('.')[1]?.length ?? 0;
  const lastStep = Math.round((max - min) / step);
  const currentStep = Math.round((value - min) / step);
  const nextStep = Math.min(lastStep, Math.max(0, currentStep + direction));
  return Number((min + nextStep * step).toFixed(decimals));
}
