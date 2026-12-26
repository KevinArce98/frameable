'use client';
import type { AnyTransaction } from 'frameable-core';
import { VISUALLY_HIDDEN, describeTransaction, distinctFrom } from 'frameable-interactions';
import { useCallback, useMemo, useState } from 'react';
import type { CSSProperties } from 'react';
import { useLatest } from './useLatest';
import { mergeProps } from './mergeProps';
import type { MergedProps, NoProps, UserProps } from './mergeProps';

export type UseAnnouncerOptions = {
  format?: ((transaction: AnyTransaction) => string | null) | undefined;
};

export type LiveRegionProps = {
  role: 'status';
  'aria-live': 'polite';
  'aria-atomic': true;
  style: CSSProperties;
  children: string;
};

export type UseAnnouncerResult = {
  announce: (message: string) => void;
  onTransaction: (transaction: AnyTransaction) => void;
  getLiveRegionProps: <P extends object = NoProps>(
    userProps?: P & UserProps
  ) => MergedProps<P, LiveRegionProps>;
};

export function useAnnouncer(options: UseAnnouncerOptions = {}): UseAnnouncerResult {
  const [text, setText] = useState('');
  const latestText = useLatest(text);
  const latestFormat = useLatest(options.format ?? describeTransaction);

  const announce = useCallback(
    (message: string) => setText(distinctFrom(latestText.current, message)),
    [latestText]
  );

  const onTransaction = useCallback(
    (transaction: AnyTransaction) => {
      const message = latestFormat.current(transaction);
      if (message !== null) announce(message);
    },
    [announce, latestFormat]
  );

  const getLiveRegionProps = useCallback(
    <P extends object = NoProps>(userProps?: P & UserProps) =>
      mergeProps<P, LiveRegionProps>(userProps, {
        role: 'status',
        'aria-live': 'polite',
        'aria-atomic': true,
        style: VISUALLY_HIDDEN,
        children: text,
      }),
    [text]
  );

  return useMemo(
    () => ({ announce, onTransaction, getLiveRegionProps }),
    [announce, onTransaction, getLiveRegionProps]
  );
}
