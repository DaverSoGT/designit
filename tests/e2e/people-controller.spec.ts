import { test, expect } from "@playwright/test";

test("shared presentation controller keeps each preview independent and validates mutations", async ({
  page,
}) => {
  await page.goto("/");
  await page.evaluate(async () => {
    // Exercise the public hook and production controls through real browser UI.
    // No test-only application route or direct storage access is introduced.
    const paths = {
      react: "/node_modules/.vite/deps/react.js",
      dom: "/node_modules/.vite/deps/react-dom_client.js",
      people: "/src/studio/people.ts",
      controls: "/src/studio/families/PeopleControls.tsx",
    };
    const [react, dom, { usePeople }, controls] = await Promise.all(
      Object.values(paths).map((path) => import(/* @vite-ignore */ path)),
    );
    // Vite's optimized CommonJS React modules expose their API as default.
    const { createElement: h } = react.default ?? react;
    const { createRoot } = dom.default ?? dom;
    const { PeopleFilters, PeopleResult, PeopleForm, PeopleFeedback } =
      controls;
    const container = document.createElement("div");
    document.body.replaceChildren(container);
    function Harness({ name }: { name: string }) {
      const people = usePeople();
      return h(
        "section",
        { "aria-label": name },
        h("h2", null, name),
        h(PeopleFilters, { people }),
        h(PeopleResult, { people }),
        h(
          "p",
          { "data-testid": "totals" },
          `Total ${people.employees.length}; Active ${people.counts.Active}; On leave ${people.counts["On leave"]}; Onboarding ${people.counts.Onboarding}; Teams ${people.teams.length}; Locations ${people.locationCount}`,
        ),
        h(
          "p",
          { "data-testid": "selected" },
          people.selected?.name ?? "No selection",
        ),
        h(
          "button",
          { onClick: () => people.setSelectedId("person-2") },
          "Inspect Morgan",
        ),
        h(
          "button",
          { onClick: () => people.updateStatus("person-1", "On leave") },
          "Move Avery to On leave",
        ),
        h(
          "button",
          { onClick: () => people.setYear("2024") },
          "Joined in 2024",
        ),
        h("button", { onClick: people.clearFilters }, "Clear filters"),
        h(
          "div",
          { role: "list" },
          people.filtered.map((person: { id: string; name: string }) =>
            h("p", { key: person.id, role: "listitem" }, person.name),
          ),
        ),
        h(PeopleForm, { people }),
        h(PeopleFeedback, { people }),
      );
    }
    createRoot(container).render(
      h(
        "main",
        null,
        h(Harness, { name: "First preview" }),
        h(Harness, { name: "Second preview" }),
      ),
    );
  });
  const first = page.getByRole("region", {
    name: "First preview",
    exact: true,
  });
  const second = page.getByRole("region", {
    name: "Second preview",
    exact: true,
  });
  await expect(first.getByTestId("totals")).toHaveText(
    "Total 12; Active 8; On leave 2; Onboarding 2; Teams 4; Locations 5",
  );
  await first.getByLabel("Search employees").fill("Staff Engineer");
  await expect(first.getByRole("listitem")).toHaveCount(1);
  await expect(first.getByRole("listitem")).toHaveText("Riley Chen");
  await expect(second.getByRole("listitem")).toHaveCount(12);
  await first
    .getByRole("button", { name: "Clear filters", exact: true })
    .click();
  await first
    .getByRole("combobox", { name: "Team", exact: true })
    .selectOption("Engineering");
  await expect(first.getByRole("listitem")).toHaveCount(5);
  await first
    .getByRole("button", { name: "Clear filters", exact: true })
    .click();
  await first.getByRole("button", { name: "Joined in 2024" }).click();
  await expect(first.getByRole("listitem")).toHaveCount(4);
  await first
    .getByRole("button", { name: "Clear filters", exact: true })
    .click();
  await first.getByRole("button", { name: "Inspect Morgan" }).click();
  await expect(first.getByTestId("selected")).toHaveText("Morgan Vale");
  await first.getByRole("button", { name: "Move Avery to On leave" }).click();
  await expect(first.getByTestId("totals")).toHaveText(
    "Total 12; Active 7; On leave 3; Onboarding 2; Teams 4; Locations 5",
  );
  await first.locator("summary").click();
  await first
    .getByRole("button", { name: "Add employee", exact: true })
    .click();
  await expect(first.getByRole("status")).toHaveText(
    "Enter a name, valid email, team, role, location and joined date.",
  );
  await expect(first.getByTestId("totals")).toHaveText(
    "Total 12; Active 7; On leave 3; Onboarding 2; Teams 4; Locations 5",
  );
  await expect(first.getByTestId("selected")).toHaveText("Morgan Vale");
  const name = "<img src=x onerror=alert(1)> Example";
  await first.getByLabel("Name", { exact: true }).fill(name);
  await first.getByLabel("Email", { exact: true }).fill("new@example.test");
  await first.getByLabel("New employee team", { exact: true }).fill("Design");
  await first
    .getByLabel("Role", { exact: true })
    .fill("Accessibility specialist");
  await first.getByLabel("Location", { exact: true }).fill("Remote");
  await first.getByLabel("Joined", { exact: true }).fill("2026-11-16");
  await first
    .getByRole("button", { name: "Add employee", exact: true })
    .click();
  await expect(first.getByRole("status")).toHaveText(
    `${name} added to this demo.`,
  );
  await expect(first.getByRole("listitem")).toHaveCount(13);
  await expect(first.getByTestId("totals")).toHaveText(
    "Total 13; Active 8; On leave 3; Onboarding 2; Teams 4; Locations 5",
  );
  await expect(first.getByTestId("selected")).toHaveText(name);
  await expect(page.locator("img")).toHaveCount(0);
  await expect(second.getByTestId("totals")).toHaveText(
    "Total 12; Active 8; On leave 2; Onboarding 2; Teams 4; Locations 5",
  );
  await expect(second.getByTestId("selected")).toHaveText("Avery Stone");
});
