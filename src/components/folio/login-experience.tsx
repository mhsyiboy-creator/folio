import { useEffect, useState } from "react";
import { AnimatePresence, m, useReducedMotion } from "motion/react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  CalendarDays,
  Check,
  CircleCheck,
  Wallet,
} from "lucide-react";
import { LoginCard } from "@/components/folio/login-card";
import { BetaBadge } from "@/components/folio/beta-badge";

const features = [
  {
    id: "overview",
    label: "نمای روشن مالی",
    title: "تصویر واضحی از ماه خانواده داشته باشید.",
    description:
      "درآمد، هزینه‌ها و اقساط را یک‌جا ببینید؛ بدون شلوغی و پیچیدگی.",
  },
  {
    id: "checklist",
    label: "برنامهٔ مشترک",
    title: "کارهای خانه، منظم و کنار هم.",
    description:
      "چک‌لیست ماهانه کمک می‌کند هر عضو بداند چه کاری مانده و چه چیزی انجام شده.",
  },
  {
    id: "allowance",
    label: "پول توجیبی",
    title: "برای هر عضو، دیدی متناسب با خودش.",
    description: "واریزی‌ها و خرج پول توجیبی را با سادگی و شفافیت دنبال کنید.",
  },
] as const;

type FeatureId = (typeof features)[number]["id"];

