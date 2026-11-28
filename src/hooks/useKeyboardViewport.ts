import { useEffect } from 'react';
import { Capacitor, type PluginListenerHandle } from '@capacitor/core';
import { Keyboard } from '@capacitor/keyboard';

const NON_TEXT_INPUT_TYPES = new Set([
  'button',
  'checkbox',
  'color',
  'file',
  'hidden',
  'image',
  'radio',
  'range',
  'reset',
  'submit',
]);

export function isEditableElement(el: Element | null): el is HTMLElement {
  if (!el || !(el instanceof HTMLElement)) return false;
  if (el.isContentEditable) return true;

  const tag = el.tagName;
  if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (tag === 'INPUT') {
    const type = ((el as HTMLInputElement).type || 'text').toLowerCase();
    return !NON_TEXT_INPUT_TYPES.has(type);
  }
  return false;
}

function scrollActiveElementIntoView(target: HTMLElement): void {
  if (typeof target.scrollIntoView !== 'function') return;

  const vv = window.visualViewport;
  const visibleHeight = vv ? vv.height : window.innerHeight;
  const rect = target.getBoundingClientRect();

  // Only scroll if element is obscured by sticky top bar or close to/below visible bottom edge
  const topSafe = 72;
  const bottomSafe = Math.max(120, visibleHeight - 28);
  if (rect.top < topSafe || rect.bottom > bottomSafe) {
    target.scrollIntoView({
      behavior: 'smooth',
      block: 'center',
      inline: 'nearest',
    });
  }
}

/**
 * Platform-wide mobile & Capacitor Android/iOS keyboard viewport coordinator.
 *
 * Works across ALL routes (Auth, Onboarding, Dashboard, Memory, Assistant, Projects,
 * Decisions, Processes, Settings, Drawers/Modals):
 * - Exposes `--app-viewport-height` and `--keyboard-inset` CSS custom properties on `:root`
 *   without double-padding when Android WebView or Chrome already resized the layout viewport.
 * - Toggles `body.keyboard-open` so fixed bottom navigation hides and chat/modals adapt.
 * - Smoothly scrolls any focused input/textarea/select into the visible area above the keyboard.
 */
