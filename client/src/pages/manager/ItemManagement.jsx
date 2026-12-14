import { useState, useEffect, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { getItems, getItemsAll, deactivateItem, reactivateItem } from '../../api/items';
import ItemCard from '../../components/ItemCard';
import ImageLightbox from '../../components/ImageLightbox';
import styles from './ItemManagement.module.css';

export default function ItemManagement() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [showInactive, setShowInactive] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('');

  // Undo/status change tracking state
  const [successMsg, setSuccessMsg] = useState(null);
  const [lightbox, setLightbox] = useState({ isOpen: false, images: [], initialIndex: 0, alt: '' });

  const fetchItems = async () => {
    try {
      setLoading(true);
      const response = showInactive ? await getItemsAll() : await getItems();
      setItems(response.data || []);
      setError(null);
    } catch (err) {
      console.error('Failed to load items for management:', err);
      setError('Could not fetch items list. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchItems();
  }, [showInactive]);

  const handleDeactivate = async (id, name) => {
    if (!window.confirm(`Are you sure you want to deactivate "${name}"? It will no longer be available for new requests.`)) {
      return;
    }

    try {
      setError(null);
      await deactivateItem(id);
      setSuccessMsg(`"${name}" was successfully deactivated.`);

      if (showInactive) {
        setItems((prev) => prev.map((item) => item.id === id ? { ...item, is_active: false } : item));
      } else {
        setItems((prev) => prev.filter((item) => item.id !== id));
      }
    } catch (err) {
      console.error('Failed to deactivate item:', err);
      setError(err.response?.data?.error || 'Failed to deactivate item. Please try again.');
    }
  };

  const handleReactivate = async (id, name) => {
    try {
      setError(null);
      await reactivateItem(id);
      setSuccessMsg(`"${name}" has been reactivated.`);
      setItems((prev) => prev.map((item) => item.id === id ? { ...item, is_active: true } : item));
    } catch (err) {
      console.error('Failed to reactivate item:', err);
      setError(err.response?.data?.error || 'Failed to reactivate item.');
    }
  };

  const categories = useMemo(() => {
    const cats = items.map((i) => i.category).filter(Boolean);
    return [...new Set(cats)];
  }, [items]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.toLowerCase();
    return items.filter((item) => {
      const matchSearch =
        item.name.toLowerCase().includes(q) ||
        (item.description && item.description.toLowerCase().includes(q)) ||
        (item.category && item.category.toLowerCase().includes(q));
      const matchCat = !selectedCategory || item.category === selectedCategory;
      return matchSearch && matchCat;
    });
  }, [items, searchQuery, selectedCategory]);

  if (loading) {
    return (
      <div className={styles.loading}>
        <div className="spinner" />
        <span style={{ marginTop: '1rem', display: 'block' }}>Loading inventory database...</span>
      </div>
    );
  }

  return (
    <div className={styles.container}>
      <div className={styles.header}>
        <div className={styles.titleSection}>
          <h1 className={styles.title}>Inventory Management</h1>
          <p className={styles.subtitle}>Add new items, update quantities, edit specifications, or deactivate stock.</p>
        </div>
        <div className={styles.controls}>
          <label className={styles.toggleContainer}>
            <input
              type="checkbox"
              className={styles.checkbox}
              checked={showInactive}
              onChange={(e) => setShowInactive(e.target.checked)}
            />
            <span>Show Inactive Items</span>
          </label>
          <Link to="/manager/items/new" className={styles.createBtn}>
            <span>➕</span> Add New Item
          </Link>
        </div>
      </div>

      {successMsg && (
        <div className={styles.alertBar}>
          <span>{successMsg}</span>
          <button onClick={() => setSuccessMsg(null)} className={styles.closeAlertBtn}>×</button>
        </div>
      )}

      {error && <div className={styles.error}>{error}</div>}

      <div className={styles.filterBar}>
        <input
          type="text"
          dir="auto"
          className={styles.searchInput}
          placeholder="🔍 Search by name, category, or description..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
        />
        <select
          dir="auto"
          className={styles.categorySelect}
          value={selectedCategory}
          onChange={(e) => setSelectedCategory(e.target.value)}
          aria-label="Filter by category"
        >
          <option value="">All Categories</option>
          {categories.map((cat) => (
            <option key={cat} value={cat} dir="auto">{cat}</option>
          ))}
        </select>
        <span className={styles.countLabel}>
          {filteredItems.length} item{filteredItems.length !== 1 ? 's' : ''}
        </span>
      </div>

      {items.length === 0 ? (
        <div className={styles.noItems}>
          <h3>No items found.</h3>
          <p>Click "Add New Item" to create your first item entry.</p>
        </div>
      ) : filteredItems.length === 0 ? (
        <div className={styles.noItems}>
          <h3>No items match your filters.</h3>
          <p>Try clearing your search query or selecting a different category.</p>
        </div>
      ) : (
        <div className={styles.grid}>
          {filteredItems.map((item) => (
            <ItemCard
              key={item.id}
              item={item}
              onPhotoClick={(index, photos) =>
                setLightbox({ isOpen: true, images: photos, initialIndex: index, alt: item.name })
              }
              actions={
                <div className={styles.cardActionGroup}>
                  <div className={styles.cardRow}>
                    <Link to={`/manager/items/${item.id}/edit`} className={styles.editBtn}>
                      Edit Item
                    </Link>
                    {item.is_active !== false ? (
                      <button
                        onClick={() => handleDeactivate(item.id, item.name)}
                        className={styles.deactivateBtn}
                      >
                        Deactivate
                      </button>
                    ) : (
                      <button
                        onClick={() => handleReactivate(item.id, item.name)}
                        className={styles.activateBtn}
                      >
                        Activate
                      </button>
                    )}
                  </div>
                  <Link to={`/manager/items/${item.id}/history`} className={styles.historyBtn}>
                    📜 View Condition History
                  </Link>
                </div>
              }
            />
          ))}
        </div>
      )}

      <ImageLightbox
        images={lightbox.images}
        initialIndex={lightbox.initialIndex}
        alt={lightbox.alt}
        isOpen={lightbox.isOpen}
        onClose={() => setLightbox({ isOpen: false, images: [], initialIndex: 0, alt: '' })}
      />
    </div>
  );
}
