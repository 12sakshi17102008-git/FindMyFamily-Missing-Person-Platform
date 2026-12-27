import { ShieldCheck } from 'lucide-react';
import { useI18n } from '../i18n/index.jsx';

export function Footer() {
  const { t } = useI18n();
  return (
    <footer className="footer">
      <div className="container">
        <div className="footer-grid">
          <div>
            <h4 style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <ShieldCheck size={17} /> {t.brandName}
            </h4>
            <p style={{ margin: 0, maxWidth: 420 }}>{t.footer.about}</p>
          </div>
          <div>
            <h4>{t.footer.complianceTitle}</h4>
            <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'grid', gap: 6 }}>
              <li>{t.footer.compliance1}</li>
              <li>{t.footer.compliance2}</li>
              <li>{t.footer.compliance3}</li>
            </ul>
          </div>
          <div>
            <h4>{t.footer.helplinesTitle}</h4>
            <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'grid', gap: 6 }}>
              <li><a href="tel:112">112 — {t.helplineEmergency}</a></li>
              <li><a href="tel:1098">1098 — {t.helplineChildline}</a></li>
              <li><a href="tel:181">181 — {t.helplineWomen}</a></li>
              <li><a href="tel:1930">1930 — {t.helplineCyber}</a></li>
            </ul>
          </div>
        </div>
        <div className="footer-bottom">
          <span>{t.footer.bottomLeft}</span>
          <span>{t.footer.bottomRight}</span>
        </div>
      </div>
    </footer>
  );
}
