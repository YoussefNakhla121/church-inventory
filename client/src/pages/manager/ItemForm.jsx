import { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import imageCompression from 'browser-image-compression';
import { getItemsAll, createItem, updateItem } from '../../api/items';
import styles from './ItemForm.module.css';

const CUSTOM_CATEGORY_VALUE = '__custom__';

export default function ItemForm() {
  const { id } = useParams();
  const navigate = useNavigate();
  const isEditMode = !!id;

  const [name, setName] = useState('');
  const [category, setCategory] = useState('');
  const [categories, setCategories] = useState([]);
  const [isCustomCategory, setIsCustomCategory] = useState(false);
  const [description, setDescription] = useState('');
  const [totalQuantity, setTotalQuantity] = useState(1);
  const [price, setPrice] = useState('');
  const [photo, setPhoto] = useState(null);
  const [photoPreview, setPhotoPreview] = useState('');
  const [removePhoto, setRemovePhoto] = useState(false);
  const [photo2, setPhoto2] = useState(null);
  const [photo2Preview, setPhoto2Preview] = useState('');
  const [removePhoto2, setRemovePhoto2] = useState(false);

  const photoInputRef = useRef(null);
  const photo2InputRef = useRef(null);

  const [loading, setLoading] = useState(false);
  const [fetching, setFetching] = useState(isEditMode);
  const [error, setError] = useState(null);
  const [compressing, setCompressing] = useState(false);

  useEffect(() => {
    const fetchCatalog = async () => {
      try {
        if (isEditMode) setFetching(true);
        const response = await getItemsAll();
        const allItems = response.data || [];
        const uniqueCategories = [...new Set(allItems.map((item) => item.category).filter(Boolean))];
        setCategories(uniqueCategories);

        if (isEditMode) {
          const found = allItems.find((item) => item.id === id);

          if (!found) {
            setError('Item not found in database catalog.');
          } else {
            setName(found.name || '');
            setCategory(found.category || '');
            setDescription(found.description || '');
            setTotalQuantity(found.total_quantity || 1);
            setPrice(found.price !== undefined && found.price !== null ? String(found.price) : '');
            if (found.photo_url) {
              setPhotoPreview(found.photo_url);
            }
            if (found.photo_url_2) {
              setPhoto2Preview(found.photo_url_2);
            }
          }
        }
      } catch (err) {
        console.error('Failed to load item:', err);
        if (isEditMode) {
          setError('Could not load item details. Please try again.');
        }
      } finally {
        if (isEditMode) setFetching(false);
      }
    };
    fetchCatalog();
  }, [id, isEditMode]);

  const handleCategorySelectChange = (e) => {
    const val = e.target.value;
    if (val === CUSTOM_CATEGORY_VALUE) {
      setIsCustomCategory(true);
      setCategory('');
    } else {
      setIsCustomCategory(false);
      setCategory(val);
    }
  };

  const handlePhotoChange = (e, slot) => {
    const file = e.target.files[0];
    if (!file) return;
    const previewUrl = URL.createObjectURL(file);
    if (slot === 1) {
      setPhoto(file);
      setPhotoPreview(previewUrl);
      setRemovePhoto(false);
    } else {
      setPhoto2(file);
      setPhoto2Preview(previewUrl);
      setRemovePhoto2(false);
    }
  };

  const handleRemovePhoto = (slot) => {
    if (slot === 1) {
      setPhoto(null);
      setPhotoPreview('');
      setRemovePhoto(isEditMode);
      if (photoInputRef.current) photoInputRef.current.value = '';
    } else {
      setPhoto2(null);
      setPhoto2Preview('');
      setRemovePhoto2(isEditMode);
      if (photo2InputRef.current) photo2InputRef.current.value = '';
    }
  };

  const compressPhotoIfNeeded = async (file) => {
    if (!file) return null;
    try {
      const options = {
        maxSizeMB: 0.3, // 300 KB limit
        maxWidthOrHeight: 800, // max 800px width or height
        useWebWorker: true,
      };
      const compressed = await imageCompression(file, options);
      return new File([compressed], file.name, {
        type: file.type,
        lastModified: Date.now(),
      });
    } catch (compErr) {
      console.warn('Image compression failed, proceeding with original file:', compErr);
      return file;
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!name.trim() || totalQuantity < 1) return;

    try {
      setLoading(true);
      setError(null);

      let fileToUpload = photo;
      let file2ToUpload = photo2;

      if (photo || photo2) {
        try {
          setCompressing(true);
          [fileToUpload, file2ToUpload] = await Promise.all([
            compressPhotoIfNeeded(photo),
            compressPhotoIfNeeded(photo2),
          ]);
        } finally {
          setCompressing(false);
        }
      }

      // Build FormData payload
      const normalizedPrice = price === '' ? 0 : parseFloat(price);
      if (price !== '' && (Number.isNaN(normalizedPrice) || normalizedPrice < 0)) {
        setError('Price must be a valid number equal to or greater than zero.');
        setLoading(false);
        return;
      }

      const formData = new FormData();
      formData.append('name', name.trim());
      formData.append('category', category.trim() || '');
      formData.append('description', description.trim() || '');
      formData.append('total_quantity', totalQuantity.toString());
      formData.append('price', normalizedPrice.toString());

      if (fileToUpload) {
        formData.append('photo', fileToUpload);
      } else if (isEditMode && removePhoto) {
        formData.append('remove_photo', 'true');
      }

      if (file2ToUpload) {
        formData.append('photo_2', file2ToUpload);
      } else if (isEditMode && removePhoto2) {
        formData.append('remove_photo_2', 'true');
      }

      if (isEditMode) {
        await updateItem(id, formData);
      } else {
        await createItem(formData);
      }

      // Redirect back to management index
      navigate('/manager/items');
    } catch (err) {
      console.error('Item save failed:', err);
      setError(
        err.response?.data?.error ||
          'Failed to save item. Please verify values and file format.'
      );
    } finally {
      setLoading(false);
    }
  };

  if (fetching) {
    return <div className={styles.loading}>Loading item details...</div>;
  }

  return (
    <div className={styles.container}>
      <div>
        <Link to="/manager/items" className={styles.backLink}>
          &larr; Back to Catalog Management
        </Link>
      </div>

      <div className={styles.header}>
        <h1 className={styles.title}>
          {isEditMode ? 'Edit Inventory Item' : 'Add New Item'}
        </h1>
        <p className={styles.subtitle}>
          {isEditMode
            ? 'Modify the item properties, category, total stock, or upload a new photo.'
            : 'Register a new physical item in the church reservation catalog.'}
        </p>
      </div>

      {error && <div className={styles.error}>{error}</div>}

      <div className={styles.card}>
        <form onSubmit={handleSubmit} className={styles.form}>
          <div className={styles.inputGroup}>
            <label className={styles.label} htmlFor="name">
              Item Name *
            </label>
            <input
              id="name"
              type="text"
              dir="auto"
              className={styles.input}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Projector, Plastic Chairs"
              required
              disabled={loading}
            />
          </div>

          <div className={styles.inputGroup}>
            <label className={styles.label} htmlFor="category">
              Category
            </label>
            <select
              id="category"
              dir="auto"
              className={styles.input}
              value={isCustomCategory ? CUSTOM_CATEGORY_VALUE : category}
              onChange={handleCategorySelectChange}
              disabled={loading}
            >
              <option value="">No Category</option>
              {categories.map((cat) => (
                <option key={cat} value={cat} dir="auto">{cat}</option>
              ))}
              <option value={CUSTOM_CATEGORY_VALUE}>+ Add new category...</option>
            </select>
            {isCustomCategory && (
              <input
                type="text"
                dir="auto"
                className={styles.input}
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                placeholder="Enter new category name..."
                disabled={loading}
                autoFocus
              />
            )}
          </div>

          <div className={styles.inputGroup}>
            <label className={styles.label} htmlFor="totalQuantity">
              Total Stock Quantity *
            </label>
            <input
              id="totalQuantity"
              type="number"
              min="1"
              className={styles.input}
              value={totalQuantity}
              onChange={(e) => setTotalQuantity(parseInt(e.target.value, 10) || 1)}
              required
              disabled={loading}
            />
          </div>

          <div className={styles.inputGroup}>
            <label className={styles.label} htmlFor="price">
              Price (EGP)
            </label>
            <input
              id="price"
              name="price"
              type="number"
              min="0"
              step="1"
              className={styles.input}
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              placeholder="0.00"
              disabled={loading}
            />
          </div>

          <div className={styles.inputGroup}>
            <label className={styles.label} htmlFor="description">
              Description / Notes
            </label>
            <textarea
              id="description"
              dir="auto"
              className={styles.textarea}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Provide item specs, storage location details, or other notes..."
              disabled={loading}
            />
          </div>

          <div className={styles.photoGrid}>
            <div className={styles.inputGroup}>
              <label className={styles.label} htmlFor="photo">
                Item Photo 1 (Optional)
              </label>
              <input
                ref={photoInputRef}
                id="photo"
                type="file"
                accept="image/*"
                onChange={(e) => handlePhotoChange(e, 1)}
                disabled={loading}
              />
              {photoPreview && (
                <div className={styles.photoPreviewBox}>
                  <img
                    src={photoPreview}
                    alt="Item Photo 1 Preview"
                    className={styles.photoPreview}
                  />
                  <button
                    type="button"
                    className={styles.removePhotoBtn}
                    onClick={() => handleRemovePhoto(1)}
                    disabled={loading}
                  >
                    Remove photo
                  </button>
                </div>
              )}
            </div>

            <div className={styles.inputGroup}>
              <label className={styles.label} htmlFor="photo_2">
                Item Photo 2 (Optional)
              </label>
              <input
                ref={photo2InputRef}
                id="photo_2"
                type="file"
                accept="image/*"
                onChange={(e) => handlePhotoChange(e, 2)}
                disabled={loading}
              />
              {photo2Preview && (
                <div className={styles.photoPreviewBox}>
                  <img
                    src={photo2Preview}
                    alt="Item Photo 2 Preview"
                    className={styles.photoPreview}
                  />
                  <button
                    type="button"
                    className={styles.removePhotoBtn}
                    onClick={() => handleRemovePhoto(2)}
                    disabled={loading}
                  >
                    Remove photo
                  </button>
                </div>
              )}
            </div>
          </div>
          {(photoPreview || photo2Preview) && (
            <span className={styles.compressionNote}>
              Images will be compressed under 300KB automatically before upload.
            </span>
          )}

          <div className={styles.actions}>
            <button
              type="button"
              className={styles.cancelBtn}
              onClick={() => navigate('/manager/items')}
              disabled={loading}
            >
              Cancel
            </button>
            <button
              type="submit"
              className={styles.submitBtn}
              disabled={loading || compressing}
            >
              {compressing
                ? 'Compressing Image...'
                : loading
                ? 'Saving Item...'
                : isEditMode
                ? 'Save Changes'
                : 'Add Item'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
