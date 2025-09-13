const express = require('express');
const { supabase } = require('../config/supabase');

const router = express.Router();

// Validate UPC code uniqueness
router.post('/validate-upc', async (req, res) => {
  try {
    const { upc } = req.body;

    if (!upc) {
      return res.status(400).json({ error: 'UPC code is required' });
    }

    // Check if UPC already exists
    const { data: existingRelease } = await supabase
      .from('releases')
      .select('id, title')
      .eq('upc', upc)
      .single();

    if (existingRelease) {
      return res.json({ 
        valid: false, 
        message: `UPC code already exists for release: ${existingRelease.title}` 
      });
    }

    res.json({ valid: true, message: 'UPC code is available' });
  } catch (error) {
    console.error('UPC validation error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Get available artists for dropdown
router.get('/artists', async (req, res) => {
  try {
    const { search } = req.query;

    let query = supabase
      .from('artists')
      .select('id, name')
      .order('name', { ascending: true });

    if (search) {
      query = query.ilike('name', `%${search}%`);
    }

    const { data: artists, error } = await query.limit(50);

    if (error) {
      return res.status(400).json({ error: 'Failed to fetch artists' });
    }

    res.json({ artists });
  } catch (error) {
    console.error('Get artists error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Get available labels for dropdown
router.get('/labels', async (req, res) => {
  try {
    const { search } = req.query;

    let query = supabase
      .from('labels')
      .select('id, name')
      .order('name', { ascending: true });

    if (search) {
      query = query.ilike('name', `%${search}%`);
    }

    const { data: labels, error } = await query.limit(50);

    if (error) {
      return res.status(400).json({ error: 'Failed to fetch labels' });
    }

    res.json({ labels });
  } catch (error) {
    console.error('Get labels error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Get available genres
router.get('/genres', async (req, res) => {
  try {
    const genres = [
      'Pop', 'Rock', 'Hip Hop', 'R&B', 'Country', 'Electronic', 'Jazz', 'Classical',
      'Folk', 'Blues', 'Reggae', 'Punk', 'Metal', 'Alternative', 'Indie', 'Dance',
      'House', 'Techno', 'Trance', 'Dubstep', 'Ambient', 'World', 'Latin', 'Gospel',
      'Soundtrack', 'Comedy', 'Spoken Word', 'Children', 'Holiday', 'Other'
    ];

    res.json({ genres });
  } catch (error) {
    console.error('Get genres error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Get available languages
router.get('/languages', async (req, res) => {
  try {
    const languages = [
      { code: 'en', name: 'English' },
      { code: 'es', name: 'Spanish' },
      { code: 'fr', name: 'French' },
      { code: 'de', name: 'German' },
      { code: 'it', name: 'Italian' },
      { code: 'pt', name: 'Portuguese' },
      { code: 'ru', name: 'Russian' },
      { code: 'ja', name: 'Japanese' },
      { code: 'ko', name: 'Korean' },
      { code: 'zh', name: 'Chinese' },
      { code: 'ar', name: 'Arabic' },
      { code: 'hi', name: 'Hindi' },
      { code: 'other', name: 'Other' }
    ];

    res.json({ languages });
  } catch (error) {
    console.error('Get languages error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

module.exports = router;