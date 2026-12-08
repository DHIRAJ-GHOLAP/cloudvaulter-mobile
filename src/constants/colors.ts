// CloudVaulter Design System Colors
// Matches Google Drive Material You 3 Light & Dark theme

export const Colors = {
  // Primary Brand — Google Blue (#0B57D0)
  primary: '#0B57D0',
  primaryLight: '#1A73E8',
  primaryDark: '#0842A0',
  primary50: '#EDF2FA',
  primary100: '#C2E7FF',
  primary200: '#A8C7FA',
  primary300: '#7CACF8',
  primary400: '#4C8DF6',
  primary500: '#0B57D0',
  primary600: '#0948B3',
  primary700: '#0842A0',
  primary800: '#062E6F',
  primary900: '#001D35',

  // Light Theme (Google Drive Light)
  light: {
    primary: '#0B57D0',
    primaryForeground: '#FFFFFF',
    background: '#FFFFFF',
    surface: '#F8FAFD',
    surfaceVariant: '#E9EEF6',
    card: '#F0F4F9',
    cardForeground: '#1F1F1F',
    foreground: '#1F1F1F',
    muted: '#E9EEF6',
    mutedForeground: '#444746',
    border: '#E0E2E7',
    input: '#E9EEF6',
    popover: '#FFFFFF',
    accent: '#C2E7FF',
    accentForeground: '#001D35',
    secondary: '#137333',
    secondaryForeground: '#FFFFFF',
    destructive: '#D93025',
    success: '#137333',
    warning: '#B06000',
    info: '#0B57D0',
    ring: '#0B57D0',
    shadow: 'rgba(0,0,0,0.08)',
  },

  // Dark Theme (Google Drive Dark)
  dark: {
    primary: '#1A73E8',
    primaryForeground: '#FFFFFF',
    background: '#131314',
    surface: '#1B1B1D',
    surfaceVariant: '#282A2C',
    card: '#1E1F20',
    cardForeground: '#E3E3E3',
    foreground: '#E3E3E3',
    muted: '#282A2C',
    mutedForeground: '#C4C7C5',
    border: '#3C4043',
    input: '#282A2C',
    popover: '#282A2C',
    accent: '#004A77',
    accentForeground: '#C2E7FF',
    secondary: '#34A853',
    secondaryForeground: '#FFFFFF',
    destructive: '#F28B82',
    success: '#81C995',
    warning: '#FDD663',
    info: '#A8C7FA',
    ring: '#A8C7FA',
    shadow: 'rgba(0,0,0,0.45)',
  },

  // Chart colors (Google Drive Spectrum)
  chart1: '#0B57D0',
  chart2: '#137333',
  chart3: '#1A73E8',
  chart4: '#EA4335',
  chart5: '#F9AB00',

  // Common
  white: '#FFFFFF',
  black: '#000000',
  transparent: 'transparent',
} as const;

export type ThemeColors = Record<keyof typeof Colors.light, string>;