export function useKeyboardViewport(): void {
  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;

    const root = document.documentElement;
    const isNative = Capacitor.isNativePlatform();

    let baselineHeight = window.visualViewport?.height ?? window.innerHeight;
    let nativeKeyboardHeight = 0;
    let scrollTimer: number | null = null;
    let cancelled = false;
    const nativeHandles: PluginListenerHandle[] = [];

    function scheduleScrollToActive(delayMs = 150) {
      if (scrollTimer !== null) {
        window.clearTimeout(scrollTimer);
      }
      scrollTimer = window.setTimeout(() => {
        scrollTimer = null;
        const active = document.activeElement;
        if (isEditableElement(active)) {
          scrollActiveElementIntoView(active);
        }
      }, delayMs);
    }

    function syncViewportMetrics() {
      const vv = window.visualViewport;
      const visibleHeight = vv ? vv.height : window.innerHeight;
      const offsetTop = vv ? vv.offsetTop : 0;
      const activeIsEditable = isEditableElement(document.activeElement);

      // Keep baseline updated when keyboard is closed or orientation changes
      if (nativeKeyboardHeight === 0 && !activeIsEditable && visibleHeight > baselineHeight - 40) {
        baselineHeight = Math.max(visibleHeight, window.innerHeight);
      } else if (visibleHeight > baselineHeight) {
        baselineHeight = visibleHeight;
      }

      // Detect un-resized overlap (e.g. iOS Safari where innerHeight stays full while visualViewport shrinks)
      const visualOverlap = Math.max(0, Math.round(window.innerHeight - visibleHeight - offsetTop));
      const heightDropFromBaseline = Math.max(0, Math.round(baselineHeight - visibleHeight));

      const keyboardOpenByNative = nativeKeyboardHeight > 0;
      const keyboardOpenByViewport =
        activeIsEditable && (visualOverlap >= 110 || heightDropFromBaseline >= 120);
      const isKeyboardOpen = keyboardOpenByNative || keyboardOpenByViewport;

      if (isKeyboardOpen) {
        document.body.classList.add('keyboard-open');
        root.style.setProperty('--app-viewport-height', `${Math.round(visibleHeight)}px`);
        // Apply extra bottom inset ONLY for un-resized overlap so Android adjustResize/IME never double-pads
        const extraInset = visualOverlap >= 80 ? visualOverlap : 0;
        root.style.setProperty('--keyboard-inset', `${extraInset}px`);
        scheduleScrollToActive(120);
      } else {
        document.body.classList.remove('keyboard-open');
        root.style.setProperty('--app-viewport-height', '100dvh');
        root.style.setProperty('--keyboard-inset', '0px');
      }
    }

    function handleFocusIn(event: FocusEvent) {
      const target = event.target instanceof Element ? event.target : null;
      if (!isEditableElement(target)) return;
      // Mobile keyboards often take 150-300ms to animate open
      scheduleScrollToActive(220);
    }

    function handleFocusOut() {
      window.setTimeout(() => {
        if (!isEditableElement(document.activeElement) && nativeKeyboardHeight === 0) {
          syncViewportMetrics();
        }
      }, 120);
    }

    function handleOrientationChange() {
      window.setTimeout(() => {
        baselineHeight = window.visualViewport?.height ?? window.innerHeight;
        syncViewportMetrics();
      }, 250);
    }

    const vv = window.visualViewport;
    if (vv) {
      vv.addEventListener('resize', syncViewportMetrics);
      vv.addEventListener('scroll', syncViewportMetrics);
    }
    window.addEventListener('resize', syncViewportMetrics);
    window.addEventListener('orientationchange', handleOrientationChange);
    document.addEventListener('focusin', handleFocusIn, true);
    document.addEventListener('focusout', handleFocusOut, true);

    if (isNative) {
      void (async () => {
        try {
          const willShow = await Keyboard.addListener('keyboardWillShow', (info) => {
            nativeKeyboardHeight = info.keyboardHeight || 280;
            syncViewportMetrics();
          });
          const didShow = await Keyboard.addListener('keyboardDidShow', (info) => {
            nativeKeyboardHeight = info.keyboardHeight || 280;
            syncViewportMetrics();
            scheduleScrollToActive(80);
          });
          const willHide = await Keyboard.addListener('keyboardWillHide', () => {
            nativeKeyboardHeight = 0;
            syncViewportMetrics();
          });
          const didHide = await Keyboard.addListener('keyboardDidHide', () => {
            nativeKeyboardHeight = 0;
            syncViewportMetrics();
          });

          if (cancelled) {
            void willShow.remove();
            void didShow.remove();
            void willHide.remove();
            void didHide.remove();
          } else {
            nativeHandles.push(willShow, didShow, willHide, didHide);
          }
        } catch {
          // Graceful fallback to visualViewport listener
        }
      })();
    }

    syncViewportMetrics();

    return () => {
      cancelled = true;
      if (scrollTimer !== null) {
        window.clearTimeout(scrollTimer);
      }
      if (vv) {
        vv.removeEventListener('resize', syncViewportMetrics);
        vv.removeEventListener('scroll', syncViewportMetrics);
      }
      window.removeEventListener('resize', syncViewportMetrics);
      window.removeEventListener('orientationchange', handleOrientationChange);
      document.removeEventListener('focusin', handleFocusIn, true);
      document.removeEventListener('focusout', handleFocusOut, true);
      document.body.classList.remove('keyboard-open');
      root.style.removeProperty('--app-viewport-height');
      root.style.removeProperty('--keyboard-inset');
      for (const handle of nativeHandles) {
        void handle.remove();
      }
    };
  }, []);
}
