import type { SVGProps } from "react";

// SAM's four feature icons, drawn for the add-on pitch and the "SAM is on"
// dialog: 24px grid, 1.75 stroke, in the current text colour.
function SamIcon({ children, ...props }: SVGProps<SVGSVGElement>) {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      {...props}
    >
      {children}
    </svg>
  );
}

/** A shopfront: SAM knows your business. */
export function SamBusinessIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <SamIcon {...props}>
      <path d="M4.5 10.5V20h15v-9.5" />
      <path d="M3 7.5 4.8 4h14.4L21 7.5a2.6 2.6 0 0 1-4.5 1.8 2.6 2.6 0 0 1-4.5 0 2.6 2.6 0 0 1-4.5 0A2.6 2.6 0 0 1 3 7.5z" />
      <path d="M10 20v-5h4v5" />
    </SamIcon>
  );
}

/** A chart under a magnifier: analyze any card or page. */
export function SamAnalyzeIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <SamIcon {...props}>
      <rect x="3" y="4" width="13" height="11" rx="2" />
      <path d="M6.5 11.5v-2M9.5 11.5v-4M12.5 11.5v-3" />
      <circle cx="17" cy="16.5" r="3" />
      <path d="m19.2 18.7 2 2" />
    </SamIcon>
  );
}

/** Two speech bubbles: ask follow-up questions. */
export function SamConversationIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <SamIcon {...props}>
      <path d="M3.5 5.5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2H8l-4.5 3.5z" />
      <path d="M18.5 8.5a2 2 0 0 1 2 2V20L17 17h-5.5a2 2 0 0 1-2-2v-.5" />
    </SamIcon>
  );
}

/** A wrench and a tick: does the work, with your OK. */
export function SamWorkIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <SamIcon {...props}>
      <path d="M13.8 7.2a4 4 0 0 0-5 5L3.5 17.5a1.6 1.6 0 0 0 2.3 2.3l5.3-5.3a4 4 0 0 0 5-5l-2.4 2.4-2.1-.3-.3-2.1z" />
      <path d="m16.5 4.5 1.6 1.6 3.4-3.4" />
    </SamIcon>
  );
}
