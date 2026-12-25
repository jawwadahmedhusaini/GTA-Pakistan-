export type WorshipCategory =
  | 'mosque'
  | 'church'
  | 'synagogue'
  | 'hindu_temple'
  | 'buddhist_temple'
  | 'gurdwara'
  | 'fire_temple'
  | 'place_of_worship';

export type WorshipClassificationSource =
  | 'religion_tag'
  | 'building_tag'
  | 'denomination_tag'
  | 'amenity_fallback'
  | 'none';

export interface WorshipClassificationResult {
  isPlaceOfWorship: boolean;
  category: WorshipCategory | null;
  religion: string | null;
  source: WorshipClassificationSource;
  hasConflictingTags: boolean;
}

interface ReligionCategoryMapping {
  religion: string;
  category: WorshipCategory;
}

const EXPLICIT_RELIGION_MAP: ReadonlyMap<string, ReligionCategoryMapping> = new Map([
  ['muslim', { religion: 'muslim', category: 'mosque' }],
  ['islam', { religion: 'muslim', category: 'mosque' }],
  ['islamic', { religion: 'muslim', category: 'mosque' }],
  ['christian', { religion: 'christian', category: 'church' }],
  ['christianity', { religion: 'christian', category: 'church' }],
  ['jewish', { religion: 'jewish', category: 'synagogue' }],
  ['judaism', { religion: 'jewish', category: 'synagogue' }],
  ['hindu', { religion: 'hindu', category: 'hindu_temple' }],
  ['hinduism', { religion: 'hindu', category: 'hindu_temple' }],
  ['buddhist', { religion: 'buddhist', category: 'buddhist_temple' }],
  ['buddhism', { religion: 'buddhist', category: 'buddhist_temple' }],
  ['sikh', { religion: 'sikh', category: 'gurdwara' }],
  ['sikhism', { religion: 'sikh', category: 'gurdwara' }],
  ['zoroastrian', { religion: 'zoroastrian', category: 'fire_temple' }],
  ['zoroastrianism', { religion: 'zoroastrian', category: 'fire_temple' }],
  ['parsi', { religion: 'zoroastrian', category: 'fire_temple' }],
  // Other explicitly recognized faiths map to generic place_of_worship (never defaulted to mosque)
  ['jain', { religion: 'jain', category: 'place_of_worship' }],
  ['jainism', { religion: 'jain', category: 'place_of_worship' }],
  ['bahai', { religion: 'bahai', category: 'place_of_worship' }],
  ["baha'i", { religion: 'bahai', category: 'place_of_worship' }],
  ['shinto', { religion: 'shinto', category: 'place_of_worship' }],
  ['taoist', { religion: 'taoist', category: 'place_of_worship' }],
  ['daoist', { religion: 'taoist', category: 'place_of_worship' }],
  ['confucian', { religion: 'confucian', category: 'place_of_worship' }],
  ['unitarian', { religion: 'unitarian', category: 'place_of_worship' }],
  ['animist', { religion: 'animist', category: 'place_of_worship' }],
  ['pagan', { religion: 'pagan', category: 'place_of_worship' }],
  ['rastafarian', { religion: 'rastafarian', category: 'place_of_worship' }],
  ['spiritualist', { religion: 'spiritualist', category: 'place_of_worship' }],
  ['caodaism', { religion: 'caodaism', category: 'place_of_worship' }],
  ['tenrikyo', { religion: 'tenrikyo', category: 'place_of_worship' }],
]);

const NEUTRAL_RELIGION_PLACEHOLDERS = new Set<string>([
  '',
  'none',
  'unknown',
  'other',
  'unspecified',
  'multifaith',
  'interfaith',
  'various',
  'nondenominational',
]);

