import { useEffect, useRef } from 'react';

// Navegação pelo controle remoto da TV: as setas movem o foco para o elemento
// mais próximo naquela direção, o OK ativa e o Voltar volta uma tela.

type Direction = 'up' | 'down' | 'left' | 'right';

export const FOCUSABLE =
  'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function isVisible(el: HTMLElement): boolean {
  const rect = el.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return false;
  const style = window.getComputedStyle(el);
  return style.visibility !== 'hidden' && style.display !== 'none';
}

function focusables(): HTMLElement[] {
  const list = document.querySelectorAll(FOCUSABLE);
  const result: HTMLElement[] = [];
  for (let i = 0; i < list.length; i++) {
    const el = list[i] as HTMLElement;
    if (isVisible(el)) result.push(el);
  }
  return result;
}

// Diferença de posição considerada empate (itens da mesma linha ou coluna).
const TIE = 4;

export function moveFocus(direction: Direction): boolean {
  const candidates = focusables();
  if (!candidates.length) return false;

  const active = document.activeElement as HTMLElement | null;
  if (!active || candidates.indexOf(active) < 0) {
    candidates[0].focus();
    return true;
  }

  const from = active.getBoundingClientRect();
  const horizontal = direction === 'left' || direction === 'right';
  const sign = direction === 'left' || direction === 'up' ? -1 : 1;

  let best: HTMLElement | null = null;
  let bestScore = Number.POSITIVE_INFINITY;
  let bestSelected = false;
  let bestOffset = Number.POSITIVE_INFINITY;

  for (const el of candidates) {
    if (el === active) continue;
    const rect = el.getBoundingClientRect();

    // No eixo do movimento: distância até a borda mais próxima. Quem se sobrepõe ao
    // elemento atual nesse eixo não é um vizinho.
    let gap: number;
    let overlap: number;
    let apart: number;
    if (horizontal) {
      gap = sign > 0 ? rect.left - from.right : from.left - rect.right;
      overlap = Math.min(from.bottom, rect.bottom) - Math.max(from.top, rect.top);
      apart = Math.max(from.top, rect.top) - Math.min(from.bottom, rect.bottom);
    } else {
      gap = sign > 0 ? rect.top - from.bottom : from.top - rect.bottom;
      overlap = Math.min(from.right, rect.right) - Math.max(from.left, rect.left);
      apart = Math.max(from.left, rect.left) - Math.min(from.right, rect.right);
    }
    if (gap < 0) continue;

    // No outro eixo: quem está alinhado não tem penalidade; quem está fora paga a distância.
    const score = gap + (overlap > 0 ? 0 : apart * 3);

    // Desempate: o item selecionado (categoria ou temporada atual) e, depois, a borda mais próxima.
    const selected = el.classList.contains('selected') || el.getAttribute('aria-selected') === 'true';
    const offset = horizontal ? Math.abs(rect.top - from.top) : Math.abs(rect.left - from.left);

    const tied = Math.abs(score - bestScore) <= TIE;
    const better =
      score < bestScore - TIE ||
      (tied && (selected || !bestSelected) && (selected !== bestSelected || offset < bestOffset));
    if (better) {
      best = el;
      bestScore = score;
      bestSelected = selected;
      bestOffset = offset;
    }
  }

  if (!best) return false;
  best.focus();
  best.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  return true;
}

function isBackKey(e: KeyboardEvent): boolean {
  // Escape no navegador, 461 no webOS, 10009 no Tizen.
  return e.key === 'Escape' || e.key === 'GoBack' || e.key === 'BrowserBack' || e.keyCode === 461 || e.keyCode === 10009;
}

function directionOf(e: KeyboardEvent): Direction | null {
  switch (e.key) {
    case 'ArrowUp':
      return 'up';
    case 'ArrowDown':
      return 'down';
    case 'ArrowLeft':
      return 'left';
    case 'ArrowRight':
      return 'right';
    default:
      break;
  }
  switch (e.keyCode) {
    case 38:
      return 'up';
    case 40:
      return 'down';
    case 37:
      return 'left';
    case 39:
      return 'right';
    default:
      return null;
  }
}

export function isBackKeyEvent(e: KeyboardEvent): boolean {
  return isBackKey(e);
}

export function useRemote(onBack: () => void): void {
  const backRef = useRef(onBack);
  backRef.current = onBack;

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (isBackKey(e)) {
        e.preventDefault();
        backRef.current();
        return;
      }
      const direction = directionOf(e);
      if (!direction) return;
      // Dentro de um campo de texto, as setas laterais movem o cursor.
      const target = e.target as HTMLElement | null;
      const typing = !!target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA');
      if (typing && (direction === 'left' || direction === 'right')) return;
      if (moveFocus(direction)) e.preventDefault();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);
}

// Coloca o foco no primeiro elemento da tela (ou no marcado com data-autofocus).
export function useAutoFocus(key: unknown): void {
  useEffect(() => {
    // Pode haver telas montadas por baixo (camadas escondidas): vale o primeiro visível.
    const preferred = Array.from(document.querySelectorAll<HTMLElement>('[data-autofocus]')).find(isVisible);
    const target = preferred || focusables()[0];
    if (target) target.focus();
  }, [key]);
}
