// Every control sends exactly the right command.
const { test, expect } = require("card-tests");
const { DEVICE, hass, id, states } = require("./machine");

const press = (selector) => (card) => card.get(selector).click();
const overridden = (state) => ({ state, attributes: { overridden: true } });
const custom = { state: "Breakfast", attributes: { selected_beverage: 230 } };

// [what, changes from the ready machine, what the user does, the one action that follows]
const MAIN = [
  ["power off", {}, press("[data-act='power']"), "switch.turn_off", { entity_id: id("power") }],
  ["power on", { power: "off", cremalink_status_name: "in_standby" }, press("[data-act='power']"), "switch.turn_on", { entity_id: id("power") }],
  ["pick a drink", {}, press("[data-value='coffee']"), "select.select_option", { entity_id: id("recipe"), option: "coffee" }],
  ["pick a profile", {}, press("[data-value='Kim']"), "select.select_option", { entity_id: id("profile"), option: "Kim" }],
  ["brew", {}, press("[data-act='brew']"), "switch.turn_on", { entity_id: id("brew_recipe") }],
  ["stop", { brew_recipe: "on" }, press("[data-act='stop']"), "switch.turn_off", { entity_id: id("brew_recipe") }],
  ["choose an amount", {}, (card) => card.get(`[data-act='value'][data-entity='${id("param_coffee")}']`).selectOption("60"),
    "number.set_value", { entity_id: id("param_coffee"), value: 60 }],
  ["type an amount, kept within the limits", {}, async (card) => {
    await card.get("[data-act='type']").fill("999");
    await card.get("[data-act='type']").press("Enter");
  }, "number.set_value", { entity_id: id("param_water"), value: 450 }],
  ["save a changed drink", { param_coffee: overridden(60) }, press("[data-act='save-changes'][data-brew='0']"),
    "cremalink_ha.save_drink", { device_id: DEVICE, beverage: 1, brew: false, coffee: 60 }],
  ["save and brew", { param_coffee: overridden(60), param_taste: overridden(5) }, press("[data-act='save-changes'][data-brew='1']"),
    "cremalink_ha.save_drink", { device_id: DEVICE, beverage: 1, brew: true, coffee: 60, taste: 5 }],
  ["save a changed recipe of your own", { recipe: custom, param_coffee: overridden(60) }, press("[data-act='save-changes'][data-brew='0']"),
    "cremalink_ha.save_recipe", { device_id: DEVICE, slot: 1, name: "Breakfast", icon: 7, brew: false, coffee: 60 }],
];
const ADMIN = [
  ["toggle a setting", {}, press("[data-act='toggle-switch']"), "switch.turn_off", { entity_id: id("setting_beep") }],
  ["choose a setting", {}, (card) => card.get("[data-act='select']").selectOption("high"),
    "select.select_option", { entity_id: id("setting_temperature"), option: "high" }],
  ["save changed favourites", {}, async (card) => {
    await card.get("[data-fav='up'][data-key='espresso']").click();
    await card.get("[data-fav='remove'][data-key='coffee']").click();
    await card.get("[data-fav='add']").selectOption("Breakfast");
    await card.get("[data-fav='save']").click();
  }, "cremalink_ha.set_favorites", { device_id: DEVICE, favorites: [1, 7, 230] }],
  ["save favourites sorted by dragging", {}, async (card) => {
    const from = await card.get("[data-key='coffee'] [data-grip]").boundingBox();
    const to = await card.get("[data-key='cappuccino'] [data-grip]").boundingBox();
    const { mouse } = card.page;
    await mouse.move(from.x + 5, from.y + 5);
    await mouse.down();
    await mouse.move(to.x + 5, to.y - 5, { steps: 5 });
    await mouse.up();
    await card.get("[data-fav='save']").click();
  }, "cremalink_ha.set_favorites", { device_id: DEVICE, favorites: [2, 7, 1] }],
];
for (const [type, cases] of [["cremalink-card", MAIN], ["cremalink-admin-card", ADMIN]]) {
  for (const [name, changes, act, service, data] of cases) {
    test(name, async ({ card }) => {
      await card.mount(type, {}, hass(changes));
      await act(card);
      expect(await card.calls()).toEqual([{ service, data }]);
    });
  }
}

test("quick steps are sent as one change, within the limits", async ({ card, page }) => {
  await page.clock.install();
  await card.mount("cremalink-card", {}, hass({ param_taste: 4 }));
  const more = card.get(`[data-act='step'][data-dir='1'][data-entity='${id("param_taste")}']`);
  for (let i = 0; i < 3; i++) await more.click();
  await page.clock.runFor(1000);
  expect(await card.calls()).toEqual([{ service: "number.set_value", data: { entity_id: id("param_taste"), value: 5 } }]);
});

