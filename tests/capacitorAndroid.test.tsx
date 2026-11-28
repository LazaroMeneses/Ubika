import { act, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import capacitorConfig from '../capacitor.config';
import { useCapacitorAndroid } from '@/hooks/useCapacitorAndroid';
import { isEditableElement, useKeyboardViewport } from '@/hooks/useKeyboardViewport';

function ProbeComponent() {
  useCapacitorAndroid();
  useKeyboardViewport();
  return (
    <div>
      <span>web-ok</span>
      <input type="text" aria-label="Campo texto" />
      <input type="checkbox" aria-label="Casilla" />
      <textarea aria-label="Área texto" />
    </div>
  );
}

describe('Stage 10 — Capacitor Android Configuration & Platform-Wide Keyboard Viewport', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    document.body.classList.remove('keyboard-open');
    document.documentElement.style.removeProperty('--app-viewport-height');
    document.documentElement.style.removeProperty('--keyboard-inset');
    Object.defineProperty(window, 'visualViewport', {
      configurable: true,
      writable: true,
      value: undefined,
    });
  });

  it('configures official UBIKA Android appId, HTTPS scheme, native keyboard resize, and Deep Navy theme', () => {
    expect(capacitorConfig.appId).toBe('app.ubika.memory');
    expect(capacitorConfig.appName).toBe('UBIKA');
    expect(capacitorConfig.webDir).toBe('dist');
    expect(capacitorConfig.server?.androidScheme).toBe('https');
    expect(capacitorConfig.server?.cleartext).toBe(false);
    expect(capacitorConfig.android?.backgroundColor).toBe('#101827');
    expect(capacitorConfig.plugins?.Keyboard?.resize).toBe('native');
    expect(capacitorConfig.plugins?.Keyboard?.resizeOnFullScreen).toBe(true);
  });

  it('correctly distinguishes editable text inputs from non-keyboard controls', () => {
    const { getByLabelText } = render(<ProbeComponent />);
    expect(isEditableElement(getByLabelText('Campo texto'))).toBe(true);
    expect(isEditableElement(getByLabelText('Área texto'))).toBe(true);
    expect(isEditableElement(getByLabelText('Casilla'))).toBe(false);
    expect(isEditableElement(null)).toBe(false);
  });

  it('adapts root viewport variables and body.keyboard-open when visualViewport shrinks on mobile', () => {
    const listeners = new Map<string, Set<() => void>>();
    const mockVisualViewport = {
      height: 800,
      offsetTop: 0,
      addEventListener(type: string, cb: () => void) {
        if (!listeners.has(type)) listeners.set(type, new Set());
        listeners.get(type)!.add(cb);
      },
      removeEventListener(type: string, cb: () => void) {
        listeners.get(type)?.delete(cb);
      },
    };

    Object.defineProperty(window, 'innerHeight', { configurable: true, writable: true, value: 800 });
    Object.defineProperty(window, 'visualViewport', {
      configurable: true,
      writable: true,
      value: mockVisualViewport,
    });

    const { getByLabelText } = render(<ProbeComponent />);
    const input = getByLabelText('Campo texto');
    input.focus();
    fireEvent.focusIn(input);

    // Simulate mobile keyboard opening (un-resized Safari-style 300px overlap)
    act(() => {
      mockVisualViewport.height = 500;
      listeners.get('resize')?.forEach((fn) => fn());
    });

    expect(document.body.classList.contains('keyboard-open')).toBe(true);
    expect(document.documentElement.style.getPropertyValue('--app-viewport-height')).toBe('500px');
    expect(document.documentElement.style.getPropertyValue('--keyboard-inset')).toBe('300px');

    // Simulate Android/Chrome native resize where innerHeight ALSO shrank to 500px (zero double-padding!)
    act(() => {
      Object.defineProperty(window, 'innerHeight', { configurable: true, writable: true, value: 500 });
      listeners.get('resize')?.forEach((fn) => fn());
    });

    expect(document.body.classList.contains('keyboard-open')).toBe(true);
    expect(document.documentElement.style.getPropertyValue('--app-viewport-height')).toBe('500px');
    expect(document.documentElement.style.getPropertyValue('--keyboard-inset')).toBe('0px');

    // Simulate keyboard closing back to 800px
    act(() => {
      Object.defineProperty(window, 'innerHeight', { configurable: true, writable: true, value: 800 });
      mockVisualViewport.height = 800;
      listeners.get('resize')?.forEach((fn) => fn());
    });

    expect(document.body.classList.contains('keyboard-open')).toBe(false);
    expect(document.documentElement.style.getPropertyValue('--app-viewport-height')).toBe('100dvh');
    expect(document.documentElement.style.getPropertyValue('--keyboard-inset')).toBe('0px');
  });
});
