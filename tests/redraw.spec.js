// The card stays calm while the states change.
const { test, expect } = require("card-tests");
const { hass, id, pick, states } = require("./machine");

for (const kind of ["my_recipe", "standard"]) {
  test(`picking a drink does not move the page (${kind})`, async ({ card }) => {
    const { loading, loaded } = pick("coffee", kind);
    await card.mount("cremalink-card", {}, hass({ cremalink_recipe_kind: kind }));
    await card.expectStill("[data-act='brew']", states(loading), states(loaded));
    await card.expectRest();
  });
}

test("a running drink updates the elements instead of building them anew", async ({ card }) => {
  await card.mount("cremalink-card", {}, hass());
  await card.expectKept(".head *, .drinks *", states({ brew_recipe: "on", cremalink_progress_percent: 10 }));
  await card.expectKept(".bar, .brew *", states({ cremalink_progress_percent: 20, cremalink_drink_phase: "grinding" }));
});

for (const type of ["cremalink-card", "cremalink-alerts-card", "cremalink-badge", "cremalink-admin-card"]) {
  test(`${type}: other devices do not matter`, async ({ card }) => {
    await card.mount(type, { show_ok: true }, hass());
    await card.expectUntouched({ "light.other": "on" });
  });
}

test("a picture that does not load is replaced once", async ({ card }) => {
  await card.mount("cremalink-card", { images: { drinks: "/none/{drink}.png", tabs: "/none/{tab}.png" } }, hass());
  await expect(card.get("img")).toHaveCount(0);
  await card.expectKept(".drinks *, .tab *", states({ cremalink_progress_percent: 5 }));
  await expect(card.get("img")).toHaveCount(0);
});

test("typing goes on while the states change", async ({ card }) => {
  await card.mount("cremalink-card", {}, hass());
  const field = card.get("[data-act='type']");
  await field.fill("30");
  await card.set(states({ cremalink_drink_phase: "grinding" }));
  await expect(field).toHaveValue("30");
  await field.press("Enter");
  await expect(card.get(".status")).toHaveText("grinding");
});

test("an amount from the drop-down shows at once", async ({ card }) => {
  await card.mount("cremalink-card", {}, hass());
  const amount = card.get(`[data-act='value'][data-entity='${id("param_coffee")}']`);
  await amount.focus();
  await amount.selectOption("60");
  await card.set(states({ param_coffee: { state: 60, attributes: { overridden: true } } }));
  await expect(card.get("[data-act='save-changes']")).toHaveCount(2);
});
