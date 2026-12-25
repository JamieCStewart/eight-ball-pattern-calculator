import { useMemo, useState } from 'react';
import { speed } from '../physics/ball';
import { DEFAULT_PHYSICS } from '../physics/config';
import { isMiscue } from '../physics/cueStrike';
import { ballAt } from '../physics/motion';
import { playLabShot } from './labShot';
import { SpeedGraph } from './SpeedGraph';
import { tableBounds, TableView } from './TableView';
import { usePlayback } from './usePlayback';

const config = DEFAULT_PHYSICS;
const { table, cue, cueBall } = config;
const DEGREES = 180 / Math.PI;

/** Shot settings in the units shown on screen. */
const INITIAL = {
  power: 25,
  direction: 0,
  side: 0,
  follow: 0,
  startX: Math.round(table.breakLineX * 1000),
  startY: Math.round((table.width / 2) * 1000),
};
type Settings = typeof INITIAL;

const PRESETS: [string, Partial<Settings>][] = [
  ['Soft', { power: 7 }],
  ['Medium', { power: 25 }],
  ['Hard', { power: 60 }],
  ['Centre ball', { side: 0, follow: 0 }],
  ['Topspin', { side: 0, follow: 45 }],
  ['Screw', { side: 0, follow: -45 }],
  ['Left side', { side: -45, follow: 0 }],
  ['Right side', { side: 45, follow: 0 }],
];

interface FieldProps {
  label: string;
  unit: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (value: number) => void;
}

function Field({ label, unit, value, min, max, step = 1, onChange }: FieldProps) {
  const set = (text: string) => {
    const next = Number(text);
    if (text !== '' && Number.isFinite(next)) onChange(Math.min(max, Math.max(min, next)));
  };
  const range = { min, max, step, value };
  return (
    <div className="field">
      <span>{label}</span>
      <input
        type="range"
        aria-label={label}
        {...range}
        onChange={(e) => {
          set(e.target.value);
        }}
      />
      <input
        type="number"
        aria-label={`${label}, ${unit}`}
        {...range}
        onChange={(e) => {
          set(e.target.value);
        }}
      />
      <span className="unit">{unit}</span>
    </div>
  );
}

