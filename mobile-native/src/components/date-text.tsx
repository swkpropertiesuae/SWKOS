import { Text, type TextProps } from 'react-native';

import { showDates } from '@/lib/dates';

const shown = (c: unknown) => (typeof c === 'string' ? showDates(c) : c);

/** Text whose dates always read DD/MM/YYYY, also the ones inside texts from the server. */
export function DateText({ children, ...rest }: TextProps) {
  return <Text {...rest}>{(Array.isArray(children) ? children.map(shown) : shown(children)) as TextProps['children']}</Text>;
}