const DENOMINATION_TO_RELIGION_MAP: ReadonlyMap<string, ReligionCategoryMapping> = new Map([
  // Christian denominations
  ['catholic', { religion: 'christian', category: 'church' }],
  ['roman_catholic', { religion: 'christian', category: 'church' }],
  ['protestant', { religion: 'christian', category: 'church' }],
  ['anglican', { religion: 'christian', category: 'church' }],
  ['episcopal', { religion: 'christian', category: 'church' }],
  ['methodist', { religion: 'christian', category: 'church' }],
  ['presbyterian', { religion: 'christian', category: 'church' }],
  ['baptist', { religion: 'christian', category: 'church' }],
  ['lutheran', { religion: 'christian', category: 'church' }],
  ['reformed', { religion: 'christian', category: 'church' }],
  ['evangelical', { religion: 'christian', category: 'church' }],
  ['pentecostal', { religion: 'christian', category: 'church' }],
  ['orthodox', { religion: 'christian', category: 'church' }],
  ['eastern_orthodox', { religion: 'christian', category: 'church' }],
  ['greek_orthodox', { religion: 'christian', category: 'church' }],
  ['russian_orthodox', { religion: 'christian', category: 'church' }],
  ['coptic', { religion: 'christian', category: 'church' }],
  ['adventist', { religion: 'christian', category: 'church' }],
  ['seventh_day_adventist', { religion: 'christian', category: 'church' }],
  ['salvation_army', { religion: 'christian', category: 'church' }],
  ['quaker', { religion: 'christian', category: 'church' }],
  ['mennonite', { religion: 'christian', category: 'church' }],
  ['christian', { religion: 'christian', category: 'church' }],
  // Muslim denominations
  ['sunni', { religion: 'muslim', category: 'mosque' }],
  ['shia', { religion: 'muslim', category: 'mosque' }],
  ['shiite', { religion: 'muslim', category: 'mosque' }],
  ['ismaili', { religion: 'muslim', category: 'mosque' }],
  ['bohra', { religion: 'muslim', category: 'mosque' }],
  ['dawoodi_bohra', { religion: 'muslim', category: 'mosque' }],
  ['ahmadiyya', { religion: 'muslim', category: 'mosque' }],
  ['hanafi', { religion: 'muslim', category: 'mosque' }],
  ['shafii', { religion: 'muslim', category: 'mosque' }],
  ['maliki', { religion: 'muslim', category: 'mosque' }],
  ['hanbali', { religion: 'muslim', category: 'mosque' }],
  ['deobandi', { religion: 'muslim', category: 'mosque' }],
  ['barelvi', { religion: 'muslim', category: 'mosque' }],
  ['salafi', { religion: 'muslim', category: 'mosque' }],
  ['ibadi', { religion: 'muslim', category: 'mosque' }],
  ['muslim', { religion: 'muslim', category: 'mosque' }],
  // Jewish denominations
  ['ashkenazi', { religion: 'jewish', category: 'synagogue' }],
  ['sephardi', { religion: 'jewish', category: 'synagogue' }],
  ['hasidic', { religion: 'jewish', category: 'synagogue' }],
  ['orthodox_judaism', { religion: 'jewish', category: 'synagogue' }],
  ['conservative_judaism', { religion: 'jewish', category: 'synagogue' }],
  ['reform_judaism', { religion: 'jewish', category: 'synagogue' }],
  ['karaite', { religion: 'jewish', category: 'synagogue' }],
  ['jewish', { religion: 'jewish', category: 'synagogue' }],
  // Hindu denominations
  ['vaishnavism', { religion: 'hindu', category: 'hindu_temple' }],
  ['shaivism', { religion: 'hindu', category: 'hindu_temple' }],
  ['shaktism', { religion: 'hindu', category: 'hindu_temple' }],
  ['smartism', { religion: 'hindu', category: 'hindu_temple' }],
  ['iskcon', { religion: 'hindu', category: 'hindu_temple' }],
  ['arya_samaj', { religion: 'hindu', category: 'hindu_temple' }],
  ['swaminarayan', { religion: 'hindu', category: 'hindu_temple' }],
  ['hindu', { religion: 'hindu', category: 'hindu_temple' }],
  // Buddhist denominations
  ['theravada', { religion: 'buddhist', category: 'buddhist_temple' }],
  ['mahayana', { religion: 'buddhist', category: 'buddhist_temple' }],
  ['vajrayana', { religion: 'buddhist', category: 'buddhist_temple' }],
  ['tibetan', { religion: 'buddhist', category: 'buddhist_temple' }],
  ['zen', { religion: 'buddhist', category: 'buddhist_temple' }],
  ['nichiren', { religion: 'buddhist', category: 'buddhist_temple' }],
  ['pure_land', { religion: 'buddhist', category: 'buddhist_temple' }],
  ['buddhist', { religion: 'buddhist', category: 'buddhist_temple' }],
  // Sikh denominations
  ['khalsa', { religion: 'sikh', category: 'gurdwara' }],
  ['nanakpanthi', { religion: 'sikh', category: 'gurdwara' }],
  ['namdhari', { religion: 'sikh', category: 'gurdwara' }],
  ['sikh', { religion: 'sikh', category: 'gurdwara' }],
]);

