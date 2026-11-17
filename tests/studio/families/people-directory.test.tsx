import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { employeeBrief, generateDemo } from "../../../src/core";
import { PeopleDirectory } from "../../../src/studio/families/PeopleDirectory";
import { usePeople } from "../../../src/studio/people";

describe("people directory", () => {
  it("groups people into profile grids with real details and shared controls", async () => {
    const spec = (await generateDemo(employeeBrief, "demo")).specs[0]!;
    function Preview() {
      const people = usePeople();
      return <PeopleDirectory spec={spec} people={people} />;
    }
    const html = renderToStaticMarkup(<Preview />);
    expect(html).toContain('class="directory-grid"');
    expect(html).toContain("<h3>Engineering</h3>");
    expect(html).toContain("<h4>Avery Stone</h4>");
    expect(html).toContain("People Operations Lead");
    expect(html).toContain('href="mailto:avery@example.test"');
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
