export const EMPTY_SELECT_SENTINEL = '__apicenter_select_empty__';

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export function encodeSelectValue(value: string): string {
  return value === '' ? EMPTY_SELECT_SENTINEL : value;
}

export function decodeSelectValue(value: string | null): string {
  if (value === null || value === EMPTY_SELECT_SENTINEL) {
    return '';
  }
  return value;
}

export function buildSelectItemsMap(options: readonly SelectOption[]): Record<string, string> {
  const items: Record<string, string> = {};
  for (const opt of options) {
    items[encodeSelectValue(opt.value)] = opt.label;
  }
  return items;
}
