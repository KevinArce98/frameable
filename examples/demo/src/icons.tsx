import type { SVGProps } from 'react';

type IconProps = SVGProps<SVGSVGElement> & { size?: number };

function Icon({ size = 16, children, ...rest }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...rest}
    >
      {children}
    </svg>
  );
}

export const PlusIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M12 5v14M5 12h14" />
  </Icon>
);

export const MinusIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M5 12h14" />
  </Icon>
);

export const DrawIcon = (p: IconProps) => (
  <Icon {...p}>
    <rect x="4" y="4" width="12" height="12" rx="1" />
    <path d="M20 16v6M17 19h6" />
  </Icon>
);

export const HandIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M8 13V5.5a1.5 1.5 0 0 1 3 0V11V4a1.5 1.5 0 0 1 3 0v7V5.5a1.5 1.5 0 0 1 3 0V12V8.500a1.500 1.500 0 0 1 3 0V15a6 6 0 0 1-6 6h-1.500a6 6 0 0 1-4.600-2.200L4.300 14.300a1.500 1.500 0 0 1 2.300-1.900z" />
  </Icon>
);

export const FitIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" />
    <rect x="9" y="9" width="6" height="6" rx="1" />
  </Icon>
);

export const ResetIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M3 12a9 9 0 1 0 3-6.7" />
    <path d="M3 4v5h5" />
  </Icon>
);

export const UndoIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M9 14L4 9l5-5" />
    <path d="M4 9h10a6 6 0 0 1 0 12h-3" />
  </Icon>
);

export const RedoIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M15 14l5-5-5-5" />
    <path d="M20 9H10a6 6 0 0 0 0 12h3" />
  </Icon>
);

export const CopyIcon = (p: IconProps) => (
  <Icon {...p}>
    <rect x="9" y="9" width="11" height="11" rx="2" />
    <path d="M5 15V6a2 2 0 0 1 2-2h9" />
  </Icon>
);

export const CheckIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M5 13l4 4L19 7" />
  </Icon>
);

export const ImageIcon = (p: IconProps) => (
  <Icon {...p}>
    <rect x="3" y="5" width="18" height="14" rx="2" />
    <circle cx="9" cy="10" r="1.5" />
    <path d="M21 16l-5-5-7 7" />
  </Icon>
);

export const AlignLeftIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M4 3v18" />
    <rect x="8" y="5" width="12" height="5" rx="1" />
    <rect x="8" y="14" width="7" height="5" rx="1" />
  </Icon>
);

export const AlignCenterIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M12 3v2M12 10v4M12 19v2" />
    <rect x="5" y="5" width="14" height="5" rx="1" />
    <rect x="8" y="14" width="8" height="5" rx="1" />
  </Icon>
);

export const AlignRightIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M20 3v18" />
    <rect x="4" y="5" width="12" height="5" rx="1" />
    <rect x="9" y="14" width="7" height="5" rx="1" />
  </Icon>
);

export const AlignTopIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M3 4h18" />
    <rect x="5" y="8" width="5" height="12" rx="1" />
    <rect x="14" y="8" width="5" height="7" rx="1" />
  </Icon>
);

export const AlignMiddleIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M3 12h2M10 12h4M19 12h2" />
    <rect x="5" y="5" width="5" height="14" rx="1" />
    <rect x="14" y="8" width="5" height="8" rx="1" />
  </Icon>
);

export const AlignBottomIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M3 20h18" />
    <rect x="5" y="4" width="5" height="12" rx="1" />
    <rect x="14" y="9" width="5" height="7" rx="1" />
  </Icon>
);

export const DistributeHorizontalIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M4 3v18M20 3v18" />
    <rect x="9" y="7" width="6" height="10" rx="1" />
  </Icon>
);

export const DistributeVerticalIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M3 4h18M3 20h18" />
    <rect x="7" y="9" width="10" height="6" rx="1" />
  </Icon>
);

export const DocsIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3Z" />
    <path d="M9 9h6M9 13h6" />
  </Icon>
);

export const BringToFrontIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M4 14V5a1 1 0 0 1 1-1h9" />
    <rect x="9" y="9" width="11" height="11" rx="1" fill="currentColor" />
  </Icon>
);

export const SendToBackIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M10 20h9a1 1 0 0 0 1-1v-9" />
    <rect x="4" y="4" width="11" height="11" rx="1" />
  </Icon>
);

export const GithubIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M9 19c-4.3 1.4-4.3-2.5-6-3m12 5v-3.5c0-1 .1-1.4-.5-2 2.8-.3 5.5-1.4 5.5-6a4.6 4.6 0 0 0-1.3-3.2 4.2 4.2 0 0 0-.1-3.2s-1.1-.3-3.5 1.3a12.3 12.3 0 0 0-6.2 0C6.5 2.8 5.4 3.1 5.4 3.1a4.2 4.2 0 0 0-.1 3.2A4.6 4.6 0 0 0 4 9.5c0 4.6 2.7 5.7 5.5 6-.6.6-.6 1.2-.5 2V21" />
  </Icon>
);
