import type { ListingDetails } from "@/lib/listing-schema";

/** Empty details for a new listing. Kept apart from the zod schema so the form doesn't ship it. */
export function detailsDefaults(): ListingDetails {
  return {
    subcategory: "", brand: "", manufacturer: "", modelNumber: "", origin: "", weight: "", dimensions: "",
    videoUrl: "", specs: [], deliveryDays: "", deliveryAreas: "", pickup: false,
    pricing: "fixed", duration: "", hours: "", booking: "", terms: "",
  };
}
