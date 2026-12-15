// What a home can have and the upkeep each thing needs. Picking a home type
// and its features turns these templates into your own recurring tasks.
// Intervals are common rules of thumb; the manual for your own equipment wins,
// and every task can be changed after it is added. No DOM here (unit-tested).

export const HOME_TYPES = {
  house: { label: 'House', emoji: '🏡', blurb: 'Detached, with a yard and roof to look after' },
  townhouse: { label: 'Townhouse', emoji: '🏘️', blurb: 'Shared walls, your own roof and small yard' },
  condo: { label: 'Condo or apartment', emoji: '🏢', blurb: 'The building handles the outside' },
  mobile: { label: 'Mobile or manufactured', emoji: '🏠', blurb: 'Includes skirting, roof seams and tie-downs' },
};

export const GROUPS = {
  heating: { label: 'Heating and cooling', emoji: '🌡️' },
  water: { label: 'Water and plumbing', emoji: '🚰' },
  kitchen: { label: 'Kitchen and laundry', emoji: '🍽️' },
  outside: { label: 'Outside', emoji: '🌳' },
  safety: { label: 'Safety', emoji: '🛡️' },
  general: { label: 'Around the house', emoji: '🧰' },
  custom: { label: 'Your own tasks', emoji: '📝' },
};

const ALL = ['house', 'townhouse', 'condo', 'mobile'];
const OWN_OUTSIDE = ['house', 'townhouse', 'mobile'];

/**
 * Things a home can have. `homes`: the home types it is ticked for at the
 * start (anything can be ticked for any home).
 */
