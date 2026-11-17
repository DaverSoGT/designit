import { useId, useLayoutEffect, useRef } from "react";
import { employeeStatuses, type EmploymentStatus } from "../people";
import {
  EmptyPeople,
  PeopleFeedback,
  PeopleFilters,
  PeopleForm,
  PeopleResult,
  type FamilyProps,
} from "./PeopleControls";
import "./status-board.css";

export function StatusBoard({ people }: FamilyProps) {
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const pending = useRef<string | null>(null);
  useLayoutEffect(() => {
    if (!pending.current) return;
    const buttons =
      root.current?.querySelectorAll<HTMLButtonElement>("[data-person-move]");
    const target = Array.from(buttons ?? []).find(
      (button) => button.dataset.personMove === pending.current,
    );
    (
      target ?? root.current?.querySelector<HTMLElement>("[data-board-heading]")
    )?.focus();
    pending.current = null;
  }, [people.filtered]);
  function move(personId: string, status: EmploymentStatus) {
    pending.current = personId;
    if (!people.updateStatus(personId, status)) pending.current = null;
  }
  return (
    <div className="pf-board" ref={root}>
      <header className="board-top">
        <strong>■ PEOPLE / STATUS FLOW</strong>
        <span>Workspace / Employee states</span>
        <button
          className="pf-primary"
          type="button"
          aria-controls={`${id}-add`}
          aria-expanded={people.formOpen}
          onClick={() => people.setFormOpen(true)}
        >
          + Add person
        </button>
      </header>
      <div className="board-shell">
        <div className="board-intro">
          <div>
            <p className="board-eyebrow">People workspace / 01</p>
            <h2 tabIndex={-1} data-board-heading>
              Employee-state board
            </h2>
            <p>
              Fictional demo data · Organize people by their current employment
              state.
            </p>
          </div>
          <PeopleResult people={people} />
        </div>
        <PeopleForm people={people} id={`${id}-add`} />
        <div className="board-toolbar">
          <PeopleFilters people={people} includeStatus={false} />
        </div>
        <PeopleFeedback people={people} />
        {!people.filtered.length && <EmptyPeople people={people} />}
        <div className="board-lanes" aria-label="Employees by status">
          {employeeStatuses.map((status) => {
            const members = people.filtered.filter(
              (person) => person.status === status,
            );
            return (
              <section className="board-lane" key={status}>
                <div className="board-lane-head">
                  <h3>{status}</h3>
                  <strong aria-label={`${members.length} shown`}>
                    {members.length}
                  </strong>
                </div>
                {members.length ? (
                  members.map((person) => (
                    <article className="board-person" key={person.id}>
                      <h4>{person.name}</h4>
                      <p>{person.role}</p>
                      <div className="board-meta">
                        {person.team} · {person.location}
                        <br />
                        {person.email}
                        <br />
                        Joined {person.joined}
                      </div>
                      <div
                        className="board-actions"
                        role="group"
                        aria-label={`Move ${person.name} to status`}
                      >
                        <span>Move to</span>
                        <div>
                          {employeeStatuses
                            .filter((next) => next !== status)
                            .map((next) => (
                              <button
                                type="button"
                                key={next}
                                data-person-move={person.id}
                                aria-label={`Move ${person.name} to ${next}`}
                                onClick={() => move(person.id, next)}
                              >
                                {next}
                              </button>
                            ))}
                        </div>
                      </div>
                    </article>
                  ))
                ) : (
                  <p>No people in this lane match the filters.</p>
                )}
              </section>
            );
          })}
        </div>
      </div>
    </div>
  );
}
