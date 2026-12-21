import { z } from "zod";
import type { TeamMember } from "@prisma/client";

export const TEAM_GROUPS = ["board", "management"] as const;
export type TeamGroup = (typeof TEAM_GROUPS)[number];

export const teamInput = z.object({
  name: z.string().trim().min(2, "Enter the name").max(80),
  title: z.string().trim().min(2, "Enter the position").max(80),
  grp: z.enum(TEAM_GROUPS),
  bio: z.string().trim().max(400).default(""),
  sortOrder: z.coerce.number().int().min(0).max(999).default(0),
  active: z.boolean().default(true),
  /** New photo as a data URL, null to remove it, or left out to keep it */
  photo: z.string().max(2_200_000).nullable().optional(),
});

export type ClientTeamMember = {
  id: string;
  name: string;
  title: string;
  grp: TeamGroup;
  bio: string;
  photoUrl: string | null;
  sortOrder: number;
  active: boolean;
};

export function toClientTeamMember(m: TeamMember): ClientTeamMember {
  return {
    id: m.id,
    name: m.name,
    title: m.title,
    grp: (TEAM_GROUPS as readonly string[]).includes(m.grp) ? (m.grp as TeamGroup) : "board",
    bio: m.bio,
    photoUrl: m.photoUrl,
    sortOrder: m.sortOrder,
    active: m.active,
  };
}
