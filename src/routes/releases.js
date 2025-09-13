const express = require('express');
const { supabase } = require('../config/supabase');
const { authenticateToken, requireRole } = require('../middleware/auth');
const upload = require('../middleware/upload');

const router = express.Router();

// Get all releases with pagination and filtering
router.get('/', authenticateToken, async (req, res) => {
  try {
    const { 
      page = 1, 
      limit = 10, 
      status, 
      artist_id, 
      label_id,
      search 
    } = req.query;

    const offset = (page - 1) * limit;

    let query = supabase
      .from('releases')
      .select(`
        *,
        artists (
          id,
          name,
          bio
        ),
        labels (
          id,
          name,
          description
        )
      `)
      .order('created_at', { ascending: false });

    // Apply filters
    if (status) {
      query = query.eq('status', status);
    }
    if (artist_id) {
      query = query.eq('artist_id', artist_id);
    }
    if (label_id) {
      query = query.eq('label_id', label_id);
    }
    if (search) {
      query = query.or(`title.ilike.%${search}%,upc.ilike.%${search}%`);
    }

    // Apply pagination
    query = query.range(offset, offset + limit - 1);

    const { data: releases, error, count } = await query;

    if (error) {
      return res.status(400).json({ error: 'Failed to fetch releases' });
    }

    res.json({
      releases,
      pagination: {
        page: parseInt(page),
        limit: parseInt(limit),
        total: count,
        pages: Math.ceil(count / limit)
      }
    });
  } catch (error) {
    console.error('Get releases error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Get single release by ID
router.get('/:id', authenticateToken, async (req, res) => {
  try {
    const { id } = req.params;

    const { data: release, error } = await supabase
      .from('releases')
      .select(`
        *,
        artists (
          id,
          name,
          bio
        ),
        labels (
          id,
          name,
          description
        )
      `)
      .eq('id', id)
      .single();

    if (error || !release) {
      return res.status(404).json({ error: 'Release not found' });
    }

    res.json({ release });
  } catch (error) {
    console.error('Get release error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Create new release
router.post('/', 
  authenticateToken, 
  requireRole(['admin', 'manager']),
  upload.fields([
    { name: 'coverArt', maxCount: 1 },
    { name: 'audioFile', maxCount: 1 }
  ]),
  async (req, res) => {
    try {
      const {
        title,
        artist_id,
        label_id,
        upc,
        genre,
        release_date,
        description
      } = req.body;

      // Validate required fields
      if (!title || !artist_id || !upc) {
        return res.status(400).json({ 
          error: 'Title, artist_id, and UPC are required' 
        });
      }

      // Check if UPC already exists
      const { data: existingRelease } = await supabase
        .from('releases')
        .select('id')
        .eq('upc', upc)
        .single();

      if (existingRelease) {
        return res.status(400).json({ error: 'UPC already exists' });
      }

      // Handle file uploads
      let coverArtUrl = null;
      let audioFileUrl = null;

      if (req.files?.coverArt?.[0]) {
        coverArtUrl = `/uploads/covers/${req.files.coverArt[0].filename}`;
      }

      if (req.files?.audioFile?.[0]) {
        audioFileUrl = `/uploads/audio/${req.files.audioFile[0].filename}`;
      }

      // Create release
      const { data: release, error } = await supabase
        .from('releases')
        .insert([{
          title,
          artist_id,
          label_id,
          upc,
          genre,
          release_date,
          description,
          cover_art_url: coverArtUrl,
          audio_file_url: audioFileUrl,
          status: 'pending',
          created_by: req.user.id
        }])
        .select(`
          *,
          artists (
            id,
            name,
            bio
          ),
          labels (
            id,
            name,
            description
          )
        `)
        .single();

      if (error) {
        return res.status(400).json({ error: 'Failed to create release' });
      }

      res.status(201).json({
        message: 'Release created successfully',
        release
      });
    } catch (error) {
      console.error('Create release error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }
);

// Update release
router.put('/:id', 
  authenticateToken, 
  requireRole(['admin', 'manager']),
  upload.fields([
    { name: 'coverArt', maxCount: 1 },
    { name: 'audioFile', maxCount: 1 }
  ]),
  async (req, res) => {
    try {
      const { id } = req.params;
      const {
        title,
        artist_id,
        label_id,
        upc,
        genre,
        release_date,
        description,
        status
      } = req.body;

      // Check if release exists
      const { data: existingRelease, error: fetchError } = await supabase
        .from('releases')
        .select('*')
        .eq('id', id)
        .single();

      if (fetchError || !existingRelease) {
        return res.status(404).json({ error: 'Release not found' });
      }

      // Prepare update data
      const updateData = {
        updated_at: new Date().toISOString()
      };

      if (title) updateData.title = title;
      if (artist_id) updateData.artist_id = artist_id;
      if (label_id) updateData.label_id = label_id;
      if (upc) updateData.upc = upc;
      if (genre) updateData.genre = genre;
      if (release_date) updateData.release_date = release_date;
      if (description) updateData.description = description;
      if (status) updateData.status = status;

      // Handle file uploads
      if (req.files?.coverArt?.[0]) {
        updateData.cover_art_url = `/uploads/covers/${req.files.coverArt[0].filename}`;
      }

      if (req.files?.audioFile?.[0]) {
        updateData.audio_file_url = `/uploads/audio/${req.files.audioFile[0].filename}`;
      }

      // Update release
      const { data: release, error } = await supabase
        .from('releases')
        .update(updateData)
        .eq('id', id)
        .select(`
          *,
          artists (
            id,
            name,
            bio
          ),
          labels (
            id,
            name,
            description
          )
        `)
        .single();

      if (error) {
        return res.status(400).json({ error: 'Failed to update release' });
      }

      res.json({
        message: 'Release updated successfully',
        release
      });
    } catch (error) {
      console.error('Update release error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }
);

// Delete release
router.delete('/:id', 
  authenticateToken, 
  requireRole(['admin']), 
  async (req, res) => {
    try {
      const { id } = req.params;

      const { error } = await supabase
        .from('releases')
        .delete()
        .eq('id', id);

      if (error) {
        return res.status(400).json({ error: 'Failed to delete release' });
      }

      res.json({ message: 'Release deleted successfully' });
    } catch (error) {
      console.error('Delete release error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }
);

// Update release status
router.patch('/:id/status', 
  authenticateToken, 
  requireRole(['admin', 'manager']), 
  async (req, res) => {
    try {
      const { id } = req.params;
      const { status } = req.body;

      const validStatuses = ['pending', 'approved', 'delivered', 'takedown', 'rejected'];
      if (!validStatuses.includes(status)) {
        return res.status(400).json({ 
          error: 'Invalid status. Must be one of: ' + validStatuses.join(', ') 
        });
      }

      const updateData = { 
        status,
        updated_at: new Date().toISOString()
      };

      if (status === 'approved') {
        updateData.approved_at = new Date().toISOString();
        updateData.approved_by = req.user.id;
      }

      const { data: release, error } = await supabase
        .from('releases')
        .update(updateData)
        .eq('id', id)
        .select()
        .single();

      if (error) {
        return res.status(400).json({ error: 'Failed to update release status' });
      }

      res.json({
        message: 'Release status updated successfully',
        release
      });
    } catch (error) {
      console.error('Update status error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }
);

module.exports = router;