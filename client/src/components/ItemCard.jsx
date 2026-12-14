import styles from './ItemCard.module.css';
import { useAuth } from '../context/AuthContext';
import ItemPhotoCarousel from './ItemPhotoCarousel';

export default function ItemCard({ item, actions, children, onPhotoClick }) {
  const { user } = useAuth();
  const showPrice = user?.role === 'manager';
  const { name, description, total_quantity, category, photo_url, photo_url_2, is_active, price } = item;
  const photos = [photo_url, photo_url_2].filter(Boolean);

  return (
    <div className={styles.card}>
      <div className={styles.imageContainer}>
        {is_active === false && (
          <div className={styles.inactiveOverlay}>
            <span className={styles.inactiveBadge}>Inactive</span>
          </div>
        )}
        <ItemPhotoCarousel
          photos={photos}
          alt={name}
          onPhotoClick={onPhotoClick}
          imageClassName={styles.image}
          showGradient
          placeholder={
            <div className={styles.placeholderImage}>
              <span>📦</span>
              <span className={styles.placeholderText}>{category || 'Item'}</span>
            </div>
          }
        />
      </div>

      <div className={styles.content}>
        {category && (
          <div className={styles.categoryRow} dir="auto">
            <span className={styles.categoryChip}>{category}</span>
          </div>
        )}
        <h3 className={styles.title} dir="auto">{name}</h3>
        <p className={styles.description} dir="auto">{description || 'No description provided.'}</p>

        <div className={styles.infoRowGroup}>
          <div className={styles.infoRow}>
            <span className={styles.qtyLabel}>Total Stock</span>
            <span className={styles.qtyValue}>{total_quantity} units</span>
          </div>
          {showPrice && (
            <div className={styles.infoRow}>
              <span className={styles.qtyLabel}>Price</span>
              <span className={styles.qtyValue}>${price?.toFixed(2) ?? '0.00'}</span>
            </div>
          )}
        </div>

        {children && <div>{children}</div>}
        {actions && <div className={styles.actions}>{actions}</div>}
      </div>
    </div>
  );
}
