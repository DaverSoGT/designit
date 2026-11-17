import { useEffect, useId, useRef, useState } from "react";
import { employeeStatuses, type EmploymentStatus } from "../people";
import {
  EmptyPeople,
  PeopleFeedback,
  PeopleFilters,
  PeopleForm,
  PeopleResult,
  PersonInitials,
  type FamilyProps,
} from "./PeopleControls";
import "./master-detail.css";

export function MasterDetail({ people }: FamilyProps) {
  const id = useId();
  const [showDetail, setShowDetail] = useState(false);
  const [returning, setReturning] = useState(false);
  const detail = useRef<HTMLHeadingElement>(null);
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (showDetail) detail.current?.focus();
  }, [showDetail, people.selected?.id]);
  useEffect(() => {
    if (returning) {
      list.current
        ?.querySelector<HTMLButtonElement>('[aria-pressed="true"]')
        ?.focus();
      setReturning(false);
    }
  }, [returning]);
  const selected = people.selected;
  return (
    <div className="pf-inspector">
      <header className="inspector-top">
        <strong>▤ Record Room</strong>
        <small>A PEOPLE OPERATIONS WORKSPACE / FICTIONAL DATA</small>
        <button
          type="button"
          className="pf-primary"
          aria-controls={`${id}-add`}
          aria-expanded={people.formOpen}
          onClick={() => people.setFormOpen(true)}
        >
          + New record
        </button>
      </header>
      <div className="inspector-workspace">
        <div className="inspector-breadcrumb">WORKSPACE / PEOPLE / RECORDS</div>
        <div className={`inspector-layout${showDetail ? " inspecting" : ""}`}>
          <section className="inspector-master" aria-labelledby={`${id}-title`}>
            <div className="inspector-master-header">
              <h2 id={`${id}-title`}>People records</h2>
              <PeopleFilters people={people} />
              <PeopleResult people={people} />
            </div>
            <div ref={list} aria-label="Select a person">
              {people.filtered.length ? (
                people.filtered.map((person) => (
                  <button
                    className="inspector-record"
                    type="button"
                    key={person.id}
                    aria-pressed={selected?.id === person.id}
                    onClick={() => {
                      people.setSelectedId(person.id);
                      setShowDetail(true);
                    }}
                  >
                    <PersonInitials person={person} />
                    <span>
                      <strong>{person.name}</strong>
                      <small>{person.role}</small>
                    </span>
                    <span className="inspector-arrow" aria-hidden="true">
                      ›
                    </span>
                  </button>
                ))
              ) : (
                <EmptyPeople people={people} />
              )}
            </div>
          </section>
          <section className="inspector-detail" aria-label="Selected person">
            <div className="inspector-detail-top">
              <button
                className="inspector-back"
                type="button"
                onClick={() => {
                  setShowDetail(false);
                  setReturning(true);
                }}
              >
                ← All records
              </button>
              <span>PERSONNEL RECORD / LOCAL DEMO</span>
            </div>
            {selected ? (
              <>
                <div className="inspector-profile">
                  <PersonInitials person={selected} />
                  <h3 ref={detail} tabIndex={-1}>
                    {selected.name}
                  </h3>
                  <p>{selected.role}</p>
                  <a href={`mailto:${selected.email}`}>{selected.email}</a>
                </div>
                <dl className="inspector-properties">
                  <div>
                    <dt>Team</dt>
                    <dd>{selected.team}</dd>
                  </div>
                  <div>
                    <dt>Location</dt>
                    <dd>{selected.location}</dd>
                  </div>
                  <div>
                    <dt>Joined</dt>
                    <dd>{selected.joined}</dd>
                  </div>
                  <div>
                    <dt>Employment state</dt>
                    <dd>{selected.status}</dd>
                  </div>
                </dl>
                <div className="inspector-status">
                  <label htmlFor={`${id}-status`}>
                    Update {selected.name}'s status
                  </label>
                  <select
                    id={`${id}-status`}
                    value={selected.status}
                    onChange={(event) =>
                      people.updateStatus(
                        selected.id,
                        event.target.value as EmploymentStatus,
                      )
                    }
                  >
                    {employeeStatuses.map((status) => (
                      <option key={status}>{status}</option>
                    ))}
                  </select>
                  <p>Changes apply immediately in this local demo.</p>
                </div>
                <p className="inspector-disclaimer">
                  This record is fictional. No changes are sent to a server or
                  saved after reload.
                </p>
              </>
            ) : (
              <p>Select a matching person to inspect a record.</p>
            )}
          </section>
        </div>
        <PeopleFeedback people={people} />
        <PeopleForm
          people={people}
          id={`${id}-add`}
          title="Create a fictional person record"
        />
      </div>
    </div>
  );
}