export function LoginExperience() {
  const [activeIndex, setActiveIndex] = useState(0);
  const [isHovered, setIsHovered] = useState(false);
  const [hasFocus, setHasFocus] = useState(false);
  const reducedMotion = useReducedMotion();
  const paused = isHovered || hasFocus;
  const feature = features[activeIndex];

  useEffect(() => {
    if (reducedMotion || paused) return;
    const timer = window.setInterval(() => {
      setActiveIndex((index) => (index + 1) % features.length);
    }, 6500);
    return () => window.clearInterval(timer);
  }, [paused, reducedMotion]);

  function selectFeature(index: number) {
    setActiveIndex(index);
  }

  return (
    <main className="relative isolate min-h-screen overflow-hidden px-4 py-8 sm:px-8 sm:py-12">
      <div
        className="pointer-events-none absolute -top-40 -right-36 -z-10 h-96 w-96 rounded-full bg-income/[0.07] blur-3xl"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute -bottom-48 left-[-8rem] -z-10 h-[28rem] w-[28rem] rounded-full bg-accent/[0.035] blur-3xl"
        aria-hidden="true"
      />

      <div className="mx-auto grid min-h-[calc(100svh-4rem)] w-full max-w-6xl items-center gap-8 lg:min-h-[calc(100svh-6rem)] lg:grid-cols-[minmax(0,1.1fr)_minmax(21rem,0.78fr)] lg:gap-16">
        <m.aside
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
          className="order-2 mx-auto w-full max-w-xl lg:order-1"
          aria-label="آشنایی با امکانات فولیو"
        >
          <div className="mb-6 flex items-center gap-2">
            <span className="grid h-10 w-10 place-items-center rounded-2xl border border-income/20 bg-income/10 text-income">
              <Wallet className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <div className="flex items-center gap-2">
                <p className="font-display font-semibold">فولیو</p>
                <BetaBadge />
              </div>
              <p className="text-xs text-faint">دفتر خانواده</p>
            </div>
          </div>

          <p className="mb-2 text-xs font-medium tracking-wide text-income">
            آرامش در برنامه‌ریزی خانه
          </p>
          <h2 className="max-w-lg font-display text-3xl font-semibold leading-[1.45] tracking-tight sm:text-4xl">
            همراه خانواده،
            <span className="text-muted"> با دیدی روشن‌تر.</span>
          </h2>
          <p className="mt-3 max-w-lg text-sm leading-7 text-muted">
            یک دفتر ساده برای دیدن بودجه، برنامه‌ها و کارهای روزمرهٔ خانواده.
          </p>

          <div
            className="relative mt-6 overflow-hidden rounded-[2rem] border border-line bg-surface/85 p-4 shadow-panel backdrop-blur sm:p-5"
            onMouseEnter={() => setIsHovered(true)}
            onMouseLeave={() => setIsHovered(false)}
            onFocus={() => setHasFocus(true)}
            onBlur={(event) => {
              const nextTarget = event.relatedTarget;
              if (
                !(nextTarget instanceof Node) ||
                !event.currentTarget.contains(nextTarget)
              ) {
                setHasFocus(false);
              }
            }}
          >
            <div
              className="absolute inset-x-8 top-0 h-px bg-gradient-to-l from-transparent via-income/40 to-transparent"
              aria-hidden="true"
            />
            <div
              id="login-feature-panel"
              className="relative min-h-[21rem] sm:min-h-[22rem]"
            >
              <AnimatePresence mode="sync" initial={false}>
                <m.div
                  key={feature.id}
                  initial={{ opacity: 0, y: reducedMotion ? 0 : 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: reducedMotion ? 0 : -14 }}
                  transition={{
                    duration: reducedMotion ? 0 : 0.2,
                    ease: [0.22, 1, 0.36, 1],
                  }}
                  className="absolute inset-0 flex flex-col"
                >
                  <div className="flex items-center justify-between gap-3">
                    <span className="rounded-full border border-line bg-bg/70 px-3 py-1 text-[11px] text-muted">
                      {feature.label}
                    </span>
                    <span className="text-[10px] text-faint">نمای نمونه</span>
                  </div>

                  <div className="relative my-4 flex min-h-36 flex-1 items-center justify-center">
                    <FeatureArtwork id={feature.id} />
                    <m.div
                      aria-hidden="true"
                      className="pointer-events-none absolute -right-1 top-1 grid h-10 w-10 place-items-center rounded-2xl border border-income/20 bg-raised text-income shadow-lg"
                      animate={reducedMotion ? undefined : { y: [0, -6, 0] }}
                      transition={{
                        duration: 4.2,
                        repeat: Infinity,
                        ease: "easeInOut",
                      }}
                    >
                      {feature.id === "overview" ? (
                        <ArrowUpRight className="h-4 w-4" />
                      ) : feature.id === "checklist" ? (
                        <Check className="h-4 w-4" />
                      ) : (
                        <Wallet className="h-4 w-4" />
                      )}
                    </m.div>
                    <m.span
                      aria-hidden="true"
                      className="pointer-events-none absolute -bottom-1 left-0 rounded-full border border-line bg-raised px-3 py-1.5 text-[10px] text-muted shadow-lg"
                      animate={reducedMotion ? undefined : { y: [0, 4, 0] }}
                      transition={{
                        duration: 5.2,
                        repeat: Infinity,
                        ease: "easeInOut",
                        delay: 0.4,
                      }}
                    >
                      برنامهٔ ماهانه
                    </m.span>
                  </div>

                  <div>
                    <h2 className="font-display text-lg font-semibold leading-7">
                      {feature.title}
                    </h2>
                    <p className="mt-1 text-xs leading-6 text-muted">
                      {feature.description}
                    </p>
                  </div>
                </m.div>
              </AnimatePresence>
            </div>

            <div className="mt-4 flex items-center justify-between gap-4 border-t border-line/70 pt-3">
              <div
                role="group"
                aria-label="انتخاب امکان"
                className="flex items-center gap-1.5"
              >
                {features.map((item, index) => (
                  <button
                    key={item.id}
                    type="button"
                    aria-label={`نمایش ${item.label}`}
                    aria-controls="login-feature-panel"
                    aria-pressed={activeIndex === index}
                    onClick={() => selectFeature(index)}
                    className="grid h-8 min-w-8 place-items-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-income/70"
                  >
                    <span
                      className={`h-1.5 rounded-full transition-[width,background-color] duration-300 motion-reduce:transition-none ${
                        activeIndex === index
                          ? "w-6 bg-income"
                          : "w-1.5 bg-line"
                      }`}
                    />
                  </button>
                ))}
              </div>
              <span className="text-[10px] text-faint">
                ساخته‌شده برای زندگی خانوادگی
              </span>
            </div>
          </div>
        </m.aside>

        <m.div
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{
            duration: 0.55,
            delay: reducedMotion ? 0 : 0.1,
            ease: [0.22, 1, 0.36, 1],
          }}
          className="order-1 mx-auto w-full max-w-sm lg:order-2"
        >
          <LoginCard />
          <p className="mt-4 text-center text-[11px] leading-5 text-faint">
            فضای مالی خانواده، با سادگی و احترام به حریم خصوصی.
          </p>
        </m.div>
      </div>
    </main>
  );
}

