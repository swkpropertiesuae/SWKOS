import type { ComponentProps } from 'react';
import { KeyboardAvoidingView, KeyboardAwareScrollView } from 'react-native-keyboard-controller';

/**
 * The scroll container for every screen or pop-up with a text field: when the keyboard opens, the field being typed in
 * moves above it. The app draws edge to edge, so Android no longer shrinks the window and React Native's own
 * KeyboardAvoidingView left fields hidden. `src/lib/dates.test.ts` fails when a screen goes back to the old one.
 */
export function KeyboardScroll({ style, bottomOffset = 28, ...props }: ComponentProps<typeof KeyboardAwareScrollView>) {
  return <KeyboardAwareScrollView style={[{ flex: 1 }, style]} bottomOffset={bottomOffset} keyboardShouldPersistTaps="handled" {...props} />;
}

/** For screens that are not a plain scroll view (a chat, a list with a message box, a bottom sheet). */
export function KeyboardFrame(props: ComponentProps<typeof KeyboardAvoidingView>) {
  return <KeyboardAvoidingView behavior="padding" automaticOffset {...props} />;
}
