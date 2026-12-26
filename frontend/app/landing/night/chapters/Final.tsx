"use client";

// Chapter 10: the call to action. The headline's width axis opens as it rises into view (Anybody is a variable-width font).
import { motion, useScroll, useTransform } from "motion/react";
import { useRef } from "react";
import { AuthCta } from "../../AuthCta";
import { lerp, smooth } from "../scroll";
import { StarBubbles } from "./StarBubbles";
import { useMotionMode } from "./hooks";

export function Final() {
  const section = useRef<HTMLElement>(null);
  const mode = useMotionMode();
  const { scrollYProgress } = useScroll({ target: section, offset: ["start end", "start 25%"] });
  const settings = useTransform(scrollYProgress, (v) => {
    const q = mode ? smooth(v) : 1;
    return `'wdth' ${lerp(52, 116, q).toFixed(1)}, 'wght' ${lerp(300, 800, q).toFixed(0)}`;
  });
  const draw = useTransform(scrollYProgress, (v) => (mode ? v : 1));
  return (
    <section ref={section} id="final" data-ch="final" data-beat="start" data-pose="0,-.05,7.6,0,1" data-pose-m="0,0,10,0,1" className="ld-ch ld-final ld-gut" aria-labelledby="ld-h-final">
      <StarBubbles draw={draw} />
      <p className="ld-kick ld-mono">Start whenever you like</p>
      <motion.h2 id="ld-h-final" className="ld-disp ld-neon ld-fin" style={{ fontVariationSettings: settings }}>
        Start your story<i className="ld-bdot" aria-hidden="true" />
      </motion.h2>
      <p className="ld-finp">A few quick questions, then Bubbles is ready. Works on the web and on Android.</p>
      <AuthCta variant="final" kit="ld" />
    </section>
  );
}
