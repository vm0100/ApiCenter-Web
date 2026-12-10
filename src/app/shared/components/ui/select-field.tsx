import { useMemo } from 'react';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from './select';
import {
  buildSelectItemsMap,
  decodeSelectValue,
  encodeSelectValue,
  type SelectOption,
} from './selectValue';
import { cn } from '@/app/shared/lib/utils';

export type { SelectOption };

export interface SelectFieldProps {
  value: string;
  onValueChange: (value: string) => void;
  options: readonly SelectOption[];
  placeholder?: string;
  disabled?: boolean;
  size?: 'sm' | 'default';
  className?: string;
  contentClassName?: string;
  ariaLabel?: string;
  id?: string;
}

export function SelectField({
  value,
  onValueChange,
  options,
  placeholder = '请选择',
  disabled = false,
  size = 'default',
  className,
  contentClassName,
  ariaLabel,
  id,
}: SelectFieldProps) {
  const items = useMemo(() => buildSelectItemsMap(options), [options]);
  const encodedValue = encodeSelectValue(value);
  const currentLabel = items[encodedValue];

  return (
    <Select
      value={encodedValue}
      items={items}
      disabled={disabled}
      onValueChange={(next) => onValueChange(decodeSelectValue(next))}
    >
      <SelectTrigger
        id={id}
        size={size}
        aria-label={ariaLabel}
        className={cn(className)}
      >
        <SelectValue placeholder={placeholder}>
          {currentLabel ?? (value || placeholder)}
        </SelectValue>
      </SelectTrigger>
      <SelectContent className={contentClassName}>
        {options.map((opt) => (
          <SelectItem
            key={encodeSelectValue(opt.value)}
            value={encodeSelectValue(opt.value)}
            disabled={opt.disabled}
          >
            {opt.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
