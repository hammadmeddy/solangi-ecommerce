import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api-map";
import { requireRoles } from "@/lib/api-auth";
import { deleteManagedUpload, saveImageUpload } from "@/lib/uploads";
import { teamInput, toClientTeamMember } from "@/lib/team";
import { refreshHomepage } from "@/lib/home-cache";

type Ctx = { params: Promise<{ id: string }> };

export async function PUT(req: Request, { params }: Ctx) {
  const gate = await requireRoles(["admin"]);
  if (gate.error) return gate.error;
  const { id } = await params;
  const existing = await prisma.teamMember.findUnique({ where: { id } });
  if (!existing) return jsonError("Not found", 404);
  const parsed = teamInput.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError(parsed.error.issues[0]?.message ?? "Check the fields", 400);
  const { photo, ...data } = parsed.data;
  try {
    let photoUrl = existing.photoUrl;
    if (photo === null) photoUrl = null;
    else if (photo) photoUrl = await saveImageUpload("team", id, photo);
    if (photoUrl !== existing.photoUrl) await deleteManagedUpload(existing.photoUrl);
    const member = await prisma.teamMember.update({ where: { id }, data: { ...data, photoUrl } });
    refreshHomepage();
    return jsonOk({ member: toClientTeamMember(member) });
  } catch (err) {
    return jsonError(err instanceof Error ? err.message : "Couldn't save", 400);
  }
}

export async function DELETE(_req: Request, { params }: Ctx) {
  const gate = await requireRoles(["admin"]);
  if (gate.error) return gate.error;
  const { id } = await params;
  const existing = await prisma.teamMember.findUnique({ where: { id } });
  if (!existing) return jsonError("Not found", 404);
  await prisma.teamMember.delete({ where: { id } });
  await deleteManagedUpload(existing.photoUrl);
  refreshHomepage();
  return jsonOk({ ok: true });
}
