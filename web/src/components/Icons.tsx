import type { SVGProps } from "react";

type IconProps = SVGProps<SVGSVGElement> & { size?: number };

function base({ size = 18, ...props }: IconProps) {
	return {
		xmlns: "http://www.w3.org/2000/svg",
		width: size,
		height: size,
		viewBox: "0 0 24 24",
		fill: "none",
		stroke: "currentColor",
		strokeWidth: 2,
		strokeLinecap: "round" as const,
		strokeLinejoin: "round" as const,
		"aria-hidden": true,
		...props,
	};
}

export const ShieldIcon = (p: IconProps) => (
	<svg {...base(p)}><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" /></svg>
);
export const RefreshIcon = (p: IconProps) => (
	<svg {...base(p)}><path d="M21.5 2v6h-6M21.34 15.57a10 10 0 1 1-.57-8.38l5.67-5.67" /></svg>
);
export const LogoutIcon = (p: IconProps) => (
	<svg {...base(p)}><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9" /></svg>
);
export const SunIcon = (p: IconProps) => (
	<svg {...base(p)}><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" /></svg>
);
export const MoonIcon = (p: IconProps) => (
	<svg {...base(p)}><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" /></svg>
);
export const MenuIcon = (p: IconProps) => (
	<svg {...base(p)}><line x1="3" y1="6" x2="21" y2="6" /><line x1="3" y1="12" x2="21" y2="12" /><line x1="3" y1="18" x2="21" y2="18" /></svg>
);
export const XIcon = (p: IconProps) => (
	<svg {...base(p)}><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>
);
export const SearchIcon = (p: IconProps) => (
	<svg {...base(p)}><circle cx="11" cy="11" r="8" /><line x1="21" y1="21" x2="16.65" y2="16.65" /></svg>
);
export const ColumnsIcon = (p: IconProps) => (
	<svg {...base(p)}><rect x="3" y="3" width="18" height="18" rx="2" /><line x1="9" y1="3" x2="9" y2="21" /><line x1="15" y1="3" x2="15" y2="21" /></svg>
);
export const ChevronUpIcon = (p: IconProps) => (
	<svg {...base(p)}><polyline points="18 15 12 9 6 15" /></svg>
);
export const ChevronDownIcon = (p: IconProps) => (
	<svg {...base(p)}><polyline points="6 9 12 15 18 9" /></svg>
);
export const CopyIcon = (p: IconProps) => (
	<svg {...base(p)}><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" /><rect x="8" y="2" width="8" height="4" rx="1" /></svg>
);
export const CheckIcon = (p: IconProps) => (
	<svg {...base(p)}><polyline points="20 6 9 17 4 12" /></svg>
);
export const EyeIcon = (p: IconProps) => (
	<svg {...base(p)}><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" /><circle cx="12" cy="12" r="3" /></svg>
);
export const EyeOffIcon = (p: IconProps) => (
	<svg {...base(p)}><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24" /><line x1="1" y1="1" x2="23" y2="23" /></svg>
);
export const AppsIcon = (p: IconProps) => (
	<svg {...base(p)}><rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" /><rect x="14" y="14" width="7" height="7" rx="1" /></svg>
);
export const GlobeIcon = (p: IconProps) => (
	<svg {...base(p)}><circle cx="12" cy="12" r="10" /><line x1="2" y1="12" x2="22" y2="12" /><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" /></svg>
);
export const UsersIcon = (p: IconProps) => (
	<svg {...base(p)}><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" /></svg>
);
export const AlertIcon = (p: IconProps) => (
	<svg {...base(p)}><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" /><line x1="12" y1="9" x2="12" y2="13" /><line x1="12" y1="17" x2="12.01" y2="17" /></svg>
);
export const FilterIcon = (p: IconProps) => (
	<svg {...base(p)}><path d="M22 3H2l8 9.46V19l4 2v-8.54L22 3z" /></svg>
);
export const KeyIcon = (p: IconProps) => (
	<svg {...base(p)}><path d="M21 2l-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.778 7.778 5.5 5.5 0 0 1 7.777-7.777zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4" /></svg>
);

/** Padlock. Used for PQC Readiness, where the subject is the TLS handshake itself. */
export const LockIcon = (p: IconProps) => (
	<svg {...base(p)}><rect x="3" y="11" width="18" height="11" rx="2" /><path d="M7 11V7a5 5 0 0 1 10 0v4" /></svg>
);

