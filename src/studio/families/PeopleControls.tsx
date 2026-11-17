import { useEffect, useId, useRef } from "react";
import type { DesignSpec } from "../../core";
import {
  employeeStatuses,
  initials,
  type PeopleController,
  type Person,
  type PersonDraft,
} from "../people";

export type FamilyProps = { spec: DesignSpec; people: PeopleController };

export function PeopleFilters({
  people,
  includeStatus = true,
}: {
  people: PeopleController;
  includeStatus?: boolean;
}) {
  return (
    <div className="pf-filters">
      <label>
        Search employees
        <input
          type="search"
          value={people.query}
          onChange={(event) => people.setQuery(event.target.value)}
          placeholder="Name, role or location"
        />
      </label>
      <label>
        Team
        <select
          value={people.team}
          onChange={(event) => people.setTeam(event.target.value)}
        >
          <option>All teams</option>
          {people.teams.map((team) => (
            <option key={team}>{team}</option>
          ))}
        </select>
      </label>
      {includeStatus && (
        <label>
          Status
          <select
            value={people.status}
            onChange={(event) => people.setStatus(event.target.value)}
          >
            <option>All statuses</option>
            {employeeStatuses.map((status) => (
              <option key={status}>{status}</option>
            ))}
          </select>
        </label>
      )}
    </div>
  );
}

export function PeopleResult({ people }: { people: PeopleController }) {
  return (
    <p className="pf-result">
      {people.filtered.length} of {people.employees.length} people
      {people.year ? ` · Joined ${people.year}` : ""}
    </p>
  );
}
export function PeopleFeedback({ people }: { people: PeopleController }) {
  return (
    <p className="pf-feedback" role="status">
      {people.message}
    </p>
  );
}
export function EmptyPeople({ people }: { people: PeopleController }) {
  return (
    <p className="pf-empty">
      No people match these filters.{" "}
      <button type="button" className="pf-link" onClick={people.clearFilters}>
        Clear filters
      </button>
    </p>
  );
}
export function PersonInitials({ person }: { person: Person }) {
  return (
    <span className="pf-initials" aria-hidden="true">
      {initials(person)}
    </span>
  );
}
export function PersonStatus({ person }: { person: Person }) {
  return (
    <span className="pf-status" data-status={person.status}>
      {person.status}
    </span>
  );
}

export function PeopleForm({
  people,
  id,
  title = "Add employee to this demo",
}: {
  people: PeopleController;
  id?: string;
  title?: string;
}) {
  const prefix = useId();
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    if (people.formOpen)
      ref.current?.querySelector<HTMLInputElement>("input")?.focus();
  }, [people.formOpen]);
  const field = (name: keyof PersonDraft, label: string, type = "text") => (
    <label>
      {label}
      <input
        type={type}
        maxLength={name === "email" ? 254 : 100}
        value={people.draft[name]}
        onChange={(event) =>
          people.setDraft((current) => ({
            ...current,
            [name]: event.target.value,
          }))
        }
      />
    </label>
  );
  return (
    <details
      className="pf-form"
      id={id ?? `${prefix}-add`}
      ref={ref}
      open={people.formOpen}
      onToggle={(event) => people.setFormOpen(event.currentTarget.open)}
    >
      <summary>{title}</summary>
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          people.addEmployee();
        }}
      >
        <div className="pf-fields">
          {field("name", "Name")}
          {field("email", "Email", "email")}
          {field("team", "New employee team")}
          {field("role", "Role")}
          {field("location", "Location")}
          {field("joined", "Joined", "date")}
          <label>
            New employee status
            <select
              value={people.draft.status}
              onChange={(event) =>
                people.setDraft((current) => ({
                  ...current,
                  status: event.target.value as PersonDraft["status"],
                }))
              }
            >
              {employeeStatuses.map((status) => (
                <option key={status}>{status}</option>
              ))}
            </select>
          </label>
        </div>
        <button className="pf-primary" type="submit">
          Add employee
        </button>
        <p className="pf-form-note">
          Fictional data only. Changes stay in this preview until reload.
        </p>
      </form>
    </details>
  );
}
