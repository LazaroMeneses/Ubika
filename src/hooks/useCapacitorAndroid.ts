import { useEffect } from 'react';
import { App as CapacitorApp } from '@capacitor/app';
import { Capacitor, type PluginListenerHandle } from '@capacitor/core';
import { Keyboard } from '@capacitor/keyboard';
import { StatusBar, Style } from '@capacitor/status-bar';

const ROOT_EXIT_PATHS = new Set(['/', '/auth/login', '/onboarding']);

/**
 * Integrates native Android lifecycle behaviors when running inside Capacitor:
 * - Deep Navy (#101827) StatusBar with light system icons
 * - Hardware Back button navigation (history back, or exit app at root)
 * - Keyboard open/close class toggle on document.body so fixed mobile chrome yields cleanly
 *
 * Strictly no-op on standard web browsers and test environments.
 */
export function useCapacitorAndroid(): void {
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) {
      return;
    }

    document.documentElement.classList.add('is-capacitor-native');

    const handles: PluginListenerHandle[] = [];
    let cancelled = false;

    async function setupNativeListeners() {
      try {
        await StatusBar.setOverlaysWebView({ overlay: false });
        await StatusBar.setStyle({ style: Style.Dark });
        await StatusBar.setBackgroundColor({ color: '#101827' });
      } catch {
        // Non-fatal on devices or WebViews where StatusBar plugin is unavailable
      }

      try {
        const backHandle = await CapacitorApp.addListener('backButton', ({ canGoBack }) => {
          const currentPath = window.location.pathname;
          if (!ROOT_EXIT_PATHS.has(currentPath) && (canGoBack || window.history.length > 1)) {
            window.history.back();
            return;
          }
          void CapacitorApp.exitApp();
        });
        if (cancelled) {
          void backHandle.remove();
        } else {
          handles.push(backHandle);
        }
      } catch {
        // Ignore if App listener cannot be registered
      }

      try {
        const showHandle = await Keyboard.addListener('keyboardDidShow', () => {
          document.body.classList.add('keyboard-open');
        });
        const hideHandle = await Keyboard.addListener('keyboardDidHide', () => {
          document.body.classList.remove('keyboard-open');
        });
        if (cancelled) {
          void showHandle.remove();
          void hideHandle.remove();
        } else {
          handles.push(showHandle, hideHandle);
        }
      } catch {
        // Ignore if Keyboard plugin is unavailable
      }
    }

    void setupNativeListeners();

    return () => {
      cancelled = true;
      document.body.classList.remove('keyboard-open');
      for (const handle of handles) {
        void handle.remove();
      }
    };
  }, []);
}
