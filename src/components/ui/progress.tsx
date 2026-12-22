import { cn } from '@/lib/utils';
import * as React from 'react';
import { View } from 'react-native';

type ProgressProps = React.ComponentProps<typeof View> & {
  value: number;
};

export function Progress({
  value,
  className,
  accessibilityLabel,
  accessibilityRole,
  accessibilityValue,
  ...props
}: ProgressProps) {
  const bounded = Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));
  const percentage = Math.round(bounded * 100);
  return (
    <View
      accessibilityLabel={accessibilityLabel}
      accessibilityRole={accessibilityRole ?? 'progressbar'}
      accessibilityValue={accessibilityValue ?? { min: 0, max: 100, now: percentage }}
      className={cn('bg-muted h-2 overflow-hidden rounded-full', className)}
      {...props}>
      <View className="bg-primary h-full rounded-full" style={{ width: `${bounded * 100}%` }} />
    </View>
  );
}
