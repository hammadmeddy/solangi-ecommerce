import { revalidatePath } from "next/cache";

/** The homepage is prerendered; call after anything it shows changes (reviews, team, hero images). */
export function refreshHomepage() {
  try {
    revalidatePath("/[locale]", "page");
  } catch {
    // Outside a request (scripts/tests) there is nothing to refresh.
  }
}
