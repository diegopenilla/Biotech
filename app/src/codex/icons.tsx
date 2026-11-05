/**
 * Small line icons, drawn inline (no icon font, nothing fetched). They inherit the text
 * colour and are always decorative: the control they sit in carries the accessible name.
 */

type IconProps = { size?: number };

function Icon({ size = 16, children }: IconProps & { children: React.ReactNode }) {
  return (
    <svg
      className="icon"
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.4}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      focusable={false}
    >
      {children}
    </svg>
  );
}

/**
 * Zoomarium's mark: a porthole onto ever smaller worlds. The bezel is riveted like a ship's
 * window; inside, rings narrow towards one living point, each ring a step of the zoom.
 */
export const MarkIcon = ({ size = 30 }: IconProps) => (
  <svg className="icon mark" width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden focusable={false}>
    <circle cx="16" cy="16" r="14" stroke="currentColor" strokeWidth="2.2" />
    {[0, 60, 120, 180, 240, 300].map((a) => (
      <circle key={a} cx="16" cy="3.6" r="1" fill="currentColor" transform={`rotate(${a} 16 16)`} />
    ))}
    <circle className="mark-glass" cx="16" cy="16" r="10.6" />
    <circle cx="16" cy="16" r="8" stroke="currentColor" strokeWidth="1" opacity="0.55" />
    <circle cx="16" cy="16" r="5.2" stroke="currentColor" strokeWidth="1" opacity="0.8" />
    <circle className="mark-life" cx="16" cy="16" r="2.6" />
    <path d="M9.2 11.4a7.6 7.6 0 0 1 4-3.6" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" opacity="0.7" />
  </svg>
);

export const ContentsIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M3 4.5h10M3 8h10M3 11.5h6" />
  </Icon>
);

export const PrevIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M10 3.5 5.5 8l4.5 4.5" />
  </Icon>
);

export const NextIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M6 3.5 10.5 8 6 12.5" />
  </Icon>
);

export const GlobeIcon = (p: IconProps) => (
  <Icon {...p}>
    <circle cx="8" cy="8" r="6" />
    <path d="M2 8h12M8 2c-2.2 2.4-2.2 9.6 0 12M8 2c2.2 2.4 2.2 9.6 0 12" />
  </Icon>
);

export const CaretIcon = (p: IconProps) => (
  <Icon size={12} {...p}>
    <path d="M4.5 6.5 8 10l3.5-3.5" />
  </Icon>
);

export const CheckIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M3.5 8.5 6.5 11.5 12.5 4.5" />
  </Icon>
);

export const CrossIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M4.5 4.5l7 7M11.5 4.5l-7 7" />
  </Icon>
);

/** Colour key: swatches with lines of text. */
export const KeyIcon = (p: IconProps) => (
  <Icon {...p}>
    <circle cx="4" cy="4.5" r="1.4" />
    <circle cx="4" cy="8" r="1.4" />
    <circle cx="4" cy="11.5" r="1.4" />
    <path d="M7.5 4.5H13M7.5 8H13M7.5 11.5H11" />
  </Icon>
);

export const LinkIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M6.8 9.2a2.6 2.6 0 0 0 3.7 0l2.2-2.2a2.6 2.6 0 0 0-3.7-3.7l-.9.9" />
    <path d="M9.2 6.8a2.6 2.6 0 0 0-3.7 0L3.3 9a2.6 2.6 0 0 0 3.7 3.7l.9-.9" />
  </Icon>
);

/** A headset seen from the front. */
export const HeadsetIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M2.5 5.5h11a1 1 0 0 1 1 1v3.5a1.5 1.5 0 0 1-1.5 1.5h-2.2L9 9.5H7l-1.8 2H3A1.5 1.5 0 0 1 1.5 10V6.5a1 1 0 0 1 1-1Z" />
  </Icon>
);

/** A cut: the near half of a ball sliced away along a plane, the far half left. */
export const CutIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M8.5 2.5a5.5 5.5 0 0 1 0 11" />
    <path d="M8.5 2.5a5.5 5.5 0 0 0 0 11" strokeDasharray="1.2 1.8" />
    <path d="M8.5 1v14" />
  </Icon>
);

/** Shaded style: a ball lit from the upper left, its shadow side filled. */
export const ShadedIcon = (p: IconProps) => (
  <Icon {...p}>
    <circle cx="8" cy="8" r="5.5" />
    <path d="M10.75 3.24A5.5 5.5 0 1 1 3.24 10.75A6.2 6.2 0 0 0 10.75 3.24Z" fill="currentColor" stroke="none" />
  </Icon>
);

/** Illustration style: three atoms drawn as flat shapes in ink, the outline around them and the seams between. */
export const IllustrationIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M8 2.4a3.2 3.2 0 0 1 2.9 4.6 3.2 3.2 0 1 1-2.9 5.6 3.2 3.2 0 1 1-2.9-5.6A3.2 3.2 0 0 1 8 2.4Z" />
    <path d="M5.1 7a3.2 3.2 0 0 0 2.9 5.6M10.9 7A3.2 3.2 0 0 1 8 12.6" />
  </Icon>
);

/** Back to the starting view. */
export const ResetIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M3 8a5 5 0 1 0 1.5-3.6" />
    <path d="M3 2.5v2.5h2.5" />
  </Icon>
);
