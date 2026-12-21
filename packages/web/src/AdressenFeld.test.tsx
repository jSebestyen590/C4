// @vitest-environment jsdom
import { MantineProvider } from '@mantine/core';
import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AdressenFeld } from './AdressenFeld';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | undefined;

// Without the unmount, the dropdown transition keeps rendering after jsdom is torn down ("window is not defined").
afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  document.body.replaceChildren();
});

function Huelle() {
  const [werte, setWerte] = useState<string[]>(['alt@example.org']);
  return (
    <MantineProvider>
      <AdressenFeld label="An" value={werte} onChange={setWerte} fehler={() => null} />
      <output data-testid="werte">{JSON.stringify(werte)}</output>
    </MantineProvider>
  );
}

function rendern() {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
  }));
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  const container = document.createElement('div');
  document.body.append(container);
  const neu = createRoot(container);
  root = neu;
  act(() => neu.render(<Huelle />));
  const input = () => container.querySelector<HTMLInputElement>('input:not([type="hidden"])')!;
  const werte = () =>
    JSON.parse(container.querySelector('[data-testid="werte"]')!.textContent!) as string[];
  const tippe = (text: string) =>
    act(() => {
      input().focus();
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
      setter.call(input(), text);
      input().dispatchEvent(new Event('input', { bubbles: true }));
    });
  const taste = (init: KeyboardEventInit & { keyCode?: number }) =>
    act(() => {
      const e = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init });
      if (init.keyCode !== undefined) Object.defineProperty(e, 'keyCode', { value: init.keyCode });
      input().dispatchEvent(e);
    });
  const einfuegen = (text: string) =>
    act(() => {
      const e = new Event('paste', { bubbles: true, cancelable: true });
      Object.defineProperty(e, 'clipboardData', { value: { getData: () => text } });
      input().dispatchEvent(e);
    });
  const verlassen = () =>
    act(() => {
      input().blur();
    });
  return { input, werte, tippe, taste, einfuegen, verlassen };
}

describe('AdressenFeld', () => {
  it.each([',', ';', ' '])('keydown %j mit Text im Feld macht einen Eintrag', (key) => {
    const t = rendern();
    t.tippe('neu@example.org');
    t.taste({ key });
    expect(t.werte()).toEqual(['alt@example.org', 'neu@example.org']);
    expect(t.input().value).toBe('');
  });

  it('input-Event mit Komma ohne keydown macht sofort einen Eintrag', () => {
    const t = rendern();
    t.tippe('neu@example.org,');
    expect(t.werte()).toEqual(['alt@example.org', 'neu@example.org']);
    expect(t.input().value).toBe('');
  });

  it('input-Event: der Rest nach dem letzten Trenner bleibt im Feld', () => {
    const t = rendern();
    t.tippe('a@example.org, b@exa');
    expect(t.werte()).toEqual(['alt@example.org', 'a@example.org']);
    expect(t.input().value).toBe('b@exa');
  });

  it.each([
    ['Komma', 'a@example.org,b@example.org,ALT@example.org'],
    ['Leerzeichen', 'a@example.org b@example.org alt@example.org'],
    ['Zeilenumbruch', 'a@example.org\nb@example.org\nalt@example.org'],
    ['CRLF', 'a@example.org\r\nb@example.org\r\nalt@example.org'],
  ])('Einfügen mit %s ergibt Einträge ohne Duplikat', (_n, text) => {
    const t = rendern();
    t.einfuegen(text);
    expect(t.werte()).toEqual(['alt@example.org', 'a@example.org', 'b@example.org']);
    expect(t.input().value).toBe('');
  });

  it('Enter macht einen Eintrag', () => {
    const t = rendern();
    t.tippe('neu@example.org');
    t.taste({ key: 'Enter' });
    expect(t.werte()).toEqual(['alt@example.org', 'neu@example.org']);
    expect(t.input().value).toBe('');
  });

  it('Enter ohne brauchbare Taste (keyCode 13) macht einen Eintrag', () => {
    const t = rendern();
    t.tippe('neu@example.org');
    t.taste({ key: 'Unidentified', keyCode: 13 });
    expect(t.werte()).toEqual(['alt@example.org', 'neu@example.org']);
    expect(t.input().value).toBe('');
  });

  it('Verlassen übernimmt den Text', () => {
    const t = rendern();
    t.tippe('neu@example.org');
    expect(t.werte()).toEqual(['alt@example.org']);
    t.verlassen();
    expect(t.werte()).toEqual(['alt@example.org', 'neu@example.org']);
    expect(t.input().value).toBe('');
  });
});
