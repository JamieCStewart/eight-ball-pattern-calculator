import { useMemo, useState } from 'react';
import { slip, speed, type Ball } from '../physics/ball';
import { DEFAULT_PHYSICS, type PhysicsConfig } from '../physics/config';
import { isMiscue } from '../physics/cueStrike';
import { overlaps, playLabShot, type LabContact } from './labShot';
import { SpeedGraph } from './SpeedGraph';
import { tableBounds, TableView } from './TableView';
import { usePlayback } from './usePlayback';

const { table, cue, objectBall } = DEFAULT_PHYSICS;
/** For comparison only: a cue ball the same as the object balls, as in American pool. */
const EQUAL_BALLS: PhysicsConfig = { ...DEFAULT_PHYSICS, cueBall: objectBall };
const DEGREES = 180 / Math.PI;

/** Shot settings in the units shown on screen. */
const INITIAL = {
  power: 25,
  direction: 0,
  side: 0,
  follow: 0,
  startX: Math.round(table.breakLineX * 1000),
  startY: (table.width / 2) * 1000,
  objectOn: true,
  objectX: 900,
  objectY: (table.width / 2) * 1000,
  equalBalls: false,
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

/** The cue ball 0.3 m from the object ball, hitting it full in the face. */
const STRAIGHT = {
  power: 30,
  direction: 0,
  side: 0,
  startX: 600,
  startY: INITIAL.startY,
  objectOn: true,
  objectX: 900,
  objectY: INITIAL.objectY,
};
const SETUPS: [string, Partial<Settings>][] = [
  // Just enough backspin to have worn off on arrival.
  ['Straight stun', { ...STRAIGHT, follow: -6 }],
  ['Straight follow', { ...STRAIGHT, follow: 40 }],
  ['Straight screw', { ...STRAIGHT, follow: -45 }],
  // Aimed at the object ball's edge and rolling from the start.
  ['Half ball', { ...STRAIGHT, follow: 40, startY: STRAIGHT.objectY - objectBall.radius * 1000 }],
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
  const config = settings.equalBalls ? EQUAL_BALLS : DEFAULT_PHYSICS;
  const { cueBall } = config;

  const shot = useMemo(
    () => ({
      direction: settings.direction / DEGREES,
      power: (settings.power / 100) * cue.maxSpeed,
      side: settings.side / 100,
      follow: settings.follow / 100,
    }),
    [settings],
  );
  const { lab, blocked } = useMemo(() => {
    const from = { x: settings.startX / 1000, y: settings.startY / 1000 };
    const object = { x: settings.objectX / 1000, y: settings.objectY / 1000 };
    const blocked = settings.objectOn && overlaps(config, from, object);
    const placed = settings.objectOn && !blocked ? object : undefined;
    return { lab: playLabShot(config, from, shot, placed), blocked };
  }, [
    config,
    settings.startX,
    settings.startY,
    settings.objectOn,
    settings.objectX,
    settings.objectY,
    shot,
  ]);
  const { time, playing, seek, restart, toggle } = usePlayback(lab.duration);

  const change = (part: Partial<Settings>) => {
    setSettings((s) => ({ ...s, ...part }));
    seek(0);
  };

  const [ball, object] = lab.result.positionAt(time);
  const points = lab.traces.flat();
  const start = lab.launch.position;
  const whole = tableBounds(table);
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const margin = 0.1;
  const view = wide
    ? {
        minX: Math.min(whole.minX, ...xs) - margin,
        minY: Math.min(whole.minY, ...ys) - margin,
        maxX: Math.max(whole.maxX, ...xs) + margin,
        maxY: Math.max(whole.maxY, ...ys) + margin,
      }
    : whole;
  const leaves = points.some((p) => p.x < 0 || p.x > table.length || p.y < 0 || p.y > table.width);
  const aimLength = 0.3;

  const readings: [string, string][] = [
    ['Cue speed', `${shot.power.toFixed(2)} m/s`],
    ['Ball launch speed', `${speed(lab.launch).toFixed(2)} m/s`],
    ['Slides for', `${lab.slideTime.toFixed(2)} s, ${lab.slideDistance.toFixed(2)} m`],
    ['Speed when the slide ends', `${lab.slideEndSpeed.toFixed(2)} m/s`],
    ['Cue ball travels', `${lab.distance.toFixed(2)} m`],
    ['Time to rest', `${lab.duration.toFixed(1)} s`],
    ['Squirt', squirtText(lab.squirt)],
  ];

  return (
    <main>
      <h1>Physics Lab</h1>
      <div className="lab">
        <div className="stage">
          <TableView
            table={table}
            view={view}
            label="Pool table with the balls' paths, baulk end on the left"
          >
            <line
              className="aim"
              x1={start.x}
              y1={start.y}
              x2={start.x + aimLength * Math.cos(shot.direction)}
              y2={start.y + aimLength * Math.sin(shot.direction)}
            />
            {lab.traces.map((trace, i) => (
              <polyline
                key={i}
                className={i === 0 ? 'path' : 'path object-path'}
                points={trace.map((p) => `${p.x},${p.y}`).join(' ')}
              />
            ))}
            <circle className="ghost" cx={start.x} cy={start.y} r={cueBall.radius} />
            {lab.contact && (
              <circle
                className="ghost"
                cx={lab.contact.at.x}
                cy={lab.contact.at.y}
                r={cueBall.radius}
              />
            )}
            {object && (
              <circle
                className="object-ball"
                cx={object.position.x}
                cy={object.position.y}
                r={object.radius}
              />
            )}
            {ball && (
              <circle
                className="cue-ball"
                cx={ball.position.x}
                cy={ball.position.y}
                r={ball.radius}
              />
            )}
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
              max={lab.duration}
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
              ? 'No cushions yet, so a ball runs off the table. The distances are what it would travel on endless cloth.'
              : 'This shot stops on the table.'}
          </p>
        </div>
        <div className="side">
          <section className="panel" aria-labelledby="shot-title">
            <h2 id="shot-title">Shot</h2>
            <h3>Object ball set-ups</h3>
            <div className="presets">
              {SETUPS.map(([name, part]) => (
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
            <h3>Strike</h3>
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
              step={0.1}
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
              step={0.1}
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
              step={0.1}
              value={settings.startY}
              onChange={(startY) => {
                change({ startY });
              }}
            />
            <div className="checks">
              <Check
                label="Object ball"
                checked={settings.objectOn}
                onChange={(objectOn) => {
                  change({ objectOn });
                }}
              />
              <Check
                label="Equal balls (to compare)"
                checked={settings.equalBalls}
                onChange={(equalBalls) => {
                  change({ equalBalls });
                }}
              />
            </div>
            {settings.objectOn && (
              <>
                <Field
                  label="Object x"
                  unit="mm"
                  min={26}
                  max={1803}
                  step={0.1}
                  value={settings.objectX}
                  onChange={(objectX) => {
                    change({ objectX });
                  }}
                />
                <Field
                  label="Object y"
                  unit="mm"
                  min={26}
                  max={889}
                  step={0.1}
                  value={settings.objectY}
                  onChange={(objectY) => {
                    change({ objectY });
                  }}
                />
              </>
            )}
            {blocked && (
              <p className="warning" role="status">
                ⚠ The balls would overlap, so the object ball has been left out.
              </p>
            )}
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
          {lab.contact && <ContactPanel contact={lab.contact} />}
          <SpeedGraph shot={lab} config={config} time={time} onSeek={seek} />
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

interface CheckProps {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}

function Check({ label, checked, onChange }: CheckProps) {
  return (
    <label>
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => {
          onChange(e.target.checked);
        }}
      />
      {label}
    </label>
  );
}

const degreesText = (angle: number) => `${(angle * DEGREES).toFixed(1)}°`;

/** How the ball is turning as it travels, in a player's words. */
function spinText(ball: Ball): string {
  const v = speed(ball);
  const u = slip(ball);
  // Surface speed over travel speed: 1 rolls, 0 is pure stun, negative is backspin.
  const roll = 1 - (u.x * ball.velocity.x + u.y * ball.velocity.y) / (v * v);
  if (ball.motion === 'rolling') return 'rolling';
  if (Math.abs(roll) < 0.03) return 'stun';
  return roll > 0 ? `${(roll * 100).toFixed(0)}% roll` : `${(-roll * 100).toFixed(0)}% backspin`;
}

function ContactPanel({ contact }: { contact: LabContact }) {
  const { cueBefore, cueAfter, objectAfter, deflection } = contact;
  const rows: [string, string][] = [
    ['Cue ball arrives', `${speed(cueBefore).toFixed(2)} m/s, ${spinText(cueBefore)}`],
    ['Cue ball leaves', `${speed(cueAfter).toFixed(2)} m/s`],
    ['Object ball leaves', `${speed(objectAfter).toFixed(2)} m/s`],
    ['Cut angle', degreesText(contact.cut)],
    ['Throw', degreesText(contact.thrown)],
    ['Balls part at', degreesText(contact.separation)],
    ['Cue ball turned, once rolling', deflection === undefined ? '–' : degreesText(deflection)],
  ];
  return (
    <section className="panel" aria-labelledby="contact-title">
      <h2 id="contact-title">Contact at {contact.time.toFixed(2)} s</h2>
      <table>
        <tbody>
          {rows.map(([name, value]) => (
            <tr key={name}>
              <th scope="row">{name}</th>
              <td>{value}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
