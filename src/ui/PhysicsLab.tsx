import { useMemo, useState } from 'react';
import { ballAtRest, CUE_BALL, slip, speed, type Ball } from '../physics/ball';
import { DEFAULT_PHYSICS, type PhysicsConfig } from '../physics/config';
import { isMiscue } from '../physics/cueStrike';
import { aimAt, colourOf, rack, randomBreak, scatter } from '../physics/rack';
import { seeded } from '../physics/random';
import {
  overlaps,
  playLabShot,
  tally,
  type LabContact,
  type LabCushion,
  type LabTally,
} from './labShot';
import { SpeedGraph } from './SpeedGraph';
import type { ShotEvent } from '../physics/simulate';
import { TableView } from './TableView';
import { usePlayback } from './usePlayback';

const { table, cue, objectBall } = DEFAULT_PHYSICS;
/** For comparison only: a cue ball the same as the object balls, as in American pool. */
const EQUAL_BALLS: PhysicsConfig = { ...DEFAULT_PHYSICS, cueBall: objectBall };
const DEGREES = 180 / Math.PI;

/** Which object balls are on the table. */
type Layout = 'none' | 'one' | 'rack' | 'scatter';
const LAYOUTS: [Layout, string][] = [
  ['none', 'None'],
  ['one', 'One'],
  ['rack', 'Full rack'],
  ['scatter', 'Scattered'],
];

/** Shot settings in the units shown on screen. */
const INITIAL = {
  power: 21,
  direction: 0,
  side: 0,
  follow: 0,
  startX: Math.round(table.breakLineX * 1000),
  startY: (table.width / 2) * 1000,
  layout: 'one' as Layout,
  objectX: 900,
  objectY: (table.width / 2) * 1000,
  /** Picks a random break, or where scattered balls lie. The same number repeats it. */
  seed: 1,
  equalBalls: false,
};
type Settings = typeof INITIAL;

const PRESETS: [string, Partial<Settings>][] = [
  ['Soft', { power: 6 }],
  ['Medium', { power: 21 }],
  ['Hard', { power: 51 }],
  ['Centre ball', { side: 0, follow: 0 }],
  ['Topspin', { side: 0, follow: 45 }],
  ['Screw', { side: 0, follow: -45 }],
  ['Left side', { side: -45, follow: 0 }],
  ['Right side', { side: 45, follow: 0 }],
];

/** The cue ball 0.3 m from the object ball, hitting it full in the face. */
const STRAIGHT = {
  power: 26,
  direction: 0,
  side: 0,
  startX: 600,
  startY: INITIAL.startY,
  layout: 'one' as const,
  objectX: 900,
  objectY: INITIAL.objectY,
};
const CUSHION = {
  power: 21,
  side: 0,
  follow: 0,
  startX: 400,
  startY: 300,
  layout: 'none' as const,
};
/** Along the right-hand cushion, just too far out to go cleanly into the corner. */
const JAW = {
  direction: 0,
  side: 0,
  follow: 0,
  startX: 1200,
  startY: 42.5,
  layout: 'none' as const,
};
const CUSHION_SETUPS: [string, Partial<Settings>][] = [
  ['Square on', { ...CUSHION, direction: 90 }],
  ['At an angle', { ...CUSHION, direction: 70 }],
  ['Jaw, hard', { ...JAW, power: 51 }],
  ['Jaw, soft', { ...JAW, power: 7 }],
];
const SETUPS: [string, Partial<Settings>][] = [
  // Just enough backspin to have worn off on arrival.
  ['Straight stun', { ...STRAIGHT, follow: -6 }],
  ['Straight follow', { ...STRAIGHT, follow: 40 }],
  ['Straight screw', { ...STRAIGHT, follow: -45 }],
  // Aimed at the object ball's edge and rolling from the start.
  ['Half ball', { ...STRAIGHT, follow: 40, startY: STRAIGHT.objectY - objectBall.radius * 1000 }],
];

const round = (value: number) => Math.round(value * 10) / 10;

