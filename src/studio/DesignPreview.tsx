import {
  useId,
  useState,
  type CSSProperties,
  type FormEvent,
  type ReactNode,
} from "react";
import { employeeData, type DesignSpec } from "../core";
import { PresentationPreview } from "./PresentationPreview";

type Employee = {
  id: string;
  name: string;
  email: string;
  team: string;
  status: string;
};
type Region = DesignSpec["hierarchy"][number];

export function DesignPreview({ spec }: { spec: DesignSpec }) {
  if (spec.presentation)
    return <PresentationPreview spec={spec} presentation={spec.presentation} />;
  return <LegacyDesignPreview spec={spec} />;
}

function LegacyDesignPreview({ spec }: { spec: DesignSpec }) {
  const id = useId();
  const [employees, setEmployees] = useState<Employee[]>(() =>
    employeeData.employees.map((employee) => ({ ...employee })),
  );
  const [query, setQuery] = useState("");
  const [team, setTeam] = useState("All teams");
  const [status, setStatus] = useState("All statuses");
  const [nav, setNav] = useState(spec.navigation.items[0]);
  const [menu, setMenu] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [newTeam, setNewTeam] = useState("");
  const [message, setMessage] = useState("");
  const teams = Array.from(
    new Set(employees.map((employee) => employee.team)),
  ).sort();
  const filtered = employees.filter(
    (employee) =>
      `${employee.name} ${employee.email}`
        .toLowerCase()
        .includes(query.toLowerCase()) &&
      (team === "All teams" || employee.team === team) &&
      (status === "All statuses" || employee.status === status),
  );
  function addEmployee(event: FormEvent) {
    event.preventDefault();
    if (
      !name.trim() ||
      !newTeam.trim() ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
    ) {
      setMessage("Enter a name, valid email and team.");
      return;
    }
    setEmployees((current) => [
      ...current,
      {
        id: `new-${current.length}`,
        name: name.trim(),
        email: email.trim(),
        team: newTeam.trim(),
        status: "Active",
      },
    ]);
    setName("");
    setEmail("");
    setNewTeam("");
    setMessage("Employee added.");
  }
  const nodes: Record<Region, ReactNode> = {
    navigation: (
      <>
        <div className="dp-brand">
          <span>◈</span> people
          <span className="dp-brand-light"> / workspace</span>
        </div>
        <label className="dp-nav-select">
          Navigate
          <select value={nav} onChange={(e) => setNav(e.target.value)}>
            {spec.navigation.items.map((item) => (
              <option key={item}>{item}</option>
            ))}
          </select>
        </label>
        <button
          className="dp-menu"
          type="button"
          aria-expanded={menu}
          onClick={() => setMenu(!menu)}
        >
          Menu
        </button>
        <nav
          aria-label="Preview navigation"
          className={menu ? "dp-nav open" : "dp-nav"}
        >
          {spec.navigation.items.map((item) => (
            <button
              type="button"
              key={item}
              aria-current={nav === item ? "page" : undefined}
              onClick={() => {
                setNav(item);
                setMenu(false);
              }}
            >
              {item}
            </button>
          ))}
        </nav>
        <div className="dp-nav-context">Viewing {nav}</div>
      </>
    ),
    metrics: (
      <>
        <div className="dp-section-label">WORKFORCE SNAPSHOT</div>
        <div className="dp-metric-list">
          <div>
            <strong>{employees.length}</strong>
            <span>Total people</span>
          </div>
          <div>
            <strong>
              {employees.filter((e) => e.status === "Active").length}
            </strong>
            <span>Active</span>
          </div>
          <div>
            <strong>
              {employees.filter((e) => e.status === "On leave").length}
            </strong>
            <span>On leave</span>
          </div>
        </div>
      </>
    ),
    search: (
      <>
        <div className="dp-eyebrow">
          PEOPLE DIRECTORY / {nav?.toUpperCase()}
        </div>
        <h2>
          {spec.layoutFingerprint.hierarchy === "search"
            ? "Find your people."
            : "People & teams"}
        </h2>
        <p>Find and manage your organization's people.</p>
        <div className="dp-filters">
          <label>
            Search employees
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Name or email"
            />
          </label>
          <label>
            Team
            <select value={team} onChange={(e) => setTeam(e.target.value)}>
              <option>All teams</option>
              {teams.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </label>
          <label>
            Status
            <select value={status} onChange={(e) => setStatus(e.target.value)}>
              <option>All statuses</option>
              <option>Active</option>
              <option>On leave</option>
            </select>
          </label>
        </div>
      </>
    ),
    employees: (
      <>
        <div className="dp-title">
          <div>
            <div className="dp-section-label">DIRECTORY</div>
            <h2 className="dp-section-title">Employees</h2>
          </div>
          <span>
            {filtered.length} of {employees.length} people
          </span>
        </div>
        <div
          role="table"
          aria-label="Employees"
          className={
            spec.responsive.table === "scroll"
              ? "dp-table dp-scroll"
              : "dp-table"
          }
        >
          <div role="row" className="dp-table-head">
            <span role="columnheader">Name</span>
            <span role="columnheader">Team</span>
            <span role="columnheader">Status</span>
          </div>
          {filtered.map((employee) => (
            <div role="row" className="dp-row" key={employee.id}>
              <div role="cell" className="dp-person">
                <span className="dp-avatar">
                  {employee.name.slice(0, 1).toUpperCase()}
                </span>
                <div>
                  <strong>{employee.name}</strong>
                  <small>{employee.email}</small>
                </div>
              </div>
              <span role="cell">{employee.team}</span>
              <span role="cell">
                <span className="dp-status">{employee.status}</span>
              </span>
            </div>
          ))}
        </div>
        {filtered.length === 0 && (
          <p>
            No people match these filters.{" "}
            <button
              type="button"
              className="dp-link"
              onClick={() => {
                setQuery("");
                setTeam("All teams");
                setStatus("All statuses");
              }}
            >
              Clear filters
            </button>
          </p>
        )}
      </>
    ),
    form: (
      <>
        <div className="dp-section-label">PEOPLE OPERATIONS</div>
        <h2 className="dp-section-title">Add employee</h2>
        <p>Create a fictional directory record.</p>
        <form onSubmit={addEmployee} noValidate>
          <label htmlFor={`${id}-name`}>Name</label>
          <input
            id={`${id}-name`}
            maxLength={100}
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setMessage("");
            }}
            placeholder="Full name"
          />
          <label htmlFor={`${id}-email`}>Email</label>
          <input
            id={`${id}-email`}
            type="email"
            maxLength={254}
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              setMessage("");
            }}
            placeholder="name@example.test"
          />
          <label htmlFor={`${id}-team`}>Team</label>
          <input
            id={`${id}-team`}
            maxLength={100}
            value={newTeam}
            onChange={(e) => {
              setNewTeam(e.target.value);
              setMessage("");
            }}
            placeholder="Team name"
          />
          <button type="submit">
            Add employee <span aria-hidden="true">↗</span>
          </button>
          <div role="status">{message}</div>
        </form>
      </>
    ),
  };
  const style = {
    "--dp-bg": spec.tokens.background,
    "--dp-surface": spec.tokens.surface,
    "--dp-text": spec.tokens.text,
    "--dp-muted": spec.tokens.mutedText,
    "--dp-accent": spec.tokens.accent,
    "--dp-accent-text": spec.tokens.accentText,
    "--dp-border": spec.tokens.border,
    "--dp-gap": `${spec.spacing.gap}px`,
    "--dp-radius": `${spec.radius.surface}px`,
    "--dp-control": `${spec.radius.control}px`,
    "--dp-font":
      spec.typography.family === "serif"
        ? "Georgia, serif"
        : spec.typography.family === "mono"
          ? "ui-monospace, monospace"
          : "system-ui, sans-serif",
    "--dp-size": `${spec.typography.bodySize}px`,
    "--dp-weight": spec.typography.headingWeight,
    "--dp-heading":
      spec.typography.headingScale === "expressive"
        ? "2.2em"
        : spec.typography.headingScale === "compact"
          ? "1.45em"
          : "1.8em",
    "--dp-shadow":
      spec.elevation === "raised"
        ? "0 8px 24px #17202a18"
        : spec.elevation === "subtle"
          ? "0 2px 8px #17202a0c"
          : "none",
  } as CSSProperties;
  return (
    <div
      className="design-preview"
      data-family={spec.layoutFingerprint.structure}
      data-layout={spec.layoutFingerprint.structure}
      data-navigation={spec.navigation.type}
      data-mobile={spec.navigation.mobile}
      data-breakpoint={spec.responsive.breakpoint}
      data-density={spec.density}
      style={style}
    >
      <style>{`@container (max-width: ${spec.responsive.breakpoint}px) { .design-preview[data-breakpoint="${spec.responsive.breakpoint}"] .dp-layout { display:flex; flex-direction:column } .design-preview[data-breakpoint="${spec.responsive.breakpoint}"] .dp-region { order:var(--mobile-order); width:100% } .design-preview[data-breakpoint="${spec.responsive.breakpoint}"] .dp-navigation { min-height:0; display:block } .design-preview[data-breakpoint="${spec.responsive.breakpoint}"][data-mobile="drawer"] .dp-menu { display:inline-block; float:right; border:1px solid var(--dp-border) } .design-preview[data-breakpoint="${spec.responsive.breakpoint}"][data-mobile="drawer"] .dp-nav { display:none; flex-direction:column; margin-top:12px } .design-preview[data-breakpoint="${spec.responsive.breakpoint}"][data-mobile="drawer"] .dp-nav.open { display:flex } .design-preview[data-breakpoint="${spec.responsive.breakpoint}"][data-mobile="select"] .dp-nav { display:none } .design-preview[data-breakpoint="${spec.responsive.breakpoint}"][data-mobile="select"] .dp-nav-select { display:grid } .design-preview[data-breakpoint="${spec.responsive.breakpoint}"][data-mobile="bottom"] .dp-nav { display:flex; flex-direction:row; flex-wrap:wrap; margin:12px 0 0 } }`}</style>
      <div className="dp-layout">
        {spec.hierarchy.map((region) => {
          const details = spec.regions.find((item) => item.id === region)!;
          return (
            <section
              key={region}
              className={`dp-region dp-${region}`}
              data-placement={details.placement}
              data-width={details.width}
              style={
                {
                  "--mobile-order": spec.responsive.mobileOrder.indexOf(region),
                } as CSSProperties
              }
            >
              {nodes[region]}
            </section>
          );
        })}
      </div>
    </div>
  );
}
