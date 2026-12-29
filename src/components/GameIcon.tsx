import {
  BookOpen,
  Circle,
  CircleDot,
  Coins,
  Compass,
  Crown,
  Feather,
  Flame,
  FlameKindling,
  Gem,
  HardHat,
  HeartPulse,
  Shield,
  ShieldCheck,
  Snowflake,
  Sparkles,
  Sun,
  Sword,
  Swords,
  Trophy,
  Wind,
  Zap,
  type LucideProps,
} from 'lucide-react';
import type { ComponentType } from 'react';

const ICON_MAP: Record<string, ComponentType<LucideProps>> = {
  'book-open': BookOpen,
  circle: Circle,
  'circle-dot': CircleDot,
  coins: Coins,
  compass: Compass,
  crown: Crown,
  feather: Feather,
  flame: Flame,
  'flame-kindling': FlameKindling,
  gem: Gem,
  'hard-hat': HardHat,
  'heart-pulse': HeartPulse,
  shield: Shield,
  'shield-check': ShieldCheck,
  snowflake: Snowflake,
  sparkles: Sparkles,
  sun: Sun,
  sword: Sword,
  swords: Swords,
  trophy: Trophy,
  wind: Wind,
  zap: Zap,
};

export interface GameIconProps extends LucideProps {
  name: string;
}

export function GameIcon({ name, className = 'h-4 w-4', ...props }: GameIconProps) {
  const Icon = ICON_MAP[name] ?? Sparkles;
  return <Icon className={className} aria-hidden="true" {...props} />;
}
