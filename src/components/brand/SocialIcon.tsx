import type { SocialId } from "@/lib/social";

/** Simple single-colour marks for the social accounts (lucide no longer ships brand icons). */
export function SocialIcon({ id, size = 18 }: { id: SocialId; size?: number }) {
  const common = { width: size, height: size, viewBox: "0 0 24 24", "aria-hidden": true as const };
  switch (id) {
    case "facebook":
      return (
        <svg {...common} fill="currentColor">
          <path d="M13.5 21v-7.5h2.6l.4-3.1h-3V8.5c0-.9.3-1.5 1.6-1.5h1.6V4.2c-.3 0-1.2-.1-2.3-.1-2.3 0-3.9 1.4-3.9 4v2.3H7.9v3.1h2.6V21h3z" />
        </svg>
      );
    case "instagram":
      return (
        <svg {...common} fill="none" stroke="currentColor" strokeWidth={2}>
          <rect x="3" y="3" width="18" height="18" rx="5" />
          <circle cx="12" cy="12" r="4" />
          <circle cx="17.5" cy="6.5" r="0.6" fill="currentColor" />
        </svg>
      );
    case "tiktok":
      return (
        <svg {...common} fill="currentColor">
          <path d="M16.6 3c.3 2.1 1.6 3.6 3.9 3.8v3.1c-1.4 0-2.7-.4-3.9-1.1v6.1c0 3.2-2.5 5.6-5.6 5.6S5.4 18.1 5.4 15c0-3.3 2.8-5.7 6.2-5.3v3.2c-1.5-.3-2.9.6-2.9 2.1 0 1.2.9 2.1 2.1 2.1 1.3 0 2.2-.9 2.2-2.4V3h3.6z" />
        </svg>
      );
    case "youtube":
      return (
        <svg {...common} fill="currentColor">
          <path d="M21.6 7.2c-.2-.9-.9-1.6-1.8-1.8C18.2 5 12 5 12 5s-6.2 0-7.8.4c-.9.2-1.6.9-1.8 1.8C2 8.8 2 12 2 12s0 3.2.4 4.8c.2.9.9 1.6 1.8 1.8 1.6.4 7.8.4 7.8.4s6.2 0 7.8-.4c.9-.2 1.6-.9 1.8-1.8.4-1.6.4-4.8.4-4.8s0-3.2-.4-4.8zM10 15V9l5.2 3-5.2 3z" />
        </svg>
      );
    case "whatsapp":
      return (
        <svg {...common} fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinejoin="round">
          <path d="M4 20l1.2-3.6A8 8 0 1 1 8 19.1L4 20z" />
          <path
            d="M9.2 8.6c.2-.4.5-.4.7-.4h.4c.1 0 .3 0 .4.3l.6 1.4c0 .2 0 .3-.1.4l-.4.5c-.1.1-.1.3 0 .4.3.6 1.2 1.6 2.2 2 .2.1.3.1.4-.1l.5-.6c.1-.2.3-.2.4-.1l1.4.7c.2.1.3.2.3.3 0 .4-.2 1-.6 1.3-.5.4-1.3.6-2.3.2-1.4-.5-2.9-1.9-3.6-3.2-.6-1.1-.4-2.1.1-2.6z"
            fill="currentColor"
            stroke="none"
          />
        </svg>
      );
  }
}
