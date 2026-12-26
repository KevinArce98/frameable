import type { CDPSession } from '@playwright/test';
import type { Point } from 'frameable-core';
import { shifted } from './editor';

const STEPS = 6;

type TouchPoint = Point & { id: number };

export class Fingers {
  private points: Point[] = [];

  constructor(private readonly session: CDPSession) {}

  private get touchPoints(): TouchPoint[] {
    return this.points.map((point, id) => ({ ...point, id }));
  }

  private send(type: 'touchStart' | 'touchMove' | 'touchEnd', touchPoints: TouchPoint[]) {
    return this.session.send('Input.dispatchTouchEvent', { type, touchPoints });
  }

  async press(...points: Point[]) {
    for (const point of points) {
      this.points.push(point);
      await this.send('touchStart', this.touchPoints);
    }
  }

  async glideTo(...targets: Point[]) {
    const from = this.points;
    for (let step = 1; step <= STEPS; step += 1) {
      this.points = from.map((point, index) => {
        const target = targets[index] ?? point;
        return shifted(
          point,
          ((target.x - point.x) * step) / STEPS,
          ((target.y - point.y) * step) / STEPS
        );
      });
      await this.send('touchMove', this.touchPoints);
    }
  }

  async liftLast() {
    const last = this.touchPoints.slice(-1);
    this.points.pop();
    await this.send('touchEnd', last);
  }

  async lift() {
    this.points = [];
    await this.send('touchEnd', []);
  }
}
