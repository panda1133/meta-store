import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useScrollProgress } from '../../src/hooks/useScrollProgress';

describe('useScrollProgress', () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    Object.defineProperty(container, 'scrollHeight', { value: 1000, configurable: true });
    Object.defineProperty(container, 'clientHeight', { value: 500, configurable: true });
    container.scrollTop = 0;
  });

  afterEach(() => {
    document.body.removeChild(container);
  });

  it('should return 0 initially', () => {
    const { result } = renderHook(() => useScrollProgress({ containerRef: { current: container } }));
    expect(result.current.progress).toBe(0);
  });

  it('should update progress on scroll', () => {
    const { result } = renderHook(() => useScrollProgress({ containerRef: { current: container } }));
    act(() => {
      container.scrollTop = 250;
      container.dispatchEvent(new Event('scroll'));
    });
    expect(result.current.progress).toBe(0.5);
  });

  it('should clamp progress to 0-1', () => {
    const { result } = renderHook(() => useScrollProgress({ containerRef: { current: container } }));
    act(() => {
      container.scrollTop = 600;
      container.dispatchEvent(new Event('scroll'));
    });
    expect(result.current.progress).toBe(1);
  });
});
