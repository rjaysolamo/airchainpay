export const ChainColors = {
  base: {
    primary: '#0052FF',
    secondary: '#627EEA',
    accent: '#00D4FF',
    gradient: ['#0052FF', '#00D4FF'] as const,
  },
  success: '#10B981',
  info: '#3B82F6',
  warning: '#F59E0B',
  error: '#EF4444',
} as const;

interface ThemeColors {
  text: string;
  background: string;
  tint: string;
  tabIconDefault: string;
  tabIconSelected: string;
  buttonPrimary: string;
  buttonSecondary: string;
  border: string;
  card?: string;
  chainColor: typeof ChainColors.base;
  icon?: string;
}

export const Colors = {
  light: {
    text: '#000',
    background: '#fff',
    tint: ChainColors.base.primary,
    buttonPrimary: ChainColors.base.primary,
    tabIconSelected: ChainColors.base.primary,
    tabIconDefault: '#ccc',
    buttonSecondary: '#e5e7eb',
    border: '#e5e7eb',
    card: '#ffffff',
    chainColor: ChainColors.base,
    icon: '#64748B',
  } as ThemeColors,
  dark: {
    text: '#fff',
    background: '#000',
    tint: ChainColors.base.primary,
    buttonPrimary: ChainColors.base.primary,
    tabIconSelected: ChainColors.base.primary,
    tabIconDefault: '#666',
    buttonSecondary: '#1f2937',
    border: '#1f2937',
    card: '#1c1c1e',
    chainColor: ChainColors.base,
    icon: '#94A3B8',
  } as ThemeColors,
} as const;

export const Animations = {
  timing: { fast: 200, normal: 300, slow: 500, verySlow: 800 },
  easing: {
    ease: 'ease',
    easeIn: 'ease-in',
    easeOut: 'ease-out',
    easeInOut: 'ease-in-out',
    bounce: 'cubic-bezier(0.68, -0.55, 0.265, 1.55)',
  },
  spring: { tension: 100, friction: 8 },
};

export const getChainTheme = (_chain: string, isDark = false): ThemeColors =>
  isDark ? Colors.dark : Colors.light;

export const getChainColor = (_chain: string): string => ChainColors.base.primary;

export const getChainGradient = (_chain: string): readonly [string, string] =>
  ChainColors.base.gradient;

export const getBlueBlackGradient = (isDark: boolean): [string, string] =>
  isDark ? ['#000000', '#0052FF'] : ['#FFFFFF', '#0052FF'];
