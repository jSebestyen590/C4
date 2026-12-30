import type { ModalProps } from '@mantine/core';
import { useSeitenScrollSperre } from './seitenScrollSperre';

/**
 * Props for a Modal that is full screen on the phone. On iOS Safari react-remove-scroll (Mantine's
 * lockScroll) swallows the touch events, so the content could not be scrolled. Without the lock the
 * content scrolls natively; overscroll contain keeps the page behind it still.
 */
export function vollbildModalProps(
  mobil: boolean | undefined,
): Pick<ModalProps, 'fullScreen' | 'lockScroll' | 'styles'> {
  return {
    fullScreen: !!mobil,
    lockScroll: !mobil,
    styles: mobil
      ? {
          // Opaque up to the bottom edge, so the page does not show through above the keyboard.
          inner: { inset: 0, height: '100%' },
          content: { overscrollBehavior: 'contain' },
        }
      : undefined,
  };
}

/** `vollbildModalProps` plus the iOS-safe page scroll lock while the phone modal is open. */
export function useVollbildModal(mobil: boolean | undefined, offen: boolean) {
  useSeitenScrollSperre(!!mobil && offen);
  return vollbildModalProps(mobil);
}
