import type { IconProps as TablerIconProps, TablerIcon } from '@tabler/icons-react';

interface IconProps extends TablerIconProps {
  icon: TablerIcon;
}

/** Decorative by default: pair it with visible text or an aria-label on the control. */
export function Icon({ icon: Glyph, size = 18, stroke = 1.5, ...rest }: IconProps) {
  return <Glyph size={size} stroke={stroke} aria-hidden="true" {...rest} />;
}