export const BoltIcon = (p: IconProps) => (
	<svg {...base(p)}><path d="M13 2 4 14h7l-1 8 9-12h-7l1-8z" /></svg>
);
export const SparkIcon = (p: IconProps) => (
	<svg {...base(p)}><path d="M12 3v4M12 17v4M3 12h4M17 12h4M6.3 6.3l2.8 2.8M14.9 14.9l2.8 2.8M17.7 6.3l-2.8 2.8M9.1 14.9l-2.8 2.8" /></svg>
);
export const DatabaseIcon = (p: IconProps) => (
	<svg {...base(p)}><ellipse cx="12" cy="5" rx="8" ry="3" /><path d="M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3" /></svg>
);
export const ChartIcon = (p: IconProps) => (
	<svg {...base(p)}><path d="M3 3v18h18M7 15l4-5 3 3 5-7" /></svg>
);
export const PanelLeftIcon = (p: IconProps) => (
	<svg {...base(p)}><rect x="3" y="3" width="18" height="18" rx="2" /><path d="M9 3v18" /></svg>
);

export const ShareIcon = (p: IconProps) => (
	<svg {...base(p)}><circle cx="6" cy="12" r="3" /><circle cx="18" cy="6" r="3" /><circle cx="18" cy="18" r="3" /><path d="M8.6 10.6 15.4 7.4M8.6 13.4l6.8 3.2" /></svg>
);

/**
 * AI Gateway sits between callers and models, so it is drawn as a routing point rather than a
 * second sparkle: it used to share SparkIcon with Workers AI, and two sections with one icon
 * makes the icon useless for telling them apart.
 */
export const RouteIcon = (p: IconProps) => (
	<svg {...base(p)}><circle cx="5" cy="19" r="2.5" /><circle cx="19" cy="5" r="2.5" /><path d="M5 16.5V9a4 4 0 0 1 4-4h2M19 7.5V15a4 4 0 0 1-4 4h-2" /></svg>
);

/** Cost, for the same reason: it shared ChartIcon with Access Usage. */
export const CoinIcon = (p: IconProps) => (
	<svg {...base(p)}><circle cx="12" cy="12" r="9" /><path d="M14.5 9.2A3 3 0 0 0 12 8c-1.7 0-3 .9-3 2s1.3 2 3 2 3 .9 3 2-1.3 2-3 2a3 3 0 0 1-2.5-1.2M12 6.5v11" /></svg>
);

/** An ECG trace, for Zone Health: the subject is whether the zone's vitals — certs, DNS — are okay. */
export const PulseIcon = (p: IconProps) => (
	<svg {...base(p)}><path d="M2 12h4l2 8 4-16 2 8h4l2-4" /></svg>
);

/** A saved place to return to — saved views, in the sidebar and the palette. */
export const BookmarkIcon = (p: IconProps) => (
	<svg {...base(p)}><path d="M19 21 12 16l-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z" /></svg>
);

export const PencilIcon = (p: IconProps) => (
	<svg {...base(p)}><path d="M17 3a2.85 2.85 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5z" /></svg>
);

export const HistoryIcon = (p: IconProps) => (
	<svg {...base(p)}><path d="M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5M12 7v5l3 2" /></svg>
);

export const TrashIcon = (p: IconProps) => (
	<svg {...base(p)}><path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2m3 0-1 14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2L4 6" /></svg>
);

/**
 * A display, for theme mode "system" — the third state alongside a sun and a moon, following
 * the OS rather than being one itself.
 */
export const MaximizeIcon = (p: IconProps) => (
	<svg {...base(p)}><path d="M8 3H5a2 2 0 0 0-2 2v3M21 8V5a2 2 0 0 0-2-2h-3M3 16v3a2 2 0 0 0 2 2h3M16 21h3a2 2 0 0 0 2-2v-3" /></svg>
);
export const MinimizeIcon = (p: IconProps) => (
	<svg {...base(p)}><path d="M8 3v3a2 2 0 0 1-2 2H3M21 8h-3a2 2 0 0 1-2-2V3M3 16h3a2 2 0 0 1 2 2v3M16 21v-3a2 2 0 0 1 2-2h3" /></svg>
);
export const MonitorIcon = (p: IconProps) => (
	<svg {...base(p)}><rect x="2" y="3" width="20" height="14" rx="2" /><path d="M8 21h8M12 17v4" /></svg>
);

/** Leaves the app — the sidebar's link out to /docs, which opens in a new tab. */
export const ExternalLinkIcon = (p: IconProps) => (
	<svg {...base(p)}><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" /><path d="M15 3h6v6" /><path d="M10 14 21 3" /></svg>
);
