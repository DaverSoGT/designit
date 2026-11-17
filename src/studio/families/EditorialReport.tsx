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
import "./editorial-report.css";

export function EditorialReport({ people }: FamilyProps) {
  const id = useId();
  return (
    <div className="pf-editorial">
      <header className="editorial-masthead">
        <div className="editorial-brand">The People Edit.</div>
        <div className="editorial-label">
          A people operations journal
          <br />
          Fictional demo / Edition 01
        </div>
        <button
          className="pf-primary"
          type="button"
          aria-controls={`${id}-add`}
          onClick={() => people.setFormOpen(true)}
        >
          + Add employee
        </button>
      </header>
      <div className="editorial-hero">
        <div>
          <p className="editorial-label">A collective, not just a headcount</p>
          <h2>
            The people
            <br />
            behind <em>the work.</em>
          </h2>
          <p className="editorial-lede">
            An editorial view of the colleagues, disciplines and places that
            make up this team.
          </p>
        </div>
        <div className="editorial-numbers">
          <span className="editorial-label">Our current company</span>
          <div className="editorial-big">{people.employees.length}</div>
          <p>
            individual perspectives.
            <br />
            One shared workplace.
          </p>
          <div className="editorial-facts">
            <div>
              <strong>{people.teams.length}</strong> disciplines
            </div>
            <div>
              <strong>{people.counts.Active}</strong> active colleagues
            </div>
          </div>
        </div>
      </div>
      <div className="editorial-section">
        <aside className="editorial-essay">
          <p className="editorial-label">01 / The roster</p>
          <h3>
            A small team.
            <br />A wide range of perspectives.
          </h3>
          <div className="editorial-rule" />
          <p>
            {people.employees.length} colleagues across {people.locationCount}{" "}
            locations. Explore the full roster or read it one discipline at a
            time.
          </p>
          <p className="editorial-note">
            All names and records are fictional. Figures describe this demo
            dataset, not a measured company trend.
          </p>
        </aside>
        <section aria-labelledby={`${id}-roster`}>
          <h3 id={`${id}-roster`}>Meet the people</h3>
          <PeopleFilters people={people} />
          <PeopleResult people={people} />
          {people.filtered.length === 0 ? (
            <EmptyPeople people={people} />
          ) : (
            people.filtered.map((person, index) => (
              <article className="editorial-person" key={person.id}>
                <span className="editorial-index">
                  {String(index + 1).padStart(2, "0")}
                </span>
                <div>
                  <h4>{person.name}</h4>
                  <p>
                    {person.role} / {person.team}
                    <br />
                    {person.location} · {person.email}
                  </p>
                </div>
                <PersonStatus person={person} />
              </article>
            ))
          )}
          <PeopleForm
            people={people}
            id={`${id}-add`}
            title="Add a person to this edition"
          />
          <PeopleFeedback people={people} />
        </section>
      </div>
    </div>
  );
}
