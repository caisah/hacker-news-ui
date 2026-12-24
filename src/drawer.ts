import drawerCss from './drawer.css?inline';
import { attachTooltips, TOOLTIP_ATTR } from './tooltip';
import {
  BACKGROUNDS,
  COMMENT_VISIBILITY_KEYS,
  COMMENT_VISIBILITY_LABELS,
  DETAIL_VISIBILITY_KEYS,
  DETAIL_VISIBILITY_LABELS,
  FONTS,
  NUMERIC_KEYS,
  NUMERIC_SETTINGS,
  formatNumericValue,
  stepNumericValue,
} from './settings';
import type { Settings, VisibilityKey } from './settings';

export type DrawerHandlers = {
  onChange: (patch: Partial<Settings>) => void;
  onReset: () => void;
  onRetry: () => void;
};

export type DrawerController = {
  update: (state: Settings, unsaved: boolean) => void;
  destroy: () => void;
};

const query = <T extends Element>(root: ParentNode, selector: string): T => {
  const element = root.querySelector<T>(selector);
  if (!element) {
    throw new Error(`Missing drawer element: ${selector}`);
  }
  return element;
};

const HTML_ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

const escapeHtml = (value: string): string =>
  value.replaceAll(/[&<>"']/g, (character) => HTML_ESCAPES[character] ?? character);

const visibilityToggle = (key: VisibilityKey, label: string): string => {
  const safeKey = escapeHtml(key);
  const safeLabel = escapeHtml(label);
  return `<label class="row" for="hnui-${safeKey}"><span class="setting-label">${safeLabel}</span><span class="switch"><input type="checkbox" id="hnui-${safeKey}" role="switch"><span class="track" aria-hidden="true"></span></span></label>`;
};

const template = () => {
  const backgrounds = BACKGROUNDS.map(
    ({ id, label }) =>
      `<label class="swatch" data-background="${escapeHtml(id)}"><input type="radio" name="hnui-background" value="${escapeHtml(id)}"><span class="chip" aria-hidden="true"></span><span>${escapeHtml(label)}</span></label>`,
  ).join('');

  const fonts = FONTS.map(
    ({ id, label }) => `<option value="${escapeHtml(id)}">${escapeHtml(label)}</option>`,
  ).join('');

  const ranges = NUMERIC_KEYS.map((key) => {
    const { label, max, min, step } = NUMERIC_SETTINGS[key];
    const safeKey = escapeHtml(key);
    const safeLabel = escapeHtml(label);
    return `<div class="field"><div class="field-head"><label class="field-label" for="hnui-${safeKey}">${safeLabel}</label><output class="output" for="hnui-${safeKey}" data-output="${safeKey}"></output></div><div class="range-row"><button type="button" class="step" id="hnui-${safeKey}-decrease" aria-label="Decrease ${safeLabel}" ${TOOLTIP_ATTR}="Decrease ${safeLabel}"><span aria-hidden="true">−</span></button><input class="range" type="range" id="hnui-${safeKey}" min="${min}" max="${max}" step="${step}"><button type="button" class="step" id="hnui-${safeKey}-increase" aria-label="Increase ${safeLabel}" ${TOOLTIP_ATTR}="Increase ${safeLabel}"><span aria-hidden="true">+</span></button></div></div>`;
  }).join('');

  const visibilityToggles = DETAIL_VISIBILITY_KEYS.map((key) =>
    visibilityToggle(key, DETAIL_VISIBILITY_LABELS[key]),
  ).join('');

  const commentVisibilityToggles = COMMENT_VISIBILITY_KEYS.map((key) =>
    visibilityToggle(key, COMMENT_VISIBILITY_LABELS[key]),
  ).join('');

  return `<style>${drawerCss}</style>
<button type="button" class="launcher" aria-label="Appearance settings" aria-haspopup="dialog" aria-expanded="false" aria-controls="hnui-panel" ${TOOLTIP_ATTR}="Appearance settings">
  <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><circle cx="5" cy="12" r="2" fill="currentColor"/><circle cx="12" cy="12" r="2" fill="currentColor"/><circle cx="19" cy="12" r="2" fill="currentColor"/></svg>
</button>
<dialog id="hnui-panel" class="panel" aria-labelledby="hnui-title">
  <header class="panel-header">
    <h2 id="hnui-title">Appearance</h2>
    <button type="button" class="icon-button close" aria-label="Close settings" ${TOOLTIP_ATTR}="Close settings">
      <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false"><path d="M6 6l12 12M18 6 6 18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>
    </button>
  </header>
  <div class="panel-body">
    <fieldset class="group">
      <legend class="field-legend">General</legend>
      <label class="row" for="hnui-original">
        <span class="setting-label">Original HN</span>
        <span class="switch"><input type="checkbox" id="hnui-original" role="switch"><span class="track" aria-hidden="true"></span></span>
      </label>
      <label class="row" for="hnui-dark">
        <span class="setting-label">Dark mode</span>
        <span class="switch"><input type="checkbox" id="hnui-dark" role="switch"><span class="track" aria-hidden="true"></span></span>
      </label>
      <label class="row" for="hnui-tooltips">
        <span class="setting-label">Tooltips</span>
        <span class="switch"><input type="checkbox" id="hnui-tooltips" role="switch"><span class="track" aria-hidden="true"></span></span>
      </label>
    </fieldset>
    <fieldset class="group backgrounds">
      <legend class="field-legend">Background</legend>
      <div class="swatches">${backgrounds}</div>
    </fieldset>
    <fieldset class="group">
      <legend class="field-legend">Typography</legend>
      <div class="field">
        <label class="field-label" for="hnui-font">Font</label>
        <select class="select" id="hnui-font">${fonts}</select>
      </div>
      ${ranges}
    </fieldset>
    <div class="tabs">
      <div class="tablist" role="tablist" aria-label="Details and comments">
        <button type="button" class="tab" role="tab" id="hnui-tab-details" aria-controls="hnui-panel-details" aria-selected="true">Details</button>
        <button type="button" class="tab" role="tab" id="hnui-tab-comments" aria-controls="hnui-panel-comments" aria-selected="false" tabindex="-1">Comments</button>
      </div>
      <div class="tabpanel" role="tabpanel" id="hnui-panel-details" aria-labelledby="hnui-tab-details">
        <fieldset class="group visibility">
          ${visibilityToggles}
        </fieldset>
      </div>
      <div class="tabpanel" role="tabpanel" id="hnui-panel-comments" aria-labelledby="hnui-tab-comments" hidden>
        <fieldset class="group comments">
          ${commentVisibilityToggles}
        </fieldset>
      </div>
    </div>
    <div class="status" role="alert" hidden>
      <span>Couldn't save changes.</span>
      <button type="button" class="retry">Retry</button>
    </div>
  </div>
  <footer class="panel-footer">
    <button type="button" class="reset">Reset</button>
  </footer>
</dialog>`;
};

export function mountDrawer(handlers: DrawerHandlers): DrawerController {
  const host = document.createElement('hn-ui-root');
  const shadow = host.attachShadow({ mode: 'closed' });
  shadow.innerHTML = template();
  const detachTooltips = attachTooltips(shadow);

  const launcher = query<HTMLButtonElement>(shadow, '.launcher');
  const dialog = query<HTMLDialogElement>(shadow, '.panel');
  const closeButton = query<HTMLButtonElement>(shadow, '.close');
  const originalInput = query<HTMLInputElement>(shadow, '#hnui-original');
  const darkInput = query<HTMLInputElement>(shadow, '#hnui-dark');
  const tooltipsInput = query<HTMLInputElement>(shadow, '#hnui-tooltips');
  const backgroundFieldset = query<HTMLFieldSetElement>(shadow, '.backgrounds');
  const tablist = query<HTMLDivElement>(shadow, '.tablist');
  const tabs = [
    {
      tab: query<HTMLButtonElement>(shadow, '#hnui-tab-details'),
      panel: query<HTMLDivElement>(shadow, '#hnui-panel-details'),
    },
    {
      tab: query<HTMLButtonElement>(shadow, '#hnui-tab-comments'),
      panel: query<HTMLDivElement>(shadow, '#hnui-panel-comments'),
    },
  ];
  const visibilityFieldset = query<HTMLFieldSetElement>(shadow, '.visibility');
  const visibilityInputs = DETAIL_VISIBILITY_KEYS.map((key) => ({
    key,
    input: query<HTMLInputElement>(shadow, `#hnui-${key}`),
  }));
  const commentsFieldset = query<HTMLFieldSetElement>(shadow, '.comments');
  const commentVisibilityInputs = COMMENT_VISIBILITY_KEYS.map((key) => ({
    key,
    input: query<HTMLInputElement>(shadow, `#hnui-${key}`),
  }));
  const visibilitySwitches = [...visibilityInputs, ...commentVisibilityInputs];
  const backgroundInputs = Array.from(
    shadow.querySelectorAll<HTMLInputElement>('input[name="hnui-background"]'),
  );
  const fontSelect = query<HTMLSelectElement>(shadow, '#hnui-font');
  const resetButton = query<HTMLButtonElement>(shadow, '.reset');
  const retryButton = query<HTMLButtonElement>(shadow, '.retry');
  const status = query<HTMLDivElement>(shadow, '.status');
  const ranges = NUMERIC_KEYS.map((key) => ({
    key,
    input: query<HTMLInputElement>(shadow, `#hnui-${key}`),
    output: query<HTMLOutputElement>(shadow, `[data-output="${key}"]`),
    decrease: query<HTMLButtonElement>(shadow, `#hnui-${key}-decrease`),
    increase: query<HTMLButtonElement>(shadow, `#hnui-${key}-increase`),
  }));

  let destroyed = false;

  launcher.addEventListener('click', () => {
    if (dialog.open) {
      return;
    }
    dialog.showModal();
    launcher.setAttribute('aria-expanded', 'true');
  });

  const selectTab = (index: number) => {
    for (const [currentIndex, { tab, panel }] of tabs.entries()) {
      const selected = currentIndex === index;
      tab.setAttribute('aria-selected', String(selected));
      tab.tabIndex = selected ? 0 : -1;
      panel.hidden = !selected;
    }
  };

  for (const [index, { tab }] of tabs.entries()) {
    tab.addEventListener('click', () => {
      selectTab(index);
    });
  }

  tablist.addEventListener('keydown', (event) => {
    const current = tabs.findIndex(({ tab }) => tab === event.target);
    if (current === -1) {
      return;
    }
    const next =
      event.key === 'ArrowRight'
        ? (current + 1) % tabs.length
        : event.key === 'ArrowLeft'
          ? (current - 1 + tabs.length) % tabs.length
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? tabs.length - 1
              : current;
    if (next === current) {
      return;
    }
    event.preventDefault();
    selectTab(next);
    tabs[next]?.tab.focus();
  });

  closeButton.addEventListener('click', () => {
    dialog.close();
  });

  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) {
      dialog.close();
    }
  });

  dialog.addEventListener('close', () => {
    launcher.setAttribute('aria-expanded', 'false');
    if (!destroyed) {
      launcher.focus();
    }
  });

  originalInput.addEventListener('change', () => {
    handlers.onChange({ original: originalInput.checked });
  });

  darkInput.addEventListener('change', () => {
    handlers.onChange({ dark: darkInput.checked });
  });

  tooltipsInput.addEventListener('change', () => {
    handlers.onChange({ tooltips: tooltipsInput.checked });
  });

  for (const input of backgroundInputs) {
    input.addEventListener('change', () => {
      if (!input.checked) {
        return;
      }
      const background = BACKGROUNDS.find((option) => option.id === input.value);
      if (background) {
        handlers.onChange({ background: background.id });
      }
    });
  }

  for (const { key, input } of visibilitySwitches) {
    input.addEventListener('change', () => {
      handlers.onChange({ [key]: input.checked });
    });
  }

  fontSelect.addEventListener('change', () => {
    const font = FONTS.find((option) => option.id === fontSelect.value);
    if (font) {
      handlers.onChange({ font: font.id });
    }
  });

  for (const { key, input, decrease, increase } of ranges) {
    input.addEventListener('input', () => {
      const value = input.valueAsNumber;
      if (Number.isFinite(value)) {
        handlers.onChange({ [key]: value });
      }
    });
    const step = (direction: -1 | 1) => {
      const value = input.valueAsNumber;
      if (Number.isFinite(value)) {
        handlers.onChange({ [key]: stepNumericValue(key, value, direction) });
      }
    };
    decrease.addEventListener('click', () => {
      step(-1);
    });
    increase.addEventListener('click', () => {
      step(1);
    });
  }

  resetButton.addEventListener('click', () => {
    handlers.onReset();
  });

  retryButton.addEventListener('click', () => {
    handlers.onRetry();
  });

  const getFocusable = (): Array<HTMLElement> => {
    const candidates = Array.from(
      dialog.querySelectorAll<HTMLElement>(
        'button, input, select, textarea, a[href], [tabindex]',
      ),
    );
    const radios = Array.from(
      dialog.querySelectorAll<HTMLInputElement>('input[type="radio"]'),
    );
    return candidates.filter((element) => {
      if (
        element.tabIndex < 0 ||
        element.matches(':disabled') ||
        element.getClientRects().length === 0
      ) {
        return false;
      }
      const radio = radios.find((candidate) => candidate === element);
      if (radio) {
        const group = radios.filter((candidate) => candidate.name === radio.name);
        return radio.checked || !group.some((candidate) => candidate.checked);
      }
      return true;
    });
  };

  const onKeydown = (event: KeyboardEvent) => {
    if (
      !dialog.open ||
      event.key !== 'Tab' ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey
    ) {
      return;
    }
    const focusable = getFocusable();
    const first = focusable[0];
    const last = focusable.at(-1);
    if (!first || !last) {
      return;
    }
    const active = shadow.activeElement;
    if (!active || active === dialog || !dialog.contains(active)) {
      event.preventDefault();
      (event.shiftKey ? last : first).focus();
      return;
    }
    if (event.shiftKey ? active === first : active === last) {
      event.preventDefault();
      (event.shiftKey ? last : first).focus();
    }
  };

  window.addEventListener('keydown', onKeydown);
  document.body.append(host);

  return {
    update(state, unsaved) {
      const activeBefore = shadow.activeElement;
      host.dataset.dark = String(state.dark);
      host.dataset.background = state.background;

      if (originalInput.checked !== state.original) {
        originalInput.checked = state.original;
      }
      if (darkInput.checked !== state.dark) {
        darkInput.checked = state.dark;
      }
      if (tooltipsInput.checked !== state.tooltips) {
        tooltipsInput.checked = state.tooltips;
      }
      if (darkInput.disabled !== state.original) {
        darkInput.disabled = state.original;
      }
      if (backgroundFieldset.disabled !== state.original) {
        backgroundFieldset.disabled = state.original;
      }
      if (visibilityFieldset.disabled !== state.original) {
        visibilityFieldset.disabled = state.original;
      }
      if (commentsFieldset.disabled !== state.original) {
        commentsFieldset.disabled = state.original;
      }
      for (const { key, input } of visibilitySwitches) {
        if (input.checked !== state[key]) {
          input.checked = state[key];
        }
        if (input.disabled !== state.original) {
          input.disabled = state.original;
        }
      }
      for (const input of backgroundInputs) {
        const checked = input.value === state.background;
        if (input.checked !== checked) {
          input.checked = checked;
        }
      }
      if (fontSelect.value !== state.font) {
        fontSelect.value = state.font;
      }
      if (fontSelect.disabled !== state.original) {
        fontSelect.disabled = state.original;
      }
      for (const { key, input, output, decrease, increase } of ranges) {
        const { max, min } = NUMERIC_SETTINGS[key];
        const nextValue = String(state[key]);
        if (input.value !== nextValue) {
          input.value = nextValue;
        }
        if (input.disabled !== state.original) {
          input.disabled = state.original;
        }
        const atMin = state[key] <= min;
        const atMax = state[key] >= max;
        if (decrease.disabled !== (state.original || atMin)) {
          decrease.disabled = state.original || atMin;
        }
        if (increase.disabled !== (state.original || atMax)) {
          increase.disabled = state.original || atMax;
        }
        const progress = `${Number((((state[key] - min) / (max - min)) * 100).toFixed(2))}%`;
        if (input.style.getPropertyValue('--hnui-range-progress') !== progress) {
          input.style.setProperty('--hnui-range-progress', progress);
        }
        const formatted = formatNumericValue(key, state[key]);
        if (output.value !== formatted) {
          output.value = formatted;
        }
        if (input.getAttribute('aria-valuetext') !== formatted) {
          input.setAttribute('aria-valuetext', formatted);
        }
      }
      if (!unsaved && activeBefore === retryButton) {
        resetButton.focus();
      }
      if (dialog.open && activeBefore?.matches(':disabled')) {
        const activeRange = ranges.find(
          ({ input, decrease, increase }) =>
            input === activeBefore || decrease === activeBefore || increase === activeBefore,
        );
        if (state.original) {
          originalInput.focus();
        } else if (activeRange) {
          activeRange.input.focus();
        }
      }
      if (status.hidden !== !unsaved) {
        status.hidden = !unsaved;
      }
    },
    destroy() {
      if (destroyed) {
        return;
      }
      destroyed = true;
      detachTooltips();
      window.removeEventListener('keydown', onKeydown);
      if (dialog.open) {
        dialog.close();
      }
      host.remove();
    },
  };
}
