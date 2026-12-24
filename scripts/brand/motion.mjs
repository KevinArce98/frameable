const SAMPLES_PER_SECOND = 30;

function bezierPoint(t, first, second) {
  const rest = 1 - t;
  return 3 * rest * rest * t * first + 3 * rest * t * t * second + t * t * t;
}

function createEase(x1, y1, x2, y2) {
  const ease = progress => {
    let low = 0;
    let high = 1;
    for (let i = 0; i < 40; i++) {
      const middle = (low + high) / 2;
      if (bezierPoint(middle, x1, x2) < progress) low = middle;
      else high = middle;
    }
    return bezierPoint((low + high) / 2, y1, y2);
  };
  return Object.assign(ease, { spline: `${x1} ${y1} ${x2} ${y2}` });
}

export const EASES = {
  hold: createEase(0, 0, 1, 1),
  drag: createEase(0.5, 0, 0.18, 1),
  travel: createEase(0.4, 0, 0.2, 1),
};

export function sampleTimeline(steps) {
  const samples = [];
  const knots = [];
  let time = 0;
  for (const { seconds, ease, at } of steps) {
    const count = Math.max(1, Math.round(seconds * SAMPLES_PER_SECOND));
    knots.push({ time, state: at(0), spline: ease.spline });
    for (let i = 0; i < count; i++)
      samples.push({ time: time + (seconds * i) / count, state: at(ease(i / count)) });
    time += seconds;
  }
  const last = steps.at(-1).at(1);
  samples.push({ time, state: last });
  knots.push({ time, state: last });
  return { samples, knots, duration: time };
}

const number = value => String(Math.round(value * 100) / 100);
const keyTime = (time, duration) => String(Math.round((time / duration) * 1e5) / 1e5);

function simplify(points, tolerance) {
  const kept = new Set([0, points.length - 1]);
  const visit = (from, to) => {
    let worst = tolerance;
    let index = -1;
    for (let i = from + 1; i < to; i++) {
      const progress = (points[i].time - points[from].time) / (points[to].time - points[from].time);
      const error = Math.max(
        ...points[i].value.map((value, axis) => {
          const start = points[from].value[axis];
          return Math.abs(value - (start + (points[to].value[axis] - start) * progress));
        })
      );
      if (error > worst) {
        worst = error;
        index = i;
      }
    }
    if (index < 0) return;
    kept.add(index);
    visit(from, index);
    visit(index, to);
  };
  visit(0, points.length - 1);
  return points.filter((_, i) => kept.has(i));
}

const nothing = () => '';

export function createAnimator({ samples, knots, duration }, { animated, stillAt = 0 }) {
  if (!animated) {
    const states = [samples.findLast(({ time }) => time <= stillAt).state];
    return { states, attribute: nothing, transform: nothing, discrete: nothing, eased: nothing };
  }
  const states = samples.map(({ state }) => state);
  const timing = `dur="${number(duration)}s" repeatCount="indefinite"`;

  const linear = (read, tolerance = 0.12) => {
    const points = samples.map(({ time, state }) => ({ time, value: [read(state)].flat() }));
    const isStill = points.every(({ value }) =>
      value.every((entry, axis) => Math.abs(entry - points[0].value[axis]) < 0.01)
    );
    if (isStill) return null;
    const kept = simplify(points, tolerance);
    return {
      values: kept.map(({ value }) => value.map(number).join(' ')).join(';'),
      keyTimes: kept.map(({ time }) => keyTime(time, duration)).join(';'),
    };
  };

  return {
    states,
    attribute(name, read) {
      const track = linear(read);
      return track
        ? `<animate attributeName="${name}" ${timing} values="${track.values}" keyTimes="${track.keyTimes}"/>`
        : '';
    },
    transform(type, read) {
      const track = linear(read, type === 'rotate' ? 0.02 : 0.12);
      return track
        ? `<animateTransform attributeName="transform" type="${type}" ${timing} values="${track.values}" keyTimes="${track.keyTimes}"/>`
        : '';
    },
    discrete(name, read, { type, every = 1 } = {}) {
      const changes = [];
      samples.forEach(({ time, state }, i) => {
        if (i % every !== 0 && i !== samples.length - 1) return;
        const value = String(read(state));
        if (changes.at(-1)?.value !== value) changes.push({ time, value });
      });
      if (changes.length < 2) return '';
      const values = changes.map(({ value }) => value).join(';');
      const keyTimes = changes.map(({ time }) => keyTime(time, duration)).join(';');
      const tag = type ? `animateTransform` : 'animate';
      return `<${tag} attributeName="${name}"${type ? ` type="${type}"` : ''} calcMode="discrete" ${timing} values="${values}" keyTimes="${keyTimes}"/>`;
    },
    eased(name, read) {
      const values = knots.map(({ state }) => read(state));
      const points = knots
        .map((knot, i) => ({ ...knot, value: values[i] }))
        .filter(({ value }, i) => value !== values[i - 1] || value !== values[i + 1]);
      return `<animate attributeName="${name}" calcMode="spline" ${timing} values="${points.map(({ value }) => value).join(';')}" keyTimes="${points.map(({ time }) => keyTime(time, duration)).join(';')}" keySplines="${points
        .slice(0, -1)
        .map(({ spline }) => spline)
        .join(';')}"/>`;
    },
  };
}
