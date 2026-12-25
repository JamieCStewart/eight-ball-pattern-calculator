import { useState, type PointerEvent } from 'react';
import { speed } from '../physics/ball';
import type { PhysicsConfig } from '../physics/config';
import { ballAt } from '../physics/motion';
import { rollSpeed, type LabShot } from './labShot';

const W = 560;
const H = 240;
const M = { left: 44, right: 12, top: 22, bottom: 34 };
const POINTS = 160;

/** Round tick spacing giving about `count` steps over `span`. */
function tickStep(span: number, count: number): number {
  const raw = span / count;
  const power = 10 ** Math.floor(Math.log10(raw));
  return ([1, 2, 5].find((m) => m * power >= raw) ?? 10) * power;
}

function ticks(from: number, to: number, count: number): number[] {
  const step = tickStep(to - from, count);
  const first = Math.ceil(from / step - 1e-9);
  const last = Math.floor(to / step + 1e-9);
  return Array.from({ length: last - first + 1 }, (_, i) =>
    Number(((first + i) * step).toPrecision(6)),
  );
}

interface SpeedGraphProps {
  shot: LabShot;
  config: PhysicsConfig;
  time: number;
  onSeek: (t: number) => void;
}

export function SpeedGraph({ shot, config, time, onSeek }: SpeedGraphProps) {
  const [wholeShot, setWholeShot] = useState(false);
  const [hover, setHover] = useState<number | null>(null);
  const contactTime = shot.contact?.time;
  const interest = Math.max(3 * shot.slideTime, 0.2, 2.5 * (contactTime ?? 0));
  const startWindow = Math.min(shot.duration, interest);
  const hitTime = Math.min(contactTime ?? Infinity, shot.cushion?.time ?? Infinity);
  const slidesInto = hitTime <= shot.slideTime;
  const end = wholeShot ? shot.duration : startWindow;

  // Include both sides of every change of motion, so corners and jumps in the line are sharp.
  const times = Array.from({ length: POINTS + 1 }, (_, i) => (end * i) / POINTS);
  const samples = [...times, ...shot.path.flatMap((s) => [s.start * (1 - 1e-9), s.start])]
    .filter((t) => t <= end)
    .sort((a, b) => a - b)
    .map((t) => {
      const ball = ballAt(shot.path, t, config);
      return { t, speed: speed(ball), roll: rollSpeed(ball) };
    });
  const values = samples.flatMap((s) => [s.speed, s.roll]);
  const high = Math.max(...values) * 1.08;
  const low = Math.min(0, ...values) * 1.08;
  const x = (t: number) => M.left + (t / end) * (W - M.left - M.right);
  const y = (v: number) => M.top + ((high - v) / (high - low)) * (H - M.top - M.bottom);
  const line = (key: 'speed' | 'roll') =>
    samples.map((s) => `${x(s.t).toFixed(2)},${y(s[key]).toFixed(2)}`).join(' ');

  const cursor = hover ?? (time <= end ? time : null);
  const reading = ballAt(shot.path, hover ?? time, config);

  const timeAt = (event: PointerEvent<SVGSVGElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const px = ((event.clientX - box.left) / box.width) * W;
    return Math.min(end, Math.max(0, ((px - M.left) / (W - M.left - M.right)) * end));
  };

  return (
    <section className="panel" aria-labelledby="graph-title">
      <div className="panel-head">
        <h2 id="graph-title">Cue ball speed over time</h2>
        <div className="choice" role="group" aria-label="Time range">
          <button
            type="button"
            aria-pressed={!wholeShot}
            onClick={() => {
              setWholeShot(false);
            }}
          >
            Launch
          </button>
          <button
            type="button"
            aria-pressed={wholeShot}
            onClick={() => {
              setWholeShot(true);
            }}
          >
            Whole shot
          </button>
        </div>
      </div>
      <p className="legend">
        <span>
          <i className="key key-speed" />
          <b>{speed(reading).toFixed(2)}</b> ball speed
        </span>
        <span>
          <i className="key key-roll" />
          <b>{rollSpeed(reading).toFixed(2)}</b> roll speed (surface turning)
        </span>
        <span>
          m/s at {(hover ?? time).toFixed(2)} s, <b>{reading.motion}</b>
        </span>
      </p>
      <svg
        className="graph"
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label="Ball speed and roll speed against time. The lines meet when sliding turns to rolling."
        onPointerMove={(e) => {
          setHover(timeAt(e));
        }}
        onPointerLeave={() => {
          setHover(null);
        }}
        onClick={() => {
          if (hover !== null) onSeek(hover);
        }}
      >
        {ticks(low, high, 7).map((v) => (
          <g key={v}>
            <line
              className={v === 0 ? 'axis' : 'grid'}
              x1={M.left}
              x2={W - M.right}
              y1={y(v)}
              y2={y(v)}
            />
            <text x={M.left - 6} y={y(v)} dy="0.35em" textAnchor="end">
              {v}
            </text>
          </g>
        ))}
        {ticks(0, end, 6).map((t) => (
          <text key={t} x={x(t)} y={H - M.bottom + 16} textAnchor="middle">
            {t}
          </text>
        ))}
        <text x={M.left} y={12}>
          m/s
        </text>
        <text x={W - M.right} y={H - 4} textAnchor="end">
          seconds
        </text>
        {shot.slideTime > 0 && !slidesInto && (
          <g>
            <line
              className="transition"
              x1={x(shot.slideTime)}
              x2={x(shot.slideTime)}
              y1={M.top}
              y2={H - M.bottom}
            />
            <text x={x(shot.slideTime) + 5} y={M.top + 4}>
              starts rolling
            </text>
          </g>
        )}
        {contactTime !== undefined && (
          <g>
            <line
              className="transition"
              x1={x(contactTime)}
              x2={x(contactTime)}
              y1={M.top}
              y2={H - M.bottom}
            />
            <text x={x(contactTime) + 5} y={M.top + 18}>
              contact
            </text>
          </g>
        )}
        <polyline className="line-roll" points={line('roll')} />
        <polyline className="line-speed" points={line('speed')} />
        {cursor !== null && (
          <line className="cursor" x1={x(cursor)} x2={x(cursor)} y1={M.top} y2={H - M.bottom} />
        )}
      </svg>
    </section>
  );
}
