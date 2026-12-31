export type ThemeId =
  | 'classic-light'
  | 'sakura-blossom'
  | 'ocean-breeze'
  | 'matcha-zen'
  | 'lavender-dream'
  | 'nordic-frost'
  | 'peach-sorbet'
  | 'desert-sand'
  | 'midnight-slate'
  | 'cyberpunk-neon'
  | 'emerald-forest'
  | 'synthwave-sunset'
  | 'volcanic-obsidian'
  | 'dracula-velvet'
  | 'royal-amethyst'
  | 'coffee-espresso'
  | 'arctic-aurora'
  | 'retro-terminal';

export type SwipeSensitivity = 'low' | 'medium' | 'high';
export type AnimationSpeed = 'fast' | 'normal' | 'smooth';
export type TileShape = 'rounded' | 'sharp' | 'pill';
export type TileFont = 'sans' | 'mono' | 'serif';
export type TileSkin = 'numbers' | 'exponents' | 'elements' | 'cosmic';
export type AutoPlaySpeed = 'normal' | 'fast' | 'turbo';
export type CompanionId =
  | 'barnaby'
  | 'mochi'
  | 'pebble'
  | 'biscuit'
  | 'olive'
  | 'pippin'
  | 'koa'
  | 'nori'
  | 'sunny'
  | 'clover'
  | 'hazel'
  | 'maple'
  | 'miso'
  | 'bramble';

export interface TileSwatch {
  background: string;
  color: string;
  boxShadow?: string;
  isGoldenGlow?: boolean;
}

export type TilePalette = {
  2: TileSwatch;
  4: TileSwatch;
  8: TileSwatch;
  16: TileSwatch;
  32: TileSwatch;
  64: TileSwatch;
  128: TileSwatch;
  256: TileSwatch;
  512: TileSwatch;
  1024: TileSwatch;
  2048: TileSwatch;
  4096: TileSwatch;
  8192: TileSwatch;
  default: TileSwatch;
};

export interface ThemeDefinition {
  id: ThemeId;
  name: string;
  tagline: string;
  isDark: boolean;
  pageBg: string;
  textPrimary: string;
  boardBg: string;
  cellBg: string;
  ambientGlow: string;
  accentFrom: string;
  accentTo: string;
  celebrateGlow: string;
  palette: TilePalette;
}

export interface AppSettings {
  themeId: ThemeId;
  soundEnabled: boolean;
  soundVolume: number;
  hapticsEnabled: boolean;
  animationsEnabled: boolean;
  animationSpeed: AnimationSpeed;
  confettiEnabled: boolean;
  ambientGlowEnabled: boolean;
  confirmRestart: boolean;
  autoContinue2048: boolean;
  hintsEnabled: boolean;
  wasdEnabled: boolean;
  showTimer: boolean;
  showScorePopups: boolean;
  showBiggestBlockCard: boolean;
  showHighscoresCard: boolean;
  showKeyboardHint: boolean;
  showDPad: boolean;
  highContrastTiles: boolean;
  tileShape: TileShape;
  tileFont: TileFont;
  tileSkin: TileSkin;
  autoPlaySpeed: AutoPlaySpeed;
  swipeSensitivity: SwipeSensitivity;
  companionEnabled: boolean;
  companionCharacter: CompanionId;
}
