// @vitest-environment jsdom
import { useRef } from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useStellenMarkierung, type StellenMelden } from './useStellenMarkierung';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function Probe({
  html,
  onStellen,
  zaehler,
}: Readonly<{ html: string; onStellen: StellenMelden; zaehler: number }>) {
  const ref = useRef<HTMLDivElement>(null);
  // A new callback in every render, like a parent whose state changes with every report.
  useStellenMarkierung(ref, { begriffe: ['vorstand'], onStellen: (...a) => onStellen(...a) });
  return <div ref={ref} data-z={zaehler} dangerouslySetInnerHTML={{ __html: html }} />;
}

let root: Root;
let container: HTMLElement;
beforeEach(() => {
  vi.useFakeTimers();
  Element.prototype.scrollIntoView = vi.fn();
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
  document.body.innerHTML = '';
});

describe('useStellenMarkierung', () => {
  it('reports the ranges and does not clear them when the parent renders again', async () => {
    const onStellen = vi.fn();
    const html = '<p>Der Vorstand tagt. Der Vorstand wählt.</p>';
    act(() => root.render(<Probe html={html} onStellen={onStellen} zaehler={0} />));
    await act(async () => void (await vi.advanceTimersByTimeAsync(60)));
    expect(onStellen).toHaveBeenCalledTimes(1);
    expect(onStellen.mock.calls[0]![0]).toHaveLength(2);
    for (let i = 1; i <= 3; i++) {
      act(() => root.render(<Probe html={html} onStellen={onStellen} zaehler={i} />));
    }
    await act(async () => void (await vi.advanceTimersByTimeAsync(1000)));
    expect(onStellen).toHaveBeenCalledTimes(1);
  });

  it('clears the positions only on unmount', async () => {
    const onStellen = vi.fn();
    act(() => root.render(<Probe html="<p>Vorstand</p>" onStellen={onStellen} zaehler={0} />));
    await act(async () => void (await vi.advanceTimersByTimeAsync(60)));
    act(() => root.unmount());
    expect(onStellen).toHaveBeenLastCalledWith([], 0);
    root = createRoot(container);
  });

  it('marks again when the document is rendered later, without looping', async () => {
    const onStellen = vi.fn();
    act(() => root.render(<Probe html="<p>nichts</p>" onStellen={onStellen} zaehler={0} />));
    await act(async () => void (await vi.advanceTimersByTimeAsync(60)));
    expect(onStellen.mock.calls[0]![0]).toHaveLength(0);
    container.querySelector('div')!.innerHTML = '<p>Der Vorstand</p>';
    await act(async () => void (await vi.advanceTimersByTimeAsync(400)));
    expect(onStellen).toHaveBeenCalledTimes(2);
    expect(onStellen.mock.calls[1]![0]).toHaveLength(1);
    expect(onStellen.mock.calls[1]![3]).toBe(true);
    await act(async () => void (await vi.advanceTimersByTimeAsync(2000)));
    expect(onStellen).toHaveBeenCalledTimes(2);
  });
});
