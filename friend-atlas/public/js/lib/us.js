// US states, territories and regions. Shared by the browser app, the server
// (for validation) and the data build script.

export const STATES = [
  { code: 'AL', fips: '01', name: 'Alabama' },
  { code: 'AK', fips: '02', name: 'Alaska' },
  { code: 'AZ', fips: '04', name: 'Arizona' },
  { code: 'AR', fips: '05', name: 'Arkansas' },
  { code: 'CA', fips: '06', name: 'California' },
  { code: 'CO', fips: '08', name: 'Colorado' },
  { code: 'CT', fips: '09', name: 'Connecticut' },
  { code: 'DE', fips: '10', name: 'Delaware' },
  { code: 'DC', fips: '11', name: 'District of Columbia' },
  { code: 'FL', fips: '12', name: 'Florida' },
  { code: 'GA', fips: '13', name: 'Georgia' },
  { code: 'HI', fips: '15', name: 'Hawaii' },
  { code: 'ID', fips: '16', name: 'Idaho' },
  { code: 'IL', fips: '17', name: 'Illinois' },
  { code: 'IN', fips: '18', name: 'Indiana' },
  { code: 'IA', fips: '19', name: 'Iowa' },
  { code: 'KS', fips: '20', name: 'Kansas' },
  { code: 'KY', fips: '21', name: 'Kentucky' },
  { code: 'LA', fips: '22', name: 'Louisiana' },
  { code: 'ME', fips: '23', name: 'Maine' },
  { code: 'MD', fips: '24', name: 'Maryland' },
  { code: 'MA', fips: '25', name: 'Massachusetts' },
  { code: 'MI', fips: '26', name: 'Michigan' },
  { code: 'MN', fips: '27', name: 'Minnesota' },
  { code: 'MS', fips: '28', name: 'Mississippi' },
  { code: 'MO', fips: '29', name: 'Missouri' },
  { code: 'MT', fips: '30', name: 'Montana' },
  { code: 'NE', fips: '31', name: 'Nebraska' },
  { code: 'NV', fips: '32', name: 'Nevada' },
  { code: 'NH', fips: '33', name: 'New Hampshire' },
  { code: 'NJ', fips: '34', name: 'New Jersey' },
  { code: 'NM', fips: '35', name: 'New Mexico' },
  { code: 'NY', fips: '36', name: 'New York' },
  { code: 'NC', fips: '37', name: 'North Carolina' },
  { code: 'ND', fips: '38', name: 'North Dakota' },
  { code: 'OH', fips: '39', name: 'Ohio' },
  { code: 'OK', fips: '40', name: 'Oklahoma' },
  { code: 'OR', fips: '41', name: 'Oregon' },
  { code: 'PA', fips: '42', name: 'Pennsylvania' },
  { code: 'RI', fips: '44', name: 'Rhode Island' },
  { code: 'SC', fips: '45', name: 'South Carolina' },
  { code: 'SD', fips: '46', name: 'South Dakota' },
  { code: 'TN', fips: '47', name: 'Tennessee' },
  { code: 'TX', fips: '48', name: 'Texas' },
  { code: 'UT', fips: '49', name: 'Utah' },
  { code: 'VT', fips: '50', name: 'Vermont' },
  { code: 'VA', fips: '51', name: 'Virginia' },
  { code: 'WA', fips: '53', name: 'Washington' },
  { code: 'WV', fips: '54', name: 'West Virginia' },
  { code: 'WI', fips: '55', name: 'Wisconsin' },
  { code: 'WY', fips: '56', name: 'Wyoming' },
  { code: 'PR', fips: '72', name: 'Puerto Rico' },
];

const byCode = new Map(STATES.map((s) => [s.code, s]));
const byName = new Map(STATES.map((s) => [s.name.toLowerCase(), s]));

export function stateByCode(code) {
  return byCode.get(String(code || '').toUpperCase()) || null;
}

