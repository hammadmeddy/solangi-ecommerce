/** Solangi's official social accounts (client document "Social Media Account links", Dec 2026). */
export const SOCIAL_LINKS = [
  { id: "facebook", label: "Facebook", href: "https://www.facebook.com/solangiecommerce" },
  { id: "instagram", label: "Instagram", href: "https://www.instagram.com/solangiecommerce" },
  { id: "tiktok", label: "TikTok", href: "https://www.tiktok.com/@solangiecommerce" },
  { id: "youtube", label: "YouTube", href: "https://www.youtube.com/@solangie-commerce" },
  { id: "whatsapp", label: "WhatsApp", href: "https://chat.whatsapp.com/CxUUqWslOIGDGS06TdG6kH" },
] as const;

export type SocialId = (typeof SOCIAL_LINKS)[number]["id"];
