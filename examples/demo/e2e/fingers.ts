import type { BrowserContext, CDPSession, Page } from '@playwright/test';
import type { Point } from 'frameable-core';
import { shifted } from './editor';

const STEPS = 6;

type Touch = Point & { id: number };

type Driver = {
  down: (touches: Touch[]) => Promise<unknown>;
  move: (touches: Touch[]) => Promise<unknown>;
  up: (lifted: Touch[], left: Touch[]) => Promise<unknown>;
};

function devToolsDriver(session: CDPSession): Driver {
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', touchPoints: Touch[]) =>
    session.send('Input.dispatchTouchEvent', { type, touchPoints });
  return {
    down: touches => send('touchStart', touches),
    move: touches => send('touchMove', touches),
    up: (lifted, left) => send('touchEnd', left.length > 0 ? lifted : []),
  };
}

type PressedElements = { pressedByFinger?: Map<number, Element> };

function eventsDriver(page: Page): Driver {
  const dispatch = (type: 'pointerdown' | 'pointermove' | 'pointerup', touches: Touch[]) =>
    page.evaluate(
      ([name, points]) => {
        const pressed = ((window as PressedElements).pressedByFinger ??= new Map());
        for (const { id, x, y } of points) {
          const under = document.elementFromPoint(x, y) ?? document.body;
          if (name === 'pointerdown') pressed.set(id, under);
          const captured = pressed.get(id);
          const isLifted = name === 'pointerup';
          (captured?.isConnected ? captured : under).dispatchEvent(
            new PointerEvent(name, {
              bubbles: true,
              cancelable: true,
              composed: true,
              pointerId: id + 100,
              pointerType: 'touch',
              isPrimary: id === 0,
              button: name === 'pointermove' ? -1 : 0,
              buttons: isLifted ? 0 : 1,
              clientX: x,
              clientY: y,
            })
          );
          if (isLifted) pressed.delete(id);
        }
      },
      [type, touches] as const
    );
  return {
    down: touches => dispatch('pointerdown', touches.slice(-1)),
    move: touches => dispatch('pointermove', touches),
    up: lifted => dispatch('pointerup', lifted),
  };
}

export class Fingers {
  private touches: Touch[] = [];

  private constructor(private readonly driver: Driver) {}

  static async on(page: Page, context: BrowserContext): Promise<Fingers> {
    const hasDevTools = context.browser()?.browserType().name() === 'chromium';
    return new Fingers(
      hasDevTools ? devToolsDriver(await context.newCDPSession(page)) : eventsDriver(page)
    );
  }

  async press(...points: Point[]) {
    for (const point of points) {
      this.touches = [...this.touches, { ...point, id: this.touches.length }];
      await this.driver.down(this.touches);
    }
  }

  async glideTo(...targets: Point[]) {
    const from = this.touches;
    for (let step = 1; step <= STEPS; step += 1) {
      this.touches = from.map((touch, index) => {
        const target = targets[index] ?? touch;
        const dx = ((target.x - touch.x) * step) / STEPS;
        const dy = ((target.y - touch.y) * step) / STEPS;
        return { id: touch.id, ...shifted(touch, dx, dy) };
      });
      await this.driver.move(this.touches);
    }
  }

  async liftLast() {
    const lifted = this.touches.slice(-1);
    this.touches = this.touches.slice(0, -1);
    await this.driver.up(lifted, this.touches);
  }

  async lift() {
    const lifted = this.touches;
    this.touches = [];
    await this.driver.up(lifted, []);
  }
}
