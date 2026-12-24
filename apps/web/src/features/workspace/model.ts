import { api } from "@/lib/api";
export type Person = { id: string; name: string; email: string; role: string };
export type Org = {
  permissions: {
    owner: boolean;
    admin: boolean;
    write: boolean;
    finance: boolean;
    assignable: string[];
  };
  sandbox: boolean;
  slug?: string;
  id: string;
  name: string;
  role: string;
};
export type Project = {
  id: string;
  name: string;
  environment: string;
  description: string;
};
export type Workspace = {
  memberCount: number;
  projectCount: number;
  pendingCount: number;
  people: Person[];
  pending: Person[];
  projects: Project[];
  org?: Org;
  orgs: Org[];
  me: Person;
};

export type Directory = Omit<Workspace, "orgs" | "org" | "me">;
export type Mutate = (
  path: string,
  method: string,
  body?: unknown,
  notice?: string,
) => void;
export async function workspace(id?: string): Promise<Workspace> {
  const [me, orgs] = await Promise.all([
    api<Person>("users/me"),
    api<Org[]>("organizations"),
  ]);
  const org = orgs.find((o) => o.id === id) ?? orgs[0];
  const page = org
    ? await api<Directory>("orgs/" + org.id + "/directory?section=overview")
    : {
        people: [],
        projects: [],
        pending: [],
        memberCount: 0,
        projectCount: 0,
        pendingCount: 0,
      };
  return { org, orgs, me, ...page };
}
