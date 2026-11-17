import { useId } from "react";
import { employeeStatuses } from "../people";
import {
  EmptyPeople,
  PeopleFeedback,
  PeopleFilters,
  PeopleForm,
  PeopleResult,
  PersonStatus,
  type FamilyProps,
} from "./PeopleControls";
import "./workforce-analytics.css";

export function WorkforceAnalytics({ people }: FamilyProps) {
  const id = useId();
  const total = people.employees.length;
  const maxCohort = Math.max(
    1,
    ...people.cohorts.map((cohort) => cohort.count),
  );
  let offset = 0;
  const colors = ["var(--pf-accent)", "#a46120", "#317879"];
  return (
    <div className="pf-analytics">
      <aside className="analytics-sidebar">
        <strong>signal /</strong>
        <small>PEOPLE INTELLIGENCE</small>
        <nav aria-label="Sections">
          <a href={`#${id}-overview`}>Overview</a>
          <a href={`#${id}-explore`}>Explore people</a>
          <a href={`#${id}-add`}>Add a person</a>
        </nav>
        <p>
          Fictional snapshot.
          <br />
          Local data only.
          <br />
          No growth claims.
        </p>
      </aside>
      <div className="analytics-content">
        <div className="analytics-topline">
          <span>WORKFORCE / SNAPSHOT</span>
          <span>DEMO DATA · LIVE FILTERS</span>
        </div>
        <header className="analytics-heading" id={`${id}-overview`}>
          <div>
            <h2>
              Know the shape
              <br />
              of your team.
            </h2>
            <p>
              Whole-team counts. Select a chart to explore the people behind it.
            </p>
          </div>
          <div className="analytics-total">
            <strong>{total}</strong>
            <span>people in this demo</span>
            <button
              className="pf-primary"
              type="button"
              aria-controls={`${id}-add`}
              aria-expanded={people.formOpen}
              onClick={() => people.setFormOpen(true)}
            >
              + Add person
            </button>
          </div>
        </header>
        <div className="analytics-charts">
          <section className="analytics-chart">
            <h3>Team distribution</h3>
            <p>Share of all people · Select a bar to filter the roster</p>
            <div className="analytics-bars">
              {people.teamCounts.map(({ name, count }) => (
                <button
                  className="analytics-bar"
                  key={name}
                  type="button"
                  aria-pressed={people.team === name}
                  onClick={() =>
                    people.setTeam(people.team === name ? "All teams" : name)
                  }
                >
                  <span>
                    <span>{name}</span>
                    <span>
                      {count} / {total}
                    </span>
                  </span>
                  <i aria-hidden="true">
                    <i
                      style={{ width: `${total ? (count / total) * 100 : 0}%` }}
                    />
                  </i>
                </button>
              ))}
            </div>
          </section>
          <section className="analytics-chart">
            <h3>Employment states</h3>
            <p>Whole-team counts, not performance scores</p>
            <div className="analytics-donut-wrap">
              <svg
                className="analytics-donut"
                viewBox="0 0 120 120"
                role="img"
                aria-label={employeeStatuses
                  .map((status) => `${people.counts[status]} ${status}`)
                  .join(", ")}
              >
                {employeeStatuses.map((status, index) => {
                  const fraction = total
                    ? (people.counts[status] / total) * 100
                    : 0;
                  const start = offset;
                  offset += fraction;
                  return (
                    <circle
                      key={status}
                      cx="60"
                      cy="60"
                      r="44"
                      fill="none"
                      stroke={colors[index]}
                      strokeWidth="15"
                      pathLength="100"
                      strokeDasharray={`${fraction} ${100 - fraction}`}
                      strokeDashoffset={-start}
                      transform="rotate(-90 60 60)"
                    />
                  );
                })}
                <text
                  x="60"
                  y="60"
                  textAnchor="middle"
                  dominantBaseline="middle"
                  fill="currentColor"
                  fontSize="23"
                  fontWeight="700"
                >
                  {total}
                </text>
              </svg>
              <div className="analytics-legend">
                {employeeStatuses.map((status) => (
                  <button
                    type="button"
                    key={status}
                    aria-pressed={people.status === status}
                    onClick={() =>
                      people.setStatus(
                        people.status === status ? "All statuses" : status,
                      )
                    }
                  >
                    {status} · {people.counts[status]}
                  </button>
                ))}
              </div>
            </div>
          </section>
          <section className="analytics-chart analytics-cohorts">
            <div>
              <h3>Joined-year cohorts</h3>
              <p>
                Whole-team recorded start dates, including scheduled onboarding.
                Not a growth trend.
              </p>
            </div>
            <div className="analytics-cohort-bars">
              {people.cohorts.map(({ year, count }) => (
                <button
                  type="button"
                  className="analytics-cohort"
                  key={year}
                  aria-pressed={people.year === year}
                  onClick={() =>
                    people.setYear(people.year === year ? "" : year)
                  }
                >
                  <strong>
                    {count}
                    <span className="analytics-sr-only">
                      {count === 1
                        ? " person joined in "
                        : " people joined in "}
                    </span>
                  </strong>
                  <i
                    aria-hidden="true"
                    style={{ height: `${(count / maxCohort) * 65}px` }}
                  />
                  <span>{year}</span>
                </button>
              ))}
            </div>
          </section>
        </div>
        <section className="analytics-explore" id={`${id}-explore`}>
          <h3>From a signal to a person</h3>
          <PeopleFilters people={people} />
          <button
            type="button"
            className="analytics-reset"
            onClick={people.clearFilters}
          >
            Clear filters
          </button>
          <PeopleResult people={people} />
          <PeopleFeedback people={people} />
          {people.filtered.length ? (
            <div className="analytics-list">
              {people.filtered.map((person) => (
                <article key={person.id}>
                  <h4>{person.name}</h4>
                  <p>
                    {person.role}
                    <br />
                    {person.team} · {person.location}
                  </p>
                  <PersonStatus person={person} /> · Joined {person.joined}
                </article>
              ))}
            </div>
          ) : (
            <EmptyPeople people={people} />
          )}
        </section>
        <PeopleForm
          people={people}
          id={`${id}-add`}
          title="Add a person and update the snapshot"
        />
      </div>
    </div>
  );
}