test("decimals are shown in the user's language and sent as numbers", async ({ card, page }) => {
  await page.clock.install();
  const milk = { state: 18.3, attributes: { min: 5, max: 30, step: 0.1, param_id: 9, unit_of_measurement: "s" } };
  const water = { state: 10.5, attributes: { min: 0, max: 100, step: 0.1 } };
  const locale = { language: "de", number_format: "language" };
  await card.mount("cremalink-card", {}, { ...hass({ param_milk: milk, param_water: water }), language: "de", locale });
  const amount = card.get(`[data-act='value'][data-entity='${id("param_milk")}']`);
  const field = card.get("[data-act='type']");
  await expect(amount.locator(":checked")).toHaveText("18,3 s");
  await expect(field).toHaveValue("10,5");

  await card.get(`[data-act='step'][data-dir='1'][data-entity='${id("param_milk")}']`).click();
  await page.clock.runFor(1000);
  await expect(amount.locator(":checked")).toHaveText("18,4 s");
  await amount.selectOption("20.5");
  await field.fill("12,7");
  await field.press("Enter");
  expect((await card.calls()).map(({ data }) => data.value)).toEqual([18.4, 20.5, 12.7]);
});

test("reset needs a second tap within five seconds", async ({ card, page }) => {
  await page.clock.install();
  await card.mount("cremalink-card", {}, hass());
  const reset = card.get("[data-act='reset-recipe']");
  const before = await reset.textContent();
  await reset.click();
  await expect(reset).not.toHaveText(before);
  await page.clock.runFor(5000);
  await expect(reset).toHaveText(before);
  await reset.click();
  expect(await card.calls()).toEqual([]);
  await reset.click();
  expect(await card.calls()).toEqual([{ service: "button.press", data: { entity_id: id("reset_recipe") } }]);
});

test("row: tap and hold run their actions, the button only its own", async ({ card, page }) => {
  await page.clock.install();
  const hold_action = { action: "perform-action", perform_action: "light.toggle", target: { entity_id: "light.demo" } };
  await card.mount("cremalink-card", { mode: "row", hold_action }, hass());
  const row = card.get("[data-act='row']");
  await row.click({ position: { x: 60, y: 10 } });
  expect(await card.events()).toEqual([{ type: "hass-more-info", detail: { entityId: id("cremalink_status_name") } }]);

  await row.hover({ position: { x: 60, y: 10 } });
  await page.mouse.down();
  await page.clock.runFor(600);
  await page.mouse.up();
  expect(await card.calls()).toEqual([{ service: "light.toggle", data: { entity_id: "light.demo" } }]);

  await card.get("[data-act='power']").click();
  expect(await card.calls()).toEqual([{ service: "switch.turn_off", data: { entity_id: id("power") } }]);
  expect(await card.events()).toEqual([]);
});

test.describe("recipes of your own", () => {
  const recipe = { name: "Breakfast", icon: 7, coffee: 40, taste: 3, milk: 20, froth: 2, milk_first: true, water: 0 };
  const open = async (card) => {
    await card.mount("cremalink-admin-card", {}, hass());
    await card.answer({ ws: { call_service: { response: recipe } } });
    await card.get("[data-rec='open'][data-slot='1']").click();
  };

  test("save what was changed", async ({ card }) => {
    await open(card);
    await card.get("[data-rec-field='name']").fill("Evening");
    await card.get("[data-rec-field='milkOn']").uncheck();
    await card.get("[data-rec-field='coffee']").fill("50");
    await card.get("[data-rec='save']").click();
    expect(await card.calls()).toEqual([{
      service: "cremalink_ha.save_recipe",
      data: { device_id: DEVICE, slot: 1, name: "Evening", icon: 7, brew: false, coffee: 50, taste: 3, milk: 0, water: 0 },
    }]);
    await expect(card.get(".recform")).toHaveCount(0);
  });

  test("delete needs a second tap", async ({ card }) => {
    await open(card);
    await card.get("[data-rec='delete']").click();
    expect(await card.calls()).toEqual([]);
    await card.get("[data-rec='delete']").click();
    expect(await card.calls()).toEqual([{ service: "cremalink_ha.delete_recipe", data: { device_id: DEVICE, slot: 1 } }]);
  });

  test("a place that cannot be read closes with a message", async ({ card }) => {
    await card.mount("cremalink-admin-card", {}, hass());
    await card.get("[data-rec='open'][data-slot='1']").click();
    await expect(card.get(".msg")).toBeVisible();
    await expect(card.get("[data-rec='open'][data-slot='1']")).toBeEnabled();
    await card.expectRest();
  });
});
