// @vitest-environment jsdom
import { MantineProvider } from '@mantine/core';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BetragFeld } from './BetragFeld';
import { zeichenEinfuegen, zeichenLoeschen } from './RechenTastatur';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLElement;
let aufraeumen: () => void;
const onWert = vi.fn();

function rendern(coarse: boolean, rechnen = true) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: coarse && query.includes('coarse'),
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
  }));
  window.scrollBy = vi.fn();
  container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  act(() =>
    root.render(
      <MantineProvider>
        <BetragFeld value={null} onWert={onWert} rechnen={rechnen} />
      </MantineProvider>,
    ),
  );
  aufraeumen = () => {
    act(() => root.unmount());
    container.remove();
  };
}

const eingabe = () => container.querySelector('input') as HTMLInputElement;
const tastatur = () => document.querySelector('[data-rechentastatur]');
const fokussieren = () => act(() => eingabe().focus());
const taste = (name: string) => {
  const b = document.querySelector(`[data-rechentastatur] [aria-label="${name}"]`) as HTMLElement;
  act(() => b.click());
};

afterEach(() => {
  aufraeumen();
  onWert.mockReset();
  vi.unstubAllGlobals();
});

describe('BetragFeld Rechentastatur', () => {
  it('keeps the system keyboard with a fine pointer', () => {
    rendern(false);
    expect(eingabe().inputMode).toBe('decimal');
    fokussieren();
    expect(tastatur()).toBeNull();
  });

  it('shows the keypad on touch devices and types with it', () => {
    rendern(true);
    expect(eingabe().inputMode).toBe('none');
    expect(tastatur()).toBeNull();
    fokussieren();
    expect(tastatur()).not.toBeNull();
    taste('1');
    taste('Plus');
    taste('2');
    expect(eingabe().value).toBe('1+2');
    expect(onWert).toHaveBeenLastCalledWith(300, 300, '1+2');
    taste('Löschen');
    expect(eingabe().value).toBe('1+');
    act(() =>
      (document.querySelector('[data-rechentastatur] button:last-child') as HTMLElement).click(),
    );
    expect(tastatur()).toBeNull();
  });

  it('keeps the body padding until the click that closed the keypad is over', () => {
    document.body.style.paddingBottom = '';
    rendern(true);
    fokussieren();
    act(() => {
      document.dispatchEvent(new Event('pointerdown', { bubbles: true }));
      eingabe().blur();
    });
    expect(tastatur()).toBeNull();
    expect(document.body.style.paddingBottom).not.toBe('');
    act(() => {
      document.dispatchEvent(new Event('click', { bubbles: true }));
    });
    expect(document.body.style.paddingBottom).toBe('');
  });

  it('focuses an unfocused field on tap without the browser scroll', () => {
    rendern(true);
    const focus = vi.spyOn(eingabe(), 'focus');
    const beruehren = (art: string, x: number, y: number) => {
      const e = new Event(art, { bubbles: true, cancelable: true });
      const punkt = [{ clientX: x, clientY: y }];
      Object.assign(e, {
        touches: art === 'touchend' ? [] : punkt,
        changedTouches: punkt,
      });
      act(() => {
        eingabe().dispatchEvent(e);
      });
      return e;
    };
    beruehren('touchstart', 10, 10);
    const tipp = beruehren('touchend', 12, 11);
    expect(tipp.defaultPrevented).toBe(true);
    expect(focus).toHaveBeenCalledWith({ preventScroll: true });
    expect(tastatur()).not.toBeNull();

    // A drag over the field (scrolling) is left alone.
    act(() => eingabe().blur());
    focus.mockClear();
    beruehren('touchstart', 10, 10);
    const zug = beruehren('touchend', 10, 40);
    expect(zug.defaultPrevented).toBe(false);
    expect(focus).not.toHaveBeenCalled();
  });

  it('has no keypad without rechnen', () => {
    rendern(true, false);
    expect(eingabe().inputMode).toBe('decimal');
    fokussieren();
    expect(tastatur()).toBeNull();
  });
});

describe('zeichenEinfuegen / zeichenLoeschen', () => {
  it('inserts at the cursor and replaces a selection', () => {
    expect(zeichenEinfuegen('12', 1, 1, '+')).toEqual({ text: '1+2', pos: 2 });
    expect(zeichenEinfuegen('123', 1, 3, '4')).toEqual({ text: '14', pos: 2 });
  });
  it('deletes left of the cursor or the selection', () => {
    expect(zeichenLoeschen('1+2', 2, 2)).toEqual({ text: '12', pos: 1 });
    expect(zeichenLoeschen('123', 0, 2)).toEqual({ text: '3', pos: 0 });
    expect(zeichenLoeschen('12', 0, 0)).toEqual({ text: '12', pos: 0 });
  });
});
