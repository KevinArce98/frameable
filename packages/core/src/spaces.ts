import { center, localToSurface, normalizeAngle, surfaceToLocal } from './geometry';
import { applyToGroup } from './group';
import { isSkewed } from './shear';
import type { Frame, Point } from './types';

function insideOf({ width, height }: Frame): Frame {
  return { x: 0, y: 0, width, height, rotation: 0 };
}

function onlyTurns(parent: Frame): boolean {
  return !parent.flipX && !parent.flipY && !isSkewed(parent);
}

function placeAround(frame: Frame, { x, y }: Point, rotation: number): Frame {
  return {
    ...frame,
    x: x - frame.width / 2,
    y: y - frame.height / 2,
    rotation: normalizeAngle(rotation),
  };
}

export function toParentSpace(child: Frame, parent: Frame): Frame {
  if (!onlyTurns(parent)) return applyToGroup([child], insideOf(parent), parent)[0] ?? child;
  const { x, y } = center(child);
  const local = { x: x - parent.width / 2, y: y - parent.height / 2 };
  return placeAround(child, localToSurface(parent, local), child.rotation + parent.rotation);
}

export function toChildSpace(frame: Frame, parent: Frame): Frame {
  if (!onlyTurns(parent)) return applyToGroup([frame], parent, insideOf(parent))[0] ?? frame;
  const { x, y } = surfaceToLocal(parent, center(frame));
  const inside = { x: x + parent.width / 2, y: y + parent.height / 2 };
  return placeAround(frame, inside, frame.rotation - parent.rotation);
}
