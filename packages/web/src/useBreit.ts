import { useMediaQuery } from '@mantine/hooks';

/**
 * True from the `sm` breakpoint on. Read on the first render already, so wide screens do not flash the
 * phone layout.
 */
export function useBreit(): boolean {
  return useMediaQuery('(min-width: 48em)', undefined, { getInitialValueInEffect: false }) ?? false;
}
