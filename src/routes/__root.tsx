import { createRootRoute, HeadContent, Outlet, Scripts } from "@tanstack/react-router";
import { Toaster } from "sonner";
import { MotionProvider } from "@/components/folio/motion-provider";
import { AuthProvider } from "@/lib/auth/provider";
import { PreviewHostBridge } from "@/components/preview-host-bridge";
import appCss from "../styles.css?url";

const APP_NAME = "فولیو";

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: APP_NAME },
      {
        name: "description",
        content: "دفتر بودجه خانواده با تقویم شمسی، تومان، اقساط و هزینه‌های مشترک.",
      },
      { name: "theme-color", content: "#101311" },
    ],
    links: [
      { rel: "icon", type: "image/svg+xml", href: "/gemini-svg.svg" },
      { rel: "shortcut icon", type: "image/svg+xml", href: "/gemini-svg.svg" },
      { rel: "stylesheet", href: appCss },
      { rel: "manifest", href: "/__grok/manifest.webmanifest" },
      { rel: "apple-touch-icon", href: "/__grok/icon-180.png" },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      {
        rel: "preconnect",
        href: "https://fonts.gstatic.com",
        crossOrigin: "anonymous",
      },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Vazirmatn:wght@400;500;600;700&display=swap",
      },
    ],
  }),
  component: () => (
    <html lang="fa" dir="rtl" suppressHydrationWarning>
      <head>
        <HeadContent />
      </head>
      <body>
        <PreviewHostBridge />
        <AuthProvider>
          <MotionProvider>
            <Outlet />
          </MotionProvider>
        </AuthProvider>
        <Toaster
          dir="rtl"
          position="top-center"
          theme="dark"
          duration={5000}
          closeButton
          toastOptions={{
            duration: 5000,
            style: {
              background: "var(--color-raised)",
              color: "var(--color-fg)",
              border: "1px solid var(--color-line)",
              fontFamily: "var(--font-sans)",
            },
          }}
        />
        <Scripts />
      </body>
    </html>
  ),
});
