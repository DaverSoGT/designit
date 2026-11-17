import { expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import {
  employeeBrief,
  generateDemo,
  type DesignSpec,
} from "../../../src/core";
import { WorkforceAnalytics } from "../../../src/studio/families/WorkforceAnalytics";
import { usePeople } from "../../../src/studio/people";

it("renders whole-team chart counts, cohorts and shared exploration controls", async () => {
  const spec = (await generateDemo(employeeBrief, "demo")).specs[0]!;
  function Harness({ spec }: { spec: DesignSpec }) {
    const people = usePeople();
    return <WorkforceAnalytics spec={spec} people={people} />;
  }
  const html = renderToStaticMarkup(<Harness spec={spec} />);
  expect(html).toContain("Team distribution");
  expect(html).toContain("8 Active, 2 On leave, 2 Onboarding");
  expect(html.replace(/<[^>]*>/g, "").replace(/\s+/g, " ")).toContain(
    "2 people joined in 2026",
  );
  expect(html).toContain("scheduled onboarding");
  expect(html).toContain("Clear filters");
  expect(html).toContain("Avery Stone");
  expect(html).toContain("Search employees");
  expect(html.match(/role="status"/g)).toHaveLength(1);
});
