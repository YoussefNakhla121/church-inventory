import { useRef, useState } from 'react';
import styles from './ItemPhotoCarousel.module.css';

export default function ItemPhotoCarousel({
  photos = [],
  alt = 'Item',
  onPhotoClick,
  placeholder = null,
  imageClassName = '',
  showGradient = false,
}) {
  const images = photos.filter(Boolean);
  const trackRef = useRef(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const safeIndex = activeIndex < images.length ? activeIndex : 0;

  if (images.length === 0) {
    return placeholder;
  }

  if (images.length === 1) {
    return (
      <div className={styles.wrapper}>
        <img
          src={images[0]}
          alt={alt}
          loading="lazy"
          decoding="async"
          className={`${styles.image} ${imageClassName}`.trim()}
          onClick={onPhotoClick ? () => onPhotoClick(0, images) : undefined}
          style={{ cursor: onPhotoClick ? 'zoom-in' : 'default' }}
        />
        {showGradient && <div className={styles.gradient} />}
      </div>
    );
  }

  const handleScroll = () => {
    const track = trackRef.current;
    if (!track || !track.clientWidth) return;
    const nextIndex = Math.round(track.scrollLeft / track.clientWidth);
    if (nextIndex !== activeIndex && nextIndex >= 0 && nextIndex < images.length) {
      setActiveIndex(nextIndex);
    }
  };

  const scrollToIndex = (index, e) => {
    if (e) e.stopPropagation();
    const track = trackRef.current;
    if (!track) return;
    const clamped = Math.max(0, Math.min(images.length - 1, index));
    track.scrollTo({ left: clamped * track.clientWidth, behavior: 'smooth' });
    setActiveIndex(clamped);
  };

  return (
    <div className={styles.wrapper}>
      <div
        ref={trackRef}
        className={styles.track}
        onScroll={handleScroll}
        role="region"
        aria-label={`${alt} photos`}
      >
        {images.map((src, index) => (
          <div key={`${src}-${index}`} className={styles.slide}>
            <img
              src={src}
              alt={`${alt} (${index + 1} of ${images.length})`}
              loading="lazy"
              decoding="async"
              className={`${styles.image} ${imageClassName}`.trim()}
              onClick={onPhotoClick ? () => onPhotoClick(index, images) : undefined}
              style={{ cursor: onPhotoClick ? 'zoom-in' : 'default' }}
            />
          </div>
        ))}
      </div>

      {showGradient && <div className={styles.gradient} />}

      {safeIndex > 0 && (
        <button
          type="button"
          className={`${styles.navBtn} ${styles.prevBtn}`}
          onClick={(e) => scrollToIndex(safeIndex - 1, e)}
          aria-label="Previous photo"
        >
          ‹
        </button>
      )}

      {safeIndex < images.length - 1 && (
        <button
          type="button"
          className={`${styles.navBtn} ${styles.nextBtn}`}
          onClick={(e) => scrollToIndex(safeIndex + 1, e)}
          aria-label="Next photo"
        >
          ›
        </button>
      )}

      <div className={styles.dots} aria-label="Photo pagination">
        {images.map((_, index) => (
          <button
            key={index}
            type="button"
            className={`${styles.dot} ${index === safeIndex ? styles.dotActive : ''}`}
            onClick={(e) => scrollToIndex(index, e)}
            aria-label={`View photo ${index + 1}`}
            aria-current={index === safeIndex ? 'true' : undefined}
          />
        ))}
      </div>
    </div>
  );
}
