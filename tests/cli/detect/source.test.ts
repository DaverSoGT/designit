import { describe, expect, it } from "vitest";
import { viewSource } from "../../../src/cli/detect/source";

describe("viewSource", () => {
  it("keeps the length and the newlines of the text", () => {
    const text = `// a\n/* b\nc */\nconst s = "x";\nconst t = \`y\nz\`;\n`;
    const { code } = viewSource(text);
    expect(code).toHaveLength(text.length);
    expect(code.split("\n")).toHaveLength(text.split("\n").length);
  });

  it("blanks comments, strings, template literals and regular expressions, keeping real code", () => {
    const { code } = viewSource(
      [
        `// <Route path="/a" />`,
        `/* Tab.Navigator */`,
        `const a = "Tab.Navigator";`,
        `const b = 'createDrawerNavigator';`,
        "const c = `<Route /> ${x ? `Tab.Navigator` : 'q'} end`;",
        `const d = /Tab\\.Navigator["']/g;`,
        `const real = <Route path="/r" />;`,
        `const el = <div>x</div>;`,
      ].join("\n"),
    );
    expect(code).not.toContain("Tab.Navigator");
    expect(code).not.toContain("createDrawerNavigator");
    expect(code).not.toContain('path="/a"');
    expect(code).toContain("<Route path=");
    expect(code).toContain("</div>");
  });

  it("collects module specifiers from import, require and dynamic import, only in code", () => {
    const { imports } = viewSource(
      [
        `import a from "alpha";`,
        `import { b } from 'beta';`,
        `import "gamma";`,
        `import type { T } from "delta";`,
        `const e = require("epsilon");`,
        `const z = await import('zeta');`,
        `import {`,
        `  m,`,
        `} from "multiline";`,
        `import 'package:flutter/material.dart';`,
        `// import c from "commented";`,
        `const s = 'import d from "quoted"';`,
        'const t = `import q from "templated"`;',
        `const plain = "just a string";`,
      ].join("\n"),
    );
    expect(imports).toEqual([
      "alpha",
      "beta",
      "gamma",
      "delta",
      "epsilon",
      "zeta",
      "multiline",
      "package:flutter/material.dart",
    ]);
  });

  it("lets a stray apostrophe spoil only its own line", () => {
    const { code, imports } = viewSource(
      [
        `import x from "lib";`,
        `const a = <p>Don't</p>;`,
        `const b = <Route path="/ok" />;`,
      ].join("\n"),
    );
    expect(imports).toEqual(["lib"]);
    expect(code).toContain("<Route path=");
  });

  it("indexes by UTF-16 code units, so an emoji does not shift what follows", () => {
    const text =
      'const s = "😀😀";\nimport x from "lib";\nconst r = <Route path="/a" />;';
    const { code, imports } = viewSource(text);
    expect(code).toHaveLength(text.length);
    expect(imports).toEqual(["lib"]);
    expect(code.indexOf("<Route")).toBe(text.indexOf("<Route"));
  });
});
