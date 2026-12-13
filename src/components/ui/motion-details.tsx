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

type MotionCollapseProps = {
  children: ReactNode;
  className?: string;
  id?: string;
  onCloseComplete?: () => void;
  open: boolean;
};

export function MotionCollapse({
  children,
  className,
  id,
  onCloseComplete,
  open,
}: MotionCollapseProps) {
  const reducedMotion = useReducedMotion();

  return (
    <m.div
      id={id}
      initial={false}
      animate={
        open
          ? { height: "auto" }
          : { height: 0 }
      }
      transition={{
        duration: reducedMotion ? 0 : 0.24,
        ease: [0.22, 1, 0.36, 1],
      }}
      onAnimationComplete={() => {
        if (!open) onCloseComplete?.();
      }}
      aria-hidden={!open}
      inert={!open}
      className={`overflow-hidden ${className ?? ""}`}
    >
      {children}
    </m.div>
  );
}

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
  const desiredOpen = expanded || keepOpen;
  const desiredOpenRef = useRef(desiredOpen);
  desiredOpenRef.current = desiredOpen;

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
    if (next === desiredOpenRef.current) return;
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
      open={desiredOpen}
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
      <MotionCollapse
        open={expanded}
        onCloseComplete={() => setKeepOpen(false)}
      >
        {children}
      </MotionCollapse>
    </details>
  );
}