export const FEATURES = [
  { key: 'forced-air', group: 'heating', emoji: '🔥', label: 'Furnace (forced air)', homes: ['house', 'townhouse'] },
  { key: 'central-ac', group: 'heating', emoji: '❄️', label: 'Central air conditioning', homes: ['house', 'townhouse'] },
  { key: 'heat-pump', group: 'heating', emoji: '♨️', label: 'Heat pump or mini-split', homes: [] },
  { key: 'boiler', group: 'heating', emoji: '🫖', label: 'Boiler and radiators', homes: [] },
  { key: 'window-ac', group: 'heating', emoji: '🪟', label: 'Window or portable AC', homes: ['condo'] },
  { key: 'fireplace', group: 'heating', emoji: '🪵', label: 'Fireplace or wood stove', homes: [] },
  { key: 'humidifier', group: 'heating', emoji: '💨', label: 'Whole-home humidifier', homes: [] },
  { key: 'dehumidifier', group: 'heating', emoji: '💧', label: 'Dehumidifier', homes: [] },
  { key: 'ceiling-fans', group: 'heating', emoji: '🌀', label: 'Ceiling fans', homes: ['house', 'townhouse', 'condo'] },

  { key: 'tank-heater', group: 'water', emoji: '🛢️', label: 'Water heater with a tank', homes: ['house', 'townhouse', 'mobile'] },
  { key: 'tankless-heater', group: 'water', emoji: '⚡', label: 'Tankless water heater', homes: [] },
  { key: 'softener', group: 'water', emoji: '🧂', label: 'Water softener', homes: [] },
  { key: 'water-filter', group: 'water', emoji: '🫗', label: 'Whole-house or under-sink filter', homes: [] },
  { key: 'sump-pump', group: 'water', emoji: '🪣', label: 'Sump pump', homes: [] },
  { key: 'septic', group: 'water', emoji: '🚽', label: 'Septic system', homes: [] },
  { key: 'well', group: 'water', emoji: '🪨', label: 'Private well', homes: [] },

  { key: 'fridge', group: 'kitchen', emoji: '🧊', label: 'Refrigerator', homes: ALL },
  { key: 'fridge-filter', group: 'kitchen', emoji: '🚿', label: 'Fridge water or ice dispenser', homes: [] },
  { key: 'dishwasher', group: 'kitchen', emoji: '🍽️', label: 'Dishwasher', homes: ALL },
  { key: 'range-hood', group: 'kitchen', emoji: '🍳', label: 'Range hood', homes: ALL },
  { key: 'disposal', group: 'kitchen', emoji: '🌀', label: 'Garbage disposal', homes: [] },
  { key: 'washer', group: 'kitchen', emoji: '🧺', label: 'Washing machine', homes: ALL },
  { key: 'dryer', group: 'kitchen', emoji: '👕', label: 'Clothes dryer', homes: ALL },

  { key: 'gutters', group: 'outside', emoji: '🍂', label: 'Gutters', homes: ['house', 'townhouse'] },
  { key: 'roof', group: 'outside', emoji: '🏚️', label: 'Roof and attic', homes: OWN_OUTSIDE },
  { key: 'outdoor-taps', group: 'outside', emoji: '🚰', label: 'Outdoor taps (hose bibs)', homes: OWN_OUTSIDE },
  { key: 'lawn', group: 'outside', emoji: '🌱', label: 'Lawn and mower', homes: ['house'] },
  { key: 'sprinklers', group: 'outside', emoji: '💦', label: 'Sprinkler system', homes: [] },
  { key: 'deck', group: 'outside', emoji: '🪜', label: 'Deck or patio', homes: [] },
  { key: 'garage-door', group: 'outside', emoji: '🚗', label: 'Garage door opener', homes: ['house'] },
  { key: 'pool', group: 'outside', emoji: '🏊', label: 'Pool or hot tub', homes: [] },
  { key: 'generator', group: 'outside', emoji: '🔌', label: 'Backup generator', homes: [] },
  { key: 'skirting', group: 'outside', emoji: '🧱', label: 'Skirting, tie-downs and roof seams', homes: ['mobile'] },

  { key: 'smoke-alarms', group: 'safety', emoji: '🚨', label: 'Smoke alarms', homes: ALL },
  { key: 'co-alarms', group: 'safety', emoji: '☁️', label: 'Carbon monoxide alarms', homes: ['house', 'townhouse', 'mobile'] },
  { key: 'extinguisher', group: 'safety', emoji: '🧯', label: 'Fire extinguisher', homes: ALL },
  { key: 'gfci', group: 'safety', emoji: '🔌', label: 'GFCI outlets (with test buttons)', homes: ALL },

  { key: 'basics', group: 'general', emoji: '🧰', label: 'Plumbing, drains and seals', homes: ALL },
];

export const featureOf = key => FEATURES.find(f => f.key === key) || null;

/** The features ticked at the start for a home type. */
export const defaultFeatures = type => FEATURES.filter(f => f.homes.includes(type)).map(f => f.key);

/**
 * Task templates. every + unit ('week' | 'month' | 'year'); month: the month
 * it's best done in (1–12), for the first date; season: months it runs in,
 * for weekly or monthly tasks; cold: only for homes with freezing winters;
 * pro: usually a job for a professional; minutes: a rough time to do it.
 */
