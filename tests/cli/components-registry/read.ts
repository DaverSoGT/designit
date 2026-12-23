import { findPatterns } from "../../../src/cli/components-registry/patterns";
import { compare, extensionOf } from "../../../src/cli/detect/common";
import type { RegisteredPattern } from "../../../src/core/component-registry";

type Found = { patterns: RegisteredPattern[] };

/** `kind signature path:line[,path:line]` per group, the whole of what a group says. */
export const groups = ({ patterns }: Found) =>
  patterns.map(
    (group) =>
      `${group.kind} ${group.signature} ${group.occurrences.map((at) => `${at.path}:${at.line}`).join(",")}`,
  );
export const signatures = ({ patterns }: Found) =>
  patterns.map((group) => `${group.kind} ${group.signature}`).sort();

/** The patterns of the given files (path -> text), in path order. */
export const read = (files: Record<string, string>) =>
  findPatterns(
    Object.keys(files)
      .sort(compare)
      .map((rel) => {
        const segments = rel.split("/");
        const name = segments[segments.length - 1]!;
        const ext = extensionOf(name);
        const file = { rel, read: rel, name, ext, segments };
        return { file, text: files[rel]! };
      }),
  );
