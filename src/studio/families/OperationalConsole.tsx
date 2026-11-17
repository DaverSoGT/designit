import { useId } from "react";
import {
  EmptyPeople,
  PeopleFeedback,
  PeopleFilters,
  PeopleForm,
  PeopleResult,
  PersonStatus,
  type FamilyProps,
} from "./PeopleControls";
import "./operational-console.css";

export function OperationalConsole({ people }: FamilyProps) {
  const id = useId();
  return (
    <div className="pf-console">
      <aside className="console-rail" aria-label="Roster shortcuts">
        <span className="console-mark" aria-hidden="true">
          N
        </span>
        <a href={`#${id}-roster`}>Roster</a>
        <a href={`#${id}-add`}>Add person</a>
      </aside>
      <div className="console-content">
        <div className="console-top">
          <span>People operations / Directory</span>
          <span>Fictional demo data</span>
        </div>
        <header className="console-heading">
          <div>
            <p className="console-label">Workspace 01 / roster</p>
            <h2>
              Night Shift <span>/ People</span>
            </h2>
            <p className="console-label">A working view of the whole team</p>
          </div>
          <button
            type="button"
            className="pf-primary"
            aria-controls={`${id}-add`}
            onClick={() => people.setFormOpen(true)}
          >
            + Add employee
          </button>
        </header>
        <div className="console-counts" aria-label="Roster totals">
          <span>
            <strong>{people.employees.length}</strong> People
          </span>
          {Object.entries(people.counts).map(([status, count]) => (
            <span key={status}>
              <strong>{count}</strong> {status}
            </span>
          ))}
        </div>
        <PeopleForm people={people} id={`${id}-add`} />
        <PeopleFeedback people={people} />
        <section id={`${id}-roster`} aria-labelledby={`${id}-title`}>
          <h3 id={`${id}-title`} className="console-label">
            Employee roster
          </h3>
          <PeopleFilters people={people} />
          <PeopleResult people={people} />
          <div className="console-rowhead" aria-hidden="true">
            <span>Person</span>
            <span>Role</span>
            <span>Team</span>
            <span>Status</span>
            <span>Location</span>
          </div>
          {people.filtered.length === 0 ? (
            <EmptyPeople people={people} />
          ) : (
            people.filtered.map((person) => (
              <button
                type="button"
                className="console-row"
                key={person.id}
                aria-pressed={people.selected?.id === person.id}
                onClick={() => people.setSelectedId(person.id)}
              >
                <span>
                  <strong>{person.name}</strong>
                  <small title={person.email}>{person.email}</small>
                </span>
                <span>{person.role}</span>
                <span>{person.team}</span>
                <PersonStatus person={person} />
                <span>{person.location}</span>
              </button>
            ))
          )}
          {people.selected && (
            <p className="console-selected">
              Selected: <strong>{people.selected.name}</strong> ·{" "}
              {people.selected.role} · {people.selected.email} · Joined{" "}
              {people.selected.joined}
            </p>
          )}
        </section>
      </div>
    </div>
  );
}
