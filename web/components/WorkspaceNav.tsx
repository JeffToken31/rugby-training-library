type Destination = "ateliers" | "seances" | "equipe";

export default function WorkspaceNav({ active }: { active: Destination }) {
  const links = [
    { id: "ateliers", label: "Ateliers", href: "/#ateliers" },
    { id: "seances", label: "Mes séances", href: "/#seances" },
    { id: "equipe", label: "Mon équipe", href: "/club" },
  ];
  return (
    <nav className="workspace-nav" aria-label="Navigation principale">
      {links.map(({ id, label, href }) => (
        <a key={id} href={href} aria-current={id === active ? "page" : undefined}>
          {label}
        </a>
      ))}
    </nav>
  );
}
