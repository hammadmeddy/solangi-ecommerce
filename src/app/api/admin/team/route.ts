import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api-map";
import { requireRoles } from "@/lib/api-auth";
import { decodeImageDataUrl, saveImageUpload } from "@/lib/uploads";
import { teamInput, toClientTeamMember } from "@/lib/team";
import { refreshHomepage } from "@/lib/home-cache";

export async function GET() {
  const gate = await requireRoles(["admin"]);
  if (gate.error) return gate.error;
  const rows = await prisma.teamMember.findMany({ orderBy: [{ grp: "asc" }, { sortOrder: "asc" }, { createdAt: "asc" }] });
  return jsonOk({ members: rows.map(toClientTeamMember) });
}

export async function POST(req: Request) {
  const gate = await requireRoles(["admin"]);
  if (gate.error) return gate.error;
  const parsed = teamInput.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError(parsed.error.issues[0]?.message ?? "Check the fields", 400);
  const { photo, ...data } = parsed.data;
  try {
    if (photo) decodeImageDataUrl(photo); // reject a bad photo before creating the row
    const member = await prisma.teamMember.create({ data });
    if (photo) {
      const photoUrl = await saveImageUpload("team", member.id, photo);
      const updated = await prisma.teamMember.update({ where: { id: member.id }, data: { photoUrl } });
      refreshHomepage();
      return jsonOk({ member: toClientTeamMember(updated) });
    }
    refreshHomepage();
    return jsonOk({ member: toClientTeamMember(member) });
  } catch (err) {
    return jsonError(err instanceof Error ? err.message : "Couldn't save", 400);
  }
}
