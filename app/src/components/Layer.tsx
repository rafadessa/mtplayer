import { useLayoutEffect, useRef, type ReactNode } from 'react';

import { FOCUSABLE } from '../remote';

interface Props {
  active: boolean;
  children: ReactNode;
}

// Mantém a tela montada enquanto outra fica por cima: quando o usuário volta,
// a categoria, a rolagem e o foco continuam onde estavam.
export default function Layer({ active, children }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const lastFocused = useRef<HTMLElement | null>(null);

  useLayoutEffect(() => {
    const root = ref.current;
    if (!root) return;

    if (!active) {
      const current = document.activeElement;
      if (current instanceof HTMLElement && root.contains(current)) lastFocused.current = current;
      return;
    }

    let target: HTMLElement | null = null;
    if (lastFocused.current && root.contains(lastFocused.current)) target = lastFocused.current;
    if (!target) target = root.querySelector<HTMLElement>('[data-autofocus]');
    if (!target) target = root.querySelector<HTMLElement>(FOCUSABLE);
    if (target) {
      target.focus({ preventScroll: true });
      target.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
  }, [active]);

  return (
    <div ref={ref} className="layer" style={{ display: active ? 'block' : 'none' }}>
      {children}
    </div>
  );
}
