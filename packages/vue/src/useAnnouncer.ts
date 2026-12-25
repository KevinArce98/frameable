import type { AnyTransaction } from 'frameable-core';
import { VISUALLY_HIDDEN, describeTransaction, distinctFrom } from 'frameable-interactions';
import { shallowRef, watch } from 'vue';
import type { CSSProperties } from 'vue';
import { withPixels } from './style';

export type UseAnnouncerOptions = {
  format?: ((transaction: AnyTransaction) => string | null) | undefined;
};

export type LiveRegionProps = {
  role: 'status';
  'aria-live': 'polite';
  'aria-atomic': true;
  style: CSSProperties;
  textContent: string;
};

export type UseAnnouncerResult = {
  announce: (message: string) => void;
  onTransaction: (transaction: AnyTransaction) => void;
  getLiveRegionProps: () => LiveRegionProps;
};

export function useAnnouncer(options: UseAnnouncerOptions = {}): UseAnnouncerResult {
  const text = shallowRef('');
  let renderedText = '';
  watch(
    text,
    current => {
      renderedText = current;
    },
    { flush: 'post' }
  );

  const announce = (message: string) => {
    text.value = distinctFrom(renderedText, message);
  };

  return {
    announce,
    onTransaction: transaction => {
      const message = (options.format ?? describeTransaction)(transaction);
      if (message !== null) announce(message);
    },
    getLiveRegionProps: () => ({
      role: 'status',
      'aria-live': 'polite',
      'aria-atomic': true,
      style: withPixels(VISUALLY_HIDDEN),
      textContent: text.value,
    }),
  };
}
