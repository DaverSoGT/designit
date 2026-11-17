import { useState } from "react";
import { z } from "zod";

export const employeeStatuses = ["Active", "On leave", "Onboarding"] as const;
export type EmploymentStatus = (typeof employeeStatuses)[number];
const shortText = z.string().trim().min(1).max(100);
const PersonInput = z
  .object({
    name: shortText,
    email: z.email().max(254),
    team: shortText,
    status: z.enum(employeeStatuses),
    role: shortText,
    location: shortText,
    joined: z.iso.date(),
  })
  .strict();
export type PersonDraft = z.infer<typeof PersonInput>;
export type Person = PersonDraft & { id: string };

// Deliberately separate from the three-person legacy core fixture.
export const presentationPeople: readonly Person[] = [
  [
    "Avery Stone",
    "Operations",
    "Active",
    "People Operations Lead",
    "Lisbon",
    "2024-02-12",
  ],
  [
    "Morgan Vale",
    "Design",
    "On leave",
    "Product Designer",
    "Berlin",
    "2023-09-04",
  ],
  [
    "Riley Chen",
    "Engineering",
    "Active",
    "Staff Engineer",
    "Remote",
    "2022-05-16",
  ],
  [
    "Jordan Ellis",
    "Engineering",
    "Active",
    "Frontend Engineer",
    "London",
    "2024-06-03",
  ],
  [
    "Taylor Brooks",
    "Operations",
    "Onboarding",
    "People Coordinator",
    "Lisbon",
    "2026-11-02",
  ],
  ["Casey Reed", "Sales", "Active", "Account Lead", "Madrid", "2023-03-20"],
  [
    "Quinn Harper",
    "Design",
    "Active",
    "Design Researcher",
    "Berlin",
    "2024-01-08",
  ],
  [
    "Skyler Lane",
    "Sales",
    "On leave",
    "Account Executive",
    "Madrid",
    "2025-04-14",
  ],
  [
    "Drew Parker",
    "Engineering",
    "Onboarding",
    "Platform Engineer",
    "Remote",
    "2026-11-09",
  ],
  [
    "Jamie Rowan",
    "Operations",
    "Active",
    "Workplace Specialist",
    "Lisbon",
    "2025-07-07",
  ],
  [
    "Alex Rivera",
    "Engineering",
    "Active",
    "Developer Advocate",
    "London",
    "2024-10-21",
  ],
  [
    "Robin Hayes",
    "Engineering",
    "Active",
    "QA Engineer",
    "Remote",
    "2025-02-10",
  ],
].map(([name, team, status, role, location, joined], index) => ({
  ...PersonInput.parse({
    name,
    team,
    status,
    role,
    location,
    joined,
    email: name!.split(" ")[0]!.toLowerCase() + "@example.test",
  }),
  id: `person-${index + 1}`,
}));
const emptyDraft = (): PersonDraft => ({
  name: "",
  email: "",
  team: "",
  status: "Active",
  role: "",
  location: "",
  joined: "",
});

/** One controller instance per preview. Families own composition, never duplicate business state. */
export function usePeople() {
  const [employees, setEmployees] = useState<Person[]>(() =>
    presentationPeople.map((person) => ({ ...person })),
  );
  const [query, setQuery] = useState("");
  const [team, setTeam] = useState("All teams");
  const [status, setStatus] = useState("All statuses");
  const [year, setYear] = useState("");
  const [selectedId, setSelectedId] = useState(presentationPeople[0]!.id);
  const [formOpen, setFormOpen] = useState(false);
  const [draft, setDraft] = useState<PersonDraft>(emptyDraft);
  const [message, setMessage] = useState("");
  const teams = [...new Set(employees.map((person) => person.team))].sort();
  const normalized = query.trim().toLowerCase();
  const filtered = employees.filter(
    (person) =>
      (team === "All teams" || person.team === team) &&
      (status === "All statuses" || person.status === status) &&
      (!year || person.joined.startsWith(year)) &&
      [
        person.name,
        person.email,
        person.team,
        person.role,
        person.location,
        person.joined,
        person.status,
      ]
        .join(" ")
        .toLowerCase()
        .includes(normalized),
  );
  const selected =
    filtered.find((person) => person.id === selectedId) ?? filtered[0];
  const counts = Object.fromEntries(
    employeeStatuses.map((state) => [
      state,
      employees.filter((person) => person.status === state).length,
    ]),
  ) as Record<EmploymentStatus, number>;
  const teamCounts = teams.map((name) => ({
    name,
    count: employees.filter((person) => person.team === name).length,
  }));
  const cohorts = [
    ...new Set(employees.map((person) => person.joined.slice(0, 4))),
  ]
    .sort()
    .map((year) => ({
      year,
      count: employees.filter((person) => person.joined.startsWith(year))
        .length,
    }));

  function clearFilters() {
    setQuery("");
    setTeam("All teams");
    setStatus("All statuses");
    setYear("");
  }
  function addEmployee() {
    const parsed = PersonInput.safeParse({
      ...draft,
      email: draft.email.trim(),
    });
    if (!parsed.success) {
      setMessage(
        "Enter a name, valid email, team, role, location and joined date.",
      );
      return false;
    }
    const person = { ...parsed.data, id: `person-${employees.length + 1}` };
    setEmployees((current) => [...current, person]);
    setSelectedId(person.id);
    clearFilters();
    setDraft(emptyDraft());
    setFormOpen(false);
    setMessage(`${person.name} added to this demo.`);
    return true;
  }
  function updateStatus(id: string, next: EmploymentStatus) {
    if (
      !employeeStatuses.includes(next) ||
      !employees.some((person) => person.id === id)
    )
      return false;
    const person = employees.find((person) => person.id === id)!;
    setEmployees((current) =>
      current.map((person) =>
        person.id === id ? { ...person, status: next } : person,
      ),
    );
    setMessage(`${person.name} moved to ${next}.`);
    return true;
  }
  return {
    employees,
    filtered,
    query,
    setQuery,
    team,
    setTeam,
    status,
    setStatus,
    year,
    setYear,
    teams,
    selected,
    setSelectedId,
    formOpen,
    setFormOpen,
    draft,
    setDraft,
    message,
    setMessage,
    counts,
    teamCounts,
    cohorts,
    locationCount: new Set(employees.map((person) => person.location)).size,
    clearFilters,
    addEmployee,
    updateStatus,
  };
}
export type PeopleController = ReturnType<typeof usePeople>;
export const initials = (person: Pick<Person, "name">) =>
  person.name
    .split(/\s+/)
    .map((part) => part[0])
    .slice(0, 2)
    .join("");
