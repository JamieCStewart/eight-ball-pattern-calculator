import { useCallback, useEffect, useState } from 'react';

/** A clock running from 0 to `end` seconds in real time, which can be paused and scrubbed. */
export function usePlayback(end: number) {
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    if (!playing) return;
    let last: number | undefined;
    let frame = requestAnimationFrame(function tick(now) {
      const elapsed = last === undefined ? 0 : (now - last) / 1000;
      last = now;
      setTime((t) => Math.min(end, t + elapsed));
      frame = requestAnimationFrame(tick);
    });
    return () => {
      cancelAnimationFrame(frame);
    };
  }, [playing, end]);

  const finished = time >= end;
  const seek = useCallback((t: number) => {
    setPlaying(false);
    setTime(t);
  }, []);
  const restart = useCallback(() => {
    setTime(0);
    setPlaying(true);
  }, []);
  const toggle = useCallback(() => {
    if (finished) restart();
    else setPlaying((p) => !p);
  }, [finished, restart]);
  return { time, playing: playing && !finished, seek, restart, toggle };
}
