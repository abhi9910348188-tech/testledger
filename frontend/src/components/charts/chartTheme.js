import { useMemo } from 'react';
import { useTheme } from '../../context/ThemeContext';

// Same values as the CSS tokens. Charts get concrete hex values because SVG
// attributes are set during render, before the theme attribute changes.
const PALETTES = {
  light: {
    passed: '#0aac23',
    failed: '#dc3c3d',
    blocked: '#fbb315',
    skipped: '#a3a8b1',
    pending: '#257de0',
    series1: '#257de0',
    series2: '#f47230',
    grid: '#eceef2',
    axis: '#8a909c',
    surface: '#ffffff',
    text: '#191919',
  },
  dark: {
    passed: '#0aac23',
    failed: '#eb6263',
    blocked: '#fbb315',
    skipped: '#7b8089',
    pending: '#338ced',
    series1: '#338ced',
    series2: '#e76624',
    grid: '#26282c',
    axis: '#7b8089',
    surface: '#191919',
    text: '#efefef',
  },
};

export function useChartColors() {
  const { theme } = useTheme();
  return useMemo(() => PALETTES[theme] ?? PALETTES.light, [theme]);
}

export const RESULT_KEYS = ['passed', 'failed', 'blocked', 'skipped', 'pending'];
export const RESULT_LABELS = { passed: 'Passed', failed: 'Failed', blocked: 'Blocked', skipped: 'Skipped', pending: 'Pending' };