export const TEMPLATES = [
  // Heating and cooling
  { id: 'hvac-filter', feature: 'forced-air', title: 'Replace the HVAC air filter', every: 3, unit: 'month', minutes: 10, tip: 'Note the size printed on the old filter’s edge. Change it monthly if you have pets or allergies.' },
  { id: 'furnace-service', feature: 'forced-air', title: 'Furnace tune-up', every: 1, unit: 'year', month: 9, minutes: 60, pro: true, tip: 'Book it before the first cold snap, when technicians get busy.' },
  { id: 'vents', feature: 'forced-air', title: 'Vacuum vents and returns', every: 1, unit: 'year', month: 3, minutes: 30, tip: 'Pull the grilles off and vacuum a little way into the ducts. Make sure furniture isn’t blocking any.' },
  { id: 'ac-service', feature: 'central-ac', title: 'Air conditioner tune-up', every: 1, unit: 'year', month: 4, minutes: 60, pro: true, tip: 'Before summer: the technician checks refrigerant, cleans coils and tests the drain line.' },
  { id: 'ac-condenser', feature: 'central-ac', title: 'Clear around the outdoor AC unit', every: 1, unit: 'year', month: 5, minutes: 20, tip: 'Keep two feet clear. Turn the power off, then hose the fins gently from the inside out.' },
  { id: 'ac-drain', feature: 'central-ac', title: 'Flush the AC condensate drain', every: 1, unit: 'year', month: 6, minutes: 15, tip: 'Pour a cup of vinegar into the drain line access to stop algae blocking it.' },
  { id: 'hp-filter', feature: 'heat-pump', title: 'Clean the heat pump filters', every: 1, unit: 'month', minutes: 10, tip: 'Mini-split filters slide out of the indoor unit. Rinse, let them dry, slide them back.' },
  { id: 'hp-service', feature: 'heat-pump', title: 'Heat pump service', every: 1, unit: 'year', month: 9, minutes: 60, pro: true, tip: 'A yearly check of refrigerant, coils and defrost keeps it efficient through winter.' },
  { id: 'hp-outdoor', feature: 'heat-pump', title: 'Clear around the outdoor heat pump', every: 6, unit: 'month', month: 4, minutes: 15, tip: 'Remove leaves, snow and ice. Keep shrubs trimmed back.' },
  { id: 'boiler-service', feature: 'boiler', title: 'Boiler service', every: 1, unit: 'year', month: 9, minutes: 60, pro: true, tip: 'A yearly service checks the burner, pressure and safety valves.' },
  { id: 'bleed-radiators', feature: 'boiler', title: 'Bleed the radiators', every: 1, unit: 'year', month: 10, minutes: 30, tip: 'Cold spots at the top mean trapped air. Open each bleed valve with a towel ready until water drips.' },
  { id: 'window-ac-filter', feature: 'window-ac', title: 'Clean the window AC filter', every: 1, unit: 'month', season: [5, 6, 7, 8, 9], minutes: 10, tip: 'Rinse it under the tap and let it dry fully before putting it back.' },
  { id: 'window-ac-store', feature: 'window-ac', title: 'Clean and store the window AC', every: 1, unit: 'year', month: 10, minutes: 45, tip: 'Or cover it outside so cold air and water stay out.' },
  { id: 'chimney', feature: 'fireplace', title: 'Chimney sweep and inspection', every: 1, unit: 'year', month: 8, minutes: 90, pro: true, tip: 'Creosote build-up causes chimney fires. Book it well before you light the first fire.' },
  { id: 'humidifier-pad', feature: 'humidifier', title: 'Replace the humidifier pad', every: 1, unit: 'year', month: 10, minutes: 20, tip: 'Swap it at the start of the heating season and turn the water supply on.' },
  { id: 'dehumidifier-clean', feature: 'dehumidifier', title: 'Clean the dehumidifier filter and bucket', every: 1, unit: 'month', minutes: 10, tip: 'Wash the bucket with mild soap so mould doesn’t grow.' },
  { id: 'fan-direction', feature: 'ceiling-fans', title: 'Dust ceiling fans and flip their direction', every: 6, unit: 'month', month: 4, minutes: 20, tip: 'Counter-clockwise in summer for a breeze, clockwise on low in winter to push warm air down.' },

  // Water and plumbing
  { id: 'heater-flush', feature: 'tank-heater', title: 'Flush the water heater', every: 1, unit: 'year', month: 5, minutes: 60, tip: 'Turn off the power or gas, attach a hose to the drain valve and run it until the water is clear.' },
  { id: 'heater-tp', feature: 'tank-heater', title: 'Test the water heater relief valve', every: 1, unit: 'year', month: 5, minutes: 10, tip: 'Lift the lever briefly: hot water should rush out and stop when you let go. Call a plumber if it drips after.' },
  { id: 'heater-anode', feature: 'tank-heater', title: 'Check the water heater anode rod', every: 3, unit: 'year', month: 5, minutes: 45, pro: true, tip: 'The rod corrodes so the tank doesn’t. Replace it once it’s worn to the wire.' },
  { id: 'tankless-descale', feature: 'tankless-heater', title: 'Descale the tankless water heater', every: 1, unit: 'year', month: 5, minutes: 75, tip: 'Circulate vinegar through the service valves with a small pump, then clean the inlet screen.' },
  { id: 'softener-salt', feature: 'softener', title: 'Top up the water softener salt', every: 1, unit: 'month', minutes: 10, tip: 'Keep the tank at least a quarter full, and break up any crust on top.' },
  { id: 'softener-clean', feature: 'softener', title: 'Clean the softener brine tank', every: 1, unit: 'year', month: 3, minutes: 45, tip: 'Scoop out old salt and sludge, rinse, and refill.' },
  { id: 'filter-cartridge', feature: 'water-filter', title: 'Replace the water filter cartridge', every: 6, unit: 'month', minutes: 15, tip: 'Sooner if the water pressure drops or the taste changes.' },
  { id: 'sump-test', feature: 'sump-pump', title: 'Test the sump pump', every: 3, unit: 'month', month: 3, minutes: 10, tip: 'Pour a bucket of water into the pit: the pump should start, empty it and stop.' },
  { id: 'septic-pump', feature: 'septic', title: 'Have the septic tank pumped', every: 3, unit: 'year', month: 5, minutes: 60, pro: true, tip: 'Every 3 to 5 years for most homes. Ask them to inspect the baffles while they’re there.' },
  { id: 'well-test', feature: 'well', title: 'Test the well water', every: 1, unit: 'year', month: 4, minutes: 20, tip: 'Test for bacteria, nitrates and anything common in your area. Your county health office can help.' },
  { id: 'leak-check', feature: 'basics', title: 'Check under sinks and around toilets for leaks', every: 3, unit: 'month', minutes: 15, tip: 'Look for drips, damp wood and stains. A dye tablet in the toilet tank finds silent leaks.' },
  { id: 'aerators', feature: 'basics', title: 'Clean tap aerators and the shower head', every: 6, unit: 'month', minutes: 20, tip: 'Soak them in vinegar overnight to dissolve the scale.' },
  { id: 'shutoff', feature: 'basics', title: 'Turn the main water shut-off valve', every: 1, unit: 'year', month: 10, minutes: 10, tip: 'Close and reopen it so it won’t seize when you need it in a hurry.' },
  { id: 'caulk', feature: 'basics', title: 'Check caulk around tubs, showers and sinks', every: 1, unit: 'year', month: 2, minutes: 20, tip: 'Cut out and redo any that’s cracked, peeling or mouldy.' },
  { id: 'drains', feature: 'basics', title: 'Clear slow drains', every: 3, unit: 'month', minutes: 15, tip: 'Pull hair from the stoppers. Baking soda and hot water beats harsh drain cleaners.' },

  // Kitchen and laundry
  { id: 'fridge-coils', feature: 'fridge', title: 'Vacuum the fridge coils', every: 1, unit: 'year', month: 1, minutes: 20, tip: 'They’re behind the bottom grille or on the back. Dusty coils make the fridge work harder.' },
  { id: 'fridge-seal', feature: 'fridge', title: 'Clean the fridge door seals', every: 6, unit: 'month', minutes: 10, tip: 'Wipe with warm soapy water. A dollar bill should feel snug when you close the door on it.' },
  { id: 'fridge-water-filter', feature: 'fridge-filter', title: 'Replace the fridge water filter', every: 6, unit: 'month', minutes: 10, tip: 'Run a few glasses through after fitting a new one to flush it.' },
  { id: 'dishwasher-filter', feature: 'dishwasher', title: 'Clean the dishwasher filter', every: 1, unit: 'month', minutes: 10, tip: 'It twists out of the floor of the tub. Rinse it and scrub with a soft brush.' },
  { id: 'hood-filter', feature: 'range-hood', title: 'Degrease the range hood filter', every: 3, unit: 'month', minutes: 20, tip: 'Soak it in very hot water with dish soap and baking soda, or run it through the dishwasher.' },
  { id: 'disposal-clean', feature: 'disposal', title: 'Clean the garbage disposal', every: 1, unit: 'month', minutes: 5, tip: 'Grind ice cubes and a little salt, then citrus peel to freshen it.' },
  { id: 'washer-clean', feature: 'washer', title: 'Run a washing machine cleaning cycle', every: 1, unit: 'month', minutes: 10, tip: 'Wipe the door seal too, and leave the door open between loads to dry.' },
  { id: 'washer-hoses', feature: 'washer', title: 'Check the washing machine hoses', every: 1, unit: 'year', month: 7, minutes: 10, tip: 'Look for bulges and cracks. Braided steel hoses are worth the upgrade.' },
  { id: 'dryer-vent', feature: 'dryer', title: 'Clean the dryer vent duct', every: 1, unit: 'year', month: 9, minutes: 45, tip: 'Lint in the duct is a fire risk. Clean from the dryer to the outside flap with a vent brush.' },

  // Outside
  { id: 'gutters-clean', feature: 'gutters', title: 'Clean the gutters and downspouts', every: 6, unit: 'month', month: 5, minutes: 120, tip: 'Spring and late fall, after the leaves drop. Check downspouts drain away from the foundation.' },
  { id: 'roof-check', feature: 'roof', title: 'Look over the roof and attic', every: 1, unit: 'year', month: 4, minutes: 30, tip: 'From the ground with binoculars: missing shingles, lifted flashing. In the attic: daylight, damp or droppings.' },
  { id: 'exterior-seal', feature: 'roof', title: 'Check window and door seals outside', every: 1, unit: 'year', month: 9, minutes: 45, tip: 'Re-caulk gaps and replace worn weatherstripping before winter.' },
  { id: 'taps-off', feature: 'outdoor-taps', title: 'Shut off and drain outdoor taps', every: 1, unit: 'year', month: 10, cold: true, minutes: 20, tip: 'Disconnect hoses, close the inside shut-off and open the outside tap to drain it.' },
  { id: 'taps-on', feature: 'outdoor-taps', title: 'Turn outdoor taps back on', every: 1, unit: 'year', month: 4, cold: true, minutes: 15, tip: 'Check for leaks inside the wall the first time you run them.' },
  { id: 'mower-service', feature: 'lawn', title: 'Mower tune-up', every: 1, unit: 'year', month: 3, minutes: 60, tip: 'Sharpen the blade, change the oil and spark plug, and clean the air filter.' },
  { id: 'lawn-feed', feature: 'lawn', title: 'Feed and overseed the lawn', every: 1, unit: 'year', month: 9, minutes: 90, tip: 'Early fall suits most cool-season grass. Check what works for your region.' },
  { id: 'sprinkler-start', feature: 'sprinklers', title: 'Start up the sprinkler system', every: 1, unit: 'year', month: 4, minutes: 45, tip: 'Open the water slowly, run each zone and fix heads that spray the path.' },
  { id: 'sprinkler-winter', feature: 'sprinklers', title: 'Winterize the sprinkler system', every: 1, unit: 'year', month: 10, cold: true, minutes: 60, pro: true, tip: 'Blow the lines out before the first hard freeze.' },
  { id: 'deck-clean', feature: 'deck', title: 'Clean the deck or patio', every: 1, unit: 'year', month: 5, minutes: 120, tip: 'Sweep between boards, scrub, and check for loose boards and rails.' },
  { id: 'deck-seal', feature: 'deck', title: 'Reseal the deck', every: 2, unit: 'year', month: 6, minutes: 240, tip: 'If water soaks in instead of beading up, it’s time. Pick a dry weekend.' },
  { id: 'garage-lube', feature: 'garage-door', title: 'Lubricate and test the garage door', every: 6, unit: 'month', month: 4, minutes: 20, tip: 'Oil the rollers, hinges and springs. Lay a board under the door: it should reverse when it touches.' },
  { id: 'pool-water', feature: 'pool', title: 'Test the pool or hot tub water', every: 1, unit: 'week', season: [5, 6, 7, 8, 9], minutes: 15, tip: 'Check chlorine and pH, and empty the skimmer basket.' },
  { id: 'pool-open', feature: 'pool', title: 'Open the pool for summer', every: 1, unit: 'year', month: 5, minutes: 240, tip: 'Remove the cover, reconnect the pump and filter, and shock the water.' },
  { id: 'pool-close', feature: 'pool', title: 'Close the pool for winter', every: 1, unit: 'year', month: 9, minutes: 240, tip: 'Balance the water, lower the level, blow out the lines and cover it.' },
  { id: 'generator-run', feature: 'generator', title: 'Run the backup generator', every: 1, unit: 'month', minutes: 20, tip: 'Run it under some load for about 20 minutes. Check oil and fuel.' },
  { id: 'generator-service', feature: 'generator', title: 'Generator service', every: 1, unit: 'year', month: 10, minutes: 60, pro: true, tip: 'Oil, filters and spark plug before storm season.' },
  { id: 'skirting-check', feature: 'skirting', title: 'Check the skirting and tie-downs', every: 1, unit: 'year', month: 9, minutes: 45, tip: 'Look for gaps where animals get in, and make sure the straps are tight and not rusted.' },
  { id: 'roof-seams', feature: 'skirting', title: 'Reseal the roof seams', every: 1, unit: 'year', month: 5, minutes: 120, tip: 'Metal and rubber roofs need their seams and vents resealed to stay watertight.' },

  // Safety
  { id: 'smoke-test', feature: 'smoke-alarms', title: 'Test the smoke alarms', every: 1, unit: 'month', minutes: 5, tip: 'Press and hold the test button on each one until it sounds.' },
  { id: 'smoke-batteries', feature: 'smoke-alarms', title: 'Replace the smoke alarm batteries', every: 1, unit: 'year', month: 11, minutes: 20, tip: 'Unless they have sealed 10-year batteries. Check the date on the back: replace alarms over 10 years old.' },
  { id: 'co-test', feature: 'co-alarms', title: 'Test the carbon monoxide alarms', every: 1, unit: 'month', minutes: 5, tip: 'Press the test button. CO alarms wear out after 5 to 10 years: check the date on the back.' },
  { id: 'co-batteries', feature: 'co-alarms', title: 'Replace the CO alarm batteries', every: 1, unit: 'year', month: 11, minutes: 10, tip: 'Do it the same day as the smoke alarms.' },
  { id: 'extinguisher-check', feature: 'extinguisher', title: 'Check the fire extinguisher', every: 1, unit: 'month', minutes: 5, tip: 'The gauge needle should be in the green, the pin and seal in place, and nothing blocking it.' },
  { id: 'gfci-test', feature: 'gfci', title: 'Test the GFCI outlets', every: 3, unit: 'month', minutes: 10, tip: 'Press TEST (the power should cut), then RESET. Replace any that don’t trip.' },
];

export const templateOf = id => TEMPLATES.find(t => t.id === id) || null;

/** The templates that apply to a home (its features, and the cold-winter tasks only when it has them). */
export function templatesFor(home) {
  const on = new Set(home?.features || []);
  return TEMPLATES.filter(t => on.has(t.feature) && (!t.cold || home.coldWinters !== false));
}
