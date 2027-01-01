// What each card offers in each state of the machine, and that nothing keeps spinning there.
const { test, expect } = require("card-tests");
const { STATES, hass, id, states } = require("./machine");

const FAVORITES = ["add", "down", "remove", "up"];
// Enabled controls (data-act, data-fav, data-rec) by view and state.
const VIEWS = [
  ["cremalink-card", "full", {
    ready: ["brew", "drink", "pick", "power", "reset-recipe", "step", "tab", "toggle-maint", "type", "value"],
    standby: ["power", "toggle-maint"],
    offline: ["toggle-maint"],
    unavailable: ["tab"],
  }],
  ["cremalink-card", "control", {
    ready: ["brew", "drink", "pick", "power", "reset-recipe", "step", "tab", "type", "value"],
    standby: ["power"],
    offline: [],
    unavailable: ["tab"],
  }],
  ["cremalink-card", "status", {
    ready: ["power", "toggle-maint"],
    standby: ["power", "toggle-maint"],
    offline: ["toggle-maint"],
    unavailable: [],
  }],
  ["cremalink-card", "row", {
    ready: ["power", "row"],
    standby: ["power", "row"],
    offline: ["row"],
    unavailable: ["row"],
  }],
  ["cremalink-admin-card", undefined, {
    ready: [...FAVORITES, "open", "select", "toggle-custom", "toggle-fav", "toggle-maint", "toggle-settings", "toggle-switch"],
    standby: [...FAVORITES, "toggle-fav", "toggle-maint"],
    offline: [...FAVORITES, "toggle-fav", "toggle-maint"],
    unavailable: [...FAVORITES, "toggle-fav"],
  }],
];

for (const [type, mode, offers] of VIEWS) {
  for (const [name, expected] of Object.entries(offers)) {
    test(`${type} ${mode || ""} ${name}`, async ({ card }) => {
      await card.mount(type, { mode }, hass());
      await card.set(states(STATES[name]));
      const enabled = await card
        .get(":is([data-act], [data-fav], [data-rec]):not([disabled])")
        .evaluateAll((all) => [...new Set(all.map((el) => el.dataset.act || el.dataset.fav || el.dataset.rec))].sort());
      expect(enabled).toEqual([...expected].sort());
      await card.expectRest();
      if (name === "ready") await card.expectFits();
    });
  }
}

test("a drink runs: only stop and power are left, in the row it is stop", async ({ card }) => {
  await card.mount("cremalink-card", { mode: "control" }, hass());
  await card.set(states({ brew_recipe: "on", cremalink_drink_phase: "grinding", cremalink_progress_percent: 30 }));
  await expect(card.get(".status")).toHaveText("grinding");
  await expect(card.get("[data-act='stop']")).toBeEnabled();
  await expect(card.get("[data-act='brew']")).toHaveCount(0);
  await expect(card.get("[data-act='drink']:not([disabled]), [data-act='pick']:not([disabled])")).toHaveCount(0);
});

test("the pot can be picked but not brewed", async ({ card }) => {
  await card.mount("cremalink-card", {}, hass({ recipe: { state: "coffee_pot", attributes: { selected_beverage: 23 } } }));
  await expect(card.get("[data-act='brew']")).toBeDisabled();
  await expect(card.get(".slider")).toHaveCount(0);
});

test("tabs sort the drinks, to go is split into hot and cold", async ({ card }) => {
  const shown = () => card.get(".drink").evaluateAll((all) => all.map((el) => el.dataset.value));
  await card.mount("cremalink-card", {}, hass());
  expect(await shown()).toEqual(["espresso", "coffee", "cappuccino", "coffee_pot"]);
  for (const [tab, drinks] of [
    ["favorites", ["cappuccino", "espresso", "coffee"]],
    ["cold", ["iced_cappuccino"]],
    ["custom", ["Breakfast"]],
    ["togo", ["mug_cappuccino"]],
  ]) {
    await card.get(`[data-act='tab'][data-value='${tab}']`).click();
    expect(await shown(), tab).toEqual(drinks);
  }
  await card.get("[data-act='togo'][data-value='cold']").click();
  expect(await shown()).toEqual(["mug_iced_cappuccino"]);
});

test("options leave out areas, tabs and drinks", async ({ card }) => {
  const hide = ["header", "profile", "sliders", "maintenance"];
  await card.mount("cremalink-card", { hide, tabs: ["hot", "cold"], drinks: ["espresso", "iced_cappuccino"] }, hass());
  await expect(card.get(".head, .slider, [data-act='pick'], .fold")).toHaveCount(0);
  await expect(card.get(".tab")).toHaveCount(2);
  await expect(card.get(".drink")).toHaveCount(1);
});

test("warnings: one line each, faults first, hidden while all is well", async ({ card }) => {
  await card.mount("cremalink-alerts-card", {}, hass());
  await expect(card.get("ha-card")).toBeHidden();
  await card.set(states({ is_watertank_empty: "on", alarm_machine_to_service: "on" }));
  await expect(card.get(".a-line")).toHaveText(["alarm_machine_to_service", "is_watertank_empty"]);
  await card.expectFits();
  await card.get(".a-line").nth(1).click();
  expect(await card.events()).toEqual([{ type: "hass-more-info", detail: { entityId: id("is_watertank_empty") } }]);
  await card.set(states({ is_watertank_empty: "off", alarm_machine_to_service: "off" }));
  await expect(card.get("ha-card")).toBeHidden();
});

test("the milk rinse reminder waits until the drink is done", async ({ card }) => {
  await card.mount("cremalink-alerts-card", {}, hass({ alarm_clean_knob: "on", brew_recipe: "on" }));
  await expect(card.get("ha-card")).toBeHidden();
  await card.set(states({ brew_recipe: "off" }));
  await expect(card.get(".a-line")).toHaveCount(1);
});

test("badge: one warning by name, several as a number", async ({ card }) => {
  await card.mount("cremalink-badge", {}, hass({ is_watertank_empty: "on" }));
  await expect(card.get(".badge")).toHaveText("is_watertank_empty");
  await card.set(states({ alarm_machine_to_service: "on" }));
  await expect(card.get(".badge")).toHaveText("2 warnings");
  await card.expectFits();
  await card.set(states({ is_watertank_empty: "off", alarm_machine_to_service: "off" }));
  await expect(card.get(".badge")).toBeHidden();
});

test("without a machine the card says so", async ({ card }) => {
  await card.mount("cremalink-card", {}, { states: {} });
  await expect(card.get("ha-card")).toContainText("No coffee machine found");
});

test("names from the machine are text, not HTML", async ({ card }) => {
  const name = `<b class="bad">Mine</b>`;
  const attributes = { options: [name], option_beverages: { [name]: 230 }, selected_beverage: 230 };
  await card.mount("cremalink-card", {}, hass({ recipe: { state: name, attributes } }));
  await expect(card.get(".d-name")).toHaveText(name);
  await expect(card.get(".bad")).toHaveCount(0);
});
