// A made-up coffee machine, awake and ready, as cremalink-ha describes it.
const DEVICE = "demo-machine";
const DOMAIN = {
  recipe: "select", profile: "select", setting_temperature: "select",
  power: "switch", brew_recipe: "switch", setting_beep: "switch",
  reset_recipe: "button",
  param_coffee: "number", param_water: "number", param_milk: "number", param_taste: "number",
  alarm_clean_knob: "binary_sensor", alarm_machine_to_service: "binary_sensor", is_watertank_empty: "binary_sensor",
};
// Entity id by translation key
const id = (key) => `${DOMAIN[key] || "sensor"}.demo_${key}`;
// { power: "on" } -> { "switch.demo_power": "on" }
const states = (changes) => Object.fromEntries(Object.entries(changes).map(([key, value]) => [id(key), value]));

const DRINKS = {
  espresso: 1, coffee: 2, cappuccino: 7, coffee_pot: 23, iced_cappuccino: 52,
  mug_cappuccino: 81, mug_iced_cappuccino: 102, Breakfast: 230,
};
const number = (state, param_id, min, max, step, unit_of_measurement) => ({
  state,
  attributes: { min, max, step, param_id, unit_of_measurement, overridden: false },
});

const READY = {
  cremalink_status_name: "ready",
  cremalink_drink_phase: "unknown",
  cremalink_progress_percent: 0,
  cremalink_recipe_kind: "my_recipe",
  cremalink_last_report: "2026-01-01T08:00:00+00:00",
  power: "on",
  brew_recipe: "off",
  reset_recipe: "unknown",
  profile: { state: "Robin", attributes: { options: ["Robin", "Kim", "Explorer 3"] } },
  recipe: {
    state: "espresso",
    attributes: {
      options: Object.keys(DRINKS), option_beverages: DRINKS, selected_beverage: 1, favorite_beverages: [7, 1, 2],
      option_icons: { Breakfast: 7 }, savable_params: [1, 2, 15], values_source: "machine",
    },
  },
  param_coffee: number(40, 1, 20, 80, 5, "ml"),
  param_water: number(200, 15, 50, 450, 1, "ml"), // too many values for a drop-down: a typed field
  param_taste: number(3, 2, 1, 5, 1),
  setting_beep: "on",
  setting_temperature: { state: "medium", attributes: { options: ["low", "medium", "high"] } },
  stat_grounds_container_percentage: 40,
  stat_descale_remaining: 60,
  stat_total_beverages: 123,
  alarm_clean_knob: "off",
  alarm_machine_to_service: "off",
  is_watertank_empty: "off",
};

// What an entity keeps while it is unavailable: the attributes of the integration go.
const gone = (key) => {
  const own = Object.keys(READY[key].attributes || {}).filter((a) => !["options", "min", "max", "step"].includes(a));
  return { state: "unavailable", attributes: Object.fromEntries(own.map((a) => [a, undefined])) };
};
const allGone = (...keys) => Object.fromEntries(keys.map((key) => [key, gone(key)]));

// The machine's other states, as changes from READY.
const COMMANDS = ["recipe", "profile", "brew_recipe", "reset_recipe", "param_coffee", "param_water", "param_taste", "setting_beep", "setting_temperature"];
const STATES = {
  ready: {},
  standby: { ...allGone(...COMMANDS), cremalink_status_name: "in_standby", power: "off" },
  offline: { ...allGone(...COMMANDS, "power"), cremalink_status_name: "offline" },
  unavailable: allGone(...Object.keys(READY)),
};
// A drink was picked and its values are on their way, then they are there.
const pick = (drink, kind) => ({
  loading: {
    ...allGone("param_coffee", "param_water", "param_taste", "reset_recipe"),
    cremalink_recipe_kind: "unknown",
    recipe: { state: drink, attributes: { selected_beverage: DRINKS[drink] } },
  },
  loaded: {
    param_coffee: READY.param_coffee, param_water: READY.param_water, param_taste: READY.param_taste,
    reset_recipe: "unknown", cremalink_recipe_kind: kind,
  },
});

const service = { fields: { brew: {} } };
const hass = (changes = {}) => {
  const all = { ...READY, ...changes };
  return {
    states: states(
      Object.fromEntries(
        Object.entries(all).map(([key, value]) => {
          const full = value !== null && typeof value === "object" ? value : { state: value };
          return [key, { ...full, attributes: { friendly_name: `Demo ${key}`, ...READY[key]?.attributes, ...full.attributes } }];
        })
      )
    ),
    entities: Object.fromEntries(
      Object.keys(all).map((key) => [id(key), { platform: "cremalink_ha", device_id: DEVICE, translation_key: key }])
    ),
    devices: { [DEVICE]: { name: "Demo" } },
    services: { cremalink_ha: { save_drink: service, save_recipe: service, delete_recipe: {}, set_favorites: {} } },
  };
};

module.exports = { DEVICE, STATES, hass, id, pick, states };
