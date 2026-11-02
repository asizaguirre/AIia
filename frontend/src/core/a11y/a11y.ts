//! Accessibility (a11y) Utilities
//! WCAG 2.1 AA compliance helpers

/**
 * Announce a message to screen readers via live region
 */
export function announce(message: string, politeness: 'polite' | 'assertive' = 'polite'): void {
  const liveRegion = getLiveRegion(politeness);
  liveRegion.textContent = '';
  // Force re-render by clearing and setting
  setTimeout(() => {
    liveRegion.textContent = message;
  }, 0);
}

/**
 * Get or create a live region for announcements
 */
function getLiveRegion(politeness: 'polite' | 'assertive'): HTMLElement {
  const id = `a11y-live-${politeness}`;
  let region = document.getElementById(id);

  if (!region) {
    region = document.createElement('div');
    region.id = id;
    region.setAttribute('role', politeness === 'assertive' ? 'alert' : 'status');
    region.setAttribute('aria-live', politeness);
    region.setAttribute('aria-atomic', 'true');
    region.className = 'live-region';
    document.body.appendChild(region);
  }

  return region;
}

/**
 * Trap focus within an element (for modals, drawers, etc.)
 */
export function trapFocus(element: HTMLElement): () => void {
  const focusableElements = getFocusableElements(element);
  const firstElement = focusableElements[0];
  const lastElement = focusableElements[focusableElements.length - 1];

  function handleTab(e: KeyboardEvent): void {
    if (e.key !== 'Tab') return;

    if (e.shiftKey) {
      if (document.activeElement === firstElement) {
        e.preventDefault();
        lastElement?.focus();
      }
    } else {
      if (document.activeElement === lastElement) {
        e.preventDefault();
        firstElement?.focus();
      }
    }
  }

  element.addEventListener('keydown', handleTab);
  firstElement?.focus();

  return () => {
    element.removeEventListener('keydown', handleTab);
  };
}

/**
 * Get all focusable elements within a container
 */
export function getFocusableElements(container: HTMLElement): HTMLElement[] {
  const selector = [
    'a[href]',
    'button:not([disabled])',
    'input:not([disabled])',
    'select:not([disabled])',
    'textarea:not([disabled])',
    '[tabindex]:not([tabindex="-1"])',
    '[contenteditable="true"]',
  ].join(',');

  return Array.from(container.querySelectorAll<HTMLElement>(selector))
    .filter(el => isVisible(el));
}

/**
 * Check if an element is visible (not hidden, not zero size)
 */
function isVisible(element: HTMLElement): boolean {
  const style = window.getComputedStyle(element);
  return style.display !== 'none' &&
    style.visibility !== 'hidden' &&
    style.opacity !== '0' &&
    element.offsetWidth > 0 &&
    element.offsetHeight > 0;
}

/**
 * Save and restore focus for modals/drawers
 */
export function createFocusManager(): {
  save: () => void;
  restore: () => void;
  trap: (element: HTMLElement) => () => void;
} {
  let savedFocus: HTMLElement | null = null;

  return {
    save: () => {
      savedFocus = document.activeElement as HTMLElement;
    },
    restore: () => {
      if (savedFocus && document.body.contains(savedFocus)) {
        savedFocus.focus();
        savedFocus = null;
      }
    },
    trap: (element: HTMLElement) => trapFocus(element),
  };
}

/**
 * Keyboard navigation helpers
 */
export const Keys = {
  Tab: 'Tab',
  Enter: 'Enter',
  Space: ' ',
  Escape: 'Escape',
  ArrowUp: 'ArrowUp',
  ArrowDown: 'ArrowDown',
  ArrowLeft: 'ArrowLeft',
  ArrowRight: 'ArrowRight',
  Home: 'Home',
  End: 'End',
  PageUp: 'PageUp',
  PageDown: 'PageDown',
} as const;

/**
 * Handle arrow key navigation for roving tabindex pattern
 */
export function handleRovingTabindex(
  e: KeyboardEvent,
  items: HTMLElement[],
  currentIndex: number,
  options: {
    orientation?: 'horizontal' | 'vertical' | 'both';
    wrap?: boolean;
    onChange?: (index: number) => void;
  } = {}
): number {
  const { orientation = 'vertical', wrap = true, onChange } = options;
  let newIndex = currentIndex;

  const isHorizontal = orientation === 'horizontal' || orientation === 'both';
  const isVertical = orientation === 'vertical' || orientation === 'both';

  const next = () => {
    newIndex = currentIndex + 1;
    if (newIndex >= items.length) {
      newIndex = wrap ? 0 : currentIndex;
    }
  };

  const prev = () => {
    newIndex = currentIndex - 1;
    if (newIndex < 0) {
      newIndex = wrap ? items.length - 1 : currentIndex;
    }
  };

  switch (e.key) {
    case Keys.ArrowDown:
      if (isVertical) {
        e.preventDefault();
        next();
      }
      break;
    case Keys.ArrowUp:
      if (isVertical) {
        e.preventDefault();
        prev();
      }
      break;
    case Keys.ArrowRight:
      if (isHorizontal) {
        e.preventDefault();
        next();
      }
      break;
    case Keys.ArrowLeft:
      if (isHorizontal) {
        e.preventDefault();
        prev();
      }
      break;
    case Keys.Home:
      e.preventDefault();
      newIndex = 0;
      break;
    case Keys.End:
      e.preventDefault();
      newIndex = items.length - 1;
      break;
  }

  if (newIndex !== currentIndex) {
    items[newIndex]?.focus();
    onChange?.(newIndex);
  }

  return newIndex;
}

