/**
 * The class of business a careful underwriter would give each submission.
 * Used to seed analyses and to score the classifier. The pipeline never sees it.
 */
import type { BusinessClass } from '../../shared/guide';

const SCENARIOS_BY_CLASS: Record<BusinessClass, readonly string[]> = {
  printing: ['delmar-print-works', 'marrow-street-bindery', 'rosewood-label-company'],
  light_manufacturing: ['kestner-lighting-works', 'fairmount-controls', 'loup-river-instruments'],
  metalworking: ['kessler-machine-shop', 'tippecanoe-precision-machining'],
  woodworking: ['tolland-furniture', 'harrow-finch-cabinetry', 'tillbrook-lumber'],
  plastics: ['pemberton-plastics'],
  food_processing: ['ridgeway-foods', 'mesa-roja-tortilla'],
  cold_storage: ['orrin-cold-storage', 'tieton-ridge-cold-storage'],
  warehouse_distribution: [
    'fontenot-hale-supply', 'garrity-paper-packaging', 'loess-hills-restaurant-supply', 'brazos-crossing-distribution', 'starfall-novelty-wholesale',
  ],
  retail: ['pruitt-outdoor-supply', 'maple-main-hardware'],
  office: ['dellwood-engineering', 'alder-quay-consulting'],
  medical_office: ['palouse-valley-veterinary', 'hudson-crest-medical'],
  hospitality: ['benning-hotels', 'white-birch-lodge', 'saltwind-inn-suites'],
  restaurant: ['juniper-rye-restaurants', 'copper-lantern-restaurants'],
  self_storage: ['lakefront-storage-a', 'lakefront-storage-b', 'palmetto-key-storage'],
  automotive: ['hensley-collision-centers', 'calder-truck-parts'],
  other: ['fernhollow-day-school'],
};

/** Class of business by scenario id. */
export const SCENARIO_CLASSES: Readonly<Record<string, BusinessClass>> = Object.fromEntries(
  Object.entries(SCENARIOS_BY_CLASS).flatMap(([businessClass, ids]) => ids.map((id) => [id, businessClass as BusinessClass])),
);
