import type { BlockColor } from '../engine/types';

export interface BrickPalette {
  base: string;
  light: string;
  dark: string;
  deep: string;
  studTop: string;
  studRim: string;
  glow: string;
  particle: string;
  arrowOnGate: string;
}

export const BRICK_COLORS: Record<BlockColor, BrickPalette> = {
  red: {
    base: '#f13b34',
    light: '#ff7d75',
    dark: '#b81d18',
    deep: '#7c100d',
    studTop: '#ff6961',
    studRim: '#cf231d',
    glow: 'rgba(255, 92, 82, 0.72)',
    particle: '#ff5248',
    arrowOnGate: '#ffffff',
  },
  orange: {
    base: '#ff8224',
    light: '#ffbd75',
    dark: '#c44d00',
    deep: '#853100',
    studTop: '#ffa452',
    studRim: '#de6209',
    glow: 'rgba(255, 148, 56, 0.72)',
    particle: '#ff9538',
    arrowOnGate: '#ffffff',
  },
  yellow: {
    base: '#ffc91f',
    light: '#fff08a',
    dark: '#c78a00',
    deep: '#875b00',
    studTop: '#ffe052',
    studRim: '#e0a200',
    glow: 'rgba(255, 224, 72, 0.75)',
    particle: '#ffd83d',
    arrowOnGate: '#ffffff',
  },
  green: {
    base: '#28c74a',
    light: '#86f296',
    dark: '#14872c',
    deep: '#0c591c',
    studTop: '#56de70',
    studRim: '#1aa336',
    glow: 'rgba(66, 232, 98, 0.72)',
    particle: '#3ce05e',
    arrowOnGate: '#ffffff',
  },
  cyan: {
    base: '#18c2e8',
    light: '#91eeff',
    dark: '#007ca3',
    deep: '#00516b',
    studTop: '#52daf7',
    studRim: '#069bc4',
    glow: 'rgba(48, 218, 255, 0.72)',
    particle: '#3bd6fa',
    arrowOnGate: '#ffffff',
  },
  blue: {
    base: '#2684ff',
    light: '#8cc0ff',
    dark: '#0d4cb5',
    deep: '#083078',
    studTop: '#57a1ff',
    studRim: '#1566d9',
    glow: 'rgba(72, 152, 255, 0.75)',
    particle: '#4796ff',
    arrowOnGate: '#ffffff',
  },
  purple: {
    base: '#8c42f5',
    light: '#c99eff',
    dark: '#5719b3',
    deep: '#380e75',
    studTop: '#ab70ff',
    studRim: '#6f29d4',
    glow: 'rgba(164, 96, 255, 0.72)',
    particle: '#a060ff',
    arrowOnGate: '#ffffff',
  },
  pink: {
    base: '#f53b98',
    light: '#ff96c9',
    dark: '#ad1361',
    deep: '#73083f',
    studTop: '#ff6eb4',
    studRim: '#cc2077',
    glow: 'rgba(255, 88, 174, 0.72)',
    particle: '#ff5eb0',
    arrowOnGate: '#ffffff',
  },
  white: {
    base: '#e8edf7',
    light: '#ffffff',
    dark: '#9fb0cc',
    deep: '#6e809e',
    studTop: '#f7faff',
    studRim: '#bccae0',
    glow: 'rgba(235, 244, 255, 0.78)',
    particle: '#f0f5ff',
    arrowOnGate: '#314266',
  },
  black: {
    base: '#313745',
    light: '#646f85',
    dark: '#141821',
    deep: '#090b10',
    studTop: '#475063',
    studRim: '#1e232e',
    glow: 'rgba(130, 145, 176, 0.65)',
    particle: '#535d73',
    arrowOnGate: '#f2f5ff',
  },
};
