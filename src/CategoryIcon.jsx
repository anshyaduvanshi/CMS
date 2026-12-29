import {
  BookOpen,
  Rocket,
  RefreshCw,
  Layers,
  CreditCard,
  CircleHelp,
  Wrench,
} from 'lucide-react';
const icons = {
  book: BookOpen,
  rocket: Rocket,
  sync: RefreshCw,
  layers: Layers,
  card: CreditCard,
  help: CircleHelp,
  wrench: Wrench,
};
export default function CategoryIcon({ name }) {
  const Icon = icons[name] || BookOpen;
  return <Icon size={32} aria-hidden="true" />;
}