export function PhysicsLab() {
  const [settings, setSettings] = useState(INITIAL);
  const [wide, setWide] = useState(false);

  const shot = useMemo(
    () => ({
      direction: settings.direction / DEGREES,
      power: (settings.power / 100) * cue.maxSpeed,
      side: settings.side / 100,
      follow: settings.follow / 100,
    }),
    [settings],
  );
  const result = useMemo(
    () => playLabShot(config, { x: settings.startX / 1000, y: settings.startY / 1000 }, shot),
    [settings.startX, settings.startY, shot],
  );
  const { time, playing, seek, restart, toggle } = usePlayback(result.duration);

  const change = (part: Partial<Settings>) => {
    setSettings((s) => ({ ...s, ...part }));
    seek(0);
  };

  const ball = ballAt(result.path, time, config);
  const start = result.launch.position;
  const whole = tableBounds(table);
  const xs = result.trace.map((p) => p.x);
  const ys = result.trace.map((p) => p.y);
  const margin = 0.1;
  const view = wide
    ? {
        minX: Math.min(whole.minX, ...xs) - margin,
        minY: Math.min(whole.minY, ...ys) - margin,
        maxX: Math.max(whole.maxX, ...xs) + margin,
        maxY: Math.max(whole.maxY, ...ys) + margin,
      }
    : whole;
  const leaves =
    result.final.position.x < 0 ||
    result.final.position.x > table.length ||
    result.final.position.y < 0 ||
    result.final.position.y > table.width;
  const aimLength = 0.3;

  const readings: [string, string][] = [
    ['Cue speed', `${shot.power.toFixed(2)} m/s`],
    ['Ball launch speed', `${speed(result.launch).toFixed(2)} m/s`],
    ['Slides for', `${result.slideTime.toFixed(2)} s, ${result.slideDistance.toFixed(2)} m`],
    ['Speed when rolling starts', `${result.rollingSpeed.toFixed(2)} m/s`],
    ['Total distance', `${result.distance.toFixed(2)} m`],
    ['In table lengths', (result.distance / table.length).toFixed(1)],
    ['Time to rest', `${result.duration.toFixed(1)} s`],
    ['Squirt', squirtText(result.squirt)],
  ];

  return (
    <main>
      <h1>Physics Lab</h1>
      <div className="lab">
        <div className="stage">
          <TableView
            table={table}
            view={view}
            label="Pool table with the cue ball's path, baulk end on the left"
          >
            <line
              className="aim"
              x1={start.x}
              y1={start.y}
              x2={start.x + aimLength * Math.cos(shot.direction)}
              y2={start.y + aimLength * Math.sin(shot.direction)}
            />
            <polyline
              className="path"
              points={result.trace.map((p) => `${p.x},${p.y}`).join(' ')}
            />
            <circle className="ghost" cx={start.x} cy={start.y} r={cueBall.radius} />
            <circle
              className="cue-ball"
              cx={ball.position.x}
              cy={ball.position.y}
              r={cueBall.radius}
            />
          </TableView>
          <div className="transport">
            <button type="button" className="primary" onClick={restart}>
              Shoot
            </button>
            <button type="button" onClick={toggle}>
              {playing ? 'Pause' : 'Play'}
            </button>
            <input
              type="range"
              aria-label="Time"
              min={0}
              max={result.duration}
              step="any"
              value={time}
              onChange={(e) => {
                seek(Number(e.target.value));
              }}
            />
            <output>{time.toFixed(2)} s</output>
            <label>
              <input
                type="checkbox"
                checked={wide}
                onChange={(e) => {
                  setWide(e.target.checked);
                }}
              />
              Zoom out to whole path
            </label>
          </div>
          <p className="note">
            {leaves
              ? 'No cushions yet, so this shot runs off the table. Total distance shows how far it would travel on endless cloth.'
              : 'This shot stops on the table.'}
          </p>
        </div>
        <div className="side">
          <section className="panel" aria-labelledby="shot-title">
            <h2 id="shot-title">Shot</h2>
            <div className="presets">
              {PRESETS.map(([name, part]) => (
                <button
                  key={name}
                  type="button"
                  onClick={() => {
                    change(part);
                  }}
                >
                  {name}
                </button>
              ))}
            </div>
            <Field
              label="Power"
              unit="%"
              min={1}
              max={100}
              value={settings.power}
              onChange={(power) => {
                change({ power });
              }}
            />
            <Field
              label="Direction"
              unit="°"
              min={-180}
              max={180}
              step={0.5}
              value={settings.direction}
              onChange={(direction) => {
                change({ direction });
              }}
            />
            <Field
              label="Side (+ right)"
              unit="% R"
              min={-60}
              max={60}
              value={settings.side}
              onChange={(side) => {
                change({ side });
              }}
            />
            <Field
              label="Follow (− screw)"
              unit="% R"
              min={-60}
              max={60}
              value={settings.follow}
              onChange={(follow) => {
                change({ follow });
              }}
            />
            <Field
              label="Start x"
              unit="mm"
              min={24}
              max={1804}
              value={settings.startX}
              onChange={(startX) => {
                change({ startX });
              }}
            />
            <Field
              label="Start y"
              unit="mm"
              min={24}
              max={890}
              value={settings.startY}
              onChange={(startY) => {
                change({ startY });
              }}
            />
            {isMiscue(shot, cue) && (
              <p className="warning" role="status">
                ⚠ Miscue: the tip is more than {cue.miscueLimit * 100}% of the radius off centre.
              </p>
            )}
          </section>
          <section className="panel" aria-labelledby="readings-title">
            <h2 id="readings-title">Readings</h2>
            <table>
              <tbody>
                {readings.map(([name, value]) => (
                  <tr key={name}>
                    <th scope="row">{name}</th>
                    <td>{value}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
          <SpeedGraph shot={result} config={config} time={time} onSeek={seek} />
        </div>
      </div>
    </main>
  );
}

function squirtText(angle: number): string {
  const degrees = Math.abs(angle * DEGREES);
  if (degrees < 0.005) return 'none';
  return `${degrees.toFixed(2)}° to the ${angle > 0 ? 'left' : 'right'}`;
}
