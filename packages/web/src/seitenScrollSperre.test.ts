// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { seitenScrollSperren } from './seitenScrollSperre';

describe('seitenScrollSperren', () => {
  const scrollTo = vi.fn();
  beforeEach(() => {
    scrollTo.mockClear();
    vi.stubGlobal('scrollTo', scrollTo);
    Object.defineProperty(window, 'scrollY', { value: 120, configurable: true });
    document.body.style.overflow = 'auto';
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    document.body.removeAttribute('style');
  });

  it('fixes the body and restores styles and scroll position', () => {
    const frei = seitenScrollSperren();
    expect(document.body.style.position).toBe('fixed');
    expect(document.body.style.top).toBe('-120px');
    expect(document.body.style.overflow).toBe('hidden');
    frei();
    expect(document.body.style.position).toBe('');
    expect(document.body.style.top).toBe('');
    expect(document.body.style.overflow).toBe('auto');
    expect(scrollTo).toHaveBeenCalledWith({ top: 120, left: 0, behavior: 'instant' });
  });

  it('only releases after the last lock and ignores double release', () => {
    const a = seitenScrollSperren();
    const b = seitenScrollSperren();
    a();
    a();
    expect(document.body.style.position).toBe('fixed');
    expect(scrollTo).not.toHaveBeenCalled();
    b();
    expect(document.body.style.position).toBe('');
    expect(scrollTo).toHaveBeenCalledTimes(1);
  });
});