const BUILDING_TO_WORSHIP_MAP: ReadonlyMap<
  string,
  { religion: string | null; category: WorshipCategory }
> = new Map([
  ['mosque', { religion: 'muslim', category: 'mosque' }],
  ['church', { religion: 'christian', category: 'church' }],
  ['cathedral', { religion: 'christian', category: 'church' }],
  ['chapel', { religion: 'christian', category: 'church' }],
  ['synagogue', { religion: 'jewish', category: 'synagogue' }],
  ['hindu_temple', { religion: 'hindu', category: 'hindu_temple' }],
  ['mandir', { religion: 'hindu', category: 'hindu_temple' }],
  ['buddhist_temple', { religion: 'buddhist', category: 'buddhist_temple' }],
  ['gurdwara', { religion: 'sikh', category: 'gurdwara' }],
  ['fire_temple', { religion: 'zoroastrian', category: 'fire_temple' }],
  // Generic structural worship tags do not presuppose a specific faith without `religion`
  ['temple', { religion: null, category: 'place_of_worship' }],
  ['shrine', { religion: null, category: 'place_of_worship' }],
  ['religious', { religion: null, category: 'place_of_worship' }],
]);

function normalizeTagKey(value: string | undefined): string {
  return (value ?? '').trim().toLowerCase().replace(/[\s-]+/g, '_');
}

export function isWorshipBuildingCategory(category: string): boolean {
  return (
    category === 'mosque' ||
    category === 'church' ||
    category === 'synagogue' ||
    category === 'hindu_temple' ||
    category === 'buddhist_temple' ||
    category === 'gurdwara' ||
    category === 'fire_temple' ||
    category === 'place_of_worship'
  );
}

/**
 * Authoritative religion-aware OSM worship classifier shared across map processing
 * (`classifyBuildingCategory`) and 3D urban building morphology (`classifyKarachiBuilding`).
 *
 * Deterministic tag precedence (explicit metadata first, zero name-guessing):
 *   1. Explicit `religion` tag when recognized (wins over conflicting `building` or `denomination` tags;
 *      unrecognized non-placeholder `religion` values resolve to `'place_of_worship'`, never `'mosque'`).
 *   2. Dedicated architectural `building` worship tag (`mosque`, `church`, `cathedral`, `chapel`,
 *      `synagogue`, `hindu_temple`, `buddhist_temple`, `gurdwara`, `fire_temple`) when `religion` is absent
 *      or a neutral placeholder (`unknown`, `other`, `unspecified`). Generic `building=temple`/`shrine`
 *      does not invent a religion on its own.
 *   3. Supporting `denomination` tag (used only when `religion` and faith-specific `building` do not
 *      already establish or contradict it).
 *   4. Generic fallback (`'place_of_worship'`) for `amenity=place_of_worship` or `building=temple`/`shrine`
 *      without an established religion — never silently defaults to `'mosque'`.
 */
