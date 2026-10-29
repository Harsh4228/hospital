"use client";

import { useGSAP } from "@gsap/react";
import { gsap } from "gsap";
import { SplitText } from "gsap/SplitText";

// GSAP with the plugins this app uses, registered once. Import gsap, SplitText and useGSAP from
// here, not from the packages, so the plugins are always registered (decision 0013).
gsap.registerPlugin(useGSAP, SplitText);

export { gsap, SplitText, useGSAP };
