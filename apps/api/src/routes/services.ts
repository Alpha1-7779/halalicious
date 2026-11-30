import type {
  CatalogCategory,
  CatalogProduct,
  IsoDate,
  LocationDetail,
  LocationSummary,
  PickupSlot,
} from "@halalicious/contracts";
import { getCatalog, getLocation, getLocationSlots, getSpecials, listLocations } from "@halalicious/core";

/** The core services the routes call. Injected so route tests can use fakes. */
export interface ApiServices {
  listLocations(): Promise<LocationSummary[]>;
  getLocation(id: string): Promise<LocationDetail>;
  getLocationSlots(id: string, date: IsoDate): Promise<PickupSlot[]>;
  getCatalog(locationId: string): Promise<CatalogCategory[]>;
  getSpecials(locationId: string): Promise<CatalogProduct[]>;
}

export const coreServices: ApiServices = {
  listLocations: () => listLocations(),
  getLocation: (id) => getLocation(id),
  getLocationSlots: (id, date) => getLocationSlots(id, date),
  getCatalog: (locationId) => getCatalog(locationId),
  getSpecials: (locationId) => getSpecials(locationId),
};
