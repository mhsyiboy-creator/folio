import {
  useRef,
  useState,
  type DetailsHTMLAttributes,
  type MouseEvent,
  type ReactNode,
} from "react";
import { m, useReducedMotion } from "motion/react";

type MotionDetailsProps = Omit<
  DetailsHTMLAttributes<HTMLDetailsElement>,
  "children" | "open" | "onToggle"
> & {
  children: ReactNode;
  defaultOpen?: boolean;
  summary: ReactNode;
  summaryClassName?: string;
};

export function MotionDetails({
  children,
  className,
  defaultOpen = false,
  summary,
  summaryClassName,
  ...props
}: MotionDetailsProps) {
  const detailsRef = useRef<HTMLDetailsElement>(null);
  const [expanded, setExpanded] = useState(defaultOpen);
  const [keepOpen, setKeepOpen] = useState(defaultOpen);
  const reducedMotion = useReducedMotion();

  function toggle() {
    if (expanded) {
      setExpanded(false);
      setKeepOpen(true);
    } else {
      setExpanded(true);
      setKeepOpen(false);
    }
  }

  function syncOpenState() {
    const next = detailsRef.current?.open ?? false;
    if (next === expanded) return;
    setExpanded(next);
    setKeepOpen(!next);
  }

  function handleSummaryClick(event: MouseEvent<HTMLElement>) {
    event.preventDefault();
    toggle();
  }

  return (
    <details
      {...props}
      ref={detailsRef}
      open={expanded || keepOpen}
      onToggle={syncOpenState}
      data-expanded={expanded}
      className={className}
    >
      <summary
        className={summaryClassName}
        aria-expanded={expanded}
        onClick={handleSummaryClick}
      >
        {summary}
      </summary>
      <m.div
        initial={
          defaultOpen
            ? false
            : reducedMotion
              ? { opacity: 0 }
              : { height: 0, opacity: 0, y: -4 }
        }
        animate={
          expanded
            ? reducedMotion
              ? { opacity: 1 }
              : { height: "auto", opacity: 1, y: 0 }
            : reducedMotion
              ? { opacity: 0 }
              : { height: 0, opacity: 0, y: -4 }
        }
        onAnimationComplete={() => {
          if (!expanded) setKeepOpen(false);
        }}
        transition={{
          duration: reducedMotion ? 0.12 : 0.26,
          ease: [0.22, 1, 0.36, 1],
        }}
        aria-hidden={!expanded}
        inert={!expanded}
        className="overflow-hidden"
      >
        {children}
      </m.div>
    </details>
  );
}
