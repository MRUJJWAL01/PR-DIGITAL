const express = require('express');
const { supabase } = require('../config/supabase');
const { authenticateToken, requireRole } = require('../middleware/auth');

const router = express.Router();

// Get all artists
router.get('/', authenticateToken, async (req, res) => {
  try {
    const { page = 1, limit = 10, search } = req.query;
    const offset = (page - 1) * limit;

    let query = supabase
      .from('artists')
      .select('*', { count: 'exact' })
      .order('name', { ascending: true });

    if (search) {
      query = query.ilike('name', `%${search}%`);
    }

    query = query.range(offset, offset + limit - 1);

    const { data: artists, error, count } = await query;

    if (error) {
      return res.status(400).json({ error: 'Failed to fetch artists' });
    }

    res.json({
      artists,
      pagination: {
        page: parseInt(page),
        limit: parseInt(limit),
        total: count,
        pages: Math.ceil(count / limit)
      }
    });
  } catch (error) {
    console.error('Get artists error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Get single artist by ID
router.get('/:id', authenticateToken, async (req, res) => {
  try {
    const { id } = req.params;

    const { data: artist, error } = await supabase
      .from('artists')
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

    if (error || !artist) {
      return res.status(404).json({ error: 'Artist not found' });
    }

    res.json({ artist });
  } catch (error) {
    console.error('Get artist error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Create new artist
router.post('/', 
  authenticateToken, 
  requireRole(['admin', 'manager']), 
  async (req, res) => {
    try {
      const { name, bio, email, phone, social_links } = req.body;

      if (!name) {
        return res.status(400).json({ error: 'Artist name is required' });
      }

      // Check if artist already exists
      const { data: existingArtist } = await supabase
        .from('artists')
        .select('id')
        .eq('name', name)
        .single();

      if (existingArtist) {
        return res.status(400).json({ error: 'Artist with this name already exists' });
      }

      const { data: artist, error } = await supabase
        .from('artists')
        .insert([{
          name,
          bio,
          email,
          phone,
          social_links,
          created_by: req.user.id
        }])
        .select()
        .single();

      if (error) {
        return res.status(400).json({ error: 'Failed to create artist' });
      }

      res.status(201).json({
        message: 'Artist created successfully',
        artist
      });
    } catch (error) {
      console.error('Create artist error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }
);

// Update artist
router.put('/:id', 
  authenticateToken, 
  requireRole(['admin', 'manager']), 
  async (req, res) => {
    try {
      const { id } = req.params;
      const { name, bio, email, phone, social_links } = req.body;

      const updateData = {
        updated_at: new Date().toISOString()
      };

      if (name) updateData.name = name;
      if (bio) updateData.bio = bio;
      if (email) updateData.email = email;
      if (phone) updateData.phone = phone;
      if (social_links) updateData.social_links = social_links;

      const { data: artist, error } = await supabase
        .from('artists')
        .update(updateData)
        .eq('id', id)
        .select()
        .single();

      if (error) {
        return res.status(400).json({ error: 'Failed to update artist' });
      }

      res.json({
        message: 'Artist updated successfully',
        artist
      });
    } catch (error) {
      console.error('Update artist error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }
);

// Delete artist
router.delete('/:id', 
  authenticateToken, 
  requireRole(['admin']), 
  async (req, res) => {
    try {
      const { id } = req.params;

      // Check if artist has releases
      const { data: releases } = await supabase
        .from('releases')
        .select('id')
        .eq('artist_id', id)
        .limit(1);

      if (releases && releases.length > 0) {
        return res.status(400).json({ 
          error: 'Cannot delete artist with existing releases' 
        });
      }

      const { error } = await supabase
        .from('artists')
        .delete()
        .eq('id', id);

      if (error) {
        return res.status(400).json({ error: 'Failed to delete artist' });
      }

      res.json({ message: 'Artist deleted successfully' });
    } catch (error) {
      console.error('Delete artist error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }
);

module.exports = router;