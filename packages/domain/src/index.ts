// Web-only domain logic: input validation schemas and database queries.
export * from "./schemas/user";
export * from "./queries/users";
export * from "./schemas/study-request";
export * from "./queries/study-requests";
export * from "./schemas/itinerary";
export * from "./queries/itineraries";

export {
  SavePreferences,
  getPreferences,
  savePreferences,
  DEFAULT_PREFERENCES,
  TRANSIT_MODES,
  NOISE_LEVELS,
  DIETARY_TAGS,
} from "./preferences";
export type { SavePreferencesInput, PreferencesView } from "./preferences";

export {
  CreateVenue,
  ListVenuesQuery,
  listVenues,
  getVenue,
  createVenue,
  VENUE_TYPES,
  SEATING_TYPES,
} from "./venues";
export type { CreateVenueInput, ListVenuesFilters, VenueView } from "./venues";

export { DiscoverVenuesQuery } from "./schemas/venue-discovery";
export type { DiscoverVenuesFilters } from "./schemas/venue-discovery";

export { GenerateItineraryInput } from "./schemas/generate-itinerary";
export type { GenerateItineraryInput as GenerateItineraryInputType, PlannedPlaceInput } from "./schemas/generate-itinerary";
export { generateItinerary } from "./planning";
