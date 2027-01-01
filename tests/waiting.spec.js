// A pressed control waits for the machine and always comes to an end.
const { test, expect } = require("card-tests");
const { hass, states } = require("./machine");

const CONTROLS = [
  ["cremalink-card", "power", "[data-act='power']", { power: "off" }],
  ["cremalink-card", "brew", "[data-act='brew']", { brew_recipe: "on" }],
  ["cremalink-card", "drink", "[data-value='coffee']", { recipe: "coffee" }],
  ["cremalink-card", "profile", "[data-value='Kim']", { profile: "Kim" }],
  ["cremalink-admin-card", "setting", "[data-act='toggle-switch']", { setting_beep: "off" }],
];
for (const [type, name, selector, done] of CONTROLS) {
  test(`${name}: spins until the machine reports it`, async ({ card }) => {
    await card.mount(type, {}, hass());
    await card.get(selector).click();
    await expect(card.get(selector)).toBeDisabled();
    await expect(card.get(".spin")).toHaveCount(1);
    await card.set(states(done));
    await card.expectRest();
  });

  test(`${name}: free again after an error or without an answer`, async ({ card, page }) => {
    await page.clock.install();
    await card.mount(type, {}, hass());
    await card.answer({ error: "Not now" });
    await card.get(selector).click();
    await expect(card.get(".msg")).toHaveText("Not now");
    await expect(card.get(selector)).toBeEnabled();
    await card.expectRest();
    await page.clock.runFor(8000);
    await expect(card.get(".msg")).toHaveCount(0);

    await card.answer({});
    await card.get(selector).click();
    await expect(card.get(selector)).toBeDisabled();
    await page.clock.runFor(30000);
    await expect(card.get(selector)).toBeEnabled();
    await card.expectRest();
  });
}

test("a setting that fails shows the old value again", async ({ card }) => {
  await card.mount("cremalink-admin-card", {}, hass());
  await card.answer({ error: "Not now" });
  await card.get("[data-act='select']").selectOption("high");
  await expect(card.get(".msg")).toHaveText("Not now");
  await expect(card.get("[data-act='select']")).toHaveValue("medium");
  await card.expectRest();
});

test("saving and resetting end with an error", async ({ card }) => {
  await card.mount("cremalink-card", {}, hass({ param_coffee: { state: 60, attributes: { overridden: true } } }));
  await card.answer({ error: "Not now" });
  for (const selector of ["[data-act='save-changes'][data-brew='0']", "[data-act='reset-recipe']"]) {
    await card.get(selector).click();
    if (selector.includes("reset")) await card.get(selector).click();
    await expect(card.get(".msg")).toHaveText("Not now");
    await expect(card.get(selector)).toBeEnabled();
    await card.expectRest();
  }
});
