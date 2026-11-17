import { useId } from "react";
import {
  EmptyPeople,
  PeopleFeedback,
  PeopleFilters,
  PeopleForm,
  PeopleResult,
  PersonInitials,
  PersonStatus,
  type FamilyProps,
} from "./PeopleControls";
import "./people-directory.css";

export function PeopleDirectory({ people }: FamilyProps) {
  const id = useId();
  return (
    <div className="pf-directory">
      <header className="directory-header">
        <div className="directory-brand">
          people<span>atlas</span> ◎
        </div>
        <div className="directory-header-right">
          <span>Fictional team · Local demo</span>
          <button
            className="pf-primary"
            type="button"
            aria-controls={`${id}-add`}
            onClick={() => people.setFormOpen(true)}
          >
            + Add a teammate
          </button>
        </div>
      </header>
      <div className="directory-hero">
        <div>
          <p className="directory-eyebrow">
            Good work starts with knowing each other
          </p>
          <h2>
            A little more human.
            <br />A lot more connected.
          </h2>
          <p>
            Find the people behind the roles. Explore by team, meet a colleague,
            and put a name to the work.
          </p>
        </div>
        <div className="directory-collective" aria-hidden="true">
          {people.employees.slice(0, 3).map((person) => (
            <PersonInitials key={person.id} person={person} />
          ))}
        </div>
      </div>
      <PeopleFilters people={people} />
      <PeopleResult people={people} />
      {people.filtered.length === 0 ? (
        <EmptyPeople people={people} />
      ) : (
        people.teams.map((team) => {
          const members = people.filtered.filter(
            (person) => person.team === team,
          );
          return members.length ? (
            <section className="directory-team" key={team}>
              <div className="directory-team-heading">
                <h3>{team}</h3>
                <span>{members.length} people</span>
              </div>
              <div className="directory-grid">
                {members.map((person) => (
                  <article className="directory-person" key={person.id}>
                    <PersonInitials person={person} />
                    <h4>{person.name}</h4>
                    <p>{person.role}</p>
                    <p>
                      {person.location} · Joined {person.joined.slice(0, 4)}
                    </p>
                    <PersonStatus person={person} />
                    <a href={`mailto:${person.email}`}>{person.email}</a>
                  </article>
                ))}
              </div>
            </section>
          ) : null;
        })
      )}
      <PeopleForm
        people={people}
        id={`${id}-add`}
        title="Welcome a new teammate"
      />
      <PeopleFeedback people={people} />
    </div>
  );
}
