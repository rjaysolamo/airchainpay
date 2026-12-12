/**
 * AirChainPay Base Sepolia blue-black theme.
 */

export const ChainColors = {
  base: {
    primary: '#0052FF',
    secondary: '#1E6FFF',
    accent: '#4A90FF',
    gradient: ['#000000', '#0F1419', '#0052FF'],
    dark: '#003DB8',
  },
  success: '#00D4AA',
  warning: '#FFB800',
  error: '#FF4757',
  info: '#3742FA',
  blueBlack: {
    primary: '#0052FF',
    secondary: '#1E6FFF',
    accent: '#4A90FF',
    gradient: ['#000000', '#0F1419', '#0052FF'],
    gradientReverse: ['#0052FF', '#0F1419', '#000000'],
    dark: '#000000',
    darkBlue: '#0F1419',
    mediumBlue: '#1E2A3A',
    lightBlue: '#2A3F5F',
  },
} as const;

const tintColorLight = '#0052FF';
const tintColorDark = '#4A90FF';

export const Colors = {
  light: {
    text: '#FFFFFF',
    background: '#0F1419',
    backgroundSecondary: '#1E2A3A',
    tint: tintColorLight,
    icon: '#94A3B8',
    tabIconDefault: '#64748B',
    tabIconSelected: tintColorLight,
    card: '#1E2A3A',
    cardSecondary: '#2A3F5F',
    border: '#374151',
    borderLight: '#4B5563',
    success: ChainColors.success,
    error: ChainColors.error,
    warning: ChainColors.warning,
    info: ChainColors.info,
    buttonPrimary: tintColorLight,
    buttonSecondary: '#64748B',
    buttonSuccess: ChainColors.success,
    buttonWarning: ChainColors.warning,
    buttonError: ChainColors.error,
    inputBackground: '#2A3F5F',
    inputBorder: '#4B5563',
    modalBackground: 'rgba(0, 0, 0, 0.8)',
    overlay: 'rgba(0, 0, 0, 0.3)',
    shadow: 'rgba(0, 0, 0, 0.3)',
    shadowDark: 'rgba(0, 0, 0, 0.5)',
    base: ChainColors.base,
    gradientPrimary: ['#000000', '#0052FF'],
    gradientSecondary: ['#0F1419', '#1E2A3A'],
    gradientCard: ['#1E2A3A', '#2A3F5F'],
  },
  dark: {
    text: '#F8FAFC',
    background: '#000000',
    backgroundSecondary: '#0F1419',
    tint: tintColorDark,
    icon: '#94A3B8',
    tabIconDefault: '#64748B',
    tabIconSelected: tintColorDark,
    card: '#0F1419',
    cardSecondary: '#1E2A3A',
    border: '#374151',
    borderLight: '#4B5563',
    success: ChainColors.success,
    error: ChainColors.error,
    warning: ChainColors.warning,
    info: ChainColors.info,
    buttonPrimary: tintColorDark,
    buttonSecondary: '#64748B',
    buttonSuccess: ChainColors.success,
    buttonWarning: ChainColors.warning,
    buttonError: ChainColors.error,
    inputBackground: '#1E2A3A',
    inputBorder: '#4B5563',
    modalBackground: 'rgba(0, 0, 0, 0.9)',
    overlay: 'rgba(0, 0, 0, 0.4)',
    shadow: 'rgba(0, 0, 0, 0.4)',
    shadowDark: 'rgba(0, 0, 0, 0.6)',
    base: ChainColors.base,
    gradientPrimary: ['#000000', '#4A90FF'],
    gradientSecondary: ['#000000', '#0F1419'],
    gradientCard: ['#0F1419', '#1E2A3A'],
  },
};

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

export const getChainTheme = (_chainId: string, isDark = false) => {
  const baseTheme = isDark ? Colors.dark : Colors.light;
  return {
    ...baseTheme,
    tint: ChainColors.base.primary,
    buttonPrimary: ChainColors.base.primary,
    tabIconSelected: ChainColors.base.primary,
    gradient: ChainColors.blueBlack.gradient,
    chainColor: ChainColors.base,
  };
};

export const getChainColor = (_chainId: string) => ChainColors.base.primary;

export const getChainGradient = (_chainId: string) => ChainColors.blueBlack.gradient;

export const getBlueBlackGradient = (variant: 'primary' | 'secondary' | 'reverse' = 'primary') => {
  switch (variant) {
    case 'secondary':
      return ['#0F1419', '#1E2A3A', '#2A3F5F'];
    case 'reverse':
      return ChainColors.blueBlack.gradientReverse;
    default:
      return ChainColors.blueBlack.gradient;
  }
};
