import { useCallback, useState } from 'react';
import { flushSync } from 'react-dom';
import { animationsEnabled } from './motion';

export function useReveal<T extends HTMLElement>() {
  const [revealed, setRevealed] = useState(false);

  // A callback ref, not useRef+useEffect: the target renders behind a loading
  // branch.
  const ref = useCallback((node: T | null) => {
    if (!node) return;

    const reveal = () => {
      node.dataset.revealed = 'true';
      setRevealed(true);
    };

    if (!animationsEnabled()) {
      reveal();
      return;
    }

    // Threshold 0: a card taller than ten screens can never be 10% visible.
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) {
        reveal();
        observer.disconnect();
      }
    });
    // Printing scrolls nothing into view, so everything must reveal before the page is laid out.
    const revealForPrint = () => flushSync(reveal);

    observer.observe(node);
    window.addEventListener('beforeprint', revealForPrint);
    return () => {
      observer.disconnect();
      window.removeEventListener('beforeprint', revealForPrint);
    };
  }, []);

  return { ref, revealed };
}
