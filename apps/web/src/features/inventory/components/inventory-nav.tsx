import { NavLink } from 'react-router';

const links = [
  { href: '/inventory/products', label: 'Productos' },
  { href: '/inventory', label: 'Categorías' },
  { href: '/inventory/units', label: 'Unidades de medida' },
];

export function InventoryNav() {
  return (
    <nav aria-label="Catálogos de inventario" className="flex flex-wrap gap-x-4 border-b">
      {links.map(({ href, label }) => (
        <NavLink
          key={href}
          to={href}
          end
          className="border-b-2 border-transparent px-2 py-2.5 text-sm font-medium text-muted-foreground hover:text-foreground aria-[current=page]:border-primary aria-[current=page]:text-primary"
        >
          {label}
        </NavLink>
      ))}
    </nav>
  );
}
