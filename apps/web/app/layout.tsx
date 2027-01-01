import type { Metadata } from "next";
import { auth, signOut } from "@project/auth";
import { AppSidebar } from "@/components/orbit/AppSidebar";
import { KitScripts } from "@/components/orbit/KitScripts";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL(
  "https://studyorbit-web.proudstone-c9244d60.canadacentral.azurecontainerapps.io"
  ),
  title: "StudyOrbit: study day planner for students",
  description:
    "Pick the hours you have free. StudyOrbit finds a library or café within 5 km, adds a coffee or lunch stop nearby and saves the day as a plan.",

  openGraph: {
  title: "StudyOrbit: study day planner for students",
  description:
    "Pick your free hours. StudyOrbit finds a study spot within 5 km and plans the breaks around it.",
  url: "https://studyorbit-web.proudstone-c9244d60.canadacentral.azurecontainerapps.io",
  siteName: "StudyOrbit",
  images: [
    {
      url: "/opengraph-image.png",
      width: 1200,
      height: 630,
      alt: "StudyOrbit, study day planner for students, with an example Thursday study plan",
    },
  ],
  type: "website",
},
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await auth();

  if (!session?.user?.id) {
    // Signed out means the sign-in page, which is built on the taste-skill kit
    // (public/assets). The data attributes and the two head lines are the kit's
    // contract: type, radius, button look, and the hero's entrance before first paint.
    return (
      // suppressHydrationWarning: the head script adds the entrance classes to <html> before React hydrates
      <html lang="en" data-type="software" data-radius="round" data-ground="sky" data-buttons="tonal" data-motion="" suppressHydrationWarning>
        <head>
          <script dangerouslySetInnerHTML={{ __html: "document.documentElement.classList.add('m-enter');setTimeout(()=>document.documentElement.classList.add('m-enter-done'),700);document.documentElement.classList.add('mo-js');setTimeout(()=>document.documentElement.classList.add('mo-safe'),2500)" }} />
          <meta name="theme-color" content="#0f0f0f" />
          <meta name="site-kind" content="software" />
          <meta name="page-type" content="software" />
          <link rel="preconnect" href="https://fonts.googleapis.com" />
          <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
          <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Funnel+Display:wght@400..700&family=Funnel+Sans:wght@400..600&family=DM+Mono:wght@400;500&display=swap" />
          <link rel="stylesheet" href="/assets/system.css" />
          <link rel="stylesheet" href="/assets/ui/cards.css" />
          <link rel="stylesheet" href="/assets/motion/motion.css" />
          <link rel="stylesheet" href="/assets/backgrounds/backgrounds.css" />
          <link rel="stylesheet" href="/assets/layout/layout.css" />
        </head>
        <body>
          {children}
          <KitScripts />
        </body>
      </html>
    );
  }

  const name = session.user.name?.trim() || "Signed in";

  return (
    <html lang="en">
      <head>
        {/* the sign-in page's type: the sidebar and the dashboard use it */}
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Funnel+Display:wght@400..700&family=Funnel+Sans:wght@400..600&family=DM+Mono:wght@400;500&display=swap" />
      </head>
      <body className="min-h-screen bg-[#F7F7FB] text-[#15132B] antialiased">
        <div className="min-h-screen lg:flex">
          <AppSidebar
            footer={
              <div className="flex items-center gap-2.5">
                <span aria-hidden="true" className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[#202020] text-[13px] font-semibold text-white">
                  {name[0].toUpperCase()}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium leading-tight text-white">{name}</p>
                  <form
                    action={async () => {
                      "use server";
                      await signOut();
                    }}
                  >
                    <button className="rounded text-[13px] text-[#a1a1a1] underline decoration-[#343434] underline-offset-[3px] hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#dafa9c]">
                      Sign out
                    </button>
                  </form>
                </div>
              </div>
            }
          />

          <div className="min-w-0 flex-1">
            <main className="mx-auto w-full max-w-[1180px] px-4 py-6 sm:px-8 lg:px-10 lg:py-8">
              {children}
            </main>
          </div>
        </div>
      </body>
    </html>
  );
}