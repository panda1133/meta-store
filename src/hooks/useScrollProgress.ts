import { useEffect, useRef, useState } from 'react';

interface ScrollProgressOptions {
  containerRef: React.RefObject<HTMLElement>;
}

interface ScrollProgressResult {
  progress: number;
}

export function useScrollProgress({ containerRef }: ScrollProgressOptions): ScrollProgressResult {
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const handleScroll = () => {
      const maxScroll = container.scrollHeight - container.clientHeight;
      const current = container.scrollTop;
      const rawProgress = maxScroll > 0 ? current / maxScroll : 0;
      setProgress(Math.min(1, Math.max(0, rawProgress)));
    };

    handleScroll();
    container.addEventListener('scroll', handleScroll);
    return () => container.removeEventListener('scroll', handleScroll);
  }, [containerRef]);

  return { progress };
}