function FeatureArtwork({ id }: { id: FeatureId }) {
  if (id === "overview") {
    return (
      <div
        aria-hidden="true"
        className="w-full max-w-sm rounded-2xl border border-line bg-bg/80 p-3.5 shadow-2xl"
      >
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-2 text-xs font-medium text-fg">
            <span className="grid h-7 w-7 place-items-center rounded-lg bg-income/10 text-income">
              <Wallet className="h-3.5 w-3.5" />
            </span>
            خلاصهٔ خانواده
          </span>
          <span className="text-[10px] text-faint">آذر ۱۴۰۵</span>
        </div>
        <p
          dir="ltr"
          className="mt-3 text-right font-display text-2xl font-semibold tabular-nums"
        >
          ۴۲٬۸۰۰ <span className="text-xs font-normal text-muted">تومان</span>
        </p>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <div className="rounded-xl border border-line/70 bg-surface p-2.5">
            <span className="flex items-center gap-1 text-[10px] text-muted">
              <ArrowDownLeft className="h-3 w-3 text-income" /> درآمد
            </span>
            <p className="mt-1 text-xs font-medium text-income">۷۵٬۰۰۰</p>
          </div>
          <div className="rounded-xl border border-line/70 bg-surface p-2.5">
            <span className="flex items-center gap-1 text-[10px] text-muted">
              <ArrowUpRight className="h-3 w-3 text-expense" /> هزینه
            </span>
            <p className="mt-1 text-xs font-medium text-expense">۳۲٬۲۰۰</p>
          </div>
        </div>
        <div className="mt-3 flex h-8 items-end gap-1.5" aria-hidden="true">
          {[40, 65, 48, 82, 58, 72, 94, 68, 86, 54, 76, 62].map(
            (height, index) => (
              <span
                key={index}
                className={`flex-1 rounded-t-sm ${index === 6 ? "bg-income" : "bg-income/25"}`}
                style={{ height: `${height}%` }}
              />
            ),
          )}
        </div>
      </div>
    );
  }

  if (id === "checklist") {
    return (
      <div
        aria-hidden="true"
        className="w-full max-w-sm rounded-2xl border border-line bg-bg/80 p-3.5 shadow-2xl"
      >
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-2 text-xs font-medium">
            <span className="grid h-7 w-7 place-items-center rounded-lg bg-income/10 text-income">
              <CalendarDays className="h-3.5 w-3.5" />
            </span>
            کارهای این ماه
          </span>
          <span className="rounded-full bg-income/10 px-2 py-1 text-[10px] text-income">
            ۳ از ۴
          </span>
        </div>
        <div className="mt-3 space-y-2">
          {(
            [
              ["مرتب کردن هزینه‌ها", true],
              ["بررسی قسط ماهانه", true],
              ["ثبت خریدهای خانه", true],
              ["برنامه‌ریزی هفتهٔ بعد", false],
            ] as const
          ).map(([label, done]) => (
            <div
              key={String(label)}
              className="flex items-center gap-2.5 rounded-xl border border-line/70 bg-surface px-2.5 py-2"
            >
              <span
                className={`grid h-5 w-5 place-items-center rounded-md border ${done ? "border-income/40 bg-income/15 text-income" : "border-line text-transparent"}`}
              >
                <Check className="h-3 w-3" />
              </span>
              <span
                className={`text-xs ${done ? "text-muted line-through decoration-line" : "text-fg"}`}
              >
                {label}
              </span>
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div
      aria-hidden="true"
      className="w-full max-w-sm rounded-2xl border border-line bg-bg/80 p-3.5 shadow-2xl"
    >
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-2 text-xs font-medium">
          <span className="grid h-7 w-7 place-items-center rounded-lg bg-income/10 text-income">
            <Wallet className="h-3.5 w-3.5" />
          </span>
          پول توجیبی
        </span>
        <CircleCheck className="h-4 w-4 text-income" />
      </div>
      <div className="mt-3 rounded-xl border border-income/15 bg-income/[0.06] p-3">
        <p className="text-[10px] text-muted">واریزی این ماه</p>
        <p
          dir="ltr"
          className="mt-1 text-right text-xl font-semibold tabular-nums"
        >
          ۱٬۲۰۰{" "}
          <span className="text-[10px] font-normal text-muted">تومان</span>
        </p>
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-track">
          <div className="h-full w-[62%] rounded-full bg-income" />
        </div>
        <p className="mt-1 text-[10px] text-faint">
          ۶۲٪ برای این ماه باقی مانده
        </p>
      </div>
      <div className="mt-3 flex items-center justify-between text-[10px] text-muted">
        <span>اعضای خانواده</span>
        <span className="flex -space-x-1.5 space-x-reverse">
          {["م", "س", "آ"].map((initial, index) => (
            <span
              key={initial}
              className={`grid h-7 w-7 place-items-center rounded-full border-2 border-bg text-[10px] ${index === 0 ? "bg-income/20 text-income" : "bg-raised text-fg"}`}
            >
              {initial}
            </span>
          ))}
        </span>
      </div>
    </div>
  );
}
