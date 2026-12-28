"use client";

import {
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
  type ChangeEvent,
  type InputHTMLAttributes,
} from "react";
import { formatUsPhoneNumber } from "@/utils/phone-formatters/format-us-phone";
import {
  digitCountBeforeCaretInFormatted,
  formattedCaretAfterDigitCount,
  parseRawUsPhoneDigits,
} from "@/utils/phone-formatters/parse-raw-us-phone";

export interface FormattedUsPhoneInputProps extends Omit<
  InputHTMLAttributes<HTMLInputElement>,
  "value" | "onChange" | "type"
> {
  /** Unformatted digits only (max 10), e.g. `"4155559876" */
  value: string;
  onChange: (rawDigits: string) => void;
}

/**
 * Text field that shows US phone formatting while the parent keeps a raw digit string.
 */
export function FormattedUsPhoneInput({
  value,
  onChange,
  onBlur,
  className,
  ...rest
}: FormattedUsPhoneInputProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const pendingCaret = useRef<number | null>(null);
  const [focused, setFocused] = useState(false);

  const display = formatUsPhoneNumber(value);

  const handleChange = useCallback(
    (e: ChangeEvent<HTMLInputElement>) => {
      const el = e.target;
      const before = el.value;
      const sel = el.selectionStart ?? before.length;
      const digitsBefore = digitCountBeforeCaretInFormatted(before, sel);

      const nextRaw = parseRawUsPhoneDigits(before);
      const caretDigits = Math.min(digitsBefore, nextRaw.length);
      pendingCaret.current = formattedCaretAfterDigitCount(caretDigits);

      onChange(nextRaw);
    },
    [onChange],
  );

  useLayoutEffect(() => {
    const el = inputRef.current;
    if (!el || !focused || pendingCaret.current == null) {
      return;
    }
    const pos = pendingCaret.current;
    pendingCaret.current = null;
    el.setSelectionRange(pos, pos);
  }, [value, focused]);

  return (
    <input
      ref={inputRef}
      type="text"
      inputMode="numeric"
      autoComplete="tel"
      value={display}
      onChange={handleChange}
      onBlur={(e) => {
        setFocused(false);
        onBlur?.(e);
      }}
      onFocus={() => setFocused(true)}
      className={className}
      {...rest}
    />
  );
}
