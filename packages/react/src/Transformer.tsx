'use client';
import { HANDLES, SKEW_HANDLES, handleCursor, toStyle } from 'frameable-core';
import type { Frame, Guide, Handle } from 'frameable-core';
import { EMPTY_FRAME, roomForHandles } from 'frameable-interactions';
import { useCallback, useEffect, useRef } from 'react';
import type { CSSProperties, HTMLAttributes, ReactNode } from 'react';
import { useFrame } from './useFrame';
import type { FrameController, UseFrameOptions } from './useFrame';
import { useLatest } from './useLatest';

type RootAttributes = Omit<
  HTMLAttributes<HTMLDivElement>,
  keyof UseFrameOptions | 'children' | 'className' | 'style' | 'draggable'
>;

type TransformerChrome = {
  attributes?: RootAttributes | undefined;
  handles?: readonly Handle[] | undefined;
  rotate?: boolean | undefined;
  skew?: boolean | undefined;
  draggable?: boolean | undefined;
  zoom?: number | undefined;
  className?: string | undefined;
  style?: CSSProperties | undefined;
  children?: ReactNode;
};

type StandaloneProps = Omit<UseFrameOptions, 'frame'> & {
  frame: Frame | null;
  controller?: undefined;
  onGuidesChange?: (guides: Guide[]) => void;
};

type ControlledProps = { controller: FrameController; frame?: undefined };

export type TransformerProps = Omit<TransformerChrome, 'attributes'> &
  RootAttributes &
  (StandaloneProps | ControlledProps);

function TransformerView({
  controller,
  handles = HANDLES,
  rotate = true,
  skew = false,
  draggable = true,
  zoom = 1,
  className,
  style,
  children,
  attributes = {},
}: TransformerChrome & { controller: FrameController }) {
  const { frame, operations } = controller;
  if (!frame) return null;
  const movable = draggable && operations.includes('move');
  const grip = controller.getDragProps(attributes);
  const root = controller.getKeyboardProps(movable ? grip : attributes);
  const rotateProps = controller.getRotateProps();
  const classes = ['frameable-transformer', className].filter(Boolean).join(' ');

  return (
    <div
      {...root}
      className={classes}
      data-active={controller.isActive ? '' : undefined}
      style={{
        ...toStyle(frame),
        ...(movable ? grip.style : { pointerEvents: 'none' }),
        ...({
          '--frameable-zoom': zoom,
          '--frameable-room': roomForHandles(frame, zoom),
        } as CSSProperties),
        ...style,
      }}
    >
      {skew &&
        operations.includes('skew') &&
        SKEW_HANDLES.map(handle => {
          const props = controller.getSkewProps(handle);
          return (
            <span
              key={handle}
              {...props}
              aria-hidden="true"
              className={`frameable-skew frameable-skew--${handle}`}
              style={{ ...props.style, pointerEvents: 'auto' }}
            />
          );
        })}
      {operations.includes('resize') &&
        handles.map(handle => {
          const props = controller.getHandleProps(handle);
          return (
            <span
              key={handle}
              {...props}
              aria-hidden="true"
              className={`frameable-handle frameable-handle--${handle}`}
              style={{
                ...props.style,
                pointerEvents: 'auto',
                ...({
                  '--frameable-cursor': handleCursor(handle, frame.rotation),
                } as CSSProperties),
              }}
            />
          );
        })}
      {rotate && operations.includes('rotate') && (
        <span
          {...rotateProps}
          aria-hidden="true"
          className="frameable-rotate"
          style={{ ...rotateProps.style, pointerEvents: 'auto' }}
        />
      )}
      {children}
    </div>
  );
}

type FrameOptionProps = Omit<StandaloneProps, 'controller' | 'frame'>;

function splitProps<P extends FrameOptionProps>({
  onChange,
  onTransaction,
  constraints,
  snap,
  snapThreshold,
  dragThreshold,
  pressDelay,
  disabled,
  interactiveSelector,
  modifiers,
  keyboardSteps,
  onDuplicate,
  inertia,
  label,
  surface,
  onGuidesChange,
  ...attributes
}: P) {
  const frameOptions = {
    onChange,
    onTransaction,
    constraints,
    snap,
    snapThreshold,
    dragThreshold,
    pressDelay,
    disabled,
    interactiveSelector,
    modifiers,
    keyboardSteps,
    onDuplicate,
    inertia,
    label,
    surface,
    onGuidesChange,
  } as FrameOptionProps;
  return { frameOptions, attributes };
}

function useGuidesReport(guides: Guide[], onGuidesChange: StandaloneProps['onGuidesChange']) {
  const latest = useLatest(onGuidesChange);
  const reported = useRef<Guide[]>([]);
  const report = useCallback(
    (next: Guide[]) => {
      if (next.length === 0 && reported.current.length === 0) return;
      reported.current = next;
      latest.current?.(next);
    },
    [latest]
  );
  useEffect(() => report(guides), [guides, report]);
  useEffect(() => () => report([]), [report]);
}

function StandaloneTransformer({
  frame,
  onGuidesChange,
  onChange,
  chrome,
  ...frameOptions
}: Omit<StandaloneProps, 'controller'> & { chrome: TransformerChrome }) {
  const latestFrame = useLatest(frame);
  const result = useFrame({
    ...frameOptions,
    frame: frame ?? EMPTY_FRAME,
    disabled: frameOptions.disabled || frame === null,
    onChange: next => {
      if (latestFrame.current !== null) onChange(next);
    },
  });
  useGuidesReport(result.guides, onGuidesChange);

  return <TransformerView controller={{ ...result, frame }} {...chrome} />;
}

export function Transformer(props: TransformerProps) {
  const {
    handles,
    rotate,
    skew,
    draggable,
    zoom,
    className,
    style,
    children,
    controller,
    frame,
    ...rest
  } = props;
  const { frameOptions, attributes } = splitProps(rest as FrameOptionProps);
  const chrome: TransformerChrome = {
    handles,
    rotate,
    skew,
    draggable,
    zoom,
    className,
    style,
    children,
    attributes,
  };
  if (controller) return <TransformerView controller={controller} {...chrome} />;
  return <StandaloneTransformer {...frameOptions} frame={frame ?? null} chrome={chrome} />;
}
