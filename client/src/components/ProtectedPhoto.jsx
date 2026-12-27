import { Lock, ImageOff } from 'lucide-react';
import { useI18n } from '../i18n/index.jsx';

export function ProtectedPhoto({ photo, alt = 'Protected record preview', watermarked = false }) {
  const { t } = useI18n();

  if (!photo || !photo.url) {
    return (
      <div className="photo-box">
        <div style={{ textAlign: 'center', color: 'var(--ink-muted)', fontSize: 13 }}>
          <ImageOff size={24} style={{ margin: '0 auto 6px' }} />
          <div>{t.detail.noPhoto}</div>
        </div>
      </div>
    );
  }

  return (
    <div className="photo-box">
      <img src={photo.url} alt={alt} loading="lazy" />
      <span className="photo-badge">
        <Lock size={11} />
        {watermarked || photo.isWatermarked ? t.detail.watermarkedLabel : t.detail.protectedPhoto}
      </span>
    </div>
  );
}
