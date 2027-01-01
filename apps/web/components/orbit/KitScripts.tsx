"use client";

import { useEffect } from "react";

// The taste-skill kit's scripts (public/assets) rewrite the hero's markup (the
// headline's words, the entrance classes). Loading them after React has
// hydrated keeps React and the kit from fighting over the same nodes.
const SCRIPTS = ["/assets/system.js", "/assets/motion/motion.js", "/assets/layout/layout.js"];

export function KitScripts() {
  useEffect(() => {
    for (const src of SCRIPTS) {
      if (document.querySelector(`script[src="${src}"]`)) continue;
      const script = document.createElement("script");
      script.type = "module";
      script.src = src;
      document.body.append(script);
    }
  }, []);
  return null;
}
