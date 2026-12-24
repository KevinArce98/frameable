'use client';
import { HANDLES, SKEW_HANDLES, handleCursor, toStyle } from 'frameable-core';
import type { Frame, Guide, Handle } from 'frameable-core';
import { EMPTY_FRAME } from 'frameable-interactions';
import { useEffect } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { useFrame } from './useFrame';
import type { FrameController, UseFrameOptions } from './useFrame';

type TransformerChrome = {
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

export type TransformerProps = TransformerChrome & (StandaloneProps | ControlledProps);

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
}: TransformerChrome & { controller: FrameController }) {
  const { frame, operations } = controller;
  if (!frame) return null;
  const movable = draggable && operations.includes('move');
  const drag = controller.getDragProps();
  const rotateProps = controller.getRotateProps();
  const classes = ['frameable-transformer', className].filter(Boolean).join(' ');

  return (
    <div
      {...controller.getKeyboardProps()}
      {...(movable ? drag : {})}
      className={classes}
      data-active={controller.isActive ? '' : undefined}
      style={{
        ...toStyle(frame),
        ...(movable ? drag.style : { pointerEvents: 'none' }),
        ...({ '--frameable-zoom': zoom } as CSSProperties),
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

function StandaloneTransformer({
  frame,
  onGuidesChange,
  chrome,
  ...frameOptions
}: Omit<StandaloneProps, 'controller'> & { chrome: TransformerChrome }) {
  const result = useFrame({
    ...frameOptions,
    frame: frame ?? EMPTY_FRAME,
    disabled: frameOptions.disabled || frame === null,
  });
  const { guides } = result;

  useEffect(() => {
    onGuidesChange?.(guides);
  }, [guides, onGuidesChange]);

  useEffect(
    () => () => {
      onGuidesChange?.([]);
    },
    [onGuidesChange]
  );

  return <TransformerView controller={{ ...result, frame }} {...chrome} />;
}

export function Transformer(props: TransformerProps) {
  const { handles, rotate, skew, draggable, zoom, className, style, children, ...rest } = props;
  const chrome: TransformerChrome = {
    handles,
    rotate,
    skew,
    draggable,
    zoom,
    className,
    style,
    children,
  };
  if (rest.controller) return <TransformerView controller={rest.controller} {...chrome} />;
  return <StandaloneTransformer {...(rest as StandaloneProps)} chrome={chrome} />;
}
