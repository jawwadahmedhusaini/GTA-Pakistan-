export interface HeroBuildingSpec {
  osmId: string;
  label: string;
  category: string;
}

export interface HeroLandUseSpec {
  osmId: string;
  label: string;
}

export const HERO_BUILDING_SPECS: readonly HeroBuildingSpec[] = [
  { osmId: 'relation/9463320', label: 'Empress Market', category: 'heritage_market' },
  { osmId: 'way/737451254', label: 'Jahangir Park Reading Pavilion', category: 'heritage_pavilion' },
  { osmId: 'way/354298947', label: 'Rainbow Centre', category: 'modern_landmark' },
  { osmId: 'way/724176557', label: 'Gadhially Building', category: 'heritage_commercial' },
  { osmId: 'relation/12343444', label: 'Empress View', category: 'heritage_commercial' },
  { osmId: 'way/757521078', label: 'Noor Bhoy & Sons Building', category: 'heritage_commercial' },
  { osmId: 'way/693168855', label: 'Heerjibhoy J. Behrana Parsi Fire Temple', category: 'religious_heritage' },
  { osmId: 'relation/10452456', label: 'KDA Building', category: 'heritage_civic' },
  { osmId: 'way/681523986', label: "St. Patrick's Cathedral", category: 'religious_heritage' },
  { osmId: 'way/681523988', label: 'Monument to Christ the King', category: 'heritage_monument' },
  { osmId: 'way/782313857', label: "Saint Andrew's Church", category: 'religious_heritage' },
  { osmId: 'way/58734564', label: 'Sindh High Court', category: 'heritage_civic' },
  { osmId: 'way/105972903', label: 'Sindh Assembly', category: 'heritage_civic' },
  { osmId: 'way/526498276', label: 'State Life Building', category: 'heritage_commercial' },
];

export const HERO_LANDMARK_BUILDING_IDS = new Set<string>(
  HERO_BUILDING_SPECS.map((spec) => spec.osmId),
);

export const HERO_LANDUSE_SPECS: readonly HeroLandUseSpec[] = [
  { osmId: 'way/313212947', label: 'Jahangir Park (Mackenzie Pavilion Ground)' },
  { osmId: 'way/681523985', label: 'Empress Market Grounds' },
  { osmId: 'way/681523987', label: "St. Patrick's Cathedral Compound" },
  { osmId: 'way/909203137', label: "Saint Andrew's Church Compound" },
];

export const HERO_LANDMARK_LANDUSE_IDS = new Set<string>(
  HERO_LANDUSE_SPECS.map((spec) => spec.osmId),
);
