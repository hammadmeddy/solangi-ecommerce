import { jsonError, jsonOk } from "@/lib/api-map";
import { requireApprovedSeller } from "@/lib/api-auth";
import { readFilter, sellerReport } from "@/lib/seller-report";

export async function GET(req: Request) {
  const gate = await requireApprovedSeller();
  if (gate.error) return gate.error;
  const filter = readFilter(new URL(req.url));
  if (!filter) return jsonError("Choose dates up to 5 years apart, first day first", 400);
  const { orders: _orders, ...report } = await sellerReport(gate.session.sub, filter);
  return jsonOk({ report });
}
