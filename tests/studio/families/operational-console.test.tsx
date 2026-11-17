import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { employeeBrief, generateDemo } from "../../../src/core";
import { OperationalConsole } from "../../../src/studio/families/OperationalConsole";
import { usePeople } from "../../../src/studio/people";

describe("operational console", () => {
  it("renders the controlled roster, selected record and shared controls", async () => {
    const spec = (await generateDemo(employeeBrief, "demo")).specs[0]!;
    function Preview() {
      const people = usePeople();
      return <OperationalConsole spec={spec} people={people} />;
    }
    const html = renderToStaticMarkup(<Preview />);
    expect(html).toContain('class="pf-console"');
    expect(html).toContain('aria-pressed="true"');
    expect(html).toContain("Selected: <strong>Avery Stone</strong>");
    expect(html).toContain("avery@example.test");
    for (const label of [
      "Search employees",
      "Team",
      "Status",
      "Add employee",
      "12 of 12 people",
    ])
      expect(html).toContain(label);
    expect(html.match(/role="status"/g)).toHaveLength(1);
  });
});
