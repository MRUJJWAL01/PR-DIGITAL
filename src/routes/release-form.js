const express = require('express');
const { supabase } = require('../config/supabase');
const { authenticateToken, requireRole } = require('../middleware/auth');
const upload = require('../middleware/upload');

const router = express.Router();

// Create new release with comprehensive form data
router.post('/create', 
  authenticateToken,
  upload.fields([
    { name: 'trackFile', maxCount: 1 },
    { name: 'coverArt', maxCount: 1 }
  ]),
  async (req, res) => {
    try {
      const {
        // Track Details
        title,
        version,
        upcCode,
        
        // Artist & Credits
        primaryArtist,
        featuring,
        lyricist,
        composer,
        arranger,
        producer,
        
        // Track Information
        genre,
        trackLanguage,
        pLine,
        cLine,
        releaseLanguage,
        
        // Release Information
        productionYear,
        releaseDate,
        instrumental,
        remixOf,
        
        // Additional Options
        explicitContent,
        otherLsp,
        
        // Metadata
        mood,
        tags
      } = req.body;

      // Validate required fields
      if (!title || !primaryArtist || !genre) {
        return res.status(400).json({ 
          error: 'Title, Primary Artist, and Genre are required' 
        });
      }

      // Handle file uploads
      let trackFileUrl = null;
      let coverArtUrl = null;

      if (req.files?.trackFile?.[0]) {
        trackFileUrl = `/uploads/audio/${req.files.trackFile[0].filename}`;
      }

      if (req.files?.coverArt?.[0]) {
        coverArtUrl = `/uploads/covers/${req.files.coverArt[0].filename}`;
      }

      // First, check if artist exists or create new one
      let artistId;
      const { data: existingArtist } = await supabase
        .from('artists')
        .select('id')
        .eq('name', primaryArtist)
        .single();

      if (existingArtist) {
        artistId = existingArtist.id;
      } else {
        // Create new artist
        const { data: newArtist, error: artistError } = await supabase
          .from('artists')
          .insert([{
            name: primaryArtist,
            created_by: req.user.id
          }])
          .select()
          .single();

        if (artistError) {
          return res.status(400).json({ error: 'Failed to create artist' });
        }
        artistId = newArtist.id;
      }

      // Create the release
      const releaseData = {
        title,
        version,
        artist_id: artistId,
        upc: upcCode,
        genre,
        release_date: releaseDate,
        cover_art_url: coverArtUrl,
        audio_file_url: trackFileUrl,
        status: 'pending',
        created_by: req.user.id,
        
        // Additional metadata as JSON
        metadata: {
          featuring,
          lyricist,
          composer,
          arranger,
          producer,
          trackLanguage,
          pLine,
          cLine,
          releaseLanguage,
          productionYear,
          instrumental: instrumental === 'true',
          remixOf,
          explicitContent: explicitContent === 'true',
          otherLsp: otherLsp === 'true',
          mood,
          tags: tags ? tags.split(',').map(tag => tag.trim()) : []
        }
      };

      const { data: release, error } = await supabase
        .from('releases')
        .insert([releaseData])
        .select(`
          *,
          artists (
            id,
            name,
            bio
          )
        `)
        .single();

      if (error) {
        console.error('Release creation error:', error);
        return res.status(400).json({ error: 'Failed to create release' });
      }

      // Log the form submission for admin review
      await supabase
        .from('form_submissions')
        .insert([{
          user_id: req.user.id,
          release_id: release.id,
          form_type: 'release_creation',
          form_data: req.body,
          submission_date: new Date().toISOString()
        }]);

      res.status(201).json({
        message: 'Release created successfully',
        release,
        submissionId: release.id
      });

    } catch (error) {
      console.error('Create release form error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }
);

// Get form submission by ID
router.get('/submission/:id', authenticateToken, async (req, res) => {
  try {
    const { id } = req.params;

    const { data: submission, error } = await supabase
      .from('form_submissions')
      .select(`
        *,
        releases (
          *,
          artists (
            id,
            name
          )
        )
      `)
      .eq('id', id)
      .single();

    if (error || !submission) {
      return res.status(404).json({ error: 'Submission not found' });
    }

    // Check if user owns this submission or is admin
    if (submission.user_id !== req.user.id && req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Access denied' });
    }

    res.json({ submission });
  } catch (error) {
    console.error('Get submission error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Get user's form submissions
router.get('/my-submissions', authenticateToken, async (req, res) => {
  try {
    const { page = 1, limit = 10, status } = req.query;
    const offset = (page - 1) * limit;

    let query = supabase
      .from('form_submissions')
      .select(`
        *,
        releases (
          id,
          title,
          status,
          created_at
        )
      `, { count: 'exact' })
      .eq('user_id', req.user.id)
      .order('submission_date', { ascending: false });

    if (status) {
      query = query.eq('releases.status', status);
    }

    query = query.range(offset, offset + limit - 1);

    const { data: submissions, error, count } = await query;

    if (error) {
      return res.status(400).json({ error: 'Failed to fetch submissions' });
    }

    res.json({
      submissions,
      pagination: {
        page: parseInt(page),
        limit: parseInt(limit),
        total: count,
        pages: Math.ceil(count / limit)
      }
    });
  } catch (error) {
    console.error('Get submissions error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Get all form submissions (admin only)
router.get('/all-submissions', 
  authenticateToken, 
  requireRole(['admin', 'manager']), 
  async (req, res) => {
    try {
      const { page = 1, limit = 10, status, user_id } = req.query;
      const offset = (page - 1) * limit;

      let query = supabase
        .from('form_submissions')
        .select(`
          *,
          releases (
            id,
            title,
            status,
            created_at
          ),
          users (
            id,
            username,
            email
          )
        `, { count: 'exact' })
        .order('submission_date', { ascending: false });

      if (status) {
        query = query.eq('releases.status', status);
      }

      if (user_id) {
        query = query.eq('user_id', user_id);
      }

      query = query.range(offset, offset + limit - 1);

      const { data: submissions, error, count } = await query;

      if (error) {
        return res.status(400).json({ error: 'Failed to fetch submissions' });
      }

      res.json({
        submissions,
        pagination: {
          page: parseInt(page),
          limit: parseInt(limit),
          total: count,
          pages: Math.ceil(count / limit)
        }
      });
    } catch (error) {
      console.error('Get all submissions error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }
);

// Update submission status (admin only)
router.patch('/submission/:id/status', 
  authenticateToken, 
  requireRole(['admin', 'manager']), 
  async (req, res) => {
    try {
      const { id } = req.params;
      const { status, notes } = req.body;

      const validStatuses = ['pending', 'approved', 'rejected', 'delivered', 'takedown'];
      if (!validStatuses.includes(status)) {
        return res.status(400).json({ 
          error: 'Invalid status. Must be one of: ' + validStatuses.join(', ') 
        });
      }

      // Update the release status
      const { data: release, error: releaseError } = await supabase
        .from('releases')
        .update({ 
          status,
          updated_at: new Date().toISOString(),
          ...(status === 'approved' && {
            approved_at: new Date().toISOString(),
            approved_by: req.user.id
          })
        })
        .eq('id', id)
        .select()
        .single();

      if (releaseError) {
        return res.status(400).json({ error: 'Failed to update release status' });
      }

      // Update form submission with admin notes
      const { error: submissionError } = await supabase
        .from('form_submissions')
        .update({
          admin_notes: notes,
          reviewed_by: req.user.id,
          reviewed_at: new Date().toISOString()
        })
        .eq('release_id', id);

      if (submissionError) {
        console.error('Failed to update submission notes:', submissionError);
      }

      res.json({
        message: 'Submission status updated successfully',
        release
      });
    } catch (error) {
      console.error('Update submission status error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }
);

// Get form statistics (admin only)
router.get('/statistics', 
  authenticateToken, 
  requireRole(['admin', 'manager']), 
  async (req, res) => {
    try {
      // Get submission counts by status
      const { data: statusCounts } = await supabase
        .from('releases')
        .select('status')
        .then(({ data }) => {
          const counts = data.reduce((acc, release) => {
            acc[release.status] = (acc[release.status] || 0) + 1;
            return acc;
          }, {});
          return { data: counts };
        });

      // Get submissions by date (last 30 days)
      const thirtyDaysAgo = new Date();
      thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

      const { data: recentSubmissions, count: totalRecent } = await supabase
        .from('form_submissions')
        .select('submission_date', { count: 'exact' })
        .gte('submission_date', thirtyDaysAgo.toISOString());

      // Get total users
      const { count: totalUsers } = await supabase
        .from('users')
        .select('*', { count: 'exact', head: true });

      // Get total artists
      const { count: totalArtists } = await supabase
        .from('artists')
        .select('*', { count: 'exact', head: true });

      res.json({
        statusCounts: statusCounts || {},
        recentSubmissions: totalRecent || 0,
        totalUsers: totalUsers || 0,
        totalArtists: totalArtists || 0,
        submissionsLast30Days: recentSubmissions?.length || 0
      });
    } catch (error) {
      console.error('Get statistics error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }
);

module.exports = router;