import { useEffect, useRef, useState } from 'react';
import styles from './ImageLightbox.module.css';

const clampIndex = (index, length) => {
  if (length <= 0) return 0;
  return Math.max(0, Math.min(length - 1, index));
};

function LightboxBody({ photoList, initialIndex, alt, onClose }) {
  const [currentIndex, setCurrentIndex] = useState(() =>
    clampIndex(initialIndex, photoList.length)
  );
  const touchStartX = useRef(null);
  const hasMultiple = photoList.length > 1;

  const goPrev = () => {
    setCurrentIndex((prev) => (prev > 0 ? prev - 1 : prev));
  };

  const goNext = () => {
    setCurrentIndex((prev) => (prev < photoList.length - 1 ? prev + 1 : prev));
  };

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        onClose();
      } else if (hasMultiple && e.key === 'ArrowLeft') {
        setCurrentIndex((prev) => (prev > 0 ? prev - 1 : prev));
      } else if (hasMultiple && e.key === 'ArrowRight') {
        setCurrentIndex((prev) => (prev < photoList.length - 1 ? prev + 1 : prev));
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [hasMultiple, onClose, photoList.length]);

  useEffect(() => {
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = '';
    };
  }, []);

  const handleTouchStart = (e) => {
    if (!hasMultiple) return;
    touchStartX.current = e.touches[0].clientX;
  };

  const handleTouchEnd = (e) => {
    if (!hasMultiple || touchStartX.current === null) return;
    const deltaX = e.changedTouches[0].clientX - touchStartX.current;
    touchStartX.current = null;
    if (deltaX > 40) {
      goPrev();
    } else if (deltaX < -40) {
      goNext();
    }
  };

  const activeSrc = photoList[currentIndex] || photoList[0];

  return (
    <div
      className={styles.overlay}
      onClick={onClose}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
    >
      <button
        type="button"
        className={styles.closeBtn}
        onClick={onClose}
        aria-label="Close lightbox"
      >
        ×
      </button>

      {hasMultiple && currentIndex > 0 && (
        <button
          type="button"
          className={`${styles.navBtn} ${styles.prevBtn}`}
          onClick={(e) => {
            e.stopPropagation();
            goPrev();
          }}
          aria-label="Previous photo"
        >
          ‹
        </button>
      )}

      <img
        src={activeSrc}
        alt={hasMultiple ? `${alt} (${currentIndex + 1} of ${photoList.length})` : alt}
        className={styles.image}
        onClick={(e) => e.stopPropagation()}
      />

      {hasMultiple && currentIndex < photoList.length - 1 && (
        <button
          type="button"
          className={`${styles.navBtn} ${styles.nextBtn}`}
          onClick={(e) => {
            e.stopPropagation();
            goNext();
          }}
          aria-label="Next photo"
        >
          ›
        </button>
      )}

      {hasMultiple && (
        <div
          className={styles.footer}
          onClick={(e) => e.stopPropagation()}
        >
          <span className={styles.counter}>
            {currentIndex + 1} / {photoList.length}
          </span>
          <div className={styles.dots}>
            {photoList.map((_, idx) => (
              <button
                key={idx}
                type="button"
                className={`${styles.dot} ${idx === currentIndex ? styles.dotActive : ''}`}
                onClick={() => setCurrentIndex(idx)}
                aria-label={`View photo ${idx + 1}`}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export default function ImageLightbox({
  src,
  images,
  initialIndex = 0,
  alt,
  isOpen,
  onClose,
}) {
  const photoList = Array.isArray(images) && images.length > 0
    ? images.filter(Boolean)
    : src
      ? [src]
      : [];

  if (!isOpen || photoList.length === 0) return null;

  return (
    <LightboxBody
      key={`${initialIndex}-${photoList.join('|')}`}
      photoList={photoList}
      initialIndex={initialIndex}
      alt={alt}
      onClose={onClose}
    />
  );
}
