import { AppTheme, ElementType } from '../types/models';

export const ELEMENT_COLORS: Record<AppTheme, Record<ElementType, string>> = {
  LIGHT: {
    SCENE_HEADING: '#2D7A4F',
    SHOT: '#0E7E8C',
    ACTION: '#4A5560',
    CHARACTER: '#C25E2A',
    DIALOGUE: '#2B6CB0',
    PARENTHETICAL: '#6E7F52',
    TRANSITION: '#8F4478',
  },
  DARK: {
    SCENE_HEADING: '#7AD4A2',
    SHOT: '#6CD4E0',
    ACTION: '#D4DAE0',
    CHARACTER: '#F29F74',
    DIALOGUE: '#82B8FA',
    PARENTHETICAL: '#B4C295',
    TRANSITION: '#DF98C7',
  },
  SEPIA: {
    SCENE_HEADING: '#2F7248',
    SHOT: '#12727D',
    ACTION: '#534131',
    CHARACTER: '#B85524',
    DIALOGUE: '#2E6099',
    PARENTHETICAL: '#6E7645',
    TRANSITION: '#853F6E',
  },
};

export interface ThemePalette {
  bg: string;
  surface: string;
  surfaceVar: string;
  text: string;
  textMuted: string;
  primary: string;
  onPrimary: string;
  primaryContainer: string;
  onPrimaryContainer: string;
  tertiary: string;
  tertiaryContainer: string;
  outline: string;
  error: string;
}

export const THEME_PALETTES: Record<AppTheme, ThemePalette> = {
  LIGHT: {
    bg: '#FFF8EC',
    surface: '#FFFFFF',
    surfaceVar: '#EFE9DD',
    text: '#1B1B1F',
    textMuted: '#585A60',
    primary: '#2D7A4F',
    onPrimary: '#FFFFFF',
    primaryContainer: '#D5ECD9',
    onPrimaryContainer: '#0F3822',
    tertiary: '#3F5F4C',
    tertiaryContainer: '#CFE8D6',
    outline: '#C9C4B8',
    error: '#BA1A1A',
  },
  DARK: {
    bg: '#121318',
    surface: '#1A1C24',
    surfaceVar: '#262934',
    text: '#E6E4E8',
    textMuted: '#A5A8B4',
    primary: '#7AD4A2',
    onPrimary: '#0E2E1D',
    primaryContainer: '#1E4630',
    onPrimaryContainer: '#D5ECD9',
    tertiary: '#8FCBA8',
    tertiaryContainer: '#234433',
    outline: '#3D404D',
    error: '#FFB4AB',
  },
  SEPIA: {
    bg: '#F4E4C1',
    surface: '#FBF0D9',
    surfaceVar: '#E6D3B0',
    text: '#3A2A18',
    textMuted: '#6A543B',
    primary: '#2F7248',
    onPrimary: '#FFF8EC',
    primaryContainer: '#D5E5C8',
    onPrimaryContainer: '#153821',
    tertiary: '#5F6B3C',
    tertiaryContainer: '#DCE4B8',
    outline: '#C7B28E',
    error: '#9A2B1F',
  },
};

export function applyThemeCssVars(theme: AppTheme) {
  const p = THEME_PALETTES[theme];
  const ec = ELEMENT_COLORS[theme];
  const root = document.documentElement;
  root.setAttribute('data-theme', theme.toLowerCase());
  root.style.setProperty('--bg', p.bg);
  root.style.setProperty('--surface', p.surface);
  root.style.setProperty('--surface-var', p.surfaceVar);
  root.style.setProperty('--text', p.text);
  root.style.setProperty('--text-muted', p.textMuted);
  root.style.setProperty('--primary', p.primary);
  root.style.setProperty('--on-primary', p.onPrimary);
  root.style.setProperty('--primary-container', p.primaryContainer);
  root.style.setProperty('--on-primary-container', p.onPrimaryContainer);
  root.style.setProperty('--tertiary', p.tertiary);
  root.style.setProperty('--tertiary-container', p.tertiaryContainer);
  root.style.setProperty('--outline', p.outline);
  root.style.setProperty('--error', p.error);
  root.style.setProperty('--el-scene', ec.SCENE_HEADING);
  root.style.setProperty('--el-shot', ec.SHOT);
  root.style.setProperty('--el-action', ec.ACTION);
  root.style.setProperty('--el-character', ec.CHARACTER);
  root.style.setProperty('--el-dialogue', ec.DIALOGUE);
  root.style.setProperty('--el-paren', ec.PARENTHETICAL);
  root.style.setProperty('--el-transition', ec.TRANSITION);
}
