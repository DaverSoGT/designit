import { expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import {
  employeeBrief,
  generateDemo,
  type DesignSpec,
} from "../../../src/core";
import { MasterDetail } from "../../../src/studio/families/MasterDetail";
import { usePeople } from "../../../src/studio/people";

it("renders a selectable roster and a real selected-person inspector", async () => {
  const spec = (await generateDemo(employeeBrief, "demo")).specs[0]!;
  function Harness({ spec }: { spec: DesignSpec }) {
    const people = usePeople();
    return <MasterDetail spec={spec} people={people} />;
  }
  const html = renderToStaticMarkup(<Harness spec={spec} />);
  expect(html).toContain("People records");
  expect(html).toContain('aria-pressed="true"');
  expect(html).toContain("Update Avery Stone&#x27;s status");
  expect(html).toContain("avery@example.test");
  expect(html).toContain("← All records");
  expect(html).toContain("Search employees");
  expect(html).toContain("New employee status");
  expect(html.match(/role="status"/g)).toHaveLength(1);
});