/** Accepts "TX", "tx", "Texas" or "texas". */
export function normalizeStateCode(value) {
  const v = String(value || '').trim();
  if (!v) return '';
  const s = byCode.get(v.toUpperCase()) || byName.get(v.toLowerCase());
  return s ? s.code : '';
}

// US Census Bureau regions and divisions, plus a few common informal regions.
export const REGIONS = [
  { id: 'northeast', name: 'Northeast', kind: 'Census region',
    states: ['CT', 'ME', 'MA', 'NH', 'RI', 'VT', 'NJ', 'NY', 'PA'] },
  { id: 'midwest', name: 'Midwest', kind: 'Census region',
    states: ['IL', 'IN', 'MI', 'OH', 'WI', 'IA', 'KS', 'MN', 'MO', 'NE', 'ND', 'SD'] },
  { id: 'south', name: 'South', kind: 'Census region',
    states: ['DE', 'DC', 'FL', 'GA', 'MD', 'NC', 'SC', 'VA', 'WV', 'AL', 'KY', 'MS', 'TN', 'AR', 'LA', 'OK', 'TX'] },
  { id: 'west', name: 'West', kind: 'Census region',
    states: ['AZ', 'CO', 'ID', 'MT', 'NV', 'NM', 'UT', 'WY', 'AK', 'CA', 'HI', 'OR', 'WA'] },

  { id: 'new-england', name: 'New England', kind: 'Census division',
    states: ['CT', 'ME', 'MA', 'NH', 'RI', 'VT'] },
  { id: 'middle-atlantic', name: 'Middle Atlantic', kind: 'Census division',
    states: ['NJ', 'NY', 'PA'] },
  { id: 'east-north-central', name: 'East North Central', kind: 'Census division',
    states: ['IL', 'IN', 'MI', 'OH', 'WI'] },
  { id: 'west-north-central', name: 'West North Central', kind: 'Census division',
    states: ['IA', 'KS', 'MN', 'MO', 'NE', 'ND', 'SD'] },
  { id: 'south-atlantic', name: 'South Atlantic', kind: 'Census division',
    states: ['DE', 'DC', 'FL', 'GA', 'MD', 'NC', 'SC', 'VA', 'WV'] },
  { id: 'east-south-central', name: 'East South Central', kind: 'Census division',
    states: ['AL', 'KY', 'MS', 'TN'] },
  { id: 'west-south-central', name: 'West South Central', kind: 'Census division',
    states: ['AR', 'LA', 'OK', 'TX'] },
  { id: 'mountain', name: 'Mountain', kind: 'Census division',
    states: ['AZ', 'CO', 'ID', 'MT', 'NV', 'NM', 'UT', 'WY'] },
  { id: 'pacific', name: 'Pacific', kind: 'Census division',
    states: ['AK', 'CA', 'HI', 'OR', 'WA'] },

  { id: 'pacific-northwest', name: 'Pacific Northwest', kind: 'Common region',
    states: ['WA', 'OR', 'ID'] },
  { id: 'southwest', name: 'Southwest', kind: 'Common region',
    states: ['AZ', 'NM', 'NV', 'UT'] },
  { id: 'rocky-mountains', name: 'Rocky Mountains', kind: 'Common region',
    states: ['CO', 'ID', 'MT', 'UT', 'WY'] },
  { id: 'great-lakes', name: 'Great Lakes', kind: 'Common region',
    states: ['IL', 'IN', 'MI', 'MN', 'NY', 'OH', 'PA', 'WI'] },
  { id: 'deep-south', name: 'Deep South', kind: 'Common region',
    states: ['AL', 'GA', 'LA', 'MS', 'SC'] },
];

const regionMap = new Map(REGIONS.map((r) => [r.id, r]));
export function regionById(id) {
  return regionMap.get(id) || null;
}

/** The Census region (one of the four) a state belongs to, or null (e.g. PR). */
export function censusRegionOf(stateCode) {
  return REGIONS.find((r) => r.kind === 'Census region' && r.states.includes(stateCode)) || null;
}