export function classifyWorshipTags(
  tags: Record<string, string>,
): WorshipClassificationResult {
  const amenity = normalizeTagKey(tags.amenity);
  const bTag = normalizeTagKey(tags.building);
  const rawReligion = normalizeTagKey(tags.religion);
  const rawDenom = normalizeTagKey(tags.denomination);

  const buildingWorship = BUILDING_TO_WORSHIP_MAP.get(bTag);
  const denomMapping = DENOMINATION_TO_RELIGION_MAP.get(rawDenom);

  // Non-worship institutional/commercial buildings (e.g. amenity=school + religion=christian)
  // stay classified as their primary functional type unless explicitly marked place_of_worship
  // or built with a dedicated religious structure tag.
  const isGenericBuildingTag = bTag === '' || bTag === 'yes';
  const hasWorshipContext =
    amenity === 'place_of_worship' ||
    Boolean(buildingWorship) ||
    ((amenity === '' || amenity === 'place_of_worship') &&
      isGenericBuildingTag &&
      rawReligion !== '');

  if (!hasWorshipContext) {
    return {
      isPlaceOfWorship: false,
      category: null,
      religion: null,
      source: 'none',
      hasConflictingTags: false,
    };
  }

  const explicitReligion = EXPLICIT_RELIGION_MAP.get(rawReligion);
  const hasUnrecognizedExplicitReligion =
    rawReligion !== '' &&
    !NEUTRAL_RELIGION_PLACEHOLDERS.has(rawReligion) &&
    !explicitReligion;

  if (explicitReligion) {
    const buildingConflicts =
      Boolean(buildingWorship?.religion) &&
      buildingWorship!.religion !== explicitReligion.religion;
    const denomConflicts =
      Boolean(denomMapping) && denomMapping!.religion !== explicitReligion.religion;
    return {
      isPlaceOfWorship: true,
      category: explicitReligion.category,
      religion: explicitReligion.religion,
      source: 'religion_tag',
      hasConflictingTags: buildingConflicts || denomConflicts,
    };
  }

  if (hasUnrecognizedExplicitReligion) {
    const hasSpecificBuildingOrDenom =
      Boolean(buildingWorship?.religion) || Boolean(denomMapping);
    return {
      isPlaceOfWorship: true,
      category: 'place_of_worship',
      religion: null,
      source: 'amenity_fallback',
      hasConflictingTags: hasSpecificBuildingOrDenom,
    };
  }

  if (buildingWorship?.religion) {
    const denomConflicts =
      Boolean(denomMapping) && denomMapping!.religion !== buildingWorship.religion;
    return {
      isPlaceOfWorship: true,
      category: buildingWorship.category,
      religion: buildingWorship.religion,
      source: 'building_tag',
      hasConflictingTags: denomConflicts,
    };
  }

  if (denomMapping) {
    return {
      isPlaceOfWorship: true,
      category: denomMapping.category,
      religion: denomMapping.religion,
      source: 'denomination_tag',
      hasConflictingTags: false,
    };
  }

  return {
    isPlaceOfWorship: true,
    category: 'place_of_worship',
    religion: null,
    source: 'amenity_fallback',
    hasConflictingTags: false,
  };
}

/**
 * Authoritative building category classifier mapping raw OSM tags to project building categories.
 */
export function classifyBuildingCategory(tags: Record<string, string>): string {
  const b = (tags.building ?? '').trim().toLowerCase();
  const amenity = (tags.amenity ?? '').trim().toLowerCase();

  const worship = classifyWorshipTags(tags);
  if (worship.isPlaceOfWorship && worship.category) {
    return worship.category;
  }

  if (amenity === 'school' || amenity === 'college' || b === 'school') {
    return 'school';
  }
  if (b === 'apartments') return 'modern_apartment';
  if (b === 'residential' || b === 'house' || b === 'terrace') return 'residential_house';
  if (b === 'commercial' || b === 'retail' || b === 'shop') return 'commercial';
  if (b === 'office') return 'office';
  if (b === 'warehouse' || b === 'industrial') return 'warehouse';
  if (b === 'public' || b === 'civic' || b === 'hospital' || b === 'government') {
    return 'public_building';
  }
  if (tags.shop) return 'shop';
  if (tags.historic) return 'historic_masonry';
  return b && b !== 'yes' ? b : 'unspecified_building';
}