/**
 * Skip link component helper
 */
export function createSkipLink(targetId: string, text = 'Skip to main content'): HTMLAnchorElement {
  const link = document.createElement('a');
  link.href = `#${targetId}`;
  link.className = 'skip-link';
  link.textContent = text;
  return link;
}

/**
 * Reduce motion preference
 */
export function prefersReducedMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * High contrast preference
 */
export function prefersHighContrast(): boolean {
  return window.matchMedia('(prefers-contrast: high)').matches;
}

/**
 * Color scheme preference
 */
export function getColorScheme(): 'light' | 'dark' {
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

/**
 * Listen for color scheme changes
 */
export function onColorSchemeChange(callback: (scheme: 'light' | 'dark') => void): () => void {
  const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
  const handler = (e: MediaQueryListEvent) => callback(e.matches ? 'dark' : 'light');
  mediaQuery.addEventListener('change', handler);
  return () => mediaQuery.removeEventListener('change', handler);
}

/**
 * Generate unique IDs for ARIA relationships
 */
let idCounter = 0;
export function generateId(prefix = 'a11y'): string {
  return `${prefix}-${++idCounter}-${Math.random().toString(36).slice(2, 9)}`;
}

/**
 * ARIA attribute helpers
 */
export const aria = {
  hidden: (element: HTMLElement, hidden: boolean): void => {
    if (hidden) {
      element.setAttribute('aria-hidden', 'true');
    } else {
      element.removeAttribute('aria-hidden');
    }
  },

  expanded: (element: HTMLElement, expanded: boolean): void => {
    element.setAttribute('aria-expanded', expanded ? 'true' : 'false');
  },

  selected: (element: HTMLElement, selected: boolean): void => {
    element.setAttribute('aria-selected', selected ? 'true' : 'false');
  },

  checked: (element: HTMLElement, checked: boolean | 'mixed'): void => {
    element.setAttribute('aria-checked', checked === 'mixed' ? 'mixed' : checked ? 'true' : 'false');
  },

  disabled: (element: HTMLElement, disabled: boolean): void => {
    if (disabled) {
      element.setAttribute('aria-disabled', 'true');
      element.setAttribute('disabled', '');
    } else {
      element.removeAttribute('aria-disabled');
      element.removeAttribute('disabled');
    }
  },

  controls: (element: HTMLElement, controlledId: string): void => {
    element.setAttribute('aria-controls', controlledId);
  },

  labelledBy: (element: HTMLElement, labelId: string): void => {
    element.setAttribute('aria-labelledby', labelId);
  },

  describedBy: (element: HTMLElement, descId: string): void => {
    element.setAttribute('aria-describedby', descId);
  },

  live: (element: HTMLElement, politeness: 'off' | 'polite' | 'assertive'): void => {
    element.setAttribute('aria-live', politeness);
  },

  busy: (element: HTMLElement, busy: boolean): void => {
    element.setAttribute('aria-busy', busy ? 'true' : 'false');
  },
};

/**
 * Check if element has valid accessible name
 */
export function hasAccessibleName(element: HTMLElement): boolean {
  // Check aria-label
  if (element.hasAttribute('aria-label')) return true;

  // Check aria-labelledby
  if (element.hasAttribute('aria-labelledby')) {
    const ids = element.getAttribute('aria-labelledby')?.split(' ') || [];
    return ids.some(id => document.getElementById(id));
  }

  // Check label element
  if (element.tagName === 'INPUT' || element.tagName === 'SELECT' || element.tagName === 'TEXTAREA') {
    const id = element.id;
    if (id) {
      const label = document.querySelector(`label[for="${id}"]`);
      if (label) return true;
    }
    // Check parent label
    const parentLabel = element.closest('label');
    if (parentLabel) return true;
  }

  // Check text content for buttons/links
  if (['BUTTON', 'A'].includes(element.tagName)) {
    return element.textContent?.trim().length > 0;
  }

  return false;
}

/**
 * Validate accessibility of a component tree
 */
export function auditAccessibility(container: HTMLElement = document.body): AccessibilityIssue[] {
  const issues: AccessibilityIssue[] = [];

  // Check images have alt text
  container.querySelectorAll<HTMLImageElement>('img').forEach(img => {
    if (!img.hasAttribute('alt') && !img.hasAttribute('role') && img.getAttribute('aria-hidden') !== 'true') {
      issues.push({
        type: 'missing-alt',
        element: img,
        message: 'Image missing alt attribute',
        severity: 'error',
      });
    }
  });

  // Check form inputs have labels
  container.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>('input, select, textarea').forEach(input => {
    if (input.type === 'hidden') return;
    if (!hasAccessibleName(input as HTMLElement)) {
      issues.push({
        type: 'missing-label',
        element: input,
        message: 'Form input missing accessible label',
        severity: 'error',
      });
    }
  });

  // Check buttons/links have accessible names
  container.querySelectorAll<HTMLButtonElement | HTMLAnchorElement>('button, a[href]').forEach(el => {
    if (!hasAccessibleName(el)) {
      issues.push({
        type: 'missing-name',
        element: el,
        message: 'Interactive element missing accessible name',
        severity: 'error',
      });
    }
  });

  // Check heading hierarchy
  let lastLevel = 0;
  container.querySelectorAll<HTMLHeadingElement>('h1, h2, h3, h4, h5, h6').forEach(heading => {
    const level = parseInt(heading.tagName[1], 10);
    if (level > lastLevel + 1) {
      issues.push({
        type: 'heading-order',
        element: heading,
        message: `Heading level jumps from h${lastLevel} to h${level}`,
        severity: 'warning',
      });
    }
    lastLevel = level;
  });

  // Check for duplicate IDs
  const ids = new Set<string>();
  container.querySelectorAll<HTMLElement>('[id]').forEach(el => {
    const id = el.id;
    if (ids.has(id)) {
      issues.push({
        type: 'duplicate-id',
        element: el,
        message: `Duplicate ID: ${id}`,
        severity: 'error',
      });
    }
    ids.add(id);
  });

  return issues;
}

export interface AccessibilityIssue {
  type: string;
  element: HTMLElement;
  message: string;
  severity: 'error' | 'warning' | 'info';
}

/**
 * Color contrast utilities
 */
export function getContrastRatio(foreground: string, background: string): number {
  const getLuminance = (color: string): number => {
    const rgb = parseColor(color);
    return rgb.map(c => {
      c /= 255;
      return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    }).reduce((acc, c, i) => acc + c * [0.2126, 0.7152, 0.0722][i], 0);
  };

  const l1 = getLuminance(foreground);
  const l2 = getLuminance(background);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

function parseColor(color: string): [number, number, number] {
  // Handle named colors and hex colors directly
  const namedColors: Record<string, [number, number, number]> = {
    'black': [0, 0, 0],
    'white': [255, 255, 255],
    'red': [255, 0, 0],
    'green': [0, 128, 0],
    'blue': [0, 0, 255],
    'gray': [128, 128, 128],
    'grey': [128, 128, 128],
  };

  const lowerColor = color.toLowerCase().trim();
  if (namedColors[lowerColor]) {
    return namedColors[lowerColor];
  }

  // Handle hex colors
  if (lowerColor.startsWith('#')) {
    const hex = lowerColor.slice(1);
    if (hex.length === 3) {
      return [
        parseInt(hex[0] + hex[0], 16),
        parseInt(hex[1] + hex[1], 16),
        parseInt(hex[2] + hex[2], 16),
      ];
    }
    if (hex.length === 6) {
      return [
        parseInt(hex.slice(0, 2), 16),
        parseInt(hex.slice(2, 4), 16),
        parseInt(hex.slice(4, 6), 16),
      ];
    }
  }

  // Handle rgb() colors
  const rgbMatch = lowerColor.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
  if (rgbMatch) {
    return [
      parseInt(rgbMatch[1], 10),
      parseInt(rgbMatch[2], 10),
      parseInt(rgbMatch[3], 10),
    ];
  }

  // Fallback to canvas (may not work in test environments)
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 1;
    canvas.height = 1;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, 1, 1);
      const data = ctx.getImageData(0, 0, 1, 1).data;
      return [data[0], data[1], data[2]];
    }
  } catch {
    // Ignore canvas errors
  }

  // Default fallback
  return [0, 0, 0];
}

/**
 * Check if color combination meets WCAG contrast requirements
 */
export function meetsContrast(
  foreground: string,
  background: string,
  level: 'AA' | 'AAA' = 'AA',
  size: 'normal' | 'large' = 'normal'
): boolean {
  const ratio = getContrastRatio(foreground, background);
  const threshold = level === 'AAA'
    ? (size === 'large' ? 4.5 : 7)
    : (size === 'large' ? 3 : 4.5);
  return ratio >= threshold;
}