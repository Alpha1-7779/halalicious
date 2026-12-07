import type {
  CatalogCategory,
  CatalogProduct,
  IsoDate,
  LocationDetail,
  LocationSummary,
  PickupDay,
  PickupSlot,
  SiteResponse,
} from "@halalicious/contracts";
import {
  getCatalog,
  getLocation,
  getLocationSlots,
  getPickupDays,
  getSiteInfo,
  getSpecials,
  listLocations,
} from "@halalicious/core";

/** The core services the routes call. Injected so route tests can use fakes. */
export interface ApiServices {
  listLocations(): Promise<LocationSummary[]>;
  getLocation(id: string): Promise<LocationDetail>;
  getPickupDays(id: string): Promise<PickupDay[]>;
  getLocationSlots(id: string, date: IsoDate): Promise<PickupSlot[]>;
  getCatalog(locationId: string): Promise<CatalogCategory[]>;
  getSpecials(locationId: string): Promise<CatalogProduct[]>;
  getSiteInfo(): Promise<SiteResponse>;
}

export const coreServices: ApiServices = {
  listLocations: () => listLocations(),
  getLocation: (id) => getLocation(id),
  getPickupDays: (id) => getPickupDays(id),
  getLocationSlots: (id, date) => getLocationSlots(id, date),
  getCatalog: (locationId) => getCatalog(locationId),
  getSpecials: (locationId) => getSpecials(locationId),
  // Contact numbers come from BUSINESS_PHONE / BUSINESS_WHATSAPP in the api's environment.
  getSiteInfo: () => getSiteInfo({ env: process.env }),
};
