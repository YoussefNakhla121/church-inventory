const supabase = require('../config/supabase');
const { collisionBounds } = require('../utils/booking');
const { uploadToStorage, withPhotoUrl, removeFromStorage } = require('../utils/storage');
const { v4: uuidv4 } = require('uuid');
const { insertItem, validateItemInput } = require('../services/itemService');
const { cacheGet, cacheSet } = require('../config/redis');
const { KEYS, TTL, invalidateItems, invalidateAvailability } = require('../utils/cacheKeys');

/**
 * GET /api/items
 * Returns active items. Managers can pass ?include_inactive=true to get all items.
 */
const getItems = async (req, res) => {
  try {
    const includeInactive = req.query.include_inactive === 'true' && req.user?.role === 'manager';

    let rows = null;
    let cacheStatus = 'BYPASS';

    // Only the plain "active items" list is cached. The manager "include inactive" view always hits the DB.
    if (!includeInactive) {
      const cached = await cacheGet(KEYS.ITEMS_ACTIVE);
      if (cached !== null) {
        rows = cached;
        cacheStatus = 'HIT';
      }
    }

    if (rows === null) {
      let query = supabase
        .from('items')
        .select('*')
        .order('created_at', { ascending: false });

      if (!includeInactive) {
        query = query.eq('is_active', true);
      }

      const { data, error } = await query;
      if (error) return res.status(500).json({ error: error.message });

      rows = data || [];

      if (!includeInactive) {
        await cacheSet(KEYS.ITEMS_ACTIVE, rows, TTL.ITEMS_ACTIVE);
        cacheStatus = 'MISS';
      }
    }

    // IMPORTANT: Redis holds the full rows (with price). Strip price per role AFTER reading.
    const items = (req.user?.role === 'requester'
      ? rows.map(({ price, ...item }) => item)
      : rows).map(withPhotoUrl);

    res.set('X-Cache', cacheStatus);
    return res.status(200).json(items);
  } catch (err) {
    console.error('getItems error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
};

/**
 * GET /api/items/:id/availability?start=...&end=...
 * Returns available quantity for an item in the given time window,
 * by subtracting approved/prepared reservations from total_quantity.
 */
const getItemAvailability = async (req, res) => {
  try {
    const { id } = req.params;
    const { start, end } = req.query;

    if (!start || !end) {
      return res.status(400).json({ error: 'Query params "start" and "end" are required' });
    }

    const startTime = new Date(start);
    const endTime = new Date(end);

    if (isNaN(startTime) || isNaN(endTime)) {
      return res.status(400).json({ error: 'Invalid date format for "start" or "end"' });
    }

    if (endTime <= startTime) {
      return res.status(400).json({ error: '"end" must be after "start"' });
    }

    // Fetch the item
    const { data: item, error: itemError } = await supabase
      .from('items')
      .select('id, name, total_quantity, is_active')
      .eq('id', id)
      .maybeSingle();

    if (itemError) return res.status(500).json({ error: itemError.message });
    if (!item) return res.status(404).json({ error: 'Item not found' });

    // Sum quantities already reserved in overlapping approved/prepared requests
    const { data: reservedRows, error: reservedError } = await supabase
      .from('request_items')
      .select(`
        quantity_requested,
        requests!inner (
          status,
          start_time,
          end_time
        )
      `)
      .eq('item_id', id)
      .in('requests.status', ['approved', 'prepared'])
      // includes the 30-minute return buffer around every booking
      .lt('requests.start_time', collisionBounds(startTime, endTime).startBefore)
      .gt('requests.end_time', collisionBounds(startTime, endTime).endAfter);

    if (reservedError) return res.status(500).json({ error: reservedError.message });

    const totalReserved = (reservedRows || []).reduce(
      (sum, row) => sum + row.quantity_requested,
      0
    );

    const available = Math.max(0, item.total_quantity - totalReserved);

    return res.status(200).json({
      item_id: item.id,
      item_name: item.name,
      total_quantity: item.total_quantity,
      reserved_in_window: totalReserved,
      available_in_window: available,
    });
  } catch (err) {
    console.error('getItemAvailability error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
};

/**
 * GET /api/items/availability?start=...&end=...
 * Returns available quantities for all active items in the given time window.
 */
const getItemsAvailability = async (req, res) => {
  try {
    const { start, end } = req.query;

    if (!start || !end) {
      return res.status(400).json({ error: 'Query params "start" and "end" are required' });
    }

    const startTime = new Date(start);
    const endTime = new Date(end);

    if (isNaN(startTime) || isNaN(endTime)) {
      return res.status(400).json({ error: 'Invalid date format for "start" or "end"' });
    }

    if (endTime <= startTime) {
      return res.status(400).json({ error: '"end" must be after "start"' });
    }

    const pageSize = 1000;
    // includes the 30-minute return buffer around every booking
    const { startBefore: endIso, endAfter: startIso } = collisionBounds(startTime, endTime);

    const [itemsResult, reservedRows] = await Promise.all([
      supabase
        .from('items')
        .select('id, total_quantity')
        .eq('is_active', true),
      (async () => {
        const rows = [];
        let offset = 0;

        while (true) {
          const { data, error } = await supabase
            .from('request_items')
            .select('item_id, quantity_requested, requests!inner()')
            .in('requests.status', ['approved', 'prepared'])
            .lt('requests.start_time', endIso)
            .gt('requests.end_time', startIso)
            .range(offset, offset + pageSize - 1);

          if (error) throw error;

          rows.push(...(data || []));
          if (!data || data.length < pageSize) break;
          offset += pageSize;
        }

        return rows;
      })(),
    ]);

    if (itemsResult.error) {
      return res.status(500).json({ error: itemsResult.error.message });
    }

    const reservedByItem = (reservedRows || []).reduce((totals, row) => {
      totals[row.item_id] = (totals[row.item_id] || 0) + row.quantity_requested;
      return totals;
    }, {});

    const availability = (itemsResult.data || []).reduce((result, item) => {
      result[item.id] = Math.max(0, item.total_quantity - (reservedByItem[item.id] || 0));
      return result;
    }, {});

    return res.status(200).json({ availability });
  } catch (err) {
    console.error('getItemsAvailability error:', err);
    return res.status(500).json({ error: err.message || 'Internal server error' });
  }
};

/**
 * GET /api/items/:id/condition-history
 * Manager only. Returns all condition reports for an item,
 * joined with request and reporter info.
 */
const getItemConditionHistory = async (req, res) => {
  try {
    const { id } = req.params;

    const { data: item, error: itemError } = await supabase
      .from('items')
      .select('id')
      .eq('id', id)
      .maybeSingle();

    if (itemError) return res.status(500).json({ error: itemError.message });
    if (!item) return res.status(404).json({ error: 'Item not found' });

    const { data, error } = await supabase
      .from('item_condition_reports')
      .select(`
        id,
        condition,
        notes,
        reported_at,
        requests (
          id,
          start_time,
          end_time
        ),
        reporter:users!item_condition_reports_reported_by_fkey (
          id,
          full_name,
          gmail
        )
      `)
      .eq('item_id', id)
      .order('reported_at', { ascending: false });

    if (error) return res.status(500).json({ error: error.message });

    return res.status(200).json(data);
  } catch (err) {
    console.error('getItemConditionHistory error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
};

const uploadItemPhoto = async (file) => {
  if (!file) return null;
  const ext = file.originalname.split('.').pop();
  const filename = `${uuidv4()}.${ext}`;
  return uploadToStorage(file.buffer, filename, file.mimetype);
};

const cleanupOldPhoto = async (oldPhoto) => {
  if (!oldPhoto) return;
  try {
    await removeFromStorage(oldPhoto);
  } catch (storageError) {
    console.error('Failed to remove replaced item photo:', storageError);
  }
};

/**
 * POST /api/items
 * Manager only. Creates a new item.
 * Accepts optional multipart 'photo' and 'photo_2' files.
 */
const createItem = async (req, res) => {
  try {
    const { name, description, total_quantity, category, price } = req.body;

    const { qty, priceValue } = validateItemInput({ name, total_quantity, price });

    const photoFile = req.files?.photo?.[0] || req.file;
    const photoFile2 = req.files?.photo_2?.[0];

    const [photo_url, photo_url_2] = await Promise.all([
      uploadItemPhoto(photoFile),
      uploadItemPhoto(photoFile2),
    ]);

    const data = await insertItem({
      name,
      description,
      total_quantity: qty,
      category,
      price: priceValue,
      photo_url,
      photo_url_2,
    });

    return res.status(201).json(withPhotoUrl(data));
  } catch (err) {
    console.error('createItem error:', err);
    if (err.statusCode) return res.status(err.statusCode).json({ error: err.message });
    return res.status(500).json({ error: err.message || 'Internal server error' });
  }
};

/**
 * PATCH /api/items/:id
 * Manager only. Updates any item fields.
 * Accepts optional new 'photo' and 'photo_2' files, or 'remove_photo' / 'remove_photo_2' flags.
 */
const updateItem = async (req, res) => {
  try {
    const { id } = req.params;
    const { name, description, total_quantity, category, price } = req.body;

    // Verify item exists
    const { data: existing, error: lookupError } = await supabase
      .from('items')
      .select('id, photo_url, photo_url_2')
      .eq('id', id)
      .maybeSingle();

    if (lookupError) return res.status(500).json({ error: lookupError.message });
    if (!existing) return res.status(404).json({ error: 'Item not found' });

    const updates = {};
    const oldPhotosToRemove = [];

    if (name !== undefined) updates.name = name;
    if (description !== undefined) updates.description = description;
    if (category !== undefined) updates.category = category;

    if (total_quantity !== undefined) {
      const qty = parseInt(total_quantity, 10);
      if (isNaN(qty) || qty < 1) {
        return res.status(400).json({ error: 'total_quantity must be an integer >= 1' });
      }
      updates.total_quantity = qty;
    }

    if (price !== undefined) {
      const priceValue = price === '' ? 0 : parseFloat(price);
      if (isNaN(priceValue) || priceValue < 0) {
        return res.status(400).json({ error: 'price must be a number equal to or greater than 0' });
      }
      updates.price = priceValue;
    }

    const photoFile = req.files?.photo?.[0] || req.file;
    const photoFile2 = req.files?.photo_2?.[0];
    const removePhoto = req.body.remove_photo === 'true' || req.body.remove_photo === true;
    const removePhoto2 = req.body.remove_photo_2 === 'true' || req.body.remove_photo_2 === true;

    if (photoFile) {
      updates.photo_url = await uploadItemPhoto(photoFile);
      if (existing.photo_url) oldPhotosToRemove.push(existing.photo_url);
    } else if (removePhoto) {
      updates.photo_url = null;
      if (existing.photo_url) oldPhotosToRemove.push(existing.photo_url);
    }

    if (photoFile2) {
      updates.photo_url_2 = await uploadItemPhoto(photoFile2);
      if (existing.photo_url_2) oldPhotosToRemove.push(existing.photo_url_2);
    } else if (removePhoto2) {
      updates.photo_url_2 = null;
      if (existing.photo_url_2) oldPhotosToRemove.push(existing.photo_url_2);
    }

    if (Object.keys(updates).length === 0) {
      return res.status(400).json({ error: 'No fields provided to update' });
    }

    const { data, error } = await supabase
      .from('items')
      .update(updates)
      .eq('id', id)
      .select()
      .single();

    if (error) return res.status(500).json({ error: error.message });

    await Promise.all([invalidateItems(), invalidateAvailability()]);
    await Promise.all(oldPhotosToRemove.map(cleanupOldPhoto));

    return res.status(200).json(withPhotoUrl(data));
  } catch (err) {
    console.error('updateItem error:', err);
    return res.status(500).json({ error: err.message || 'Internal server error' });
  }
};

/**
 * PATCH /api/items/:id/deactivate
 * Manager only. Soft-deletes an item (is_active = false).
 */
const deactivateItem = async (req, res) => {
  try {
    const { id } = req.params;

    const { data: existing, error: lookupError } = await supabase
      .from('items')
      .select('id, is_active')
      .eq('id', id)
      .maybeSingle();

    if (lookupError) return res.status(500).json({ error: lookupError.message });
    if (!existing) return res.status(404).json({ error: 'Item not found' });
    if (!existing.is_active) {
      return res.status(400).json({ error: 'Item is already inactive' });
    }

    const { data, error } = await supabase
      .from('items')
      .update({ is_active: false })
      .eq('id', id)
      .select()
      .single();

    if (error) return res.status(500).json({ error: error.message });

    await Promise.all([invalidateItems(), invalidateAvailability()]);

    return res.status(200).json(withPhotoUrl(data));
  } catch (err) {
    console.error('deactivateItem error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
};

/**
 * PATCH /api/items/:id/reactivate
 * Manager only. Restores a deactivated item (is_active = true).
 */
const reactivateItem = async (req, res) => {
  try {
    const { id } = req.params;

    const { data: existing, error: lookupError } = await supabase
      .from('items')
      .select('id, is_active')
      .eq('id', id)
      .maybeSingle();

    if (lookupError) return res.status(500).json({ error: lookupError.message });
    if (!existing) return res.status(404).json({ error: 'Item not found' });
    if (existing.is_active) {
      return res.status(400).json({ error: 'Item is already active' });
    }

    const { data, error } = await supabase
      .from('items')
      .update({ is_active: true })
      .eq('id', id)
      .select()
      .single();

    if (error) return res.status(500).json({ error: error.message });

    await Promise.all([invalidateItems(), invalidateAvailability()]);

    return res.status(200).json(withPhotoUrl(data));
  } catch (err) {
    console.error('reactivateItem error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
};

module.exports = {
  getItems,
  getItemAvailability,
  getItemsAvailability,
  getItemConditionHistory,
  createItem,
  updateItem,
  deactivateItem,
  reactivateItem,
};
