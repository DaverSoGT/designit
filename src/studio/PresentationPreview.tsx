import type { ComponentType, CSSProperties } from "react";
import type { DesignSpec, Presentation } from "../core";
import { usePeople } from "./people";
import "./families/shared.css";
import type { FamilyProps } from "./families/PeopleControls";
import { OperationalConsole } from "./families/OperationalConsole";
import { EditorialReport } from "./families/EditorialReport";
import { PeopleDirectory } from "./families/PeopleDirectory";
import { StatusBoard } from "./families/StatusBoard";
import { WorkforceAnalytics } from "./families/WorkforceAnalytics";
import { MasterDetail } from "./families/MasterDetail";

const families: Record<Presentation, ComponentType<FamilyProps>> = {
  "operations-console": OperationalConsole,
  "editorial-report": EditorialReport,
  "people-directory": PeopleDirectory,
  "status-board": StatusBoard,
  "workforce-analytics": WorkforceAnalytics,
  "master-detail": MasterDetail,
};

export function PresentationPreview({
  spec,
  presentation,
}: {
  spec: DesignSpec;
  presentation: Presentation;
}) {
  const people = usePeople();
  const Family = families[presentation];
  const font =
    spec.typography.family === "serif"
      ? "Georgia, serif"
      : spec.typography.family === "mono"
        ? "ui-monospace, monospace"
        : "system-ui, sans-serif";
  const style = {
    "--pf-bg": spec.tokens.background,
    "--pf-surface": spec.tokens.surface,
    "--pf-text": spec.tokens.text,
    "--pf-muted": spec.tokens.mutedText,
    "--pf-accent": spec.tokens.accent,
    "--pf-accent-text": spec.tokens.accentText,
    "--pf-border": spec.tokens.border,
    "--pf-font": font,
    "--pf-size": `${spec.typography.bodySize}px`,
    "--pf-control": `${spec.radius.control}px`,
    // Keep the existing shared preview shell's base/focus rules well-defined.
    "--dp-bg": spec.tokens.background,
    "--dp-text": spec.tokens.text,
    "--dp-accent": spec.tokens.accent,
    "--dp-font": font,
    "--dp-size": `${spec.typography.bodySize}px`,
    background: spec.tokens.background,
    color: spec.tokens.text,
    fontFamily: font,
    fontSize: spec.typography.bodySize,
  } as CSSProperties;
  return (
    <div
      className="design-preview people-family"
      data-presentation={presentation}
      data-family={spec.layoutFingerprint.structure}
      data-layout={spec.layoutFingerprint.structure}
      data-density={spec.density}
      data-navigation={spec.navigation.type}
      data-mobile={spec.navigation.mobile}
      data-breakpoint={spec.responsive.breakpoint}
      style={style}
    >
      <Family spec={spec} people={people} />
    </div>
  );
}
