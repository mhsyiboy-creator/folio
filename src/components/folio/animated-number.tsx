import { useEffect } from "react";
import { m, useMotionValue, useReducedMotion, useSpring, useTransform } from "motion/react";
import { formatNumber } from "@/lib/budget/model";

export function AnimatedNumber({ value }: { value: number }) {
  const reducedMotion = useReducedMotion();
  const source = useMotionValue(value);
  const spring = useSpring(source, { stiffness: 170, damping: 28, mass: 0.75 });
  const formatted = useTransform(spring, (latest) => formatNumber(Math.round(latest)));

  useEffect(() => {
    if (reducedMotion) {
      source.jump(value);
    } else {
      source.set(value);
    }
  }, [reducedMotion, source, value]);

  return <m.span>{reducedMotion ? formatNumber(value) : formatted}</m.span>;
}
