import { formatUsPhoneNumber } from "@/utils/phone-formatters/format-us-phone";

export interface FormattedUsPhoneProps {
  /** Raw or partially entered digits / phone string */
  value: string | number;
  className?: string;
}

/**
 * Renders `value` as a US phone string (e.g. 415-555-9876) using {@link formatUsPhoneNumber}.
 */
export function FormattedUsPhone({ value, className }: FormattedUsPhoneProps) {
  return <span className={className}>{formatUsPhoneNumber(value)}</span>;
}