/** Random breaks and layouts are numbered from 1 to this. */
const SEEDS = 9999;
const newSeed = () => 1 + Math.floor(Math.random() * SEEDS);

/** A break from a random place, with a random slight error of aim. */
function randomised(seed: number): Partial<Settings> {
  const { balls, direction } = randomBreak(DEFAULT_PHYSICS, seeded(seed));
  return {
    layout: 'rack',
    seed,
    // Just behind the break line.
    startX: Math.floor(table.breakLineX * 10000) / 10,
    startY: round((balls[0]?.position.y ?? 0) * 1000),
    direction: round(direction * DEGREES),
  };
}
const BREAKS: [string, number][] = [
  ['Break', 100],
  ['Soft break', 43],
];

/** Balls all over the table, with the cue ball aimed at one of them. */
function scattered(seed: number): Partial<Settings> {
  const [cueBall, target] = scatter(DEFAULT_PHYSICS, 15, seeded(seed));
  if (!cueBall || !target) throw new Error('There are always sixteen balls');
  return {
    layout: 'scatter',
    seed,
    startX: round(cueBall.position.x * 1000),
    startY: round(cueBall.position.y * 1000),
    direction: round(aimAt(cueBall, target) * DEGREES),
  };
}

const fullTable = (layout: Layout, seed: number) =>
  layout === 'scatter' ? scattered(seed) : randomised(seed);

