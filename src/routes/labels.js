const express = require('express');
const { supabase } = require('../config/supabase');
const { authenticateToken, requireRole } = require('../middleware/auth');

const router = express.Router();

// Get all labels
router.get('/', authenticateToken, async (req, res) => {
  try {
    const { page = 1, limit = 10, search } = req.query;
    const offset = (page - 1) * limit;

    let query = supabase
      .from('labels')
      .select('*', { count: 'exact' })
      .order('name', { ascending: true });

    if (search) {
      query = query.ilike('name', `%${search}%`);
    }

    query = query.range(offset, offset + limit - 1);

    const { data: labels, error, count } = await query;

    if (error) {
      return res.status(400).json({ error: 'Failed to fetch labels' });
    }

    res.json({
      labels,
      pagination: {
        page: parseInt(page),
        limit: parseInt(limit),
        total: count,
        pages: Math.ceil(count / limit)
      }
    });
  } catch (error) {
    console.error('Get labels error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Get single label by ID
router.get('/:id', authenticateToken, async (req, res) => {
  try {
    const { id } = req.params;

    const { data: label, error } = await supabase
      .from('labels')
      .select(`
        *,
        releases (
          id,
          title,
          upc,
          status,
          release_date,
          created_at
        )
      `)
      .eq('id', id)
      .single();

    if (error || !label) {
      return res.status(404).json({ error: 'Label not found' });
    }

    res.json({ label });
  } catch (error) {
    console.error('Get label error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Create new label
router.post('/', 
  authenticateToken, 
  requireRole(['admin', 'manager']), 
  async (req, res) => {
    try {
      const { name, description, contact_email, website } = req.body;

      if (!name) {
        return res.status(400).json({ error: 'Label name is required' });
      }

      // Check if label already exists
      const { data: existingLabel } = await supabase
        .from('labels')
        .select('id')
        .eq('name', name)
        .single();

      if (existingLabel) {
        return res.status(400).json({ error: 'Label with this name already exists' });
      }

      const { data: label, error } = await supabase
        .from('labels')
        .insert([{
          name,
          description,
          contact_email,
          website,
          created_by: req.user.id
        }])
        .select()
        .single();

      if (error) {
        return res.status(400).json({ error: 'Failed to create label' });
      }

      res.status(201).json({
        message: 'Label created successfully',
        label
      });
    } catch (error) {
      console.error('Create label error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }
);

// Update label
router.put('/:id', 
  authenticateToken, 
  requireRole(['admin', 'manager']), 
  async (req, res) => {
    try {
      const { id } = req.params;
      const { name, description, contact_email, website } = req.body;

      const updateData = {
        updated_at: new Date().toISOString()
      };

      if (name) updateData.name = name;
      if (description) updateData.description = description;
      if (contact_email) updateData.contact_email = contact_email;
      if (website) updateData.website = website;

      const { data: label, error } = await supabase
        .from('labels')
        .update(updateData)
        .eq('id', id)
        .select()
        .single();

      if (error) {
        return res.status(400).json({ error: 'Failed to update label' });
      }

      res.json({
        message: 'Label updated successfully',
        label
      });
    } catch (error) {
      console.error('Update label error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }
);

// Delete label
router.delete('/:id', 
  authenticateToken, 
  requireRole(['admin']), 
  async (req, res) => {
    try {
      const { id } = req.params;

      // Check if label has releases
      const { data: releases } = await supabase
        .from('releases')
        .select('id')
        .eq('label_id', id)
        .limit(1);

      if (releases && releases.length > 0) {
        return res.status(400).json({ 
          error: 'Cannot delete label with existing releases' 
        });
      }

      const { error } = await supabase
        .from('labels')
        .delete()
        .eq('id', id);

      if (error) {
        return res.status(400).json({ error: 'Failed to delete label' });
      }

      res.json({ message: 'Label deleted successfully' });
    } catch (error) {
      console.error('Delete label error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }
);

module.exports = router;