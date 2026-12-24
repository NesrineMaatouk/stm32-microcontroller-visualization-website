import type { ReactNode } from "react";

const I = ({ children, size = 20 }: { children: ReactNode; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="flex-none">
    {children}
  </svg>
);

export const Search = () => (
  <I size={18}>
    <circle cx="8.8" cy="8.8" r="5.3" />
    <path d="M12.8 12.8 17 17" />
  </I>
);
export const Moon = () => (
  <I>
    <path d="M16.5 12.2A7 7 0 0 1 7.8 3.5a7 7 0 1 0 8.7 8.7Z" />
  </I>
);
export const Sun = () => (
  <I>
    <circle cx="10" cy="10" r="3.4" />
    <path d="M10 2v1.8M10 16.2V18M2 10h1.8M16.2 10H18M4.4 4.4l1.2 1.2M14.4 14.4l1.2 1.2M4.4 15.6l1.2-1.2M14.4 5.6l1.2-1.2" />
  </I>
);
export const Menu = () => (
  <I>
    <path d="M3 5.5h14M3 10h14M3 14.5h14" />
  </I>
);
export const Close = () => (
  <I>
    <path d="M5 5l10 10M15 5 5 15" />
  </I>
);
export const Left = () => (
  <I size={18}>
    <path d="M12.5 4.5 7 10l5.5 5.5" />
  </I>
);
export const Right = () => (
  <I size={18}>
    <path d="M7.5 4.5 13 10l-5.5 5.5" />
  </I>
);
export const Down = ({ open }: { open: boolean }) => (
  <svg width={16} height={16} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="flex-none transition-transform" style={{ transform: open ? "rotate(90deg)" : undefined }}>
    <path d="M7.5 4.5 13 10l-5.5 5.5" />
  </svg>
);
export const Pause = () => (
  <I size={16}>
    <path d="M6.5 4v12M13.5 4v12" strokeWidth={3} />
  </I>
);
export const Play = () => (
  <I size={16}>
    <path d="M6 3.8v12.4L16 10Z" fill="currentColor" />
  </I>
);
export const Replay = () => (
  <I size={16}>
    <path d="M4 10a6 6 0 1 0 2-4.5M4 3.5V7h3.5" />
  </I>
);

export const Speaker = () => (
  <I size={18}>
    <path d="M3 7.6v4.8h3.2L10.6 16V4L6.2 7.6Z" fill="currentColor" />
    <path d="M13.4 7.2a4 4 0 0 1 0 5.6M15.8 4.8a7.4 7.4 0 0 1 0 10.4" />
  </I>
);
export const Sliders = () => (
  <I size={18}>
    <path d="M3 6h7M14 6h3M3 14h3M10 14h7" />
    <circle cx="12" cy="6" r="2" />
    <circle cx="8" cy="14" r="2" />
  </I>
);

/** Chip outline with a yellow jumper sitting on two of its pins. */
export const Logo = () => (
  <svg width={32} height={32} viewBox="0 0 32 32" aria-hidden="true" className="flex-none">
    <path d="M16 3 29 10.5v11L16 29 3 21.5v-11Z" fill="#17456f" />
    <path d="M16 3 29 10.5 16 18 3 10.5Z" fill="#2a6db2" />
    <path d="M16 18v11L3 21.5v-11Z" fill="#1f5690" />
    <path d="M16 6.6 22.7 10.5 16 14.4 9.3 10.5Z" fill="#23292e" />
    <path d="m19.2 18.6 5.6-3.2v5.4l-5.6 3.2Z" fill="#f6c927" />
  </svg>
);
