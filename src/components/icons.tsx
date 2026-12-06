import type { ReactNode, SVGProps } from 'react';

type P = SVGProps<SVGSVGElement>;

function Icon({ children, ...props }: P & { children: ReactNode }) {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden {...props}>
      {children}
    </svg>
  );
}

export const SearchIcon = (p: P) => (<Icon {...p}><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></Icon>);
export const SyncIcon = (p: P) => (<Icon {...p}><path d="M21 12a9 9 0 0 1-15.5 6.2L3 16" /><path d="M3 12a9 9 0 0 1 15.5-6.2L21 8" /><path d="M21 3v5h-5" /><path d="M3 21v-5h5" /></Icon>);
export const TagIcon = (p: P) => (<Icon {...p}><path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8Z" /><circle cx="7.5" cy="7.5" r="1" /></Icon>);
export const FolderIcon = (p: P) => (<Icon {...p}><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z" /></Icon>);
export const TrashIcon = (p: P) => (<Icon {...p}><path d="M4 7h16" /><path d="M10 11v6M14 11v6" /><path d="M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12" /><path d="M9 7V4h6v3" /></Icon>);
export const ExternalIcon = (p: P) => (<Icon {...p}><path d="M14 4h6v6" /><path d="M20 4 10 14" /><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" /></Icon>);
export const CopyIcon = (p: P) => (<Icon {...p}><rect x="9" y="9" width="11" height="11" rx="2" /><path d="M5 15V6a2 2 0 0 1 2-2h9" /></Icon>);
export const CheckIcon = (p: P) => (<Icon {...p}><path d="m5 12 5 5 9-10" /></Icon>);
export const CloseIcon = (p: P) => (<Icon {...p}><path d="M6 6l12 12M18 6 6 18" /></Icon>);
export const HeartIcon = (p: P) => (<Icon {...p}><path d="M12 20s-7-4.4-9-9a4.6 4.6 0 0 1 9-2 4.6 4.6 0 0 1 9 2c-2 4.6-9 9-9 9Z" /></Icon>);
export const InboxIcon = (p: P) => (<Icon {...p}><path d="M3 13h5l1 3h6l1-3h5" /><path d="M5 5h14l2 8v5a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-5Z" /></Icon>);
export const AlertIcon = (p: P) => (<Icon {...p}><circle cx="12" cy="12" r="9" /><path d="M12 8v5M12 16.5v.01" /></Icon>);
export const BookmarkIcon = (p: P) => (<Icon {...p}><path d="M6 4h12v17l-6-4-6 4Z" /></Icon>);
export const ImageIcon = (p: P) => (<Icon {...p}><rect x="3" y="4" width="18" height="16" rx="2" /><circle cx="9" cy="10" r="1.5" /><path d="m21 16-5-5-8 8" /></Icon>);
export const VideoIcon = (p: P) => (<Icon {...p}><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m10 9 5 3-5 3Z" /></Icon>);
export const LinkIcon = (p: P) => (<Icon {...p}><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.700-5.700l-1 1" /><path d="M14 10a4 4 0 0 0-5.700 0l-3 3a4 4 0 0 0 5.700 5.700l1-1" /></Icon>);
export const ChevronIcon = (p: P) => (<Icon {...p}><path d="m7 10 5 5 5-5" /></Icon>);
export const SparkleIcon = (p: P) => (<Icon {...p}><path d="M11 3.5 12.9 9l5.6 2-5.6 2L11 18.500 9.100 13l-5.600-2 5.600-2Z" /><path d="M18.500 15.500l.8 2.200 2.200.8-2.200.8-.8 2.200-.8-2.200-2.200-.8 2.200-.8Z" /></Icon>);
export const BoltIcon = (p: P) => (<Icon {...p}><path d="M13 3 5 13h6l-1 8 8-10h-6Z" /></Icon>);
export const RepostIcon = (p: P) => (<Icon {...p}><path d="M4 12V9a3 3 0 0 1 3-3h10l-3-3" /><path d="M20 12v3a3 3 0 0 1-3 3H7l3 3" /></Icon>);
export const ReplyIcon = (p: P) => (<Icon {...p}><path d="M21 12a8 8 0 0 1-11.500 7.200L4 20l1-4.500A8 8 0 1 1 21 12Z" /></Icon>);
export const EyeIcon = (p: P) => (<Icon {...p}><path d="M2 12s3.500-7 10-7 10 7 10 7-3.500 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="2.500" /></Icon>);

export function Logo({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden>
      <defs>
        <linearGradient id="mp-sheen" x1="0" y1="1" x2="1" y2="0">
          <stop offset="0" stopColor="#7b63f0" />
          <stop offset="0.5" stopColor="#3a8cf0" />
          <stop offset="1" stopColor="#1fc4b2" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="15" fill="#f4f1ea" />
      <path d="M27 37 7 55l5 4.500L33 43z" fill="url(#mp-sheen)" />
      <path d="M24 39 9 53" stroke="#111315" strokeWidth="3.500" strokeLinecap="round" />
      <ellipse cx="33" cy="35" rx="15" ry="10.500" transform="rotate(-28 33 35)" fill="#111315" />
      <ellipse cx="37.500" cy="39" rx="9" ry="6" transform="rotate(-28 37.500 39)" fill="#ffffff" />
      <path d="M19.500 40.500c3-9 11-14.500 21-15-4 8.500-11 14-21 15z" fill="url(#mp-sheen)" />
      <circle cx="44" cy="21" r="8.500" fill="#111315" />
      <path d="M50.500 17.500 60 22l-9.500 3z" fill="#111315" />
      <circle cx="46" cy="19.500" r="1.600" fill="#ffffff" />
      <path d="M35 46v7M40 44.500v7" stroke="#111315" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}
