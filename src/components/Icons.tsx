import type { SVGProps } from 'react';

type P = SVGProps<SVGSVGElement>;
const base = { width: 18, height: 18, viewBox: '0 0 24 24', fill: 'currentColor', 'aria-hidden': true } as const;

export const IconPlay = (p: P) => (<svg {...base} {...p}><path d="M8 5.5v13a.8.8 0 0 0 1.2.7l10.4-6.5a.8.8 0 0 0 0-1.4L9.2 4.8A.8.8 0 0 0 8 5.5z" /></svg>);
export const IconPause = (p: P) => (<svg {...base} {...p}><rect x="6.5" y="5" width="4" height="14" rx="1" /><rect x="13.5" y="5" width="4" height="14" rx="1" /></svg>);
export const IconStop = (p: P) => (<svg {...base} {...p}><rect x="6.5" y="6.5" width="11" height="11" rx="1.2" /></svg>);
export const IconNext = (p: P) => (<svg {...base} {...p}><path d="M5 6.2v11.6a.7.7 0 0 0 1.1.6l8.3-5.8a.7.7 0 0 0 0-1.2L6.1 5.6a.7.7 0 0 0-1.1.6z" /><rect x="16" y="5.5" width="2.6" height="13" rx=".8" /></svg>);
export const IconPrev = (p: P) => (<svg {...base} {...p}><path d="M19 6.2v11.6a.7.7 0 0 1-1.1.6l-8.3-5.8a.7.7 0 0 1 0-1.2l8.3-5.8a.7.7 0 0 1 1.1.6z" /><rect x="5.4" y="5.5" width="2.6" height="13" rx=".8" /></svg>);
export const IconShuffle = (p: P) => (
  <svg {...base} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" {...p}>
    <path d="M16 4h4v4" /><path d="M4 20 20 4" /><path d="M20 16v4h-4" /><path d="m15 15 5 5" /><path d="M4 4l5 5" />
  </svg>
);
export const IconRepeat = (p: P) => (
  <svg {...base} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" {...p}>
    <path d="m17 2 4 4-4 4" /><path d="M3 11v-1a4 4 0 0 1 4-4h14" /><path d="m7 22-4-4 4-4" /><path d="M21 13v1a4 4 0 0 1-4 4H3" />
  </svg>
);
export const IconVolume = (p: P) => (
  <svg {...base} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" {...p}>
    <path d="M11 5 6 9H3v6h3l5 4V5z" fill="currentColor" /><path d="M15.5 8.5a5 5 0 0 1 0 7" /><path d="M18.5 5.5a9 9 0 0 1 0 13" />
  </svg>
);
export const IconUpload = (p: P) => (
  <svg {...base} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" {...p}>
    <path d="M12 16V4" /><path d="m7 9 5-5 5 5" /><path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" />
  </svg>
);
export const IconPlus = (p: P) => (
  <svg {...base} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" {...p}><path d="M12 5v14M5 12h14" /></svg>
);
export const IconClose = (p: P) => (
  <svg {...base} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" {...p}><path d="M6 6l12 12M18 6 6 18" /></svg>
);
export const IconDownload = (p: P) => (
  <svg {...base} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" {...p}>
    <path d="M12 4v12" /><path d="m7 11 5 5 5-5" /><path d="M4 20h16" />
  </svg>
);
const CHEVRON = { right: 'm9 6 6 6-6 6', left: 'm15 6-6 6 6 6', down: 'm6 9 6 6 6-6', up: 'm6 15 6-6 6 6' };
export const IconChevron = ({ dir = 'right', ...p }: P & { dir?: keyof typeof CHEVRON }) => (
  <svg {...base} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...p}>
    <path d={CHEVRON[dir]} />
  </svg>
);
export const IconZoom = ({ out, ...p }: P & { out?: boolean }) => (
  <svg {...base} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" {...p}>
    <circle cx="11" cy="11" r="6.5" /><path d="m20 20-4.2-4.2" /><path d="M8 11h6" />{!out && <path d="M11 8v6" />}
  </svg>
);
export const IconFollow = (p: P) => (
  <svg {...base} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" {...p}>
    <path d="M4 6h16M4 12h10M4 18h7" /><path d="m16 15 3 3 3-3" /><path d="M19 9v9" />
  </svg>
);
export const IconMusic = (p: P) => (<svg {...base} {...p}><path d="M9 17.5V6.2a1 1 0 0 1 .8-1l9-2A1 1 0 0 1 20 4.2V15a3 3 0 1 1-2-2.8V7.6l-7 1.6v8.3A3 3 0 1 1 9 14.7z" /></svg>);
