import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { employeeBrief, generateDemo } from "../../../src/core";
import { EditorialReport } from "../../../src/studio/families/EditorialReport";
import { usePeople } from "../../../src/studio/people";

describe("editorial report", () => {
  it("renders record-derived narrative and numbered roster with shared controls", async () => {
    const spec = (await generateDemo(employeeBrief, "demo")).specs[0]!;
    function Preview() {
      const people = usePeople();
      return <EditorialReport spec={spec} people={people} />;
    }
    const html = renderToStaticMarkup(<Preview />);
    expect(html).toContain('class="editorial-big">12</div>');
    expect(html).toContain("colleagues across 5 locations");
    expect(html).toContain('class="editorial-index">01</span>');
    expect(html).toContain("Avery Stone");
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
