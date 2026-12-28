import { useId } from "react";
import { lettering, symbolBody, symbolLeaf, tagline, wordFund, wordUp } from "./paths";

/** "auto" follows light and dark mode. "dark" is for a surface that is always dark. "mono" takes the text colour. */
type Tone = "auto" | "dark" | "mono";
function Shade({ id }: { id: string }) {
  return <defs><linearGradient id={id} gradientUnits="userSpaceOnUse" x1="560" y1="430" x2="1060" y2="170"><stop className="brand-from" /><stop className="brand-mid" offset=".48" /><stop className="brand-to" offset="1" /></linearGradient></defs>;
}
function Mark({ fill }: { fill: string }) {
  return <><path fill={fill} d={symbolBody} /><path className="brand-leaf" d={symbolLeaf} /></>;
}
/** The compact symbol: sidebar, phone header and small places. */
export function BrandSymbol({ tone = "auto", className = "", label }: { tone?: Tone; className?: string; label?: string }) {
  const id = `brand-${useId()}`;
  return <svg viewBox="480 98 630 396" className={`brand brand-${tone} ${className}`} {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })}>{tone !== "mono" && <Shade id={id} />}<Mark fill={tone === "mono" ? "currentColor" : `url(#${id})`} /></svg>;
}
/** The whole logo with its tagline: sign-in and welcome screens. */
export function BrandLogo({ tone = "auto", className = "" }: { tone?: Tone; className?: string }) {
  const id = `brand-${useId()}`;
  return (
    <svg viewBox="172 100 1192 794" className={`brand brand-${tone} brand-logo ${className}`} role="img" aria-label="Upfund. Small Loans. Big Dreams">
      {tone !== "mono" && <Shade id={id} />}<Mark fill={tone === "mono" ? "currentColor" : `url(#${id})`} />
      <g transform={lettering}><path className="brand-up" d={wordUp} /><path className="brand-fund" d={wordFund} /><path className="brand-tag" d={tagline} /></g>
    </svg>
  );
}

/**
 * The opening animation, drawn over the page while the app starts behind it. It is plain markup and CSS: it never waits for,
 * or holds up, the app; it lets every tap through; and the small script in the page head shows it once per visit.
 */
export function Launch() {
  return (
    <div className="launch" aria-hidden="true">
      <svg viewBox="172 100 1192 794" className="brand brand-dark">
        <defs>
          <linearGradient id="launch-shade" gradientUnits="userSpaceOnUse" x1="560" y1="430" x2="1060" y2="170"><stop className="brand-from" /><stop className="brand-mid" offset=".48" /><stop className="brand-to" offset="1" /></linearGradient>
          <clipPath id="launch-shape"><path d={symbolBody} /><path d={symbolLeaf} /></clipPath>
        </defs>
        <g className="launch-line" fill="none" stroke="#1CC7BC" strokeWidth="5"><path pathLength="1" d={symbolBody} /><path pathLength="1" d={symbolLeaf} /></g>
        <g clipPath="url(#launch-shape)"><path className="launch-fill" fill="url(#launch-shade)" d="M300 130Q380 96 460 130T620 130T780 130T940 130T1100 130T1260 130T1420 130V520H300Z" /></g>
        <g transform={lettering}><g className="launch-word"><path className="brand-up" d={wordUp} /><path className="brand-fund" d={wordFund} /></g><path className="brand-tag launch-tag" d={tagline} /></g>
      </svg>
    </div>
  );
}
