/**
 * Risk Badge Component
 */

import type { RiskLevel } from '@/types';
import { AlertTriangle, AlertCircle, Info, ShieldAlert } from 'lucide-react';

interface RiskBadgeProps {
  level: RiskLevel;
  showIcon?: boolean;
  size?: 'sm' | 'md';
}

const config: Record<RiskLevel, { color: string; bg: string; icon: typeof Info; label: string }> = {
  low: {
    color: 'text-green-400',
    bg: 'bg-green-500/20',
    icon: Info,
    label: 'Low Risk',
  },
  medium: {
    color: 'text-yellow-400',
    bg: 'bg-yellow-500/20',
    icon: AlertCircle,
    label: 'Medium Risk',
  },
  high: {
    color: 'text-orange-400',
    bg: 'bg-orange-500/20',
    icon: AlertTriangle,
    label: 'High Risk',
  },
  critical: {
    color: 'text-red-400',
    bg: 'bg-red-500/20',
    icon: ShieldAlert,
    label: 'Critical Risk',
  },
};

export default function RiskBadge({ level, showIcon = true, size = 'md' }: RiskBadgeProps) {
  const { color, bg, icon: Icon, label } = config[level];
  const sizeClasses = size === 'sm' ? 'text-xs px-1.5 py-0.5' : 'text-sm px-2 py-1';
  const iconSize = size === 'sm' ? 12 : 14;

  return (
    <span className={`inline-flex items-center gap-1 rounded ${bg} ${color} ${sizeClasses} font-medium`}>
      {showIcon && <Icon size={iconSize} />}
      {label}
    </span>
  );
}