function objectBalls({ layout, seed, objectX, objectY }: Settings): Ball[] {
  switch (layout) {
    case 'none':
      return [];
    case 'one':
      return [ballAtRest('object', objectBall, { x: objectX / 1000, y: objectY / 1000 })];
    case 'rack':
      return rack(DEFAULT_PHYSICS, seeded(seed));
    case 'scatter':
      return scatter(DEFAULT_PHYSICS, 15, seeded(seed)).slice(1);
  }
}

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
  const { layout, seed, objectX, objectY } = settings;
  const objects = useMemo(
    () => objectBalls({ ...INITIAL, layout, seed, objectX, objectY }),
    [layout, seed, objectX, objectY],
  );
  const { lab, blocked } = useMemo(() => {
    const from = { x: settings.startX / 1000, y: settings.startY / 1000 };
    const clear = objects.filter((b) => !overlaps(config, from, b));
    return {
      lab: playLabShot(config, from, shot, clear),
      blocked: clear.length < objects.length,
    };
  }, [config, settings.startX, settings.startY, objects, shot]);
  const { time, playing, seek, restart, toggle } = usePlayback(lab.duration);

  const change = (part: Partial<Settings>) => {
    setSettings((s) => ({ ...s, ...part }));
    seek(0);
  };
  const [ball, ...others] = lab.result.positionAt(time);
  const full = layout === 'rack' || layout === 'scatter';
  const start = lab.launch.position;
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
          <TableView table={table} label="Pool table with the balls' paths, baulk end on the left">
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
                className={pathClass(i, full)}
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
            {others.map(
              ({ id, motion, position, radius }) =>
                motion !== 'potted' && (
                  <circle
                    key={id}
                    className={`object-ball ${colourOf(id) ?? 'red'}`}
                    cx={position.x}
                    cy={position.y}
                    r={radius}
                  />
                ),
            )}
            {ball && ball.motion !== 'potted' && (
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
            {full && (
              <button
                type="button"
                onClick={() => {
                  change(fullTable(layout, newSeed()));
                  restart();
                }}
              >
                {layout === 'rack' ? 'Re-rack and shoot' : 'New layout and shoot'}
              </button>
            )}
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
          </div>
          <p className="note">
            {outcome('Cue ball', CUE_BALL, lab.result.events)}
            {full
              ? ` ${tallyText(tally(lab.result))}`
              : others.map((b) => ` ${outcome('Object ball', b.id, lab.result.events)}`)}
          </p>
        </div>
        <div className="side">
          <section className="panel" aria-labelledby="shot-title">
            <h2 id="shot-title">Shot</h2>
            <h3>Full table</h3>
            <div className="presets">
              {BREAKS.map(([name, power]) => (
                <button
                  key={name}
                  type="button"
                  onClick={() => {
                    change({ ...randomised(newSeed()), power, side: 0, follow: 0 });
                  }}
                >
                  {name}
                </button>
              ))}
              <button
                type="button"
                onClick={() => {
                  change({ ...scattered(newSeed()), power: 34, side: 0, follow: 0 });
                }}
              >
                Scattered
              </button>
            </div>
            <h3>One-ball set-ups</h3>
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
            <h3>Cushion and pocket set-ups</h3>
            <div className="presets">
              {CUSHION_SETUPS.map(([name, part]) => (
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
              <label>
                Object balls{' '}
                <select
                  value={layout}
                  onChange={(e) => {
                    const chosen = LAYOUTS.find(([id]) => id === e.target.value)?.[0] ?? 'one';
                    change(
                      chosen === 'rack' || chosen === 'scatter'
                        ? fullTable(chosen, newSeed())
                        : { layout: chosen },
                    );
                  }}
                >
                  {LAYOUTS.map(([id, name]) => (
                    <option key={id} value={id}>
                      {name}
                    </option>
                  ))}
                </select>
              </label>
              <Check
                label="Equal balls (to compare)"
                checked={settings.equalBalls}
                onChange={(equalBalls) => {
                  change({ equalBalls });
                }}
              />
            </div>
            {full && (
              <Field
                label={layout === 'rack' ? 'Break no.' : 'Layout no.'}
                unit=""
                min={1}
                max={SEEDS}
                value={seed}
                onChange={(next) => {
                  change(fullTable(layout, Math.round(next)));
                }}
              />
            )}
            {layout === 'one' && (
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
                ⚠ The balls would overlap, so {full ? 'some have' : 'the object ball has'} been left
                out.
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
          {lab.cushion && <CushionPanel cushion={lab.cushion} />}
          <SpeedGraph shot={lab} config={config} time={time} onSeek={seek} />
        </div>
      </div>
    </main>
  );
}

const pathClass = (i: number, full: boolean) =>
  i === 0 ? 'path' : `path object-path${full ? ' faint' : ''}`;

function tallyText({ potted, reachedCushion }: LabTally): string {
  const down = potted.length > 0 ? potted.join(', ').replaceAll('-', ' ') : 'none';
  return `Object balls potted: ${down}. ${reachedCushion} reached a cushion.`;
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

function CushionPanel({ cushion }: { cushion: LabCushion }) {
  const { time, part, before, after, angleIn, angleOut } = cushion;
  const rows: [string, string][] = [
    ['Arrives', `${speed(before).toFixed(2)} m/s, ${spinText(before)}`],
    ['Leaves', `${speed(after).toFixed(2)} m/s`],
    ['Angle in, from square', degreesText(angleIn)],
    ['Angle out, from square', degreesText(angleOut)],
  ];
  return (
    <section className="panel" aria-labelledby="cushion-title">
      <h2 id="cushion-title">
        Cue ball&rsquo;s first {part === 'jaw' ? 'jaw' : 'cushion'} at {time.toFixed(2)} s
      </h2>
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
      <p className="note">
        {angleOut < 0
          ? 'A negative angle out means it comes back on itself along the cushion.'
          : 'As it leaves the cushion. Spin may bend the path a little afterwards.'}
      </p>
    </section>
  );
}

/** What became of a ball, in a few words. */
function outcome(name: string, id: string, events: readonly ShotEvent[]): string {
  const count = (part: 'nose' | 'jaw') =>
    events.filter((e) => e.type === 'cushion' && e.ball === id && e.part === part).length;
  const plural = (n: number, one: string) => (n > 0 ? [`${n} ${one}${n > 1 ? 's' : ''}`] : []);
  const pot = events.find((e) => e.type === 'pot' && e.ball === id);
  const parts = [
    ...plural(count('nose'), 'cushion'),
    ...plural(count('jaw'), 'jaw hit'),
    pot?.type === 'pot' ? `potted in the ${pot.pocket.replace('-', ' ')} pocket` : 'stays up',
  ];
  return `${name}: ${parts.join(', ')}.`;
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
