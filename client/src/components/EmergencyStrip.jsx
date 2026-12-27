import { PhoneCall, ShieldAlert } from 'lucide-react';
import { useI18n } from '../i18n/index.jsx';

export function EmergencyStrip() {
  const { t } = useI18n();
  return (
    <div className="emergency-strip" role="region" aria-label={t.emergencyLabel}>
      <div className="emergency-strip-inner">
        <span className="emergency-label">
          <ShieldAlert size={15} />
          {t.emergencyLabel}
        </span>
        <div className="emergency-numbers">
          <a href="tel:112" className="emergency-link" id="helpline-112">
            <PhoneCall size={13} />
            <strong>112</strong> {t.helplineEmergency}
          </a>
          <a href="tel:1098" className="emergency-link" id="helpline-1098">
            <PhoneCall size={13} />
            <strong>1098</strong> {t.helplineChildline}
          </a>
          <a href="tel:181" className="emergency-link" id="helpline-181">
            <strong>181</strong> {t.helplineWomen}
          </a>
          <a href="tel:1930" className="emergency-link" id="helpline-1930">
            <strong>1930</strong> {t.helplineCyber}
          </a>
        </div>
      </div>
    </div>
  );
}
