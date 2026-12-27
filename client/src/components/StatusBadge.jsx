import { useI18n } from '../i18n/index.jsx';

export function StatusBadge({ value }) {
  const { t } = useI18n();
  const label = t.status[value] || value;
  return <span className={`badge badge-${value}`}>{label}</span>;
}
