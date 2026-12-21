import { useEffect, useRef, useState } from 'react';
import { Input, type InputProps } from './input';

function parseCommaSeparated(raw: string): string[] {
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

export interface CommaSeparatedInputProps extends Omit<InputProps, 'value' | 'onChange'> {
  values: string[];
  onValuesChange: (next: string[]) => void;
}

export function CommaSeparatedInput({
  values,
  onValuesChange,
  onBlur,
  ...props
}: CommaSeparatedInputProps) {
  const [text, setText] = useState(() => values.join(', '));
  const lastEmittedRef = useRef<string | null>(null);
  const valuesKey = JSON.stringify(values);

  useEffect(() => {
    if (lastEmittedRef.current === valuesKey) {
      lastEmittedRef.current = null;
      return;
    }
    setText((prev) =>
      JSON.stringify(parseCommaSeparated(prev)) === valuesKey ? prev : values.join(', '),
    );
  }, [values, valuesKey]);

  return (
    <Input
      {...props}
      value={text}
      onChange={(e) => {
        const nextText = e.target.value;
        setText(nextText);
        const parsed = parseCommaSeparated(nextText);
        const nextKey = JSON.stringify(parsed);
        if (nextKey !== valuesKey) {
          lastEmittedRef.current = nextKey;
          onValuesChange(parsed);
        }
      }}
      onBlur={(e) => {
        setText(parseCommaSeparated(e.target.value).join(', '));
        onBlur?.(e);
      }}
    />
  );
}
