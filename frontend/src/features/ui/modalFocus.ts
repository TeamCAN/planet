interface ModalFocusOptions {
  onEscape?: () => void;
  restoreFocus?: (previous: Element | null) => HTMLElement | null;
}

const modals: HTMLElement[] = [];
const selector = 'button, input, select, textarea, a[href], [tabindex], [contenteditable="true"]';

function controls(root: HTMLElement) {
  return [...root.querySelectorAll<HTMLElement>(selector)].filter(element => element.tabIndex >= 0
    && !element.matches(':disabled') && !element.closest('[hidden], [inert], [aria-hidden="true"]')
    && element.getClientRects().length > 0 && getComputedStyle(element).visibility !== 'hidden');
}

export function focusModalTarget(element: HTMLElement) {
  // Canvas and dialog containers need an explicit tabindex to accept focus.
  if (!element.hasAttribute('tabindex') && element.tabIndex < 0) element.setAttribute('tabindex', '-1');
  element.focus({ preventScroll: true });
}

export function activateModalFocus(root: HTMLElement, options: ModalFocusOptions = {}) {
  const previous = document.activeElement;
  let lastFocused: HTMLElement | null = null;
  modals.push(root);
  const isTop = () => modals.at(-1) === root;
  const focusInside = (last = false) => {
    const items = controls(root);
    const selectedTab = items.find(element => element.matches('[role="tab"][aria-selected="true"]'));
    focusModalTarget((last ? items.at(-1) : selectedTab ?? items[0]) ?? root);
  };
  const onFocusIn = (event: FocusEvent) => {
    if (!isTop()) return;
    if (event.target instanceof HTMLElement && root.contains(event.target)) {
      lastFocused = event.target;
    } else if (lastFocused?.isConnected && controls(root).includes(lastFocused)) {
      focusModalTarget(lastFocused);
    } else focusInside();
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (!isTop()) return;
    if (event.key === 'Escape' && options.onEscape) {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (!event.repeat) options.onEscape();
    }
    if (event.key !== 'Tab' || event.defaultPrevented) return;
    const items = controls(root);
    const active = document.activeElement;
    if (!items.length || !root.contains(active) || active === root
      || (event.shiftKey ? active === items[0] : active === items.at(-1))) {
      event.preventDefault();
      focusModalTarget((event.shiftKey ? items.at(-1) : items[0]) ?? root);
    }
  };
  window.addEventListener('keydown', onKeyDown, true);
  document.addEventListener('focusin', onFocusIn, true);
  focusInside();
  return () => {
    const wasTop = isTop();
    const index = modals.lastIndexOf(root);
    if (index !== -1) modals.splice(index, 1);
    window.removeEventListener('keydown', onKeyDown, true);
    document.removeEventListener('focusin', onFocusIn, true);
    if (!wasTop) return;
    const target = options.restoreFocus ? options.restoreFocus(previous) : previous;
    const parent = modals.at(-1);
    if (target instanceof HTMLElement && target.isConnected && (!parent || parent.contains(target))) {
      focusModalTarget(target);
    } else if (parent) focusModalTarget(controls(parent)[0] ?? parent);
  };
}
