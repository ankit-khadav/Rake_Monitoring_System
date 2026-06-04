import { useState, useEffect, useMemo } from 'react';
import type { Position } from '../types';

const TICK_MS = 100; // real-time tick — 10 fps animation

export interface PlaybackEngine {
  currentTime:  number;   // epoch ms, position in the playback timeline
  startTime:    number;
  endTime:      number;
  playing:      boolean;
  speed:        1 | 2 | 5;
  progress:     number;   // 0.0 – 1.0
  play:         () => void;
  pause:        () => void;
  setSpeed:     (s: 1 | 2 | 5) => void;
  seek:         (progress: number) => void;
}

export function usePlayback(positionsMap: Map<string, Position[]>): PlaybackEngine {
  const [currentTime, setCurrentTime] = useState(0);
  const [playing,     setPlaying]     = useState(false);
  const [speed,       setSpeed]       = useState<1 | 2 | 5>(1);

  // Derive timeline bounds from the loaded positions
  const { startTime, endTime } = useMemo(() => {
    let min = Infinity, max = -Infinity;
    positionsMap.forEach(pts => {
      if (pts.length === 0) return;
      min = Math.min(min, new Date(pts[0].timestamp).getTime());
      max = Math.max(max, new Date(pts[pts.length - 1].timestamp).getTime());
    });
    return {
      startTime: isFinite(min) ? min : 0,
      endTime:   isFinite(max) ? max : 0,
    };
  }, [positionsMap]);

  // Reset playhead when new data loads
  useEffect(() => {
    setCurrentTime(startTime);
    setPlaying(false);
  }, [startTime]);

  // Auto-stop when playhead reaches the end
  useEffect(() => {
    if (playing && endTime > 0 && currentTime >= endTime) {
      setPlaying(false);
    }
  }, [currentTime, endTime, playing]);

  // Animation loop — advances `currentTime` by speed × TICK_MS every real TICK_MS
  useEffect(() => {
    if (!playing || startTime === 0) return;
    const id = setInterval(() => {
      setCurrentTime(prev => Math.min(prev + speed * TICK_MS, endTime));
    }, TICK_MS);
    return () => clearInterval(id);
  }, [playing, speed, startTime, endTime]);

  const progress =
    startTime === 0 || endTime <= startTime
      ? 0
      : Math.max(0, Math.min(1, (currentTime - startTime) / (endTime - startTime)));

  return {
    currentTime, startTime, endTime, playing, speed, progress,

    play: () => {
      // If at the end, rewind first
      if (endTime > 0 && currentTime >= endTime) setCurrentTime(startTime);
      setPlaying(true);
    },
    pause:    () => setPlaying(false),
    setSpeed: (s: 1 | 2 | 5) => setSpeed(s),
    seek:     (p: number) => {
      setCurrentTime(startTime + Math.max(0, Math.min(1, p)) * (endTime - startTime));
    },
  };
}
