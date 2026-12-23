import type { FC } from 'react';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, type LucideIcon } from 'lucide-react';
import type { Padding } from '@/core/schema/styles';
import { __ } from '@/i18n/helpers';

interface Props {
  value: Padding;
  onChange: (padding: Padding) => void;
  /** Heading above the grid; defaults to "Padding". */
  label?: string;
}

/**
 * 4-up grid for top / right / bottom / left padding. Each cell shows
 * an arrow to its side and a compact number input, mirroring the box
 * model layout used by Framer / Webflow inspectors.
 */
export const PaddingInput: FC<Props> = ({ value, onChange, label }) => {
  const set = (side: keyof Padding, next: number) => onChange({ ...value, [side]: next });

  return (
    <div role="group" aria-label={label ?? __('Padding')}>
      <span className="is-section-label mb-1 block">{label ?? __('Padding')}</span>
      <div className="grid grid-cols-2 gap-1.5">
        <Cell
          label={__('Top')}
          icon={ArrowUp}
          value={value.top}
          onChange={(v) => set('top', v)}
        />
        <Cell
          label={__('Right')}
          icon={ArrowRight}
          value={value.right}
          onChange={(v) => set('right', v)}
        />
        <Cell
          label={__('Bottom')}
          icon={ArrowDown}
          value={value.bottom}
          onChange={(v) => set('bottom', v)}
        />
        <Cell
          label={__('Left')}
          icon={ArrowLeft}
          value={value.left}
          onChange={(v) => set('left', v)}
        />
      </div>
    </div>
  );
};

const Cell: FC<{
  label: string;
  icon: LucideIcon;
  value: number;
  onChange: (v: number) => void;
}> = ({
  label,
  icon: Icon,
  value,
  onChange,
}) => (
  <label className="relative flex items-center" title={label}>
    <Icon
      size={11}
      aria-hidden="true"
      className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-[var(--text-muted)]"
    />
    <input
      type="number"
      min={0}
      aria-label={label}
      className="w-full pl-6 pr-2 text-right"
      value={value}
      onChange={(e) => onChange(Number(e.target.value) || 0)}
    />
  </label>
);
