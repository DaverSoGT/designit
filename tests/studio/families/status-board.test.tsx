import { expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import {
  employeeBrief,
  generateDemo,
  type DesignSpec,
} from "../../../src/core";
import { StatusBoard } from "../../../src/studio/families/StatusBoard";
import { usePeople } from "../../../src/studio/people";

it("renders real status lanes, destination actions and shared controls", async () => {
  const spec = (await generateDemo(employeeBrief, "demo")).specs[0]!;
  function Harness({ spec }: { spec: DesignSpec }) {
    const people = usePeople();
    return <StatusBoard spec={spec} people={people} />;
  }
  const html = renderToStaticMarkup(<Harness spec={spec} />);
  expect(html).toContain("Employee-state board");
  expect(html).toContain("8 shown");
  expect(html).toContain("2 shown");
  expect(html).toContain("Move Avery Stone to On leave");
  expect(html).toContain("Search employees");
  expect(html).toContain("New employee status");
  expect(html.match(/role="status"/g)).toHaveLength(1);
});
