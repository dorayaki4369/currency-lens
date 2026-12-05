import { useEffect, useRef } from "react";
import { AnimatedNumber } from "@/components/ui/animated-number";
import { cn } from "@/lib/utils";

export interface AmountSnapshot {
  readonly text: string;
  readonly value: number;
  /** The upper end when the amount is a range, shown after the lower end and a separator. */
  readonly upper?: RangeEndSnapshot | undefined;
}

export interface RangeEndSnapshot {
  /** The mark between the ends, such as "–" or "～", that the display locale writes. */
  readonly separator: string;
  readonly text: string;
  readonly value: number;
}

interface ConvertedAmountProps {
  readonly amount: AmountSnapshot;
  /** Announced instead of the amount while a newer conversion replaces it. */
  readonly busyLabel?: string | undefined;
  readonly className?: string | undefined;
  /** Rolls the amount in when it first appears, unless it is a held amount. */
  readonly rollIn?: boolean | undefined;
}

export interface HeldAmount<T> {
  readonly amount: T | null;
  readonly held: boolean;
}

/** Shows a converted amount, or both ends of a range, that rolls between values as it changes. */
export function ConvertedAmount({
  amount,
  busyLabel,
  className,
  rollIn = false,
}: ConvertedAmountProps) {
  const busy = busyLabel !== undefined;
  const animateOnMount = rollIn && !busy;
  const lower = (
    <AnimatedNumber
      animateOnMount={animateOnMount}
      aria-hidden={busy ? true : undefined}
      text={amount.text}
      value={amount.value}
    />
  );
  return (
    <strong
      aria-busy={busy ? true : undefined}
      className={cn(
        "block max-w-full tabular-nums",
        amount.upper === undefined ? "whitespace-nowrap" : "text-pretty",
        [amount.text, amount.upper?.text].some(
          (text) => text !== undefined && /E[+-]\d+$/u.test(text),
        ) && "text-xs",
        className,
      )}
      data-slot="converted-amount"
    >
      {amount.upper === undefined ? (
        lower
      ) : (
        // Each end keeps to one line, and the separator stays after the lower end, so a narrow
        // cell wraps before the upper end without leaving a dash that reads as a minus sign.
        <>
          <span className="inline-block whitespace-nowrap">
            {lower}
            <span
              aria-hidden={busy ? true : undefined}
              data-slot="converted-amount-separator"
            >
              {amount.upper.separator}
            </span>
          </span>
          <span
            aria-hidden={busy ? true : undefined}
            className="inline-block whitespace-nowrap"
            data-slot="converted-amount-upper"
          >
            <AnimatedNumber
              animateOnMount={animateOnMount}
              text={amount.upper.text}
              value={amount.upper.value}
            />
          </span>
        </>
      )}
      {busy ? <span className="sr-only">{busyLabel}</span> : null}
    </strong>
  );
}

/** Spells out an amount, or both ends of a range, as one text for a label. */
export function getAmountSnapshotText(amount: AmountSnapshot): string {
  return amount.upper === undefined
    ? amount.text
    : `${amount.text}${amount.upper.separator}${amount.upper.text}`;
}

/**
 * Where the conversion behind an amount stands: a replacement is on its way, it finished
 * (with or without an amount), or nothing is being converted right now.
 */
export type ConversionPhase = "idle" | "pending" | "settled";

/**
 * Keeps the last shown amount on screen while a newer conversion is pending. A conversion that
 * settles without an amount discards it, so only the amount shown just before can roll onward.
 */
export function useHeldAmount<T>(current: T | null, phase: ConversionPhase): HeldAmount<T> {
  const lastAmount = useRef(current);

  useEffect(() => {
    if (current !== null) {
      lastAmount.current = current;
    } else if (phase === "settled") {
      lastAmount.current = null;
    }
  }, [current, phase]);

  if (current !== null) {
    return { amount: current, held: false };
  }
  if (phase === "pending" && lastAmount.current !== null) {
    return { amount: lastAmount.current, held: true };
  }
  return { amount: null, held: false };
}
